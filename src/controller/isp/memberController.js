import { RouterOSAPI } from "node-routeros";
import { Op } from "sequelize";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import VendorPackage from "../../models/VendorPackage.js";
import VendorOdp from "../../models/vendorOdp.js";
import InventoryStock from "../../models/InventoryStock.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import bcrypt from "bcryptjs";
import MemberAttachment from "../../models/MemberAttachment.js";
import { generateCodeCustomer, decryptData, deleteUserMikrotik } from "../../helper/HelperAll.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";

const findIspCompanyIds = async (ispId) => {
  const companies = await CompanyInformation.findAll({
    where: { ispId },
    attributes: ["userId"],
    raw: true,
  });
  return companies.map((c) => c.userId).filter(Boolean);
};

const findIspVendorIds = async (ispId) => {
  const ownerIds = [ispId, ...(await findIspCompanyIds(ispId))];
  const vendors = await Vendor.findAll({
    where: { userId: { [Op.in]: ownerIds } },
    attributes: ["id"],
    raw: true,
  });
  return vendors.map((v) => v.id);
};

const parseDocumentList = (body) => {
  const documentList = [];
  Object.keys(body).forEach((key) => {
    const match = key.match(/^documentList\[(\d+)\]\[(.+)\]$/);
    if (match) {
      const index = parseInt(match[1], 10);
      if (!documentList[index]) documentList[index] = {};
      documentList[index][match[2]] = body[key];
    }
  });
  return documentList;
};

