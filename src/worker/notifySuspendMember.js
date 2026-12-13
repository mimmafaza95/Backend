import { Worker, Queue } from "bullmq";
import dotenv from "dotenv";
import { DateTime } from "luxon";
import { setTimeout } from "timers/promises";
import WhatsappModule from "../models/WhatsappModule.js";
import { RouterOSAPI } from "node-routeros";
import {
  isolateCustomer,
  paramsLogins,
  sendNotification,
  formatWhatsAppNumber,
} from "../helper/HelperAll.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import Member from "../models/Member.js";
import HistoryPayment from "../models/HistoryPayment.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Vendor from "../models/Vendor.js";
import { Op } from "sequelize";
import VendorBilling from "../models/VendorBilling.js";
import Users from "../models/Users.js";
import VendorSubscription from "../models/VendorSubscription.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import * as Sentry from "@sentry/node";
import LogActivity from "../models/LogActivity.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import { createJobsWhatsappSuspend } from "../helper/job/jobWhatsappBot.js";
import { sendNotifUser } from "../helper/WebPush.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
};

const starterWorkerList = new Map();
const starterQueueList = new Map();

async function findInvoiceMember(memberId, monthYear) {
  return await HistoryPayment.findOne({
    where: {
      memberId: memberId,
      monthYear: monthYear,
    },
    include: [
      {
        model: HistoryPaymentDetail,
      },
    ],
    order: [["createdAt", "DESC"]],
  });
}

