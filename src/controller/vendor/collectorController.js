import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import CollectorCollection from "../../models/CollectorCollection.js";
import HistoryPaymentDetail from "../../models/HistoryPaymentDetail.js";
import UserPermissions from "../../models/UserPermissions.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import VendorPackage from "../../models/VendorPackage.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import { DateTime } from "luxon";
import {
  createJournalPaymentSubs,
  decryptData,
  sendNotification,
  isolateCustomer,
  generateJournalNumber,
} from "../../helper/HelperAll.js";
import LogActivity from "../../models/LogActivity.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import { RouterOSAPI } from "node-routeros";
import CompanyInformation from "../../models/CompanyInformation.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import { createJobsWhatsappBroadcast } from "../../helper/job/jobWhatsappBot.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorOdp from "../../models/vendorOdp.js";
import TaxMasters from "../../models/TaxModule.js";
import VendorBilling from "../../models/VendorBilling.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import DiscountMasters from "../../models/DiscountMasters.js";

const formatCurrencyIdr = (val) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(val);

/**
 * Get list of members for collection
 * Based on collector's regional access
 */
export const getCollectionList = async (req, res) => {
  try {
    const { search = "", page = 1, pageSize = 10 } = req.query;
    const collectorId = req.userChildId || req.userId; // ID si User yang sedang login

    // 2. Get collector's permissions (using collectorId)
    const permission = await UserPermissions.findOne({
      where: { userId: collectorId },
    });

    if (!permission) {
      return res.json({ success: true, data: [], total: 0 });
    }

    let mikrotikId = [];
    if (permission.mikrotikAccessList) {
      mikrotikId = permission.mikrotikAccessList
        .split(",")
        .map((item) => Number(item.trim()));
    }

    const getListVendor = await Vendor.findAll({
      where: {
        vendorMikrotikId: { [Op.in]: mikrotikId },
      },
    });

    const whereMember = {
      vendorId: {
        [Op.in]: getListVendor.map((item) => item.id),
      },
    };

    if (search) {
      whereMember[Op.or] = [
        { "$user.name$": { [Op.like]: `%${search}%` } },
        { customerCode: { [Op.like]: `%${search}%` } },
        { hotspotId: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { "$vendor_package.name$": { [Op.like]: `%${search}%` } },
      ];
    }

    // If region access is restricted
    if (permission.regionAccessList) {
      const regions = permission.regionAccessList.split(",").map(r => r.trim());
      whereMember.vendorRegionId = { [Op.in]: regions };
    }

    // 3. Find members with invoices
    const { count, rows } = await Member.findAndCountAll({
      where: whereMember,
      include: [
        {
          model: HistoryPayment,
          where: { status: { [Op.in]: ["PENDING", "PARTIAL"] } },
          required: true,
          include: [
            { model: HistoryPaymentDetail },
            { model: DiscountMasters, as: "discount_master" },
          ],
        },
        {
          model: Users,
          attributes: ["id", "name", "email"],
        },
        {
          model: VendorPackage,
        },
        {
          model: VendorRegion,
          as: "vendorRegion",
        },
        {
          model: VendorOdp,
        },
        {
          model: TaxMasters,
        },
      ],
      limit: parseInt(pageSize),
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      distinct: true,
      subQuery: false,
    });

    return res.json({
      success: true,
      data: rows,
      total: count,
      totalPages: Math.ceil(count / pageSize),
      currentPage: parseInt(page),
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Process a collection payment
 */
export const collectPayment = async (req, res) => {
  const {
    memberId,
    historyPaymentIds,
    amount,
    paidAmountPerInvoice,
    paymentImage,
    note,
    isSendWa,
    whatsappDeviceId,
    message: customMessage,
  } = req.body;

  const collectorId = req.userChildId;

  try {
    // 1. Get member & vendor info
    const member = await Member.findByPk(memberId, {
      include: [
        { model: Vendor },
        { model: Users },
        { model: VendorPackage },
        { model: VendorRegion, as: "vendorRegion" },
        { model: VendorOdp },
        { model: TaxMasters },
      ],
    });

    if (!member)
      return res
        .status(404)
        .json({ success: false, message: "Member tidak ditemukan" });

    // 2. Get collector info
    const currentUser = await Users.findByPk(collectorId);
    const approveByName = currentUser ? currentUser.name : "Collector";

    // 3. Get collector permissions/settings for commission
    const permission = await UserPermissions.findOne({
      where: { userId: collectorId },
    });

    let commissionPerInvoice = 0;
    if (permission && permission.salaryType === "commission") {
      commissionPerInvoice = permission.feeAmount || 0;
    }

    const getCoaCollector = await ChartOfAccount.findOne({
      where: {
        userId: currentUser.id,
        accountType: "Aset",
        accountName: { [Op.like]: `%Kas Kolektor%` },
      },
    });

    let whatsappDevice = null;
    let getCompany = null;

    if (isSendWa && permission.canSendWa) {
      if (whatsappDeviceId) {
        whatsappDevice = await WhatsappModule.findByPk(whatsappDeviceId);
      } else {
        whatsappDevice = await WhatsappModule.findOne({
          where: { userId: req.userId },
        });
      }
      getCompany = await CompanyInformation.findOne({
        where: { userId: req.userId },
      });
    }

    const ids = Array.isArray(historyPaymentIds)
      ? historyPaymentIds
      : [historyPaymentIds];
    const processedCollections = [];
    const processedInvoices = [];

    for (const hpId of ids) {
      const invoice = await HistoryPayment.findByPk(hpId, {
        include: [{ model: HistoryPaymentDetail }],
      });
      if (!invoice) continue;

      // Determine paid amount for this invoice
      const paidAmount = paidAmountPerInvoice
        ? parseFloat(paidAmountPerInvoice[hpId] || invoice.totalAmount)
        : parseFloat(amount || invoice.totalAmount);

      const invoiceTotal = parseFloat(invoice.totalAmount || 0);

      // Calculate existing payments from detail records
      const existingPaidDetails = (invoice.history_payment_details || [])
        .filter((d) => d.category === "payment")
        .reduce((sum, d) => sum + Math.abs(parseFloat(d.amount || 0)), 0);

      const actualRemaining = invoiceTotal - existingPaidDetails;
      const isPartialPayment = paidAmount > 0 && paidAmount < actualRemaining && actualRemaining > 0;

      if (isPartialPayment) {
        // === PARTIAL PAYMENT ===
        const remaining = actualRemaining - paidAmount;

        // Create payment detail record (category: 'payment', negative amount to reduce total)
        await HistoryPaymentDetail.create({
          historyPaymentId: invoice.id,
          title: `Pembayaran Kolektor - ${DateTime.now().setZone("Asia/Jakarta").toFormat("dd MMM yyyy")}`,
          amount: -paidAmount,
          category: "payment",
          description: `Pembayaran parsial oleh kolektor ${approveByName}`,
        });

        // Update invoice status to PARTIAL
        await invoice.update({
          status: "PARTIAL",
          paymentMethod: "Collector",
          approveBy: approveByName,
          approveByUserId: collectorId,
          approveDate: DateTime.now()
            .setZone("Asia/Jakarta")
            .toFormat("yyyy-MM-dd HH:mm:ss"),
          remainingAmount: remaining,
        });

        // Record in collector_collections with actual paid amount
        const collection = await CollectorCollection.create({
          vendorId: member.vendorId,
          collectorId: collectorId,
          memberId: member.id,
          historyPaymentId: invoice.id,
          amount: paidAmount,
          commissionEarned: commissionPerInvoice,
          status: 1, // Collected
          paymentImage: paymentImage || null,
          note: note || null,
        });
        processedCollections.push(collection);

        // Log Activity
        if (req.userChildId) {
          await LogActivity.create({
            title: `${approveByName} - Pembayaran Parsial`,
            message: `Invoice <b>${invoice.invoiceId} (${member?.user?.name ?? '-'})</b> dibayar sebagian <b>${formatCurrencyIdr(paidAmount)}</b> oleh <b>${approveByName}</b>. Sisa: <b>${formatCurrencyIdr(remaining)}</b>`,
            logType: "receive_partial_payment",
            method: "POST",
            payload: JSON.stringify({
              memberId: member.id,
              name: member.user?.name,
              invoiceId: invoice.invoiceId,
              paidAmount,
              remaining,
            }),
            action: "receive",
            icon: "bi bi-cash-stack",
            severity: "warning",
            userId: req.userId,
          });
        }
      } else {
        // === FULL PAYMENT (existing flow) ===

        // If this invoice was previously PARTIAL, add final payment detail
        if (existingPaidDetails > 0 && paidAmount > 0) {
          const finalPaymentAmount = Math.min(paidAmount, actualRemaining);
          if (finalPaymentAmount > 0) {
            await HistoryPaymentDetail.create({
              historyPaymentId: invoice.id,
              title: `Pembayaran Kolektor - ${DateTime.now().setZone("Asia/Jakarta").toFormat("dd MMM yyyy")}`,
              amount: -finalPaymentAmount,
              category: "payment",
              description: `Pelunasan oleh kolektor ${approveByName}`,
            });
          }
        }

        // Create Journal ONLY for full payment
        const journalResult = await createJournalPaymentSubs(
          invoice.id,
          getCoaCollector?.accountNo,
        );
        if (!journalResult.success) {
          Sentry.captureException(
            new Error(`Gagal buat jurnal kolektor: ${journalResult.message}`),
          );
          return res.json({
            success: false,
            message: `Gagal membuat jurnal: ${journalResult.message}`,
          });
        }

        // Update HistoryPayment status
        await invoice.update({
          status: "SUCCESS",
          paymentMethod: "Collector",
          approveBy: approveByName,
          approveByUserId: collectorId,
          approveDate: DateTime.now()
            .setZone("Asia/Jakarta")
            .toFormat("yyyy-MM-dd HH:mm:ss"),
          adminFee: 0,
          gatewayFee: 0,
          uniqueCode: 0,
          isSettled: true,
          remainingAmount: 0,
        });

        // Record in collector_collections
        const collection = await CollectorCollection.create({
          vendorId: member.vendorId,
          collectorId: collectorId,
          memberId: member.id,
          historyPaymentId: invoice.id,
          amount: invoice.totalAmount,
          commissionEarned: commissionPerInvoice,
          status: 1, // Collected
          paymentImage: paymentImage || null,
          note: note || null,
        });
        processedCollections.push(collection);

        // Send Push & In-app Notifications per invoice
        const messageMember = {
          icon: "success",
          title: `Pembayaran Diterima`,
          message: `Terima kasih, pembayaran ${invoice.invoiceId} telah diterima oleh ${approveByName}.`,
          type: "notif",
          isStore: false,
          store: [],
        };
        sendNotifUser([member.userId], messageMember);

        sendNotification({
          title: `Pembayaran ${invoice.invoiceId} Sukses`,
          description: `Terima kasih ${member.user?.name} telah melakukan pembayaran melalui petugas kami.`,
          slug: "payment_subscription",
          payload: JSON.stringify(invoice),
          route: "/member_payment?mobile=t&code=" + invoice.invoiceId,
          userId: member.userId,
        });

        // Log Activity
        if (req.userChildId) {
          await LogActivity.create({
            title: `${approveByName} - Menerima Pembayaran`,
            message: `Invoice <b>${invoice.invoiceId} (${member?.user?.name ?? '-'})</b> berhasil diterima oleh <b>${approveByName}</b>`,
            logType: "receive_payment",
            method: "POST",
            payload: JSON.stringify({
              memberId: member.id,
              name: member.user?.name,
              invoiceId: invoice.invoiceId,
            }),
            action: "receive",
            icon: "bi bi-cash",
            severity: "success",
            userId: req.userId,
          });
        }
      }

      processedInvoices.push({
        invoiceId: invoice.invoiceId,
        monthYear: invoice.monthYear,
        totalAmount: invoice.totalAmount,
        paidAmount: isPartialPayment ? paidAmount : invoice.totalAmount,
        isPartialPayment,
        history_payment_details: invoice.history_payment_details || [],
      });
    }

    // Send ONE WhatsApp message for all invoices combined
    if (
      isSendWa &&
      permission.canSendWa &&
      member?.whatsappNo &&
      whatsappDevice &&
      getCompany &&
      processedInvoices.length > 0
    ) {
      try {
        const formatCurrency = (val) =>
          new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(val);

        const formatMonthYear = (val) => {
          if (!val || !val.includes("-")) return val;
          const [year, month] = val.split("-");
          const months = [
            "Januari", "Februari", "Maret", "April", "Mei", "Juni",
            "Juli", "Agustus", "September", "Oktober", "November", "Desember",
          ];
          return `${months[parseInt(month) - 1] || month} ${year}`;
        };

        const message =
          customMessage ||
          `Halo *[nama_pelanggan]*,\nPembayaran tagihan untuk Invoice *[invoice_id]* sebesar *[jumlah]* telah kami terima melalui petugas kami *[nama_petugas]*.\n\nTerima kasih atas kerja samanya.\n---\n*[nama_perusahaan]*`;

        const vendorRegion = member.vendorRegion || member.vendor_region || {};
        const vendorOdp = member.vendorOdp || member.vendor_odp || {};
        const vendorPackage = member.vendor_package || member.VendorPackage || {};

        // Build combined invoice IDs
        const invoiceIds = processedInvoices.map((inv) => inv.invoiceId).join(", ");

        // Build combined date range
        const periods = processedInvoices.map((inv) => inv.monthYear).filter(Boolean).sort();
        const firstPeriod = formatMonthYear(periods[0]);
        const lastPeriod = formatMonthYear(periods[periods.length - 1]);
        const dateRange = firstPeriod === lastPeriod ? firstPeriod : `${firstPeriod} - ${lastPeriod}`;

        // Build combined payment link (use first invoice)
        const paymentLink = `${process.env.FRONTEND_URL || "https://wiku.id"}/member_payment?code=${processedInvoices[0]?.invoiceId || ""}`;

        // Calculate combined totals
        const totalPaid = processedInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0);
        let ppnAmount = 0;
        let diskonAmount = 0;
        processedInvoices.forEach((inv) => {
          (inv.history_payment_details || []).forEach((detail) => {
            const title = detail.title?.toLowerCase() || "";
            if (title.includes("ppn")) ppnAmount += Math.abs(detail.amount);
            if (title.includes("diskon")) diskonAmount += Math.abs(detail.amount);
          });
        });

        let formattedMessage = message
          .replace(/\[nama_pelanggan\]/gi, member.user?.name || "")
          .replace(/\[id_pelanggan\]/gi, member.customerCode || "")
          .replace(/\[wilayah\]/gi, vendorRegion.name || "-")
          .replace(/\[odp\]/gi, vendorOdp.name || "-")
          .replace(/\[paket\]/gi, vendorPackage.name || "-")
          .replace(/\[harga_paket\]/gi, formatCurrency(member.price || 0))
          .replace(/\[company_email\]/gi, getCompany.email || "")
          .replace(/\[company_whatsapp\]/gi, getCompany.whatsappNo || "")
          .replace(/\[company_name\]/gi, getCompany.name || "")
          .replace(/\[nama_perusahaan\]/gi, getCompany.name || "")
          .replace(/\[nama_petugas\]/gi, approveByName)
          .replace(/\[username\]/gi, member.username || "-")
          .replace(/\[password\]/gi, member.password || "-")
          .replace(/\[ppn\]/gi, formatCurrency(ppnAmount))
          .replace(/\[diskon\]/gi, formatCurrency(diskonAmount))
          .replace(/\[jatuh_tempo\]/gi, member.numberOfDaySuspend || "-")
          .replace(/\[tanggal_tagihan\]/gi, member.billingDate ? `${member.billingDate} ${dateRange}` : dateRange)
          .replace(/\[total\]/gi, formatCurrency(totalPaid))
          .replace(/\[jumlah\]/gi, formatCurrency(totalPaid))
          .replace(/\[invoice_id\]/gi, invoiceIds)
          .replace(/\[status_pembayaran\]/gi, "Berhasil")
          .replace(/\[payment_link\]/gi, paymentLink);

        if (whatsappDevice.deviceType === "apico" || (whatsappDevice.deviceType === "general" && whatsappDevice.isWaba)) {
          let tplName = null;
          try {
            const vBilling = await VendorBilling.findOne({
              where: { userId: req.userId },
              attributes: ["tplSuccess"],
              raw: true,
            });
            tplName = vBilling?.tplSuccess || null;
          } catch (_) {}

          if (!tplName) {
            console.log(`[COLLECTOR NOTIF SKIP] No tplSuccess for apico device`);
          } else {
            const target = [{ number: member?.whatsappNo, message: formattedMessage, templateName: tplName }];
            WhatsappClient.sendMessage(target, whatsappDevice.token, undefined, whatsappDevice.id)
              .catch((err) => console.error(`[APICO COLLECTOR NOTIF ERROR] Member ${member.id}:`, err.message));
          }
        } else if (whatsappDevice.deviceType === "official") {
          const target = [{ number: member?.whatsappNo, message: formattedMessage }];
          WhatsappClient.sendMessage(target, whatsappDevice.token, undefined, whatsappDevice.id)
            .catch((err) => console.error(`[OFFICIAL COLLECTOR NOTIF ERROR] Member ${member.id}:`, err.message));
        } else {
          createJobsWhatsappBroadcast({
            companyId: getCompany.vendorCode,
            token: whatsappDevice.token,
            body: [{ number: member?.whatsappNo, message: formattedMessage }],
          });
        }
      } catch (waError) {
        console.log(`[WA ERROR] Member ${member.id}:`, waError.message);
      }
    }

    // 6. Update member status and handle Mikrotik (Once per batch)
    // Only reconnect if there are fully paid invoices (SUCCESS), not just partial
    const anyFullyPaid = await HistoryPayment.findOne({
      where: {
        id: { [Op.in]: ids },
        status: "SUCCESS",
      },
    });

    const dataUpdateMember = {};

    if (anyFullyPaid) {
      dataUpdateMember["isolir"] = false;

      if (member.billingType === "rolling") {
        dataUpdateMember["billingDate"] = DateTime.now()
          .setZone("Asia/Jakarta")
          .toFormat("dd");
      }
    }

    if (anyFullyPaid && member.isolir) {
      const getMikrotikConfig = await VendorMikrotik.findOne({
        where: { id: Number(member.vendor.vendorMikrotikId) },
      });

      if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
          host: decryptData(getMikrotikConfig.host),
          port: decryptData(getMikrotikConfig.port),
          user: decryptData(getMikrotikConfig.username),
          password: decryptData(getMikrotikConfig.password),
          logging: true,
        });

        try {
          await clientMikrotik.connect();
          await isolateCustomer({
            clientMikrotik: clientMikrotik,
            getMember: member,
            connectionType: member.memberType,
            isolir: false,
            isDisabled: false,
          });
          await clientMikrotik.close();
        } catch (mikrotikError) {
          console.error("Mikrotik Re-activation failed:", mikrotikError);
        }
      }
    }

    await member.update(dataUpdateMember);

    return res.json({
      success: true,
      message: "Pembayaran berhasil dicatat untuk semua invoice terpilih",
      data: processedCollections,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Get summary of collected money for the current collector
 */
export const getCollectorSummary = async (req, res) => {
  try {
    const collectorId = req.userChildId || req.userId;
    const collected = await CollectorCollection.sum("amount", {
      where: {
        collectorId: collectorId,
        status: 1, // Only count what hasn't been deposited
      },
    });

    const collectedCount = await CollectorCollection.count({
      where: {
        collectorId: collectorId,
        status: 1,
      },
    });

    const totalCommission = await CollectorCollection.sum("commissionEarned", {
      where: {
        collectorId: collectorId,
        status: 1,
      },
    });

    // Calculate pending invoices count and amount
    const permission = await UserPermissions.findOne({
      where: { userId: collectorId },
    });

    let pendingInvoicesCount = 0;
    let totalPendingAmount = 0;
    let totalPiutang = 0;
    let piutangCount = 0;

    if (permission) {
      let mikrotikId = [];
      if (permission.mikrotikAccessList) {
        mikrotikId = permission.mikrotikAccessList
          .split(",")
          .map((item) => Number(item.trim()));
      }

      const getListVendor = await Vendor.findAll({
        where: {
          vendorMikrotikId: { [Op.in]: mikrotikId },
        },
      });

      const whereMember = {
        vendorId: {
          [Op.in]: getListVendor.map((item) => item.id),
        },
      };

      if (permission.regionAccessList) {
        const regions = permission.regionAccessList.split(",");
        whereMember.vendorRegionId = { [Op.in]: regions };
      }

      const pendingSummary = await HistoryPayment.findOne({
        attributes: [
          [
            HistoryPayment.sequelize.fn(
              "COUNT",
              HistoryPayment.sequelize.col("history_payment.id"),
            ),
            "count",
          ],
          [
            HistoryPayment.sequelize.fn(
              "SUM",
              HistoryPayment.sequelize.col("history_payment.totalAmount"),
            ),
            "total",
          ],
        ],
        where: { status: { [Op.in]: ["PENDING", "PARTIAL"] } },
        include: [
          {
            model: Member,
            where: whereMember,
            required: true,
            attributes: [],
          },
        ],
        raw: true,
      });

      pendingInvoicesCount = parseInt(pendingSummary?.count || 0);
      totalPendingAmount = parseFloat(pendingSummary?.total || 0);

      // Hitung total piutang dari invoice PARTIAL
      const piutangSummary = await HistoryPayment.findOne({
        attributes: [
          [
            HistoryPayment.sequelize.fn(
              "SUM",
              HistoryPayment.sequelize.col("history_payment.remainingAmount"),
            ),
            "totalPiutang",
          ],
          [
            HistoryPayment.sequelize.fn(
              "COUNT",
              HistoryPayment.sequelize.col("history_payment.id"),
            ),
            "piutangCount",
          ],
        ],
        where: { status: "PARTIAL" },
        include: [
          {
            model: Member,
            where: whereMember,
            required: true,
            attributes: [],
          },
        ],
        raw: true,
      });

      totalPiutang = parseFloat(piutangSummary?.totalPiutang || 0);
      piutangCount = parseInt(piutangSummary?.piutangCount || 0);
    }

    return res.json({
      success: true,
      data: {
        unpaidAmount: collected || 0,
        collectedCount: collectedCount || 0,
        pendingCommission: totalCommission || 0,
        pendingInvoicesCount,
        totalPendingAmount,
        totalPiutang: totalPiutang || 0,
        piutangCount: piutangCount || 0,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/**
 * Get summary per collector for Vendor (Owner)
 * Optimized: Uses batch queries instead of per-collector queries (N+1 fix)
 */
export const getVendorCollectorSummary = async (req, res) => {
  try {
    const userId = req.userId;
    const userChildId = req.userChildId;

    let vendorIds = [];
    if (userChildId) {
      const permission = await UserPermissions.findOne({
        where: { userId: userChildId },
      });
      if (!permission) return res.json({ success: true, data: [] });

      const vendors = await Vendor.findAll({
        where: {
          vendorMikrotikId: permission.mikrotikAccessList
            ? permission.mikrotikAccessList
                .split(",")
                .map((id) => Number(id.trim()))
            : [],
        },
      });
      vendorIds = vendors.map((v) => v.id);
    } else {
      const vendors = await Vendor.findAll({ where: { userId } });
      vendorIds = vendors.map((v) => v.id);
    }

    const { startDate, endDate } = req.query;

    if (vendorIds.length === 0) return res.json({ success: true, data: [] });

    const where = {
      vendorId: { [Op.in]: vendorIds },
      status: { [Op.in]: [1, 2, 3] },
    };

    if (startDate && endDate) {
      where.createdAt = {
        [Op.between]: [
          DateTime.fromISO(startDate).startOf("day").toJSDate(),
          DateTime.fromISO(endDate).endOf("day").toJSDate(),
        ],
      };
    }

    // Query 1: Main aggregate query (includes lastActive via MAX)
    const summary = await CollectorCollection.findAll({
      where,
      attributes: [
        "collectorId",
        [
          CollectorCollection.sequelize.literal(
            "SUM(CASE WHEN status IN (1, 2) THEN amount ELSE 0 END)",
          ),
          "totalAmount",
        ],
        [
          CollectorCollection.sequelize.fn(
            "SUM",
            CollectorCollection.sequelize.col("amount"),
          ),
          "totalAccumulatedAmount",
        ],
        [
          CollectorCollection.sequelize.literal(
            "SUM(CASE WHEN status IN (1, 2) THEN commissionEarned ELSE 0 END)",
          ),
          "totalCommission",
        ],
        [
          CollectorCollection.sequelize.fn(
            "COUNT",
            CollectorCollection.sequelize.col("collector_collections.id"),
          ),
          "countSuccess",
        ],
        // lastActive included here instead of separate query per collector
        [
          CollectorCollection.sequelize.fn(
            "MAX",
            CollectorCollection.sequelize.col(
              "collector_collections.updatedAt",
            ),
          ),
          "lastActive",
        ],
      ],
      include: [
        {
          model: Users,
          as: "collector",
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
      group: ["collectorId", "collector.id"],
    });

    if (summary.length === 0) return res.json({ success: true, data: [] });

    // Batch: Get all collector IDs from the result
    const collectorIds = summary.map((item) => item.collectorId);

    // Query 2: Batch fetch ALL permissions at once (1 query instead of N)
    const allPermissions = await UserPermissions.findAll({
      where: { userId: { [Op.in]: collectorIds } },
    });
    const permissionMap = new Map(allPermissions.map((p) => [p.userId, p]));

    // Collect all unique mikrotik IDs from all collector permissions
    const allMikrotikIds = new Set();
    for (const perm of allPermissions) {
      if (perm.mikrotikAccessList) {
        perm.mikrotikAccessList
          .split(",")
          .forEach((x) => allMikrotikIds.add(Number(x.trim())));
      }
    }

    // Query 3: Batch fetch ALL area vendors at once (1 query instead of N)
    const allAreaVendors =
      allMikrotikIds.size > 0
        ? await Vendor.findAll({
            where: {
              vendorMikrotikId: { [Op.in]: [...allMikrotikIds] },
            },
            attributes: ["id", "vendorMikrotikId"],
          })
        : [];

    // Query 4: Batch get ALL pending counts grouped by vendorId + regionId (1 query instead of N)
    const allAreaVendorIds = allAreaVendors.map((v) => v.id);
    let pendingCounts = [];
    if (allAreaVendorIds.length > 0) {
      pendingCounts = await HistoryPayment.findAll({
        attributes: [
          [HistoryPayment.sequelize.col("member.vendorId"), "vendorId"],
          [
            HistoryPayment.sequelize.col("member.vendorRegionId"),
            "vendorRegionId",
          ],
          [
            HistoryPayment.sequelize.fn(
              "COUNT",
              HistoryPayment.sequelize.col("history_payment.id"),
            ),
            "count",
          ],
        ],
        where: { status: "PENDING" },
        include: [
          {
            model: Member,
            where: { vendorId: { [Op.in]: allAreaVendorIds } },
            required: true,
            attributes: [],
          },
        ],
        group: [
          HistoryPayment.sequelize.col("member.vendorId"),
          HistoryPayment.sequelize.col("member.vendorRegionId"),
        ],
        raw: true,
      });
    }

    // In-memory: Calculate per-collector stats from batch results
    const updatedData = summary.map((item) => {
      const plain = item.get({ plain: true });
      const collId = plain.collectorId;
      const collPerm = permissionMap.get(collId);

      let pendingCount = 0;
      if (collPerm) {
        // Get this collector's accessible mikrotik IDs
        const mIds = collPerm.mikrotikAccessList
          ? collPerm.mikrotikAccessList.split(",").map((x) => Number(x.trim()))
          : [];

        // Filter vendors accessible by this collector
        const collVendorIds = new Set(
          allAreaVendors
            .filter((v) => mIds.includes(v.vendorMikrotikId))
            .map((v) => v.id),
        );

        // Get this collector's region filter (if any)
        const regionIds = collPerm.regionAccessList
          ? new Set(collPerm.regionAccessList.split(","))
          : null;

        // Sum matching pending counts from the batch result
        for (const pc of pendingCounts) {
          if (!collVendorIds.has(pc.vendorId)) continue;
          if (regionIds && !regionIds.has(String(pc.vendorRegionId))) continue;
          pendingCount += parseInt(pc.count || 0);
        }
      }

      const successCount = parseInt(plain.countSuccess || 0);
      return {
        ...plain,
        totalAmount: parseFloat(plain.totalAmount || 0),
        totalAccumulatedAmount: parseFloat(plain.totalAccumulatedAmount || 0),
        totalCommission: parseFloat(plain.totalCommission || 0),
        countSuccess: successCount,
        countPending: pendingCount,
        collectionRate:
          pendingCount + successCount > 0
            ? Math.round((successCount / (pendingCount + successCount)) * 100)
            : 0,
        // lastActive already included from the main aggregate query
      };
    });

    updatedData.sort((a, b) => {
      // 1. Priority: Volume of work
      if (b.countSuccess !== a.countSuccess) {
        return b.countSuccess - a.countSuccess;
      }
      // 2. Secondary: Efficiency percentage
      if (b.collectionRate !== a.collectionRate) {
        return b.collectionRate - a.collectionRate;
      }
      // 3. Tertiary: Total money brought in
      return b.totalAccumulatedAmount - a.totalAccumulatedAmount;
    });

    return res.json({ success: true, data: updatedData });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/**
 * Get total collection summary for Vendor (All Collectors)
 */
export const getVendorSummary = async (req, res) => {
  try {
    const userId = req.userId;
    const userChildId = req.userChildId;

    let vendorIds = [];
    if (userChildId) {
      const permission = await UserPermissions.findOne({
        where: { userId: userChildId },
      });
      if (!permission)
        return res.json({ success: true, data: { totalInField: 0 } });

      const vendors = await Vendor.findAll({
        where: {
          vendorMikrotikId: permission.mikrotikAccessList
            ? permission.mikrotikAccessList
                .split(",")
                .map((id) => Number(id.trim()))
            : [],
        },
      });
      vendorIds = vendors.map((v) => v.id);
    } else {
      const vendors = await Vendor.findAll({ where: { userId } });
      vendorIds = vendors.map((v) => v.id);
    }

    if (vendorIds.length === 0)
      return res.json({ success: true, data: { totalInField: 0 } });

    const { startDate, endDate } = req.query;
    const where = {
      vendorId: { [Op.in]: vendorIds },
      status: { [Op.in]: [1, 2] },
    };

    if (startDate && endDate) {
      where.createdAt = {
        [Op.between]: [
          DateTime.fromISO(startDate).startOf("day").toJSDate(),
          DateTime.fromISO(endDate).endOf("day").toJSDate(),
        ],
      };
    }

    const totalAmount = await CollectorCollection.sum("amount", {
      where,
    });

    return res.json({
      success: true,
      data: {
        totalInField: totalAmount || 0,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/**
 * Get detailed collection history for Vendor (Owner)
 */
export const getVendorCollections = async (req, res) => {
  try {
    const getUserPermission = await UserPermissions.findOne({
      where: {
        userId: req.userChildId ?? req.userId,
      },
    });

    const getVendor = await Vendor.findAll({
      where: {
        vendorMikrotikId: getUserPermission.mikrotikAccessList
          ? getUserPermission.mikrotikAccessList
              .split(",")
              .map((item) => Number(item))
          : null,
      },
    });

    const {
      status,
      collectorId,
      startDate,
      endDate,
      search,
      page = 1,
      pageSize = 10,
    } = req.query;

    const where = {
      vendorId: {
        [Op.in]: getVendor.map((item) => item.id),
      },
    };

    if (status) where.status = status;
    if (collectorId) where.collectorId = collectorId;

    if (search) {
      where[Op.or] = [
        { "$collector.name$": { [Op.like]: `%${search}%` } },
        { "$member.user.name$": { [Op.like]: `%${search}%` } },
        { "$member.customerCode$": { [Op.like]: `%${search}%` } },
        { "$history_payment.invoiceId$": { [Op.like]: `%${search}%` } },
      ];
    }

    if (startDate && endDate) {
      where.createdAt = {
        [Op.between]: [
          DateTime.fromISO(startDate).startOf("day").toJSDate(),
          DateTime.fromISO(endDate).endOf("day").toJSDate(),
        ],
      };
    }

    const { count, rows } = await CollectorCollection.findAndCountAll({
      where,
      include: [
        { model: Users, as: "collector", attributes: ["name"] },
        {
          model: Member,
          attributes: ["customerCode"],
          include: [{ model: Users, as: "user", attributes: ["name"] }],
        },
        { model: HistoryPayment, attributes: ["invoiceId", "monthYear", "status", "remainingAmount", "totalAmount", "amount"] },
      ],
      order: [["createdAt", "DESC"]],
      limit: parseInt(pageSize),
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      distinct: true,
      subQuery: false,
    });

    return res.json({
      success: true,
      data: rows,
      total: count,
      totalPages: Math.ceil(count / pageSize),
      currentPage: parseInt(page),
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const verifyCollection = async (req, res) => {
  try {
    const { collectionIds, coaVendorMainId } = req.body; // Array of IDs & Target COA
    const ownerId = req.userId;

    console.log("Verify Request IDs:", collectionIds);
    // 1. Ambil data koleksi untuk proses jurnal
    const collections = await CollectorCollection.findAll({
      where: {
        id: { [Op.in]: collectionIds },
        status: { [Op.in]: [1, 2] },
      },
      include: [
        { model: Users, as: "collector", attributes: ["id", "name"] },
        { model: HistoryPayment },
      ],
    });
    // return res.json(collections);
    if (collections.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "Tidak ada data untuk diverifikasi" });
    }

    // 2. Gruping berdasarkan kolektor untuk efisiensi jurnal
    const groupedByCollector = collections.reduce((acc, curr) => {
      const cId = curr.collectorId;
      if (!acc[cId]) {
        acc[cId] = {
          collector: curr.collector,
          totalAmount: 0,
          totalCommission: 0,
          ids: [],
        };
      }
      acc[cId].vendorId = curr?.history_payment?.vendorId
      acc[cId].totalAmount += parseFloat(curr.amount);
      acc[cId].totalCommission += parseFloat(curr.commissionEarned || 0);
      acc[cId].ids.push(curr.id);
      return acc;
    }, {});

    // 3. Proses Jurnal per Kolektor
    for (const cId in groupedByCollector) {
      const data = groupedByCollector[cId];
      // return res.json(data)
      // Ambil COA Kas Kolektor
      const coaCollector = await ChartOfAccount.findOne({
        where: {
          userId: data.collector.id,
        },
      });

      // Jalankan pencarian COA Utama jika ID tidak dikirim dari front-end
      let targetCoaId = coaVendorMainId;
      if (!targetCoaId) {
        const coaVendorMain = await ChartOfAccount.findOne({
          where: {
            userId: ownerId,
            accountType: "Aset",
            accountName: { [Op.like]: `%Kas%` },
          },
        });
        targetCoaId = coaVendorMain?.id || 1;
      }

      // Ambil COA Beban Komisi
      const coaCommission = await ChartOfAccount.findOne({
        where: {
          accountNo: "415",
        },
      });

      const journalNumber = `JV-SETOR-${generateJournalNumber()}`;

      // Buat Jurnal Header
      const journal = await JournalVoucher.create({
        number: journalNumber,
        transactionType: "CR",
        transactionTypeName: "Setoran Kolektor",
        transDate: DateTime.now()
          .setZone("Asia/Jakarta")
          .toFormat("yyyy-MM-dd"),
        description: `Setoran Tunai dari Kolektor ${data.collector.name}`,
        totalDebit: data.totalAmount,
        totalCredit: data.totalAmount,
        usedFor: "transfer",
        vendorId: data.id,
        userId: ownerId,
        journalVersion: true,
      });

      // Detail Jurnal: Debit Kas Utama (Net), Debit Beban Komisi (jika ada), Credit Kas Kolektor (Gross)
      const journalDetails = [
        {
          journalVoucherId: journal.id,
          chartOfAccountId: coaCollector?.id,
          amountType: "CREDIT",
          debit: 0,
          credit: data.totalAmount,
          description: `Penyetoran ke pusat oleh ${data.collector.name}`,
        },
        {
          journalVoucherId: journal.id,
          chartOfAccountId: targetCoaId,
          amountType: "DEBIT",
          debit: data.totalAmount - data.totalCommission,
          credit: 0,
          description: `Penerimaan setoran dari ${data.collector.name} (Net)`,
        },
      ];

      if (data.totalCommission > 0 && coaCommission) {
        journalDetails.push({
          journalVoucherId: journal.id,
          chartOfAccountId: coaCommission.id,
          amountType: "DEBIT",
          debit: data.totalCommission,
          credit: 0,
          description: `Beban Komisi Penagihan: ${data.collector.name}`,
        });
      }

      await JournalVoucherDetail.bulkCreate(journalDetails);

      // Update journalVoucherId ke database koleksi
      await CollectorCollection.update(
        { journalVoucherId: journal.id },
        { where: { id: { [Op.in]: data.ids } } },
      );
    }

    // 4. Update status koleksi menjadi Verified
    await CollectorCollection.update(
      {
        status: 3, // Verified
        verifiedDate: new Date(),
      },
      {
        where: {
          id: { [Op.in]: collections.map((c) => c.id) },
        },
      },
    );

    return res.json({
      success: true,
      message: "Setoran berhasil diverifikasi dan jurnal telah dicatat",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/**
 * Unverify collector deposit (Cancel verification)
 */
export const unverifyCollection = async (req, res) => {
  try {
    const { collectionIds } = req.body;
    const ownerId = req.userId;

    console.log("Unverify Request IDs:", collectionIds);

    // 1. Ambil data koleksi yang akan dibatalkan
    const collections = await CollectorCollection.findAll({
      where: {
        id: { [Op.in]: collectionIds },
        status: 3, // Hanya yang sudah Verified
      },
    });

    console.log(
      "Found Verified Collections:",
      collections.map((c) => c.id),
    );

    if (collections.length === 0) {
      return res.status(400).json({
        success: false,
        message:
          "Data yang dipilih belum terverifikasi, sehingga tidak bisa dibatalkan.",
      });
    }

    // 2. Ambil list journalVoucherId yang unik
    const journalIds = [
      ...new Set(collections.map((c) => c.journalVoucherId).filter((id) => id)),
    ];

    // 3. Hapus Jurnal terkait (Jika ada)
    if (journalIds.length > 0) {
      await JournalVoucher.destroy({
        where: { id: { [Op.in]: journalIds } },
      });
      // JournalVoucherDetail akan otomatis terhapus jika di model diset ON DELETE CASCADE
    }

    // 4. Kembalikan status koleksi menjadi status 1 (Collected)
    await CollectorCollection.update(
      {
        status: 1, // Balik ke Collected
        verifiedDate: null,
        journalVoucherId: null,
      },
      {
        where: {
          id: { [Op.in]: collections.map((c) => c.id) },
        },
      },
    );

    return res.json({
      success: true,
      message: "Verifikasi berhasil dibatalkan dan jurnal telah dihapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
/**
 * Get collection history for the current collector
 */
export const getCollectorHistory = async (req, res) => {
  try {
    const collectorId = req.userChildId || req.userId;
    const { startDate, endDate, search, page = 1, limit = 10 } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const where = { collectorId };

    if (startDate && endDate) {
      where.createdAt = {
        [Op.between]: [
          DateTime.fromISO(startDate).startOf("day").toJSDate(),
          DateTime.fromISO(endDate).endOf("day").toJSDate(),
        ],
      };
    }

    const memberInclude = {
      model: Member,
      attributes: ["customerCode"],
      include: [{ model: Users, attributes: ["name"] }],
      required: true,
    };

    if (search) {
      where[Op.or] = [
        { "$member.customerCode$": { [Op.like]: `%${search}%` } },
        { "$member.user.name$": { [Op.like]: `%${search}%` } },
        { "$history_payment.invoiceId$": { [Op.like]: `%${search}%` } },
      ];
    }

    const { count, rows } = await CollectorCollection.findAndCountAll({
      where,
      include: [
        memberInclude,
        { model: HistoryPayment, attributes: ["invoiceId", "monthYear"] },
      ],
      order: [["createdAt", "DESC"]],
      limit: parseInt(limit),
      offset: offset,
      distinct: true,
      subQuery: false,
    });

    // Add piutang fields to each member
    const dataWithPiutang = rows.map((member) => {
      const payments = member.history_payments || [];
      const hasPiutang = payments.some((p) => p.status === "PARTIAL");
      const totalRemaining = payments
        .filter((p) => p.status === "PARTIAL")
        .reduce((acc, p) => acc + (p.remainingAmount || 0), 0);
      return {
        ...member.toJSON(),
        hasPiutang,
        totalRemaining,
      };
    });

    return res.json({
      success: true,
      data: dataWithPiutang,
      total: count,
      totalPages: Math.ceil(count / parseInt(limit)),
      currentPage: parseInt(page),
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/**
 * Mark collections as deposited by Collector
 */
export const submitCollection = async (req, res) => {
  try {
    const { collectionIds } = req.body;
    const collectorId = req.userChildId || req.userId;

    if (
      !collectionIds ||
      !Array.isArray(collectionIds) ||
      collectionIds.length === 0
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Pilih data yang akan disetor" });
    }

    const [updatedCount] = await CollectorCollection.update(
      { status: 2 }, // Status: Disetor
      {
        where: {
          id: { [Op.in]: collectionIds },
          collectorId: collectorId,
          status: 1, // Only from 'Collected'
        },
      },
    );

    if (updatedCount === 0) {
      return res.status(400).json({
        success: false,
        message:
          "Tidak ada data yang dapat disetor. Mungkin data sudah disetor atau diverifikasi.",
      });
    }

    return res.json({
      success: true,
      message: `${updatedCount} Transaksi berhasil ditandai sebagai 'Disetor'. Menunggu verifikasi Owner.`,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
