import dotenv from "dotenv";
dotenv.config();

import { DateTime } from "luxon";
import { Op } from "sequelize";
import Member from "../src/models/Member.js";
import HistoryPayment from "../src/models/HistoryPayment.js";
import Users from "../src/models/Users.js";
import VendorRegion from "../src/models/VendorRegion.js";
import VendorOdp from "../src/models/vendorOdp.js";
import VendorPackage from "../src/models/VendorPackage.js";
import Vendor from "../src/models/Vendor.js";
import CompanyInformation from "../src/models/CompanyInformation.js";
import VendorBilling from "../src/models/VendorBilling.js";
import WhatsappModule from "../src/models/WhatsappModule.js";
import { getBillingQueue } from "../src/helper/job/JobsBilling.js";
import { startBillingMember } from "../src/worker/notifyBillingMember.js";

// Usage:
//   node scripts/retryBillingPending.js            -> CHECK only (tanpa kirim)
//   node scripts/retryBillingPending.js --send     -> kirim sungguhan
//   node scripts/retryBillingPending.js <vendorCode> [--send] -> filter 1 company
const args = process.argv.slice(2);
const SEND = args.includes("--send");
const TARGET = args.find((a) => !a.startsWith("--"));
const SKIP = new Set(
  (args.find((a) => a.startsWith("--skip=")) || "")
    .replace("--skip=", "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

const MONTH_YEAR = DateTime.now().toFormat("yyyy-MM");

async function waitAllDrain(queues) {
  for (;;) {
    let pending = 0;
    let failed = 0;
    let completed = 0;
    for (const q of queues) {
      const c = await q.getJobCounts("waiting", "active", "delayed", "prioritized", "paused", "failed", "completed");
      pending += (c.waiting || 0) + (c.active || 0) + (c.delayed || 0) + (c.prioritized || 0) + (c.paused || 0);
      failed += c.failed || 0;
      completed += c.completed || 0;
    }
    console.log(`  [status] pending=${pending} failed=${failed} completed=${completed}`);
    if (pending === 0) return { failed, completed };
    await new Promise((r) => setTimeout(r, 5000));
  }
}

async function getAffectedBillings() {
  return await VendorBilling.findAll({
    where: { isActive: true, isWhatsapp: true },
    include: [
      { model: WhatsappModule, where: { deviceType: "wiku_official" }, required: true },
      { model: Users, required: true, include: [{ model: CompanyInformation, required: true }] },
    ],
  });
}

async function getPendingMembers(billing) {
  const company = billing.user.company_information;
  const vendors = await Vendor.findAll({ where: { companyInformationId: company.id } });
  if (vendors.length === 0) return { company, members: [] };

  const members = await Member.findAll({
    where: {
      vendorId: { [Op.in]: vendors.map((v) => v.id) },
      status: 1,
    },
    include: [
      {
        model: HistoryPayment,
        where: { monthYear: MONTH_YEAR, status: "PENDING" },
        attributes: ["id", "monthYear", "status", "invoiceId", "referencePayment", "amount", "totalAmount"],
        required: true,
      },
      { model: Users, required: true, attributes: ["id", "name", "email"] },
      { model: VendorRegion, as: "vendorRegion", required: false },
      { model: VendorOdp, required: false },
      { model: VendorPackage, required: false },
    ],
  });

  return { company, members };
}

async function main() {
  const billings = await getAffectedBillings();
  console.log(`\nMode      : ${SEND ? "SEND (kirim sungguhan)" : "CHECK (tanpa kirim)"}`);
  console.log(`Bulan     : ${MONTH_YEAR}`);
  console.log(`Company wiku_official aktif : ${billings.length}\n`);

  const queues = [];
  let grandTotal = 0;
  const report = [];

  for (const billing of billings) {
    const company = billing.user.company_information;
    if (TARGET && company.vendorCode !== TARGET) continue;
    if (SKIP.has(company.vendorCode)) {
      console.log(`=== ${company.vendorCode} | ${company.name} === (SKIP)\n`);
      continue;
    }

    const { members } = await getPendingMembers(billing);
    grandTotal += members.length;

    const balance = parseFloat(company.wa_balance || 0);
    const cost = members.length * 420;
    const insufficient = balance < cost;

    console.log(`=== ${company.vendorCode} | ${company.name} ===`);
    console.log(`  billing #${billing.id} | tplBilling=${billing.tplBilling} | saldo Rp ${balance} | butuh Rp ${cost} ${insufficient ? "(SALDO KURANG)" : ""}`);
    for (const m of members) {
      const p = m.get({ plain: true });
      const inv = p.history_payments[0];
      console.log(`    - ${p.user?.name || "-"} (member ${p.id}) | WA ${p.whatsappNo || "-"} | ${inv.invoiceId}`);
    }
    if (members.length === 0) console.log("    (tidak ada invoice PENDING)");

    report.push({ company, billing, members, insufficient });

    if (SEND && members.length > 0) {
      startBillingMember(company.vendorCode);
      const queue = getBillingQueue(company.vendorCode);
      queues.push(queue);
      for (const m of members) {
        const plain = m.get({ plain: true });
        await queue.add(
          "billing-notification",
          {
            type: "BILLING_NOTIFICATION",
            companyId: company.vendorCode,
            itemMember: plain,
            billingData: billing.get({ plain: true }),
          },
          { attempts: 3, backoff: { type: "exponential", delay: 60000 }, removeOnFail: { count: 50 } },
        );
      }
      console.log(`  -> ${members.length} job masuk ke billingQueue-${company.vendorCode}`);
    }
    console.log("");
  }

  console.log(`TOTAL member PENDING ${MONTH_YEAR} (wiku_official): ${grandTotal}`);

  if (SEND && queues.length > 0) {
    console.log("\nMenunggu semua queue selesai...\n");
    const { failed, completed } = await waitAllDrain(queues);
    console.log(`\nHasil: completed=${completed} failed=${failed}`);
  } else {
    console.log("\nTidak ada yang dikirim (CHECK mode). Jalankan dengan --send untuk kirim.");
  }

  process.exit(0);
}

main().catch((e) => {
  console.error("Error:", e);
  process.exit(1);
});
