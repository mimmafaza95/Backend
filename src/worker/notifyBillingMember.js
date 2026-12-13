import { Worker, Queue } from "bullmq";
import { DateTime } from "luxon";
import { transporter } from "../config/Mailer.js";
import VendorSmtp from "../models/VendorSmtp.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import { sendNotification, formatWhatsAppNumber, generateInvoiceIDCustomer } from "../helper/HelperAll.js";
import WhatsappModule from "../models/WhatsappModule.js";
import HistoryPayment from "../models/HistoryPayment.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Member from "../models/Member.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import Vendor from "../models/Vendor.js";
import VendorSubscription from "../models/VendorSubscription.js";
import TaxMasters from "../models/TaxModule.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import VendorBilling from "../models/VendorBilling.js";
import Users from "../models/Users.js";
import DiscountMasters from "../models/DiscountMasters.js"; // Import DiscountMasters
import { Op } from "sequelize";

import * as Sentry from "@sentry/node";
import RekeningVendor from "../models/RekeningVendor.js";
import { sendNotifUser } from "../helper/WebPush.js";

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const starterWorkerList = new Map();
const starterQueueList = new Map();



export const startBillingMember = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return; // ⬅️ SKIP
  }

  const worker = new Worker(
    `billingQueue-${companyId}`,
    async (job) => {
      console.log(
        `[BillingWorker-${companyId}] Picking up job: ${job.name} (ID: ${job.id})`,
      );
      
      // Defensive check: ensure job.data exists
      if (!job || !job.data) {
        console.warn(`[BillingWorker-${companyId}] Job has no data, skipping.`);
        return { message: "Job has no data, skipping." };
      }
      
      const { type } = job.data;

      // CASE 1: Trigger Billing (Mass Dispatcher)
      // ==========================================
      if (type === "TRIGGER_BILLING") {
        const { billingId, userId } = job.data;
        console.log(`[BillingWorker-${companyId}] Processing TRIGGER_BILLING for billingId: ${billingId}`);

        try {
          const billing = await VendorBilling.findByPk(billingId);
          if (!billing || !billing.isActive) {
            console.warn(`[BillingWorker-${companyId}] Billing not found or inactive, skipping.`);
            return { message: "Billing not found or inactive" };
          }

          const company = await CompanyInformation.findOne({
            where: { vendorCode: companyId },
          });
          if (!company) {
            console.warn(`[BillingWorker-${companyId}] Company information not found for code: ${companyId}`);
            return { message: "Company not found" };
          }

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });

          if (getAllVendor.length === 0) {
            console.log(`[BillingWorker-${companyId}] No vendors found for company ${company.id}`);
            return { message: "No vendors found" };
          }

          const timeZone = company.timeZone || "Asia/Jakarta";
          const tanggalSekarang = DateTime.now().setZone(timeZone);
          const currentDayInt = Number(tanggalSekarang.toFormat("dd"));

          // Filter member yang perlu ditagih hari ini (patokan dari tanggal pelanggan)
          let memberCriteria = {
            vendorId: { [Op.in]: getAllVendor.map((v) => v.id) },
            status: 1,
            billingDate: String(currentDayInt),
          };

          const members = await Member.findAll({
            where: memberCriteria,
            include: [
              {
                model: HistoryPayment,
                where: { monthYear: tanggalSekarang.toFormat("yyyy-MM") },
                attributes: ["id", "monthYear", "status", "invoiceId", "referencePayment", "amount", "totalAmount"],
                required: false,
              },
              { model: Users, required: true, attributes: ["id", "name", "email"] },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
            ],
          });

          if (members.length === 0) return { message: "No members to notify" };

          if (!starterQueueList.has(companyId)) {
            starterQueueList.set(
              companyId,
              new Queue(`billingQueue-${companyId}`, { connection }),
            );
          }
          const queue = starterQueueList.get(companyId);

          for (const member of members) {
            await queue.add("billing-notification", {
              type: "BILLING_NOTIFICATION",
              companyId: companyId,
              itemMember: member.get({ plain: true }),
              billingData: billing.get({ plain: true }),
            }, {
              attempts: 3,
              backoff: { type: "exponential", delay: 60000 },
              removeOnFail: { count: 50 },
            });
          }
          return { message: `Queued ${members.length} notifications` };
        } catch (error) {
          console.error(`[BillingWorker-${companyId}] Trigger Error:`, error);
          throw error;
        }
      }

      // CASE 2: Individual Member Notification
      // ==========================================
      try {
        let { itemMember, billingData } = job.data;

        // Validasi data individu
        if (!billingData || !billingData.id || !itemMember) {
          console.warn(`[BillingWorker-${companyId}] Invalid job data for notification, skipping.`);
          return { message: "Invalid job data, skipping." };
        }

        await new Promise((resolve) => setTimeout(resolve, 1000));

        const getBilling = await VendorBilling.findOne({
          where: {
            id: billingData.id,
          },
        });
        if (!getBilling) return { message: "Billing vendor not found" };
        
        const company = await CompanyInformation.findOne({
          where: {
            userId: getBilling.userId,
          },
        });
        if (!company) return { message: "Company not found" };

        const getDevice = await WhatsappModule.findOne({
          where: {
            id: getBilling.whatsappModuleId,
          },
          raw: true,
          nest: true,
        });

        if (!itemMember || !itemMember.history_payments || itemMember.history_payments.length === 0) {
          return { message: "No history payment data available for member" };
        }

        const rawDates = new Set();
        const mainInvoice = itemMember.history_payments[0];
        
        if (mainInvoice) {
          rawDates.add(mainInvoice.monthYear);
          
          const processReferences = async (refIdsStr) => {
            if (!refIdsStr) return;
            const ids = String(refIdsStr).split(",").map(id => id.trim()).filter(id => id);
            if (ids.length === 0) return;

            const refs = await HistoryPayment.findAll({
              where: { 
                id: { [Op.in]: ids },
                status: { [Op.not]: "SUCCESS" }
              },
              attributes: ["monthYear", "referencePayment", "status"],
              raw: true,
            });

            for (const ref of refs) {
              rawDates.add(ref.monthYear);
              if (ref.referencePayment) {
                await processReferences(ref.referencePayment);
              }
            }
          };

          await processReferences(mainInvoice.referencePayment);
        }

        const billingDay = Number(itemMember.billingDate);
        let listTanggal = [...rawDates]
          .sort()
          .map((m) => {
            const dateObj = DateTime.fromISO(m).setZone(company.timeZone);
            const safeDay = Math.min(billingDay, dateObj.daysInMonth);
            return dateObj.set({ day: safeDay })
              .setLocale("id")
              .toFormat("dd MMMM yyyy");
          });

        const getInvoice = await HistoryPayment.findOne({
          where: {
            memberId: itemMember.id,
            monthYear: DateTime.now().toFormat("yyyy-MM"),
          },
        });
        
        if (!getInvoice) {
          return { message: "Invoice not found for current month, skipping notification." };
        }
        
        // Calculate Tax and Total
        const currentInvoice = getInvoice.get({ plain: true });
        let price = parseFloat(itemMember.price || 0);
        let taxAmount = 0;

        if (currentInvoice && currentInvoice.status == "PENDING") {
          let baseAmount = parseFloat(currentInvoice.amount || price);
          let totalAmount = parseFloat(currentInvoice.totalAmount || baseAmount);

          if (!currentInvoice.totalAmount) {
            let discountAmount = 0;
            const details = await HistoryPaymentDetail.findAll({
              where: { historyPaymentId: currentInvoice.id },
            });

            const taxDetail = details.find((d) => d.title.includes("PPN"));
            const discDetail = details.find((d) => d.title.includes("Diskon"));

            if (discDetail) discountAmount = Math.abs(parseFloat(discDetail.amount));

            let priceAfterDiscount = baseAmount - discountAmount;
            if (priceAfterDiscount < 0) priceAfterDiscount = 0;

            if (taxDetail) taxAmount = Math.abs(parseFloat(taxDetail.amount));

            if (itemMember.taxable && taxDetail && !itemMember.inclusiveTax) {
              totalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
            } else {
              totalAmount = priceAfterDiscount;
            }
          } else {
            const details = await HistoryPaymentDetail.findAll({
              where: { historyPaymentId: currentInvoice.id },
            });
            const taxDetail = details.find((d) => d.title.includes("PPN"));
            if (taxDetail) taxAmount = Math.abs(parseFloat(taxDetail.amount));
          }

          // LOGIKA KEBIJAKAN BIAYA ADMIN (Sesuai getBilling)
          const getRekening = await RekeningVendor.findOne({
            where: { userId: company.userId },
          });

          const policy = getRekening?.feePolicy || "full";
          const cap = parseFloat(getRekening?.customerAdminFee || 0);
          
          // Tentukan apakah ini dianggap manual (untuk tujuan tampilan biaya admin)
          const isManual = currentInvoice.paymentMethod 
            ? currentInvoice.paymentMethod.startsWith("MANUAL_") 
            : (parseFloat(currentInvoice.uniqueCode || 0) > 0);

          let realAdminFee = 0;
          if (policy === "free" || isManual) {
            // Jika manual, gunakan adminFee dari DB (biasanya 0)
            realAdminFee = parseFloat(currentInvoice.adminFee || 0);
          } else if (policy === "subsidi") {
            // Jika belum ada link pembayaran, anggap cap (Preview)
            // Jika sudah ada link (Tripay), biasanya gFee sudah tersimpan di gatewayFee atau adminFee
            realAdminFee = currentInvoice.paymentUrl ? parseFloat(currentInvoice.adminFee || 0) : cap;
          } else {
            // Full: Ambil yang ada di DB atau cap jika baru
            realAdminFee = currentInvoice.paymentUrl ? parseFloat(currentInvoice.adminFee || 0) : cap;
          }

          totalAmount = parseFloat(currentInvoice.totalAmount || baseAmount) + realAdminFee + parseFloat(currentInvoice.uniqueCode || 0);

          const billingDay = Number(itemMember.billingDate);
          const dueDateInterval = itemMember.dueDateInterval !== undefined && itemMember.dueDateInterval !== null ? Number(itemMember.dueDateInterval) : 5;

          const invoiceMonth = DateTime.fromISO(currentInvoice.monthYear).setZone(company.timeZone);
          const billingDateTime = invoiceMonth.set({ day: Math.min(billingDay || 1, invoiceMonth.daysInMonth) });
          const dueDate = billingDateTime.plus({ days: dueDateInterval });

          let replacements = {
            nama_pelanggan: itemMember.user?.name || "-",
            id_pelanggan: itemMember.customerCode || "-",
            wilayah: itemMember.vendorRegion?.name || "-",
            odp: itemMember.vendor_odp?.name || "-",
            paket: itemMember.vendor_package?.name || "-",
            harga_paket: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(price),
            jumlah_tagihan: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(totalAmount),
            company_email: company.email || "-",
            company_whatsapp: company.whatsappNo || "-",
            company_name: company.name || "-",
            ppn: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(taxAmount),
            expired_date: dueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            jatuh_tempo: dueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            jatuhtempo: dueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            jatuhTempo: dueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            tanggal_tagihan: listTanggal.join(", "),
            payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${currentInvoice.invoiceId}`,
            contact: company.email,
            total : new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(totalAmount),
            invoice_id : currentInvoice.invoiceId
          };

          let dataMessageMobile = getBilling.messageWhatsapp?.toString();
          dataMessageMobile = dataMessageMobile.replace(/\[([^\]]+)\]/g, (match, key) => replacements[key.trim().toLowerCase()] || match);

          if (getBilling.isEmail) {
            const smtpData = await VendorSmtp.findOne({ where: { id: (job.data.billingData.vendorSmtpId || getBilling.vendorSmtpId) }, raw: true });
            if (smtpData) {
              let dataMessageEmail = `${job.data.billingData.messageEmail || getBilling.messageEmail}`;
              dataMessageEmail = dataMessageEmail.replace(/\[([^\]]+)\]/g, (match, key) => replacements[key.trim().toLowerCase()] || match);
              const transports = transporter(smtpData.host, smtpData.email, smtpData.password, smtpData.port);
              transports.sendMail({
                from: `${company.name} <${smtpData.email}>`,
                to: itemMember.user.email,
                subject: "Tagihan Pembayaran",
                context: { vendorLogo: company.vendorLogo ?? `https://billing.mybridge.co.id/img/logo.png`, content: dataMessageEmail },
                template: "reminder_member",
              }).catch(err => console.error("Email error:", err));
            }
          }

          if (getBilling.isWhatsapp && getBilling.messageWhatsapp && getDevice) {
            if (itemMember.whatsappNo && itemMember.whatsappNo != "null") {
              if (getDevice.deviceType === "apico") {
                const sendResult = await WhatsappClient.sendMessage([{
                  number: formatWhatsAppNumber(itemMember.whatsappNo),
                  message: getBilling.messageWhatsapp,
                  originalMessage: getBilling.messageWhatsapp,
                  replacements,
                  type: "billing",
                  templateName: getBilling.tplBilling || undefined,
                }], getDevice.token, undefined, getDevice.id);
                if (!sendResult.success) {
                  console.error(`[BillingWorker] Gagal kirim WA apico ke ${itemMember.whatsappNo}: ${sendResult.message}`);
                }
              } else if (getDevice.deviceType === "general" && getDevice.isWaba) {
                const sendResult = await WhatsappClient.sendMessage([{
                  number: formatWhatsAppNumber(itemMember.whatsappNo),
                  message: dataMessageMobile,
                  templateName: getBilling.tplBilling || undefined,
                  parameters: Object.values(replacements).map(v => ({
                    type: "text",
                    text: String(v || "-").replace(/[\n\r\t]+/g, " ").trim().slice(0, 1024)
                  })),
                }], getDevice.token, undefined, getDevice.id);
                if (!sendResult.success) {
                  console.error(`[BillingWorker] Gagal kirim WA general WABA ke ${itemMember.whatsappNo}: ${sendResult.message}`);
                }
              } else {
                // Device lain (waba_official / official / general non-WABA):
                // kirim originalMessage + replacements agar parameter template Meta sesuai
                let dataMessage = getBilling.messageWhatsapp?.toString();
                dataMessage = dataMessage.replace(/\[([^\]]+)\]/g, (match, key) => replacements[key.trim().toLowerCase()] || match);
                if (dataMessage && dataMessage != "null") {
                  const sendResult = await WhatsappClient.sendMessage([{
                    number: formatWhatsAppNumber(itemMember.whatsappNo),
                    message: dataMessage,
                    originalMessage: getBilling.messageWhatsapp?.toString(),
                    replacements,
                    templateName: getBilling.tplBilling || undefined,
                  }], getDevice.token, undefined, getDevice.id);
                  if (!sendResult.success) {
                    console.error(`[BillingWorker] Gagal kirim WA ke ${itemMember.whatsappNo}: ${sendResult.message}`);
                  }
                }
              }
            }
          }

          if (getBilling.messageWhatsapp) {
            sendNotifUser([itemMember.userId], {
              type: "notif_billing",
              title: "Tagihan Masuk",
              message: dataMessageMobile ?? "Tagihan internet telah tersedia.",
              url: process.env.HOST_FRONTEND + "/member_payment?code=" + currentInvoice.invoiceId,
            });
            await sendNotification({
              title: "Tagihan Pembayaran",
              description: dataMessageMobile ?? "Tagihan internet telah tersedia.",
              slug: "payment_subscription",
              payload: JSON.stringify({ invoiceId: currentInvoice.invoiceId, amount: currentInvoice.amount }),
              route: "/member/history_payment/" + currentInvoice.invoiceId,
              userId: itemMember.userId,
            });
          }
          return replacements;
        }
        return { message: "Invoice not in PENDING status, skipping notification." };
      } catch (error) {
        console.error(error);
        throw error;
      }
    },
    {
      connection,
    },
  );

  worker.on("completed", (job) => {
    console.log(`[BillingQueue] Job ${job.id} completed for company ${companyId}`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[BillingQueue] Job ${job?.id} failed for company ${companyId}:`, err.message);
  });

  starterWorkerList.set(companyId, worker);
};


