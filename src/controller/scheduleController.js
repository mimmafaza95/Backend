import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";
import Vendor from "../models/Vendor.js";
import VendorSubscription from "../models/VendorSubscription.js";

import qs from "qs";
import { exec } from "child_process";
import dirname from "../config/dirname.js";
import fs from "fs/promises";
import path from "path";

import {
  generateInvoiceID,
  generateInvoiceIDCustomer,
} from "../helper/HelperAll.js";

import Users from "../models/Users.js";
import Package from "../models/Package.js";
import { transporter } from "../config/Mailer.js";
import axios from "axios";
import VendorBilling from "../models/VendorBilling.js";
import HistoryPayment from "../models/HistoryPayment.js";
import Member from "../models/Member.js";
import { DateTime } from "luxon";
import { Op, Sequelize } from "sequelize";
import RekeningVendor from "../models/RekeningVendor.js";
import WhatsappModule from "../models/WhatsappModule.js";
import nodemailer from "nodemailer";
import { createJobsBilling } from "../helper/job/JobsBilling.js";
import { createJobsSuspendMember } from "../helper/job/JobsSuspendMember.js";
import CompanyInformation from "../models/CompanyInformation.js";
import { backupAndUploadToDrive } from "../helper/dbBackupDrive.js";
import { changeMemberActive } from "./paymentController.js";
import JournalVoucher from "../models/JournalVoucher.js";

