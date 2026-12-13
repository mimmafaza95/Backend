import { RouterOSAPI } from "node-routeros";
import { Op } from "sequelize";
import db from "../../config/database.js";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import VendorPackage from "../../models/VendorPackage.js";
import VendorOdp from "../../models/vendorOdp.js";

import HistoryPayment from "../../models/HistoryPayment.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import bcrypt from "bcryptjs";
import MemberAttachment from "../../models/MemberAttachment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import jwt from "jsonwebtoken";
import { DateTime } from "luxon";
import { generateCodeCustomer, decryptData, deleteUserMikrotik, isolateCustomer, generateInvoiceIDCustomer, generateJournalNumber } from "../../helper/HelperAll.js";
import { sanitizeUsername } from "../../helper/ExcelHelper.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";
import * as VendorWhatsapps from "../vendor/whatsappController.js";
import * as VendorMembers from "../vendor/memberController.js";
import * as VendorMikrotikController from "../vendor/mikrotikController.js";
import { isIspOwner, resolveOwnerIds, resolveVendorIds } from "../../helper/ispScope.js";

function generateRandomEmailIsp(username, domain = "billing.mybridge.co.id") {
  const chars = "123456789";
  let base = `${username}_`;
  for (let i = 0; i < 5; i++) {
    base += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${base}@${domain}`;
}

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

// Jurnal biaya pasang (Cash Receipt): debit = akun kas/bank terpilih,
// kredit = akun pendapatan instalasi. Disimpan per pelanggan (referenceId = memberId)
// → saat nominal/diubah di form edit, jurnal ikut diperbarui; jika 0 → jurnal dihapus.
const findMemberInstallJournal = (memberId) =>
  JournalVoucher.findOne({
    where: { referenceTable: "member", referenceId: memberId, transactionType: "CR" },
    order: [["id", "DESC"]],
  });

const resolveInstallIncomeAccount = async () =>
  (await ChartOfAccount.findOne({ where: { accountName: { [Op.like]: "%Instalasi%" } } })) ||
  (await ChartOfAccount.findOne({ where: { accountName: { [Op.like]: "%Pasang%" } } })) ||
  (await ChartOfAccount.findOne({ where: { accountName: { [Op.like]: "%Aktivasi%" } } })) ||
  (await ChartOfAccount.findOne({ where: { accountNo: "4-1010" } })) ||
  (await ChartOfAccount.findOne({
    where: { accountNo: { [Op.like]: "3%" } },
    order: [["accountNo", "ASC"]],
  }));

export async function syncInstallationFeeJournal({ memberId, memberName, fee, coaAccountId, vendorId, userId }) {
  try {
    const totalFee = parseFloat(fee) || 0;
    const existing = await findMemberInstallJournal(memberId);

    if (totalFee > 0 && coaAccountId) {
      const income = await resolveInstallIncomeAccount();
      if (!income) return;

      let journal = existing;
      if (!journal) {
        journal = await JournalVoucher.create({
          number: `CR-${generateJournalNumber()}`,
          totalDebit: totalFee,
          totalCredit: totalFee,
          referenceTable: "member",
          referenceId: memberId,
          usedFor: "in",
          transactionType: "CR",
          transactionTypeName: "Cash Receipt",
          description: `Biaya Pasang Pelanggan: ${memberName}`,
          transDate: DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM-dd"),
          vendorId,
          userId,
        });
      } else {
        await journal.update({
          totalDebit: totalFee,
          totalCredit: totalFee,
          description: `Biaya Pasang Pelanggan: ${memberName}`,
          vendorId: vendorId ?? journal.vendorId,
        });
        await JournalVoucherDetail.destroy({ where: { journalVoucherId: journal.id } });
      }

      await JournalVoucherDetail.create({
        journalVoucherId: journal.id,
        chartOfAccountId: Number(coaAccountId),
        amountType: "DEBIT",
        debit: totalFee,
        credit: 0,
        description: `Terima Biaya Pasang: ${memberName}`,
      });
      await JournalVoucherDetail.create({
        journalVoucherId: journal.id,
        chartOfAccountId: income.id,
        amountType: "CREDIT",
        debit: 0,
        credit: totalFee,
        description: `Pendapatan Pasang: ${memberName}`,
      });
    } else if (existing) {
      await JournalVoucherDetail.destroy({ where: { journalVoucherId: existing.id } });
      await existing.destroy();
    }
  } catch (error) {
    console.log("syncInstallationFeeJournal:", error.message);
  }
}

export const createMemberDirect = async (req, res) => {
  try {
    const ownerIds = await resolveOwnerIds(req);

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
      latitude,
      longitude,
      mitraCompanyId,
    } = req.body;

    if (!name || !whatsappNo) {
      return res.status(400).json({ success: false, message: "Nama dan nomor WhatsApp wajib diisi" });
    }

    let targetVendor = null;
    let targetUserId = req.userId;

    if (mitraCompanyId && isIspOwner(req)) {
      const company = await CompanyInformation.findOne({
        where: { id: mitraCompanyId, ispId: req.userId },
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
      latitude: latitude || null,
      longitude: longitude || null,
      profile: memberProfile,
    });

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

    // Jurnal biaya pasang (bila nominal > 0 & COA dipilih)
    await syncInstallationFeeJournal({
      memberId: member.id,
      memberName: name,
      fee: installationFee,
      coaAccountId,
      vendorId: targetVendor.id,
      userId: req.userId,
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
      // Username tujuan sudah ada di router → LINK saja (set password/profile).
      // Memaksa add selalu gagal "already have user with this name" saat
      // Ganti Akun memilih akun yang sudah terdaftar di router.
      const byTarget = await client.write("/ip/hotspot/user/print", [
        `?name=${username}`,
      ]);
      if (byTarget.length > 0) {
        await client.write("/ip/hotspot/user/set", [
          `=numbers=${byTarget[0][".id"]}`,
          `=password=${password ?? ""}`,
          `=profile=${profile ?? "default"}`,
        ]);
        return byTarget[0][".id"];
      }
      if (!isNewUser) {
        const existing = await client.write("/ip/hotspot/user/print", [
          `?name=${oldUsername}`,
        ]);
        if (existing.length > 0) {
          await client.write("/ip/hotspot/user/set", [
            `=numbers=${existing[0][".id"]}`,
            `=name=${username}`,
            `=password=${password ?? ""}`,
            `=profile=${profile ?? "default"}`,
          ]);
          return existing[0][".id"];
        }
      }
      const created = await client.write("/ip/hotspot/user/add", [
        `=name=${username}`,
        `=password=${password ?? ""}`,
        `=profile=${profile ?? "default"}`,
      ]);
      return created[0]?.["ret"] ?? null;
    }

    if (memberType === "ppoe") {
      const byTarget = await client.write("/ppp/secret/print", [
        `?name=${username}`,
      ]);
      if (byTarget.length > 0) {
        await client.write("/ppp/secret/set", [
          `=numbers=${byTarget[0][".id"]}`,
          `=password=${password ?? ""}`,
          `=profile=${profile ?? "default"}`,
        ]);
        return byTarget[0][".id"];
      }
      if (!isNewUser) {
        const existing = await client.write("/ppp/secret/print", [
          `?name=${oldUsername}`,
        ]);
        if (existing.length > 0) {
          await client.write("/ppp/secret/set", [
            `=numbers=${existing[0][".id"]}`,
            `=name=${username}`,
            `=password=${password ?? ""}`,
            `=profile=${profile ?? "default"}`,
          ]);
          return existing[0][".id"];
        }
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
    const id = req.params.id;
    const vendorIds = await resolveVendorIds(req);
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
      customerCode,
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
      latitude,
      longitude,
      profile,
    } = req.body;

    const validateData = [];
    if (!name) validateData.push({ path: "name", message: "Nama wajib diisi" });
    if (!whatsappNo) validateData.push({ path: "whatsappNo", message: "Nomor WhatsApp wajib diisi" });
    if (toBool(taxable) && !taxMasterId) validateData.push({ path: "taxMasterId", message: "Tipe Pajak wajib diisi" });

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

    const nextCustomerCode = customerCode != null && String(customerCode).trim() !== ""
      ? String(customerCode).trim()
      : member.customerCode;
    if (nextCustomerCode && nextCustomerCode !== member.customerCode) {
      const dupCode = await Member.findOne({ where: { customerCode: nextCustomerCode } });
      if (dupCode) {
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [{ path: "customerCode", message: "ID Pelanggan sudah dipakai pelanggan lain" }],
        });
      }
    }

    const ownerIds = await resolveOwnerIds(req);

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
          // Vendor untuk router ini: utamakan yang sudah menunjuk router ini,
          // lalu yang belum punya router; hanya buat baru bila tidak ada —
          // jangan repoint vendor yang sudah ter-link ke row router lain.
          let vendorForRouter = await Vendor.findOne({
            where: { userId: foundRouter.userId, vendorMikrotikId: foundRouter.id },
          });
          if (!vendorForRouter) {
            vendorForRouter = await Vendor.findOne({
              where: { userId: foundRouter.userId, vendorMikrotikId: null },
            });
          }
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
          // Jangan telan error aslinya — pesan router (mis. "failure: already
          // have user...") atau error koneksi yang sebenarnya diloloskan ke
          // frontend agar tidak semuanya jadi "tidak terhubung".
          console.error(
            "[updateMemberDirect] syncMikrotikAccount gagal:",
            err?.message || err,
          );
          return res.status(400).json({
            success: false,
            message: `Gagal sinkronisasi akun di router: ${err?.message || err}`,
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

    // Nilai efektif (aman untuk pemanggilan parsial seperti Remote Router)
    const effectiveInstallFee = installationFee ?? member.installationFee;
    const effectiveCoaAccountId = coaAccountId ?? member.coaAccountId;

    await member.update({
      name,
      customerCode: nextCustomerCode || member.customerCode,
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
      taxMasterId: toBool(taxable) ? taxMasterId : null,
      discountMasterId: discountMasterId || null,
      salesId: salesId || null,
      customerType: customerType || member.customerType,
      nik: nik ?? member.nik,
      registeredDate: registeredDate || member.registeredDate,
      installationDate: installationDate || member.installationDate,
      imageHome: imageHomeUrl,
      latitude: latitude ?? member.latitude,
      longitude: longitude ?? member.longitude,
      profile: nextType === "static" ? null : memberProfile,
      hotspotId: hotspotId ?? null,
    });

    // Sinkron jurnal biaya pasang: nominal berubah → jurnal ikut diupdate; 0 → dihapus
    await syncInstallationFeeJournal({
      memberId: member.id,
      memberName: name,
      fee: effectiveInstallFee,
      coaAccountId: effectiveCoaAccountId,
      vendorId: memberVendorId,
      userId: req.userId,
    });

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
    const id = Number(req.params.id);
    const isDeleteUsername = req.query?.["isDeleteUsername"] == "true";

    const vendorIds = await resolveVendorIds(req);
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

const findIspMemberForAction = async (req, id) => {
  const vendorIds = await resolveVendorIds(req);
  if (!vendorIds.length) return null;
  return Member.findOne({
    where: { id, vendorId: { [Op.in]: vendorIds } },
    include: [
      { model: Users },
      { model: Vendor, as: "vendor", attributes: ["vendorMikrotikId"] },
    ],
  });
};

const connectIspRouter = async (routerId) => {
  if (!routerId) return null;
  const device = await VendorMikrotik.findByPk(routerId, { raw: true, nest: true });
  if (!device) return null;
  const client = new RouterOSAPI({
    host: decryptData(device.host),
    port: decryptData(device.port),
    user: decryptData(device.username),
    password: decryptData(device.password),
    logging: true,
  });
  await client.connect();
  return client;
};

export const changeSuspendDirect = async (req, res) => {
  let client = null;
  try {
    const id = Number(req.params.id);
    const isolir = !!req.body.isolir;

    const member = await findIspMemberForAction(req, id);
    if (!member) return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });

    client = await connectIspRouter(member.vendor?.vendorMikrotikId);
    if (!client) return res.status(400).json({ success: false, message: "Konfigurasi router belum di tambahkan" });

    await isolateCustomer({
      clientMikrotik: client,
      getMember: member,
      connectionType: member.memberType,
      isolir,
      isDisabled: member.status === 0,
    });

    await member.update({ isolir });

    return res.json({
      success: true,
      message: isolir ? "Pelanggan berhasil di isolir" : "Pelanggan berhasil di aktifkan",
    });
  } catch (error) {
    const isRosError = error.toString().includes("RosException");
    return res.status(400).json({
      success: false,
      message: isRosError ? "Mikrotik tidak terhubung" : error.message || "Gagal mengubah status isolir",
    });
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
};

export const changeDisableDirect = async (req, res) => {
  let client = null;
  try {
    const id = Number(req.params.id);
    const isDisabled = !!req.body.isDisabled;

    const member = await findIspMemberForAction(req, id);
    if (!member) return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });

    client = await connectIspRouter(member.vendor?.vendorMikrotikId);
    if (!client) return res.status(400).json({ success: false, message: "Konfigurasi router belum di tambahkan" });

    await isolateCustomer({
      clientMikrotik: client,
      getMember: member,
      connectionType: member.memberType,
      redirectUrl: "203.194.112.96",
      isolir: member.isolir ?? false,
      isDisabled,
    });

    await member.update({ status: isDisabled ? 0 : 1 });

    return res.json({ success: true, message: "Pelanggan berhasil di ubah" });
  } catch (error) {
    const isRosError = error.toString().includes("RosException");
    return res.status(400).json({
      success: false,
      message: isRosError ? "Mikrotik tidak terhubung" : error.message || "Gagal mengubah status pelanggan",
    });
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
};

export const bulkDeleteDirect = async (req, res) => {
  let ids = req.body.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.json({ success: false, message: "Tidak ada pelanggan yang dipilih" });
  }
  ids = [...new Set(ids.filter((v) => v != null))];

  const transaction = await db.transaction();
  try {
    const vendorIds = await resolveVendorIds(req);
    if (!vendorIds.length) {
      await transaction.rollback();
      return res.json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    const members = await Member.findAll({
      where: { id: { [Op.in]: ids }, vendorId: { [Op.in]: vendorIds } },
      transaction,
    });
    if (members.length === 0) {
      await transaction.rollback();
      return res.json({ success: true, message: "Tidak ada pelanggan yang ditemukan", data: { deletedCount: 0 } });
    }

    const memberIds = members.map((m) => m.id);
    const userIds = members.map((m) => m.userId).filter(Boolean);

    await HistoryPayment.destroy({
      where: { memberId: { [Op.in]: memberIds }, status: "PENDING" },
      transaction,
    });
    await HistoryPayment.update(
      { memberId: null },
      { where: { memberId: { [Op.in]: memberIds } }, transaction },
    );
    await JournalVoucher.destroy({
      where: { referenceTable: "member", referenceId: { [Op.in]: memberIds } },
      transaction,
    });
    await Member.destroy({ where: { id: { [Op.in]: memberIds } }, transaction });
    if (userIds.length) {
      await Users.destroy({ where: { id: { [Op.in]: userIds } }, transaction });
    }

    const odpIds = [...new Set(members.filter((m) => m.vendorOdpId).map((m) => m.vendorOdpId))];
    for (const odpId of odpIds) {
      const count = await Member.count({ where: { vendorOdpId: odpId }, transaction });
      const odp = await VendorOdp.findByPk(odpId, { transaction });
      if (odp) {
        await VendorOdp.update(
          { portUsed: count, portAvailable: odp.totalPort - count },
          { where: { id: odpId }, transaction },
        );
      }
    }

    await transaction.commit();
    return res.json({
      success: true,
      message: `${members.length} pelanggan berhasil dihapus`,
      data: { deletedCount: members.length },
    });
  } catch (error) {
    await transaction.rollback();
    return res.status(400).json({ success: false, message: error.message || "Gagal menghapus pelanggan" });
  }
};

const runBulkRouterAction = async (req, res, { action }) => {
  const ids = [...new Set((req.body.ids || []).filter((v) => v != null))];
  if (ids.length === 0) {
    return res.json({ success: false, message: "Tidak ada pelanggan yang dipilih" });
  }
  const flag = !!req.body[action.flag];
  const vendorIds = await resolveVendorIds(req);
  const members = await Member.findAll({
    where: { id: { [Op.in]: ids }, vendorId: { [Op.in]: vendorIds.length ? vendorIds : [0] } },
    include: [
      { model: Users },
      { model: Vendor, as: "vendor", attributes: ["vendorMikrotikId"] },
    ],
  });

  let successCount = 0;
  let failedCount = 0;
  const errors = [];
  const clientMap = new Map();

  for (const member of members) {
    const routerId = member.vendor?.vendorMikrotikId;
    try {
      let client = clientMap.get(routerId);
      if (!client) {
        client = await connectIspRouter(routerId);
        if (client) clientMap.set(routerId, client);
      }
      if (!client) throw new Error("Konfigurasi router belum di tambahkan");

      await isolateCustomer({
        clientMikrotik: client,
        getMember: member,
        connectionType: member.memberType,
        redirectUrl: "203.194.112.96",
        isolir: action.isSuspend ? flag : member.isolir ?? false,
        isDisabled: action.isSuspend ? member.status === 0 : flag,
      });
      await member.update(action.isSuspend ? { isolir: flag } : { status: flag ? 0 : 1 });
      successCount++;
    } catch (e) {
      failedCount++;
      errors.push({ id: member.id, message: e.message });
    }
  }

  for (const client of clientMap.values()) {
    try { await client.close(); } catch (_) {}
  }

  return res.json({
    success: true,
    message: `${successCount} pelanggan berhasil diubah${failedCount ? `, ${failedCount} gagal` : ""}`,
    data: { successCount, failedCount, errors },
  });
};

export const bulkSuspendDirect = (req, res) =>
  runBulkRouterAction(req, res, { action: { flag: "isolir", isSuspend: true } });

export const bulkDisableDirect = (req, res) =>
  runBulkRouterAction(req, res, { action: { flag: "isDisabled", isSuspend: false } });

export const sendIspMessage = async (req, res) => {
  try {
    const memberId = req.body.memberId;
    const vendorIds = await resolveVendorIds(req);
    const member = await Member.findOne({
      where: { id: memberId, vendorId: { [Op.in]: vendorIds.length ? vendorIds : [0] } },
      attributes: ["id"],
    });
    if (!member) {
      return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });
    }
    return VendorWhatsapps.sendMessage(req, res);
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal mengirim pesan" });
  }
};

export const remoteRouterIsp = async (req, res) => {
  try {
    const vendorIds = await resolveVendorIds(req);
    const member = await Member.findOne({
      where: { id: req.params.id, vendorId: { [Op.in]: vendorIds.length ? vendorIds : [0] } },
      attributes: ["id"],
    });
    if (!member) return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });
    return VendorMembers.remoteRouterMember(req, res);
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal membuka remote router" });
  }
};

export const updateRemoteIsp = async (req, res) => {
  try {
    const ownerIds = await resolveOwnerIds(req);
    const router = await VendorMikrotik.findOne({
      where: { id: req.params.id, userId: { [Op.in]: ownerIds } },
      attributes: ["id"],
    });
    if (!router) return res.status(404).json({ success: false, message: "Router tidak ditemukan" });
    return VendorMikrotikController.updateHostRemote(req, res);
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal memperbarui host remote" });
  }
};

export const bulkCreateMemberIsp = async (req, res) => {
  let { data, memberType, mikrotikSelect } = req.body;
  try {
    if (!Array.isArray(data) || data.length === 0) {
      return res.status(400).json({ success: false, message: "Tidak ada data yang dikirim" });
    }

    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    const timeZone = company?.timeZone || "Asia/Jakarta";

    let vendor = await Vendor.findOne({ where: { userId: req.userId } });
    if (!vendor) {
      const device = mikrotikSelect
        ? await VendorMikrotik.findOne({ where: { id: mikrotikSelect, userId: req.userId }, raw: true })
        : null;
      vendor = await Vendor.create({
        name: device?.name || "Vendor ISP",
        userId: req.userId,
        vendorCode: generateCodeCustomer(5),
        status: 1,
        vendorMikrotikId: mikrotikSelect || null,
      });
    } else if (mikrotikSelect && vendor.vendorMikrotikId !== Number(mikrotikSelect)) {
      await vendor.update({ vendorMikrotikId: mikrotikSelect });
    }

    const emails = data.map((d) => d.email).filter((e) => e && e !== "");
    if (emails.length) {
      const validateEmail = await Users.findAll({ where: { email: { [Op.in]: emails } } });
      if (validateEmail.length > 0) {
        const validateResponse = [];
        validateEmail.forEach((item) => {
          const idx = data.findIndex((val) => val.email === item.email);
          if (idx !== -1) {
            validateResponse.push({ path: "email", message: "Email sudah terdaftar", index: idx });
          }
        });
        return res.status(400).json({ success: false, message: "Validasi Gagal", error: validateResponse });
      }
    }

    const existingMembers = await Member.findAll({
      where: { vendorId: vendor.id, username: { [Op.in]: data.map((d) => d.username) } },
      attributes: ["username"],
      raw: true,
    });
    const existingUsernames = new Set(existingMembers.map((m) => m.username));
    data = data.filter((user) => !existingUsernames.has(user.username));

    const cekRekening = await RekeningVendor.findOne({ where: { userId: req.userId } });

    const salt = await bcrypt.genSalt();
    for (const item of data) {
      const createUser = await Users.create({
        name: item.name,
        email:
          item.email && item.email !== ""
            ? item.email
            : generateRandomEmailIsp(sanitizeUsername(item.username)),
        password: await bcrypt.hash(item.password || "1234", salt),
        verifiedAt: new Date(),
        role: "member",
      });

      const member = await Member.create({
        customerCode: Math.floor(Math.random() * 9000000000) + 1000000000,
        hotspotId: item.hotspotId ?? null,
        username: item.username,
        password: item.password,
        profile: item.profile || null,
        price: item.price || 0,
        vendorOdpId: item.vendorOdpId === "" || item.vendorOdpId == null ? null : item.vendorOdpId,
        vendorPackageId: item.vendorPackageId || null,
        whatsappNo: item.whatsappNo || null,
        address: item.address || null,
        vendorId: vendor.id,
        isolir: false,
        useRadius: false,
        memberType: memberType || "ppoe",
        userId: createUser.id,
        billingDate: item.billingDate || "15",
        dueDateInterval: item.dueDateInterval || 5,
        isolirInterval: item.isolirInterval || 0,
        status: 1,
      });

      let adminFee = 0;
      if (cekRekening && cekRekening.vendorPaymentType != "default") {
        adminFee = item.customerAdminFee || 0;
      }

      await HistoryPayment.create({
        invoiceId: await generateInvoiceIDCustomer(),
        paymentId: null,
        paymentMethod: null,
        title: `Tagihan bulan ${DateTime.now().setZone(timeZone).toLocaleString({ month: "long", year: "numeric" })}`,
        name: item.name,
        paymentType: "payment_subscription",
        amount: item.price || 0,
        totalAmount: item.price || 0,
        adminFee: adminFee,
        description: "Tagihan Internet " + item.name,
        status: "PENDING",
        vendorId: vendor.id,
        monthYear: DateTime.now().setZone(timeZone).toFormat("yyyy-MM"),
        memberId: member.id,
      });

      const accessToken = jwt.sign(
        {
          userId: createUser.id,
          name: createUser.name,
          email: createUser.email,
          role: "member",
          vendorId: vendor.id,
          memberId: member.id,
        },
        process.env.ACCESS_TOKEN_SECRET,
      );
      await Users.update({ accessToken }, { where: { id: createUser.id } });
    }

    return res.json({ success: true, message: "Pelanggan berhasil di tambahkan" });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || error.toString(),
      error: error.errors?.map((e) => ({ message: e.message, path: e.path })) || [],
    });
  }
};