export const startSuspendMember = (companyId) => {
  console.log(
    `[SuspendWorker] 🚀 Mendaftarkan Worker lokal Baru untuk Company: ${companyId}`,
  );
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `SuspendMember-${companyId}`,
    async (job) => {
      const { type } = job.data;

      // =================================================================
      // JOB TYPE 1: PARENT JOB (TRIGGER_REMINDER_OR_SUSPEND)
      // Bertugas memfilter member dan mendaftarkan job anak per member
      // =================================================================
      if (type === "TRIGGER_REMINDER_OR_SUSPEND") {
        const { billingId, userId, companyId } = job.data;
        try {
          const billing = await VendorBilling.findByPk(billingId);
          const company = await CompanyInformation.findOne({
            where: { vendorCode: companyId },
          });

          if (!billing || !company) return;

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
            include: [{ model: VendorMikrotik, required: false }],
          });

          const mikrotikConfigsMap = new Map();
          getAllVendor.forEach((v) => {
            if (v.vendor_mikrotik) mikrotikConfigsMap.set(v.id, v.vendor_mikrotik);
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
              { model: Users, attributes: ["name", "email"] },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
            ],
          });

          console.log(`[SuspendWorker] Parent found ${members.length} members for company ${companyId}`);
          await job.updateProgress(20);

          let whatsappModule = null;
          if (billing.isWhatsapp && billing.whatsappModuleId) {
            whatsappModule = await WhatsappModule.findByPk(billing.whatsappModuleId);
          }

          // Inisialisasi antrean untuk menambahkan job anak (menggunakan antrean yang sama)
          const queue = starterQueueList.get(companyId);

          for (let i = 0; i < members.length; i++) {
            const member = members[i];
            const memberData = member.get({ plain: true });

            // --- Logika Tanggal (Copy dari kode asli) ---
            const dueDateInterval = Number(memberData.dueDateInterval ?? 5);
            const isolirInterval = Number(memberData.isolirInterval ?? 0);
            const billingDay = Number(memberData.billingDate || 5);
            const maxDay = tanggalSekarang.daysInMonth;
            const safeBillingDay = Math.min(billingDay, maxDay);

            const billingDateCur = tanggalSekarang.set({ day: safeBillingDay });
            const dueDateCur = billingDateCur.plus({ days: dueDateInterval });
            const isolirDateCur = dueDateCur.plus({ days: isolirInterval });
            
            const tanggalBulanLalu = tanggalSekarang.minus({ months: 1 });
            const safeBillingDayPrev = Math.min(billingDay, tanggalBulanLalu.daysInMonth);
            const billingDatePrev = tanggalBulanLalu.set({ day: safeBillingDayPrev });

            const hariIni = tanggalSekarang.startOf("day");
            const tglDueCur = dueDateCur.startOf("day");
            const tglIsolirCur = isolirDateCur.startOf("day");
            const tglDuePrev = billingDatePrev.plus({ days: dueDateInterval }).startOf("day");
            const tglIsolirPrev = tglDuePrev.plus({ days: isolirInterval }).startOf("day");

            let targetMonthYear = billingDateCur.toFormat("yyyy-MM");
            let activeDueDate = dueDateCur;
            let activeIsolirDate = isolirDateCur;
            let sameDueDate = false;
            let sameIsolirDate = false;

            // PRIORITAS 1: Cek Siklus Bulan Ini (Current) - Paling urgent
            if (hariIni >= tglIsolirCur) {
              sameIsolirDate = true;
              sameDueDate = hariIni.hasSame(tglDueCur, "day");
              activeDueDate = dueDateCur;
              activeIsolirDate = isolirDateCur;
              targetMonthYear = billingDateCur.toFormat("yyyy-MM");
            }
            // PRIORITAS 2: Cek Reminder Jatuh Tempo Bulan Ini
            else if (hariIni.hasSame(tglDueCur, "day")) {
              sameDueDate = true;
              targetMonthYear = billingDateCur.toFormat("yyyy-MM");
              activeDueDate = dueDateCur;
              activeIsolirDate = isolirDateCur;
            }
            // PRIORITAS 3: Cek Siklus Bulan Lalu (Prev) - Catch-up
            else if (hariIni >= tglIsolirPrev) {
              sameIsolirDate = true;
              sameDueDate = hariIni.hasSame(tglDuePrev, "day");
              activeDueDate = tglDuePrev;
              activeIsolirDate = tglIsolirPrev;
              targetMonthYear = billingDatePrev.toFormat("yyyy-MM");
            }
            // PRIORITAS 4: Cek Reminder Jatuh Tempo Bulan Lalu - Catch-up
            else if (hariIni.hasSame(tglDuePrev, "day")) {
              sameDueDate = true;
              targetMonthYear = billingDatePrev.toFormat("yyyy-MM");
              activeDueDate = tglDuePrev;
              activeIsolirDate = tglIsolirPrev;
            }

            if (sameDueDate || sameIsolirDate) {
              // Tambahkan job anak per member
              await queue.add(`ProcessMember-${memberData.id}`, {
                type: "PROCESS_SINGLE_MEMBER",
                memberId: member.id,
                billingId: billing.id,
                companyId: companyId,
                targetMonthYear,
                activeDueDate: activeDueDate.toISO(),
                activeIsolirDate: activeIsolirDate.toISO(),
                sameDueDate,
                sameIsolirDate,
                whatsappModule: whatsappModule ? whatsappModule.get({ plain: true }) : null,
              }, {
                removeOnFail: { count: 10 }
              });
            }
          }

          console.log(`[SuspendWorker] Parent finished adding jobs for company ${companyId}`);
          await job.updateProgress(100);
          return;

        } catch (error) {
          Sentry.captureException(error);
          console.error(`[SuspendWorker] Parent Error:`, error.message);
          throw error;
        }
      }

      // =================================================================
      // JOB TYPE 2: CHILD JOB (PROCESS_SINGLE_MEMBER)
      // Bertugas mengerjakan satu member (Mikrotik + WhatsApp)
      // =================================================================
      else if (type === "PROCESS_SINGLE_MEMBER") {
        const { 
          memberId, billingId, companyId, targetMonthYear, 
          activeDueDate: activeDueDateISO, activeIsolirDate: activeIsolirDateISO,
          sameDueDate, sameIsolirDate, whatsappModule 
        } = job.data;

        const activeDueDate = DateTime.fromISO(activeDueDateISO);
        const activeIsolirDate = DateTime.fromISO(activeIsolirDateISO);

        try {
          const member = await Member.findByPk(memberId, {
            include: [
              { model: Users, attributes: ["name", "email"] },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
            ]
          });
          console.log(member ,'ini member nya')
          const billing = await VendorBilling.findByPk(billingId);
          const company = await CompanyInformation.findOne({ where: { vendorCode: companyId } });

          if (!member || !billing || !company || member.isolir) return;

          const getInvoice = await findInvoiceMember(memberId, targetMonthYear);
          console.log(getInvoice,'ini invoice nya')
          if (!getInvoice || (getInvoice.status !== "PENDING" && getInvoice.status !== "FAILED")) return;

          // Perhitungan Replacements
          const rawDates = new Set();
          rawDates.add(getInvoice.monthYear);
          let currentRefId = getInvoice.referencePayment;
          const refIds = [];
          while (currentRefId && refIds.length < 20) {
            refIds.push(currentRefId);
            const ref = await HistoryPayment.findOne({
              where: { id: currentRefId },
              attributes: ["monthYear", "referencePayment", "status"],
              raw: true,
            });
            if (!ref || ref.status === "SUCCESS") break;
            rawDates.add(ref.monthYear);
            currentRefId = ref.referencePayment;
          }

          const billingDay = Number(member.billingDate || 5);
          let listTanggal = [...rawDates]
            .sort()
            .map((m) => {
              const dateObj = DateTime.fromISO(m).setZone(company.timeZone);
              const safeDay = Math.min(billingDay, dateObj.daysInMonth);
              return dateObj.set({ day: safeDay })
                .setLocale("id")
                .toFormat("dd MMMM yyyy");
            });

          const finalTotal = parseFloat(getInvoice.totalAmount || 0) + parseFloat(getInvoice.adminFee || 0) + parseFloat(getInvoice.uniqueCode || 0);

          const replacements = {
            nama_pelanggan: member.user?.name || "-",
            id_pelanggan: member.customerCode || "-",
            wilayah: member.vendorRegion?.name || "-",
            odp: member.vendorOdp?.name || "-",
            paket: member.vendorPackage?.name || "-",
            harga_paket: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(member.price),
            jumlah_tagihan: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(finalTotal),
            company_email: company.email || "-",
            company_whatsapp: company.whatsappNo || "-",
            company_name: company.name || "-",
            username: member.username || "-",
            password: member.password || "-",
            ppn: "-",
            diskon: "",
            total: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(finalTotal),
            jatuh_tempo: activeDueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            jatuhtempo: activeDueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            jatuhTempo: activeDueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            tanggal_tagihan: listTanggal.join(", "),
            tanggal_isolir: activeIsolirDate.setLocale("id").toFormat("dd MMMM yyyy"),
            expired_date: activeIsolirDate.setLocale("id").toFormat("dd MMMM yyyy"),
            expireddate: activeIsolirDate.setLocale("id").toFormat("dd MMMM yyyy"),
            expiredDate: activeIsolirDate.setLocale("id").toFormat("dd MMMM yyyy"),
            payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${getInvoice.invoiceId}`,
            contact: company.email,
            company_vendor_code: company.vendorCode,
          };

          const billingData = billing.get({ plain: true });

          // Logic Details (PPN & Diskon)
          for (const item of getInvoice.history_payment_details) {
            if (String(item.title).toLowerCase().includes("diskon")) {
              replacements.diskon = item.title + ` ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(parseFloat(item.amount))}`;
            }
            if (String(item.title).toLowerCase().includes("ppn")) {
              replacements.ppn = item.title + ` ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(parseFloat(item.amount))}`;
            }
          }

          const messageWhatsappIsolir = String(billingData.messageWhatsappIsolir).replace(/\[([^\]]+)\]/g, (m, k) => replacements[k.trim().toLowerCase()] || m);
          const messageWhatsappDueDate = String(billingData.messageWhatsappDueDate).replace(/\[([^\]]+)\]/g, (m, k) => replacements[k.trim().toLowerCase()] || m);

          // Pengerjaan Per Member
          if (activeDueDate.hasSame(activeIsolirDate, "day")) {
            if (sameDueDate) {
              await checkMemberDuedateWithSuspend({
                memberData: member.get({ plain: true }),
                company: company.get({ plain: true }),
                billingData,
                messageWhatsappIsolir,
                messageWhatsappDueDate,
                getInvoice,
                replacements,
                whatsappModule,
              });
              
              if (billingData.autoSuspend && member.autoSuspend) {
                await processIsolir(member, company, getInvoice);
              }
            } else if (sameIsolirDate && billingData.autoSuspend && member.autoSuspend) {
              await checkMemberSuspend({
                memberData: member.get({ plain: true }),
                company: company.get({ plain: true }),
                billingData,
                messageWhatsappIsolir,
                getInvoice,
                replacements,
                whatsappModule,
              });
              await processIsolir(member, company, getInvoice);
            }
          } else {
            if (sameDueDate) {
              await checkMemberDuedate({
                memberData: member.get({ plain: true }),
                company: company.get({ plain: true }),
                billingData,
                messageWhatsappDueDate,
                getInvoice,
                replacements,
                whatsappModule,
              });
            }
            if (sameIsolirDate && billingData.autoSuspend && member.autoSuspend) {
              await checkMemberSuspend({
                memberData: member.get({ plain: true }),
                company: company.get({ plain: true }),
                billingData,
                messageWhatsappIsolir,
                getInvoice,
                replacements,
                whatsappModule,
              });
              await processIsolir(member, company, getInvoice);
            }
          }
          return;
        } catch (error) {
          console.error(`[SuspendWorker] Child Error (Member ${memberId}):`, error.message);
          throw error;
        }
      }
    },
    {
      connection,
      lockDuration: 60000, // 1 Menit pengerjaan per job
      lockRenewTime: 15000,
      maxStalledCount: 3,
      concurrency: 5, // Proses 5 member sekaligus secara paralel
    },
  );

  worker.on("failed", (job, err) => {
    console.error(`[SuspendMember] Job ${job?.id} failed for company ${companyId}:`, err.message);
  });

  starterWorkerList.set(companyId, worker);
  
  // Daftarkan Queue untuk digunakan Parent
  if (!starterQueueList.has(companyId)) {
    starterQueueList.set(companyId, new Queue(`SuspendMember-${companyId}`, { connection }));
  }
};

/**
 * Fungsi pembantu untuk melakukan isolir ke MikroTik
 */
async function processIsolir(member, company, invoice) {
  const vendor = await Vendor.findOne({
    where: { id: member.vendorId },
    include: [{ model: VendorMikrotik, required: true }]
  });

  if (!vendor || !vendor.vendor_mikrotik) return;
  const getInvoiceLastUpdate = await HistoryPayment.findOne({
    where : {
      id : invoice.id
    }
  })

  if(getInvoiceLastUpdate && (getInvoiceLastUpdate?.status == 'SUCCESS' || getInvoiceLastUpdate?.status == 'CANCEL')) return;

  const clientMikrotik = new RouterOSAPI(paramsLogins(vendor.vendor_mikrotik));
  
  try {
    await clientMikrotik.connect();
    await Member.update({ isolir: true }, { where: { id: member.id } });
    await isolateCustomer({
      clientMikrotik: clientMikrotik,
      getMember: member.get({ plain: true }),
      connectionType: member.memberType,
      isolir: true,
      isDisabled: false,
    });
    console.log(`[SuspendWorker] Success isolated ${member.username}`);
  } catch (error) {
    await LogActivity.create({
      title: `Isolir ${member.user?.name} Gagal`,
      method: "POST",
      payload: JSON.stringify({ memberId: member.id, invoiceId: invoice.id, error: error.toString() }),
      icon: "pi pi-user-minus",
      severity: "error",
      message: `Pastikan MikroTik terhubung`,
      action: "isolate_failed",
      userId: company.userId,
    });
  } finally {
    clientMikrotik.close();
  }
}

// ------------------------------------------------------------------
// HELPER PER-CONDITION (Notification Logic)
// ------------------------------------------------------------------

async function checkMemberDuedateWithSuspend(data) {
  try {
    const { memberData, company, billingData, messageWhatsappIsolir, messageWhatsappDueDate, getInvoice, replacements, whatsappModule } = data;

    if (billingData.isWhatsapp && whatsappModule) {
      const waType = (billingData.autoSuspend && memberData.autoSuspend) ? "isolir" : "duedate";
      let target = [{
        number: formatWhatsAppNumber(memberData.whatsappNo),
        message: waType === "isolir" ? messageWhatsappIsolir : messageWhatsappDueDate,
        originalMessage: waType === "isolir" ? billingData.messageWhatsappIsolir : billingData.messageWhatsappDueDate,
        replacements,
        type: waType,
        templateName: waType === "isolir" ? (billingData.tplIsolir || undefined) : (billingData.tplDueDate || undefined),
      }];

      if (target[0].message && target[0].message !== "null") {
        const waType = target[0].type;
        const invoiceIdPattern = `%"invoiceId":${getInvoice.id},%`;
        const invoiceIdEndPattern = `%"invoiceId":${getInvoice.id}}%`;
        const alreadySent = await LogActivity.findOne({
          where: {
            action: `wa_${waType}_sent`,
            [Op.or]: [
              { payload: { [Op.like]: invoiceIdPattern } },
              { payload: { [Op.like]: invoiceIdEndPattern } },
            ],
          },
        });
        if (alreadySent) return true;

        if (whatsappModule.deviceType === "waba_official" || whatsappModule.deviceType === "apico" || whatsappModule.deviceType === "waba_official" || (whatsappModule.deviceType === "general" && whatsappModule.isWaba)) {
          await WhatsappClient.sendMessage(target, whatsappModule.token, undefined, whatsappModule.id);
        } else {
          await createJobsWhatsappSuspend({ companyId: company.vendorCode, token: whatsappModule.token, body: target, invoiceId: getInvoice.id, deviceId: whatsappModule.id });
        }
        await LogActivity.create({
          title: `WA ${waType} terkirim ke ${memberData.user?.name || memberData.customerCode}`,
          method: "WHATSAPP",
          payload: JSON.stringify({ memberId: memberData.id, invoiceId: getInvoice.id, type: waType }),
          icon: waType === "isolir" ? "pi pi-user-minus" : "pi pi-calendar",
          severity: "info",
          message: `Notifikasi ${waType} untuk invoice ${getInvoice.id}`,
          action: `wa_${waType}_sent`,
          userId: company.userId,
        });
        sendNotifUser([memberData.userId], { type: "notif_billing", title: "Tagihan Masuk", message: target[0].message, url: `${process.env.HOST_FRONTEND}/member_payment?code=${getInvoice.invoiceId}` });
        sendNotification({ userId: memberData.userId, title: "Tagihan Masuk", description: target[0].message, slug: "payment_subscription", payload: JSON.stringify({ type: "whatsapp", data: { memberId: memberData.id }, invoiceId: getInvoice.id }) });
      }
    }
    return true;
  } catch (error) { console.error(error); return false; }
}

async function checkMemberDuedate(data) {
  try {
    const { memberData, company, billingData, messageWhatsappDueDate, getInvoice, replacements, whatsappModule } = data;
    if (billingData.isWhatsapp && whatsappModule) {
      let target = [{
        number: formatWhatsAppNumber(memberData.whatsappNo),
        message: messageWhatsappDueDate,
        originalMessage: billingData.messageWhatsappDueDate,
        replacements,
        type: "duedate",
        templateName: billingData.tplDueDate || undefined,
      }];
      if (target[0].message && target[0].message !== "null") {
        const invoiceIdPattern = `%"invoiceId":${getInvoice.id},%`;
        const invoiceIdEndPattern = `%"invoiceId":${getInvoice.id}}%`;
        const alreadySent = await LogActivity.findOne({
          where: {
            action: "wa_duedate_sent",
            [Op.or]: [
              { payload: { [Op.like]: invoiceIdPattern } },
              { payload: { [Op.like]: invoiceIdEndPattern } },
            ],
          },
        });
        if (alreadySent) return true;

        if (whatsappModule.deviceType === "waba_official" || whatsappModule.deviceType === "apico" || whatsappModule.deviceType === "waba_official" || (whatsappModule.deviceType === "general" && whatsappModule.isWaba)) {
          await WhatsappClient.sendMessage(target, whatsappModule.token, undefined, whatsappModule.id);
        } else {
          await createJobsWhatsappSuspend({ companyId: company.vendorCode, token: whatsappModule.token, body: target, invoiceId: getInvoice.id, deviceId: whatsappModule.id });
        }
        await LogActivity.create({
          title: `WA duedate terkirim ke ${memberData.user?.name || memberData.customerCode}`,
          method: "WHATSAPP",
          payload: JSON.stringify({ memberId: memberData.id, invoiceId: getInvoice.id, type: "duedate" }),
          icon: "pi pi-calendar",
          severity: "info",
          message: `Notifikasi duedate untuk invoice ${getInvoice.id}`,
          action: "wa_duedate_sent",
          userId: company.userId,
        });
        sendNotifUser([memberData.userId], { type: "notif_billing", title: "Tagihan Jatuh Tempo", message: messageWhatsappDueDate, url: `${process.env.HOST_FRONTEND}/member_payment?code=${getInvoice.invoiceId}` });
        sendNotification({ userId: memberData.userId, title: "Tagihan Jatuh Tempo", description: messageWhatsappDueDate, slug: "payment_subscription", payload: JSON.stringify({ type: "whatsapp", data: { memberId: memberData.id }, invoiceId: getInvoice.id }) });
      }
    }
    return true;
  } catch (error) { console.error(error); return false; }
}

async function checkMemberSuspend(data) {
  try {
    const { memberData, company, billingData, messageWhatsappIsolir, getInvoice, replacements, whatsappModule } = data;
    if (billingData.isWhatsapp && whatsappModule) {
      let target = [{
        number: formatWhatsAppNumber(memberData.whatsappNo),
        message: messageWhatsappIsolir,
        originalMessage: billingData.messageWhatsappIsolir,
        replacements,
        type: "isolir",
        templateName: billingData.tplIsolir || undefined,
      }];
      if (target[0].message && target[0].message !== "null") {
        const invoiceIdPattern = `%"invoiceId":${getInvoice.id},%`;
        const invoiceIdEndPattern = `%"invoiceId":${getInvoice.id}}%`;
        const alreadySent = await LogActivity.findOne({
          where: {
            action: "wa_isolir_sent",
            [Op.or]: [
              { payload: { [Op.like]: invoiceIdPattern } },
              { payload: { [Op.like]: invoiceIdEndPattern } },
            ],
          },
        });
        if (alreadySent) return true;

        if (whatsappModule.deviceType === "waba_official" || whatsappModule.deviceType === "apico" || whatsappModule.deviceType === "waba_official" || (whatsappModule.deviceType === "general" && whatsappModule.isWaba)) {
          await WhatsappClient.sendMessage(target, whatsappModule.token, undefined, whatsappModule.id);
        } else {
          await createJobsWhatsappSuspend({ companyId: company.vendorCode, token: whatsappModule.token, body: target, invoiceId: getInvoice.id, deviceId: whatsappModule.id });
        }
        await LogActivity.create({
          title: `WA isolir terkirim ke ${memberData.user?.name || memberData.customerCode}`,
          method: "WHATSAPP",
          payload: JSON.stringify({ memberId: memberData.id, invoiceId: getInvoice.id, type: "isolir" }),
          icon: "pi pi-user-minus",
          severity: "info",
          message: `Notifikasi isolir untuk invoice ${getInvoice.id}`,
          action: "wa_isolir_sent",
          userId: company.userId,
        });
        sendNotifUser([memberData.userId], { type: "notif_billing", title: "Layanan Terisolir", message: messageWhatsappIsolir, url: `${process.env.HOST_FRONTEND}/member_payment?code=${getInvoice.invoiceId}` });
        sendNotification({ userId: memberData.userId, title: "Layanan Terisolir", description: messageWhatsappIsolir, slug: "payment_subscription", payload: JSON.stringify({ type: "whatsapp", data: { memberId: memberData.id }, invoiceId: getInvoice.id }) });
      }
    }
    return true;
  } catch (error) { console.error(error); return false; }
}