export const createMemberDirect = async (req, res) => {
  try {
    const ispId = req.userId;
    const companyUserIds = await findIspCompanyIds(ispId);
    const ownerIds = [ispId, ...companyUserIds];

    const {
      name,
      email,
      password,
      whatsappNo,
      username,
      accountPassword,
      address,
      memberType = "ppoe",
      vendorPackageId,
      mikrotikId,
      vendorRegionId,
      vendorOdpId,
      odpPort,
      price,
      installationFee,
      inventoryItemId,
      inventoryStockId,
      coaAccountId,
      autoSuspend,
      isNewUser,
      useRadius,
      billingDate,
      billingType,
      dueDateInterval,
      isolirInterval,
      createInvoice,
      taxable,
      inclusiveTax,
      taxMasterId,
      discountMasterId,
      salesId,
      customerType,
      nik,
      imageHome,
      registeredDate,
      installationDate,
      mitraCompanyId,
    } = req.body;

    if (!name || !whatsappNo) {
      return res.status(400).json({ success: false, message: "Nama dan nomor WhatsApp wajib diisi" });
    }

    let targetVendor = null;
    let targetUserId = ispId;

    if (mitraCompanyId) {
      const company = await CompanyInformation.findOne({
        where: { id: mitraCompanyId, ispId },
      });
      if (!company) {
        return res.status(400).json({ success: false, message: "Mitra tidak ditemukan" });
      }
      targetUserId = company.userId;
    }

    targetVendor = await Vendor.findOne({ where: { userId: targetUserId } });
    if (!targetVendor) {
      targetVendor = await Vendor.create({
        name: "Vendor ISP Direct",
        userId: targetUserId,
        vendorCode: generateCodeCustomer(5),
        status: 1,
      });
    }

    let userRecord = null;
    if (email && password) {
      const existing = await Users.findOne({ where: { email } });
      if (!existing) {
        const salt = await bcrypt.genSalt();
        userRecord = await Users.create({
          name,
          email,
          password: await bcrypt.hash(password, salt),
          role: "member",
        });
      } else {
        userRecord = existing;
      }
    }

    let routerTarget = null;
    if (mikrotikId) {
      routerTarget = await VendorMikrotik.findOne({
        where: { id: mikrotikId, userId: { [Op.in]: ownerIds } },
        attributes: ["id", "name", "userId"],
      });
    }

    if (routerTarget?.userId) {
      targetUserId = routerTarget.userId;
      targetVendor = await Vendor.findOne({ where: { userId: targetUserId } });
      if (!targetVendor) {
        targetVendor = await Vendor.create({
          name: routerTarget.name || "Vendor ISP",
          userId: targetUserId,
          vendorCode: generateCodeCustomer(5),
          status: 1,
          vendorMikrotikId: routerTarget.id,
        });
      } else if (targetVendor.vendorMikrotikId !== routerTarget.id) {
        await targetVendor.update({ vendorMikrotikId: routerTarget.id });
      }
    }

    let selectedPackage = null;
    if (vendorPackageId) {
      selectedPackage = await VendorPackage.findByPk(vendorPackageId, {
        include: [{ model: (await import("../../models/MappingProfile.js")).default, required: false }],
      });
    }

    let memberProfile = null;
    if (selectedPackage?.mapping_profiles?.length && mikrotikId) {
      const mp = selectedPackage.mapping_profiles.find(p => p.vendorMikrotikId == mikrotikId);
      if (mp?.profile) memberProfile = mp.profile;
    }

    const customerCode = generateCodeCustomer(6);

    let imageHomeUrl = null;
    if (req.files?.imageHomeFile) {
      const uploads = await uploadToGallery(
        req.files.imageHomeFile.tempFilePath,
        req.files.imageHomeFile.name,
      );
      if (uploads.success) imageHomeUrl = uploads.url;
    } else if (typeof imageHome === "string" && imageHome.startsWith("http")) {
      imageHomeUrl = imageHome;
    }

    const member = await Member.create({
      name,
      email: email || null,
      whatsappNo,
      username: username || null,
      password: accountPassword || null,
      address: address || null,
      memberType: memberType || "ppoe",
      vendorPackageId: selectedPackage?.id || null,
      vendorId: targetVendor.id,
      userId: userRecord?.id || null,
      vendorRegionId: vendorRegionId || null,
      vendorOdpId: vendorOdpId || null,
      odpPort: odpPort || null,
      price: price || 0,
      installationFee: installationFee || 0,
      inventoryItemId: inventoryItemId || null,
      inventoryStockId: inventoryStockId || null,
      coaAccountId: coaAccountId || null,
      autoSuspend: autoSuspend ?? true,
      isNewUser: isNewUser ?? true,
      useRadius: useRadius ?? false,
      customerCode,
      status: 1,
      salesId: salesId || null,
      customerType: customerType || "residential",
      nik: nik || null,
      registeredDate: registeredDate || null,
      installationDate: installationDate || null,
      imageHome: imageHomeUrl,
      profile: memberProfile,
    });

    // Deploy perangkat
    if (inventoryStockId) {
      const stock = await InventoryStock.findByPk(Number(inventoryStockId));
      if (stock && stock.status === "ready") {
        await stock.update({ status: "deployed", memberId: member.id });
      }
    }

    // Dokumen lampiran
    const files = req.files || {};
    const docFiles = Object.keys(files)
      .filter((key) => key.startsWith("documentList"))
      .map((key) => files[key]);
    const documentListData = parseDocumentList(req.body);

    for (let i = 0; i < docFiles.length; i++) {
      const file = docFiles[i];
      if (!file) continue;
      const uploadFiles = await uploadToGallery(file.tempFilePath, file.name);
      if (uploadFiles.success) {
        await MemberAttachment.create({
          memberId: member.id,
          imagePath: uploadFiles.url,
          fileName: file.name,
          fileSize: documentListData[i]?.fileSize || null,
          previewDocumentType: documentListData[i]?.previewDocumentType || null,
        });
      }
    }

    // Dokumen berbasis URL
    for (let i = 0; i < documentListData.length; i++) {
      const meta = documentListData[i];
      if (meta?.image && typeof meta.image === "string" && meta.image.startsWith("http") && !docFiles[i]) {
        await MemberAttachment.create({
          memberId: member.id,
          imagePath: meta.image,
          fileName: meta.fileName || "document",
          fileSize: meta.fileSize || "0",
          previewDocumentType: meta.previewDocumentType || "image",
        });
      }
    }

    return res.status(201).json({
      success: true,
      message: "Pelanggan berhasil ditambahkan",
      data: { id: member.id, customerCode },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal menambah pelanggan",
      error: error.errors?.map(e => ({ message: e.message, path: e.path })) || [],
    });
  }
};

const toBool = (val) => val === true || val === "true";

