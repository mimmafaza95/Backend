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
import db from "../config/database.js";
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

          // Add 3-digit unique code if enabled (Logic Pencarian Angka Unik)
          // 1. Hitung jumlah bulan tunggakan sejak SUCCESS terakhir
          const lastSuccess = await HistoryPayment.findOne({
            where: { memberId: itemMember.id, status: "SUCCESS" },
            order: [["monthYear", "DESC"]],
            attributes: ["monthYear"],
          });

          const monthYearFilter = lastSuccess
            ? { [Op.gt]: lastSuccess.monthYear, [Op.lt]: targetMonthYear }
            : { [Op.lt]: targetMonthYear };

          const unpaidMonthCount = await HistoryPayment.count({
            where: {
              memberId: itemMember.id,
              monthYear: monthYearFilter,
              status: { [Op.notIn]: ["SUCCESS"] },
            },
            distinct: true,
            col: "monthYear",
          });

          const latestUnpaid = await HistoryPayment.findOne({
            where: {
              memberId: itemMember.id,
              monthYear: { [Op.lt]: targetMonthYear },
              status: { [Op.notIn]: ["SUCCESS"] },
            },
            order: [["monthYear", "DESC"]],
            attributes: ["id"],
          });

          let baseAmount = parseFloat(itemMember.price) * (unpaidMonthCount + 1);

          // 2. Hitung Diskon & Pajak untuk mendapatkan "Bill Amount" (totalAmount sebelum kode unik)
          let discountAmount = 0;
          if (getMember?.discountMasterId && getMember?.discount_master) {
            const discount = getMember.discount_master;
            const discountStartDate = DateTime.fromISO(getMember.discountStartDate || "1970-01-01");
            const invoiceDate = DateTime.fromISO(targetMonthYear + "-01");

            let isValid = true;
            if (invoiceDate < discountStartDate.startOf("month")) isValid = false;
            if (isValid && discount.endDate) {
              const discountEndDate = DateTime.fromISO(discount.endDate);
              if (invoiceDate > discountEndDate.endOf("month")) isValid = false;
            }
            if (isValid && discount.durationMonths) {
              const diff = invoiceDate.diff(discountStartDate, "months").months;
              if (diff >= discount.durationMonths) isValid = false;
            }

            if (isValid && discount.isActive) {
              let val = discount.discountType === "percentage"
                ? baseAmount * (parseFloat(discount.discountValue) / 100)
                : parseFloat(discount.discountValue);
              if (val > baseAmount) val = baseAmount;
              discountAmount = val;
            }
          }

          let priceAfterDiscount = baseAmount - discountAmount;
          if (priceAfterDiscount < 0) priceAfterDiscount = 0;

          let expectedTotalAmount = priceAfterDiscount;
          if (getMember.taxable && getMember.tax_master) {
            const taxRate = getMember.tax_master.percentage / 100;
            if (!itemMember.inclusiveTax) {
              const taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
              expectedTotalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
            }
          }

          // 3. Cari Kode Unik & Biaya Admin (Admin fee diisi 0 dulu sesuai request)
          const feePolicy = getRekening?.feePolicy || "full";
          let initialAdminFee = 0;
          let initialUniqueCode = 0;

          if (getBilling?.isUniqueCode) {
            // Cek dulu apakah nominal sudah unik tanpa kode unik
            const collisionWithoutCode = await HistoryPayment.findOne({
              where: {
                status: "PENDING",
                [Op.and]: [
                  db.where(
                    db.literal('totalAmount + adminFee + uniqueCode'),
                    (parseFloat(expectedTotalAmount) + parseFloat(initialAdminFee))
                  )
                ]
              },
              attributes: ["id"],
              include: {
                model: Vendor,
                where: { userId: billingUserId },
                required: true
              },
            });

            if (!collisionWithoutCode) {
              initialUniqueCode = 0;
            } else {
              let uniqueCodeVal;
              let isFound = false;
              let attempts = 0;
              const maxAttempts = 50;

              while (!isFound && attempts < maxAttempts) {
                uniqueCodeVal = Math.floor(Math.random() * 999) + 1;

                const collision = await HistoryPayment.findOne({
                  where: {
                    status: "PENDING",
                    [Op.and]: [
                      db.where(
                        db.literal('totalAmount + adminFee + uniqueCode'),
                        (parseFloat(expectedTotalAmount) + parseFloat(initialAdminFee) + uniqueCodeVal)
                      )
                    ]
                  },
                  attributes: ["id"],
                  include: {
                    model: Vendor,
                    where: { userId: billingUserId },
                    required: true
                  },
                });

                if (!collision) isFound = true;
                attempts++;
              }
              initialUniqueCode = uniqueCodeVal;
            }
          }

          // 4. Create Invoice
          const [createInvoice, created] = await HistoryPayment.findOrCreate({
            where: { memberId: itemMember.id, monthYear: targetMonthYear },
            defaults: {
              userId: itemMember.userId,
              amount: baseAmount, // Sudah termasuk tunggakan jika ada
              title: `Tagihan bulan ${billMonth.toLocaleString({ month: "long", year: "numeric" })}`,
              status: "PENDING",
              adminFee: initialAdminFee,
              uniqueCode: initialUniqueCode,
              totalAmount: expectedTotalAmount,
              paymentType: "payment_subscription",
              name: itemMember.user.name,
              description: "Tagihan Internet " + itemMember.user.name,
              vendorId: vendorId || itemMember.vendorId,
              invoiceId: await generateInvoiceIDCustomer(),
              referencePayment: latestUnpaid?.id || null
            },
          });

          if (created) {
            // Batalkan invoice sangat lama
            const twoMonthsAgo = billMonth.minus({ months: 2 }).toFormat("yyyy-MM");
            await HistoryPayment.update(
              { status: "CANCEL" },
              {
                where: {
                  memberId: itemMember.id,
                  monthYear: { [Op.lt]: twoMonthsAgo },
                  status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
                }
              }
            );

            // Batalkan semua invoice sebelumnya yang belum dibayar (digabung ke invoice baru)
            await HistoryPayment.update(
              { status: "CANCEL" },
              {
                where: {
                  memberId: itemMember.id,
                  monthYear: { [Op.lt]: targetMonthYear },
                  status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
                },
              }
            );

            // Simpan detail (PPN/Diskon)
            let historyDetail = [];
            if (discountAmount > 0) {
              historyDetail.push({
                title: `Diskon: ${getMember.discount_master.name}`,
                amount: -discountAmount,
                description: getMember.discount_master.description,
                inclusiveTax: false,
                showInvoice: true,
                historyPaymentId: createInvoice.id
              });
            }

            if (getMember.taxable && getMember.tax_master) {
              const taxRate = getMember.tax_master.percentage / 100;
              const taxAmount = itemMember.inclusiveTax 
                ? +(priceAfterDiscount - (priceAfterDiscount / (1 + taxRate))).toFixed(2)
                : +(priceAfterDiscount * taxRate).toFixed(2);

              historyDetail.push({
                title: `${itemMember.inclusiveTax ? 'Termasuk ' : ''}PPN (${parseFloat(getMember.tax_master.percentage)}%)`,
                amount: taxAmount,
                description: getMember.tax_master.description,
                inclusiveTax: itemMember.inclusiveTax,
                showInvoice: true,
                historyPaymentId: createInvoice.id
              });
            }

            if (historyDetail.length > 0) {
              await HistoryPaymentDetail.bulkCreate(historyDetail);
            }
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
