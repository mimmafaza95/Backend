import { DateTime } from "luxon";

/**
 * ============================================================
 * DRY RUN TEST - Worker Logic Simulation
 * ============================================================
 *
 * Logic diambil PERSIS dari:
 * - src/worker/notifyBillingMember.js  (TRIGGER_BILLING + Individual Notification)
 * - src/worker/notifySuspendMember.js  (TRIGGER_SUSPEND + TRIGGER_DUE_DATE + Individual Job)
 *
 * Tanpa database, tanpa Redis, tanpa WhatsApp, tanpa Mikrotik.
 * Hanya console log untuk trace decision path.
 * ============================================================
 */

const timeZone = "Asia/Jakarta";

// ==========================================
// DUMMY: Company & Billing Config
// (Dari VendorBilling + CompanyInformation)
// ==========================================
const dummyBilling = {
  id: 1,
  userId: 1,
  billingDate: 5, // fallback jika member tidak set billingDate
  autoSuspend: true,
  isEmail: true,
  isWhatsapp: true,
  vendorSmtpId: 1,
  whatsappModuleId: 1,
  messageWhatsapp:
    "Halo [nama_pelanggan], tagihan [tanggal_tagihan] sebesar [jumlah_tagihan] telah dibuat. Bayar sebelum [jatuh_tempo]. Link: [payment_link]",
  messageWhatsappIsolir:
    "Halo [nama_pelanggan], layanan internet Anda telah diisolir karena belum membayar tagihan [tanggal_tagihan] sebesar [jumlah_tagihan]. Hubungi [company_whatsapp].",
  messageWhatsappDueDate:
    "Halo [nama_pelanggan], tagihan [tanggal_tagihan] sebesar [jumlah_tagihan] sudah jatuh tempo pada [jatuh_tempo]. Segera lakukan pembayaran. Link: [payment_link]",
  messageEmail:
    "Tagihan internet Anda sebesar [jumlah_tagihan] untuk [tanggal_tagihan].",
  messageEmailDueDate: "Tagihan Anda akan jatuh tempo pada [jatuh_tempo].",
};

const dummyCompany = {
  id: 1,
  userId: 1,
  vendorCode: "COMP-001",
  name: "ISP Jaya Makmur",
  email: "info@ispjaya.com",
  whatsappNo: "6281200000000",
  timeZone: "Asia/Jakarta",
  status: 1,
};

const dummyVendor = {
  id: 1,
  companyInformationId: 1,
  name: "Vendor Utama",
  timeZone: "Asia/Jakarta",
  vendorLogo: "https://wiku.app/img/wiku.png",
};

const dummySubs = {
  maxCustomer: 500,
};

const dummyDevice = {
  id: 1,
  status: 1,
  token: "fake-token-123",
};

// ==========================================
// DUMMY: Members
// Struktur PERSIS dari Member.findAll({include: [...]})
// ==========================================
const dummyMembers = [
  {
    id: 1,
    userId: 101,
    vendorId: 1,
    customerCode: "CUST-001",
    username: "user001",
    password: "pass123",
    billingDate: 5,
    dueDateInterval: 4,
    isolirInterval: 2,
    billingType: "fixed",
    autoSuspend: true,
    status: 1,
    isolir: false,
    memberType: "pppoe",
    price: 300000,
    taxable: true,
    inclusiveTax: false,
    whatsappNo: "6281234567890",
    user: { name: "Budi Santoso", email: "budi@example.com" },
    vendorRegion: { name: "Wilayah A" },
    vendor_odp: { name: "ODP-001" },
    vendor_package: { name: "Paket 20 Mbps" },
    tax_master: { percentage: 11, description: "PPN" },
    history_payments: [
      {
        id: 101,
        monthYear: "2026-02",
        status: "PENDING",
        invoiceId: "INV-2026-02-001",
        referencePayment: null,
        amount: 300000,
        totalAmount: 333000,
        adminFee: 4000,
      },
    ],
  },
];