const syncMikrotikAccount = async ({ memberType, isNewUser, username, password, profile, oldUsername, device }) => {
  if (!device) return null;

  const client = new RouterOSAPI({
    host: decryptData(device.host),
    port: Number(decryptData(device.port)) || 8728,
    user: decryptData(device.username),
    password: decryptData(device.password),
    timeout: 10000,
  });

  await client.connect();

  try {
    if (memberType === "hotspot") {
      const existing = await client.write("/ip/hotspot/user/print", [`?name=${oldUsername}`]);
      if (existing.length > 0 && !isNewUser) {
        await client.write("/ip/hotspot/user/set", [
          `=numbers=${existing[0][".id"]}`,
          `=name=${username}`,
          `=password=${password ?? ""}`,
          `=profile=${profile ?? "default"}`,
        ]);
        return existing[0][".id"];
      }
      const created = await client.write("/ip/hotspot/user/add", [
        `=name=${username}`,
        `=password=${password ?? ""}`,
        `=profile=${profile ?? "default"}`,
      ]);
      return created[0]?.["ret"] ?? null;
    }

    if (memberType === "ppoe") {
      const existing = await client.write("/ppp/secret/print", [`?name=${oldUsername}`]);
      if (existing.length > 0 && !isNewUser) {
        await client.write("/ppp/secret/set", [
          `=numbers=${existing[0][".id"]}`,
          `=name=${username}`,
          `=password=${password ?? ""}`,
          `=profile=${profile ?? "default"}`,
        ]);
        return existing[0][".id"];
      }
      const created = await client.write("/ppp/secret/add", [
        `=name=${username}`,
        `=password=${password ?? ""}`,
        `=profile=${profile ?? "default"}`,
      ]);
      return created[0]?.["ret"] ?? null;
    }
  } finally {
    try { await client.close(); } catch (_) {}
  }

  return null;
};

