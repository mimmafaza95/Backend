import { Worker, Queue } from "bullmq";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv";
import { DateTime } from "luxon";
import VendorSmtp from "../models/VendorSmtp.js";
import { transporter } from "../config/Mailer.js";
import WhatsappModule from "../models/WhatsappModule.js";
import { RouterOSAPI } from "node-routeros";
import { decryptData, isolateCustomer } from "../helper/HelperAll.js";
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

dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const starterWorkerList = new Map();
const starterQueueList = new Map();

export const startSuspendMember = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `SuspendMember-${companyId}`,
    async (job) => {
      console.log(
        `[SuspendWorker-${companyId}] Picking up job: ${job.name} (ID: ${job.id})`,
      );
      const { type } = job.data;

      // ==========================================
      // CASE 1: TRIGGER_SUSPEND (Master Job)
      // ==========================================
      if (type === "TRIGGER_SUSPEND") {
        const { billingId, userId, companyId } = job.data;
        console.log(
          `[SuspendWorker] Processing TRIGGER_SUSPEND for billingId: ${billingId}`,
        );

        try {
          const billing = await VendorBilling.findByPk(billingId, {
            include: {
              model: Users,
              include: { model: CompanyInformation, where: { status: 1 } },
            },
          });

          if (!billing) return;

          const company = billing.user?.company_information;
          if (!company) return;

          const subs = await VendorSubscription.findOne({
            where: { userId: billing.userId },
          });
          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });
          const timeZone = company.timeZone || "Asia/Jakarta";

          const currentMonth = DateTime.now()
            .setZone(timeZone)
            .toFormat("yyyy-MM");

          const members = await Member.findAll({
            where: {
              vendorId: { [Op.in]: getAllVendor.map((item) => item.id) },
              status: 1,
              isolir: false,
            },
            include: [
              {
                model: HistoryPayment,
                where: {
                  status: "PENDING",
                  monthYear: { [Op.lte]: currentMonth },
                },
                required: true,
                attributes: [
                  "id",
                  "monthYear",
                  "status",
                  "invoiceId",
                  "referencePayment",
                  "amount",
                  "totalAmount",
                ],
              },
              { model: Users, required: true, attributes: ["name", "email"] },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
              { model: TaxMasters, required: false },
            ],
            limit: subs?.maxCustomer || 500,
          });

          if (members.length === 0) return;

          for (let i = 0; i < members.length; i++) {
            const member = members[i];
            try {
              const memberData = member.get({ plain: true });
              const billingType = memberData.billingType || "fixed";
              const dueDateInterval = memberData.dueDateInterval ?? 5;
              const isolirInterval = memberData.isolirInterval ?? 0;

              const tanggalSekarang = DateTime.now().setZone(timeZone);
              const billingDay = Number(
                memberData.billingDate || billing.billingDate || 5,
              );

              const historyPayments = memberData.history_payments || [];
              const pendingInvoices = historyPayments
                .filter((hp) => hp.status === "PENDING")
                .sort((a, b) => a.monthYear.localeCompare(b.monthYear));

              if (pendingInvoices.length === 0) continue;

              // Gunakan tagihan tertua untuk menentukan tanggal isolir
              const pendingInvoice = pendingInvoices[0];

              // FIX: Handle invalid date untuk billingDate 29-31 di bulan dengan hari lebih sedikit
              let billingDateTime = DateTime.fromFormat(
                pendingInvoice.monthYear,
                "yyyy-MM",
                { zone: timeZone },
              );

              // Cek max hari di bulan ini (prevent overflow ke bulan berikutnya)
              const maxDayInMonth = billingDateTime.daysInMonth;
              const safeBillingDay = Math.min(billingDay, maxDayInMonth);

              if (safeBillingDay !== billingDay) {
                console.log(
                  `[SuspendWorker] Member ${memberData.id}: billingDay ${billingDay} adjusted to ${safeBillingDay} (${pendingInvoice.monthYear} has ${maxDayInMonth} days)`,
                );
              }

              billingDateTime = billingDateTime.set({ day: safeBillingDay });

              if (billingType === "postpaid") {
                billingDateTime = billingDateTime.plus({ months: 1 });
              }

              const isolirDate = billingDateTime.plus({
                days: dueDateInterval + isolirInterval,
              });

              const dueDate = billingDateTime.plus({ days: dueDateInterval });

              // --- SMART FILTER: Cek Apakah Invoice Masih Relevan ---
              // Invoice lama (>2 bulan) sudah di-auto-cancel oleh billing worker
              // Di sini hanya perlu cek apakah isolirDate sudah lewat
              if (pendingInvoice.monthYear < currentMonth) {
                // Jika isolirDate belum lewat, skip
                if (isolirDate > tanggalSekarang) {
                  console.log(
                    `[SuspendWorker] Member ${memberData.id} tagihan ${pendingInvoice.monthYear} belum sampai isolirDate, skip.`,
                  );
                  continue;
                }

                // Isolir date sudah lewat, proses catch-up
                console.log(
                  `[SuspendWorker] Member ${memberData.id} tagihan ${pendingInvoice.monthYear} catch-up isolir (cross-month case).`,
                );
              }

              // SAFETY CHECK: Jika periode billing belum dimulai, jangan isolir.

              // PERBAIKAN: Menggunakan <= agar jika terlewat di hari sebelumnya tetap terproses hari ini
              if (isolirDate <= tanggalSekarang) {
                const targetCompanyCode = company.vendorCode;
                if (!starterQueueList.has(targetCompanyCode)) {
                  starterQueueList.set(
                    targetCompanyCode,
                    new Queue(`SuspendMember-${targetCompanyCode}`, {
                      connection,
                    }),
                  );
                }
                const queue = starterQueueList.get(targetCompanyCode);

                // Safe delay: 1-3 menit per member untuk prevent WhatsApp ban
                // Base: 1 menit + Random: 0-2 menit = Total: 1-3 menit
                const staggeredDelay =
                  i * 60000 + Math.floor(Math.random() * 120000);

                await queue.add(
                  "suspend-member",
                  {
                    itemMember: {
                      ...memberData,
                      history_payments: [pendingInvoice],
                    },
                    billingData: billing.get({ plain: true }),
                    type: "isolir",
                  },
                  {
                    delay: staggeredDelay,
                    attempts: 3,
                    backoff: {
                      type: "exponential",
                      delay: 30000, // 30s, 60s, 120s
                    },
                  },
                );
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

      // ==========================================
      // CASE 2: TRIGGER_DUE_DATE (Master Job)
      // ==========================================
      if (type === "TRIGGER_DUE_DATE") {
        const { billingId, companyId } = job.data;
        console.log(
          `[SuspendWorker] Processing TRIGGER_DUE_DATE for billingId: ${billingId}`,
        );

        try {
          const billing = await VendorBilling.findByPk(billingId, {
            include: {
              model: Users,
              include: { model: CompanyInformation, where: { status: 1 } },
            },
          });

          if (!billing) return;

          const company = billing.user?.company_information;
          if (!company) return;

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });
          const timeZone = company.timeZone || "Asia/Jakarta";

          const currentMonth = DateTime.now()
            .setZone(timeZone)
            .toFormat("yyyy-MM");

          const members = await Member.findAll({
            where: {
              vendorId: { [Op.in]: getAllVendor.map((v) => v.id) },
              status: 1,
              isolir: false,
            },
            include: [
              {
                model: HistoryPayment,
                where: {
                  status: "PENDING",
                  monthYear: { [Op.lte]: currentMonth },
                },
                required: true,
                attributes: [
                  "id",
                  "monthYear",
                  "status",
                  "invoiceId",
                  "referencePayment",
                  "amount",
                  "totalAmount",
                ],
              },
              { model: Users, required: true, attributes: ["name", "email"] },
              { model: VendorRegion, as: "vendorRegion", required: false },
              { model: VendorOdp, required: false },
              { model: VendorPackage, required: false },
              { model: TaxMasters, required: false },
            ],
          });

          if (members.length === 0) return;

          for (let i = 0; i < members.length; i++) {
            const member = members[i];
            try {
              const memberData = member.get({ plain: true });
              const dueDateInterval = memberData.dueDateInterval ?? 5;
              const isolirInterval = memberData.isolirInterval ?? 0;
              const tanggalSekarang = DateTime.now().setZone(timeZone);
              const billingType = memberData.billingType || "fixed";
              const billingDay = Number(
                memberData.billingDate || billing.billingDate || 5,
              );

              for (const pendingInvoice of memberData.history_payments) {
                // FIX: Handle invalid date untuk billingDate 29-31 di bulan dengan hari lebih sedikit
                let billingDateTime = DateTime.fromFormat(
                  pendingInvoice.monthYear,
                  "yyyy-MM",
                  { zone: timeZone },
                );

                // Cek max hari di bulan ini (prevent overflow ke bulan berikutnya)
                const maxDayInMonth = billingDateTime.daysInMonth;
                const safeBillingDay = Math.min(billingDay, maxDayInMonth);

                if (safeBillingDay !== billingDay) {
                  console.log(
                    `[SuspendWorker] Member ${memberData.id}: billingDay ${billingDay} adjusted to ${safeBillingDay} (${pendingInvoice.monthYear} has ${maxDayInMonth} days)`,
                  );
                }

                billingDateTime = billingDateTime.set({ day: safeBillingDay });

                if (billingType === "postpaid") {
                  billingDateTime = billingDateTime.plus({ months: 1 });
                }

                // SAFETY CHECK: Jika periode billing belum dimulai, jangan kirim reminder/isolir.
                const dueDate = billingDateTime.plus({ days: dueDateInterval });
                const isolirDate = billingDateTime.plus({
                  days: dueDateInterval + isolirInterval,
                });

                // --- ANTI-SPAM: Skip reminder jika isolir terlalu dekat ---
                // Jika isolirInterval 0-1 hari, member akan langsung isolir tanpa grace period
                // Lebih baik skip reminder untuk avoid spam notification
                if (isolirInterval <= 1) {
                  console.log(
                    `[SuspendWorker] Member ${memberData.id} isolirInterval=${isolirInterval} (<=1), skip reminder untuk avoid spam.`,
                  );
                  continue;
                }

                // --- SMART FILTER: Cek Apakah Invoice Masih Relevan ---
                // Invoice lama (>2 bulan) sudah di-auto-cancel oleh billing worker
                // Di sini hanya perlu cek apakah dueDate sudah lewat
                if (pendingInvoice.monthYear < currentMonth) {
                  // Jika due date belum lewat, skip
                  if (dueDate > tanggalSekarang) {
                    continue;
                  }

                  // Due date sudah lewat, proses catch-up
                  console.log(
                    `[SuspendWorker] Member ${memberData.id} tagihan ${pendingInvoice.monthYear} catch-up reminder (cross-month case).`,
                  );
                }

                if (dueDate <= tanggalSekarang) {
                  const targetCompanyCode = company.vendorCode;
                  if (!starterQueueList.has(targetCompanyCode)) {
                    starterQueueList.set(
                      targetCompanyCode,
                      new Queue(`SuspendMember-${targetCompanyCode}`, {
                        connection,
                      }),
                    );
                  }
                  const queue = starterQueueList.get(targetCompanyCode);

                  // Safe delay: 1-3 menit per member untuk prevent WhatsApp ban
                  // Base: 1 menit + Random: 0-2 menit = Total: 1-3 menit
                  const staggeredDelay =
                    i * 60000 + Math.floor(Math.random() * 120000);

                  await queue.add(
                    "suspend-member",
                    {
                      itemMember: {
                        ...memberData,
                        history_payments: [pendingInvoice],
                      },
                      billingData: billing.get({ plain: true }),
                      type: "due_date",
                    },
                    {
                      delay: staggeredDelay,
                      attempts: 2, // Due date reminder: retry lebih sedikit
                      backoff: {
                        type: "exponential",
                        delay: 60000, // 60s, 120s
                      },
                    },
                  );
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

      const { itemMember, billingData, type: actionType } = job.data;
      console.log(
        `[SuspendQueue] Processing member ${itemMember.id} for type: ${actionType}`,
      );

      try {
        // ===============================
        // 1. VALIDATION BASIC
        // ===============================
        if (!itemMember || !billingData) {
          console.log("Invalid job payload");
          return;
        }

        if (
          !itemMember.history_payments ||
          itemMember.history_payments.length === 0
        ) {
          console.log(`No history payment for member ${itemMember.id}, skip`);
          return;
        }

        // ===============================
        // FRESH CHECK: Cek ulang status member & invoice terbaru dari database
        // ===============================
        const currentMember = await Member.findByPk(itemMember.id, {
          attributes: ["id", "isolir", "status"],
          raw: true,
        });

        if (!currentMember) {
          console.log(`Member ${itemMember.id} tidak ditemukan, skip`);
          return;
        }

        // Jika tujuan job adalah isolir, tapi member di DB sudah isolir, lewati
        if (type === "isolir" && currentMember.isolir) {
          console.log(
            `Member ${itemMember.id} sudah dalam status ISOLIR, skip`,
          );
          return;
        }

        const latestInvoice = await HistoryPayment.findOne({
          where: { id: itemMember.history_payments[0].id },
          attributes: ["id", "status", "monthYear"],
          raw: true,
        });

        if (!latestInvoice || latestInvoice.status == "SUCCESS") {
          console.log(
            `Invoice ${itemMember.history_payments[0].id} status: ${latestInvoice?.status || "NOT_FOUND"}, skip process untuk member ${itemMember.id}`,
          );
          return;
        }

        // Cek apakah ada invoice lain untuk bulan yang sama yang sudah SUCCESS
        // Ini untuk menangani kasus duplikat invoice (satu PENDING, satu SUCCESS)
        const duplicateSuccessInvoice = await HistoryPayment.findOne({
          where: {
            memberId: itemMember.id,
            monthYear: latestInvoice.monthYear,
            status: "SUCCESS",
          },
          attributes: ["id"],
          raw: true,
        });

        if (duplicateSuccessInvoice) {
          console.log(
            `Member ${itemMember.id} memiliki invoice SUCCESS untuk bulan ${latestInvoice.monthYear}, batalkan isolir (duplikat detect)`,
          );
          return;
        }

        // Cek apakah ada invoice yang LEBIH BARU yang sudah SUCCESS
        // Jika bulan depan sudah dibayar, maka bulan ini (yang pending) dianggap zombie atau sudah terbayar lewat akumulasi
        const newerSuccessInvoice = await HistoryPayment.findOne({
          where: {
            memberId: itemMember.id,
            monthYear: { [Op.gt]: latestInvoice.monthYear },
            status: "SUCCESS",
          },
          attributes: ["id", "monthYear"],
          raw: true,
        });

        if (newerSuccessInvoice) {
          console.log(
            `Member ${itemMember.id} sudah membayar tagihan yang lebih baru (${newerSuccessInvoice.monthYear}), batalkan isolir untuk tagihan lama (${latestInvoice.monthYear})`,
          );
          return;
        }

        // ===============================
        // 2. GET COMPANY
        // ===============================
        const company = await CompanyInformation.findOne({
          where: { userId: billingData.userId },
        });

        // ===============================
        // 3. GET VENDOR + MIKROTIK
        // ===============================
        const getVendor = await Vendor.findOne({
          where: { id: itemMember.vendorId },
          include: { model: VendorMikrotik },
        });

        if (!getVendor || !getVendor.vendor_mikrotik) {
          throw new Error(
            `Vendor Mikrotik config not found for vendorId ${itemMember.vendorId}`,
          );
        }

        let getDevice = null;
        if (billingData.whatsappModuleId) {
          getDevice = await WhatsappModule.findByPk(
            billingData.whatsappModuleId,
          );
        }

        // ===============================
        // 6. BUILD BILLING PERIOD (ANTI LOOP)
        // ===============================
        const rawDates = new Set();
        let refId = itemMember.history_payments[0].referencePayment;
        rawDates.add(itemMember.history_payments[0].monthYear);

        const visited = new Set();
        for (let i = 0; i < 20 && refId; i++) {
          if (visited.has(refId)) break;
          visited.add(refId);

          const ref = await HistoryPayment.findOne({
            where: { id: refId },
            attributes: ["monthYear", "referencePayment", "status"],
            raw: true,
          });

          if (!ref || ref.status === "SUCCESS") break;

          rawDates.add(ref.monthYear);
          refId = ref.referencePayment;
        }

        const listTanggal = [...rawDates]
          .sort()
          .map((m) =>
            DateTime.fromISO(m)
              .setLocale("id")
              .setZone(getVendor.timeZone)
              .toFormat("MMMM yyyy"),
          );

        // ===============================
        // 7. BUILD REPLACEMENTS
        // ===============================
        // Calculate Tax and Total
        let price = parseFloat(itemMember.price || 0);
        let taxAmount = 0;
        let totalAmount = price;

        if (itemMember.taxable) {
          const taxRate = (itemMember.tax_master?.percentage || 0) / 100;
          if (itemMember.inclusiveTax) {
            const dpp = +(price / (1 + taxRate)).toFixed(2);
            taxAmount = +(price - dpp).toFixed(2);
            totalAmount = price;
          } else {
            taxAmount = +(price * taxRate).toFixed(2);
            totalAmount = +(price + taxAmount).toFixed(2);
          }
        }

        const billingDay = Number(
          itemMember.billingDate || billingData.billingDate,
        );
        const dueDateInterval =
          itemMember.dueDateInterval !== undefined &&
          itemMember.dueDateInterval !== null
            ? Number(itemMember.dueDateInterval)
            : 5;
        const billingDateTime = DateTime.now()
          .setZone(getVendor.timeZone)
          .set({ day: billingDay });
        const dueDateObj = billingDateTime.plus({ days: dueDateInterval });

        const replacements = {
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
          company_email: company?.email || "-",
          company_whatsapp: company?.whatsappNo || "-",
          company_name: company?.name || "-",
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
          jatuh_tempo: dueDateObj.setLocale("id").toFormat("dd MMMM yyyy"),
          tanggal_tagihan: listTanggal.join(", "),
          billing_date: billingData.billingDate,
          jumlah_tagihan: new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(totalAmount),
          payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${itemMember.history_payments[0].invoiceId}`,
          contact: company?.email || "-",
        };

        // ===============================
        // 8. ISOLATE PROCESS (WITH INTERNAL RETRY)
        // ===============================
        let isolateSuccess = false;
        let lastError = null;
        const INTERNAL_MAX_RETRIES = 3;
        const RETRY_DELAY_MS = 5000; // 5 detik antara retry

        if (
          type === "isolir" &&
          itemMember.autoSuspend &&
          billingData.autoSuspend
        ) {
          // LAST-SECOND CHECK: Cek ulang invoice tepat sebelum isolir
          // Untuk mencegah race condition dengan payment
          const lastSecondInvoiceCheck = await HistoryPayment.findOne({
            where: { id: itemMember.history_payments[0].id },
            attributes: ["id", "status", "approveBy"],
            raw: true,
          });

          if (
            !lastSecondInvoiceCheck ||
            lastSecondInvoiceCheck.status !== "PENDING"
          ) {
            console.log(
              `[LastSecondCheck] Invoice ${itemMember.history_payments[0].id} status changed to ${lastSecondInvoiceCheck?.status || "NOT_FOUND"}, cancel isolir for member ${itemMember.id}`,
            );
            return;
          }

          for (let attempt = 1; attempt <= INTERNAL_MAX_RETRIES; attempt++) {
            try {
              console.log(
                `[Attempt ${attempt}/${INTERNAL_MAX_RETRIES}] Isolating member ${itemMember.id} (${itemMember.memberType})`,
              );

              // Reinitialize client untuk setiap attempt (fresh connection)
              const clientMikrotikRetry = new RouterOSAPI({
                host: decryptData(getVendor.vendor_mikrotik.host),
                port: decryptData(getVendor.vendor_mikrotik.port),
                user: decryptData(getVendor.vendor_mikrotik.username),
                password: decryptData(getVendor.vendor_mikrotik.password),
                timeout: 15, // timeout dalam detik
                logging: false,
              });

              await Promise.race([
                clientMikrotikRetry.connect(),
                new Promise((_, reject) =>
                  setTimeout(
                    () => reject(new Error("Mikrotik connection timeout")),
                    15000, // 15 detik timeout
                  ),
                ),
              ]);

              // Verifikasi koneksi berhasil
              if (!clientMikrotikRetry.connected) {
                throw new Error("Mikrotik connection failed - not connected");
              }

              await isolateCustomer({
                clientMikrotik: clientMikrotikRetry,
                getMember: itemMember,
                connectionType: itemMember.memberType,
                redirectUrl: "wiku.app/isolir",
                isolir: true,
                isDisabled: false,
              });

              isolateSuccess = true;
              console.log(`✅ Isolate SUCCESS for member ${itemMember.id}`);

              try {
                await clientMikrotikRetry.close();
              } catch (closeErr) {
                // Ignore close error
              }

              break; // Keluar dari loop jika sukses
            } catch (error) {
              lastError = error;
              console.error(
                `❌ [Attempt ${attempt}/${INTERNAL_MAX_RETRIES}] Isolate failed for member ${itemMember.id}:`,
                error.message,
              );

              // Log detail error untuk debugging
              console.error(
                `[IsolateError] Member: ${itemMember.customerCode}, Type: ${itemMember.memberType}, Error:`,
                {
                  message: error.message,
                  stack: error.stack?.split("\n").slice(0, 3).join("\n"),
                  mikrotikHost: getVendor?.vendor_mikrotik?.host
                    ? "[ENCRYPTED]"
                    : "N/A",
                },
              );

              // Jika bukan attempt terakhir, tunggu sebelum retry
              if (attempt < INTERNAL_MAX_RETRIES) {
                console.log(
                  `⏳ Waiting ${RETRY_DELAY_MS / 1000}s before retry...`,
                );
                await new Promise((resolve) =>
                  setTimeout(resolve, RETRY_DELAY_MS),
                );
              }
            }
          }

          // Update DB hanya jika isolate sukses
          if (isolateSuccess) {
            await Member.update(
              { isolir: true },
              { where: { id: itemMember.id } },
            );
          } else if (itemMember.autoSuspend && billingData.autoSuspend) {
            // Jika semua internal retry gagal, throw error untuk trigger BullMQ retry
            Sentry.captureException(lastError, {
              extra: {
                memberId: itemMember.id,
                vendorId: itemMember.vendorId,
                customerCode: itemMember.customerCode,
                mikrotikHost: decryptData(getVendor.vendor_mikrotik.host),
                attemptInfo: `Failed after ${INTERNAL_MAX_RETRIES} internal retries`,
              },
            });

            await LogActivity.create({
              title: `Isolir Pelanggan ${itemMember.user?.name} Gagal`,
              method: "POST",
              userId: company.userId,
              payload: null,
              icon: "pi pi-wallet",
              severity: "error",
              message: `Segera cek VPN anda pastikan terhubung dengan baik, sementara isolir manual di menu pelanggan.`,
              action: "isolate_failed",
            });

            // Throw error agar BullMQ melakukan retry sesuai konfigurasi
            throw new Error(
              `Isolir Pelanggan ${itemMember.user?.name} Gagal, ${lastError?.message}`,
            );
          }
        }

        // ===============================
        // 9. EMAIL NOTIFICATION
        // ===============================
        // CASE 1: Isolir notification (only for autoSuspend)
        if (
          type === "isolir" &&
          billingData.isEmail &&
          itemMember.autoSuspend &&
          billingData.autoSuspend
        ) {
          try {
            const smtpData = await VendorSmtp.findOne({
              where: { id: billingData.vendorSmtpId },
              raw: true,
            });

            if (smtpData && itemMember.user?.email) {
              const transports = transporter(
                smtpData.host,
                smtpData.email,
                smtpData.password,
                smtpData.port,
              );

              await transports.sendMail({
                from: `${getVendor.name} <${smtpData.email}>`,
                to: itemMember.user.email,
                subject: "[Penting] Layanan WiFi Anda Telah Diisolir",
                context: {
                  vendorLogo:
                    getVendor.vendorLogo ?? `https://wiku.app/img/wiku.png`,
                  content: `...`, // (isi HTML kamu tetap)
                },
                template: "reminder_member",
              });
            }
          } catch (err) {
            Sentry.captureException(err);
          }
        }

        // CASE 2: Due date reminder (for ALL members)
        if (type === "due_date" && billingData.isEmail) {
          try {
            const smtpData = await VendorSmtp.findOne({
              where: { id: billingData.vendorSmtpId },
              raw: true,
            });

            if (smtpData && itemMember.user?.email) {
              const transports = transporter(
                smtpData.host,
                smtpData.email,
                smtpData.password,
                smtpData.port,
              );

              await transports.sendMail({
                from: `${getVendor.name} <${smtpData.email}>`,
                to: itemMember.user.email,
                subject: "Pengingat Jatuh Tempo Tagihan",
                context: {
                  vendorLogo:
                    getVendor.vendorLogo ?? `https://wiku.app/img/wiku.png`,
                  content:
                    billingData.messageEmailDueDate ||
                    "Tagihan Anda akan jatuh tempo.",
                },
                template: "reminder_member",
              });
            }
          } catch (err) {
            Sentry.captureException(err);
          }
        }

        // ===============================
        // 10. WHATSAPP NOTIFICATION
        // ===============================
        if (
          billingData.isWhatsapp &&
          getDevice &&
          getDevice.status === 1 &&
          itemMember.whatsappNo
        ) {
          let dataMessage = null;

          // CASE 1: Isolir notification (only if autoSuspend)
          if (
            type === "isolir" &&
            billingData.autoSuspend &&
            itemMember.autoSuspend
          ) {
            dataMessage = billingData.messageWhatsappIsolir;
          }

          // CASE 2: Due date reminder (for ALL members)
          if (type === "due_date") {
            dataMessage = billingData.messageWhatsappDueDate;
          }

          if (dataMessage) {
            dataMessage = dataMessage.replace(/\[([^\]]+)\]/g, (match, key) => {
              return replacements[key] || match;
            });

            const target = [
              {
                number: itemMember.whatsappNo.toString(),
                message: dataMessage,
              },
            ];

            await WhatsappClient.sendMessage(target, getDevice.token);
          }
        }

        // ===============================
        // 11. REMINDER (NON ISOLATE - ONLY FOR ISOLIR TYPE)
        // ===============================
        // REMOVED: Duplikat Reminder manual yang menyebabkan pesan ganda.
        // Cukup gunakan logika dataMessage di atas yang mengambil template dari DB.

        // REMOVED: Duplikat Member.update yang menyebabkan race condition
        // Update isolir sudah dilakukan di atas (line 587) dengan kondisi isolateSuccess
      } catch (error) {
        Sentry.captureException(error);
        console.error("Queue process error:", error);
        throw error; // Re-throw untuk trigger BullMQ retry
      }
    },
    {
      connection,
      // Delay ditangani saat memasukkan job ke antrian (Staggered Delay 1-3 menit)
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
