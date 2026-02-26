import PwaBroadcast from "../../models/PwaBroadcast.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import VendorOdp from "../../models/vendorOdp.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorPackage from "../../models/VendorPackage.js";
import TaxMasters from "../../models/TaxModule.js";
import VendorBilling from "../../models/VendorBilling.js";
import { Op } from "sequelize";
import { DateTime } from "luxon";
import { sendNotifUser } from "../../helper/WebPush.js";
import { sendNotification } from "../../helper/HelperAll.js";

export const getList = async (req, res) => {
  try {
    const { search } = req.query;
    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const whereCondition = {
      companyInformationId: getCompany.id,
      ...(search && { title: { [Op.like]: `%${search}%` } }),
    };

    const list = await PwaBroadcast.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
    });

    res.json({ success: true, data: list });
  } catch (error) {
    res.json({ success: false, message: error.toString() });
  }
};

export const createBroadcast = async (req, res) => {
  try {
    const { title, memberListId, message, targetAll, autoSend } = req.body;
    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const bodyCreate = {
      title,
      message,
      targetAll,
      memberListId: targetAll ? null : memberListId.toString(),
      companyInformationId: getCompany.id,
      userId: req.userId,
    };

    const create = await PwaBroadcast.create(bodyCreate);

    if (autoSend) {
      await processPwaBroadcast(create.id);
    }

    res.json({
      success: true,
      message: "Broadcast PWA berhasil dibuat",
      data: create,
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.toString() });
  }
};

export const updateBroadcast = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, memberListId, message, targetAll, autoSend } = req.body;

    const bodyUpdate = {
      title,
      message,
      targetAll,
      memberListId: targetAll ? null : memberListId.toString(),
    };

    await PwaBroadcast.update(bodyUpdate, { where: { id } });

    if (autoSend) {
      console.log('ini masuk')
      await processPwaBroadcast(id);
    }

    res.json({ success: true, message: "Broadcast PWA berhasil diperbarui" });
  } catch (error) {
    res.status(400).json({ success: false, message: error.toString() });
  }
};

export const deleteBroadcast = async (req, res) => {
  try {
    await PwaBroadcast.destroy({ where: { id: req.params.id } });
    res.json({ success: true, message: "Broadcast PWA berhasil dihapus" });
  } catch (error) {
    res.json({ success: false, message: error.toString() });
  }
};

// Helper to actually send the notifications
const processPwaBroadcast = async (id) => {
  const getBot = await PwaBroadcast.findByPk(id);
  if (!getBot) return;

  const getCompany = await CompanyInformation.findByPk(
    getBot.companyInformationId,
  );
  const getVendorAll = await Vendor.findAll({
    where: { companyInformationId: getBot.companyInformationId },
  });
  const getVendorBilling = await VendorBilling.findOne({
    where: { userId: getBot.userId },
  });

  let whereCondition = {
    vendorId: { [Op.in]: getVendorAll.map((v) => v.id) },
  };

  if (!getBot.targetAll) {
    let listId = getBot.memberListId.split(",").map(Number);
    whereCondition.id = { [Op.in]: listId };
  }

  const members = await Member.findAll({
    where: whereCondition,
    include: [
      { model: Users, required: true },
      { model: Vendor, required: true },
      { model: VendorOdp, required: false },
      { model: VendorRegion, as: "vendorRegion", required: false },
      { model: VendorPackage, required: true },
      { model: TaxMasters, required: false },
    ],
  });

  for (const item of members) {
    // Variable calculations (logic similar to whatsappBot.js)
    const harga = parseFloat(item?.price || 0);
    let taxAmount = 0;
    let totalAmount = 0;

    if (item.taxable) {
      const taxRate = (item.tax_master?.percentage || 0) / 100;
      if (item.inclusiveTax) {
        const dpp = +(harga / (1 + taxRate)).toFixed(2);
        taxAmount = +(harga - dpp).toFixed(2);
        totalAmount = harga;
      } else {
        taxAmount = +(harga * taxRate).toFixed(2);
        totalAmount = +(harga + taxAmount).toFixed(2);
      }
    } else {
      totalAmount = harga;
    }

    let billingDate = item.billingDate || getVendorBilling?.billingDate || "-";
    let suspendDays = getVendorBilling?.numberOfDaySuspend || 0;
    let timezone = getCompany?.timeZone || "Asia/Jakarta";
    let now = DateTime.now().setZone(timezone);
    let dueDate = now
      .startOf("month")
      .plus({ days: Number(billingDate) - 1 })
      .plus({ days: Number(suspendDays) });

    let jatuhTempo = dueDate.setLocale("id").toFormat("dd MMMM yyyy");

    // Variable replacements
    const replacements = {
      nama_pelanggan: item.user?.name || "-",
      id_pelanggan: item.customerCode || "-",
      wilayah: item.vendorRegion?.name || "-",
      odp: item.vendor_odp?.name || "-",
      paket: item.vendor_package?.name || "-",
      harga_paket: Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
      }).format(harga),
      company_email: getCompany?.email || "-",
      company_whatsapp: getCompany?.whatsappNo || "-",
      company_name: getCompany?.name || "-",
      username: item?.username || "-",
      password: item?.password || "-",
      ppn: Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
      }).format(taxAmount),
      jatuh_tempo: jatuhTempo || "-",
      tanggal_tagihan: billingDate,
      total: Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
      }).format(totalAmount),
    };

    let finalMessage = String(getBot.message ?? "").replace(
      /\[([^\]]+)\]/g,
      (match, key) => {
        return replacements[key] ?? match;
      },
    );
    console.log(finalMessage, "ini pesan");
    const pushData = {
      icon: "success",
      title: getBot.title,
      message: finalMessage,
      type: "broadcast_message",
      isStore: false,
      store: [],
      url: "/member/notification",
    };

    sendNotifUser([item.userId], pushData);
    sendNotification({
      title: getBot.title,
      description: finalMessage,
      slug: "broadcast_message",
      payload: JSON.stringify(pushData),
      userId: item.userId,
      url: "/member/notification",
    });
  }
};
