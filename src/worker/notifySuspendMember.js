import { Worker, Queue } from "bullmq";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv";
import { DateTime } from "luxon";
import VendorSmtp from "../models/VendorSmtp.js";
import { transporter } from "../config/Mailer.js";
import WhatsappModule from "../models/WhatsappModule.js";
import { RouterOSAPI } from "node-routeros";
import {
  decryptData,
  isolateCustomer,
  paramsLogins,
} from "../helper/HelperAll.js";
import Member from "../models/Member.js";
import HistoryPayment from "../models/HistoryPayment.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Vendor from "../models/Vendor.js";
import { Op } from "sequelize";
import VendorBilling from "../models/VendorBilling.js";
import Users from "../models/Users.js";
import VendorSubscription from "../models/VendorSubscription.js";
import TaxMasters from "../models/TaxModule.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import * as Sentry from "@sentry/node";
import LogActivity from "../models/LogActivity.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import {
  createJobsWhatsappBroadcast,
  createJobsWhatsappSuspend,
} from "../helper/job/jobWhatsappBot.js";

dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const starterWorkerList = new Map();
const starterQueueList = new Map();

async function findInvoiceMember(memberId, monthYear) {
  return await HistoryPayment.findOne({
    where: {
      memberId: memberId,
      monthYear: monthYear,
    },
    include: [
      {
        model: HistoryPaymentDetail,
      },
    ],
    order: [["createdAt", "DESC"]],
  });
}

