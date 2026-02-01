import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";
import Vendor from "../models/Vendor.js";
import VendorSubscription from "../models/VendorSubscription.js";
import { DateTime } from "luxon";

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
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import RekeningVendor from "../models/RekeningVendor.js";
import WhatsappModule from "../models/WhatsappModule.js";
import nodemailer from "nodemailer";
import { createJobsBilling } from "../helper/job/JobsBilling.js";
import { createJobsSuspendMember } from "../helper/job/JobsSuspendMember.js";
import CompanyInformation from "../models/CompanyInformation.js";
import TaxMasters from "../models/TaxModule.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import VendorRegion from "../models/VendorRegion.js";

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
                from: `Wiku ID <${process.env.SMTP_USERNAME}>`,
                to: getSubscript[i].user.email,
                subject: "Akun Anda Telah Dinonaktifkan",
                context: {
                  vendorLogo: `https://wiku.my.id/img/wiku.png`,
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
              from: `Wiku ID <${process.env.SMTP_USERNAME}>`,
              to: getSubscript[i].user.email,
              subject: `Peringatan: Akun Anda akan dinonaktifkan dalam ${daysRemaining} hari`,
              context: {
                vendorLogo: `https://wiku.my.id/img/wiku.png`,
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
                  from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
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
      // Get all active billings with company info
      const allBillings = await VendorBilling.findAll({
        where: {
          isActive: true,
        },
        attributes: [
          "id",
          "billingDate",
          "billingTime",
          "messageWhatsapp",
          "messageEmail",
          "isEmail",
          "isWhatsapp",
          "pushNotification",
          "autoSuspend",
          "isActive",
          "vendorSmtpId",
          "vendorId",
          "whatsappModuleId",
          "numberOfDaySuspend",
          "messageWhatsappIsolir",
          "userId",
        ],
        include: {
          model: Users,
          required: true,
          include: {
            required: true,
            model: CompanyInformation,
            where: {
              status: 1,
            },
          },
        },
      });

      // Filter billings where current time matches billingTime in company's timezone
      const billings = allBillings.filter((billing) => {
        // Support manual force trigger via query param
        if (req.query.force === "true") return true;

        const timeZone =
          billing.user?.company_information?.timeZone || "Asia/Jakarta";
        const currentTimeInTz = DateTime.now()
          .setZone(timeZone)
          .toFormat("HH:mm");

        // Use trim() to avoid issues with extra spaces in DB
        return (billing.billingTime || "").trim() === currentTimeInTz;
      });

      console.log(
        `[scheduleBillingMember] Found ${billings.length} matching billings out of ${allBillings.length} total at ${DateTime.now().setZone("Asia/Jakarta").toFormat("HH:mm")}`,
      );
      if (billings.length > 0) {
        console.log(
          `[scheduleBillingMember] Matching Vendor IDs: ${billings.map((b) => b.vendorId).join(", ")}`,
        );
      }

      for (let i = 0; i < billings.length; i++) {
        const billing = billings[i];
        const company = billing.user.company_information;
        const timeZone = company.timeZone || "Asia/Jakarta";
        const tanggalSekarang = DateTime.now().setZone(timeZone);
        console.log(company?.name, "billing company");
        const subs = await VendorSubscription.findOne({
          where: {
            userId: billing.userId,
          },
        });

        if (!subs) {
          console.log(
            `[scheduleBillingMember] Subscription not found for userId ${billing.userId}`,
          );
          continue;
        }

        const getAllVendor = await Vendor.findAll({
          where: {
            companyInformationId: company.id,
          },
        });

        if (getAllVendor.length === 0) {
          console.log(
            `[scheduleBillingMember] No vendors found for company ${company.id}`,
          );
          continue;
        }

        const currentDayStr = tanggalSekarang.toFormat("dd"); // "01", "02"
        const currentDayInt = Number(currentDayStr); // 1, 2

        // Members to process:
        // 1. Individual billingDate matches today (01, 1, etc.)
        // 2. No individual billingDate AND vendor default matches today
        const billingDateFilters = [
          currentDayStr,
          String(currentDayInt),
          currentDayInt,
        ];

        let memberCriteria = {
          vendorId: {
            [Op.in]: getAllVendor.map((item) => item.id),
          },
          status: 1,
          [Op.or]: [{ billingDate: { [Op.in]: billingDateFilters } }],
        };

        // If vendor default billing date is today, also include members with no individual date
        if (Number(billing.billingDate) === currentDayInt) {
          memberCriteria[Op.or].push({ billingDate: null });
          memberCriteria[Op.or].push({ billingDate: "" });
        }
        console.log(memberCriteria, "memberCriteria");
        // Fetch members matching today's billing date
        const getMember = await Member.findAll({
          where: memberCriteria,
          include: [
            {
              model: HistoryPayment,
              attributes: [
                "id",
                "memberId",
                "amount",
                "paymentMethod",
                "title",
                "paymentUrl",
                "status",
                "monthYear",
                "invoiceId",
                "referencePayment",
              ],
              required: false,
            },
            {
              model: Users,
              required: true,
              attributes: ["name", "email"],
            },
            {
              model: VendorRegion,
              as: "vendorRegion",
              required: false,
            },
            {
              model: VendorOdp,
              required: false,
            },
            {
              model: VendorPackage,
              required: false,
            },
            {
              model: TaxMasters,
              required: false,
            },
          ],
          limit: subs.maxCustomer || 500,
        });

        console.log(
          `[scheduleBillingMember] Comp: ${company.name} | Found ${getMember.length} members for today (Day: ${currentDayStr})`,
        );

        console.log(
          `[scheduleBillingMember] Processing ${getMember.length} members for company ${company.name}`,
        );

        for (let mbr = 0; mbr < getMember.length; mbr++) {
          const member = getMember[mbr];
          console.log(company?.name , member,'ini member')
          try {
            let billingDate = member.billingDate || billing.billingDate;
            console.log(billingDate,currentDayInt, "billingDate nya");
            // Query already filters by date, this is an extra safety check
            if (Number(billingDate) !== currentDayInt) {
              continue;
            }

            const itemMember = member.dataValues;
            const billingType = member.billingType || "fixed";

            // Calculate which month this bill is for
            let billMonth = DateTime.now().setZone(timeZone);
            if (billingType === "postpaid" || billingType === "fixed") {
              billMonth = billMonth.minus({ months: 1 });
            }
            const targetMonthYear = billMonth.toFormat("yyyy-MM");

            // Filter history payments to see if an invoice for the target month exists
            const existingInvoice = itemMember.history_payments.find(
              (hp) => hp.monthYear === targetMonthYear,
            );

            // Create invoice if no history_payments for the target month
            if (!existingInvoice && itemMember.status == 1) {
              // FIX: Use findOrCreate to prevent race conditions
              const [createInvoice, created] =
                await HistoryPayment.findOrCreate({
                  where: {
                    memberId: itemMember.id,
                    monthYear: targetMonthYear,
                  },
                  defaults: {
                    userId: itemMember.userId,
                    amount: itemMember.price,
                    paymentMethod: null,
                    title: `Tagihan bulan ${billMonth.toLocaleString({ month: "long", year: "numeric" })}`,
                    paymentUrl: null,
                    status: "PENDING",
                    adminFee: 3000,
                    paymentType: "payment_subscription",
                    name: itemMember.user.name,
                    description: "Tagihan Internet " + itemMember.user.name,
                    vendorId: itemMember.vendorId,
                    invoiceId: await generateInvoiceIDCustomer(),
                    referencePayment: null,
                  },
                });

              if (!created) {
                console.log(
                  `[scheduleBillingMember] Invoice already exists for member ${itemMember.id}, monthYear ${targetMonthYear}`,
                );
                itemMember.history_payments = [createInvoice.dataValues];
              } else {
                console.log(
                  `[scheduleBillingMember] Created new invoice for member ${itemMember.id}`,
                );

                // Check for unpaid invoice from previous period
                const getInvoice = await HistoryPayment.findOne({
                  where: {
                    memberId: itemMember.id,
                    monthYear: billMonth
                      .minus({ months: 1 })
                      .toFormat("yyyy-MM"),
                    status: "PENDING",
                  },
                });

                // If there's an unpaid invoice, add it to current invoice amount
                if (getInvoice) {
                  await HistoryPayment.update(
                    {
                      amount:
                        parseFloat(getInvoice.amount) +
                        parseFloat(itemMember.price),
                      referencePayment: getInvoice.id,
                    },
                    {
                      where: { id: createInvoice.id },
                    },
                  );

                  await HistoryPayment.update(
                    {
                      status: "CANCEL",
                    },
                    {
                      where: { id: getInvoice.id },
                    },
                  );
                }

                // Refresh invoice data to get actual amount (price + debt)
                const currentInvoice = await HistoryPayment.findByPk(
                  createInvoice.id,
                );
                console.log(currentInvoice,'ini dia invoice nya')
                // Process tax if applicable
                let baseAmount = parseFloat(currentInvoice.amount);
                let totalAmount = baseAmount;
                let taxAmount = 0;
                let historyDetail = [];

                if (member.taxable) {
                  let harga = parseFloat(itemMember.price); // Tax only on current month's price
                  const getTax = member.tax_master;

                  if (getTax) {
                    const taxRate = getTax.percentage / 100;
                    if (itemMember.inclusiveTax) {
                      const dpp = +(harga / (1 + taxRate)).toFixed(2);
                      taxAmount = +(harga - dpp).toFixed(2);
                      // totalAmount stays as baseAmount because baseAmount already includes the price (which includes tax)
                    } else {
                      taxAmount = +(harga * taxRate).toFixed(2);
                      totalAmount = +(baseAmount + taxAmount).toFixed(2);
                    }

                    historyDetail.push({
                      title: itemMember.inclusiveTax
                        ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
                        : `PPN (${parseFloat(getTax.percentage)}%)`,
                      amount: taxAmount,
                      description: getTax.description,
                      inclusiveTax: itemMember.inclusiveTax,
                      showInvoice: true,
                    });

                    if (getTax.isBhpUso) {
                      const taxBhp = harga * (getTax.bhpPercentage / 100);
                      historyDetail.push({
                        title: "Utang BHP",
                        amount: taxBhp,
                        description: getTax.description,
                        inclusiveTax: false,
                        showInvoice: getTax.showBhpUso,
                      });

                      const taxUso = harga * (getTax.usoPercentage / 100);
                      historyDetail.push({
                        title: "Utang USO",
                        amount: taxUso,
                        description: getTax.description,
                        inclusiveTax: false,
                        showInvoice: getTax.showBhpUso,
                      });
                    }
                  }
                }

                if (historyDetail.length > 0) {
                  let bodyDetail = historyDetail.map((item) => {
                    return { ...item, historyPaymentId: createInvoice.id };
                  });
                  await HistoryPaymentDetail.bulkCreate(bodyDetail);
                }

                await HistoryPayment.update(
                  {
                    totalAmount,
                  },
                  {
                    where: { id: createInvoice.id },
                  },
                );

                // Refresh createInvoice data after updates
                const updatedInvoice = await HistoryPayment.findByPk(
                  createInvoice.id,
                );
                itemMember.history_payments = [updatedInvoice.dataValues];
              }
            }

            // Send billing notification
            // Refresh member data specifically for history_payments if it was created/updated
            const finalMemberData = { ...itemMember };
            if (!existingInvoice) {
              const updatedInvoice = await HistoryPayment.findOne({
                where: {
                  memberId: itemMember.id,
                  monthYear: targetMonthYear,
                },
              });
              if (updatedInvoice) {
                finalMemberData.history_payments = [updatedInvoice.dataValues];
              }
            } else {
              finalMemberData.history_payments = [existingInvoice];
            }
            console.log(finalMemberData,'hasil finalMemberData')
            if (
              finalMemberData.history_payments.length > 0 &&
              finalMemberData.status == 1
            ) {
              if (finalMemberData.history_payments[0].status == "PENDING") {
                // Get reference payments if any
                let idPayment = itemMember.history_payments[0].referencePayment
                  ? String(itemMember.history_payments[0].referencePayment)
                      .split(",")
                      .map((n) => Number(n))
                  : [];

                if (idPayment.length > 0) {
                  const getHistoryBefor = await HistoryPayment.findAll({
                    where: {
                      id: { [Op.in]: idPayment },
                    },
                    attributes: [
                      "id",
                      "memberId",
                      "amount",
                      "paymentMethod",
                      "title",
                      "paymentUrl",
                      "status",
                      "monthYear",
                      "referencePayment",
                    ],
                  });

                  if (getHistoryBefor.length > 0) {
                    itemMember.history_payments = [
                      ...itemMember.history_payments,
                      ...getHistoryBefor,
                    ];
                  }
                }
                console.log('job berjalan')
                await createJobsBilling({
                  companyId: company.vendorCode,
                  billingDate,
                  itemMember: finalMemberData,
                  billingData: billing,
                });
              }
            }
          } catch (memberError) {
            // FIX: Log error and continue to next member instead of stopping
            console.error(
              `[scheduleBillingMember] Error processing member ${getMember[mbr].id}:`,
              memberError,
            );
            Sentry.captureException(memberError);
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

// di jalankan setiap jam 12:30

export const checkSuspendMemberJob = async (req, res) => {
  console.log(
    `[${DateTime.now().toFormat(
      "yyyy-MM-dd HH:mm:ss",
    )}] Running checkSuspendMemberJob...`,
  );

  try {
    if (req.query.params == "7h3W0rLd1nY0urH4n") {
      // Get all active billings
      const allBillings = await VendorBilling.findAll({
        where: {
          isActive: true,
        },
        attributes: [
          "id",
          "billingDate",
          "billingTime",
          "messageWhatsapp",
          "messageEmail",
          "isEmail",
          "isWhatsapp",
          "pushNotification",
          "autoSuspend",
          "isActive",
          "vendorSmtpId",
          "vendorId",
          "whatsappModuleId",
          "numberOfDaySuspend",
          "messageWhatsappIsolir",
          "userId",
        ],
        include: {
          model: Users,
          include: {
            model: CompanyInformation,
            where: { status: 1 },
          },
        },
      });

      // Filter billings where current time matches billingTime in company's timezone
      const billings = allBillings.filter((billing) => {
        const timeZone =
          billing.user?.company_information?.timeZone || "Asia/Jakarta";
        const currentTimeInTz = DateTime.now()
          .setZone(timeZone)
          .toFormat("HH:mm");
        return billing.billingTime === currentTimeInTz;
      });

      console.log(
        `[checkSuspendMemberJob] Found ${billings.length} matching billings out of ${allBillings.length} total`,
      );

      for (const billing of billings) {
        const billingData = billing.dataValues;
        const company = billing.user?.company_information;
        if (!company) continue;

        const subs = await VendorSubscription.findOne({
          where: {
            userId: billingData.userId,
          },
        });

        const getAllVendor = await Vendor.findAll({
          where: {
            companyInformationId: company.id,
          },
        });
        //   return res.json(company)
        const vendor = company;
        const timeZone = vendor.timeZone || "Asia/Jakarta";

        console.log(`Processing billing vendor: ${vendor.name} (${vendor.id})`);

        // Ambil member aktif (isolir false dikirim reminder, isolir true diabaikan)
        const members = await Member.findAll({
          where: {
            vendorId: {
              [Op.in]: getAllVendor.map((item) => item.id),
            },
            status: 1,
            isolir: false,
          },
          include: [
            {
              model: HistoryPayment,
              attributes: [
                "id",
                "memberId",
                "amount",
                "paymentMethod",
                "title",
                "paymentUrl",
                "status",
                "monthYear",
                "referencePayment",
                "invoiceId",
              ],
              required: false, // Filter manually inside for dynamic monthYear
            },
            {
              model: Users,
              required: true,
              attributes: ["name", "email"],
            },
            {
              model: VendorRegion,
              as: "vendorRegion",
              required: false,
            },
            {
              model: VendorOdp,
              required: false,
            },
            {
              model: VendorPackage,
              required: false,
            },
            {
              model: TaxMasters,
              required: false,
            },
          ],
          limit: subs?.maxCustomer || 500,
        });

        // return res.json(members)

        if (members.length === 0) continue;

        // Proses setiap member secara paralel (batasi agar tidak overload DB)
        await Promise.all(
          members.map(async (member) => {
            try {
              const memberData = member.dataValues;
              const billingType = memberData.billingType || "fixed";
              const dueDateInterval =
                memberData.dueDateInterval !== undefined &&
                memberData.dueDateInterval !== null
                  ? Number(memberData.dueDateInterval)
                  : 5;
              const isolirInterval =
                memberData.isolirInterval !== undefined &&
                memberData.isolirInterval !== null
                  ? Number(memberData.isolirInterval)
                  : 0;

              const tanggalSekarang = DateTime.now().setZone(timeZone);
              const billingDay = Number(
                memberData.billingDate || billing.billingDate || 5,
              );

              // Calculate target check month
              let checkMonth = DateTime.now().setZone(timeZone);
              if (billingType === "postpaid" || billingType === "fixed") {
                checkMonth = checkMonth.minus({ months: 1 });
              }
              const checkMonthYear = checkMonth.toFormat("yyyy-MM");

              // Check if recent unpaid invoice exists
              const pendingInvoice = memberData.history_payments.find(
                (hp) =>
                  hp.monthYear === checkMonthYear && hp.status === "PENDING",
              );

              if (!pendingInvoice) return;

              // 1. Calculate actual billing date for the pending invoice
              // If postpaid: Invoice for 2025-12 was generated on 2026-01-billingDay

              let billingDateTime = DateTime.fromFormat(
                pendingInvoice.monthYear,
                "yyyy-MM",
                { zone: timeZone },
              ).set({ day: billingDay });

              if (billingType === "postpaid" || billingType === "fixed") {
                billingDateTime = billingDateTime.plus({ months: 1 });
              }

              const isolirDate = billingDateTime.plus({
                days: dueDateInterval + isolirInterval,
              });

              // Check for Isolir Process
              if (isolirDate.hasSame(tanggalSekarang, "day")) {
                // Ambil history payment sebelumnya jika ada referencePayment
                let referenceIds = pendingInvoice.referencePayment
                  ? String(pendingInvoice.referencePayment)
                      ?.split(",")
                      .map(Number)
                  : [];

                if (referenceIds.length > 0) {
                  const historyBefore = await HistoryPayment.findAll({
                    where: { id: { [Op.in]: referenceIds } },
                    attributes: [
                      "id",
                      "memberId",
                      "amount",
                      "paymentMethod",
                      "title",
                      "paymentUrl",
                      "status",
                      "monthYear",
                      "referencePayment",
                    ],
                  });

                  if (historyBefore.length > 0) {
                    memberData.history_payments.push(...historyBefore);
                  }
                }

                await createJobsSuspendMember({
                  companyId: company.vendorCode,
                  itemMember: memberData,
                  billingData,
                  type: "isolir",
                });

                console.log(
                  `Job isolir dibuat untuk member: ${memberData.customerCode}`,
                );
              }
            } catch (err) {
              console.error(`Error memproses member ID ${member.id}:`, err);
              Sentry.captureException(err);
            }
          }),
        );
      }

      res.json({
        success: true,
      });

      console.log("✅ checkSuspendMemberJob selesai dijalankan.");
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
      });
    }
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
      // Get all active billings
      const allBillings = await VendorBilling.findAll({
        where: {
          isActive: true,
        },
        include: {
          model: Users,
          include: {
            model: CompanyInformation,
            where: { status: 1 },
          },
        },
      });

      // Filter billings where current time matches billingTime in company's timezone
      const billings = allBillings.filter((billing) => {
        const timeZone =
          billing.user?.company_information?.timeZone || "Asia/Jakarta";
        const currentTimeInTz = DateTime.now()
          .setZone(timeZone)
          .toFormat("HH:mm");
        return billing.billingTime === currentTimeInTz;
      });

      console.log(
        `[checkDueDateJob] Found ${billings.length} matching billings out of ${allBillings.length} total`,
      );

      for (const billing of billings) {
        const company = billing.user?.company_information;
        if (!company) continue;

        const getAllVendor = await Vendor.findAll({
          where: { companyInformationId: company.id },
        });

        const timeZone = company.timeZone || "Asia/Jakarta";

        const members = await Member.findAll({
          where: {
            vendorId: { [Op.in]: getAllVendor.map((v) => v.id) },
            status: 1,
            isolir: false,
          },
          include: [
            {
              model: HistoryPayment,
              where: { status: "PENDING" },
              required: true,
            },
            { model: Users, required: true, attributes: ["name", "email"] },
            { model: VendorRegion, as: "vendorRegion", required: false },
            { model: VendorOdp, required: false },
            { model: VendorPackage, required: false },
            { model: TaxMasters, required: false },
          ],
        });

        if (members.length === 0) continue;

        await Promise.all(
          members.map(async (member) => {
            try {
              const memberData = member.dataValues;
              const dueDateInterval = memberData.dueDateInterval ?? 5;
              const isolirInterval =
                memberData.isolirInterval !== undefined &&
                memberData.isolirInterval !== null
                  ? Number(memberData.isolirInterval)
                  : 0;

              const tanggalSekarang = DateTime.now().setZone(timeZone);

              const billingType = member.billingType || "fixed";
              const billingDay = Number(
                memberData.billingDate || billing.billingDate || 5,
              );

              for (const pendingInvoice of member.history_payments) {
                let billingDateTime = DateTime.fromFormat(
                  pendingInvoice.monthYear,
                  "yyyy-MM",
                  { zone: timeZone },
                ).set({ day: billingDay });

                if (billingType === "postpaid" || billingType === "fixed") {
                  billingDateTime = billingDateTime.plus({ months: 1 });
                }

                const dueDate = billingDateTime.plus({ days: dueDateInterval });

                if (dueDate.hasSame(tanggalSekarang, "day")) {
                  // Jika isolirInterval 0, maka ini juga merupakan hari isolir.
                  // Kita lewatkan notif jatuh tempo agar tidak double dengan notif isolir.
                  if (isolirInterval > 0) {
                    await createJobsSuspendMember({
                      companyId: company.vendorCode,
                      itemMember: memberData,
                      billingData: billing,
                      type: "due_date",
                    });
                  }
                }
              }
            } catch (err) {
              console.error(
                `Error processing Due Date for member ${member.id}:`,
                err,
              );
            }
          }),
        );
      }

      res.json({ success: true });
    } else {
      res.status(403).json({ success: false, message: "Forbidden" });
    }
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

export const backupDatabase = (req, res) => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFileName = `../../backup_database/backup-${timestamp}.sql`;
  const backupFilePath = path.join(dirname, backupFileName);
  // return res.json(backupFilePath)
  try {
    if (req.query.params === "7h3W0rLd1nY0urH4n") {
      const command = `${process.env.BACKUP_PATH} -u root -p${process.env.DATABASE_PASSWORD} ${process.env.DATABASE_NAME} > ${backupFilePath}`;
      exec(command, async (error, stdout, stderr) => {
        if (error) {
          console.error("Backup failed:", error.message);
          return;
        }
        if (stderr) console.warn("Warning:", stderr);
        await sendBackupEmail(backupFilePath);
        await deleteBackupFile(backupFilePath);
      });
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

async function sendBackupEmail(backupFilePath) {
  return new Promise((resolve, reject) => {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT,
      secure: process.env.SMTP_SECURITY === "tls", // true for port 465, false for other ports
      auth: {
        user: process.env.SMTP_USERNAME,
        pass: process.env.SMTP_PASSWORD,
      },
    });

    const mailOptions = {
      from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
      to: "adeabdurahman7@gmail.com",
      subject: "Backup MySQL",
      text: `Berikut adalah file backup ${
        process.env.NODE_ENV
      } MySQL Wiku ID. ${new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date())}`,
      attachments: [
        {
          filename: path.basename(backupFilePath),
          path: backupFilePath,
        },
      ],
    };

    // Mengirim email
    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        reject(`Error sending email: ${error}`);
      } else {
        resolve(info.response);
      }
    });
  });
}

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
