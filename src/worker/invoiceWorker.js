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
import db from "../config/database.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const memberLocks = new Map();

async function withMemberLock(memberId, fn) {
  while (memberLocks.get(memberId)) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  memberLocks.set(memberId, true);
  try {
    return await fn();
  } finally {
    memberLocks.set(memberId, false);
  }
}

async function withDeadlockRetry(fn, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const errno = error.parent?.errno;
      const isDeadlock = errno === 1213 || errno === 1205;
      if (isDeadlock && attempt < maxRetries) {
        const delayMs = Math.min(100 * Math.pow(2, attempt - 1), 2000);
        console.warn(
          `[InvoiceWorker] Deadlock detected (attempt ${attempt}/${maxRetries}), retrying in ${delayMs}ms...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
}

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

      await withMemberLock(memberId, async () => {
        try {
          await withDeadlockRetry(async () => {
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

        if (itemMember.status != 1) {
          console.log(
            `[InvoiceWorker] Member ${memberId} not active, skip.`,
          );
          return;
        }

        if (itemMember.createInvoice === false) {
          console.log(
            `[InvoiceWorker] Member ${memberId} auto invoice disabled, skip.`,
          );
          return;
        }

        let existingInvoice = itemMember.history_payments.find(
          (hp) => hp.monthYear === targetMonthYear,
        );

        if (existingInvoice) {
          console.log(
            `[InvoiceWorker] Invoice for member ${memberId} ${targetMonthYear} already exists, skip.`,
          );
          return;
        }

        // ── Transaction dengan member-level lock ──
        const result = await db.transaction(async (transaction) => {
          // 1. Lock baris member (FOR UPDATE) — serialisasi per member
          const lockedMember = await Member.findOne({
            where: { id: memberId },
            attributes: ["id", "price", "status"],
            transaction,
            lock: transaction.LOCK.UPDATE,
          });

          if (!lockedMember) {
            console.log(`[InvoiceWorker] Member ${memberId} not found under lock, skip.`);
            return null;
          }

          if (lockedMember.status !== 1) {
            console.log(`[InvoiceWorker] Member ${memberId} inactive under lock, skip.`);
            return null;
          }

          // 2. Double-check invoice under lock (anti race condition)
          const dupCheck = await HistoryPayment.findOne({
            where: { memberId, monthYear: targetMonthYear },
            attributes: ["id"],
            transaction,
          });

          if (dupCheck) {
            console.log(
              `[InvoiceWorker] Invoice for member ${memberId} ${targetMonthYear} already exists (detected under lock), skip.`,
            );
            return null;
          }

          // 3. Fetch billing & rekening di dalam transaction (data fresh)
          const [getRekening, getBilling] = await Promise.all([
            RekeningVendor.findOne({ where: { userId: billingUserId }, transaction }),
            VendorBilling.findOne({
              where: { userId: billingUserId },
              attributes: ["isUniqueCode"],
              transaction,
            }),
          ]);

          // Hitung tunggakan (dari invoice sebelumnya, berhenti saat ketemu SUCCESS)
          const lastSuccess = await HistoryPayment.findOne({
            where: { memberId: itemMember.id, status: "SUCCESS" },
            order: [["monthYear", "DESC"]],
            attributes: ["monthYear"],
            transaction,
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
            transaction,
          });

          // Get all previous invoices ordered chronologically to detect gaps
          const allPreviousInvoices = await HistoryPayment.findAll({
            where: {
              memberId: itemMember.id,
              monthYear: { [Op.lt]: targetMonthYear },
            },
            attributes: ["id", "monthYear", "status", "amount"],
            order: [["monthYear", "DESC"]],
            transaction,
          });

          // Sum amounts from consecutive unpaid invoices (stop at first SUCCESS)
          // This ensures: Jan(SUCCESS), Feb(CANCEL), Mar(CANCEL), Apr(target) 
          // Arrears = 0 because Feb/Mar are after SUCCESS
          let arrearsAmount = 0;
          let latestUnpaidId = null;
          for (const invoice of allPreviousInvoices) {
            if (invoice.status === "SUCCESS") {
              break; // Stop at first SUCCESS encountered (going backwards from target)
            }
            // Only count non-SUCCESS invoices (PENDING, CANCEL, etc.)
            arrearsAmount += parseFloat(invoice.amount || 0);
            // Track the latest unpaid invoice ID (will be set to first iteration = most recent)
            if (!latestUnpaidId) {
              latestUnpaidId = invoice.id;
            }
          }

          // Base amount = current month price + arrears from consecutive unpaid invoices
          const currentMonthAmount = parseFloat(lockedMember.price);
          const baseAmount = currentMonthAmount + arrearsAmount;

          // 4. Hitung diskon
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

          // 5. Hitung kode unik (dengan collision check)
          let initialAdminFee = 0;
          let initialUniqueCode = 0;

          if (getBilling?.isUniqueCode) {
            if (getBilling?.uniqueCodeMode === "fixed") {
              initialUniqueCode = getMember.uniqueCodes || 0;
            } else {
              const effectiveVendorId = vendorId || itemMember.vendorId;
              let isUnique = false;
              let attempts = 0;
              const maxAttempts = 50;
              while (!isUnique && attempts < maxAttempts) {
                const candidate = Math.floor(Math.random() * 899) + 100;
                const collision = await HistoryPayment.findOne({
                  where: {
                    vendorId: effectiveVendorId,
                    status: "PENDING",
                    uniqueCode: candidate,
                  },
                  attributes: ["id"],
                  transaction,
                });
                if (!collision) {
                  initialUniqueCode = candidate;
                  isUnique = true;
                }
                attempts++;
              }
              if (!isUnique) {
                console.warn(
                  `[InvoiceWorker] Could not find unique uniqueCode for member ${memberId} after ${maxAttempts} attempts`,
                );
              }
            }
          }

          // 6. Buat invoice (sudah aman di bawah member lock)
          const inv = await HistoryPayment.create({
            memberId: itemMember.id,
            monthYear: targetMonthYear,
            userId: itemMember.userId,
            amount: baseAmount,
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
            referencePayment: latestUnpaidId,
          }, { transaction });

          // 7. Cancel invoice bulan sebelumnya yg belum dibayar (digabung ke invoice baru)
          // Note: This replaces the previous redundant "cancel > 2 months" logic since
          // we cancel ALL unpaid invoices from before targetMonthYear in one operation
          await HistoryPayment.update(
            { status: "CANCEL" },
            {
              where: {
                memberId: itemMember.id,
                monthYear: { [Op.lt]: targetMonthYear },
                status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
              },
              transaction,
            },
          );

          // 8. Simpan detail diskon/PPN (di dalam transaction agar atomic)
          let historyDetail = [];

          if (discountAmount > 0 && getMember.discount_master) {
            historyDetail.push({
              title: `Diskon: ${getMember.discount_master.name}`,
              amount: -discountAmount,
              description: getMember.discount_master.description,
              inclusiveTax: false,
              showInvoice: true,
              historyPaymentId: inv.id,
            });
          }

          if (getMember.taxable && getMember.tax_master) {
            const taxRate = getMember.tax_master.percentage / 100;
            const taxAmount = itemMember.inclusiveTax
              ? +(priceAfterDiscount - (priceAfterDiscount / (1 + taxRate))).toFixed(2)
              : +(priceAfterDiscount * taxRate).toFixed(2);

            historyDetail.push({
              title: `${itemMember.inclusiveTax ? "Termasuk " : ""}PPN (${parseFloat(getMember.tax_master.percentage)}%)`,
              amount: taxAmount,
              description: getMember.tax_master.description,
              inclusiveTax: itemMember.inclusiveTax,
              showInvoice: true,
              historyPaymentId: inv.id,
            });
          }

          if (historyDetail.length > 0) {
            await HistoryPaymentDetail.bulkCreate(historyDetail, { transaction });
          }

          return { invoice: inv, isCreated: true };
        });

        if (result) {
          console.log(
            `[InvoiceWorker] Invoice created for member ${memberId} ${targetMonthYear}.`,
          );
        } else {
          console.log(
            `[InvoiceWorker] Invoice for member ${memberId} ${targetMonthYear} skipped.`,
          );
        }
          });
        } catch (error) {
          console.error(
            `[InvoiceWorker] Failed generating invoice for member ${memberId}:`,
            error,
          );
          Sentry.captureException(error);
          throw error;
        }
      });
    },
    { connection, concurrency: 5 },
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