export const startSuspendMember = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `SuspendMember-${companyId}`,
    async (job) => {
      const { type } = job.data;

      if (type === "TRIGGER_REMINDER_OR_SUSPEND") {
        const { billingId, userId, companyId } = job.data;
        // console.log(job.data)

        try {
          const billing = await VendorBilling.findByPk(billingId);

          const company = await CompanyInformation.findByPk(companyId);

          if (!billing) return;

          if (!company) return;

          const subs = await VendorSubscription.findOne({
            where: { userId: userId },
          });

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });

          const timeZone = company.timeZone || "Asia/Jakarta";
          const tanggalSekarang = DateTime.now().setZone(timeZone);

          // Ambil semua member aktif yang BELUM diisolir
          const members = await Member.findAll({
            where: {
              vendorId: { [Op.in]: getAllVendor.map((item) => item.id) },
              status: 1,
              isolir: false,
            },
            include: [
              {
                model: Users,
                attributes: ["name", "email"],
              },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
            ],
            limit: subs?.maxCustomer || 500,
          });

          if (members.length === 0) return;

          for (let i = 0; i < members.length; i++) {
            const member = members[i];
            try {
              const memberData = member.get({ plain: true });
              const dueDateInterval = memberData.dueDateInterval ?? 0;
              const isolirInterval = memberData.isolirInterval ?? 0;
              const billingDay = Number(memberData.billingDate || 5);

              const maxDay = tanggalSekarang.daysInMonth;
              const safeBillingDay = Math.min(billingDay, maxDay);

              // 1. Siklus Bulan Ini
              const billingDateCur = tanggalSekarang.set({
                day: safeBillingDay,
              });
              const dueDateCur = billingDateCur.plus({ days: dueDateInterval });
              const isolirDateCur = dueDateCur.plus({ days: isolirInterval });

              // 2. Siklus Bulan Lalu (antisipasi isolir yang nyebrang bulan)
              // Gunakan daysInMonth dari bulan lalu untuk safe day
              const tanggalBulanLalu = tanggalSekarang.minus({ months: 1 });
              const safeBillingDayPrev = Math.min(
                billingDay,
                tanggalBulanLalu.daysInMonth,
              );
              const billingDatePrev = tanggalBulanLalu.set({
                day: safeBillingDayPrev,
              });
              const dueDatePrev = billingDatePrev.plus({
                days: dueDateInterval,
              });
              const isolirDatePrev = dueDatePrev.plus({ days: isolirInterval || 0 });

              const todayFormat = tanggalSekarang.toFormat("yyyy-MM-dd");

              let sameDueDate = false;
              let sameIsolirDate = false;
              let targetMonthYear = null;
              let activeDueDate = null;
              let activeIsolirDate = null;

              // Check Siklus Bulan Ini
              if (todayFormat === dueDateCur.toFormat("yyyy-MM-dd")) {
                sameDueDate = true;
                activeDueDate = dueDateCur;
                activeIsolirDate = isolirDateCur;
                // Jika dueDate nyebrang bulan, invoice ada di bulan billing
                targetMonthYear =
                  dueDateCur.toFormat("yyyy-MM") >
                  billingDateCur.toFormat("yyyy-MM")
                    ? billingDateCur.toFormat("yyyy-MM")
                    : billingDateCur.toFormat("yyyy-MM");
              } else if (todayFormat === isolirDateCur.toFormat("yyyy-MM-dd")) {
                sameIsolirDate = true;
                activeDueDate = dueDateCur;
                activeIsolirDate = isolirDateCur;
                targetMonthYear =
                  dueDateCur.toFormat("yyyy-MM") >
                  billingDateCur.toFormat("yyyy-MM")
                    ? billingDateCur.toFormat("yyyy-MM")
                    : billingDateCur.toFormat("yyyy-MM");
              }
              // Check Siklus Bulan Lalu (Jika belum match di atas)
              else if (todayFormat === dueDatePrev.toFormat("yyyy-MM-dd")) {
                sameDueDate = true;
                activeDueDate = dueDatePrev;
                activeIsolirDate = isolirDatePrev;
                targetMonthYear = billingDatePrev.toFormat("yyyy-MM");
              } else if (
                todayFormat === isolirDatePrev.toFormat("yyyy-MM-dd")
              ) {
                sameIsolirDate = true;
                activeDueDate = dueDatePrev;
                activeIsolirDate = isolirDatePrev;
                targetMonthYear = billingDatePrev.toFormat("yyyy-MM");
              }

              if (sameDueDate || sameIsolirDate) {
                let dueDateFormat = activeDueDate.toFormat("dd-MM-yyyy");
                let isolirDateFormat = activeIsolirDate.toFormat("dd-MM-yyyy");
                let billingData = billing.get({ plain: true });

                const getInvoice = await findInvoiceMember(
                  memberData.id,
                  targetMonthYear,
                );

                if (!getInvoice) continue;

                const rawDates = new Set();
                let refId = getInvoice.referencePayment;
                rawDates.add(getInvoice.monthYear);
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

                let replacements = {
                  nama_pelanggan: memberData.user?.name || "-",
                  id_pelanggan: memberData.customerCode || "-",
                  wilayah: memberData.vendorRegion?.name || "-",
                  odp: memberData.vendor_odp?.name || "-",
                  paket: memberData.vendor_package?.name || "-",
                  harga_paket: new Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    maximumFractionDigits: 0,
                  }).format(memberData.price),
                  jumlah_tagihan: new Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    maximumFractionDigits: 0,
                  }).format(getInvoice.totalAmount),
                  company_email: company.email || "-",
                  company_whatsapp: company.whatsappNo || "-",
                  company_name: company.name || "-",
                  username: memberData.username || "-",
                  password: memberData.password || "-",
                  ppn: "-",
                  diskon: "",
                  total: new Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    maximumFractionDigits: 0,
                  }).format(getInvoice.totalAmount),
                  jatuh_tempo: activeDueDate
                    .setLocale("id")
                    .toFormat("dd MMMM yyyy"),
                  tanggal_tagihan: listTanggal.join(", "),
                  expired_date: activeDueDate
                    .setLocale("id")
                    .toFormat("dd MMMM yyyy"), // backward compatibility
                  tanggal_isolir: activeIsolirDate
                    .setLocale("id")
                    .toFormat("dd MMMM yyyy"),
                  payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${getInvoice.invoiceId}`,
                  contact: company.email,
                };

                if (getInvoice.history_payment_details.length > 0) {
                  let findDiscount = getInvoice.history_payment_details.find(
                    (item) =>
                      String(item.title).toLowerCase().includes("diskon"),
                  );
                  if (findDiscount) {
                    replacements.diskon =
                      findDiscount.title +
                      ` ${new Intl.NumberFormat("id-ID", {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      }).format(parseFloat(findDiscount.amount))}`;
                  }
                  let findPPN = getInvoice.history_payment_details.find(
                    (item) => String(item.title).toLowerCase().includes("ppn"),
                  );
                  if (findPPN) {
                    replacements.ppn =
                      findPPN.title +
                      ` ${new Intl.NumberFormat("id-ID", {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      }).format(parseFloat(findPPN.amount))}`;
                  }
                }

                let messageWhatsappIsolir = String(
                  billingData.messageWhatsappIsolir,
                ).replace(/\[([^\]]+)\]/g, function (match, key) {
                  return replacements[key] || match;
                });

                let messageWhatsappDueDate = String(
                  billingData.messageWhatsappDueDate,
                ).replace(/\[([^\]]+)\]/g, function (match, key) {
                  return replacements[key] || match;
                });
                if (getInvoice.status == "PENDING") {
                  if (dueDatePrev === isolirDatePrev) {
                    if (sameDueDate) {
                      await checkMemberDuedateWithSuspend({
                        memberData: memberData,
                        company: company.get({ plain: true }),
                        billingData: billingData,
                        messageWhatsappIsolir: messageWhatsappIsolir,
                        messageWhatsappDueDate: messageWhatsappDueDate,
                        getInvoice: getInvoice,
                      });
                    }
                  } else {
                    if (sameDueDate) {
                      // Hari ini jatuh tempo → kirim reminder saja (belum isolir)
                      await checkMemberDuedate({
                        memberData: memberData,
                        company: company.get({ plain: true }),
                        billingData: billingData,
                        messageWhatsappDueDate: messageWhatsappDueDate,
                        getInvoice: getInvoice,
                      });
                    }

                    if (sameIsolirDate) {
                      // Hari ini isolir → kirim notif isolir + eksekusi isolir
                      await checkMemberSuspend({
                        memberData: memberData,
                        company: company.get({ plain: true }),
                        billingData: billingData,
                        messageWhatsappIsolir: messageWhatsappIsolir,
                        getInvoice: getInvoice,
                      });
                    }
                  }
                }
              }
            } catch (err) {
              console.error(
                `[SuspendWorker] Error processing member ${member.id}:`,
                err,
              );
            }
          }
        } catch (error) {
          Sentry.captureException(error);
          throw error;
        }
        return;
      }
    },
    {
      connection,
    },
  );

  worker.on("completed", (job) => {
    console.log(
      `[SuspendMember] Job ${job.id} completed for company ${companyId}`,
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[SuspendMember] Job ${job?.id} failed for company ${companyId}:`,
      err.message,
    );
  });

  starterWorkerList.set(companyId, worker);
};