export const updateMemberDirect = async (req, res) => {
  try {
    const ispId = req.userId;
    const id = req.params.id;
    const vendorIds = await findIspVendorIds(ispId);
    if (!vendorIds.length) {
      return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    const member = await Member.findOne({ where: { id, vendorId: { [Op.in]: vendorIds } } });
    if (!member) {
      return res.status(404).json({
        success: false,
        message: "SequelizeValidationError",
        error: [{ path: "name", message: "Pelanggan tidak ditemukan" }],
      });
    }

    const {
      name,
      email,
      password,
      whatsappNo,
      username,
      accountPassword,
      address,
      memberType,
      vendorPackageId,
      mikrotikId,
      vendorRegionId,
      price,
      installationFee,
      coaAccountId,
      uniqueCodes,
      autoSuspend,
      useRadius,
      billingDate,
      billingType,
      dueDateInterval,
      isolirInterval,
      taxable,
      inclusiveTax,
      taxMasterId,
      discountMasterId,
      salesId,
      customerType,
      nik,
      registeredDate,
      installationDate,
      imageHome,
      profile,
      inventoryStockId,
    } = req.body;

    const validateData = [];
    if (!name) validateData.push({ path: "name", message: "Nama wajib diisi" });
    if (!whatsappNo) validateData.push({ path: "whatsappNo", message: "Nomor WhatsApp wajib diisi" });
    if (taxable && !taxMasterId) validateData.push({ path: "taxMasterId", message: "Tipe Pajak wajib diisi" });

    if (email) {
      const emailWhere = { email };
      if (member.userId) emailWhere.id = { [Op.not]: member.userId };
      const existingEmail = await Users.findOne({ where: emailWhere });
      if (existingEmail) {
        validateData.push({ path: "email", message: "Email ini sudah terdaftar di akun lain" });
      }
    }

    if (validateData.length > 0) {
      return res.status(400).json({ success: false, message: "SequelizeValidationError", error: validateData });
    }

    const ownerIds = [ispId, ...(await findIspCompanyIds(ispId))];

    let routerTarget = null;
    let memberVendorId = member.vendorId;
    if (mikrotikId !== undefined) {
      if (mikrotikId) {
        const foundRouter = await VendorMikrotik.findOne({
          where: { id: mikrotikId, userId: { [Op.in]: ownerIds } },
          attributes: ["id", "name", "userId"],
        });
        routerTarget = foundRouter ? foundRouter.id : null;
        if (foundRouter) {
          let vendorForRouter = await Vendor.findOne({ where: { userId: foundRouter.userId } });
          if (!vendorForRouter) {
            vendorForRouter = await Vendor.create({
              name: foundRouter.name || "Vendor ISP",
              userId: foundRouter.userId,
              vendorCode: generateCodeCustomer(5),
              status: 1,
              vendorMikrotikId: foundRouter.id,
            });
          } else if (vendorForRouter.vendorMikrotikId !== foundRouter.id) {
            await vendorForRouter.update({ vendorMikrotikId: foundRouter.id });
          }
          memberVendorId = vendorForRouter.id;
        }
      } else {
        routerTarget = null;
      }
    }

    let selectedPackage = null;
    if (vendorPackageId) {
      selectedPackage = await VendorPackage.findByPk(vendorPackageId, {
        include: [{ model: (await import("../../models/MappingProfile.js")).default, required: false }],
      });
    }

    let memberProfile = profile ?? member.profile;
    if (selectedPackage?.mapping_profiles?.length && routerTarget) {
      const mp = selectedPackage.mapping_profiles.find((p) => p.vendorMikrotikId == routerTarget);
      if (mp?.profile) memberProfile = mp.profile;
    }

    const nextUsername = username || member.username;
    const nextPassword = accountPassword || member.password;
    const nextType = memberType || member.memberType;
    const accountChanged =
      !useRadius &&
      (nextType === "ppoe" || nextType === "hotspot") &&
      nextUsername &&
      (member.username !== nextUsername ||
        member.password !== nextPassword ||
        (member.profile ?? "") !== (memberProfile ?? "") ||
        toBool(req.body.isNewUser));

    let hotspotId = member.hotspotId;
    if (accountChanged && routerTarget) {
      const device = await VendorMikrotik.findByPk(routerTarget, { raw: true });
      if (device) {
        try {
          hotspotId = await syncMikrotikAccount({
            memberType: nextType,
            isNewUser: toBool(req.body.isNewUser),
            username: nextUsername,
            password: nextPassword,
            profile: memberProfile,
            oldUsername: member.username,
            device,
          });
        } catch (err) {
          return res.status(400).json({
            success: false,
            message: "Mikrotik tidak terhubung, pastikan koneksi ke router berjalan dengan benar",
          });
        }
      }
    }

    // Portal user
    if (email && password && !member.userId) {
      const existing = await Users.findOne({ where: { email } });
      if (!existing) {
        const salt = await bcrypt.genSalt();
        const created = await Users.create({
          name,
          email,
          password: await bcrypt.hash(password, salt),
          role: "member",
        });
        member.userId = created.id;
      }
    }

    // Foto rumah
    let imageHomeUrl = member.imageHome;
    if (req.files?.imageHomeFile) {
      const uploads = await uploadToGallery(
        req.files.imageHomeFile.tempFilePath,
        req.files.imageHomeFile.name,
      );
      if (uploads.success) imageHomeUrl = uploads.url;
    } else if (typeof imageHome === "string" && imageHome.startsWith("http")) {
      imageHomeUrl = imageHome;
    }

    // Foto profil user
    if (req.files?.imageProfile && member.userId) {
      const user = await Users.findByPk(member.userId, { raw: true });
      if (user?.imageProfile) {
        await deleteFromGallery(user.imageProfile);
      }
      const profUpload = await uploadToGallery(
        req.files.imageProfile.tempFilePath,
        req.files.imageProfile.name,
        req.files.imageProfile.mimetype,
      );
      if (profUpload.success) {
        await Users.update({ imageProfile: profUpload.url }, { where: { id: member.userId } });
      }
    }

    await member.update({
      name,
      email: email ?? member.email,
      whatsappNo: whatsappNo ?? member.whatsappNo,
      username: nextUsername,
      password: nextPassword,
      address: address ?? member.address,
      memberType: nextType,
      vendorPackageId: vendorPackageId ?? null,
      vendorId: memberVendorId,
      userId: member.userId ?? null,
      vendorRegionId: vendorRegionId || null,
      price: price ?? member.price,
      installationFee: installationFee ?? member.installationFee,
      coaAccountId: coaAccountId || null,
      uniqueCodes: uniqueCodes != null ? Number(uniqueCodes) : member.uniqueCodes,
      autoSuspend: autoSuspend !== undefined ? toBool(autoSuspend) : member.autoSuspend,
      useRadius: useRadius !== undefined ? toBool(useRadius) : member.useRadius,
      billingDate: billingDate ?? member.billingDate,
      billingType: billingType || member.billingType,
      dueDateInterval: dueDateInterval ?? member.dueDateInterval,
      isolirInterval: isolirInterval ?? member.isolirInterval,
      taxable: taxable !== undefined ? toBool(taxable) : member.taxable,
      inclusiveTax: inclusiveTax !== undefined ? toBool(inclusiveTax) : member.inclusiveTax,
      taxMasterId: taxable ? taxMasterId : null,
      discountMasterId: discountMasterId || null,
      salesId: salesId || null,
      customerType: customerType || member.customerType,
      nik: nik ?? member.nik,
      registeredDate: registeredDate || member.registeredDate,
      installationDate: installationDate || member.installationDate,
      imageHome: imageHomeUrl,
      profile: nextType === "static" ? null : memberProfile,
      hotspotId: hotspotId ?? null,
    });

    // Deploy / release perangkat
    if (inventoryStockId !== undefined) {
      const newStockId = inventoryStockId ? Number(inventoryStockId) : null;
      const currentStock = await InventoryStock.findOne({ where: { memberId: member.id } });
      if (newStockId && (!currentStock || currentStock.id !== newStockId)) {
        if (currentStock) {
          await currentStock.update({ status: "ready", memberId: null });
        }
        const newStock = await InventoryStock.findByPk(newStockId);
        if (newStock && newStock.status === "ready") {
          await newStock.update({ status: "deployed", memberId: member.id });
        }
      } else if (!newStockId && currentStock) {
        await currentStock.update({ status: "ready", memberId: null });
      }
    }

    // Sinkronisasi dokumen lampiran
    const files = req.files || {};
    const docFiles = Object.keys(files)
      .filter((key) => key.startsWith("documentList"))
      .map((key) => files[key]);
    const documentListData = parseDocumentList(req.body);
    const submittedIds = documentListData.map((d) => Number(d?.id)).filter(Boolean);

    if (documentListData.length > 0) {
      const existingAttachments = await MemberAttachment.findAll({ where: { memberId: member.id } });
      const toDelete = existingAttachments.filter((a) => !submittedIds.includes(a.id));
      if (toDelete.length) {
        await MemberAttachment.destroy({ where: { id: { [Op.in]: toDelete.map((a) => a.id) } } });
      }
    }

    for (let i = 0; i < docFiles.length; i++) {
      const file = docFiles[i];
      if (!file) continue;
      const uploadFiles = await uploadToGallery(file.tempFilePath, file.name);
      if (uploadFiles.success) {
        await MemberAttachment.create({
          memberId: member.id,
          imagePath: uploadFiles.url,
          fileName: file.name,
          fileSize: documentListData[i]?.fileSize || null,
          previewDocumentType: documentListData[i]?.previewDocumentType || null,
        });
      }
    }

    return res.json({
      success: true,
      message: "Pelanggan berhasil diperbarui",
      data: { id: member.id, customerCode: member.customerCode },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal memperbarui pelanggan",
      error: error.errors?.map(e => ({ message: e.message, path: e.path })) || [],
    });
  }
};

export const deleteMemberDirect = async (req, res) => {
  try {
    const ispId = req.userId;
    const id = Number(req.params.id);
    const isDeleteUsername = req.query?.["isDeleteUsername"] == "true";

    const vendorIds = await findIspVendorIds(ispId);
    if (!vendorIds.length) {
      return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    const member = await Member.findOne({
      where: { id, vendorId: { [Op.in]: vendorIds } },
      include: [{ model: Vendor, as: "vendor", required: false, attributes: ["vendorMikrotikId"] }],
    });
    if (!member) {
      return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    const memberRouterId = member.vendor?.vendorMikrotikId || null;

    if (isDeleteUsername && memberRouterId && member.username) {
      const device = await VendorMikrotik.findByPk(memberRouterId, { raw: true });
      if (device) {
        const client = new RouterOSAPI({
          host: decryptData(device.host),
          port: Number(decryptData(device.port)) || 8728,
          user: decryptData(device.username),
          password: decryptData(device.password),
          timeout: 10000,
        });
        await client.connect();
        await deleteUserMikrotik({ getMember: member, clientMikrotik: client });
        try { await client.close(); } catch (_) {}
      }
    }

    if (member.vendorOdpId) {
      const odp = await VendorOdp.findByPk(member.vendorOdpId);
      if (odp) {
        const usedCount = await Member.count({
          where: { vendorOdpId: odp.id, id: { [Op.not]: member.id } },
        });
        await VendorOdp.update(
          { portUsed: usedCount, portAvailable: odp.totalPort - usedCount },
          { where: { id: odp.id } },
        );
      }
    }

    await InventoryStock.update(
      { status: "ready", memberId: null },
      { where: { memberId: member.id } },
    );

    await JournalVoucher.destroy({
      where: { referenceTable: "member", referenceId: member.id },
    });

    await HistoryPayment.destroy({
      where: { memberId: member.id, status: "PENDING" },
    });

    await HistoryPayment.update(
      { memberId: null, vendorId: member.vendorId },
      { where: { memberId: member.id } },
    );

    if (member.userId) {
      await Users.destroy({ where: { id: member.userId } });
    }

    await Member.destroy({ where: { id: member.id } });

    return res.json({ success: true, message: "Pelanggan berhasil dihapus" });
  } catch (error) {
    const isRosError = error.toString().includes("RosException");
    return res.status(400).json({
      success: false,
      message: isRosError ? "Mikrotik tidak terhubung" : error.message || "Gagal menghapus pelanggan",
    });
  }
};
