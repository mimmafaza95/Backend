import * as Sentry from "@sentry/node";
import HistoryPayment from "../../models/HistoryPayment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import { transporter } from "../../config/Mailer.js";
import dotenv from "dotenv";
import Users from "../../models/Users.js";
import LogActivity from "../../models/LogActivity.js";
import { createJournalData, sendNotification, generateInvoiceVendor, generateJournalNumber } from "../../helper/HelperAll.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import Vendor from "../../models/Vendor.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op } from "sequelize";
import { DateTime } from "luxon";
dotenv.config();

export const requesetWithdraw = async (req, res) => {
  try {
    const {
      page = null,
      pageSize = 10,
      search = null,
      status = "",
    } = req.query;

    let whereCondition = {
      paymentType: { [Op.in]: ["withdraw", "withdraw_affiliate"] },
    };
    if (search) {
      whereCondition = {
        paymentType: { [Op.in]: ["withdraw", "withdraw_affiliate"] },
        [Op.or]: {
          title: {
            [Op.like]: `%${search}%`,
          },
          name: {
            [Op.like]: `%${search}%`,
          },
          invoiceId: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (status) {
      whereCondition["status"] = status;
    }

    const history = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    for (let i = 0; i < history.rows.length; i++) {
      const item = history.rows[i];
      if (item.paymentType === "withdraw_affiliate" && item.description) {
        const parts = item.description.split(" | ");
        item.dataValues["rekening"] = {
          bank: parts[0] || "-",
          accountNumber: parts[1] || "-",
          name: parts[2] || "-",
        };
      } else {
        const getRekening = await RekeningVendor.findOne({
          where: {
            userId: item.userId,
          },
        });

        if (getRekening) {
          item.dataValues["rekening"] = getRekening;
        }
      }
    }

    return res.json({
      success: true,
      data: history,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const approveRequest = async (req, res) => {
  const historyId = req.params.id;
  try {
    const getHistory = await HistoryPayment.findByPk(historyId);
    if (getHistory) {
      const getUser = await Users.findByPk(getHistory.userId);
      if (getUser) {
        await HistoryPayment.update(
          {
            status: "SUCCESS",
            approveBy : "system"
          },
          {
            where: {
              id: historyId,
            },
          },
        );

        const transports = transporter(
          process.env.SMTP_HOST,
          process.env.SMTP_USERNAME,
          process.env.SMTP_PASSWORD,
          process.env.SMTP_PORT,
        );

        transports.sendMail({
          from: `Wiku ID <${process.env.FROM_MAIL}>`, // sender address
          to: getUser.email, // list of receivers
          subject: "Penarikan Dana Berhasil",
          context: {
            vendorLogo: `https://wiku.app/img/logo/icon.png`,
            content: `<div style="font-family: Arial, sans-serif;">
                        <p style="line-height: 1; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Halo </span><strong>${getUser.name}</strong>,</p>
                        <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">Kami ingin menginformasikan bahwa penarikan dana dari akun Anda telah berhasil diproses. Berikut adalah detail transaksi Anda:</p>
                        <ul style="list-style-type: none; padding: 0; font-size: 14px;">
                        <li style="line-height: 1.5;"><strong>Invoice ID:</strong> ${getHistory.invoiceId}</li>
                        <li style="line-height: 1.5;"><strong>Nama:</strong> ${getUser.name}</li>
                        <li style="line-height: 1.5;"><strong>Jumlah Penarikan:</strong> ${new Intl.NumberFormat(
                          "id-ID",
                          {
                            style: "currency",
                            currency: "IDR",
                            maximumFractionDigits: 0,
                          },
                        ).format(getHistory.amount)}</li>
                        <li style="line-height: 1.5;"><strong>Biaya Layanan:</strong> ${new Intl.NumberFormat(
                          "id-ID",
                          {
                            style: "currency",
                            currency: "IDR",
                            maximumFractionDigits: 0,
                          },
                        ).format(getHistory.adminFee)}</li>
                        <li style="line-height: 1.5;"><strong>Metode Penarikan:</strong> Bank Transfer</li>
                        </ul>
                        <p style="font-size: 14px;">Dana Anda sedang dalam perjalanan dan diperkirakan akan masuk ke rekening anda dalam waktu 2 hari.</p>
                        <p style="font-size: 14px;">Jika Anda tidak melakukan penarikan ini atau memiliki pertanyaan lain, jangan ragu untuk menghubungi tim dukungan kami.</p>
                        <p style="font-size: 14px;">Terima kasih atas kepercayaan Anda menggunakan layanan kami.</p>
                        <p style="font-size: 14px;">Salam hangat,<br /><strong>Team Wiku ID</strong><br /></p>
                        </div>`,
          },
          template: "reminder_member", // html body
        }).catch(err => console.error("Email error:", err));

        if (getHistory.paymentType === "withdraw_affiliate") {
          sendNotification({
            title: "Penarikan Komisi Afiliasi Berhasil",
            description: `Penarikan komisi kemitraan Anda dengan invoice ${getHistory.invoiceId} telah berhasil diproses`,
            slug: "withdraw_affiliate",
            payload: JSON.stringify({
              invoiceId: getHistory.invoiceId,
              amount: getHistory.amount,
            }),
            route: "/affiliate/payouts",
            userId: getUser.id,
          });

          await LogActivity.create({
            title: `<span>Penarikan Komisi Afiliasi Berhasil</span>`,
            message: `Penarikan komisi kemitraan Anda dengan invoice ${getHistory.invoiceId} telah berhasil diproses`,
            method: "GET",
            payload: JSON.stringify({
              invoiceId: getHistory.invoiceId,
              amount: getHistory.amount,
            }),
            icon: "pi pi-wallet",
            severity: "success",
            action: "withdraw_affiliate",
            userId: getUser.id,
          });

          const message = {
            icon: "success",
            title: `Penarikan Komisi Afiliasi Berhasil`,
            message: `${getHistory.invoiceId} Berhasil di proses.`,
            type: "notif",
            isStore: true,
            store: [
              "checkAuth",
              "affiliate/dashboard",
              "affiliate/withdraw_history",
            ],
          };

          sendNotifUser([getUser.id], message);
        } else {
          sendNotification({
            title: "Penarikan Dana Berhasil",
            description: `Penarikan dana dari akun Anda dengan invoice ${getHistory.invoiceId} telah berhasil diproses`,
            slug: "withdraw",
            payload: JSON.stringify({
              invoiceId: getHistory.invoiceId,
              amount: getHistory.amount,
            }),
            route: "/vendor/withdraw/" + getHistory.invoiceId,
            userId: getUser.id,
          });

          await LogActivity.create({
            title: `<span>Penarikan Dana Berhasil</span>`,
            message: `Penarikan dana dari akun Anda dengan invoice ${getHistory.invoiceId} telah berhasil diproses`,
            method: "GET",
            payload: JSON.stringify({
              invoiceId: getHistory.invoiceId,
              amount: getHistory.amount,
            }),
            icon: "pi pi-wallet",
            severity: "success",
            action: "withdraw",
            userId: getUser.id,
          });

          const message = {
            icon: "success",
            title: `Penarikan Dana Berhasil`,
            message: `${getHistory.invoiceId} Berhasil di proses.`,
            type: "notif",
            isStore: true,
            store: [
              "vendor/getLogActivity",
              "checkAuth",
              "vendor/getHistoryPayment",
              "vendor/getSummaryData",
            ],
          };

          sendNotifUser([getUser.id], message);
        }
      }

      return res.json({
        success: true,
        message: "Permintaan berhasil di terima",
      });
    } else {
      return res.json({
        success: false,
        message: "Transaksi tidak di temukan",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const createManualWithdraw = async (req, res) => {
  try {
    let { vendorId, amount } = req.body;

    const getVendor = await Vendor.findOne({
      where: {
        id: vendorId,
      },
    });

    if (!getVendor) {
      return res.json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: getVendor.userId,
      },
    });

    const getRekening = await RekeningVendor.findOne({
      where: {
        userId: getVendor.userId,
      },
    });

    if (!getRekening) {
      return res.json({
        success: false,
        message: "Rekening vendor belum di tambahkan",
      });
    }

    if (!amount) {
      return res.json({
        success: false,
        message: "Nominal wajib di isi",
      });
    }

    if (amount < 10000) {
      return res.json({
        success: false,
        message: "Nominal tidak boleh kurang dari Rp 10.000",
      });
    }

    if (amount > getVendor.balance) {
      return res.json({
        success: false,
        message: "Nominal tidak boleh lebih dari nilai saldo vendor saat ini",
      });
    }

    const getUser = await Users.findOne({
      where: {
        id: getVendor.userId,
      },
      raw: true,
      nest: true,
    });

    const invoiceId = `WD-${generateInvoiceVendor()}`;
    const adminFee = 1000;

    await Vendor.update(
      {
        balance: getVendor.balance - amount,
      },
      {
        where: {
          id: getVendor.id,
        },
      }
    );

    const createHistory = await HistoryPayment.create({
      invoiceId: invoiceId,
      title: "Penarikan Dana (Manual Admin)",
      name: getUser.name,
      status: "PENDING",
      paymentType: "withdraw",
      paymentMethod: "Transfer",
      amount: amount,
      totalAmount: amount,
      vendorId: getVendor.id,
      adminFee: adminFee,
      userId: getVendor.userId,
    });

    const createJournal = await JournalVoucher.create({
      number: `WD-${generateJournalNumber()}`,
      transactionType: "WD",
      transactionTypeName: "Penarikan Dana",
      referenceTable: "history_payment",
      referenceId: createHistory.id,
      invoiceId: createHistory.invoiceId,
      usedFor: "transfer",
      transDate: DateTime.now()
        .setZone(getCompany?.timeZone || "Asia/Jakarta")
        .toFormat("yyyy-MM-dd"),
      totalDebit: createHistory.amount,
      totalCredit: createHistory.amount,
      description: "Penarikan Dana",
      vendorId: getVendor.id,
      journalVersion: true,
    });

    const detailJournal = [
      {
        journalVoucherId: createJournal.id,
        coaId: "101",
        debit: createHistory.amount - adminFee,
        credit: 0,
        amountType: "DEBIT",
        description: "Penerimaan dari saldo penarikan",
      },
      {
        journalVoucherId: createJournal.id,
        coaId: "105",
        credit: createHistory.amount,
        debit: 0,
        amountType: "CREDIT",
        description: "Penarikan dari saldo",
      },
      {
        journalVoucherId: createJournal.id,
        coaId: "413",
        debit: adminFee,
        credit: 0,
        amountType: "DEBIT",
        description: "Biaya admin penarikan",
      },
    ];

    const coaNumbers = [...new Set(detailJournal.map((i) => i.coaId))];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
    });

    const journalDetails = detailJournal.map((item) => {
      const coa = coaList.find((coa) => coa.accountNo === item.coaId);
      return {
        ...item,
        chartOfAccountId: coa?.id || null,
      };
    });

    await JournalVoucherDetail.bulkCreate(journalDetails);

    const message = {
      icon: "success",
      title: `Request Penarikan Dana`,
      message: `Admin membuat penarikan dana manual sebesar Rp ${amount}.`,
      type: "notif",
      isStore: false,
      store: [],
    };

    sendNotifUser([getVendor.userId], message);

    // Also log activity for admin (req.userId)
    await LogActivity.create({
      title: `<span>Membuat Penarikan Dana Vendor</span>`,
      message: `Membuat penarikan dana manual untuk vendor ${getUser.name} sebesar Rp ${amount}`,
      method: "POST",
      payload: JSON.stringify({
        invoiceId: createHistory.invoiceId,
        amount: createHistory.amount,
        vendorId: getVendor.id
      }),
      icon: "pi pi-wallet",
      severity: "success",
      action: "withdraw_manual",
      userId: req.userId,
    });

    return res.json({
      success: true,
      message: "Request penarikan berhasil dibuat",
      data: createHistory,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error?.["response"] ? error.response.data : error.toString(),
    });
  }
};
