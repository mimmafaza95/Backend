import Member from "../models/Member.js";
import Users from "../models/Users.js";
import Vendor from "../models/Vendor.js";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { listPermission } from "../config/listPermission.js";
import { listPermissionIsp } from "../config/listPermissionIsp.js";
import Notification from "../models/Notification.js";
import { transporter } from "../config/Mailer.js";
import {
  generateCodeCustomer,
  generateCodeOTP,
  dataPermissionLogin,
} from "../helper/HelperAll.js";
import VendorSubscription from "../models/VendorSubscription.js";
import Package from "../models/Package.js";
import * as Sentry from "@sentry/node";
import { OAuth2Client } from "google-auth-library";
import { uploadToGallery, deleteFromGallery } from "../helper/GalleryHelper.js";
import RekeningVendor from "../models/RekeningVendor.js";
import UserPermissions from "../models/UserPermissions.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
import VendorPackage from "../models/VendorPackage.js";
import CompanyInformation from "../models/CompanyInformation.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorAppSetting from "../models/VendorAppSetting.js";

dotenv.config();

export const Login = async (req, res) => {
  let { email, password, select_by, credential } = req.body;
  try {
    let cekUser = null;
    let vendorData = null;
    let validateError = [];

    if (select_by && select_by == "login") {
      if (!email) {
        validateError.push({
          message: "ID Pelanggan atau email wajib di isi",
          path: "email",
        });
      }
      if (!password) {
        validateError.push({
          message: "Password wajib di isi",
          path: "password",
        });
      }
    }

    if (select_by && select_by != "login") {
      const clientGoogle = new OAuth2Client(
        process.env.APP_GOOGLE_CLIENT_SECRET,
      );
      const ticket = await clientGoogle.verifyIdToken({
        idToken: credential,
        audience: process.env.APP_GOOGLE_CLIENT_ID,
      });
      let payloadUser = ticket.getPayload();
      if (payloadUser) {
        email = payloadUser.email;
      }
    }

    if (!select_by && !email) {
      validateError.push({
        message: "ID Pelanggan atau email wajib di isi",
        path: "email",
      });
    }

    if (validateError.length > 0) {
      return res.json({
        success: false,
        error: validateError,
      });
    }

    cekUser = await Users.findOne({
      where: {
        email: email,
      },
    });

    // return res.json(cekUser);

    if (!cekUser) {
      return res.status(404).json({
        success: false,
        message: "Akun tidak ditemukan",
        error: [
          {
            message: "Akun dengan email ini belum terdaftar",
            path: "email",
          },
        ],
      });
    }

    if (select_by === "login") {
      const compare = await bcrypt.compare(password, cekUser.password);
      if (!compare) {
        return res.json({
          success: false,
          message: "Password salah",
          error: [
            {
              message: "Password salah",
              path: "password",
            },
          ],
        });
      }
    }

    // Login hanya untuk akun ISP dan Mitra (vendor)
    if (cekUser.role !== "isp" && cekUser.role !== "vendor") {
      return res.json({
        success: false,
        message: "Login hanya tersedia untuk akun ISP dan Mitra",
      });
    }

    if (cekUser.role == "vendor") {
      vendorData = await Vendor.findOne({
        where: {
          userId: cekUser.userId || cekUser.id,
        },
        include: {
          model: CompanyInformation,
          attributes: ["vendorCode", "status", "ispId"],
        },
      });

      const company = vendorData?.company_information;
      if (company && company.ispId && vendorData?.id) {
        const defaultMember = await Member.findOne({
          where: { vendorId: vendorData.id, isMitraDefault: true },
          attributes: ["id", "status"],
        });
        if (defaultMember && Number(defaultMember.status) === 0) {
          return res.json({
            success: false,
            message: "Akun mitra Anda sedang disuspend. Silakan hubungi penyedia layanan.",
          });
        }
      }
    }

    let tokenOptions = {};
    if (cekUser.verifiedAt) {
      tokenOptions.expiresIn = "14d";
    }

    let vendorid = null;
    if (cekUser.role == "reseller") {
      const getPermission = await UserPermissions.findOne({
        where: {
          userId: cekUser.id,
        },
        raw: true,
        nest: true,
      });

      if (getPermission) {
        const getVendor = await Vendor.findOne({
          where: {
            vendorMikrotikId: Number(getPermission.mikrotikAccessList),
          },
        });
        if (getVendor) {
          vendorid = getVendor.id;
        }
      }
    }

    // Ambil permission untuk menyertakan regionAccessList di token jika ada
    let regionAccessList = null;
    if (cekUser.role == "vendor") {
      const getPermission = await UserPermissions.findOne({
        where: { userId: cekUser.id },
        attributes: ["regionAccessList"],
        raw: true,
      });
      regionAccessList = getPermission?.regionAccessList || null;
    }

    let saveToken = {
      userId: cekUser.userId || cekUser.id,
      name: cekUser.name,
      email: cekUser.email,
      role: cekUser.role,
      roleName: cekUser.roleName,
      companyId: vendorData?.companyInformationId || null,
      vendorCode: vendorData?.company_information?.vendorCode || null,
      vendorId: vendorid,
      userChildId: cekUser.userId ? cekUser.id : null,
      regionAccessList: regionAccessList, // Sertakan di sini
    };

    if (cekUser.role == "reseller") {
      saveToken.userId = cekUser.id;
    }

    const accessToken = jwt.sign(
      saveToken,
      process.env.ACCESS_TOKEN_SECRET,
      tokenOptions,
    );

    await Users.update(
      {
        accessToken: accessToken,
      },
      {
        where: {
          id: cekUser.id,
        },
      },
    );

    let redirect = "dashboard";

    if (cekUser.role == "isp") {
      redirect = "dashboard";
    } else if (cekUser.role == "vendor") {
      const getPermission = await UserPermissions.findOne({
        where: {
          userId: cekUser.id,
        },
        raw: true,
        nest: true,
      });
      redirect = "vendor_dashboard";

      if (cekUser.roleName === "Penagih") {
        redirect = "collector_dashboard";
      } else if (getPermission) {
        let tampungData = [];
        let dataPermission = dataPermissionLogin();
        let permission = getPermission?.["name"]
          ? getPermission.name.split(",")
          : [];
        permission.forEach((item) => {
          if (dataPermission.includes(item)) {
            tampungData.push(item);
          }
        });
        if (tampungData.length == 0) {
          const parentUser = cekUser.userId
            ? await Users.findByPk(cekUser.userId, { attributes: ["role"] })
            : null;
          const hasIspPerm = permission.some((p) => listPermissionIsp.includes(p));
          if (hasIspPerm || parentUser?.role === "isp") {
            redirect = "dashboard";
          } else {
            return res.json({
              success: false,
              message: "Anda tidak memiliki izin untuk membuka halaman ini",
            });
          }
        } else {
          redirect = tampungData[0];
        }
      }

      const getCompany = await CompanyInformation.findOne({
        where: {
          userId: cekUser.userId || cekUser.id,
        },
      });
      if (getCompany) {
        if (!getCompany?.["name"]) {
          redirect = "register_step_one";
        }
      }
    }

    if (cekUser.role == "admin") {
      redirect = "admin_dashboard";

      if (cekUser.roleName === "Sales") {
        redirect = "sales_dashboard";
      }

      if (cekUser.roleName !== "Super Admin" && cekUser.roleName !== "Sales") {
        const getPermission = await UserPermissions.findOne({
          where: { userId: cekUser.id },
        });

        if (getPermission) {
          const permissions = getPermission.name ? getPermission.name.split(",") : [];
          
          // If no dashboard permission, find first allowed route
          if (!permissions.includes("dashboard")) {
            const adminRouteMap = {
              'company_management': 'admin_company',
              'package_management': 'admin_package',
              'coa_management': 'chart_of_account_index',
              'snmp_oid': 'admin_snmp_oid_index',
              'payment_method': 'admin_payment_method_index',
              'whatsapp_bot': 'admin_communication_whatsapp',
              'broadcast': 'admin_communication_broadcast',
              'notifications': 'admin_communication_notifications',
              'announcement': 'admin_communication_announcement',
              'financial_report': 'admin_financial',
              'payment_history': 'admin_history_payment',
              'withdrawal_requests': 'admin_request_withdraw',
              'voucher_shop': 'admin_voucher_online',
              'log_activity': 'admin_log_activity',
              'user_management': 'admin_user_management',
              'crm_management': 'crm_dashboard',
              'crm_dashboard': 'crm_dashboard',
              'crm_leads': 'crm_leads',
              'crm_expired': 'crm_expired_companies',
              'system_monitoring': 'admin_system_monitoring',
              'support_ticket': 'admin_support',
              'vpn_management': 'admin_server_vpn',
              'firewall_management': 'admin_server_firewall'
            };

            const firstAllowed = permissions.find(p => adminRouteMap[p]);
            if (firstAllowed) {
              redirect = adminRouteMap[firstAllowed];
            }
          }
        }
      }
    }

    if (cekUser.role == "reseller") {
      redirect = "reseller_dashboard";
    }
    // return res.json(cekUser)
    if (!cekUser.verifiedAt) {
      let codeOTP = generateCodeOTP(4);
      const verifyToken = jwt.sign(
        { otp: codeOTP },
        process.env.ACCESS_TOKEN_SECRET,
        {
          expiresIn: "10m",
        },
      );

      await Users.update(
        {
          verifyToken: verifyToken,
        },
        {
          where: {
            id: cekUser.id,
          },
        },
      );

      const transports = transporter(
        process.env.SMTP_HOST,
        process.env.SMTP_USERNAME,
        process.env.SMTP_PASSWORD,
        process.env.SMTP_PORT,
        process.env.SMTP_SECURITY,
      );
      transports.sendMail({
        from: `PT. Industri Quality Internasional <${process.env.FROM_MAIL}>`,
        to: cekUser.email,
        subject: "Verifikasi Akun Anda",
        context: {
          name: cekUser.name || null,
          otp: codeOTP,
        },
        template: "verify_email",
      }).catch(err => console.error("Email error:", err));

      const getCompany = await CompanyInformation.findOne({
        where: {
          userId: cekUser.userId || cekUser.id,
        },
      });

      if (!cekUser.userId) {
        if (getCompany && getCompany.whatsappNo) {
          let target = [
            {
              number: getCompany.whatsappNo,
              message: `Kode OTP PT. Industri Quality Internasional anda adalah : ${codeOTP}. JANGAN berikan kode ini ke siapapun termasuk pihak PT. Industri Quality Internasional.`,
              template: {
                name: "otp_isp",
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
      } else {
        const getPermission = await UserPermissions.findOne({
          where: {
            userId: cekUser.id,
          },
        });
        // return res.json(getPermission)
        if (getPermission && getPermission.whatsappNo) {
          let target = [
            {
              number: getPermission.whatsappNo,
              message: `Kode OTP PT. Industri Quality Internasional anda adalah : ${codeOTP}. JANGAN berikan kode ini ke siapapun termasuk pihak PT. Industri Quality Internasional.`,
              template: {
                name: "otp_isp",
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
      }

      redirect = "bussiness_form_otp";
    }

    let response = {
      success: true,
      redirect: redirect,
      message: "Login berhasil",
      userId: cekUser.id,
      userChildId: cekUser.userId ? cekUser.id : null,
      accessToken: accessToken,
      role: cekUser.role,
    };

    if (cekUser.userId) {
      const parentUser = await Users.findByPk(cekUser.userId, {
        attributes: ["role"],
      });
      response.parentRole = parentUser?.role || null;
    }

    if (cekUser.role == "member") {
      const member = await Member.findOne({
        where: {
          userId: cekUser.id,
        },
      });
      response["serviceType"] = member?.["memberType"];
    }

    return res.json(response);
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: "Login gagal",
      });
    }
  }
};

export const MemberLogin = async (req, res) => {
  let { email, password, vendorCode } = req.body;
  try {
    let cekUser = null;
    let validateError = [];

    if (!email) {
      validateError.push({
        message: "ID Pelanggan atau email wajib di isi",
        path: "email",
      });
    }

    if (!password) {
      validateError.push({
        message: "Password wajib di isi",
        path: "password",
      });
    }

    if (validateError.length > 0) {
      return res.json({
        success: false,
        error: validateError,
      });
    }

    cekUser = await Users.findOne({
      where: {
        email: email,
      },
    });
    let vendorCode = "";
    let memberData = null;
    if (!cekUser) {
      const getMember = await Member.findOne({
        where: {
          customerCode: email,
        },
      });
      memberData = getMember;
    } else {
      memberData = await Member.findOne({
        where: {
          userId: cekUser.id,
        },
      });
    }

    const getVendor = await Vendor.findOne({
      where: {
        id: memberData.vendorId,
      },
      include: {
        model: CompanyInformation,
        include: {
          model: VendorAppSetting,
          required: false,
        },
      },
    });

    vendorCode = getVendor.company_information?.vendorCode;

    if (!memberData) {
      return res.status(404).json({
        success: false,
        message: "SequelizeValidationError",
        error: [
          {
            message: "Akun tidak di temukan",
            path: "email",
          },
        ],
      });
    } else {
      cekUser = await Users.findByPk(memberData.userId);
    }

    const compare = await bcrypt.compare(password, cekUser.password);
    if (!compare) {
      return res.json({
        success: false,
        message: "Password salah",
        error: [
          {
            message: "Password salah",
            path: "password",
          },
        ],
      });
    }

    const tokenOptions = {
      expiresIn: "14d",
    };

    const accessToken = jwt.sign(
      {
        userId: cekUser.id,
        name: cekUser.name,
        email: cekUser.email,
        role: cekUser.role,
        roleName: cekUser.roleName,
        vendorId: memberData?.vendorId || null,
        memberId: memberData?.id || null,
      },
      process.env.ACCESS_TOKEN_SECRET,
      tokenOptions,
    );

    await Users.update(
      {
        accessToken: accessToken,
      },
      {
        where: {
          id: cekUser.id,
        },
      },
    );

    let redirect = "member_dashboard";

    if (cekUser.role != "member") {
      return res.json({
        success: false,
        message: "Akun tidak di temukan",
      });
    }

    const member = await Member.findOne({
      where: {
        userId: cekUser.id,
      },
    });

    let response = {
      success: true,
      redirect: redirect,
      message: "Login berhasil",
      userId: cekUser.id,
      accessToken: accessToken,
      vendorCode,
      serviceType: member?.["memberType"],
    };

    return res.json(response);
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: "Login gagal",
      });
    }
  }
};

export const checkVerified = async (req, res) => {
  try {
    const getUser = await Users.findByPk(req.userChildId || req.userId);
    const getPermission = await UserPermissions.findOne({
      where: {
        userId: getUser.id,
      },
      raw: true,
      nest: true,
    });

    let redirect = "register_step_one";
    if (getUser.role === "isp") {
      redirect = "dashboard";
    } else if (getPermission) {
      let tampungData = [];
      let dataPermission = dataPermissionLogin();
      let permission = getPermission?.["name"]
        ? getPermission.name.split(",")
        : [];
      permission.forEach((item) => {
        if (dataPermission.includes(item)) {
          tampungData.push(item);
        }
      });

      if (getUser.role === "vendor" && getUser.roleName === "Penagih") {
        tampungData.push("collector_dashboard");
      }

      if (getUser.role === "admin" && getUser.roleName === "Sales") {
        tampungData.unshift("sales_dashboard");
      }

        if (tampungData.length == 0) {
          const parentUser = await Users.findByPk(req.userId, {
            attributes: ["role"],
          });
          if (req.userChildId && parentUser?.role === "isp") {
            redirect = "dashboard";
          } else {
            return res.json({
              success: false,
              message: "Anda tidak memiliki izin untuk membuka halaman ini",
            });
          }
        } else {
          redirect = tampungData[0];
        }
    }

    if (getUser.verifiedAt) {
      return res.json({
        success: true,
        message: "User verified",
        redirect: redirect,
      });
    } else {
      return res.json({
        success: false,
        message: "User not verified",
        redirect: redirect,
      });
    }
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const Register = async (req, res) => {
  const {
    name,
    email,
    password,
    whatsappNo = null,
    select_by,
    credential,
    role = "vendor",
    refCode = null,
  } = req.body;
  let errorsAll = [];
  const salt = await bcrypt.genSalt();
  let userId = null;
  try {
    const checkWhatsapp = await CompanyInformation.findOne({
      where: {
        whatsappNo: whatsappNo,
      },
    });

    if (checkWhatsapp) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [
          {
            message: "Nomor whatsapp sudah terdaftar",
            path: "whatsappNo",
          },
        ],
      });
    }

    let referredByUserId = null;
    if (refCode) {
      let referrer = await Users.findOne({
        where: { referralCode: refCode },
      });
      if (!referrer) {
        const company = await CompanyInformation.findOne({
          where: { vendorCode: refCode },
        });
        if (company && company.userId) {
          referrer = await Users.findByPk(company.userId);
        }
      }
      if (referrer) {
        referredByUserId = referrer.id;
      }
    }

    if (select_by === "input") {
      await Users.build({ name, email, password }).validate();

      let vendorCode = generateCodeCustomer(5);

      const userCreate = await Users.create({
        name: name,
        email: email,
        password: await bcrypt.hash(password, salt),
        role: role,
        roleName: "Full Admin",
        referralCode: vendorCode,
        referredBy: referredByUserId,
      });

      userId = userCreate.id;

      await UserPermissions.create({
        name: listPermission.toString(),
        userId: userCreate.id,
      });

      await RekeningVendor.create({
        balance: 0,
        vendorPaymentType: "default",
        userId: userCreate.id,
      });

      const createCompany = await CompanyInformation.create({
        userId: userCreate.id,
        email: email,
        vendorCode: vendorCode,
        whatsappNo: whatsappNo,
        status: 1,
      });

      let dataSecret = {
        userId: userCreate.id,
        companyId: createCompany ? createCompany.id : null,
        name,
        email,
        role: role,
        password,
      };

      let codeOTP = generateCodeOTP(4);
      const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
      const verifyToken = jwt.sign(
        { otp: codeOTP },
        process.env.ACCESS_TOKEN_SECRET,
        {
          expiresIn: "10m",
        },
      );

      if (whatsappNo) {
        let target = [
          {
            number: whatsappNo,
            message: `Kode OTP PT. Industri Quality Internasional anda adalah : ${codeOTP}. JANGAN berikan kode ini ke siapapun termasuk pihak PT. Industri Quality Internasional.`,
            template: {
              name: "otp_isp",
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
        {
          accessToken: accessToken,
          verifyToken: verifyToken,
        },
        {
          where: {
            id: userCreate.id,
          },
        },
      );

      return res.status(201).json({
        success: true,
        message: "Successfully created",
        accessToken,
        userId: userCreate.id,
      });
    } else {
      const clientGoogle = new OAuth2Client(
        process.env.APP_GOOGLE_CLIENT_SECRET,
      );
      const ticket = await clientGoogle.verifyIdToken({
        idToken: credential,
        audience: process.env.APP_GOOGLE_CLIENT_ID,
      });
      let payloadUser = ticket.getPayload();

      let vendorCode = generateCodeCustomer(5);

      const userCreate = await Users.create({
        name: payloadUser.name,
        email: payloadUser.email,
        verifiedAt: new Date(),
        imageProfile: payloadUser.picture,
        password: await bcrypt.hash("tYh&)Wm1g#@!Rk3S2K4", salt),
        role: role,
        roleName: "Full Admin",
        referralCode: vendorCode,
        referredBy: referredByUserId,
      });

      await UserPermissions.create({
        name: listPermission.toString(),
        userId: userCreate.id,
      });

      await RekeningVendor.create({
        balance: 0,
        vendorPaymentType: "default",
        userId: userCreate.id,
      });

      let dataSecret = {
        userId: userCreate.id,
        name: payloadUser.name,
        email: payloadUser.email,
        role: role,
      };

      const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);

      await Users.update(
        {
          accessToken: accessToken,
        },
        {
          where: {
            id: userCreate.id,
          },
        },
      );

      await CompanyInformation.create({
        userId: userCreate.id,
        email: payloadUser.email,
        vendorCode: vendorCode,
        whatsappNo: whatsappNo,
        status: 1,
      });

      return res.status(201).json({
        success: true,
        message: "Successfully created",
        accessToken,
        userId: userCreate.id,
      });
    }
  } catch (error) {
    if (userId) {
      await Users.destroy({
        where: {
          id: userId,
        },
      });
    }

    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (
      error["name"] === "SequelizeValidationError" ||
      error["name"] == "SequelizeUniqueConstraintError"
    ) {
      errorsAll = errorsAll.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );

      return res.status(400).json({
        success: false,
        message: error["name"],
        error: errorsAll,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const checkRegister = async (req, res) => {
  try {
    const { email, whatsappNo } = req.body;
    const errors = [];

    if (email) {
      const user = await Users.findOne({ where: { email } });
      if (user) {
        errors.push({ path: "email", message: "Email sudah terdaftar" });
      }
    }

    if (whatsappNo) {
      const company = await CompanyInformation.findOne({ where: { whatsappNo } });
      if (company) {
        errors.push({ path: "whatsappNo", message: "Nomor WhatsApp sudah terdaftar" });
      }
    }

    return res.json({
      success: errors.length === 0,
      message: errors.length > 0 ? errors[0].message : "Tersedia",
      errors,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Terjadi kesalahan",
    });
  }
};

export const LogOut = async (req, res) => {
  try {
    const userId = req["userChildId"] ? req["userChildId"] : req["userId"];
    if (userId) {
      await UserSubscribtion.destroy({
        where: {
          userId: Number(userId),
        },
      });
    }
    return res.json({
      success: true,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateImageProfile = async (req, res) => {
  try {
    // return res.json(req.files)
    const userId = Number(req.userChildId || req.userId || req.body.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        success: false,
        message: "User tidak valid",
      });
    }
    const cekImage = await Users.findOne({
      where: {
        id: userId,
      },
      raw: true,
      nest: true,
    });
    // return res.json(cekImage)
    if (cekImage?.imageProfile) {
      await deleteFromGallery(cekImage.imageProfile);
    }

    const imageProfile = req.files.imageProfile;
    const uploads = await uploadToGallery(
      imageProfile.tempFilePath,
      imageProfile.name,
      imageProfile.mimetype,
    );
    if (uploads.success) {
      await Users.update(
        {
          imageProfile: uploads.url,
        },
        {
          where: {
            id: userId,
          },
        },
      );
    }

    return res.json(uploads);
  } catch (error) {
    console.log(error, "ini error nya");
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getNotification = async (req, res) => {
  try {
    const { page = 1, pageSize = 5 } = req.query;
    const getUser = await Users.findByPk(req["userChildId"] || req.userId);
    const [countUnRead, getNotif] = await Promise.all([
      Notification.count({
        where: {
          userId: req["userChildId"] ? req.userChildId : req.userId,
          readAt: null,
        },
      }),
      Notification.findAndCountAll({
        where: {
          userId: req["userChildId"] ? req.userChildId : req.userId,
        },
        order: [["createdAt", "DESC"]],
        limit: Number(pageSize),
        offset: (Number(page) - 1) * Number(pageSize),
        raw: true,
        nest: true,
      }),
    ]);

    getNotif["totalUnRead"] = countUnRead;

    return res.json({
      success: true,
      data: getNotif,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const readNotification = async (req, res) => {
  try {
    const notifId = req.params.id;
    await Notification.update(
      {
        readAt: new Date(),
      },
      {
        where: {
          id: notifId,
        },
      },
    );

    return res.json({
      success: true,
      message: "Notifikasi berhasil di baca",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const readALlNotification = async (req, res) => {
  try {
    await Notification.update(
      {
        readAt: new Date(),
      },
      {
        where: {
          userId: req.userChildId ?? req.userId,
        },
      },
    );

    return res.json({
      success: true,
      message: "Notifikasi di tandai sebagai di baca",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deleteNotification = async (req, res) => {
  try {
    const notifId = req.params.id;
    await Notification.destroy({
      where: {
        id: notifId,
        userId: req["userChildId"] || req.userId,
      },
    });

    return res.json({
      success: true,
      message: "Notifikasi berhasil di hapus",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const refreshTokenData = async (req, res) => {
  try {
    let dataUser = {};
    const cekUsers = await Users.findOne({
      where: {
        id: req.userChildId || req.userId,
      },
    });
    console.log(req.userId, "lala");
    // return res.json(cekUsers)
    if (!cekUsers) {
      return res.status(401).json({
        success: false,
        message: "User tidak di temukan",
      });
    }

    let redirect = "member_dashboard";
    if (req.role === "member") {
      dataUser = await Member.findOne({
        attributes: [
          "customerCode",
          "hotspotId",
          "username",
          "password",
          "isolir",
          "status",
        ],
        where: {
          id: req.memberId,
        },
        include: {
          model: Users,
          attributes: ["name", "email", "role"],
        },
      });
    }

    if (req.role == "vendor") {
      redirect = "vendor_dashboard";
      // const routerSession = JSON.parse(decryptSession(req.headers['session']));
      dataUser = await CompanyInformation.findOne({
        attributes: [
          "id",
          "vendorCode",
          "name",
          "email",
          "whatsappNo",
          "vendorLogo",
          "userId",
          "address",
          "status",
          "shopDescription",
          "bannerImage",
          "timeZone",
          "layoutSettings",
          "slogan",
        ],
        where: {
          userId: req.userId,
        },
        include: {
          model: VendorAppSetting,
          required: false,
        },
        raw: true,
        nest: true,
      });
      const getUser = await Users.findOne({
        where: {
          id: req.userChildId ?? req.userId,
        },
        attributes: [
          "name",
          "email",
          "role",
          "roleName",
          "imageProfile",
          "id",
          "preferences",
          "referralCode",
        ],
        raw: true,
        nest: true,
      });

      // return res.json(dataUser)
      if (dataUser) {
        dataUser["user"] = getUser;
        const userPermissions = await UserPermissions.findOne({
          where: {
            userId: getUser.id,
          },
          attributes: [
            "name",
            "whatsappNo",
            "feeAmount",
            "mikrotikAccessList",
            "salaryType",
            "userId",
            "canSendWa",
          ],
          raw: true,
          nest: true,
        });

        if (getUser.roleName == "Penagih") {
          dataUser["user_permission"] = userPermissions;
        }

        dataUser["permission"] = userPermissions.name?.split(",");
        if (getUser.roleName !== "Full Admin") {
          dataUser["permission"] = dataUser["permission"]?.filter(
            (p) => p !== "user_management",
          );
        }
        const CekRekening = await RekeningVendor.findOne({
          where: {
            userId: req.userId,
          },
        });
        dataUser["vendorPaymentType"] = CekRekening?.["vendorPaymentType"];
        let tampungData = [];
        let dataPermission = dataPermissionLogin();

        let permission = userPermissions?.["name"]
          ? userPermissions.name?.split(",")
          : [];
        permission.forEach((item) => {
          if (dataPermission.includes(item)) {
            tampungData.push(item);
          }
        });

        if (getUser.roleName === "Penagih") {
          tampungData = ["collector_dashboard"];
        }

        if (tampungData.length == 0) {
          const parentUser = req.userChildId
            ? await Users.findByPk(req.userId, { attributes: ["role"] })
            : null;
          const hasIspPerm = permission.some((p) => listPermissionIsp.includes(p));
          if (hasIspPerm || parentUser?.role === "isp") {
            redirect = "dashboard";
          } else {
            return res.json({
              success: false,
              message: "Anda tidak memiliki izin untuk membuka halaman ini",
            });
          }
        } else {
          redirect = tampungData[0];
        }
      }

      if (!dataUser || !dataUser?.["name"]) {
        redirect = "register_step_one";
      } else {
        let getVendorSubscribe = await VendorSubscription.findOne({
          where: {
            userId: req.userId,
          },
        });
        if (getVendorSubscribe) {
          const getPackages = await Package.findOne({
            where: {
              id: getVendorSubscribe.packageId,
            },
          });

          if (dataUser) {
            dataUser["vendorTypePackage"] = getPackages.slug;
            dataUser["packageId"] = getPackages.id;
            dataUser = { ...dataUser, ...getVendorSubscribe.dataValues };
          }
        }
        if (!getVendorSubscribe) {
          redirect = "register_step_two";
        }
      }

      if (dataUser) {
        dataUser["isMainAccount"] = !req.userChildId;
      }
    }

    if (req.role == "isp") {
      redirect = "dashboard";
      dataUser = await CompanyInformation.findOne({
        attributes: [
          "id",
          "vendorCode",
          "name",
          "email",
          "whatsappNo",
          "vendorLogo",
          "userId",
          "address",
          "status",
          "timeZone",
          "slogan",
        ],
        where: {
          userId: req.userId,
        },
        raw: true,
        nest: true,
      });
      const getUser = await Users.findOne({
        where: {
          id: req.userChildId ?? req.userId,
        },
        attributes: [
          "name",
          "email",
          "role",
          "roleName",
          "imageProfile",
          "id",
          "preferences",
          "referralCode",
        ],
        raw: true,
        nest: true,
      });

      if (dataUser) {
        dataUser["user"] = getUser;
        const userPermissions = await UserPermissions.findOne({
          where: {
            userId: getUser.id,
          },
          attributes: [
            "name",
            "whatsappNo",
            "feeAmount",
            "userId",
            "canSendWa",
          ],
          raw: true,
          nest: true,
        });
        dataUser["permission"] = userPermissions?.name?.split(",") || [];
      }
    }

    if (req.role == "admin") {
      redirect = "admin_dashboard";
      dataUser = await Users.findOne({
        where: {
          id: req.userId,
        },
        attributes: [
          "id",
          "name",
          "email",
          "role",
          "roleName",
          "imageProfile",
          "preferences",
        ],
        include: [
          {
            model: UserPermissions,
          },
        ],
      });

      if (dataUser) {
        // Convert comma-separated permissions to array
        const permissionsArr = dataUser.user_permission?.name
          ? dataUser.user_permission.name.split(",")
          : [];
        
        // Add permissions to dataUser object for the frontend to consume
        dataUser = dataUser.toJSON();
        dataUser.permissions = permissionsArr;

        // Dynamic redirect for non-Super Admins
        if (dataUser.roleName !== "Super Admin" && !permissionsArr.includes("dashboard")) {
          const adminRouteMap = {
            'company_management': 'admin_company',
            'package_management': 'admin_package',
            'coa_management': 'chart_of_account_index',
            'snmp_oid': 'admin_snmp_oid_index',
            'payment_method': 'admin_payment_method_index',
            'whatsapp_bot': 'admin_communication_whatsapp',
            'broadcast': 'admin_communication_broadcast',
            'notifications': 'admin_communication_notifications',
            'announcement': 'admin_communication_announcement',
            'ai_instructions': 'admin_communication_ai_instructions',
            'financial_report': 'admin_financial',
            'payment_history': 'admin_history_payment',
            'withdrawal_requests': 'admin_request_withdraw',
            'voucher_shop': 'admin_voucher_online',
            'log_activity': 'admin_log_activity',
            'user_management': 'admin_user_management',
            'crm_management': 'crm_dashboard',
            'system_monitoring': 'admin_system_monitoring',
            'support_ticket': 'admin_support',
            'vpn_management': 'admin_server_vpn',
            'firewall_management': 'admin_server_firewall'
          };

          const firstAllowed = permissionsArr.find(p => adminRouteMap[p]);
          if (firstAllowed) {
            redirect = adminRouteMap[firstAllowed];
          }
        }
      }
    }
    // return res.json(dataUser)
    if (req.role == "member") {
      dataUser = await Users.findOne({
        where: {
          id: req.userId,
        },
        attributes: [
          "id",
          "name",
          "email",
          "role",
          "imageProfile",
          "preferences",
        ],
      });
      const getMember = await Member.findOne({
        where: {
          userId: dataUser.id,
        },
        include: [
          {
            model: VendorPackage,
            required: false,
          },
          {
            model: VendorRegion,
            as: "vendorRegion",
            required: false,
          },
        ],
      });

      dataUser.dataValues["member"] = getMember;

      const getVendor = await Vendor.findByPk(getMember.vendorId, {
        attributes: [
          "id",
          "name",
          "bannerImage",
          "vendorLogo",
          "userId",
          "companyInformationId",
        ],
      });

      if (getVendor) {
        dataUser.dataValues["vendor"] = await CompanyInformation.findOne({
          where: {
            userId: getVendor.userId,
          },
          include: {
            model: VendorAppSetting,
            required: false,
          },
        });
      }
    }

    if (req.role == "reseller") {
      redirect = "reseller_dashboard";
      dataUser = await Users.findOne({
        where: {
          id: req.userId,
        },
        attributes: [
          "id",
          "name",
          "email",
          "role",
          "imageProfile",
          "userId",
          "preferences",
          "referralCode",
        ],
      });

      dataUser.dataValues["permission"] = await UserPermissions.findOne({
        where: {
          userId: req.userId,
        },
        raw: true,
        nest: true,
      });

      dataUser.dataValues["vendor"] = await CompanyInformation.findOne({
        where: {
          userId: dataUser.userId,
        },
        attributes: [
          "id",
          "name",
          "vendorCode",
          "email",
          "whatsappNo",
          "vendorLogo",
          "address",
        ],
      });
    }

    const cekUser = await Users.findOne({
      where: {
        id: req.userChildId ?? req.userId,
      },
    });

    let parentRole = null;
    if (req.userChildId) {
      const parentUser = await Users.findByPk(req.userId, {
        attributes: ["role"],
      });
      parentRole = parentUser?.role || null;
    }

    if (cekUser) {
      if (!cekUser.verifiedAt) {
        redirect = "bussiness_form_otp";
      }
    }
    return res.json({
      success: true,
      redirect: redirect,
      role: req.role,
      parentRole: parentRole,
      users: dataUser,
      userId: req.userId,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const verifyOTp = async (req, res) => {
  try {
    const { valueOtp } = req.body;
    const getUser = await Users.findOne({
      where: {
        id: req.userChildId ?? req.userId,
      },
    });
    // return res.json(getUser)
    const getComopany = await CompanyInformation.findOne({
      where: {
        userId: getUser.userId || getUser.id,
      },
    });

    jwt.verify(
      getUser.verifyToken,
      process.env.ACCESS_TOKEN_SECRET,
      async (err, decoded) => {
        if (err) {
          if (err.name === "TokenExpiredError") {
            return res.json({
              success: false,
              message: "Token has expired",
            });
          } else {
            return res.json({
              success: false,
              message: "Token is invalid",
            });
          }
        } else {
          if (decoded.otp === valueOtp) {
            const vendorData = await Vendor.findOne({
              where: {
                userId: getUser.userId || getUser.id,
              },
            });

            const accessToken = jwt.sign(
              {
                userId: getUser.id,
                name: getUser.name,
                email: getUser.email,
                role: getUser.role,
                roleName: getUser.roleName,
                vendorId: vendorData?.id || null,
              },
              process.env.ACCESS_TOKEN_SECRET,
              { expiresIn: "14d" },
            );

            await Users.update(
              {
                verifiedAt: new Date(),
                verifyToken: null,
                accessToken: accessToken,
              },
              {
                where: {
                  id: getUser.id,
                },
              },
            );

            let redirect = "register_step_one";
            if (req.userChildId) {
              const getPermission = await UserPermissions.findOne({
                where: {
                  userId: getUser.id,
                },
              });
              redirect = "vendor_dashboard";
              let tampungData = [];
              let dataPermission = dataPermissionLogin();
              let permission = getPermission?.["name"]
                ? getPermission.name.split(",")
                : [];
              permission.forEach((item) => {
                if (dataPermission.includes(item)) {
                  tampungData.push(item);
                }
              });
              if (tampungData.length == 0) {
                return res.json({
                  success: false,
                  message: "Anda tidak memiliki izin untuk membuka halaman ini",
                });
              } else {
                redirect = tampungData[0];
              }
            } else {
              if (getComopany.name && getUser.role == "vendor") {
                redirect = "vendor_dashboard";
              }
            }

            if (getUser.role == "reseller") {
              redirect = "reseller_dashboard";
            }

            return res.json({
              success: true,
              redirect: redirect,
              accessToken: accessToken,
              message: "Verifikasi berhasil",
            });
          } else {
            return res.json({
              success: false,
              message: "Kode OTP salah",
            });
          }
        }
      },
    );
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const generateCodeOtp = async (req, res) => {
  try {
    let codeOTP = generateCodeOTP(4);
    const verifyToken = jwt.sign(
      { otp: codeOTP },
      process.env.ACCESS_TOKEN_SECRET,
      {
        expiresIn: "10m",
      },
    );

    const cekUsers = await Users.findOne({
      where: {
        id: req.userId,
      },
      raw: true,
      nest: true,
    });

    const transports = transporter(
      process.env.SMTP_HOST,
      process.env.SMTP_USERNAME,
      process.env.SMTP_PASSWORD,
      process.env.SMTP_PORT,
    );
    transports.sendMail({
      from: `PT. Industri Quality Internasional <${process.env.FROM_MAIL}>`,
      to: cekUsers.email,
      subject: "Verifikasi Data",
      context: {
        name: cekUsers.name || null,
        otp: codeOTP,
      },
      template: "verify_email",
    }).catch(err => console.error("Email error:", err));

    await Users.update(
      {
        verifyToken: verifyToken,
      },
      {
        where: {
          id: cekUsers.id,
        },
      },
    );

    // Kirim via WhatsApp
    const getCompany = await CompanyInformation.findOne({
      where: { userId: cekUsers.userId || cekUsers.id },
    });

    let whatsappNo = getCompany?.whatsappNo;
    if (!whatsappNo) {
      const getPermission = await UserPermissions.findOne({
        where: { userId: cekUsers.id },
      });
      whatsappNo = getPermission?.whatsappNo;
    }

    if (whatsappNo) {
      let target = [
        {
          number: whatsappNo,
          message: `Kode OTP PT. Industri Quality Internasional anda adalah : ${codeOTP}. JANGAN berikan kode ini ke siapapun termasuk pihak PT. Industri Quality Internasional.`,
          template: {
            name: "otp_isp",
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

    return res.json({
      success: true,
      message: "Kode OTP berhasil di kirim",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const ForgotPasswords = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.json({
        success: false,
        message: "Email wajib di isi",
      });
    }

    const cekEmail = await Users.findOne({
      where: {
        email: email,
      },
      raw: true,
      nest: true,
    });

    if (!cekEmail) {
      return res.json({
        success: false,
        message: "Email belum terdaftar",
      });
    }

    const codeOTP = generateCodeOTP(4);
    const verifyToken = jwt.sign(
      { otp: codeOTP },
      process.env.ACCESS_TOKEN_SECRET,
      {
        expiresIn: "10m",
      },
    );

    await Users.update(
      {
        verifyToken: verifyToken,
      },
      {
        where: {
          id: cekEmail.id,
        },
      },
    );

    const getCompany = await CompanyInformation.findOne({
      where: { userId: cekEmail.userId || cekEmail.id },
    });

    let whatsappNo = getCompany?.whatsappNo;
    if (!whatsappNo) {
      const getPermission = await UserPermissions.findOne({
        where: { userId: cekEmail.id },
      });
      whatsappNo = getPermission?.whatsappNo;
    }

    if (!whatsappNo) {
      return res.json({
        success: false,
        message: "Nomor WhatsApp tidak ditemukan untuk akun ini",
      });
    }

    const target = [
      {
        number: whatsappNo,
        message: `Kode OTP PT. Industri Quality Internasional anda adalah : ${codeOTP}. JANGAN berikan kode ini ke siapapun termasuk pihak PT. Industri Quality Internasional.`,
        template: {
          name: "otp_isp",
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

    const maskedPhone = whatsappNo.length > 4
      ? whatsappNo.slice(0, -4).replace(/./g, '*') + whatsappNo.slice(-4)
      : whatsappNo;

    return res.json({
      success: true,
      message: `Kode OTP berhasil di kirim ke WhatsApp anda.`,
      email: cekEmail.email,
      maskedPhone: maskedPhone,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const verifyForgotPasswordOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.json({
        success: false,
        message: "Email dan OTP wajib di isi",
      });
    }

    const cekEmail = await Users.findOne({
      where: { email },
      raw: true,
      nest: true,
    });

    if (!cekEmail) {
      return res.json({
        success: false,
        message: "Email belum terdaftar",
      });
    }

    if (!cekEmail.verifyToken) {
      return res.json({
        success: false,
        message: "Silakan request OTP terlebih dahulu",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(cekEmail.verifyToken, process.env.ACCESS_TOKEN_SECRET);
    } catch (err) {
      return res.json({
        success: false,
        message: "OTP sudah kadaluarsa, silakan request ulang",
      });
    }

    if (decoded.otp !== otp) {
      return res.json({
        success: false,
        message: "Kode OTP salah",
      });
    }

    const resetToken = jwt.sign(
      { email, userId: cekEmail.id },
      process.env.ACCESS_TOKEN_SECRET,
      { expiresIn: "10m" },
    );

    await Users.update(
      { resetToken, verifyToken: null },
      { where: { id: cekEmail.id } },
    );

    return res.json({
      success: true,
      message: "Verifikasi berhasil",
      resetToken,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const checkResetToken = async (req, res) => {
  try {
    const { resetToken } = req.body;
    const cekUsers = await Users.findOne({
      where: {
        resetToken: resetToken,
      },
    });

    if (!cekUsers) {
      return res.json({
        success: false,
        message: "Link ubah password sudah kadaluarsa",
      });
    }

    jwt.verify(
      resetToken,
      process.env.ACCESS_TOKEN_SECRET,
      async (err, decode) => {
        if (err) {
          return res.json({
            success: false,
            message: "Link ubah password sudah kadaluarsa",
          });
        } else {
          return res.json({
            success: true,
            message: "Link active",
          });
        }
      },
    );
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const ResetPasswords = async (req, res) => {
  try {
    let validator = [];
    const { newPassword, confirmPassword, resetToken } = req.body;

    if (!resetToken) {
      validator.push({
        path: "newPassword",
        message: "Token tidak di temukan",
      });
    }

    await jwt.verify(resetToken, process.env.ACCESS_TOKEN_SECRET);

    if (!newPassword) {
      validator.push({
        path: "newPassword",
        message: "Password wajib di isi",
      });
    }

    if (!confirmPassword) {
      validator.push({
        path: "confirmPassword",
        message: "Konfirmasi password wajib di isi",
      });
    }

    if (newPassword !== confirmPassword) {
      validator.push({
        path: "confirmPassword",
        message: "Konfirmasi password tidak sesuai",
      });
    }

    if (validator.length > 0) {
      return res.json({
        success: false,
        message: "Validasi Gagal",
        error: validator,
      });
    }

    const salt = await bcrypt.genSalt();
    const getUsers = await Users.findOne({
      where: {
        resetToken: resetToken,
      },
      raw: true,
      nest: true,
    });

    await Users.update(
      {
        resetToken: null,
        password: await bcrypt.hash(newPassword, salt),
      },
      {
        where: {
          id: getUsers.id,
        },
      },
    );

    return res.json({
      success: true,
      message: "Password berhasil di ubah.",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
