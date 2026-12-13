import Vendor from "../../models/Vendor.js";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import Users from "../../models/Users.js";
import jwt from "jsonwebtoken";
import PaymentMethod from "../../models/PaymentMethod.js";
import axios from "axios";
import Package from "../../models/Package.js";
import PackageList from "../../models/PackageList.js";
import {
  decryptData,
  encryptData,
  generateInvoiceID,
} from "../../helper/HelperAll.js";
import { setPaymentTripayBusiness, getTripayChannels as fetchTripayChannels } from "../../helper/paymentGetway.js";
import { transporter } from "../../config/Mailer.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import { DateTime } from "luxon";
import WhatsappClient from "../../helper/WhatsapClient.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import qs from "qs";
import UserPermissions from "../../models/UserPermissions.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";

dotenv.config();

export const getPaymentSetting = async (req, res) => {
  try {
    let Rekenings = await RekeningVendor.findOne({
      where: {
        userId: req.userId,
      },
    });

    Rekenings["keySaved"] = false;
    if (Rekenings && (Rekenings.key1 || Rekenings.key2)) {
      Rekenings["keySaved"] = true;
      Rekenings["key1"] = decryptData(Rekenings["key1"] ?? null);
      Rekenings["key2"] = decryptData(Rekenings["key2"] ?? null);
    }

    if (Rekenings && Rekenings.paymentMethodSelected) {
      try {
        Rekenings.paymentMethodSelected = JSON.parse(
          Rekenings.paymentMethodSelected,
        );
      } catch (e) {
        Rekenings.paymentMethodSelected = Rekenings.paymentMethodSelected
          ? Rekenings.paymentMethodSelected.split(",")
          : [];
      }
    } else if (Rekenings) {
      Rekenings.paymentMethodSelected = [];
    }

    // Default payment active (fallback jika field belum ada)
    Rekenings["defaultPaymentActive"] =
      Rekenings?.defaultPaymentActive !== false;

    return res.json({
      success: true,
      data: Rekenings,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updatePaymentSetting = async (req, res) => {
  try {
    const userId = req.userId;
    let {
      key1,
      key2,
      vendorPaymentType,
      customerAdminFee,
      feePolicy,
      paymentMethodSelected,
      transactionPin,
      isWaPaymentActive,
      manualPaymentConfig,
      defaultPaymentActive,
    } = req.body;

    // Cek paket user untuk fitur WhatsApp Payment
    const userSub = await VendorSubscription.findOne({
      where: { userId },
      include: Package,
    });

    const allowedPackages = ["pro", "business", "enterprise"];
    const isPackageAllowed = allowedPackages.includes(userSub?.package?.slug?.toLowerCase());
    if (!isPackageAllowed) {
      isWaPaymentActive = false; // Force false jika paket tidak diizinkan
    }

    let datacreate = {
      key1: encryptData(key1),
      key2: encryptData(key2),
      vendorPaymentType:
        vendorPaymentType === "none" || defaultPaymentActive === false
          ? null
          : typeof vendorPaymentType === "object"
            ? vendorPaymentType.value
            : vendorPaymentType,
      customerAdminFee: customerAdminFee,
      feePolicy: feePolicy,
      paymentMethodSelected: paymentMethodSelected
        ? JSON.stringify(paymentMethodSelected)
        : null,
      isWaPaymentActive: isWaPaymentActive,
      manualPaymentConfig: manualPaymentConfig,
      defaultPaymentActive: defaultPaymentActive !== false, // Default true jika tidak diisi
    };

    if (transactionPin) {
      if (!req.body.otp) {
        return res.status(400).json({
          success: false,
          message: "OTP wajib diisi untuk mengubah PIN transaksi",
        });
      }

      const user = await Users.findByPk(userId);
      if (!user?.verifyToken) {
        return res.status(400).json({
          success: false,
          message: "OTP tidak valid atau sudah kadaluarsa",
        });
      }

      try {
        const decoded = jwt.verify(
          user.verifyToken,
          process.env.ACCESS_TOKEN_SECRET,
        );
        if (decoded.otp !== req.body.otp) {
          return res.status(400).json({
            success: false,
            message: "Kode OTP salah",
          });
        }

        // Clear token after use
        await Users.update({ verifyToken: null }, { where: { id: userId } });
      } catch (err) {
        return res.status(400).json({
          success: false,
          message: "Kode OTP kadaluarsa, silakan kirim ulang",
        });
      }

      const salt = await bcrypt.genSalt(10);
      datacreate.transactionPin = await bcrypt.hash(
        transactionPin.toString(),
        salt,
      );
    }

    await RekeningVendor.update(datacreate, {
      where: {
        userId: userId,
      },
    });

    return res.json({
      success: true,
      message: "Data pembayaran berhasil di perbarui",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { oldPassword, newPassword, confirmPassword } = req.body;
    const salt = await bcrypt.genSalt();
    let validate = [];
    Object.keys(req.body).forEach((item) => {
      if (!req.body[item]) {
        validate.push({
          message: `${item == "oldPassword" ? "Password lama" : item == "newPassword" ? "Password baru" : item == "confirmPassword" ? "Konfirmasi password" : "Password"} wajib di isi`,
          path: item,
        });
      }
    });

    const cekUser = await Users.findOne({
      where: {
        id: req.userId,
      },
      raw: true,
      nest: true,
    });

    if (validate.length > 0) {
      return res.json({
        success: false,
        message: "SequelizeValidationError",
        error: validate,
      });
    }

    const compare = await bcrypt.compare(oldPassword, cekUser.password);
    if (!compare) {
      validate.push({
        message: `Password salah`,
        path: "oldPassword",
      });
    }

    if (newPassword !== confirmPassword) {
      validate.push({
        message: `Password tidak sama`,
        path: "newPassword",
      });
    }

    if (validate.length > 0) {
      return res.json({
        success: false,
        message: "SequelizeValidationError",
        error: validate,
      });
    }

    await Users.update(
      {
        password: await bcrypt.hash(newPassword, salt),
      },
      {
        where: {
          id: req.userId,
        },
      },
    );

    return res.json({
      success: true,
      message: "Password berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const getPaymentMethodList = async (req, res) => {
  try {
    const getVendorSubs = await VendorSubscription.findOne({
      where: {
        userId: req.userId,
      },
      include: {
        model: Package,
      },
    });

    if (!getVendorSubs) {
      return res.json({
        success: true,
        data: [],
      });
    }

    let listApi = getVendorSubs.listApiAcceptPayment.split(",");
    let data = await PaymentMethod.findAll({
      where: {
        paymentMethod: {
          [Op.in]: listApi,
        },
      },
    });

    data.forEach((item) => {
      if (!getVendorSubs.isPaymentCustom && item.paymentMethod != "default") {
        item.isActive = false;
      }
    });

    return res.json({
      success: true,
      data: data,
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

export const getPackageList = async (req, res) => {
  try {
    let dataPackage = await Package.findAll({
      include: [
        {
          model: PackageList,
        },
      ],
    });

    const mikrotiks = await VendorMikrotik.findOne({
      where: {
        userId: req.userId,
        isActive: true,
      },
    });

    const getVendorPackages = await VendorSubscription.findOne({
      where: {
        userId: req.userId,
      },
      include: [
        {
          model: Package,
        },
      ],
      raw: true,
      nest: true,
    });

    const getHistoryBusinessPayment = await BussinessHistoryPayment.findOne({
      where: {
        userId: req.userId,
        paymentType: "payment_package",
        status: "PENDING",
      },
      order: [["createdAt", "DESC"]],
      raw: true,
      nest: true,
    });

    let packageGet = null;
    if (getHistoryBusinessPayment) {
      let idPackage = JSON.parse(getHistoryBusinessPayment.payload);
      packageGet = await Package.findOne({
        where: {
          id: idPackage.packageId,
        },
        raw: true,
        nest: true,
      });
    }

    dataPackage.forEach((item, i) => {
      item.dataValues["loading"] = false;
      item.dataValues["isCurrent"] = item.id === getVendorPackages?.packageId;
      item.dataValues["isPayment"] = packageGet && packageGet.id === item.id;
      item.dataValues["statusPayment"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.status
        : null;
      item.dataValues["paymentUrl"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.paymentUrl
        : null;
      item.dataValues["paymentMethod"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.paymentMethod
        : null;
      item.dataValues["amount"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.amount
        : null;

      // Generate JWT for listener if it's manual
      let listenerToken = null;
      if (
        getHistoryBusinessPayment &&
        getHistoryBusinessPayment.paymentMethod?.startsWith("MANUAL_")
      ) {
        listenerToken = jwt.sign(
          {
            type: "package_purchase",
            userId: req.userId,
            invoiceId: getHistoryBusinessPayment.invoiceId,
          },
          process.env.ACCESS_TOKEN_SECRET,
        );
      }
      item.dataValues["listenerToken"] = listenerToken;

      item.dataValues["payload"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.payload
        : null;
      item.dataValues["tripay"] = getHistoryBusinessPayment?.payload
        ? JSON.parse(getHistoryBusinessPayment.payload).tripay
        : null;
      item.dataValues["confirmSent"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.confirmSent
        : false;
      item.dataValues["invoiceId"] = getHistoryBusinessPayment
        ? getHistoryBusinessPayment.invoiceId
        : null;
    });

    return res.json({
      success: true,
      data: dataPackage,
      getVendorPackages,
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

export const updatePackageVendor = async (req, res) => {
  try {
    const { packageId, paymentMethod } = req.body;
    const getVendor = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
      include: {
        model: Users,
      },
      raw: true,
      nest: true,
    });

    const cekUser = await Users.findOne({
      where: {
        id: req.userId,
      },
    });

    const getPackage = await Package.findOne({
      where: {
        id: packageId,
      },
    });

    if (!getPackage) {
      return res.json({
        success: false,
        message: "Paket tidak di temukan",
      });
    }

    const invoiceId = generateInvoiceID();
    let cekVendorSubscript = await VendorSubscription.findOne({
      where: {
        userId: req.userId,
      },
      raw: true,
      nest: true,
    });

    const tanggalSekarang = DateTime.now().setZone("Asia/Jakarta");

    if (parseFloat(getPackage.price) > 0) {
      if (getPackage && cekUser) {
        if (!cekVendorSubscript) {
          const getPackageLast = await Package.findOne({
            where: {
              slug: "free",
            },
          });
          cekVendorSubscript = await VendorSubscription.create({
            packageId: getPackageLast.id,
            userId: req.userId,
            startDate: tanggalSekarang.toFormat("yyyy-LL-dd"),
            endDate: tanggalSekarang.toFormat("yyyy-LL-dd"),
            status: "active",
            paymentStatus: "SUCCESS",
            maxCustomer: getPackageLast.maxCustomer,
            maxRouter: getPackageLast.maxRouter,
            maxSmtp: getPackageLast.maxSmtp,
            maxDevice: getPackageLast.maxDevice,
            accessRadius: getPackageLast.accessRadius,
            accessPushNotification: getPackageLast.accessPushNotification,
            autoSuspend: getPackageLast.autoSuspend,
            price: getPackageLast.price,
            isPaymentCustom: false,
            listApiAcceptPayment: "default,tripay",
          });
        }

        const getPaymentBefore = await BussinessHistoryPayment.findOne({
          where: {
            vendorSubcriptionId: cekVendorSubscript.id,
            userId: req.userId,
            paymentType: "payment_package",
            status: "PENDING",
          },
          order: [["createdAt", "DESC"]],
        });

        const selectedMethod = paymentMethod || "MANUAL_QRIS";

        if (getPaymentBefore) {
          // Cek apakah payment sebelumnya sudah expired
          let isExpired = false;
          let payloadData = null;
          try {
            payloadData =
              typeof getPaymentBefore.payload === "string"
                ? JSON.parse(getPaymentBefore.payload)
                : getPaymentBefore.payload;
            if (payloadData?.tripay?.expired_time) {
              const nowTimestamp = Math.floor(
                DateTime.now().setZone("Asia/Jakarta").toSeconds(),
              );
              isExpired = nowTimestamp >= payloadData.tripay.expired_time;
            }
          } catch (e) {
            // ignore parse error
          }

          // Cek apakah pending payment ini untuk package yang SAMA
          // Jika beda package, cancel yang lama dan buat baru
          const isSamePackage = payloadData?.packageId == packageId;

          if (!isExpired && isSamePackage) {
            // Jika method sama dan masih pending, lanjutkan yang lama
            if (getPaymentBefore.paymentMethod === selectedMethod) {
              let payload =
                typeof getPaymentBefore.payload === "string"
                  ? JSON.parse(getPaymentBefore.payload)
                  : getPaymentBefore.payload;

              if (selectedMethod.startsWith("MANUAL_")) {
                // Jika tagihan manual lama belum punya kode unik, generate sekarang
                if (!payload.uniqueCode) {
                  const uniqueCode = Math.floor(Math.random() * 900) + 100;
                  const finalAmount =
                    parseFloat(getPaymentBefore.amount) + uniqueCode;

                  payload.uniqueCode = uniqueCode;
                  payload.originalAmount = parseFloat(getPaymentBefore.amount);
                  payload.manualBank = {
                    bankName: "Seabank",
                    accountNumber: "901851439516",
                    accountHolder: "Ade Abdurahman",
                  };

                  await getPaymentBefore.update({
                    amount: finalAmount,
                    payload: JSON.stringify(payload),
                  });
                }

                return res.json({
                  success: true,
                  message: "Melanjutkan pembayaran manual",
                  data: {
                    isManual: true,
                    amount: getPaymentBefore.amount,
                    uniqueCode: payload.uniqueCode,
                    originalAmount: payload.originalAmount,
                    manualBank: payload.manualBank,
                    invoiceId: getPaymentBefore.invoiceId,
                    listenerToken: jwt.sign(
                      {
                        type: "package_purchase",
                        userId: req.userId,
                        invoiceId: getPaymentBefore.invoiceId,
                      },
                      process.env.ACCESS_TOKEN_SECRET,
                    ),
                  },
                });
              }

              if (getPaymentBefore.paymentUrl) {
                return res.json({
                  success: true,
                  message: "Melanjutkan pembayaran",
                  data: {
                    link_url: getPaymentBefore.paymentUrl.replace(
                      "https://",
                      "",
                    ),
                    link_id: getPaymentBefore.paymentId,
                    status: getPaymentBefore.status,
                    invoiceId: getPaymentBefore.invoiceId,
                    tripay: payload.tripay,
                  },
                });
              }
            }
          }

          // Expired atau ganti method → cancel dan buat baru
          await getPaymentBefore.update({ status: "FAILED" });
        }

        let paymentTitle = "Pembelian Paket";
        if (
          cekVendorSubscript &&
          cekVendorSubscript.packageId === getPackage.id
        ) {
          paymentTitle = "Perpanjang Paket";
        }

        const getPaymentList = await BussinessHistoryPayment.create({
          title: paymentTitle,
          invoiceId: invoiceId,
          paymentType: "payment_package",
          paymentMethod: selectedMethod,
          amount: parseFloat(getPackage.price),
          status: "PENDING",
          userId: req.userId,
          payload: JSON.stringify({
            userId: req.userId,
            packageId: getPackage.id,
          }),
          vendorSubcriptionId: cekVendorSubscript.id,
        });

        let responsePayment = { success: false };
        if (selectedMethod.startsWith("MANUAL_")) {
          // Logika Pembayaran Manual
          const uniqueCode = Math.floor(Math.random() * 900) + 100;
          const finalAmount = parseFloat(getPackage.price) + uniqueCode;

          await getPaymentList.update({
            amount: finalAmount,
            paymentMethod: selectedMethod,
            payload: JSON.stringify({
              ...JSON.parse(getPaymentList.payload || "{}"),
              uniqueCode: uniqueCode,
              originalAmount: parseFloat(getPackage.price),
              manualBank: {
                bankName: "Seabank",
                accountNumber: "901851439516",
                accountHolder: "Ade Abdurahman",
              },
            }),
          });

          const listenerToken = jwt.sign(
            {
              type: "package_purchase",
              userId: req.userId,
              invoiceId: getPaymentList.invoiceId,
            },
            process.env.ACCESS_TOKEN_SECRET,
          );

          responsePayment = {
            success: true,
            data: {
              isManual: true,
              amount: finalAmount,
              uniqueCode: uniqueCode,
              originalAmount: parseFloat(getPackage.price),
              manualBank: {
                bankName: "Seabank",
                accountNumber: "901851439516",
                accountHolder: "Ade Abdurahman",
              },
              invoiceId: getPaymentList.invoiceId,
              listenerToken: listenerToken,
            },
            message:
              "Pesanan paket berhasil dibuat, silakan lakukan pembayaran manual",
          };
        } else {
          const result = await setPaymentTripayBusiness({
            user: cekUser,
            amount: getPackage.price,
            history: getPaymentList,
            paymentMethod: selectedMethod,
            title: getPaymentList.title,
          });

          if (result.success) {
            responsePayment = {
              success: true,
              data: {
                link_url: result.paymentUrl.replace("https://", ""),
                link_id: getPaymentList.paymentId,
                tripay: result.data,
                invoiceId: getPaymentList.invoiceId,
              },
              message: "Instruksi pembayaran berhasil dibuat",
            };
          } else {
            return res.json({ success: false, message: result.message });
          }
        }

        // Email Notification
        try {
          const transports = transporter(
            process.env.SMTP_HOST,
            process.env.SMTP_USERNAME,
            process.env.SMTP_PASSWORD,
            process.env.SMTP_PORT,
          );
          transports.sendMail({
            from: `PT. Industri Quality Internasional <${process.env.FROM_MAIL}>`,
            to: getVendor.user.email,
            subject: "Menunggu Pembayaran Paket Anda",
            bcc: "noreplay@billing.mybridge.co.id",
            context: {
              title: `${paymentTitle} ${getPackage.name}`,
              text: `Terima kasih telah memilih layanan kami! Kami ingin mengingatkan Anda bahwa paket yang Anda pilih masih menunggu pembayaran.`,
              textBottom:
                "Untuk menyelesaikan pembayaran dan mengaktifkan paket Anda, silakan klik tombol di bawah ini:",
              invoiceId: getPaymentList.invoiceId,
              name: getVendor.name,
              harga: new Intl.NumberFormat("id-ID", {
                style: "currency",
                currency: "IDR",
                maximumFractionDigits: 0,
              }).format(getPaymentList.amount),
              tanggal: new Intl.DateTimeFormat("id-ID", {
                day: "numeric",
                month: "long",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date()),
              paket: getPackage.name,
              status: "PENDING",
              paymentUrl: getPaymentList.paymentUrl,
            },
            template: "notif_pay_to_users",
          }).catch(err => console.error("Email error:", err));
        } catch (e) {
          console.log("Email error:", e);
        }

        return res.json({
          ...responsePayment,
          redirect: cekUser.imageProfile
            ? "vendor_dashboard"
            : "register_step_tree",
        });
      } else {
        return res.json({ success: false, message: "Paket tidak di temukan" });
      }
    } else {
      // Free Package logic
      if (!cekVendorSubscript) {
        await VendorSubscription.create({
          packageId: getPackage.id,
          userId: req.userId,
          startDate: tanggalSekarang.toFormat("yyyy-LL-dd"),
          endDate: tanggalSekarang.plus({ days: 30 }).toFormat("yyyy-LL-dd"),
          status: "active",
          paymentStatus: "SUCCESS",
          maxCustomer: getPackage.maxCustomer,
          maxDevice: getPackage.maxDevice,
          maxRouter: getPackage.maxRouter,
          accessRadius: getPackage.accessRadius,
          autoSuspend: getPackage.autoSuspend,
          maxSmtp: getPackage.maxSmtp,
          price: getPackage.price,
          listApiAcceptPayment: "default,tripay",
          isPaymentCustom: false,
        });
      }
      return res.json({
        success: true,
        message: "Paket berhasil di pilih",
        redirect: cekUser.imageProfile
          ? "vendor_dashboard"
          : "register_step_tree",
      });
    }
  } catch (error) {
    console.log(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({ success: false, message: error.toString() });
  }
};

export const getBankAccount = async (req, res) => {
  try {
    const bank = await RekeningVendor.findOne({
      where: {
        userId: req.userId,
      },
    });

    return res.json({
      success: true,
      data: {
        bankName: bank?.bank || "",
        accountNumber: bank?.accountNumber || "",
        accountName: bank?.name || "",
      },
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

export const getBufferLogo = async (req, res) => {
  try {
    const vendor = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (!vendor) {
      return res.json({
        success: true,
        data: null,
      });
    }

    const defaultImageUrl =
      vendor.vendorLogo ?? `${process.env.HOST_FRONTEND}/img/logo.png`;
    if (vendor.vendorLogo) {
      const response = await fetch(defaultImageUrl);
      if (!response.ok) {
        throw new Error("Failed to fetch default image");
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const base64Image = buffer.toString("base64");
      const dataUrl = `data:image/png;base64,${base64Image}`;
      return res.json({
        success: true,
        data: dataUrl,
      });
    } else {
      return res.json({
        success: true,
        data: null,
      });
    }
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updatePermissionVendor = async (req, res) => {
  try {
    const getListPermission = await UserPermissions.findAll({
      include: {
        model: Users,
        where: {
          role: "vendor",
          userId: null,
        },
      },
    });

    await UserPermissions.update(
      {
        name: listPermission.toString(),
      },
      {
        where: {
          id: {
            [Op.in]: getListPermission.map((item) => item.id),
          },
        },
      },
    );

    return res.json({
      success: true,
      data: getListPermission.map((item) => item.id),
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

export const deleteAccount = async (req, res) => {
  try {
    await Users.destroy({
      where: {
        id: req.userId,
      },
    });

    return res.json({
      success: true,
      message: "Akun berhasil di hapus",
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

const listPermission = [
  "vendor_dashboard",

  "vendor_customer_index",
  "vendor_customer_create",
  "vendor_customer_update",
  "vendor_customer_delete",

  "user_management",

  "vendor_history_payment",
  "approve_history_payment",

  "whatsapp_bot_index",
  "whatsapp_bot_create",
  "whatsapp_bot_update",
  "whatsapp_bot_delete",

  "vendor_package_index",
  "vendor_package_create",
  "vendor_package_update",
  "vendor_package_delete",

  "vendor_package_hotspot",
  "vendor_package_hotspot_create",
  "vendor_package_hotspot_update",
  "vendor_package_hotspot_delete",

  "vendor_smtp_index",
  "vendor_smtp_create",
  "vendor_smtp_update",
  "vendor_smtp_delete",

  "vendor_coa_index",
  "vendor_coa_create",
  "vendor_coa_update",
  "vendor_coa_delete",

  "whatsapp_config_index",
  "whatsapp_config_create",
  "whatsapp_config_update",
  "whatsapp_config_delete",

  "vendor_odp_index",
  "vendor_odp_create",
  "vendor_odp_update",
  "vendor_odp_delete",

  "vendor_router_index",
  "vendor_router_create",
  "vendor_router_update",
  "vendor_router_delete",

  "vendor_mikrotik_log_index",

  "vendor_voucher_index",
  "vendor_voucher_create",
  "vendor_voucher_update",
  "vendor_voucher_delete",
  "voucher_transaction",
  "approve_payment_voucher",

  "voucher_reseller_index",
  "voucher_reseller_create",
  "voucher_reseller_update",
  "voucher_reseller_delete",
  "voucher_reseller_transaction",
  "voucher_reseller_approve_transaction",

  "setting_payment_index",
  "setting_payment_update",

  "setting_billing_index",
  "setting_billing_update",

  "setting_package_index",
  "setting_package_update",

  "vendor_radius_index",
  "vendor_radius_update",

  "vendor_acs_index",
  "vendor_acs_create",
  "vendor_acs_update",
  "vendor_acs_delete",

  "vendor_task_manajement_index",
  "vendor_task_manajement_create",
  "vendor_task_manajement_update",
  "vendor_task_manajement_delete",

  "vendor_journal_index",
  "vendor_journal_create",
  "vendor_journal_update",
  "vendor_journal_delete",

  "vendor_finance_index",
];

export const getUserPreferences = async (req, res) => {
  try {
    const user = await Users.findByPk(req.userChildId || req.userId, {
      attributes: ["preferences"],
    });

    return res.json({
      success: true,
      data: formattedTransactions,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

const FEE_POLICIES = ["full", "subsidi", "free"];

const parseSelectedMethods = (value) => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return String(value).split(",").filter(Boolean);
  }
};

const resolveTripayApiKey = async (req) => {
  if (req.role === "isp") {
    const own = await RekeningVendor.findOne({ where: { userId: req.userId } });
    return own?.key1 ? decryptData(own.key1) : null;
  }

  const ispUsers = await Users.findAll({ where: { role: "isp" }, attributes: ["id"], raw: true });
  const ids = ispUsers.map((u) => u.id);
  if (!ids.length) return null;

  const owner = await RekeningVendor.findOne({
    where: { userId: { [Op.in]: ids }, key1: { [Op.ne]: null } },
    order: [["updatedAt", "DESC"]],
  });
  return owner?.key1 ? decryptData(owner.key1) : null;
};

export const getPaymentSettings = async (req, res) => {
  try {
    const isIsp = req.role === "isp";
    const rekening = await RekeningVendor.findOne({ where: { userId: req.userId } });
    const tripayReady = !!(await resolveTripayApiKey(req));

    return res.json({
      success: true,
      data: {
        role: isIsp ? "isp" : "mitra",
        feePolicy: FEE_POLICIES.includes(rekening?.feePolicy) ? rekening.feePolicy : "full",
        customerAdminFee: rekening?.customerAdminFee || 0,
        paymentMethodSelected: parseSelectedMethods(rekening?.paymentMethodSelected),
        bankName: rekening?.bank || "",
        accountNumber: rekening?.accountNumber || "",
        accountName: rekening?.name || "",
        merchantCode: rekening?.tripayMerchantCode || "",
        keySaved: !!(rekening?.key1),
        tripayReady,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const updatePaymentSettings = async (req, res) => {
  try {
    const isIsp = req.role === "isp";
    const { apiKey, privateKey, merchantCode, feePolicy, customerAdminFee, paymentMethodSelected } = req.body;

    const updates = {};

    if (feePolicy !== undefined) {
      const policy = FEE_POLICIES.includes(feePolicy) ? feePolicy : "full";
      updates.feePolicy = policy;
      updates.customerAdminFee = policy === "subsidi" ? Number(customerAdminFee) || 0 : 0;
    }

    if (Array.isArray(paymentMethodSelected)) {
      updates.paymentMethodSelected = JSON.stringify(paymentMethodSelected);
    }

    if (isIsp) {
      if (apiKey) updates.key1 = encryptData(apiKey);
      if (privateKey) updates.key2 = encryptData(privateKey);
      if (merchantCode !== undefined) updates.tripayMerchantCode = merchantCode || null;
    }

    if (!Object.keys(updates).length) {
      return res.json({ success: true, message: "Tidak ada perubahan" });
    }

    const existing = await RekeningVendor.findOne({ where: { userId: req.userId } });
    if (existing) {
      await existing.update(updates);
    } else {
      await RekeningVendor.create(
        {
          userId: req.userId,
          vendorPaymentType: "tripay",
          name: "-",
          bank: "-",
          accountNumber: "-",
          ...updates,
        },
        { validate: false },
      );
    }

    return res.json({ success: true, message: "Pengaturan pembayaran berhasil diperbarui" });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getTripayChannels = async (req, res) => {
  try {
    const apiKey = await resolveTripayApiKey(req);
    if (!apiKey) {
      return res.json({ success: false, message: "API Key Tripay belum diatur.", data: {} });
    }

    const result = await fetchTripayChannels(apiKey);
    if (!result.success) {
      return res.json({ success: false, message: result.message, data: {} });
    }

    const grouped = {};
    result.data.forEach((channel) => {
      const group = channel.group || "Lainnya";
      if (!grouped[group]) grouped[group] = [];
      grouped[group].push({
        code: channel.code,
        name: channel.name,
        type: channel.type,
        icon_url: channel.icon_url,
        active: channel.active,
      });
    });

    return res.json({ success: true, data: grouped });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString(), data: {} });
  }
};

export const saveBankAccount = async (req, res) => {
  try {
    const { bankName, accountNumber, accountName } = req.body;
    const errors = [];
    if (!bankName) errors.push({ message: "Nama bank wajib di isi", path: "bankName" });
    if (!accountNumber) errors.push({ message: "Nomor rekening wajib di isi", path: "accountNumber" });
    if (!accountName) errors.push({ message: "Nama pemilik rekening wajib di isi", path: "accountName" });
    if (errors.length) {
      return res.status(400).json({ success: false, message: "SequelizeValidationError", error: errors });
    }

    const updates = { bank: bankName, accountNumber, name: accountName };
    const existing = await RekeningVendor.findOne({ where: { userId: req.userId } });
    if (existing) {
      await existing.update(updates, { validate: false });
    } else {
      await RekeningVendor.create(
        { userId: req.userId, vendorPaymentType: "tripay", ...updates },
        { validate: false },
      );
    }

    return res.json({ success: true, message: "Rekening berhasil disimpan" });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const uploadQrisImage = async (req, res) => {
  try {
    if (!req.files || !req.files.qrisImage) {
      return res.status(400).json({
        success: false,
        message: "Tidak ada file yang diunggah",
      });
    }

    const file = req.files.qrisImage;
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.mimetype)) {
      return res.status(400).json({
        success: false,
        message: "Format file tidak didukung. Gunakan JPG, PNG, atau WebP",
      });
    }

    const maxSize = 2 * 1024 * 1024;
    if (file.size > maxSize) {
      return res.status(400).json({
        success: false,
        message: "Ukuran file terlalu besar. Maksimal 2MB",
      });
    }

    const upload = await uploadToGallery(file.tempFilePath, file.name, file.mimetype);

    if (upload.success) {
      return res.json({
        success: true,
        url: upload.url,
        message: "QRIS berhasil diunggah",
      });
    } else {
      return res.status(500).json({
        success: false,
        message: "Gagal mengunggah QRIS",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const confirmPaid = async (req, res) => {
  try {
    const { invoiceId, amount, type } = req.body;
    const user = req.user;
   
    if (!invoiceId || !amount) {
      return res.status(400).json({ success: false, message: "Invoice ID dan amount diperlukan" });
    }

    const payment = await BussinessHistoryPayment.findOne({
      where: { invoiceId, status: "PENDING" },
    });

    if (!payment) {
      return res.status(404).json({ success: false, message: "Pembayaran tidak ditemukan atau sudah diproses" });
    }

    const getCompany = await CompanyInformation.findOne({
      where: { userId: payment.userId },
    });

    const vendorName = getCompany?.name ?? "-";
    // return res.json(vendorName);
    const typeLabels = {
      payment_package: "Pembelian Paket",
      balance_topup: "Topup Saldo",
      whatsapp_topup: "Topup WA",
    };
    const typeLabel = typeLabels[type] || type || "Pembayaran";

    const message = `*Konfirmasi Pembayaran*\nInvoice: ${invoiceId}\nNominal: Rp ${Number(amount).toLocaleString("id-ID")}\nNama: ${vendorName}\nType: ${typeLabel}`;

    console.log("[confirmPaid] Sending WA template to 6281387912298");

    const targetNumber = "6281387912298";
    const phoneNumberId = process.env.PHONE_NUMBER_ID;
    const accessToken = process.env.ACCESS_TOKEN_WA;

    let waResult = { success: false, message: "Unknown error" };
    try {
      const sanitizedBody = message.replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-";
      const response = await axios.post(
        `https://graph.facebook.com/v22.0/${phoneNumberId}/messages`,
        {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: targetNumber,
          type: "template",
          template: {
            name: "penagihan",
            language: { code: "id" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: sanitizedBody },
                ],
              },
            ],
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          timeout: 30000,
        }
      );

      if (response.data?.messages) {
        waResult = { success: true, message: "Message sent successfully" };
      } else {
        waResult = { success: false, message: response.data?.error?.message || "Failed" };
      }
    } catch (waError) {
      console.error("[confirmPaid] WA API error:", waError.response?.data || waError.message);
      waResult = { success: false, message: waError.response?.data?.error?.message || waError.message };
    }

    console.log("[confirmPaid] WA result:", JSON.stringify(waResult));

    await payment.update({ confirmSent: true });

    if (!waResult?.success) {
      console.error("[confirmPaid] WA send failed:", waResult?.message);
      return res.json({ success: true, message: "Konfirmasi pembayaran tersimpan, namun gagal mengirim WhatsApp. Silakan hubungi admin." });
    }

    return res.json({ success: true, message: "Konfirmasi pembayaran berhasil dikirim" });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const updatePreferences = async (req, res) => {
  try {
    const { preferences } = req.body;

    await Users.update(
      {
        preferences,
      },
      {
        where: {
          id: req.userChildId || req.userId,
        },
      },
    );
    return res.json({
      success: true,
      message: "Preferensi berhasil diperbarui",
      data: preferences,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const createBalanceTopup = async (req, res) => {
  try {
    const { amount, paymentMethod } = req.body;
    const selectedMethod = paymentMethod || "MANUAL_QRIS";

    if (!amount || amount < 1000) {
      return res.status(400).json({
        success: false,
        message: "Minimal topup Rp 1.000",
      });
    }

    const userId = req.userId;
    const user = await Users.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    const invoiceId = `TOPUP-${DateTime.now().toFormat("yyyyMMddHHmmss")}-${userId}`;

    if (selectedMethod.startsWith("MANUAL_")) {
      const uniqueCode = Math.floor(Math.random() * 900) + 100;
      const finalAmount = parseFloat(amount) + uniqueCode;

      const history = await BussinessHistoryPayment.create({
        userId: userId,
        paymentType: "balance_topup",
        paymentMethod: selectedMethod,
        invoiceId: invoiceId,
        amount: finalAmount,
        status: "PENDING",
        payload: JSON.stringify({
          uniqueCode: uniqueCode,
          originalAmount: parseFloat(amount),
          manualBank: {
            bankName: "Seabank",
            accountNumber: "901851439516",
            accountHolder: "Ade Abdurahman",
          },
        }),
      });

      const listenerToken = jwt.sign(
        {
          type: "balance_topup",
          userId: userId,
          invoiceId: invoiceId,
        },
        process.env.ACCESS_TOKEN_SECRET,
      );

      return res.json({
        success: true,
        data: {
          isManual: true,
          amount: finalAmount,
          uniqueCode: uniqueCode,
          originalAmount: parseFloat(amount),
          manualBank: {
            bankName: "Seabank",
            accountNumber: "901851439516",
            accountHolder: "Ade Abdurahman",
          },
          listenerToken: listenerToken,
        },
        message: "Tagihan topup berhasil dibuat, silakan lakukan pembayaran manual",
      });
    }

    // Create history record first for setPaymentTripayBusiness
    const history = await BussinessHistoryPayment.create({
      userId: userId,
      paymentType: "balance_topup",
      invoiceId: invoiceId,
      amount: parseFloat(amount),
      status: "PENDING",
    });

    const tripayData = await setPaymentTripayBusiness({
      user: user,
      amount: parseFloat(amount),
      history: history,
      paymentMethod: selectedMethod,
      title: "Topup Saldo Manual Payment",
    });

    if (tripayData.success) {
      return res.json({
        success: true,
        data: {
          tripay: tripayData.data,
        },
        message: "Topup berhasil dibuat",
      });
    } else {
      // Delete history if tripay failed
      await BussinessHistoryPayment.destroy({ where: { id: history.id } });
      return res.status(400).json({
        success: false,
        message: tripayData.message || "Gagal membuat topup",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getTopupTransactions = async (req, res) => {
  try {
    const userId = req.userId;
    const { limit = 50 } = req.query;

    const transactions = await BussinessHistoryPayment.findAll({
      where: {
        userId: userId,
        paymentType: "balance_topup",
      },
      order: [["createdAt", "DESC"]],
      limit: parseInt(limit),
    });

    const formattedTransactions = transactions.map((trx) => {
      let payloadData = {};
      try {
        payloadData = trx.payload ? JSON.parse(trx.payload) : {};
      } catch (e) {}

      const tripayData = payloadData.tripay || {};
      const originalAmount = payloadData.originalAmount || trx.amount;

      return {
        id: trx.id,
        invoiceId: trx.invoiceId,
        customerName: "Topup Saldo",
        amount: trx.amount,
        originalAmount: originalAmount,
        fee: payloadData.gatewayFee || 0,
        status: trx.status,
        createdAt: trx.createdAt,
        reference: trx.paymentId,
        qr_url: tripayData.qr_url || null,
        pay_code: tripayData.pay_code || null,
        checkout_url: tripayData.checkout_url || null,
        instructions: tripayData.instructions || null,
        expired_time: tripayData.expired_time || null,
      };
    });

    return res.json({
      success: true,
      data: formattedTransactions,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getDeductionTransactions = async (req, res) => {
  try {
    const userId = req.userId;
    const { limit = 50 } = req.query;

    const transactions = await BussinessHistoryPayment.findAll({
      where: {
        userId: userId,
        paymentType: "balance_deduction",
      },
      order: [["createdAt", "DESC"]],
      limit: parseInt(limit),
    });

    const formattedTransactions = transactions.map((trx) => {
      let payloadData = {};
      try {
        payloadData = trx.payload ? JSON.parse(trx.payload) : {};
      } catch (e) {}

      return {
        id: trx.id,
        invoiceId: trx.invoiceId,
        amount: trx.amount,
        status: trx.status,
        createdAt: trx.createdAt,
        sourceInvoiceId: payloadData.sourceInvoiceId || null,
        memberName: payloadData.memberName || "Pelanggan",
        paymentMethod: payloadData.paymentMethod || "-",
      };
    });

    return res.json({
      success: true,
      data: formattedTransactions,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};