// ==========================================
// HELPER: Format
// ==========================================
function formatDate(dt) {
  return dt.setLocale("id").toFormat("dd MMMM yyyy");
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

// ==========================================
// LOGIC EXTRACT: dari notifyBillingMember.js
// Line ~130-290 (TRIGGER_BILLING master job)
// ==========================================
function simulateBillingWorker(testDateISO, members = dummyMembers) {
  console.log("\n" + "🟦".repeat(30));
  console.log("📦 BILLING WORKER (notifyBillingMember.js → TRIGGER_BILLING)");
  console.log("🟦".repeat(30));

  const tanggalSekarang = DateTime.fromISO(testDateISO, { zone: timeZone });
  const currentDayInt = tanggalSekarang.day;
  const currentMonthYear = tanggalSekarang.toFormat("yyyy-MM");
  const lastMonthYear = tanggalSekarang
    .minus({ months: 1 })
    .toFormat("yyyy-MM");

  console.log(
    `📅 Tanggal Sekarang: ${formatDate(tanggalSekarang)} (day=${currentDayInt})`,
  );
  console.log(`📅 currentMonthYear: ${currentMonthYear}`);
  console.log(`📅 lastMonthYear: ${lastMonthYear}`);

  // Line ~115: billingDateFilters = [String(currentDayInt)]
  const billingDateFilters = [String(currentDayInt)];
  console.log(`🔍 billingDateFilters: [${billingDateFilters.join(", ")}]`);

  for (let mbr = 0; mbr < members.length; mbr++) {
    const member = members[mbr];
    console.log(`\n${"─".repeat(50)}`);
    console.log(
      `👤 Member ${member.id}: ${member.user.name} (${member.customerCode})`,
    );
    console.log(`${"─".repeat(50)}`);

    // Line ~131: let billingDate = member.billingDate || billing.billingDate
    let billingDate = member.billingDate || dummyBilling.billingDate;
    console.log(
      `   billingDate: ${billingDate} (dari ${member.billingDate ? "member" : "billing fallback"})`,
    );

    // Line ~132: if (Number(billingDate) !== currentDayInt) continue;
    if (Number(billingDate) !== currentDayInt) {
      console.log(
        `   ⏭️  SKIP: billingDate(${billingDate}) !== currentDay(${currentDayInt})`,
      );
      continue;
    }
    console.log(
      `   ✅ billingDate(${billingDate}) === currentDay(${currentDayInt}) → MATCH!`,
    );

    // Line ~135: const billingType = member.billingType || "fixed"
    const billingType = member.billingType || "fixed";
    let billMonth = tanggalSekarang;

    // Line ~137-139: postpaid → billMonth -1
    if (billingType === "postpaid") {
      billMonth = billMonth.minus({ months: 1 });
      console.log(
        `   📋 billingType: postpaid → billMonth = ${billMonth.toFormat("yyyy-MM")}`,
      );
    } else {
      console.log(
        `   📋 billingType: fixed → billMonth = ${billMonth.toFormat("yyyy-MM")}`,
      );
    }

    const targetMonthYear = billMonth.toFormat("yyyy-MM");

    // Line ~142: existingInvoice = history_payments.find(hp => hp.monthYear === targetMonthYear)
    let existingInvoice = member.history_payments.find(
      (hp) => hp.monthYear === targetMonthYear,
    );

    if (existingInvoice) {
      console.log(
        `   📄 Invoice sudah ada: ${existingInvoice.invoiceId} (${existingInvoice.monthYear}) → SKIP CREATE`,
      );
    } else if (member.status == 1) {
      console.log(
        `   📄 Invoice belum ada untuk ${targetMonthYear} → CREATE BARU`,
      );
      console.log(
        `   ✅ HistoryPayment.findOrCreate({memberId: ${member.id}, monthYear: "${targetMonthYear}"})`,
      );
      console.log(`      amount: ${formatCurrency(member.price)}`);
      console.log(
        `      title: "Tagihan bulan ${billMonth.setLocale("id").toFormat("MMMM yyyy")}"`,
      );

      // Line ~166-186: Auto-cancel invoice lama (>2 bulan)
      const twoMonthsAgo = billMonth.minus({ months: 2 }).toFormat("yyyy-MM");
      console.log(`   🗑️  Auto-cancel invoices older than ${twoMonthsAgo}`);

      // Line ~190-215: Akumulasi hutang dari bulan lalu
      const lastMonthStr = billMonth.minus({ months: 1 }).toFormat("yyyy-MM");
      const prevPending = member.history_payments.find(
        (hp) => hp.monthYear === lastMonthStr && hp.status !== "SUCCESS",
      );
      if (prevPending) {
        const newAmount =
          parseFloat(prevPending.amount) + parseFloat(member.price);
        console.log(
          `   💰 AKUMULASI HUTANG: ${lastMonthStr} (${formatCurrency(prevPending.amount)}) + ${formatCurrency(member.price)} = ${formatCurrency(newAmount)}`,
        );
        console.log(`   🔗 referencePayment = ${prevPending.id}`);
        console.log(`   ❌ prevInvoice.status → "CANCEL"`);
      } else {
        console.log(`   ℹ️  Tidak ada hutang bulan lalu (${lastMonthStr})`);
      }

      // Line ~218-290: Diskon & Pajak
      let baseAmount = member.price;
      let totalAmount = baseAmount;
      let discountAmount = 0;

      // Diskon (simplified - real logic checks discount_master)
      console.log(`   📊 Diskon: Tidak ada (dummy)`);

      let priceAfterDiscount = baseAmount - discountAmount;
      totalAmount = priceAfterDiscount;

      if (member.taxable && member.tax_master) {
        const taxRate = member.tax_master.percentage / 100;
        if (member.inclusiveTax) {
          const dpp = +(priceAfterDiscount / (1 + taxRate)).toFixed(2);
          const taxAmount = +(priceAfterDiscount - dpp).toFixed(2);
          console.log(
            `   📊 PPN (inclusive): DPP=${formatCurrency(dpp)}, PPN=${formatCurrency(taxAmount)}`,
          );
          // totalAmount stays same (tax inclusive)
        } else {
          const taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
          totalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
          console.log(
            `   📊 PPN (exclusive): ${formatCurrency(taxAmount)} → total=${formatCurrency(totalAmount)}`,
          );
        }
      }

      console.log(`   💎 totalAmount final: ${formatCurrency(totalAmount)}`);

      // Simulate created invoice
      existingInvoice = {
        id: 999,
        monthYear: targetMonthYear,
        status: "PENDING",
        invoiceId: `INV-${targetMonthYear}-NEW`,
        amount: member.price,
        totalAmount: totalAmount,
        adminFee: 4000,
      };
    }

    // Line ~293-330: Queue individual notification
    if (existingInvoice && existingInvoice.status !== "SUCCESS") {
      const staggeredDelay = mbr * 60000 + Math.floor(Math.random() * 120000);
      console.log(
        `   📬 QUEUE: billing-notification (delay: ${(staggeredDelay / 1000).toFixed(0)}s = ~${(staggeredDelay / 60000).toFixed(1)} menit)`,
      );

      // Simulate replacements (dari Individual Notification handler)
      simulateBillingNotification(member, existingInvoice, tanggalSekarang);
    }
  }
}

// ==========================================
// LOGIC EXTRACT: dari notifyBillingMember.js
// Line ~345-659 (Individual Notification handler)
// ==========================================
function simulateBillingNotification(member, invoice, tanggalSekarang) {
  const billingDay = Number(member.billingDate || dummyBilling.billingDate);
  const dueDateInterval =
    member.dueDateInterval !== undefined && member.dueDateInterval !== null
      ? Number(member.dueDateInterval)
      : 5;

  const billingDateTime = tanggalSekarang.set({ day: billingDay });
  const dueDate = billingDateTime.plus({ days: dueDateInterval });

  // Tax calculation (Line ~435-480)
  let price = parseFloat(member.price || 0);
  let taxAmount = 0;
  let totalAmount = parseFloat(invoice.totalAmount || invoice.amount || price);

  if (member.taxable) {
    const taxRate = (member.tax_master?.percentage || 0) / 100;
    if (member.inclusiveTax) {
      const dpp = +(price / (1 + taxRate)).toFixed(2);
      taxAmount = +(price - dpp).toFixed(2);
    } else {
      taxAmount = +(price * taxRate).toFixed(2);
    }
  }

  // Build replacements (Line ~490-540)
  const replacements = {
    nama_pelanggan: member.user?.name || "-",
    id_pelanggan: member.customerCode || "-",
    wilayah: member.vendorRegion?.name || "-",
    odp: member.vendor_odp?.name || "-",
    paket: member.vendor_package?.name || "-",
    harga_paket: formatCurrency(price),
    jumlah_tagihan: formatCurrency(totalAmount),
    company_email: dummyCompany.email,
    company_whatsapp: dummyCompany.whatsappNo,
    company_name: dummyCompany.name,
    username: member.username || "-",
    password: member.password || "-",
    ppn: formatCurrency(taxAmount),
    total: formatCurrency(totalAmount),
    jatuh_tempo: dueDate.setLocale("id").toFormat("dd MMMM yyyy"),
    tanggal_tagihan: DateTime.fromISO(invoice.monthYear)
      .setLocale("id")
      .toFormat("MMMM yyyy"),
    billing_date: billingDay,
    payment_link: `https://app.wiku.app/member_payment?code=${invoice.invoiceId}`,
    contact: dummyCompany.email,
  };

  console.log(`\n   📩 NOTIFICATION (Billing):`);
  console.log(`      📧 Email: "${dummyBilling.isEmail ? "KIRIM" : "SKIP"}"`);
  console.log(
    `      📱 WhatsApp: "${dummyBilling.isWhatsapp ? "KIRIM" : "SKIP"}"`,
  );
  console.log(`      🔑 Replacements:`);
  console.log(`         nama_pelanggan: ${replacements.nama_pelanggan}`);
  console.log(`         jumlah_tagihan: ${replacements.jumlah_tagihan}`);
  console.log(`         jatuh_tempo: ${replacements.jatuh_tempo}`);
  console.log(`         tanggal_tagihan: ${replacements.tanggal_tagihan}`);
  console.log(`         payment_link: ${replacements.payment_link}`);

  if (dummyBilling.isWhatsapp) {
    let msg = dummyBilling.messageWhatsapp;
    msg = msg.replace(
      /\[([^\]]+)\]/g,
      (match, key) => replacements[key] || match,
    );
    console.log(`      💬 WA Message Preview: "${msg.substring(0, 100)}..."`);
  }
}

