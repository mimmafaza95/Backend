import { Worker, Queue } from "bullmq";
import { DateTime } from "luxon";
import { transporter } from "../config/Mailer.js";
import VendorSmtp from "../models/VendorSmtp.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import { sendNotification } from "../helper/HelperAll.js";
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
import { generateInvoiceIDCustomer } from "../helper/HelperAll.js";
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

      // CASE 2: Individual Member Notification
      // ==========================================
      try {
        let { itemMember, billingData, billingDate } = job.data;

        // Cegah crash apabila dikirim job bertipe lain atau job lama (seperti TRIGGER_BILLING) yang tidak memiliki billingData
        if (!billingData || !billingData.id) {
          console.warn(`[BillingWorker-${companyId}] Job missing billingData or billingData.id, skipping.`);
          return { message: "No billingData or billingData.id provided, skipping." };
        }

        if (!itemMember) {
          console.warn(`[BillingWorker-${companyId}] Job missing itemMember, skipping.`);
          return { message: "No itemMember provided, skipping." };
        }

        await new Promise((resolve) => setTimeout(resolve, 1000));

        const getBilling = await VendorBilling.findOne({
          where: {
            id: billingData.id,
          },
        });
        if (!getBilling) return { message: "Billing vendor not found" };
        
        console.log("Processing billing notification for:", getBilling.id);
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
        let refId = itemMember.history_payments[0].referencePayment;
        rawDates.add(itemMember.history_payments[0].monthYear);
        for (let i = 0; i < 20 && refId; i++) {
          const ref = await HistoryPayment.findOne({
            where: { id: refId },
            attributes: ["monthYear", "referencePayment", "status"],
            raw: true,
            nest: true,
          });
          if (!ref || ref.status === "SUCCESS") break;
          rawDates.add(ref.monthYear);
          refId = ref.referencePayment;
        }

        let listTanggal = [...rawDates]
          .sort()
          .map((m) =>
            DateTime.fromISO(m)
              .setLocale("id")
              .setZone(company.timeZone)
              .toFormat("MMMM yyyy"),
          );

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
          let totalAmount = parseFloat(
            currentInvoice.totalAmount || baseAmount,
          );

          // If totalAmount is not yet calculated in DB, calculate it now
          if (!currentInvoice.totalAmount) {
            // Jika totalAmount belum dihitung (fallback), hitung dari baseAmount
            let discountAmount = 0;
            // Cari data diskon dari HistoryPaymentDetail jika ada
            const details = await HistoryPaymentDetail.findAll({
              where: { historyPaymentId: currentInvoice.id },
            });

            const taxDetail = details.find((d) => d.title.includes("PPN"));
            const discDetail = details.find((d) => d.title.includes("Diskon"));

            if (discDetail)
              discountAmount = Math.abs(parseFloat(discDetail.amount));

            let priceAfterDiscount = baseAmount - discountAmount;
            if (priceAfterDiscount < 0) priceAfterDiscount = 0;

            if (taxDetail) {
              taxAmount = Math.abs(parseFloat(taxDetail.amount));
            }

            if (itemMember.taxable && taxDetail && !itemMember.inclusiveTax) {
              totalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
            } else {
              totalAmount = priceAfterDiscount;
            }

            // Tambahkan Biaya Admin
            if (currentInvoice.adminFee) {
              totalAmount += parseFloat(currentInvoice.adminFee);
            }
          } else {
            // Jika sudah ada totalAmount dari DB, ambil detail pajak dari HistoryPaymentDetail
            const details = await HistoryPaymentDetail.findAll({
              where: { historyPaymentId: currentInvoice.id },
            });
            const taxDetail = details.find((d) => d.title.includes("PPN"));
            if (taxDetail) {
              taxAmount = Math.abs(parseFloat(taxDetail.amount));
            }
          }

          const billingDay = Number(
            itemMember.billingDate || getBilling.billingDate,
          );
          const dueDateInterval =
            itemMember.dueDateInterval !== undefined &&
            itemMember.dueDateInterval !== null
              ? Number(itemMember.dueDateInterval)
              : 5;

          const billingDateTime = DateTime.now()
            .setZone(company.timeZone)
            .set({ day: billingDay });
          const dueDate = billingDateTime.plus({ days: dueDateInterval });

          let replacements = {
            nama_pelanggan: itemMember.user?.name || "-",
            id_pelanggan: itemMember.customerCode || "-",
            wilayah: itemMember.vendorRegion?.name || "-",
            odp: itemMember.vendor_odp?.name || "-",
            paket: itemMember.vendor_package?.name || "-",
            harga_paket: new Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
              maximumFractionDigits: 0,
            }).format(price),
            jumlah_tagihan: new Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
              maximumFractionDigits: 0,
            }).format(totalAmount),
            company_email: company.email || "-",
            company_whatsapp: company.whatsappNo || "-",
            company_name: company.name || "-",
            username: itemMember.username || "-",
            password: itemMember.password || "-",
            ppn: new Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
              maximumFractionDigits: 0,
            }).format(taxAmount),
            total: new Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
              maximumFractionDigits: 0,
            }).format(totalAmount),
            jatuh_tempo: dueDate.setLocale("id").toFormat("dd MMMM yyyy"),
            tanggal_tagihan: listTanggal.join(", "),
            billing_date: billingDate, // backward compatibility
            expired_date: dueDate.setLocale("id").toFormat("dd MMMM yyyy"), // backward compatibility
            payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${currentInvoice.invoiceId}`,
            contact: company.email,
          };

          let dataMessageMobile = getBilling.messageWhatsapp?.toString();
          dataMessageMobile = dataMessageMobile.replace(
            /\[([^\]]+)\]/g,
            function (match, key) {
              return replacements[key] || match;
            },
          );

          if (getBilling.isEmail) {
            const smtpData = await VendorSmtp.findOne({
              where: {
                id: billingData.vendorSmtpId,
              },
              raw: true,
              nest: true,
            });

            let dataMessageEmail = `${billingData.messageEmail}`;
            dataMessageEmail = dataMessageEmail.replace(
              /\[([^\]]+)\]/g,
              function (match, key) {
                return replacements[key] || match;
              },
            );

            const transports = transporter(
              smtpData.host,
              smtpData.email,
              smtpData.password,
              smtpData.port,
            );
            transports.sendMail({
              from: `${company.name} <${smtpData.email}>`,
              to: itemMember.user.email,
              subject: "Tagihan Pembayaran",
              context: {
                vendorLogo:
                  company.vendorLogo ?? `https://wiku.app/img/wiku.png`,
                content: dataMessageEmail,
              },
              template: "reminder_member",
            });
          }

          if (getBilling.isWhatsapp && getBilling.messageWhatsapp) {
            if (getDevice) {
              let dataMessage = getBilling.messageWhatsapp?.toString();
              dataMessage = dataMessage.replace(
                /\[([^\]]+)\]/g,
                function (match, key) {
                  return replacements[key] || match;
                },
              );
              if (
                itemMember.whatsappNo &&
                dataMessage &&
                dataMessage != "null" &&
                dataMessage != null
              ) {
                let target = [
                  {
                    number: itemMember.whatsappNo?.toString(),
                    message: dataMessage,
                  },
                ];
                await WhatsappClient.sendMessage(target, getDevice.token);
              }
            }
          }

          if (getBilling.messageWhatsapp) {
            sendNotifUser([itemMember.userId], {
              type: "notif_billing",
              title: "Tagihan Masuk",
              message:
                dataMessageMobile ??
                "Tagihan pembayaran untuk layanan internet Anda telah tersedia.",
              url:
                process.env.HOST_FRONTEND +
                "/member_payment?code=" +
                itemMember.history_payments[0].invoiceId,
            });
          }

          if (getBilling.messageWhatsapp) {
            await sendNotification({
              title: "Tagihan Pembayaran",
              description:
                dataMessageMobile ??
                "Tagihan pembayaran untuk layanan internet Anda telah tersedia.",
              slug: "payment_subscription",
              payload: JSON.stringify({
                invoiceId: itemMember.history_payments[0].invoiceId,
                amount: itemMember.history_payments[0].amount,
              }),
              route:
                "/member/history_payment/" +
                itemMember.history_payments[0].invoiceId,
              userId: itemMember.userId,
            });
          }
          return replacements;
        }

        return {
          message: "Invoice not in PENDING status, skipping notification.",
        };
      } catch (error) {
        console.log(error);
        throw error;
      }
    },
    {
      connection,
      // Delay ditangani saat memasukkan job ke antrian (Staggered Delay 1-3 menit)
    },
  );

  worker.on("completed", (job) => {
    console.log(
      `[BillingQueue] Job ${job.id} completed for company ${companyId}`,
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[BillingQueue] Job ${job?.id} failed for company ${companyId}:`,
      err.message,
    );
  });

  starterWorkerList.set(companyId, worker);
};
