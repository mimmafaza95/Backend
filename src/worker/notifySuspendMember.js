import { Worker, Queue } from "bullmq";
import dotenv from "dotenv";
import { DateTime } from "luxon";
import { setTimeout } from "timers/promises";
import WhatsappModule from "../models/WhatsappModule.js";
import { RouterOSAPI } from "node-routeros";
import {
  isolateCustomer,
  paramsLogins,
  sendNotification,
  formatWhatsAppNumber,
} from "../helper/HelperAll.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import Member from "../models/Member.js";
import HistoryPayment from "../models/HistoryPayment.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Vendor from "../models/Vendor.js";
import { Op } from "sequelize";
import VendorBilling from "../models/VendorBilling.js";
import Users from "../models/Users.js";
import VendorSubscription from "../models/VendorSubscription.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import * as Sentry from "@sentry/node";
import LogActivity from "../models/LogActivity.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import { createJobsWhatsappSuspend } from "../helper/job/jobWhatsappBot.js";
import { sendNotifUser } from "../helper/WebPush.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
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
  console.log(
    `[SuspendWorker] 🚀 Mendaftarkan Worker lokal Baru untuk Company: ${companyId}`,
  );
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
        let clinetMikrotikMap = new Map();
        try {
          const billing = await VendorBilling.findByPk(billingId);

          const company = await CompanyInformation.findOne({
            where: {
              vendorCode: companyId,
            },
          });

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
          });

          console.log(
            `[SuspendWorker] Found ${members.length} active members to process for company ${companyId}`,
          );

          // Update progress ke BullMQ agar bisa dimonitor di dashboard
          await job.updateProgress(10);
          await job.log(`Found ${members.length} members to process`);

          // Ambil semua MikroTik secara paralel agar lebih cepat (terutama jika ada 5 data)
          const vendorMikrotikConfigs = await Vendor.findAll({
            where: {
              companyInformationId: company.id,
            },
            include: [
              {
                model: VendorMikrotik,
                required: true
              },
            ],
          });

          for (let i = 0; i < vendorMikrotikConfigs.length; i++) {
            const vendor = vendorMikrotikConfigs[i];
            const config = vendor.vendor_mikrotik;

            if (!config) {
              console.log(
                `[SuspendWorker] VendorMikrotik not found for vendor ${vendor.id}, skipping...`,
              );
              clinetMikrotikMap.set(vendor.id, null);
              continue;
            }
            const clientMikrotik = new RouterOSAPI(paramsLogins(config));

            // Menambahkan error listener untuk menghindari aplikasi crash akibat unhandled EventEmitter error
            clientMikrotik.on("error", (err) => {
              console.error(`[SuspendWorker] Mikrotik Error Event (vendor ${vendor.id}):`, err.message);
            });

            clientMikrotik.on("timeout", (err) => {
              console.error(`[SuspendWorker] Mikrotik Timeout Event (vendor ${vendor.id}):`, err?.message || "Timed out");
            });

            try {
              await clientMikrotik.connect();
              clinetMikrotikMap.set(vendor.id, clientMikrotik);
              console.log(vendor?.name,'berhasil terhubung mikrotik')
            } catch (error) {
              console.log(
                `[SuspendWorker] Error connect mikrotik for vendor ${vendor.id}:`,
                error.message,
              );
              clinetMikrotikMap.set(vendor.id, null);
            }
          }
    
          if (members.length === 0) return;

          // Clear the sub-queue before adding new notification jobs
          const targetCompanyCode = company.vendorCode;
          if (!starterQueueList.has(targetCompanyCode)) {
            starterQueueList.set(
              targetCompanyCode,
              new Queue(`whatsappListQueue-${targetCompanyCode}`, {
                connection,
              }),
            );
          }
          console.log(
            `[SuspendWorker] Queue whatsappListQueue-${targetCompanyCode} is ready`,
          );
          // NOTE: Do NOT drain or clean queue here! It will delete pending jobs.
          // Queue cleanup should only happen in initBullQueue.js during startup.

          // Cache Whatsapp Module agar tidak query berulang di dalam loop member
          let whatsappModule = null;
          if (billing.isWhatsapp && billing.whatsappModuleId) {
            whatsappModule = await WhatsappModule.findByPk(
              billing.whatsappModuleId,
            );
          }
          console.log(
            `[SuspendWorker] ⚡ Memulai proses ${members.length} member untuk company ${companyId}...`,
          );
          for (let i = 0; i < members.length; i++) {
            // Jeda ke event loop setiap 5 iterasi agar BullMQ bisa perpanjang lock
            if (i > 0 && i % 5 === 0) {
              await setTimeout(500); // Tingkatkan dari 100ms ke 500ms

              // Update progress percentage (10% -> 90%)
              const progress = 10 + Math.floor((i / members.length) * 80);
              await job.updateProgress(progress);
              await job.log(
                `Processing member ${i + 1}/${members.length} (${progress}%)`,
              );

              console.log(
                `[SuspendWorker] Processing member ${i + 1}/${members.length}...`,
              );
            }
            const member = members[i];
            try {
              const memberData = member.get({ plain: true });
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
              const billingDay = Number(
                memberData.billingDate || billing.billingDate || 5,
              );

              const maxDay = tanggalSekarang.daysInMonth;
              const safeBillingDay = Math.min(billingDay, maxDay);

              // 1. Siklus Bulan Ini
              const billingDateCur = tanggalSekarang.set({
                day: safeBillingDay,
              });

              const dueDateCur = billingDateCur.plus({ days: dueDateInterval });
              const isolirDateCur = dueDateCur.plus({ days: isolirInterval });

              const tanggalBulanLalu = tanggalSekarang.minus({ months: 1 });
              const safeBillingDayPrev = Math.min(
                billingDay,
                tanggalBulanLalu.daysInMonth,
              );

              const billingDatePrev = tanggalBulanLalu.set({
                day: safeBillingDayPrev,
              });

              const hariIni = tanggalSekarang.startOf("day");
              const tglDueCur = dueDateCur.startOf("day");
              const tglIsolirCur = isolirDateCur.startOf("day");

              // Hitung siklus sebelumnya (Penting jika billing tgl 25 Jan -> Jatuh Tempo tgl 5 Feb)
              const dueDatePrev = billingDatePrev.plus({
                days: dueDateInterval,
              });
              const isolirDatePrev = dueDatePrev.plus({
                days: isolirInterval || 0,
              });
              const tglDuePrev = dueDatePrev.startOf("day");
              const tglIsolirPrev = isolirDatePrev.startOf("day");

              let sameDueDate = false;
              let sameIsolirDate = false;
              let targetMonthYear = billingDateCur.toFormat("yyyy-MM");
              let activeDueDate = dueDateCur;
              let activeIsolirDate = isolirDateCur;

              // Deteksi Event: Cek siklus isolir dulu (Prioritas Tinggi), lalu baru reminder (Prioritas Rendah)
              // Cek Prev dulu baru Cur agar tunggakan lama diproses duluan
              if (hariIni >= tglIsolirPrev) {
                sameIsolirDate = true;
                sameDueDate = tglDuePrev.hasSame(tglIsolirPrev, "day");
                activeDueDate = dueDatePrev;
                activeIsolirDate = isolirDatePrev;
                targetMonthYear = billingDatePrev.toFormat("yyyy-MM");
              } else if (hariIni >= tglIsolirCur) {
                sameIsolirDate = true;
                sameDueDate = tglDueCur.hasSame(tglIsolirCur, "day");
                activeDueDate = dueDateCur;
                activeIsolirDate = isolirDateCur;
                targetMonthYear = billingDateCur.toFormat("yyyy-MM");
              } else if (hariIni >= tglDuePrev) {
                sameDueDate = true;
                activeDueDate = dueDatePrev;
                activeIsolirDate = isolirDatePrev;
                targetMonthYear = billingDatePrev.toFormat("yyyy-MM");
              } else if (hariIni >= tglDueCur) {
                sameDueDate = true;
                activeDueDate = dueDateCur;
                activeIsolirDate = isolirDateCur;
                targetMonthYear = billingDateCur.toFormat("yyyy-MM");
              }

              console.log(memberData?.username, sameIsolirDate, "ini same");
              if (sameDueDate || sameIsolirDate) {
                let billingData = billing.get({ plain: true });

                const getInvoice = await findInvoiceMember(
                  memberData.id,
                  targetMonthYear,
                );
                console.log(
                  getInvoice?.invoiceId,
                  getInvoice?.status,
                  "ini invoice nya",
                );

                if (!getInvoice) continue;

                // Optimasi: Ambil reference payment chain dengan batch query (bukan loop sequential)
                const rawDates = new Set();
                rawDates.add(getInvoice.monthYear);

                // Kumpulkan semua reference IDs dulu
                const refIds = [];
                let currentRefId = getInvoice.referencePayment;
                while (currentRefId && refIds.length < 20) {
                  refIds.push(currentRefId);
                  // Kita perlu fetch satu per satu karena referencePayment adalah linked list
                  const ref = await HistoryPayment.findOne({
                    where: { id: currentRefId },
                    attributes: ["monthYear", "referencePayment", "status"],
                    raw: true,
                    nest: true,
                  });
                  if (!ref || ref.status === "SUCCESS") break;
                  rawDates.add(ref.monthYear);
                  currentRefId = ref.referencePayment;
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
                  company_vendor_code: company.vendorCode,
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
                  // Skenario 1: Jatuh tempo & isolir di hari yang sama (interval = 0)
                  if (activeDueDate.hasSame(activeIsolirDate, "day")) {
                    if (sameDueDate) {
                      await checkMemberDuedateWithSuspend({
                        memberData: memberData,
                        company: company.get({ plain: true }),
                        billingData: billingData,
                        messageWhatsappIsolir: messageWhatsappIsolir,
                        messageWhatsappDueDate: messageWhatsappDueDate,
                        getInvoice: getInvoice,
                        replacements: replacements,
                        whatsappModule: whatsappModule, // Gunakan cache
                      });
                      console.log(
                        `harusnya member ${memberData?.username} ini terisolir 1`,
                        {
                          billingData: {
                            autoSuspend: billingData.autoSuspend,
                            isWhatsapp: billingData.isWhatsapp,
                          },
                          memberData: {
                            autoSuspend: memberData.autoSuspend,
                            isolir: memberData.isolir,
                          },
                          getInvoice: {
                            status: getInvoice.status,
                            invoiceId : getInvoice.invoiceId
                          },
                        },
                      );
                      if (billingData.autoSuspend && memberData.autoSuspend) {
                        await Member.update(
                          { isolir: true },
                          { where: { id: memberData.id } },
                        );
                        if (clinetMikrotikMap.get(memberData.vendorId)) {
                          console.log('ini masuk nih isolir ', memberData.username)
                          try {
                            await isolateCustomer({
                              clientMikrotik: clinetMikrotikMap.get(
                                memberData.vendorId,
                              ),
                              getMember: memberData,
                              connectionType: memberData.memberType,
                              isolir: true,
                              isDisabled: false,
                            });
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
                          }
                        } else {
                          await LogActivity.create({
                            title: `Isolir ${memberData.user?.name} Gagal`,
                            method: "POST",
                            payload: JSON.stringify({
                              memberId: memberData.id,
                              invoiceId: getInvoice.id,
                            }),
                            icon: "pi pi-user-minus",
                            severity: "error",
                            message: `Pastikan VPN terhubung dengan baik`,
                            action: "isolate_failed",
                            userId: company.userId,
                          });
                        }
                      }
                    }
                  }
                  // Skenario 2: Jatuh tempo & isolir berbeda hari (interval > 0)
                  else {
                    if (sameDueDate) {
                      await checkMemberDuedate({
                        memberData: memberData,
                        company: company.get({ plain: true }),
                        billingData: billingData,
                        messageWhatsappDueDate: messageWhatsappDueDate,
                        getInvoice: getInvoice,
                        replacements: replacements,
                        whatsappModule: whatsappModule, // Gunakan cache
                      });
                    }

                    if (sameIsolirDate) {
                      await checkMemberSuspend({
                        memberData: memberData,
                        company: company.get({ plain: true }),
                        billingData: billingData,
                        messageWhatsappIsolir: messageWhatsappIsolir,
                        getInvoice: getInvoice,
                        replacements: replacements,
                        whatsappModule: whatsappModule, // Gunakan cache
                      });
                      console.log(
                        billingData.autoSuspend,
                        `harusnya member ${memberData?.username} ini terisolir 2`,
                      );
                      if (billingData.autoSuspend && memberData.autoSuspend) {
                        await Member.update(
                          { isolir: true },
                          { where: { id: memberData.id } },
                        );
                        if (clinetMikrotikMap.get(memberData.vendorId)) {
                          try {
                            await isolateCustomer({
                              clientMikrotik: clinetMikrotikMap.get(
                                memberData.vendorId,
                              ),
                              getMember: memberData,
                              connectionType: memberData.memberType,
                              isolir: true,
                              isDisabled: false,
                            });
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
                          }
                        } else {
                          await LogActivity.create({
                            title: `Isolir ${memberData.user?.name} Gagal`,
                            method: "POST",
                            payload: JSON.stringify({
                              memberId: memberData.id,
                              invoiceId: getInvoice.id,
                            }),
                            icon: "pi pi-user-minus",
                            severity: "error",
                            message: `Pastikan VPN terhubung dengan baik`,
                            action: "isolate_failed",
                            userId: company.userId,
                          });
                        }
                      }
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
        } finally {
          for (let [key, value] of clinetMikrotikMap.entries()) {
            if (value) {
              value.close();
            }
          }
          console.log(
            `[SuspendWorker] Finished processing for company ${companyId}`,
          );
        }

        // Mark job as complete with final progress
        await job.updateProgress(100);
        await job.log(`Completed processing for company ${companyId}`);

        return;
      }
    },
    {
      connection,
      lockDuration: 600000, // 10 Menit (cukup untuk proses member yang banyak)
      lockRenewTime: 30000, // Renew lock setiap 30 detik (lebih agresif)
      maxStalledCount: 3, // Boleh macet/restart hingga 3x sebelum benar-benar error
      concurrency: 1, // Pastikan hanya 1 job diproses per worker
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
  try {
    const {
      memberData,
      company,
      billingData,
      messageWhatsappIsolir,
      messageWhatsappDueDate,
      getInvoice,
      replacements,
      whatsappModule,
    } = data;

    // Re-check invoice status before action
    const checkInvoice = await HistoryPayment.findByPk(getInvoice.id);
    if (!checkInvoice || checkInvoice.status !== "PENDING") {
      console.log(
        `[SuspendWorker] Invoice ${getInvoice.id} is no longer PENDING, skipping actions.`,
      );
      return false;
    }

    if (
      billingData.isWhatsapp &&
      billingData.messageWhatsapp &&
      whatsappModule
    ) {
      const getWhatsappModule = whatsappModule;
      let target = [
        {
          number: formatWhatsAppNumber(memberData.whatsappNo),
          message:
            billingData.autoSuspend && memberData.autoSuspend
              ? messageWhatsappIsolir
              : messageWhatsappDueDate,
          originalMessage:
            billingData.autoSuspend && memberData.autoSuspend
              ? billingData.messageWhatsappIsolir
              : billingData.messageWhatsappDueDate,
          replacements: replacements,
          type:
            billingData.autoSuspend && memberData.autoSuspend
              ? "isolir"
              : "duedate",
        },
      ];

      if (target[0].message && target[0].message != "null") {
        if (getWhatsappModule.deviceType === "official") {
          await WhatsappClient.sendMessage(target, getWhatsappModule.token);
        } else {
          await createJobsWhatsappSuspend({
            companyId: company.vendorCode,
            token: getWhatsappModule.token,
            body: target,
            invoiceId: getInvoice.id,
          });
        }

        sendNotifUser([memberData.userId], {
          type: "notif_billing",
          title: "Tagihan Masuk",
          message:
            billingData.autoSuspend && memberData.autoSuspend
              ? messageWhatsappIsolir
              : messageWhatsappDueDate,
          url:
            process.env.HOST_FRONTEND +
            "/member_payment?code=" +
            getInvoice.invoiceId,
        });

        sendNotification({
          userId: memberData.userId,
          title: "Tagihan Masuk",
          description:
            billingData.autoSuspend && memberData.autoSuspend
              ? messageWhatsappIsolir
              : messageWhatsappDueDate,
          slug: "payment_subscription",
          payload: JSON.stringify({
            type: "whatsapp",
            data: {
              memberId: memberData.id,
            },
            invoiceId: getInvoice.id,
          }),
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
      replacements,
      whatsappModule,
    } = data;

    // Re-check invoice status before action
    const checkInvoice = await HistoryPayment.findByPk(getInvoice.id);
    if (!checkInvoice || checkInvoice.status !== "PENDING") {
      return false;
    }

    if (billingData.isWhatsapp && whatsappModule) {
      const getWhatsappModule = whatsappModule;
      let target = [
        {
          number: formatWhatsAppNumber(memberData.whatsappNo),
          message: messageWhatsappDueDate,
          originalMessage: billingData.messageWhatsappDueDate,
          replacements: replacements,
          type: "duedate",
        },
      ];

      if (target[0].message && target[0].message != "null") {
        if (getWhatsappModule.deviceType === "official") {
          await WhatsappClient.sendMessage(target, getWhatsappModule.token);
        } else {
          await createJobsWhatsappSuspend({
            companyId: company.vendorCode,
            token: getWhatsappModule.token,
            body: target,
            broadcastId: billingData.id,
            broadcastTitle: "Reminder Jatuh Tempo",
            invoiceId: getInvoice.id,
          });
        }

        sendNotifUser([memberData.userId], {
          type: "notif_billing",
          title: "Tagihan Jatuh Tempo",
          message: messageWhatsappDueDate,
          url:
            process.env.HOST_FRONTEND +
            "/member_payment?code=" +
            getInvoice.invoiceId,
        });

        sendNotification({
          userId: memberData.userId,
          title: "Tagihan Jatuh Tempo",
          description: messageWhatsappDueDate,
          slug: "payment_subscription",
          payload: JSON.stringify({
            type: "whatsapp",
            data: {
              memberId: memberData.id,
            },
            invoiceId: getInvoice.id,
          }),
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
  try {
    const {
      memberData,
      company,
      billingData,
      messageWhatsappIsolir,
      getInvoice,
      replacements,
      whatsappModule,
    } = data;

    // Re-check invoice status before action
    const checkInvoice = await HistoryPayment.findByPk(getInvoice.id);
    if (!checkInvoice || checkInvoice.status !== "PENDING") {
      return false;
    }

    // Kirim pesan isolir via WhatsApp
    if (billingData.isWhatsapp && whatsappModule) {
      const getWhatsappModule = whatsappModule;
      let target = [
        {
          number: formatWhatsAppNumber(memberData.whatsappNo),
          message: messageWhatsappIsolir,
          originalMessage: billingData.messageWhatsappIsolir,
          replacements: replacements,
          type: "isolir",
        },
      ];

      if (target[0].message && target[0].message != "null") {
        if (getWhatsappModule.deviceType === "official") {
          await WhatsappClient.sendMessage(target, getWhatsappModule.token);
        } else {
          await createJobsWhatsappSuspend({
            companyId: company.vendorCode,
            token: getWhatsappModule.token,
            body: target,
            broadcastId: billingData.id,
            broadcastTitle: "Notifikasi Isolir",
            invoiceId: getInvoice.id,
          });
        }

        sendNotifUser([memberData.userId], {
          type: "notif_billing",
          title: "Akun anda di isolir",
          message: messageWhatsappIsolir,
          url:
            process.env.HOST_FRONTEND +
            "/member_payment?code=" +
            getInvoice.invoiceId,
        });

        sendNotification({
          userId: memberData.userId,
          title: "Akun anda di isolir",
          description: messageWhatsappIsolir,
          slug: "payment_subscription",
          payload: JSON.stringify({
            type: "whatsapp",
            data: {
              memberId: memberData.id,
            },
            invoiceId: getInvoice.id,
          }),
        });
      }
    }
    return true;
  } catch (error) {
    console.log(error);
    return false;
  }
}