// ==========================================
// LOGIC EXTRACT: dari notifySuspendMember.js
// Line ~55-240 (TRIGGER_SUSPEND master job)
// ==========================================
function simulateSuspendWorker(testDateISO, members = dummyMembers) {
  console.log("\n" + "🟥".repeat(30));
  console.log("🚫 SUSPEND WORKER (notifySuspendMember.js → TRIGGER_SUSPEND)");
  console.log("🟥".repeat(30));

  const tanggalSekarang = DateTime.fromISO(testDateISO, { zone: timeZone });
  const currentMonth = tanggalSekarang.toFormat("yyyy-MM");

  console.log(`📅 Tanggal Sekarang: ${formatDate(tanggalSekarang)}`);
  console.log(`📅 currentMonth: ${currentMonth}`);

  // Filter members: status=1, isolir=false (Line ~91-93)
  const eligibleMembers = members.filter((m) => m.status === 1 && !m.isolir);
  console.log(
    `👥 Eligible members (status=1, isolir=false): ${eligibleMembers.length}`,
  );

  // Filter members with PENDING invoice monthYear <= currentMonth (Line ~97-101)
  const membersWithPending = eligibleMembers.filter((m) =>
    m.history_payments.some(
      (hp) => hp.status === "PENDING" && hp.monthYear <= currentMonth,
    ),
  );
  console.log(
    `👥 Members with PENDING invoice (monthYear <= ${currentMonth}): ${membersWithPending.length}`,
  );

  if (membersWithPending.length === 0) {
    console.log("   ⏭️  Tidak ada member untuk diproses. Return.");
    return;
  }

  for (let i = 0; i < membersWithPending.length; i++) {
    const member = membersWithPending[i];
    // Line ~111: const memberData = member.get({plain: true})  → already plain
    const memberData = { ...member };

    console.log(`\n${"─".repeat(50)}`);
    console.log(
      `👤 Member ${memberData.id}: ${memberData.user.name} (${memberData.customerCode})`,
    );
    console.log(`${"─".repeat(50)}`);

    // Line ~112-114
    const billingType = memberData.billingType || "fixed";
    const dueDateInterval = memberData.dueDateInterval ?? 5;
    const isolirInterval = memberData.isolirInterval ?? 0;
    const billingDay = Number(
      memberData.billingDate || dummyBilling.billingDate || 5,
    );

    console.log(`   📋 billingType: ${billingType}`);
    console.log(`   📋 billingDay: ${billingDay}`);
    console.log(`   📋 dueDateInterval: ${dueDateInterval} hari`);
    console.log(`   📋 isolirInterval: ${isolirInterval} hari`);
    console.log(`   📋 autoSuspend: ${memberData.autoSuspend}`);

    // Line ~119-123: Filter & sort pending invoices, ambil tertua
    const historyPayments = memberData.history_payments || [];
    const pendingInvoices = historyPayments
      .filter((hp) => hp.status === "PENDING")
      .sort((a, b) => a.monthYear.localeCompare(b.monthYear));

    if (pendingInvoices.length === 0) {
      console.log(`   ⏭️  SKIP: Tidak ada pending invoice`);
      continue;
    }

    const pendingInvoice = pendingInvoices[0]; // tagihan tertua
    console.log(
      `   📄 Pending Invoice (tertua): ${pendingInvoice.invoiceId} (${pendingInvoice.monthYear})`,
    );

    // Line ~128-137: Handle invalid date (Feb 29-31)
    let billingDateTime = DateTime.fromFormat(
      pendingInvoice.monthYear,
      "yyyy-MM",
      { zone: timeZone },
    );
    const maxDayInMonth = billingDateTime.daysInMonth;
    const safeBillingDay = Math.min(billingDay, maxDayInMonth);

    if (safeBillingDay !== billingDay) {
      console.log(
        `   ⚠️  billingDay ${billingDay} adjusted to ${safeBillingDay} (${pendingInvoice.monthYear} has ${maxDayInMonth} days)`,
      );
    }

    billingDateTime = billingDateTime.set({ day: safeBillingDay });

    // Line ~144-146: postpaid → billingDateTime +1 month
    if (billingType === "postpaid") {
      billingDateTime = billingDateTime.plus({ months: 1 });
      console.log(
        `   📋 postpaid → billingDateTime shifted to ${formatDate(billingDateTime)}`,
      );
    }

    // Line ~148-152: Calculate dates
    const isolirDate = billingDateTime.plus({
      days: dueDateInterval + isolirInterval,
    });
    const dueDate = billingDateTime.plus({ days: dueDateInterval });

    console.log(`   📆 billingDateTime: ${formatDate(billingDateTime)}`);
    console.log(
      `   📆 dueDate: ${formatDate(dueDate)} (billing + ${dueDateInterval} hari)`,
    );
    console.log(
      `   📆 isolirDate: ${formatDate(isolirDate)} (billing + ${dueDateInterval} + ${isolirInterval} = ${dueDateInterval + isolirInterval} hari)`,
    );

    // Line ~156-171: SMART FILTER - Cross-month check
    if (pendingInvoice.monthYear < currentMonth) {
      console.log(
        `   ⚠️  CROSS-MONTH: invoice ${pendingInvoice.monthYear} < currentMonth ${currentMonth}`,
      );

      if (isolirDate > tanggalSekarang) {
        console.log(
          `   ⏭️  SKIP: isolirDate (${formatDate(isolirDate)}) > sekarang (${formatDate(tanggalSekarang)}), belum waktunya`,
        );
        continue;
      }
      console.log(
        `   ✅ Catch-up isolir: isolirDate (${formatDate(isolirDate)}) <= sekarang (${formatDate(tanggalSekarang)})`,
      );
    }

    // Line ~175: if (isolirDate <= tanggalSekarang)
    if (isolirDate <= tanggalSekarang) {
      const staggeredDelay = i * 60000 + Math.floor(Math.random() * 120000);
      console.log(`   🚫 ISOLIR DATE REACHED!`);
      console.log(
        `   📬 QUEUE: suspend-member, type="isolir" (delay: ${(staggeredDelay / 1000).toFixed(0)}s = ~${(staggeredDelay / 60000).toFixed(1)} menit)`,
      );

      // Simulate individual job processing
      simulateSuspendJob(memberData, pendingInvoice, "isolir", tanggalSekarang);
    } else {
      console.log(
        `   ⏭️  SKIP ISOLIR: isolirDate (${formatDate(isolirDate)}) > sekarang (${formatDate(tanggalSekarang)})`,
      );
    }
  }
}

