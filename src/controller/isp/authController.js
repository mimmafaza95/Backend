import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { listPermissionIsp } from "../../config/listPermissionIsp.js";
import UserPermissions from "../../models/UserPermissions.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import {
  generateCodeCustomer,
  generateCodeOTP,
} from "../../helper/HelperAll.js";
import WhatsappClient from "../../helper/WhatsapClient.js";

function normalizeWhatsApp(no) {
  if (!no) return no;
  let cleaned = no.replace(/[^0-9]/g, "");
  if (cleaned.startsWith("62")) {
    cleaned = "0" + cleaned.slice(2);
  }
  return cleaned;
}

export const ispRegister = async (req, res) => {
  const {
    name,
    email,
    password,
    whatsappNo,
    companyName,
    address,
    packageSlug,
  } = req.body;

  try {
    const normalizedWA = normalizeWhatsApp(whatsappNo);

    if (!email) {
      return res.status(400).json({ success: false, message: "Email wajib diisi" });
    }
    if (!normalizedWA) {
      return res.status(400).json({ success: false, message: "Nomor WhatsApp wajib diisi" });
    }

    const existingUser = await Users.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Email sudah terdaftar",
        error: [{ path: "email", message: "Email sudah terdaftar" }],
      });
    }

    const existingCompany = await CompanyInformation.findOne({ where: { whatsappNo: normalizedWA } });
    if (existingCompany) {
      return res.status(400).json({
        success: false,
        message: "Nomor WhatsApp sudah terdaftar",
        error: [{ path: "whatsappNo", message: "Nomor WhatsApp sudah terdaftar" }],
      });
    }

    const salt = await bcrypt.genSalt();
    const vendorCode = generateCodeCustomer(5);

    const userCreate = await Users.create({
      name,
      email,
      password: await bcrypt.hash(password, salt),
      role: "isp",
      roleName: "Full Admin",
      referralCode: null,
    });

    await UserPermissions.create({
      name: listPermissionIsp.toString(),
      userId: userCreate.id,
    });

    await RekeningVendor.create({
      balance: 0,
      vendorPaymentType: "default",
      userId: userCreate.id,
    });

    await CompanyInformation.create({
      userId: userCreate.id,
      name: companyName || name,
      email,
      vendorCode,
      whatsappNo: normalizedWA,
      address: address || "",
      status: 1,
    });

    let dataSecret = {
      userId: userCreate.id,
      name,
      email,
      role: "isp",
    };

    let codeOTP = generateCodeOTP(4);
    const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
    const verifyToken = jwt.sign(
      { otp: codeOTP },
      process.env.ACCESS_TOKEN_SECRET,
      { expiresIn: "10m" },
    );

    if (normalizedWA) {
      let target = [
        {
          number: normalizedWA,
          message: `Kode OTP PT. Industri Quality Internasional anda adalah : ${codeOTP}. JANGAN berikan kode ini ke siapapun termasuk pihak PT. Industri Quality Internasional.`,
          template: {
            name: "otp_wiku",
            components: [
              {
                type: "body",
                parameters: [{ type: "text", text: codeOTP }],
              },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [{ type: "text", text: codeOTP }],
              },
            ],
          },
        },
      ];
      await WhatsappClient.sendDirectOfficialAdminMessage(target);
    }

    await Users.update(
      { accessToken, verifyToken },
      { where: { id: userCreate.id } },
    );

    return res.status(201).json({
      success: true,
      message: "Akun berhasil dibuat",
      accessToken,
      userId: userCreate.id,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Terjadi kesalahan",
      error: error.errors?.map(e => ({ message: e.message, path: e.path })) || [],
    });
  }
};
