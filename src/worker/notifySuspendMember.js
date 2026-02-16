import { Worker, Queue } from "bullmq";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv";
import { DateTime } from "luxon";
import VendorSmtp from "../models/VendorSmtp.js";
import { transporter } from "../config/Mailer.js";
import WhatsappModule from "../models/WhatsappModule.js";
import { RouterOSAPI } from "node-routeros";
import { decryptData, isolateCustomer } from "../helper/HelperAll.js";
import Member from "../models/Member.js";
import HistoryPayment from "../models/HistoryPayment.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Vendor from "../models/Vendor.js";
import { Op } from "sequelize";
import VendorBilling from "../models/VendorBilling.js";
import Users from "../models/Users.js";
import VendorSubscription from "../models/VendorSubscription.js";
import TaxMasters from "../models/TaxModule.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import * as Sentry from "@sentry/node";
import LogActivity from "../models/LogActivity.js";

dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const starterWorkerList = new Map();
const starterQueueList = new Map();

// ================================================
// HELPER: Hitung tanggal billing, jatuh tempo, dan isolir
// ================================================
function calculateBillingDates({
  invoiceMonthYear,
  billingDay,
  billingType,
  dueDateInterval,
  isolirInterval,
  timeZone,
}) {
  // Parse bulan invoice (misal "2026-02") → tanggal 1 bulan itu
  let billingDateTime = DateTime.fromFormat(invoiceMonthYear, "yyyy-MM", {
    zone: timeZone,
  });

  // Prevent overflow: jika billingDay 31 tapi bulan hanya 28 hari
  const maxDayInMonth = billingDateTime.daysInMonth;
  const safeBillingDay = Math.min(billingDay, maxDayInMonth);
  billingDateTime = billingDateTime.set({ day: safeBillingDay });

  // Hitung jatuh tempo dan tanggal isolir
  const dueDate = billingDateTime.plus({ days: dueDateInterval });
  const isolirDate = dueDate.plus({ days: isolirInterval });

  return { billingDateTime, dueDate, isolirDate, safeBillingDay };
}

// ================================================
// HELPER: Tentukan bulan invoice mana yang harus dicek
// Logika: hitung dari tanggal billing + dueDateInterval
// Jika hasilnya masuk bulan depan, invoice tetap dari bulan billing
// ================================================
function determineInvoiceMonth({
  billingDay,
  dueDateInterval,
  billingType,
  timeZone,
  tanggalSekarang,
}) {
  // Mulai dari bulan sekarang
  let checkMonth = tanggalSekarang.startOf("month");
  const safeBillingDay = Math.min(billingDay, checkMonth.daysInMonth);
  let billingDateTime = checkMonth.set({ day: safeBillingDay });

  if (billingType === "postpaid") {
    billingDateTime = billingDateTime.plus({ months: 1 });
  }

  const dueDate = billingDateTime.plus({ days: dueDateInterval });

  // Jika dueDate bulan ini belum lewat, cek bulan sebelumnya
  // Karena mungkin invoice bulan lalu yang jatuh tempo-nya baru lewat
  if (dueDate > tanggalSekarang) {
    // Due date bulan ini belum lewat, cek invoice bulan sebelumnya
    checkMonth = tanggalSekarang.minus({ months: 1 }).startOf("month");
  }

  return checkMonth.toFormat("yyyy-MM");
}

// ================================================
// HELPER: Cek apakah invoice member sudah SUCCESS untuk bulan tertentu
// Return true jika SUDAH LUNAS (harus di-skip)
// ================================================
async function isInvoicePaid(memberId, monthYear) {
  const successInvoice = await HistoryPayment.findOne({
    where: {
      memberId: memberId,
      monthYear: monthYear,
      status: "SUCCESS",
    },
    attributes: ["id"],
    raw: true,
  });
  return !!successInvoice;
}

// ================================================
// HELPER: Cari invoice PENDING untuk member di bulan tertentu
// ================================================
async function findPendingInvoice(memberId, monthYear) {
  return await HistoryPayment.findOne({
    where: {
      memberId: memberId,
      monthYear: monthYear,
      status: "PENDING",
    },
    attributes: [
      "id",
      "monthYear",
      "status",
      "invoiceId",
      "referencePayment",
      "amount",
      "totalAmount",
    ],
    order: [["createdAt", "DESC"]],
    raw: true,
  });
}

// ================================================
// HELPER: Cek apakah ada invoice SUCCESS yang lebih baru
// ================================================
async function hasNewerSuccessInvoice(memberId, monthYear) {
  const newerSuccess = await HistoryPayment.findOne({
    where: {
      memberId: memberId,
      monthYear: { [Op.gt]: monthYear },
      status: "SUCCESS",
    },
    attributes: ["id", "monthYear"],
    raw: true,
  });
  return newerSuccess;
}

export const startSuspendMember = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `SuspendMember-${companyId}`,
    async (job) => {
      console.log(
        `[SuspendWorker-${companyId}] Picking up job: ${job.name} (ID: ${job.id})`,
      );
      const { type } = job.data;

      if (type === "TRIGGER_REMINDER_OR_SUSPEND") {
        const { billingId, userId, companyId } = job.data;
        // console.log(job.data)

        try {
          const billing = await VendorBilling.findByPk(billingId);

          const company = await CompanyInformation.findByPk(companyId);

          if (!billing) return;

          if (!company) return;

          const subs = await VendorSubscription.findOne({
            where: { userId: userId },
          });

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });

          const timeZone = company.timeZone || "Asia/Jakarta";
          const tanggalSekarang = DateTime.now().setZone(timeZone);

          // Ambil semua member aktif yang BELUM diisolir
          const members = await Member.findAll({
            where: {
              vendorId: { [Op.in]: getAllVendor.map((item) => item.id) },
              status: 1,
              isolir: false,
            },
            include: [
              { model: Users, required: true, attributes: ["name", "email"] },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
              { model: TaxMasters, required: false },
            ],
            limit: subs?.maxCustomer || 500,
          });

          if (members.length === 0) return;

          for (let i = 0; i < members.length; i++) {
            const member = members[i];
            try {
              const memberData = member.get({ plain: true });
              const billingType = memberData.billingType || "fixed";
              const dueDateInterval = memberData.dueDateInterval ?? 0;
              const isolirInterval = memberData.isolirInterval ?? 0;
              const billingDay = Number(
                memberData.billingDate || billing.billingDate || 5,
              );

              let dateToAction = null
              if(dueDateInterval == 0){
                dateToAction = DateTime.fromFormat(memberData.mo).setZone(timeZone).toFormat("yyyy-MM-dd");
              }else{
                dateToAction = DateTime.now().setZone(timeZone).toFormat("yyyy-MM-dd");
              }
            } catch (err) {
              console.error(
                `[SuspendWorker] Error processing member ${member.id}:`,
                err,
              );
            }
          }
        } catch (error) {
          Sentry.captureException(error);
          throw error;
        }
        return;
      }
    },
    {
      connection,
    },
  );

  worker.on("completed", (job) => {
    console.log(
      `[SuspendMember] Job ${job.id} completed for company ${companyId}`,
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[SuspendMember] Job ${job?.id} failed for company ${companyId}:`,
      err.message,
    );
  });

  starterWorkerList.set(companyId, worker);
};