// ==========================================
// LOGIC EXTRACT: dari notifySuspendMember.js
// Line ~260-410 (TRIGGER_DUE_DATE master job)
// ==========================================
function simulateDueDateWorker(testDateISO, members = dummyMembers) {
  console.log("\n" + "🟨".repeat(30));
  console.log("⏰ DUE DATE WORKER (notifySuspendMember.js → TRIGGER_DUE_DATE)");
  console.log("🟨".repeat(30));

  const tanggalSekarang = DateTime.fromISO(testDateISO, { zone: timeZone });
  const currentMonth = tanggalSekarang.toFormat("yyyy-MM");

  console.log(`📅 Tanggal Sekarang: ${formatDate(tanggalSekarang)}`);
  console.log(`📅 currentMonth: ${currentMonth}`);

  // Same filter as TRIGGER_SUSPEND
  const eligibleMembers = members.filter((m) => m.status === 1 && !m.isolir);
  const membersWithPending = eligibleMembers.filter((m) =>
    m.history_payments.some(
      (hp) => hp.status === "PENDING" && hp.monthYear <= currentMonth,
    ),
  );

  console.log(`👥 Members with PENDING invoice: ${membersWithPending.length}`);

  if (membersWithPending.length === 0) {
    console.log("   ⏭️  Tidak ada member untuk diproses. Return.");
    return;
  }

  for (let i = 0; i < membersWithPending.length; i++) {
    const member = membersWithPending[i];
    const memberData = { ...member };

    console.log(`\n${"─".repeat(50)}`);
    console.log(
      `👤 Member ${memberData.id}: ${memberData.user.name} (${memberData.customerCode})`,
    );
    console.log(`${"─".repeat(50)}`);

    const dueDateInterval = memberData.dueDateInterval ?? 5;
    const isolirInterval = memberData.isolirInterval ?? 0;
    const billingType = memberData.billingType || "fixed";
    const billingDay = Number(
      memberData.billingDate || dummyBilling.billingDate || 5,
    );

    console.log(
      `   📋 billingDay: ${billingDay}, dueDateInterval: ${dueDateInterval}, isolirInterval: ${isolirInterval}`,
    );

    // Line ~330: for (const pendingInvoice of memberData.history_payments)
    for (const pendingInvoice of memberData.history_payments) {
      if (pendingInvoice.status !== "PENDING") continue;

      console.log(
        `   📄 Processing invoice: ${pendingInvoice.invoiceId} (${pendingInvoice.monthYear})`,
      );

      // Line ~332-347: Calculate dates (same logic as TRIGGER_SUSPEND)
      let billingDateTime = DateTime.fromFormat(
        pendingInvoice.monthYear,
        "yyyy-MM",
        { zone: timeZone },
      );
      const maxDayInMonth = billingDateTime.daysInMonth;
      const safeBillingDay = Math.min(billingDay, maxDayInMonth);

      if (safeBillingDay !== billingDay) {
        console.log(
          `      ⚠️  billingDay ${billingDay} adjusted to ${safeBillingDay}`,
        );
      }

      billingDateTime = billingDateTime.set({ day: safeBillingDay });

      if (billingType === "postpaid") {
        billingDateTime = billingDateTime.plus({ months: 1 });
      }

      const dueDate = billingDateTime.plus({ days: dueDateInterval });
      const isolirDate = billingDateTime.plus({
        days: dueDateInterval + isolirInterval,
      });

      console.log(`      📆 dueDate: ${formatDate(dueDate)}`);
      console.log(`      📆 isolirDate: ${formatDate(isolirDate)}`);

      // Line ~355-360: ANTI-SPAM check
      if (isolirInterval <= 1) {
        console.log(
          `      ⏭️  SKIP REMINDER: isolirInterval=${isolirInterval} (<=1) → anti-spam`,
        );
        continue;
      }

      // Line ~364-375: SMART FILTER cross-month
      if (pendingInvoice.monthYear < currentMonth) {
        console.log(
          `      ⚠️  CROSS-MONTH: invoice ${pendingInvoice.monthYear} < currentMonth ${currentMonth}`,
        );
        if (dueDate > tanggalSekarang) {
          console.log(`      ⏭️  SKIP: dueDate belum lewat`);
          continue;
        }
        console.log(`      ✅ Catch-up reminder (cross-month case)`);
      }

      // Line ~377: if (dueDate <= tanggalSekarang)
      if (dueDate <= tanggalSekarang) {
        const staggeredDelay = i * 60000 + Math.floor(Math.random() * 120000);
        console.log(`      ✅ DUE DATE REACHED!`);
        console.log(
          `      📬 QUEUE: suspend-member, type="due_date" (delay: ${(staggeredDelay / 1000).toFixed(0)}s)`,
        );

        simulateSuspendJob(
          memberData,
          pendingInvoice,
          "due_date",
          tanggalSekarang,
        );
      } else {
        console.log(
          `      ⏭️  SKIP: dueDate (${formatDate(dueDate)}) > sekarang (${formatDate(tanggalSekarang)})`,
        );
      }
    }
  }
}