// di jalankan 1 kali sehari setiap jam 1 malam
export const scheduleVendorSubscription = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const getSubscript = await VendorSubscription.findAll({
        include: [
          {
            model: Users,
            attributes: ["id", "name", "email"],
          },
          {
            model: Package,
            required: true,
            attributes: ["id", "name", "slug", "price"],
            where: {
              slug: {
                [Op.not]: "free",
              },
            },
          },
        ],
        where: {
          status: "active",
          paymentStatus: "PENDING",
        },
        attributes: [
          "id",
          "startDate",
          "endDate",
          "status",
          "paymentStatus",
          "userId",
        ],
      });

      res.json({
        success: true,
      });

      const tanggalSekarang = DateTime.now().setZone("Asia/Jakarta");
      for (let i = 0; i < getSubscript.length; i++) {
        try {
          const endDate = DateTime.fromISO(getSubscript[i].endDate);
          const diffDays = Math.floor(
            tanggalSekarang.diff(endDate, "days").days,
          );

          // 1. Kondisi Deaktivasi (Setelah 5 hari atau lebih)
          if (diffDays >= 5) {
            const getCompany = await CompanyInformation.findOne({
              where: {
                userId: getSubscript[i].userId,
              },
            });

            if (getCompany && getCompany.status !== 0) {
              // Update Status di CompanyInformation
              await CompanyInformation.update(
                { status: 0 },
                { where: { id: getCompany.id } },
              );

              // Update Status di VendorSubscription juga agar konsisten
              await VendorSubscription.update(
                { status: "disable" },
                { where: { id: getSubscript[i].id } },
              );

              const transports = transporter(
                process.env.SMTP_HOST,
                process.env.SMTP_USERNAME,
                process.env.SMTP_PASSWORD,
                process.env.SMTP_PORT,
              );

              transports.sendMail({
                from: `Wiku ID <${process.env.FROM_MAIL}>`,
                to: getSubscript[i].user.email,
                subject: "Akun Anda Telah Dinonaktifkan",
                context: {
                  vendorLogo: `https://wiku.app/img/wiku.png`,
                  content: `<div style="font-family: Arial, sans-serif;">
                                  <p style="text-align: center; line-height: 1;"><span style="color: red; background-color: #ffffff; font-size: 14pt; font-weight: bold;">Pemberitahuan Penonaktifan Akun</span></p>
                                  <p style="line-height: 1.5; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Kepada Yth, </span><strong>${
                                    getSubscript[i].user.name
                                  }</strong></p>
                                  <p style="margin: 10px 0px; color: #333333; line-height: 1.5;">
                                      Kami informasikan bahwa hingga hari ini kami belum menerima pembayaran untuk perpanjangan paket Anda yang telah jatuh tempo pada <strong>${endDate.toFormat("dd MMMM yyyy")}</strong>.
                                  </p>
                                  <p style="margin: 10px 0px; color: #333333; line-height: 1.5;">
                                      Sesuai dengan ketentuan layanan, kami terpaksa melakukan <strong>penonaktifan sementara</strong> pada akun Anda. Akses ke sistem saat ini telah dibatasi.
                                  </p>
                                  <p style="margin: 15px 0px; font-weight: bold; color: #d9534f;">Untuk mengaktifkan kembali layanan, silakan segera selesaikan pembayaran tagihan Anda.</p>
                                  <p style="font-size: 13px; color: #777;">Jika Anda sudah melakukan pembayaran, sistem akan mengaktifkan akun Anda secara otomatis segera setelah pembayaran diverifikasi.</p>
                                  <p style="font-size: 14px; margin-top: 20px;">Terima kasih atas kerjasamanya.</p>
                                  <p style="font-size: 14px;">Salam hangat,<br /><strong>Tim Wiku ID</strong></p>
                                  </div>`,
                },
                template: "reminder_member",
              });
            }
          }
          // 2. Reminder Menuju Deaktivasi (H+1 dan H+3)
          else if (diffDays === 1 || diffDays === 3) {
            const daysRemaining = 5 - diffDays;
            const transports = transporter(
              process.env.SMTP_HOST,
              process.env.SMTP_USERNAME,
              process.env.SMTP_PASSWORD,
              process.env.SMTP_PORT,
            );

            transports.sendMail({
              from: `Wiku ID <${process.env.FROM_MAIL}>`,
              to: getSubscript[i].user.email,
              subject: `Peringatan: Akun Anda akan dinonaktifkan dalam ${daysRemaining} hari`,
              context: {
                vendorLogo: `https://wiku.app/img/wiku.png`,
                content: `<div style="font-family: Arial, sans-serif;">
                                <p style="text-align: center; line-height: 1;"><span style="color: #f0ad4e; background-color: #ffffff; font-size: 14pt; font-weight: bold;">Peringatan Penting</span></p>
                                <p style="line-height: 1.5; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Halo, </span><strong>${
                                  getSubscript[i].user.name
                                }</strong></p>
                                <p style="margin: 10px 0px; color: #333333; line-height: 1.5;">
                                    Paket layanan Anda telah berakhir pada <strong>${endDate.toFormat("dd MMMM yyyy")}</strong>. Kami memberikan masa tenggang selama 5 hari sebelum penonaktifan fitur.
                                </p>
                                <p style="margin: 10px 0px; color: #333333; font-weight: bold; font-size: 1.1em;">
                                    Akun Anda akan dinonaktifkan dalam ${daysRemaining} hari ke depan jika pembayaran belum diselesaikan.
                                </p>
                                <p style="margin: 15px 0px;">Silakan segera melakukan perpanjangan paket melalui dashboard untuk tetap menikmati layanan tanpa gangguan.</p>
                                <p style="font-size: 14px; margin-top: 20px;">Salam hangat,<br /><strong>Tim Wiku ID</strong></p>
                                </div>`,
              },
              template: "reminder_member",
            });
          }
        } catch (error) {
          console.error(
            `Error processing subscription ID ${getSubscript[i].id}:`,
            error,
          );
          Sentry.captureException(error);
        }
      }
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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

