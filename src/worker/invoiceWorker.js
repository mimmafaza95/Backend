import { Worker } from "bullmq";
import Redis from "ioredis";
import { DateTime } from "luxon";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";

import HistoryPayment from "../models/HistoryPayment.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import Users from "../models/Users.js";
import Member from "../models/Member.js";
import RekeningVendor from "../models/RekeningVendor.js";
import TaxMasters from "../models/TaxModule.js";
import DiscountMasters from "../models/DiscountMasters.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import VendorBilling from "../models/VendorBilling.js";

import { generateInvoiceIDCustomer } from "../helper/HelperAll.js";
import dotenv from "dotenv";
import Vendor from "../models/Vendor.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

export const startInvoiceGenerateQueue = (companyId) => {
  const queueName = `invoiceGenerate-${companyId}`;

  const worker = new Worker(
    queueName,
    async (job) => {
      const {
        memberId,
        billingUserId,
        vendorId,
        targetMonthYear,
        billMonthIso,
      } = job.data;
      console.log(job.data, "ini data job");
      try {
        const billMonth = DateTime.fromISO(billMonthIso);

        const currentMonthYear = billMonth.toFormat("yyyy-MM");
        const lastMonthYear = billMonth
          .minus({ months: 1 })
          .toFormat("yyyy-MM");

        const getMember = await Member.findOne({
          where: { id: memberId },
          include: [
            {
              model: HistoryPayment,
              where: {
                monthYear: { [Op.in]: [currentMonthYear, lastMonthYear] },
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
              required: false,
            },
            { model: Users, required: true, attributes: ["name", "email"] },
            { model: VendorRegion, as: "vendorRegion", required: false },
            { model: VendorOdp, required: false },
            { model: VendorPackage, required: false },
            { model: TaxMasters, required: false },
            { model: DiscountMasters, required: false },
          ],
        });
        if (!getMember) {
          console.log(`[InvoiceWorker] Member ${memberId} not found, skip.`);
          return;
        }

        const itemMember = getMember.get({ plain: true });

        // Logic History Payment
        let existingInvoice = itemMember.history_payments.find(
          (hp) => hp.monthYear === targetMonthYear,
        );

        if (!existingInvoice && itemMember.status == 1) {
          const [getRekening, getBilling] = await Promise.all([
            RekeningVendor.findOne({ where: { userId: billingUserId } }),
            VendorBilling.findOne({
              where: { userId: billingUserId },
              attributes: ["isUniqueCode"],
            }),
          ]);

          let initialAdminFee = 0;
          const feePolicy = getRekening?.feePolicy || "full";
          const customerAdminFee = parseFloat(
            getRekening?.customerAdminFee || 0,
          );

          if (feePolicy === "free" || feePolicy === "subsidi") {
            initialAdminFee = 0;
          } else {
            initialAdminFee = customerAdminFee || 0;
          }
          // Add 3-digit unique code if enabled (Logic Pencarian Angka Unik)
          if (getBilling?.isUniqueCode) {
            let uniqueCode;
            let isFound = false;
            let attempts = 0;
            const maxAttempts = 20;

            while (!isFound && attempts < maxAttempts) {
              uniqueCode = Math.floor(Math.random() * 999) + 1; // Range 1-999

              // Cek apakah ada invoice PENDING milik vendor ini yang punya paket & kode unik yang sama
              const collision = await HistoryPayment.findOne({
                where: {
                  status: "PENDING",
                  totalAmount: itemMember.price,
                  adminFee: uniqueCode,
                },
                attributes: ["id"],
                include: {
                  model: Vendor,
                  where: {
                    userId: billingUserId,
                  },
                  required: true
                },
              });

              if (!collision) {
                isFound = true;
              }
              attempts++;
            }
            initialAdminFee = uniqueCode;
          }

          const [createInvoice, created] = await HistoryPayment.findOrCreate({
            where: { memberId: itemMember.id, monthYear: targetMonthYear },
            defaults: {
              userId: itemMember.userId,
              amount: itemMember.price,
              title: `Tagihan bulan ${billMonth.toLocaleString({ month: "long", year: "numeric" })}`,
              status: "PENDING",
              adminFee: initialAdminFee,
              paymentType: "payment_subscription",
              name: itemMember.user.name,
              description: "Tagihan Internet " + itemMember.user.name,
              vendorId: vendorId || itemMember.vendorId,
              invoiceId: await generateInvoiceIDCustomer(),
            },
          });

          if (created) {
            const twoMonthsAgo = billMonth
              .minus({ months: 2 })
              .toFormat("yyyy-MM");
            const oldInvoices = await HistoryPayment.findAll({
              where: {
                memberId: itemMember.id,
                monthYear: { [Op.lt]: twoMonthsAgo },
                status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
              },
              attributes: ["id", "monthYear", "status"],
            });

            if (oldInvoices.length > 0) {
              await HistoryPayment.update(
                { status: "CANCEL" },
                {
                  where: { id: { [Op.in]: oldInvoices.map((inv) => inv.id) } },
                },
              );
            }

            const lastMonthStr = billMonth
              .minus({ months: 1 })
              .toFormat("yyyy-MM");
            const prevInvoice = await HistoryPayment.findOne({
              where: {
                memberId: itemMember.id,
                monthYear: lastMonthStr,
                status: { [Op.not]: "SUCCESS" },
              },
              order: [["createdAt", "DESC"]],
            });

            if (prevInvoice) {
              await createInvoice.update({
                amount:
                  parseFloat(prevInvoice.amount) + parseFloat(itemMember.price),
                referencePayment: prevInvoice.id,
              });
              await prevInvoice.update({ status: "CANCEL" });
            }

            const refreshedInv = await createInvoice.reload();
            let baseAmount = parseFloat(refreshedInv.amount);
            let totalAmount = baseAmount;
            let discountAmount = 0;
            let historyDetail = [];

            if (getMember?.discountMasterId && getMember?.discount_master) {
              const discount = getMember.discount_master;
              const discountStartDate = DateTime.fromISO(
                getMember.discountStartDate || "1970-01-01",
              );
              const invoiceDate = DateTime.fromISO(targetMonthYear + "-01");

              let isValid = true;
              if (invoiceDate < discountStartDate.startOf("month"))
                isValid = false;
              if (isValid && discount.endDate) {
                const discountEndDate = DateTime.fromISO(discount.endDate);
                if (invoiceDate > discountEndDate.endOf("month"))
                  isValid = false;
              }
              if (isValid && discount.durationMonths) {
                const diff = invoiceDate.diff(
                  discountStartDate,
                  "months",
                ).months;
                if (diff >= discount.durationMonths) isValid = false;
              }

              if (isValid && discount.isActive) {
                let val =
                  discount.discountType === "percentage"
                    ? baseAmount * (parseFloat(discount.discountValue) / 100)
                    : parseFloat(discount.discountValue);
                if (val > baseAmount) val = baseAmount;
                discountAmount = val;

                historyDetail.push({
                  title: `Diskon: ${discount.name}`,
                  amount: -discountAmount,
                  description: discount.description,
                  inclusiveTax: false,
                  showInvoice: true,
                });
              }
            }

            let priceAfterDiscount = baseAmount - discountAmount;
            if (priceAfterDiscount < 0) priceAfterDiscount = 0;
            totalAmount = priceAfterDiscount;

            if (getMember.taxable && getMember.tax_master) {
              const taxRate = getMember.tax_master.percentage / 100;
              if (itemMember.inclusiveTax) {
                const dpp = +(priceAfterDiscount / (1 + taxRate)).toFixed(2);
                const taxAmount = +(priceAfterDiscount - dpp).toFixed(2);
                historyDetail.push({
                  title: `Termasuk PPN (${parseFloat(getMember.tax_master.percentage)}%)`,
                  amount: taxAmount,
                  description: getMember.tax_master.description,
                  inclusiveTax: true,
                  showInvoice: true,
                });
              } else {
                const taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
                totalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
                historyDetail.push({
                  title: `PPN (${parseFloat(getMember.tax_master.percentage)}%)`,
                  amount: taxAmount,
                  description: getMember.tax_master.description,
                  inclusiveTax: false,
                  showInvoice: true,
                });
              }
            }

            if (historyDetail.length > 0) {
              await HistoryPaymentDetail.bulkCreate(
                historyDetail.map((d) => ({
                  ...d,
                  historyPaymentId: createInvoice.id,
                })),
              );
            }

            await createInvoice.update({ totalAmount });
          } else {
            console.log(
              `[InvoiceWorker] Invoice for member ${memberId} ${targetMonthYear} already created (prevented double).`,
            );
          }
        } else {
          console.log(
            `[InvoiceWorker] Invoice for member ${memberId} ${targetMonthYear} skipped (already exists or status != 1).`,
          );
        }
      } catch (error) {
        console.error(
          `[InvoiceWorker] Failed generating invoice for member ${memberId}:`,
          error,
        );
        Sentry.captureException(error);
        throw error;
      }
    },
    { connection, concurrency: 5 }, // Batasi 5 concurrency per worker
  );

  worker.on("completed", (job) => {
    // console.log(`[InvoiceWorker] Success parsing queue member ${job.data.memberId}`);
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[InvoiceWorker] Job failed queue member ${job.data?.memberId} : ${err.message}`,
    );
  });

  return worker;
};
