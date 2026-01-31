import { Worker } from "bullmq";
import { DateTime } from "luxon";
import { transporter } from "../config/Mailer.js";
import VendorSmtp from "../models/VendorSmtp.js";

import WhatsappClient from "../helper/WhatsapClient.js";
import { sendNotification } from "../helper/HelperAll.js";
import WhatsappModule from "../models/WhatsappModule.js";
import HistoryPayment from "../models/HistoryPayment.js";
import CompanyInformation from "../models/CompanyInformation.js";

const connection = {
  host: "127.0.0.1",
  port: 6379,
};

const starterWorkerList = new Map();

export const startBillingMember = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return; // ⬅️ SKIP
  }

  const worker = new Worker(
    `billingQueue-${companyId}`,
    async (job) => {
      let { itemMember, billingData, billingDate } = job.data;
      await new Promise((resolve) => setTimeout(resolve, 3000));

      const company = await CompanyInformation.findOne({
        where: {
          userId: billingData.userId,
        },
      });

      const getDevice = await WhatsappModule.findOne({
        where: {
          id: billingData.whatsappModuleId,
        },
        raw: true,
        nest: true,
      });

      await sendNotification({
        title: "Tagihan Pembayaran",
        description: `Kami ingin mengingatkan Anda bahwa tagihan pembayaran untuk layanan internet Anda telah tersedia.`,
        slug: "payment_subscription",
        payload: JSON.stringify({
          invoiceId: itemMember.history_payments[0].invoiceId,
          amount: itemMember.history_payments[0].amount,
          route: "",
        }),
        route:
          "/member/history_payment/" + itemMember.history_payments[0].invoiceId,
        userId: itemMember.userId,
      });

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

      // Calculate Tax and Total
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

      // Add Admin Fee if exists in the invoice
      if (itemMember.history_payments[0].adminFee) {
        totalAmount += parseFloat(itemMember.history_payments[0].adminFee);
      }

      const billingDay = Number(
        itemMember.billingDate || billingData.billingDate,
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
        jumlah_tagihan: new Intl.NumberFormat("id-ID", {
          style: "currency",
          currency: "IDR",
          maximumFractionDigits: 0,
        }).format(itemMember.history_payments[0].amount), // backward compatibility
        expired_date: dueDate.setLocale("id").toFormat("dd MMMM yyyy"), // backward compatibility
        payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${itemMember.history_payments[0].invoiceId}`,
        contact: company.email,
      };
      console.log(replacements, "replacements");

      if (billingData.isEmail) {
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
            vendorLogo: company.vendorLogo ?? `https://wiku.my.id/img/wiku.png`,
            content: dataMessageEmail,
          },
          template: "reminder_member",
        });
      }

      if (billingData.isWhatsapp) {
        if (getDevice) {
          let dataMessage = billingData.messageWhatsapp?.toString();
          dataMessage = dataMessage.replace(
            /\[([^\]]+)\]/g,
            function (match, key) {
              return replacements[key] || match;
            },
          );
          console.log(dataMessage, "dataMessage");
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

      return replacements;
    },
    {
      connection,
      limiter: {
        max: 1,
        duration: 120000, // 2 menit PER COMPANY
      },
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