// ==========================================
// LOGIC EXTRACT: dari notifySuspendMember.js
// Line ~420-950 (Individual suspend-member job)
// ==========================================
function simulateSuspendJob(itemMember, invoice, type, tanggalSekarang) {
  console.log(`\n      ${"·".repeat(40)}`);
  console.log(
    `      🔧 INDIVIDUAL JOB: type="${type}" for member ${itemMember.id}`,
  );
  console.log(`      ${"·".repeat(40)}`);

  // Line ~430-435: Validation
  if (
    !itemMember.history_payments ||
    itemMember.history_payments.length === 0
  ) {
    console.log(`      ⏭️  SKIP: No history payment`);
    return;
  }

  // Line ~440-448: FRESH CHECK (simulated)
  console.log(`      🔍 FRESH CHECK: Member.findByPk(${itemMember.id})`);
  console.log(
    `         isolir: ${itemMember.isolir} → ${itemMember.isolir ? "SKIP (sudah isolir)" : "OK (belum isolir)"}`,
  );
  if (type === "isolir" && itemMember.isolir) {
    console.log(`      ⏭️  SKIP: Member sudah isolir`);
    return;
  }

  // Line ~455-460: Invoice fresh check
  console.log(
    `      🔍 FRESH CHECK: Invoice ${invoice.id} status=${invoice.status}`,
  );
  if (invoice.status === "SUCCESS") {
    console.log(`      ⏭️  SKIP: Invoice sudah SUCCESS`);
    return;
  }

  // Line ~500-540: Build billing period (ANTI LOOP)
  console.log(`      🔄 Billing Period: ${invoice.monthYear}`);
  if (invoice.referencePayment) {
    console.log(
      `      🔗 referencePayment chain: ${invoice.referencePayment} (akan di-trace max 20 level)`,
    );
  }

  const listTanggal = [
    DateTime.fromISO(invoice.monthYear)
      .setLocale("id")
      .setZone(timeZone)
      .toFormat("MMMM yyyy"),
  ];

  // Line ~550-600: Build replacements
  let price = parseFloat(itemMember.price || 0);
  let taxAmount = 0;
  let totalAmount = price;

  if (itemMember.taxable) {
    const taxRate = (itemMember.tax_master?.percentage || 0) / 100;
    if (itemMember.inclusiveTax) {
      const dpp = +(price / (1 + taxRate)).toFixed(2);
      taxAmount = +(price - dpp).toFixed(2);
      totalAmount = price;
    } else {
      taxAmount = +(price * taxRate).toFixed(2);
      totalAmount = +(price + taxAmount).toFixed(2);
    }
  }

  const billingDay = Number(itemMember.billingDate || dummyBilling.billingDate);
  const dueDateInterval =
    itemMember.dueDateInterval !== undefined
      ? Number(itemMember.dueDateInterval)
      : 5;
  const billingDateTime = tanggalSekarang.set({ day: billingDay });
  const dueDateObj = billingDateTime.plus({ days: dueDateInterval });

  const replacements = {
    nama_pelanggan: itemMember.user?.name || "-",
    id_pelanggan: itemMember.customerCode || "-",
    wilayah: itemMember.vendorRegion?.name || "-",
    odp: itemMember.vendor_odp?.name || "-",
    paket: itemMember.vendor_package?.name || "-",
    harga_paket: formatCurrency(price),
    jumlah_tagihan: formatCurrency(totalAmount),
    jatuh_tempo: dueDateObj.setLocale("id").toFormat("dd MMMM yyyy"),
    tanggal_tagihan: listTanggal.join(", "),
    payment_link: `https://app.wiku.app/member_payment?code=${invoice.invoiceId}`,
  };

  // Line ~610-700: ISOLATE PROCESS
  if (type === "isolir") {
    console.log(`\n      🚫 ISOLATE PROCESS:`);
    if (itemMember.autoSuspend && dummyBilling.autoSuspend) {
      console.log(
        `         ✅ autoSuspend: member=${itemMember.autoSuspend}, billing=${dummyBilling.autoSuspend} → PROCEED`,
      );
      console.log(
        `         🔍 LAST-SECOND CHECK: Invoice ${invoice.id} status=${invoice.status}`,
      );
      if (invoice.status !== "PENDING") {
        console.log(`         ⏭️  CANCEL ISOLIR: Invoice tidak lagi PENDING`);
        return;
      }
      console.log(
        `         🔌 RouterOS connect → isolateCustomer() (3x internal retry)`,
      );
      console.log(`         💾 Member.update({isolir: true})`);
    } else {
      console.log(
        `         ⏭️  SKIP ISOLIR: autoSuspend disabled (member=${itemMember.autoSuspend}, billing=${dummyBilling.autoSuspend})`,
      );
    }
  }

  // Line ~710-780: EMAIL NOTIFICATION
  console.log(`\n      📧 EMAIL:`);
  if (
    type === "isolir" &&
    dummyBilling.isEmail &&
    itemMember.autoSuspend &&
    dummyBilling.autoSuspend
  ) {
    console.log(`         ✅ KIRIM email isolir ke ${itemMember.user?.email}`);
    console.log(
      `         Subject: "[Penting] Layanan WiFi Anda Telah Diisolir"`,
    );
  } else if (type === "due_date" && dummyBilling.isEmail) {
    console.log(
      `         ✅ KIRIM email due_date ke ${itemMember.user?.email}`,
    );
    console.log(`         Subject: "Pengingat Jatuh Tempo Tagihan"`);
  } else {
    console.log(`         ⏭️  SKIP email (conditions not met)`);
  }

  // Line ~790-850: WHATSAPP NOTIFICATION
  console.log(`\n      📱 WHATSAPP:`);
  if (
    dummyBilling.isWhatsapp &&
    dummyDevice.status === 1 &&
    itemMember.whatsappNo
  ) {
    let dataMessage = null;

    if (
      type === "isolir" &&
      dummyBilling.autoSuspend &&
      itemMember.autoSuspend
    ) {
      dataMessage = dummyBilling.messageWhatsappIsolir;
      console.log(`         ✅ KIRIM WA isolir ke ${itemMember.whatsappNo}`);
    }
    if (type === "due_date") {
      dataMessage = dummyBilling.messageWhatsappDueDate;
      console.log(`         ✅ KIRIM WA due_date ke ${itemMember.whatsappNo}`);
    }

    if (dataMessage) {
      dataMessage = dataMessage.replace(
        /\[([^\]]+)\]/g,
        (match, key) => replacements[key] || match,
      );
      console.log(`         💬 Message: "${dataMessage.substring(0, 120)}..."`);
    } else {
      console.log(`         ⏭️  SKIP WA (no message template matched)`);
    }
  } else {
    console.log(`         ⏭️  SKIP WA (conditions not met)`);
  }
}

// ==========================================
// MAIN TEST RUNNER
// ==========================================
function runTest(testName, testDateISO, members = dummyMembers) {
  console.log("\n\n");
  console.log("█".repeat(60));
  console.log(`🧪 ${testName}`);
  console.log(`📅 Test Date: ${testDateISO}`);
  console.log("█".repeat(60));

  simulateBillingWorker(testDateISO, members);
  simulateDueDateWorker(testDateISO, members);
  simulateSuspendWorker(testDateISO, members);

  console.log("\n" + "═".repeat(60));
  console.log("✅ Test selesai!");
  console.log("═".repeat(60));
}

// ==========================================
// RUN ALL TEST SCENARIOS
// ==========================================

console.log("\n🎯 Running test scenarios...\n");

// ==========================================
// TEST 1: Billing Day - 5 Februari 2026
// Member 1 & 2 billingDate=5 → invoice dibuat
// ==========================================
runTest(
  "TEST 1: Billing Day (5 Feb 2026) - Invoice Generation",
  "2026-02-16T00:30:00+07:00",
);


console.log("\n\n✨ All tests completed!\n");