// ================================================
// Kondisi: dueDateFormat === isolirDateFormat (isolirInterval = 0)
// Jatuh tempo & isolir di hari yang sama
// → Kirim WA (pesan isolir atau reminder tergantung autoSuspend) + isolir jika autoSuspend aktif
// ================================================
async function checkMemberDuedateWithSuspend(data) {
  let clientMikrotik = null;
  try {
    const {
      memberData,
      company,
      billingData,
      messageWhatsappIsolir,
      messageWhatsappDueDate,
      getInvoice,
    } = data;

    // Re-check invoice status before action
    const checkInvoice = await HistoryPayment.findByPk(getInvoice.id);
    if (!checkInvoice || checkInvoice.status !== "PENDING") {
      console.log(
        `[SuspendWorker] Invoice ${getInvoice.id} is no longer PENDING, skipping actions.`,
      );
      return false;
    }

    if (billingData.isWhatsapp) {
      const getWhatsappModule = await WhatsappModule.findByPk(
        billingData.whatsappModuleId,
      );
      let target = [
        {
          number: memberData.whatsappNo,
          message:
            billingData.autoSuspend && memberData.autoSuspend
              ? messageWhatsappIsolir
              : messageWhatsappDueDate,
        },
      ];

      if (target[0].message) {
        await createJobsWhatsappSuspend({
          companyId: company.vendorCode,
          token: getWhatsappModule.token,
          body: target,
          broadcastId: billingData.id,
          broadcastTitle: "Tagihan Jatuh Tempo",
          invoiceId: getInvoice.id,
        });
      }
    }

    if (billingData.autoSuspend && memberData.autoSuspend) {
      const getVendor = await Vendor.findByPk(memberData.vendorId);
      const getClientMikrotik = await VendorMikrotik.findOne({
        where: { id: getVendor.vendorMikrotikId },
        raw: true,
        nest: true,
      });
      if (getClientMikrotik) {
        try {
          clientMikrotik = new RouterOSAPI(paramsLogins(getClientMikrotik));
          await clientMikrotik.connect();
          await isolateCustomer({
            clientMikrotik,
            getMember: memberData,
            connectionType: memberData.memberType,
            isolir: true,
            isDisabled: false,
          });

          await Member.update(
            { isolir: true },
            { where: { id: memberData.id } },
          );
        } catch (error) {
          await LogActivity.create({
            title: `Isolir ${memberData.user?.name} Gagal`,
            method: "POST",
            payload: JSON.stringify({
              memberId: memberData.id,
              invoiceId: getInvoice.id,
              error: error.toString(),
            }),
            icon: "pi pi-user-minus",
            severity: "error",
            message: `Pastikan VPN terhubung dengan baik`,
            action: "isolate_failed",
            userId: company.userId,
          });
          console.log(error);
        }
      }
    }

    return true;
  } catch (error) {
    console.log(error);
    return false;
  } finally {
    if (clientMikrotik) {
      await clientMikrotik.close();
    }
  }
}