// ingatkan vendor untuk perpanjang paket
export const reminderVendor = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const tanggalSekarang = DateTime.now().setZone("Asia/Jakarta");
      const getSubscript = await VendorSubscription.findAll({
        include: [
          {
            model: Users,
            attributes: ["id", "name", "email"],
          },
          {
            model: Package,
            required: true,
            attributes: ["id", "name", "slug", "price"],
            where: {
              slug: {
                [Op.not]: "free",
              },
            },
          },
        ],
        where: {
          status: "active",
        },
        attributes: [
          "id",
          "startDate",
          "endDate",
          "status",
          "paymentStatus",
          "userId",
          "price",
        ],
        order: [["createdAt", "DESC"]],
      });

      let output = [];
      for (let i = 0; i < getSubscript.length; i++) {
        try {
          // return res.json(getSubscript[i].endDate)
          output.push({
            endDate: getSubscript[i].endDate,
            sekarang: tanggalSekarang.toFormat("yyyy-LL-dd"),
            name: getSubscript[i].user.name,
          });
          if (
            getSubscript[i].endDate == tanggalSekarang.toFormat("yyyy-LL-dd") &&
            getSubscript[i].paymentStatus !== "PENDING"
          ) {
            const invoiceId = generateInvoiceID();
            const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`);
            let baseURrl =
              process.env.NODE_ENV == "development"
                ? "https://bigflip.id/big_sandbox_api/v2/pwf/bill"
                : "https://bigflip.id/api/v2/pwf/bill";

            getSubscript[i].dataValues.price = getSubscript[i].package.price;

            await VendorSubscription.update(
              {
                price: getSubscript[i].package.price,
              },
              {
                where: {
                  id: getSubscript[i].id,
                },
              },
            );

            let config = {
              method: "POST",
              maxBodyLength: Infinity,
              url: baseURrl,
              headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                Accept: "application/json",
                Authorization: "Basic " + btoaEncode,
              },
              data: qs.stringify({
                title: invoiceId,
                type: "SINGLE",
                step: "2",
                sender_name: getSubscript[i].user.name,
                sender_email: getSubscript[i].user.email,
                amount: getSubscript[i].price,
                expired_date: tanggalSekarang
                  .plus({ days: 30 })
                  .toFormat("yyyy-LL-dd HH:mm"),
                is_address_required: 0,
                is_phone_number_required: 0,
              }),
            };

            await axios
              .request(config)
              .then(async (response) => {
                await VendorSubscription.update(
                  {
                    paymentStatus: "PENDING",
                  },
                  {
                    where: {
                      id: getSubscript[i].id,
                    },
                  },
                );

                const getPaymentList = await BussinessHistoryPayment.create({
                  title: "Perpanjang Paket",
                  invoiceId: invoiceId,
                  paymentId: response.data.link_id,
                  paymentType: "payment_package",
                  paymentMethod: null,
                  amount: parseFloat(response.data.amount),
                  paymentUrl: "https://" + response.data.link_url,
                  status: "PENDING",
                  userId: getSubscript[i].userId,
                  payload: JSON.stringify({
                    packageName: getSubscript[i].package.name,
                    packageId: getSubscript[i].package.id,
                  }),
                  vendorSubcriptionId: getSubscript[i].id,
                });

                const transports = transporter(
                  process.env.SMTP_HOST,
                  process.env.SMTP_USERNAME,
                  process.env.SMTP_PASSWORD,
                  process.env.SMTP_PORT,
                );
                transports.sendMail({
                  from: `Wiku ID <${process.env.FROM_MAIL}>`, // sender address
                  to: getSubscript[i].user.email, // list of receivers
                  subject: "Perpanjang Paket Anda",
                  context: {
                    title: `Perpanjang Paket ${getSubscript[i].package.name}`,
                    text: `Terima kasih telah memilih layanan kami! Kami ingin mengingatkan Anda bahwa paket yang Anda pilih masih menunggu pembayaran untuk melakukan perpanjangan masa aktif paket anda.`,
                    textBottom:
                      "Untuk menyelesaikan pembayaran dan perpanjangan paket Anda, silakan klik tombol di bawah ini:",
                    invoiceId: getPaymentList.invoiceId || null,
                    name: getSubscript[i]?.["user"]?.["name"] || null,
                    harga: new Intl.NumberFormat("id-ID", {
                      style: "currency",
                      currency: "IDR",
                      maximumFractionDigits: 0,
                    }).format(getPaymentList.amount),
                    tanggal: new Intl.DateTimeFormat("id-ID", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    }).format(getPaymentList.createdAt),
                    paket: getSubscript[i]?.["package"]?.["name"],
                    status: "PENDING",
                    paymentUrl: "https://" + response.data.link_url,
                  },
                  template: "notif_pay_to_users", // html body
                });
              })
              .catch((error) => {
                Sentry.captureException(
                  error?.["response"]
                    ? JSON.stringify(error.response.data)
                    : error,
                );
                console.log(error.response.data);
              });
          }
        } catch (error) {
          throw error;
        }
      }

      return res.json({
        success: true,
        data: output,
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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

// di jalankan setiap 1 menit
export const scheduleBillingMember = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      // 1. Dapatkan daftar semua timezone unik yang digunakan oleh perusahaan yang aktif
      const activeTimeZones = await CompanyInformation.findAll({
        where: { status: 1 },
        attributes: [
          [Sequelize.fn("DISTINCT", Sequelize.col("timeZone")), "timeZone"],
        ],
        raw: true,
      });

      // 2. Untuk setiap timezone, hitung jam sekarang dalam format "HH:mm"
      let timeConditions = [];
      for (const tz of activeTimeZones) {
        const zone = tz.timeZone || "Asia/Jakarta";
        const currentTime = DateTime.now().setZone(zone).toFormat("HH:mm");

        // Push filter: billingTime cocok DAN timezone user cocok
        timeConditions.push({
          billingTime: currentTime.trim(),
          "$user.company_information.timeZone$": zone,
        });
      }

      console.log(
        "[scheduleBillingMember] Time conditions:",
        JSON.stringify(timeConditions, null, 2),
      );
      // return res.json(timeConditions)
      // Jika tidak ada timezone, skip
      if (timeConditions.length === 0)
        return res.json({ success: true, message: "No active timezones" });

      // 3. Query database hanya untuk records yang COCOK jamnya (Sangat Cepat & Skalabel)
      const billings = await VendorBilling.findAll({
        where: {
          isActive: true,
          ...(req.query.force === "true" ? {} : { [Op.or]: timeConditions }),
          ...(req.query.force === "true" ? { id: 4 } : {}),
        },
        attributes: ["id", "userId", "billingTime"],
        include: {
          model: Users,
          required: true,
          attributes: ["id"],
          include: {
            required: true,
            model: CompanyInformation,
            where: { status: 1 },
            attributes: ["id", "timeZone", "vendorCode"],
          },
        },
      });

      // return res.json(billings)

      console.log(
        `[scheduleBillingMember] Found ${billings.length} vendors to process at ${DateTime.now().setZone("Asia/Jakarta").toFormat("HH:mm")}`,
      );

      for (const billing of billings) {
        console.log(billing, "ini billing");
        // Trigger ONE job per vendor. The worker will handle the member loop.
        await createJobsBilling({
          type: "TRIGGER_BILLING",
          companyId: billing.user.company_information.vendorCode,
          billingId: billing.id,
          userId: billing.userId,
        });
      }

      return res.json({
        success: true,
        message: `Queued ${billings.length} vendors for billing processing`,
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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

// di jalankan setiap jam 12:30

export const checkSuspendMemberJob = async (req, res) => {
  console.log(
    `[${DateTime.now().toFormat(
      "yyyy-MM-dd HH:mm:ss",
    )}] Running checkSuspendMemberJob...`,
  );

  try {
    if (req.query.params == "7h3W0rLd1nY0urH4n") {
      const activeTimeZones = await CompanyInformation.findAll({
        where: { status: 1 },
        attributes: [
          [Sequelize.fn("DISTINCT", Sequelize.col("timeZone")), "timeZone"],
        ],
        raw: true,
      });

      let timeConditions = [];
      for (const tz of activeTimeZones) {
        const zone = tz.timeZone || "Asia/Jakarta";
        const currentTime = DateTime.now().setZone(zone).toFormat("HH:mm");
        timeConditions.push({
          [Op.and]: [
            { billingTime: currentTime.trim() },
            { "$user.company_information.timeZone$": zone },
          ],
        });
      }

      if (timeConditions.length === 0)
        return res.json({ success: true, message: "No active timezones" });

      const billings = await VendorBilling.findAll({
        where: {
          isActive: true,
          ...(req.query.force === "true" ? {} : { [Op.or]: timeConditions }),
        },
        attributes: ["id", "userId"],
        include: {
          model: Users,
          required: true,
          attributes: ["id"],
          include: {
            model: CompanyInformation,
            where: { status: 1 },
            attributes: ["id", "vendorCode"],
          },
        },
      });

      console.log(
        `[checkSuspendMemberJob] Found ${billings.length} vendors to process`,
      );

      for (const billing of billings) {
        await createJobsSuspendMember({
          type: "TRIGGER_SUSPEND",
          companyId: billing.user.company_information.vendorCode,
          billingId: billing.id,
          userId: billing.userId,
        });
      }

      return res.json({
        success: true,
        message: `Queued ${billings.length} vendors for suspend processing`,
      });
    }
    return res.status(403).json({ success: false, message: "Forbidden" });
  } catch (error) {
    console.error("❌ Error di checkSuspendMemberJob:", error);
    Sentry.captureException(error);
  }
};

// Scheduler khusus untuk Reminder Jatuh Tempo
export const checkDueDateJob = async (req, res) => {
  console.log(
    `[${DateTime.now().toFormat(
      "yyyy-MM-dd HH:mm:ss",
    )}] Running checkDueDateJob...`,
  );

  try {
    if (req.query.params == "7h3W0rLd1nY0urH4n") {
      const activeTimeZones = await CompanyInformation.findAll({
        where: { status: 1 },
        attributes: [
          [Sequelize.fn("DISTINCT", Sequelize.col("timeZone")), "timeZone"],
        ],
        raw: true,
      });

      let timeConditions = [];
      for (const tz of activeTimeZones) {
        const zone = tz.timeZone || "Asia/Jakarta";
        const currentTime = DateTime.now().setZone(zone).toFormat("HH:mm");
        timeConditions.push({
          [Op.and]: [
            { billingTime: currentTime.trim() },
            { "$user.company_information.timeZone$": zone },
          ],
        });
      }

      if (timeConditions.length === 0)
        return res.json({ success: true, message: "No active timezones" });

      const billings = await VendorBilling.findAll({
        where: {
          isActive: true,
          ...(req.query.force === "true" ? {} : { [Op.or]: timeConditions }),
        },
        attributes: ["id", "userId"],
        include: {
          model: Users,
          required: true,
          attributes: ["id"],
          include: {
            model: CompanyInformation,
            where: { status: 1 },
            attributes: ["id", "vendorCode"],
          },
        },
      });

      console.log(
        `[checkDueDateJob] Found ${billings.length} vendors to process`,
      );

      for (const billing of billings) {
        await createJobsSuspendMember({
          type: "TRIGGER_DUE_DATE",
          companyId: billing.user.company_information.vendorCode,
          billingId: billing.id,
          userId: billing.userId,
        });
      }

      return res.json({
        success: true,
        message: `Queued ${billings.length} vendors for due date processing`,
      });
    }
    return res.status(403).json({ success: false, message: "Forbidden" });
  } catch (error) {
    console.error("❌ Error di checkDueDateJob:", error);
    Sentry.captureException(error);
  }
};

// di jalankan setiap tanggal 1 jam 1 malam
export const ResetMemberBillings = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const listVendor = await Vendor.findAll({
        where: {
          status: 1,
        },
        attributes: [
          "id",
          "vendorCode",
          "name",
          "email",
          "whatsappNo",
          "address",
          "userId",
          "timeZone",
        ],
        include: [
          {
            model: Users,
            attributes: ["name", "email"],
            required: true,
            include: {
              model: VendorSubscription,
              required: true,
              attributes: [
                "id",
                "startDate",
                "endDate",
                "status",
                "paymentStatus",
                "userId",
              ],
              include: {
                model: Package,
                required: true,
                attributes: ["id", "name", "slug", "price"],
              },
            },
          },
        ],
      });

      res.json({
        success: true,
        message: "Successfully",
      });

      for (let i = 0; i < listVendor.length; i++) {
        const item = listVendor[i].dataValues;
        const getBilling = await VendorBilling.findOne({
          where: {
            vendorId: item.id,
          },
          raw: true,
          nest: true,
          attributes: ["id", "billingDate", "billingTime"],
        });
        // return res.json(DateTime.now().setZone(item.timaZone).toFormat('dd') === DateTime.fromFormat(getBilling.billingDate ?? '02', 'dd').minus({ days: 5 }).setZone(item.timeZone).toFormat('dd'))
        await new Promise(async (resolve, reject) => {
          try {
            let getMember = await Member.findAll({
              where: {
                vendorId: item.id,
                status: 1,
              },
              include: [
                {
                  model: Users,
                  required: true,
                },
              ],
              limit: item.user.vendor_subcription.maxCustomer,
              raw: true,
              nest: true,
            });

            let listMembers = [];
            let listTanggal = ["01", "02", "03", "04", "05"];
            // return res.json(getMember)
            for (let mbr = 0; mbr < getMember.length; mbr++) {
              let billingDate =
                getMember[mbr]["billingDate"] || getBilling.billingDate;
              let cekTanggal = DateTime.fromFormat(billingDate ?? "06", "dd")
                .minus({ days: 5 })
                .setZone(item.timeZone)
                .toFormat("dd");
              if (
                DateTime.now().setZone(item.timeZone).toFormat("dd") ===
                cekTanggal
              ) {
                getMember[mbr]["invoiceId"] = await generateInvoiceIDCustomer();
                const getHistorys = await HistoryPayment.findOne({
                  where: {
                    memberId: getMember[mbr].id,
                    monthYear: DateTime.now()
                      .setZone(item.timeZone)
                      .toFormat("yyyy-MM"),
                  },
                  raw: true,
                  nest: true,
                });
                // return res.json(getHistorys)
                let lastPayment = DateTime.now()
                  .setZone(item.timeZone)
                  .minus({ month: 1 })
                  .toFormat("yyyy-MM");
                if (listTanggal.includes(cekTanggal)) {
                  lastPayment = DateTime.now()
                    .setZone(item.timeZone)
                    .toFormat("yyyy-MM");
                }
                if (!getHistorys) {
                  listMembers.push(getMember[mbr]);
                  const getHistoryBefore = await HistoryPayment.findAll({
                    where: {
                      memberId: getMember[mbr].id,
                      status: {
                        [Op.in]: ["PENDING", "CANCEL"],
                      },
                      monthYear: lastPayment,
                    },
                    order: [["createdAt", "DESC"]],
                    raw: true,
                    nest: true,
                  });

                  if (getHistoryBefore.length > 0) {
                    getMember[mbr].price += getHistoryBefore[0].amount;
                  }

                  let idTrans = getHistoryBefore.map((items) => items.id);
                  await HistoryPayment.update(
                    {
                      status: "CANCEL",
                      approveBy: "system",
                      paymentType: "payment_subscription",
                    },
                    {
                      where: {
                        id: {
                          [Op.in]: idTrans,
                        },
                      },
                    },
                  );
                  getMember[mbr]["referencePayment"] =
                    idTrans.length > 0 ? idTrans.toString() : null;
                }
              }
            }

            const cekRekening = await RekeningVendor.findOne({
              where: {
                userId: item.userId,
              },
            });

            let adminFee = 3000;
            if (
              cekRekening &&
              cekRekening?.["vendorPaymentType"] != "default"
            ) {
              adminFee = cekRekening.customerAdminFee;
            }

            let monthInvoice = DateTime.now()
              .setZone(item.timeZone)
              .toFormat("yyyy-MM");
            if (listTanggal.includes(cekTanggal)) {
              monthInvoice = DateTime.now()
                .setZone(item.timeZone)
                .plus({ month: 1 })
                .toFormat("yyyy-MM");
            }
            // return res.json(listMembers)
            await HistoryPayment.bulkCreate(
              listMembers.map((mbr) => {
                return {
                  invoiceId: mbr.invoiceId,
                  paymentId: null,
                  paymentMethod: null,
                  title: `Tagihan bulan ${DateTime.now()
                    .setZone(item.timeZone)
                    .toLocaleString({ month: "long", year: "numeric" })}`,
                  name: mbr.user.name,
                  paymentType: "payment_subscription",
                  amount: mbr.price,
                  adminFee: adminFee,
                  description: "Tagihan Internet " + mbr.user.name,
                  status: "PENDING",
                  monthYear: monthInvoice,
                  referencePayment: mbr.referencePayment,
                  memberId: mbr.id,
                };
              }),
            );

            resolve({
              success: true,
            });
          } catch (error) {
            console.log(error);
            Sentry.captureException(
              error?.["response"] ? JSON.stringify(error.response.data) : error,
            );
            reject(error);
          }
        });
      }
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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

export const reactivatePaidMembers = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const timeZone = "Asia/Jakarta";
      const currentMonth = DateTime.now().setZone(timeZone).toFormat("yyyy-MM");

      // 1. Cari semua invoice SUCCESS di bulan ini
      const successfulPayments = await HistoryPayment.findAll({
        where: {
          monthYear: currentMonth,
          status: "SUCCESS",
          paymentType: "payment_subscription",
        },
        attributes: ["memberId", "id", "monthYear"],
      });

      const memberIds = [...new Set(successfulPayments.map((p) => p.memberId))];
      console.log(
        `[Reactivate] Found ${memberIds.length} members with successful payments for ${currentMonth}.`,
      );

      let reactivatedCount = 0;
      let cancelledInvoicesCount = 0;

      for (const mId of memberIds) {
        // A. Batalkan semua invoice PENDING di bulan ini atau sebelumnya untuk member ini
        // Karena mereka sudah bayar di bulan berjalan (SUCCESS), maka yang pending di masa lalu/sekarang dianggap lunas/redundant
        const cancelled = await HistoryPayment.update(
          {
            status: "CANCEL",
          },
          {
            where: {
              memberId: mId,
              status: "PENDING",
              monthYear: { [Op.lte]: currentMonth },
            },
          },
        );
        cancelledInvoicesCount += cancelled[0];

        // B. Cek status isolir member
        const member = await Member.findByPk(mId);
        if (member && member.isolir) {
          console.log(
            `[Reactivate] Member ${member.username} is isolated but has SUCCESS payment. Reactivating...`,
          );
          await changeMemberActive(member);
          reactivatedCount++;
        }
      }

      return res.json({
        success: true,
        message: `Processed ${memberIds.length} members. Reactivated ${reactivatedCount} members and cancelled ${cancelledInvoicesCount} zombie invoices.`,
      });
    }
    return res.status(403).json({ success: false, message: "Forbidden" });
  } catch (error) {
    console.error("Error in reactivatePaidMembers:", error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const backupDatabase = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      // Trigger backup to Google Drive (Safe for large files)
      backupAndUploadToDrive()
        .then(() =>
          console.log("[Backup] Manual trigger: Backup to Drive successful"),
        )
        .catch((err) =>
          console.error("[Backup] Manual trigger: Backup to Drive failed", err),
        );

      return res.json({
        success: true,
        message: "Backup to Google Drive started in background",
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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

async function deleteBackupFile(backupFilePath) {
  return new Promise((resolve, reject) => {
    fs.unlink(backupFilePath, (err) => {
      if (err) {
        reject(`Error deleting backup file: ${err}`);
      } else {
        resolve("Backup file deleted");
      }
    });
  });
}

export const checkDeviceFonnte = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const getDevice = await WhatsappModule.findAll({
        where: {
          deviceType: "fonnte",
        },
        raw: true,
        nest: true,
      });
      // return res.json(getDevice)
      for (let i = 0; i < getDevice.length; i++) {
        const item = getDevice[i];
        if (item) {
          const getAPiFonntee = await axios({
            method: "POST",
            url: "https://api.fonnte.com/device",
            headers: new Headers({
              Authorization: item.token,
            }),
          });
          if (getAPiFonntee.data.status) {
            await WhatsappModule.update(
              {
                status: getAPiFonntee.data.device_status == "connect" ? 1 : 0,
              },
              {
                where: {
                  id: item.id,
                },
              },
            );
          } else {
            await WhatsappModule.update(
              {
                status: 0,
              },
              {
                where: {
                  id: item.id,
                },
              },
            );
          }
        }
      }

      return res.json({
        success: true,
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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

export const toSuccessPayment = async (req, res) => {
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const getHistoryPayment = await HistoryPayment.findAll({
        where: {
          status: "CANCEL",
          paymentType: "payment_subscription",
        },
        raw: true,
        nest: true,
      });
      // return res.json(getHistoryPayment)
      let count = 0;
      for (let i = 0; i < getHistoryPayment.length; i++) {
        const getJournal = await JournalVoucher.findOne({
          where: {
            referenceId: getHistoryPayment[i].id,
            referenceTable : 'history_payment'
          },
          raw: true,
          nest: true,
        });
        if (getJournal) {
          count++
          await HistoryPayment.update(
            {
              status: "SUCCESS",
            },
            {
              where: {
                id: getHistoryPayment[i].id,
              },
            },
          );
        }
      }

      return res.json({
        success: true,
        count
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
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
