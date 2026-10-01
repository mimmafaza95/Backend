import cron from "node-cron";
import { getInvoiceGenerateQueue } from "../../helper/job/JobsInvoiceGenerate.js";

import { DateTime } from "luxon";
import { Op, Sequelize } from "sequelize";
import VendorBilling from "../../models/VendorBilling.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import * as Sentry from "@sentry/node";

export const startBillingScheduler = () => {
  // Jalankan pengecekan setiap 1 menit: * * * * *
  cron.schedule("* * * * *", async () => {
    try {
      // 1. Dapatkan daftar semua timezone unik yang digunakan oleh perusahaan yang aktif
      const activeCompanies = await CompanyInformation.findAll({
        where: { status: 1 },
        attributes: ["timeZone"],
        raw: true,
      });

      // Menggunakan Set di JavaScript untuk memastikan 100% unik tanpa terganggu query ID
      const uniqueTimeZones = [
        ...new Set(activeCompanies.map((tz) => tz.timeZone || "Asia/Jakarta")),
      ];

      // 2. Untuk setiap timezone, hitung jam sekarang DALAM FORMAT DITAMBAH 1 JAM.
      // (Karena invoice harus dibuat 1 jam SEBELUM jam penagihan)
      let timeConditions = [];
      for (const zone of uniqueTimeZones) {
        // Tambahkan 1 jam ke waktu sekarang lalu lihat apakah cocok dengan jam di database
        const targetTime = DateTime.now().setZone(zone);
        const listTargetTime = [
          targetTime.plus({ hours: 5 }).toFormat("HH:mm"),
          targetTime.plus({ hours: 2 }).toFormat("HH:mm"),
          targetTime.plus({ minutes: 30 }).toFormat("HH:mm"),
          targetTime.plus({ minutes: 10 }).toFormat("HH:mm"),
        ];
        console.log(listTargetTime,'ini listTargetTime')
        timeConditions.push({
          billingTime: {
            [Op.in]: listTargetTime,
          },
          "$user.company_information.timeZone$": zone,
        });
      }

      if (timeConditions.length === 0) return;
      // 3. Query efisien: hanya ambil record VendorBilling yang target waktunya COCOK hari ini
      const activeBillings = await VendorBilling.findAll({
        where: {
          isActive: true,
          [Op.or]: timeConditions,
        },
        include: [
          {
            model: Users,
            required: true,
            include: [
              {
                model: CompanyInformation,
                required: true,
                where: { status: 1 },
              },
            ],
          },
        ],
      });
      console.log(activeBillings, "ini activeBillings");
      for (const billing of activeBillings) {
        try {
          const company = billing.user?.company_information;
          const timeZone = company.timeZone || "Asia/Jakarta";
          const tanggalSekarang = DateTime.now().setZone(timeZone);
          const currentHourMin = tanggalSekarang.toFormat("HH:mm");

          console.log(
            `[BillingScheduler] Processing Invoice Generation for Vendor: ${company.vendorCode} (Targeting billingTime ${billing.billingTime}, Executed 1 hr prior at ${currentHourMin})`,
          );

          const subs = await VendorSubscription.findOne({
            where: { userId: billing.userId },
          });
          if (!subs) continue;

          const getAllVendor = await Vendor.findAll({
            where: { companyInformationId: company.id },
          });
          if (getAllVendor.length === 0) continue;

          const currentDayStr = tanggalSekarang.toFormat("dd");
          const currentDayInt = Number(currentDayStr);

          const billingDateFilters = [String(currentDayInt), currentDayStr];
          const isFixedType = billing.type === "fixed";

          let memberCriteria = {
            vendorId: { [Op.in]: getAllVendor.map((item) => item.id) },
            status: 1,
          };

          if (isFixedType) {
            if (Number(billing.billingDate) !== currentDayInt) {
              console.log(
                `[BillingScheduler] Skip. Type fixed tapi tanggal penagihan (${billing.billingDate}) bukan hari ini (${currentDayInt})`,
              );
              continue;
            }
          } else {
            memberCriteria[Op.or] = [
              { billingDate: { [Op.in]: billingDateFilters } },
            ];
            if (Number(billing.billingDate) === currentDayInt) {
              memberCriteria[Op.or].push(
                { billingDate: null },
                { billingDate: "" },
              );
            }
          }

          const getMember = await Member.findAll({
            where: memberCriteria,
            attributes: [
              "id",
              "billingDate",
              "billingType",
              "status",
              "vendorId",
            ],
            include : {
              model : Users
            }
          });

          const invoiceQueue = getInvoiceGenerateQueue(company.vendorCode);

          for (let mbr = 0; mbr < getMember.length; mbr++) {
            const member = getMember[mbr];
            try {
              let billingDate = member.billingDate || billing.billingDate;
              if (!isFixedType && Number(billingDate) !== currentDayInt)
                continue;

              const billingType = member.billingType || "fixed";

              let billMonth = tanggalSekarang;
              if (billingType === "postpaid") {
                billMonth = billMonth.minus({ months: 1 });
              }

              await invoiceQueue.add(
                "generate-invoice",
                {
                  memberId: member.id,
                  billingUserId: billing.userId,
                  vendorId: member.vendorId,
                  name : member.user.name,
                  targetMonthYear: billMonth.toFormat("yyyy-MM"),
                  billMonthIso: billMonth.toISO(),
                },
                {
                  jobId: `invoice-${member.id}-${billMonth.toFormat("yyyy-MM")}`,
                  attempts: 3,
                  backoff: { type: "exponential", delay: 1000 },
                  removeOnFail: { count: 100 },
                },
              );
            } catch (mbrErr) {
              console.error(
                `[BillingScheduler] Error enqueuing member ${member.id}:`,
                mbrErr,
              );
              Sentry.captureException(mbrErr);
            }
          }
        } catch (perVendorError) {
          console.error(
            `[BillingScheduler] Error processing vendor ${billing.user?.company_information?.vendorCode}:`,
            perVendorError,
          );
          Sentry.captureException(perVendorError);
        }
      }
    } catch (error) {
      console.error("[BillingScheduler] Root Error:", error);
      Sentry.captureException(error);
    }
  });

  console.log("⏰ Started Automatic Invoice Billing Scheduler...");
};
