import cron from "node-cron";
import db from "../../config/database.js";
import Vendor from "../../models/Vendor.js";
import Users from "../../models/Users.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import { generateInvoiceVendor, generateJournalNumber } from "../../helper/HelperAll.js";
import { DateTime } from "luxon";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";
import { sendNotifUser } from "../../helper/WebPush.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";

/**
 * Scheduler to automatically withdraw vendor balance if >= 3,000,000
 * Runs every day at 01:00 AM (or adjust as needed)
 */
let autoWithdrawLock = false;

export const startAutoWithdrawScheduler = () => {
  cron.schedule("0 * * * *", async () => {
    console.log("[CRON] Start Auto Withdraw Process");

    if (autoWithdrawLock) {
      console.log("[AUTO-WITHDRAW] Skipping: previous process still in progress");
      return;
    }

    autoWithdrawLock = true;
    try {
      const vendors = await Vendor.findAll({
        where: {
          balance: { [Op.gte]: 3000000 },
          status: 1,
        },
        include: [
          {
            model: Users,
            required: true,
            include: [{ model: RekeningVendor, required: true }],
          },
          {
            model: CompanyInformation,
          },
          {
            model : VendorMikrotik
          }
        ],
      });

      for (const vendor of vendors) {
        const user = vendor.user;
        const rekening = user.rekening_vendor;
        const company = vendor.company_information;
        const amount = vendor.balance;
        const adminFee = 1000;

        const invoiceId = `WD-AUTO-${generateInvoiceVendor()}`;

        try {
          await db.transaction(async (t) => {
            const freshVendor = await Vendor.findByPk(vendor.id, {
              transaction: t,
              lock: t.LOCK.UPDATE,
            });

            if (!freshVendor || freshVendor.balance < 3000000) {
              return;
            }

            // Update balance
            await Vendor.update(
              { balance: 0 },
              {
                where: { id: vendor.id },
                transaction: t,
              }
            );

            // Create History
            const createHistory = await HistoryPayment.create(
              {
                invoiceId: invoiceId,
                title: "Penarikan Dana Otomatis (Saldo > 3jt)",
                name: user.name,
                status: "PENDING",
                paymentType: "withdraw",
                paymentMethod: "Transfer",
                amount: amount,
                totalAmount: amount,
                vendorId: vendor.id,
                adminFee: adminFee,
                userId: user.id,
              },
              { transaction: t }
            );

            // Create Journal
            const createJournal = await JournalVoucher.create(
              {
                number: `JV-AUTO-${generateJournalNumber()}`,
                transactionType: "WD",
                transactionTypeName: "Penarikan Dana Otomatis",
                referenceTable: "history_payment",
                referenceId: createHistory.id,
                invoiceId: createHistory.invoiceId,
                usedFor: "transfer",
                transDate: DateTime.now()
                  .setZone(company?.timeZone || "Asia/Jakarta")
                  .toFormat("yyyy-MM-dd"),
                totalDebit: createHistory.amount,
                totalCredit: createHistory.amount,
                description: `Penarikan Dana Otomatis (Saldo > 3jt) - ${user.name}`,
                vendorId: vendor.id,
                journalVersion: true,
              },
              { transaction: t }
            );

            // Journal Details
            const detailJournal = [
              {
                journalVoucherId: createJournal.id,
                coaId: "101", // Bank / Cash
                debit: createHistory.amount - adminFee,
                credit: 0,
                amountType: "DEBIT",
                description: "Penerimaan dari saldo penarikan otomatis",
              },
              {
                journalVoucherId: createJournal.id,
                coaId: "105", // Vendor Balance
                credit: createHistory.amount,
                debit: 0,
                amountType: "CREDIT",
                description: "Penarikan dari saldo otomatis",
              },
              {
                journalVoucherId: createJournal.id,
                coaId: "413", // Admin Fee Income
                debit: adminFee,
                credit: 0,
                amountType: "DEBIT",
                description: "Biaya admin penarikan otomatis",
              },
            ];

            const coaNumbers = detailJournal.map((i) => i.coaId);
            const coaList = await ChartOfAccount.findAll({
              where: { accountNo: { [Op.in]: coaNumbers } },
              transaction: t,
            });

            const journalDetails = detailJournal
              .map((item) => {
                const coa = coaList.find((coa) => coa.accountNo === item.coaId);
                return {
                  ...item,
                  chartOfAccountId: coa ? coa.id : null,
                };
              })
              .filter((item) => item.chartOfAccountId !== null);

            await JournalVoucherDetail.bulkCreate(journalDetails, {
              transaction: t,
            });

            // Send Notification
            const message = {
              icon: "success",
              title: `Penarikan Dana Otomatis`,
              message: `Saldo ${vendor.vendor_mikrotik?.name} mencapai Rp ${new Intl.NumberFormat(
                "id-ID"
              ).format(
                amount
              )}, penarikan dana otomatis Rp ${new Intl.NumberFormat(
                "id-ID"
              ).format(amount)} telah diproses ke rekening ${rekening.bank} ${
                rekening.accountNumber
              }.`,
              type: "notif",
              isStore: false,
              store: [],
            };

            // Inform Super Admin (User ID 1)
            sendNotifUser([1], message);
            // Inform the Vendor User
            sendNotifUser([user.id], message);
          });

          console.log(`[CRON] Auto Withdraw Success for Vendor: ${vendor.name}`);
        } catch (err) {
          console.error(
            `[CRON] Error processing auto-withdraw for vendor ${vendor.id}:`,
            err
          );
          Sentry.captureException(err);
        }
      }
    } catch (error) {
      console.error("[CRON] Auto Withdraw Root ERROR:", error);
      Sentry.captureException(error);
    } finally {
      autoWithdrawLock = false;
    }
  });

  console.log("⏰ Started Automatic Withdraw Scheduler...");
};
