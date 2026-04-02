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
      const { type } = job.data;

      // ==========================================
      // CASE 1: TRIGGER_BILLING (Master Job)
      // ==========================================
      if (type === "TRIGGER_BILLING") {
        const { billingId, companyId } = job.data;
        console.log(
          `[BillingWorker] Processing TRIGGER_BILLING for billingId: ${billingId}`,
        );

        try {
          const billing = await VendorBilling.findByPk(billingId, {
            include: {
              model: Users,
              required: true,
              include: {
                model: CompanyInformation,
                required: true,
                where: { status: 1 },
              },
            },
          });
          if (!billing) return;

          const getDevice = await WhatsappModule.findByPk(billing.whatsappModuleId);
          const isOfficial = getDevice && getDevice.deviceType === 'official';

          const company = billing.user.company_information;
          const timeZone = company.timeZone || "Asia/Jakarta";
          const tanggalSekarang = DateTime.now().setZone(timeZone);

          const subs = await VendorSubscription.findOne({
            where: { userId: billing.userId },
          });

          if (!subs) return;

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });

          if (getAllVendor.length === 0) return;

          const currentDayStr = tanggalSekarang.toFormat("dd");
          const currentDayInt = Number(currentDayStr);

          const billingDateFilters = [String(currentDayInt)];
          console.log(billingDateFilters, "ini billingDateFilters");
          const currentMonthYear = tanggalSekarang.toFormat("yyyy-MM");
          const lastMonthYear = tanggalSekarang
            .minus({ months: 1 })
            .toFormat("yyyy-MM");

          let memberCriteria = {
            vendorId: { [Op.in]: getAllVendor.map((item) => item.id) },
            status: 1,
            [Op.or]: [{ billingDate: { [Op.in]: billingDateFilters } }],
          };

          if (Number(billing.billingDate) === currentDayInt) {
            memberCriteria[Op.or].push(
              { billingDate: null },
              { billingDate: "" },
            );
          }

          const getMember = await Member.findAll({
            where: memberCriteria,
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
              { model: DiscountMasters, required: false }, // Include DiscountMasters
            ],
          });

          console.log(getMember, "ini data member");

          // Initialize queue and clear previous history before queuing new ones
          const targetCompanyCode = company.vendorCode;
          if (!starterQueueList.has(targetCompanyCode)) {
            starterQueueList.set(
              targetCompanyCode,
              new Queue(`billingQueue-${targetCompanyCode}`, {
                connection,
              }),
            );
          }
          const queue = starterQueueList.get(targetCompanyCode);

          console.log(`[BillingWorker] Cleaning up previous jobs for queue billingQueue-${targetCompanyCode}`);
          await queue.drain(true); // Removes all waiting and delayed jobs
          try {
            await queue.clean(86400000, 1000, 'completed');
            await queue.clean(86400000, 1000, 'failed');
          } catch (cleanErr) {
            console.error(`[BillingWorker] Error cleaning history:`, cleanErr);
          }

          for (let mbr = 0; mbr < getMember.length; mbr++) {
            const member = getMember[mbr];
            try {
              let billingDate = member.billingDate || billing.billingDate;
              if (Number(billingDate) !== currentDayInt) continue;

              const itemMember = member.get({ plain: true });
              const billingType = member.billingType || "fixed";

              let billMonth = tanggalSekarang;
              if (billingType === "postpaid") {
                billMonth = billMonth.minus({ months: 1 });
              }
              const targetMonthYear = billMonth.toFormat("yyyy-MM");

              let existingInvoice = itemMember.history_payments.find(
                (hp) => hp.monthYear === targetMonthYear,
              );

              if (!existingInvoice && itemMember.status == 1) {
                const getRekening = await RekeningVendor.findOne({
                  where: { userId: billing.userId },
                });

                let initialAdminFee = 4000;
                const feePolicy = getRekening?.feePolicy || "full";
                const customerAdminFee = parseFloat(
                  getRekening?.customerAdminFee || 0,
                );

                if (feePolicy === "free" || feePolicy === "subsidi") {
                  initialAdminFee = 0;
                } else {
                  initialAdminFee = customerAdminFee || 4000;
                }

                const [createInvoice, created] =
                  await HistoryPayment.findOrCreate({
                    where: {
                      memberId: itemMember.id,
                      monthYear: targetMonthYear,
                    },
                    defaults: {
                      userId: itemMember.userId,
                      amount: itemMember.price,
                      title: `Tagihan bulan ${billMonth.toLocaleString({ month: "long", year: "numeric" })}`,
                      status: "PENDING",
                      adminFee: initialAdminFee,
                      paymentType: "payment_subscription",
                      name: itemMember.user.name,
                      description: "Tagihan Internet " + itemMember.user.name,
                      vendorId: itemMember.vendorId,
                      invoiceId: await generateInvoiceIDCustomer(),
                    },
                  });

                if (created) {
                  // --- LOGIKA CLEANUP INVOICE LAMA (>2 BULAN) ---
                  // Auto-cancel invoice yang sudah terlalu lama (prevent zombie invoice)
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
                    console.log(
                      `[BillingWorker] Auto-cancel ${oldInvoices.length} old invoices (>2 months) for member ${itemMember.id}`,
                    );

                    await HistoryPayment.update(
                      {
                        status: "CANCEL",
                      },
                      {
                        where: {
                          id: { [Op.in]: oldInvoices.map((inv) => inv.id) },
                        },
                      },
                    );
                  }

                  // --- LOGIKA AKUMULASI HUTANG (Hanya bulan lalu yang masih valid) ---
                  const lastMonthStr = billMonth
                    .minus({ months: 1 })
                    .toFormat("yyyy-MM");

                  const prevInvoice = await HistoryPayment.findOne({
                    where: {
                      memberId: itemMember.id,
                      monthYear: lastMonthStr,
                      status: {
                        [Op.not]: "SUCCESS",
                      },
                    },
                    order: [["createdAt", "DESC"]],
                  });

                  if (prevInvoice) {
                    console.log(
                      `[BillingWorker] Accumulating debt from ${lastMonthStr} to ${targetMonthYear} for member ${itemMember.id}`,
                    );

                    await createInvoice.update({
                      amount:
                        parseFloat(prevInvoice.amount) +
                        parseFloat(itemMember.price),
                      referencePayment: prevInvoice.id,
                    });
                    await prevInvoice.update({
                      status: "CANCEL",
                    });
                  }

                  // --- LOGIKA DISKON & PAJAK ---
                  const refreshedInv = await createInvoice.reload();
                  let baseAmount = parseFloat(refreshedInv.amount);
                  let totalAmount = baseAmount;
                  let discountAmount = 0;
                  let historyDetail = [];

                  if (member?.discountMasterId && member?.discount_master) {
                    const discount = member.discount_master;
                    const discountStartDate = DateTime.fromISO(
                      member.discountStartDate || "1970-01-01",
                    );
                    const invoiceDate = DateTime.fromISO(
                      targetMonthYear + "-01",
                    );

                    let isValid = true;
                    if (invoiceDate < discountStartDate.startOf("month")) {
                      isValid = false;
                    }

                    if (isValid) {
                      if (discount.endDate) {
                        const discountEndDate = DateTime.fromISO(
                          discount.endDate,
                        );
                        if (invoiceDate > discountEndDate.endOf("month")) {
                          isValid = false;
                        }
                      }
                      if (discount.durationMonths) {
                        const diff = invoiceDate.diff(
                          discountStartDate,
                          "months",
                        ).months;
                        if (diff >= discount.durationMonths) {
                          isValid = false;
                        }
                      }
                    }

                    if (isValid && discount.isActive) {
                      let val = 0;
                      if (discount.discountType === "percentage") {
                        val =
                          baseAmount *
                          (parseFloat(discount.discountValue) / 100);
                      } else {
                        val = parseFloat(discount.discountValue);
                      }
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

                  if (member.taxable && member.tax_master) {
                    const harga = priceAfterDiscount;
                    const taxRate = member.tax_master.percentage / 100;

                    if (itemMember.inclusiveTax) {
                      const dpp = +(harga / (1 + taxRate)).toFixed(2);
                      const taxAmount = +(harga - dpp).toFixed(2);
                      historyDetail.push({
                        title: `Termasuk PPN (${parseFloat(member.tax_master.percentage)}%)`,
                        amount: taxAmount,
                        description: member.tax_master.description,
                        inclusiveTax: true,
                        showInvoice: true,
                      });
                    } else {
                      const taxAmount = +(harga * taxRate).toFixed(2);
                      totalAmount = +(priceAfterDiscount + taxAmount).toFixed(
                        2,
                      );
                      historyDetail.push({
                        title: `PPN (${parseFloat(member.tax_master.percentage)}%)`,
                        amount: taxAmount,
                        description: member.tax_master.description,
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
                  existingInvoice = (await createInvoice.reload()).get({
                    plain: true,
                  });
                } else {
                  existingInvoice = createInvoice.get({ plain: true });
                }
              }

              if (existingInvoice && existingInvoice.status == "PENDING") {
                // Trigger Individual Notification Job
                console.log(
                  `[BillingWorker] Queuing individual notification for member: ${itemMember.id} with safe delay (1-3 min stagger)`,
                );

                // Jeda 1 menit per member + random 0-2 menit (Total 1-3 menit stagger per member)
                // Ini sangat aman untuk menghindari ban WhatsApp
                const staggeredDelay = isOfficial ? 0 : (mbr * 120000 + Math.floor(Math.random() * 180000));

                await queue.add(
                  "billing-notification",
                  {
                    itemMember: {
                      ...itemMember,
                      history_payments: [existingInvoice],
                    },
                    billingData: billing.get({ plain: true }),
                    billingDate,
                  },
                  {
                    delay: staggeredDelay,
                    attempts: 3,
                    backoff: { type: "exponential", delay: 60000 },
                  },
                );
              }
            } catch (mbrErr) {
              console.error(
                `[BillingWorker] Error processing member ${member.id}:`,
                mbrErr,
              );
              Sentry.captureException(mbrErr);
            }
          }
        } catch (err) {
          console.error(`[BillingWorker] Master process failed:`, err);
          Sentry.captureException(err);
          throw err;
        }
        return;
      }

      // ==========================================
      // CASE 2: Individual Member Notification
      // ==========================================
      try {
        let { itemMember, billingData, billingDate } = job.data;
        await new Promise((resolve) => setTimeout(resolve, 1000));

        const getBilling = await VendorBilling.findOne({
          where: {
            id: billingData.id,
          },
        });
        console.log(getBilling, "ini data billing");
        const company = await CompanyInformation.findOne({
          where: {
            userId: getBilling.userId,
          },
        });

        const getDevice = await WhatsappModule.findOne({
          where: {
            id: getBilling.whatsappModuleId,
          },
          raw: true,
          nest: true,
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
        
        const getInvoice = await HistoryPayment.findOne({
          where: {
            memberId : itemMember.id,
            monthYear : DateTime.now().toFormat("yyyy-MM"),
          },
        });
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

          if(getBilling.messageWhatsapp){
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

          if(getBilling.messageWhatsapp){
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