// ================================================
// Kondisi: dueDateFormat !== isolirDateFormat + sameDueDate
// Hari ini = jatuh tempo, tapi isolir nanti (isolirInterval > 0)
// → Kirim reminder jatuh tempo saja, TIDAK isolir
// ================================================
async function checkMemberDuedate(data) {
  try {
    const {
      memberData,
      company,
      billingData,
      messageWhatsappDueDate,
      getInvoice,
    } = data;

    // Re-check invoice status before action
    const checkInvoice = await HistoryPayment.findByPk(getInvoice.id);
    if (!checkInvoice || checkInvoice.status !== "PENDING") {
      return false;
    }

    if (billingData.isWhatsapp) {
      const getWhatsappModule = await WhatsappModule.findByPk(
        billingData.whatsappModuleId,
      );
      let target = [
        {
          number: memberData.whatsappNo,
          message: messageWhatsappDueDate,
        },
      ];

      if (target[0].message) {
        await createJobsWhatsappSuspend({
          companyId: company.vendorCode,
          token: getWhatsappModule.token,
          body: target,
          broadcastId: billingData.id,
          broadcastTitle: "Reminder Jatuh Tempo",
          invoiceId: getInvoice.id,
        });
      }
    }

    return true;
  } catch (error) {
    console.log(error);
    return false;
  }
}

// ================================================
// Kondisi: dueDateFormat !== isolirDateFormat + sameIsolirDate
// Hari ini = tanggal isolir (setelah jatuh tempo lewat)
// → Kirim notif isolir + eksekusi isolir di MikroTik
// ================================================
async function checkMemberSuspend(data) {
  let clientMikrotik = null;
  try {
    const {
      memberData,
      company,
      billingData,
      messageWhatsappIsolir,
      getInvoice,
    } = data;

    // Re-check invoice status before action
    const checkInvoice = await HistoryPayment.findByPk(getInvoice.id);
    if (!checkInvoice || checkInvoice.status !== "PENDING") {
      return false;
    }

    // Kirim pesan isolir via WhatsApp
    if (billingData.isWhatsapp) {
      const getWhatsappModule = await WhatsappModule.findByPk(
        billingData.whatsappModuleId,
      );
      let target = [
        {
          number: memberData.whatsappNo,
          message: messageWhatsappIsolir,
        },
      ];

      if (target[0].message) {
        await createJobsWhatsappSuspend({
          companyId: company.vendorCode,
          token: getWhatsappModule.token,
          body: target,
          broadcastId: billingData.id,
          broadcastTitle: "Notifikasi Isolir",
          invoiceId: getInvoice.id,
        });
      }
    }

    // Eksekusi isolir di MikroTik
    if (billingData.autoSuspend && memberData.autoSuspend) {
      const getVendor = await Vendor.findByPk(memberData.vendorId);
      const getClientMikrotik = await VendorMikrotik.findOne({
        where: { id: getVendor.vendorMikrotikId },
        raw: true,
        nest: true,
      });
      if (getClientMikrotik) {
        try {
          clientMikrotik = new RouterOSAPI(paramsLogins(getClientMikrotik));
          await clientMikrotik.connect();
          await isolateCustomer({
            clientMikrotik,
            getMember: memberData,
            connectionType: memberData.memberType,
            isolir: true,
            isDisabled: false,
          });
          await Member.update(
            { isolir: true },
            { where: { id: memberData.id } },
          );
        } catch (error) {
          await LogActivity.create({
            title: `Isolir ${memberData.user?.name} Gagal`,
            method: "POST",
            payload: JSON.stringify({
              memberId: memberData.id,
              invoiceId: getInvoice.id,
              error: error.toString(),
            }),
            icon: "pi pi-user-minus",
            severity: "error",
            message: `Pastikan VPN terhubung dengan baik`,
            action: "isolate_failed",
            userId: company.userId,
          });

          console.log(error);
        }
      }
    }

    return true;
  } catch (error) {
    console.log(error);
    return false;
  } finally {
    if (clientMikrotik) {
      await clientMikrotik.close();
    }
  }
}
