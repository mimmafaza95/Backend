import cron from "node-cron";
import { DateTime } from "luxon";
import { Op, Sequelize } from "sequelize";
import VendorBilling from "../../models/VendorBilling.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Member from "../../models/Member.js";
import HistoryPaymentDetail from "../../models/HistoryPaymentDetail.js";
import Vendor from "../../models/Vendor.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import TaxMasters from "../../models/TaxModule.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorOdp from "../../models/vendorOdp.js";
import VendorPackage from "../../models/VendorPackage.js";
import DiscountMasters from "../../models/DiscountMasters.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import { generateInvoiceIDCustomer } from "../../helper/HelperAll.js";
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
      const uniqueTimeZones = [...new Set(activeCompanies.map(tz => tz.timeZone || "Asia/Jakarta"))];

      // 2. Untuk setiap timezone, hitung jam sekarang DALAM FORMAT DITAMBAH 1 JAM.
      // (Karena invoice harus dibuat 1 jam SEBELUM jam penagihan)
      let timeConditions = [];
      for (const zone of uniqueTimeZones) {
        // Tambahkan 1 jam ke waktu sekarang lalu lihat apakah cocok dengan jam di database
        const targetTime = DateTime.now().setZone(zone).plus({ hours: 1 }).toFormat("HH:mm");

        timeConditions.push({
          billingTime: targetTime.trim(),
          "$user.company_information.timeZone$": zone,
        });
      }

      if (timeConditions.length === 0) return;
      console.log(timeConditions,'ini timeConditions')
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
      console.log(activeBillings,'ini activeBillings')
      for (const billing of activeBillings) {
        try {
          const company = billing.user?.company_information;
          const timeZone = company.timeZone || "Asia/Jakarta";
          const tanggalSekarang = DateTime.now().setZone(timeZone);
          const currentHourMin = tanggalSekarang.toFormat("HH:mm");
          
          console.log(`[BillingScheduler] Processing Invoice Generation for Vendor: ${company.vendorCode} (Targeting billingTime ${billing.billingTime}, Executed 1 hr prior at ${currentHourMin})`);
            
            const getDevice = await WhatsappModule.findByPk(billing.whatsappModuleId);
            const isOfficial = getDevice && getDevice.deviceType === "official";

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

            const billingDateFilters = [String(currentDayInt)];
            const currentMonthYear = tanggalSekarang.toFormat("yyyy-MM");
            const lastMonthYear = tanggalSekarang.minus({ months: 1 }).toFormat("yyyy-MM");

            const isFixedType = billing.type === "fixed";

            let memberCriteria = {
              vendorId: { [Op.in]: getAllVendor.map((item) => item.id) },
              status: 1,
            };

            if (isFixedType) {
              if (Number(billing.billingDate) !== currentDayInt) {
                console.log(`[BillingScheduler] Skip. Type fixed tapi tanggal penagihan (${billing.billingDate}) bukan hari ini (${currentDayInt})`);
                continue; 
              }
            } else {
              memberCriteria[Op.or] = [{ billingDate: { [Op.in]: billingDateFilters } }];
              if (Number(billing.billingDate) === currentDayInt) {
                memberCriteria[Op.or].push(
                  { billingDate: null },
                  { billingDate: "" },
                );
              }
            }

            const getMember = await Member.findAll({
              where: memberCriteria,
              include: [
                {
                  model: HistoryPayment,
                  where: { monthYear: { [Op.in]: [currentMonthYear, lastMonthYear] } },
                  attributes: ["id", "monthYear", "status", "invoiceId", "referencePayment", "amount", "totalAmount"],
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

            const targetCompanyCode = company.vendorCode;

            for (let mbr = 0; mbr < getMember.length; mbr++) {
              const member = getMember[mbr];
              try {
                let billingDate = member.billingDate || billing.billingDate;
                if (!isFixedType && Number(billingDate) !== currentDayInt) continue;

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
                  const getRekening = await RekeningVendor.findOne({ where: { userId: billing.userId } });

                  let initialAdminFee = 4000;
                  const feePolicy = getRekening?.feePolicy || "full";
                  const customerAdminFee = parseFloat(getRekening?.customerAdminFee || 0);

                  if (feePolicy === "free" || feePolicy === "subsidi") {
                    initialAdminFee = 0;
                  } else {
                    initialAdminFee = customerAdminFee || 4000;
                  }

                  const [createInvoice, created] = await HistoryPayment.findOrCreate({
                    where: { memberId: itemMember.id, monthYear: targetMonthYear },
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
                    const twoMonthsAgo = billMonth.minus({ months: 2 }).toFormat("yyyy-MM");
                    const oldInvoices = await HistoryPayment.findAll({
                      where: {
                        memberId: itemMember.id,
                        monthYear: { [Op.lt]: twoMonthsAgo },
                        status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
                      },
                      attributes: ["id", "monthYear", "status"],
                    });

                    if (oldInvoices.length > 0) {
                      await HistoryPayment.update(
                        { status: "CANCEL" },
                        { where: { id: { [Op.in]: oldInvoices.map((inv) => inv.id) } } },
                      );
                    }

                    const lastMonthStr = billMonth.minus({ months: 1 }).toFormat("yyyy-MM");
                    const prevInvoice = await HistoryPayment.findOne({
                      where: { memberId: itemMember.id, monthYear: lastMonthStr, status: { [Op.not]: "SUCCESS" } },
                      order: [["createdAt", "DESC"]],
                    });

                    if (prevInvoice) {
                      await createInvoice.update({
                        amount: parseFloat(prevInvoice.amount) + parseFloat(itemMember.price),
                        referencePayment: prevInvoice.id,
                      });
                      await prevInvoice.update({ status: "CANCEL" });
                    }

                    const refreshedInv = await createInvoice.reload();
                    let baseAmount = parseFloat(refreshedInv.amount);
                    let totalAmount = baseAmount;
                    let discountAmount = 0;
                    let historyDetail = [];

                    if (member?.discountMasterId && member?.discount_master) {
                      const discount = member.discount_master;
                      const discountStartDate = DateTime.fromISO(member.discountStartDate || "1970-01-01");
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
                        let val = discount.discountType === "percentage" ? baseAmount * (parseFloat(discount.discountValue) / 100) : parseFloat(discount.discountValue);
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
                      const taxRate = member.tax_master.percentage / 100;
                      if (itemMember.inclusiveTax) {
                        const dpp = +(priceAfterDiscount / (1 + taxRate)).toFixed(2);
                        const taxAmount = +(priceAfterDiscount - dpp).toFixed(2);
                        historyDetail.push({
                          title: `Termasuk PPN (${parseFloat(member.tax_master.percentage)}%)`,
                          amount: taxAmount,
                          description: member.tax_master.description,
                          inclusiveTax: true,
                          showInvoice: true,
                        });
                      } else {
                        const taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
                        totalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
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
                        historyDetail.map((d) => ({ ...d, historyPaymentId: createInvoice.id })),
                      );
                    }

                    await createInvoice.update({ totalAmount });
                    existingInvoice = (await createInvoice.reload()).get({ plain: true });
                  } else {
                    existingInvoice = createInvoice.get({ plain: true });
                  }
                }
              } catch (mbrErr) {
                console.error(`[BillingScheduler] Error processing member ${member.id}:`, mbrErr);
                Sentry.captureException(mbrErr);
              }
            }
        } catch (perVendorError) {
          console.error(`[BillingScheduler] Error processing vendor ${billing.user?.company_information?.vendorCode}:`, perVendorError);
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
