import { Op } from "sequelize";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import VendorPackage from "../../models/VendorPackage.js";
import bcrypt from "bcryptjs";
import { generateCodeCustomer } from "../../helper/HelperAll.js";

const findIspCompanyIds = async (ispId) => {
  const companies = await CompanyInformation.findAll({
    where: { ispId },
    attributes: ["userId"],
    raw: true,
  });
  return companies.map((c) => c.userId).filter(Boolean);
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
      });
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
      vendorMikrotikId: routerTarget?.id || null,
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
      profile: memberProfile,
    });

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
