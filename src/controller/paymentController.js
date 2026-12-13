import HistoryPayment from "../models/HistoryPayment.js";
import { Op } from "sequelize";
import db from "../config/database.js";
import { RouterOSAPI } from "node-routeros";
import {
  createJournalData,
  decryptData,
  createJournalPaymentSubs,
  encryptData,
  formatUptime,
  isolateCustomer,
  createJournalPaymentVoucher,
  getLastDateOfCurrentMonth,
} from "../helper/HelperAll.js";
import { transporter } from "../config/Mailer.js";
import {
  setExpiresDatePlif,
  parseTypePaymentStatus,
  sendNotification,
  parsePaymentId,
  formatPaymentSuccessMessage,
  createPlatformFeeJournal,
} from "../helper/HelperAll.js";
import dotenv from "dotenv";
import axios from "axios";
import Vendor from "../models/Vendor.js";
import Package from "../models/Package.js";
import Users from "../models/Users.js";
import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";
import VendorSubscription from "../models/VendorSubscription.js";
import { DateTime } from "luxon";
import * as Sentry from "@sentry/node";
import Member from "../models/Member.js";
import jwt from "jsonwebtoken";
import VendorSmtp from "../models/VendorSmtp.js";
import VendorBilling from "../models/VendorBilling.js";
import LogActivity from "../models/LogActivity.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import VendorVoucher from "../models/VendorVoucher.js";
import qs from "qs";
import RekeningVendor from "../models/RekeningVendor.js";
import VoucherGenerator from "../models/VoucherGenerator.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import { sendNotifUser } from "../helper/WebPush.js";
import WhatsappModule from "../models/WhatsappModule.js";
import CompanyInformation from "../models/CompanyInformation.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import SocketIo from "../helper/Socket-io.js";
import Notification from "../models/Notification.js";
import WhatsappBalanceHistory from "../models/WhatsappBalanceHistory.js";
import VendorRegion from "../models/VendorRegion.js";
import VendorOdp from "../models/vendorOdp.js";
import VendorPackage from "../models/VendorPackage.js";
import DiscountMasters from "../models/DiscountMasters.js";
import {
  setPaymentStepDirectApi,
  setPaymentTripay,
  resolveTripayCredentials,
  tripayApiBase,
} from "../helper/paymentGetway.js";

dotenv.config();


export const listHistoryPayment = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "", payment_id = "" } = req.query;

    let whereCondition = {};
    if (search) {
      whereCondition = {
        [Op.or]: {
          name: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (payment_id) {
      whereCondition["paymentId"] = payment_id;
    }

    // return res.json(whereCondition)

    const history = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      limit: parseInt(pageSize),
      offset: (parseInt(page) - 1) * parseInt(pageSize),
    });

    return res.json({
      success: true,
      message: "Success",
      data: history,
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

export const receiveNotif = async (req, res) => {
  const { params, from } = req.query;
  let request = req.body;

  // Jika data dibungkus dalam objek 'data' (biasa terjadi saat test manual/respons API)
  if (request.success && request.data) {
    request = request.data;
  }

  try {
    let businessType = ["payment_package", "whatsapp_topup", "balance_topup"];
    let parseDataPayment = parsePaymentId(from, request);
    // return res.json(parseDataPayment)
    if (!parseDataPayment.success) {
      return res.json({
        success: false,
        message: parseDataPayment.message,
      });
    }
    console.log(request, "ini request webhook");
    let vendors = {};
    let responseStatus = parseTypePaymentStatus(from, request);
    if (params !== "7h3W0rLd1nY0urH4n") {
      vendors = await CompanyInformation.findOne({
        where: {
          vendorCode: params,
        },
      });
      // return res.json(vendors)
      if (Object.keys(vendors).length > 0) {
        await LogActivity.create({
          title: `Notif Payment dari ${vendors.name}`,
          method: "POST",
          payload: JSON.stringify(req.body),
          icon: "pi pi-wallet",
          severity: "success",
          message: `Pembayaran ${responseStatus} dari ${parseDataPayment.invoiceId}`,
          action: "payment_notif",
        });
      } else {
        await LogActivity.create({
          title: `Pembayaran Ilegal`,
          method: "POST",
          payload: JSON.stringify(req.body),
          icon: "pi pi-wallet",
          severity: "error",
          message: `Pembayaran ilegal tidak di izinkan`,
          action: "payment_ilegal",
        });

        return res.json({
          success: false,
          message: "Pembayaran ilegal tidak di izinkan",
        });
      }
    }

    if (params === "7h3W0rLd1nY0urH4n") {
      await LogActivity.create({
        title: `Notif Payment`,
        method: "POST",
        payload: JSON.stringify(req.body),
        icon: "pi pi-wallet",
        severity: "success",
        message: `Pembayaran ${responseStatus} dari ${parseDataPayment.invoiceId}`,
        action: "payment_notif",
      });
    }

    if (!params) {
      return res.status(401).json({
        success: false,
        message: "Forbidden",
      });
    }

    const dataValidate = {
      status: responseStatus,
      paymentId: parseDataPayment.paymentId,
      invoiceId: parseDataPayment.invoiceId,
      body: parseDataPayment.body,
      vendor: vendors,
      from: from,
    };
    // return res.json(dataValidate)
    const validate = await velidatePayment(dataValidate);
    console.log(validate, "ini dia");
    // return res.json(validate)
    if (responseStatus !== null && validate.success) {
      if (businessType.includes(parseDataPayment.type)) {
        let getPaymentList = await BussinessHistoryPayment.findOne({
          where: {
            paymentId: parseDataPayment.paymentId,
          },
          include: [
            {
              model: Users,
              include: {
                model: Vendor,
              },
            },
            {
              model: VendorSubscription,
              include: [
                {
                  model: Package,
                },
              ],
            },
          ],
          raw: true,
          nest: true,
        });

        // return res.json(getPaymentList)

        if (
          responseStatus == "SUCCESS" &&
          getPaymentList?.["status"] !== "SUCCESS"
        ) {
          await BussinessHistoryPayment.update(
            {
              status: responseStatus,
              paymentMethod: parseDataPayment.paymentMethod ?? null,
            },
            {
              where: {
                id: getPaymentList.id,
              },
            },
          );

          if (parseDataPayment.type === "payment_package") {
            await setPayPackage(
              getPaymentList,
              responseStatus,
              parseDataPayment.paymentMethod,
            );
          }

          // ✅ WhatsApp Top-Up: tambahkan saldo & catat riwayat
          if (parseDataPayment.type === "whatsapp_topup") {
            // Ambil company_information & originalAmount dari payload
            let companyId = null;
            let originalAmount = null;
            try {
              const rawPayload =
                typeof getPaymentList.payload === "string"
                  ? JSON.parse(getPaymentList.payload)
                  : getPaymentList.payload;
              companyId = rawPayload?.companyId || null;
              // originalAmount = base amount sebelum biaya admin Tripay
              originalAmount = rawPayload?.originalAmount || null;
            } catch (e) {
              /* ignore */
            }

            // Fallback: cari lewat user
            const companyInfo = companyId
              ? await CompanyInformation.findByPk(companyId)
              : await CompanyInformation.findOne({
                  where: { userId: getPaymentList.userId },
                });

            if (companyInfo) {
              // Gunakan originalAmount (base), bukan amount (termasuk fee Tripay)
              const topUpAmount = originalAmount
                ? parseFloat(originalAmount)
                : parseFloat(getPaymentList.amount);

              // Tambahkan saldo wa_balance
              await CompanyInformation.increment("wa_balance", {
                by: topUpAmount,
                where: { id: companyInfo.id },
              });

              const newBalance =
                parseFloat(companyInfo.wa_balance || 0) + topUpAmount;

              // Catat ke WhatsappBalanceHistory
              await WhatsappBalanceHistory.create({
                company_information_id: companyInfo.id,
                type: "credit",
                amount: topUpAmount,
                description: `Top Up via ${parseDataPayment.paymentMethod || "QRIS"} - ${getPaymentList.invoiceId}`,
              });

              // Kirim notifikasi real-time via Socket.IO
              const eventData = {
                balance: newBalance,
                amount: topUpAmount,
                message: `Top up WhatsApp saldo berhasil Rp ${topUpAmount.toLocaleString("id-ID")}!`,
              };

              // Buat notifikasi in-app
              const newNotif = await Notification.create({
                title: "Top Up Saldo WhatsApp Berhasil",
                description: `Saldo WhatsApp Anda berhasil ditambahkan sebesar Rp ${topUpAmount.toLocaleString("id-ID")}. Saldo sekarang: Rp ${newBalance.toLocaleString("id-ID")}.`,
                userId: getPaymentList.userId,
                slug: "wa-topup-success",
                payload: JSON.stringify({
                  amount: topUpAmount,
                  newBalance: newBalance,
                  invoiceId: getPaymentList.invoiceId,
                }),
                route: "/vendor/whatsapp_device",
              });

              await LogActivity.create({
                title: "Top Up Saldo WhatsApp Berhasil",
                method: "SYSTEM",
                payload: JSON.stringify({
                  invoiceId: getPaymentList.invoiceId,
                  amount: topUpAmount,
                }),
                icon: "pi pi-wallet",
                severity: "success",
                message: `Top up WA saldo Rp ${topUpAmount.toLocaleString("id-ID")} berhasil`,
                action: "wa_topup",
                userId: getPaymentList.userId,
              });

              console.log(
                `✅ WhatsApp top-up success | userId: ${getPaymentList.userId} | amount: ${topUpAmount} | newBalance: ${newBalance}`,
              );
            }
          }

          // ✅ Balance Top-up for Manual Payment: tambahkan saldo rekening_vendor
          if (parseDataPayment.type === "balance_topup") {
            const rekeningVendor = await RekeningVendor.findOne({
              where: { userId: getPaymentList.userId },
            });

            if (rekeningVendor) {
              let topUpAmount = parseFloat(getPaymentList.amount);
              try {
                const payload = typeof getPaymentList.payload === "string"
                  ? JSON.parse(getPaymentList.payload)
                  : getPaymentList.payload;
                if (payload?.originalAmount) {
                  topUpAmount = parseFloat(payload.originalAmount);
                } else if (payload?.uniqueCode) {
                  topUpAmount = parseFloat(getPaymentList.amount) - parseFloat(payload.uniqueCode);
                }
              } catch (e) {}
              const newBalance = Number(rekeningVendor.balance) + topUpAmount;
              await rekeningVendor.update({ balance: newBalance });

              const eventData = {
                balance: newBalance,
                amount: topUpAmount,
                message: `Topup saldo sebesar Rp ${topUpAmount.toLocaleString("id-ID")} berhasil!`,
              };

              SocketIo.sendToUser(
                getPaymentList.userId,
                `topup_balance_success_${getPaymentList.userId}`,
                eventData,
              );

              console.log(
                `✅ Success processing balance topup for user ${getPaymentList.userId}. New balance: ${newBalance}`,
              );
            }
          }
        }

        if (
          responseStatus == "CANCEL" &&
          getPaymentList?.["status"] !== "CANCEL" &&
          getPaymentList?.["status"] !== "SUCCESS"
        ) {
          await BussinessHistoryPayment.update(
            {
              status: responseStatus,
              paymentMethod: parseDataPayment.paymentMethod ?? null,
            },
            {
              where: {
                id: getPaymentList.id,
              },
            },
          );

          const getPackageFree = await Package.findOne({
            where: {
              slug: "free",
            },
            raw: true,
            nest: true,
          });

          await VendorSubscription.update(
            {
              paymentStatus: "CANCEL",
              packageId: getPackageFree.id,
            },
            {
              where: {
                id: getPaymentList.vendor_subcription.id,
              },
            },
          );
        }

        if (
          responseStatus == "FAILED" &&
          getPaymentList?.["status"] !== "FAILED" &&
          getPaymentList?.["status"] !== "SUCCESS"
        ) {
          await BussinessHistoryPayment.update(
            {
              status: responseStatus,
              approveBy: "system",
              paymentMethod: parseDataPayment.paymentMethod ?? null,
            },
            {
              where: {
                id: getPaymentList.id,
              },
            },
          );
        }

        return res.json({
          success: true,
          message: "Pembayaran berhasil",
        });
      } else {
        let getPaymentList = await HistoryPayment.findOne({
          where: {
            invoiceId: parseDataPayment.invoiceId,
          },
          include: [
            {
              model: HistoryPaymentDetail,
            },
          ],
        });
        console.log(responseStatus, getPaymentList?.["status"], "hasil status");
        if (getPaymentList) {
          // Capture original payload (metadata from checkout) before any updates
          const originalPayload = getPaymentList.payload;
          if (
            responseStatus == "SUCCESS" &&
            getPaymentList?.["status"] !== "SUCCESS"
          ) {
            let dataUpdate = {
              status: responseStatus,
              approveBy: "system",
              payload: JSON.stringify(parseDataPayment.body),
              approveDate: new Date(),
            };

            // Simpan gatewayFee (biaya asli yang dipotong gateway)
            const cbBody = parseDataPayment.body || {};
            let actualGatewayFee = 0;
            if (cbBody.total_fee || cbBody.fee_merchant) {
              // Tripay
              actualGatewayFee = parseFloat(
                cbBody.total_fee || cbBody.fee_merchant || 0,
              );
            } else if (cbBody.fee_amount || cbBody.fee) {
              // Fee gateway lain
              actualGatewayFee = parseFloat(
                cbBody.fee_amount || cbBody.fee || 0,
              );
            } else if (cbBody.amount_received) {
              // Fallback jika hanya ada amount_received
              const gross = parseFloat(
                cbBody.amount ||
                  cbBody.total_amount ||
                  getPaymentList.totalAmount + getPaymentList.adminFee,
              );
              actualGatewayFee = Math.max(
                0,
                gross - parseFloat(cbBody.amount_received),
              );
            }

            if (getPaymentList.paymentType == "payment_subscription") {
              dataUpdate["isSettled"] = false;
            } else {
              dataUpdate["isSettled"] = true;
            }

            if (parseDataPayment?.["paymentMethod"]) {
              dataUpdate["paymentMethod"] = parseDataPayment?.["paymentMethod"];
            }

            // For payment_subscription, create journal BEFORE updating status
            // Simpan biaya platform untuk WhatsApp Payment
            if (getPaymentList.isPaymentWa) {
              dataUpdate["platformFee"] = getPaymentList.platformFee || 1500;
            }

            if (getPaymentList.paymentType === "payment_subscription") {
              // Koreksi adminFee, gatewayFee & uniqueCode sesuai fee policy agar jurnal konsisten
              // UniqueCode hanya untuk manual payment, di-reset untuk TriPay/gateway
              getPaymentList.uniqueCode = 0;
              if (getPaymentList.vendorId) {
                const vdr = await Vendor.findByPk(getPaymentList.vendorId);
                if (vdr) {
                  const rv = await RekeningVendor.findOne({ where: { userId: vdr.userId } });
                  if (rv && rv.vendorPaymentType === "default") {
                    const fp = rv.feePolicy || 'full';
                    if (fp === 'full') {
                      getPaymentList.adminFee = actualGatewayFee;
                    } else if (fp === 'subsidi') {
                      const cap = parseFloat(rv.customerAdminFee || 0);
                      getPaymentList.adminFee = Math.max(0, actualGatewayFee - cap);
                    } else if (fp === 'free') {
                      getPaymentList.adminFee = 0;
                    }
                    getPaymentList.gatewayFee = actualGatewayFee;
                  }
                }
              }

              const journalResult = await createJournalPaymentSubs(getPaymentList.id, "107");
              if (!journalResult.success) {
                Sentry.captureException(new Error(`Gagal buat jurnal: ${journalResult.message}`));
                return res.json({
                  success: false,
                  message: `Gagal membuat jurnal: ${journalResult.message}`,
                });
              }
            }

            // Simpan gatewayFee, adminFee, & uniqueCode ke database
            dataUpdate["gatewayFee"] = getPaymentList.gatewayFee;
            dataUpdate["adminFee"] = getPaymentList.adminFee;
            dataUpdate["uniqueCode"] = getPaymentList.uniqueCode;

            // Update payload dengan data koreksi (adminFee, gatewayFee) agar frontend & settlement konsisten
            try {
              const currentPayload = typeof dataUpdate["payload"] === "string"
                ? JSON.parse(dataUpdate["payload"])
                : (dataUpdate["payload"] || {});
              currentPayload.adminFee = getPaymentList.adminFee;
              currentPayload.gatewayFee = getPaymentList.gatewayFee;
              currentPayload.totalAmount = getPaymentList.totalAmount;
              dataUpdate["payload"] = JSON.stringify(currentPayload);
            } catch (e) {}

            // Use instance update to keep the object in sync including computed fields
            await getPaymentList.update(dataUpdate);

            if (getPaymentList.paymentType === "generate_voucher_reseller") {
              const getListGroup = await VoucherGenerator.findByPk(
                getPaymentList.referenceId,
              );
              if (!getListGroup.useRadius) {
                saveToMikrotik({
                  params: {
                    id: getPaymentList.referenceId,
                  },
                  query: {
                    fromType: "backend",
                  },
                });
              }
              await createJournalData(
                getPaymentList,
                getListGroup.vendorId,
                "VR",
                "105",
                "303",
                "in",
              );
              await VoucherGenerator.update(
                {
                  status: responseStatus,
                },
                {
                  where: {
                    id: getPaymentList.referenceId,
                  },
                },
              );

              await sendNotifyUser(getPaymentList);
            }

            if (getPaymentList.paymentType === "topup_reseller") {
              const [resellerBalance, created] =
                await BalanceReseller.findOrCreate({
                  where: {
                    userId: getPaymentList.userId,
                    vendorId: getPaymentList.vendorId,
                  },
                  defaults: { balance: 0 },
                });

              const newBalance =
                Number(resellerBalance.balance) + Number(getPaymentList.amount);
              await resellerBalance.update({
                balance: newBalance,
              });

              const eventData = {
                balance: newBalance,
                amount: getPaymentList.amount,
                message: `Top up sebesar ${getPaymentList.amount} berhasil!`,
              };

              SocketIo.sendToUser(
                getPaymentList.userId,
                `topup_success_${getPaymentList.userId}`,
                eventData,
              );

              const newNotif = await Notification.create({
                title: "Top Up Berhasil",
                description: `Top up saldo sebesar ${getPaymentList.amount} telah berhasil ditambahkan ke akun Anda. Saldo Anda sekarang adalah ${newBalance}.`,
                userId: getPaymentList.userId,
                slug: "topup-success",
                payload: JSON.stringify({
                  amount: getPaymentList.amount,
                  newBalance: newBalance,
                  invoiceId: getPaymentList.invoiceId,
                }),
                route: "/reseller/buy_voucher",
              });

              await LogActivity.create({
                title: "Top Up Saldo Reseller Berhasil",
                method: "SYSTEM",
                payload: JSON.stringify(getPaymentList),
                icon: "pi pi-wallet",
                severity: "success",
                message: `Top up sebesar ${getPaymentList.amount} berhasil untuk reseller ${getPaymentList.name}`,
                action: "topup_reseller",
                userId: getPaymentList.userId,
              });

              console.log(
                `✅ Success processing topup for user ${getPaymentList.userId}. New balance: ${newBalance}`,
              );
            }

            if (getPaymentList.vendorId) {
              const vendor = await Vendor.findOne({
                where: {
                  id: getPaymentList.vendorId,
                },
              });

              const getUser = await Users.findByPk(vendor.userId);

              if (getPaymentList.paymentType === "purchase_voucher") {
                let dataUsers = JSON.parse(originalPayload || "{}");
                dataUsers = {
                  ...dataUsers,
                  ...parseDataPayment.body,
                  actualGatewayFee: actualGatewayFee,
                };

                await getPaymentList.update({
                  payload: JSON.stringify(dataUsers),
                });

                const voucher = await VendorVoucher.findOne({
                  where: {
                    id: dataUsers.voucherId,
                  },
                });

                let balancePlus =
                  getPaymentList.amount - getPaymentList.adminFee;

                await Vendor.increment("balance", {
                  by: balancePlus,
                  where: {
                    id: vendor.id,
                  },
                });

                const username = generateVoucherReseller(
                  voucher.voucherLength,
                  voucher.combination,
                  voucher.prefix,
                );
                const password = generateVoucherReseller(
                  voucher.voucherLength,
                  voucher.combination,
                  voucher.prefix,
                );

                try {
                  if (vendor.vendorMikrotikId) {
                    const getMikrotikConfig = await VendorMikrotik.findOne({
                      where: {
                        id: vendor.vendorMikrotikId,
                      },
                      raw: true,
                      nest: true,
                    });

                    if (getMikrotikConfig) {
                      const clientMikrotik = new RouterOSAPI({
                        host: decryptData(getMikrotikConfig.host),
                        port: decryptData(getMikrotikConfig.port),
                        user: decryptData(getMikrotikConfig.username),
                        password: decryptData(getMikrotikConfig.password),
                        logging: true,
                      });

                      await clientMikrotik.connect();
                      let parameterMkt = [`=profile=${voucher.profile}`];

                      if (voucher.isUsername) {
                        dataUsers["username"] = username;
                        parameterMkt.push(`=name=${username}`);
                      }

                      if (voucher.isPassword) {
                        dataUsers["password"] = password;
                        parameterMkt.push(`=password=${password}`);
                      } else {
                        parameterMkt.push(`=password=${username}`);
                      }

                      if (voucher.serverProfile) {
                        parameterMkt.push(`=server=${voucher.serverProfile}`);
                      }

                      if (voucher.limitUptime) {
                        const uptimeFormatted = formatUptime(
                          voucher.limitUptime,
                        );
                        parameterMkt.push(`=limit-uptime=${uptimeFormatted}`);
                      }

                      await clientMikrotik.write(
                        "/ip/hotspot/user/add",
                        parameterMkt,
                      );
                      await clientMikrotik.close();
                    }
                  }

                  await LogActivity.create({
                    title: `<span>Pembelian Voucher berhasil</span>`,
                    method: "SYSTEM",
                    payload: JSON.stringify({
                      invoiceId: getPaymentList.invoiceId,
                      amount: new Intl.NumberFormat("id-ID", {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      }).format(voucher.price),
                      status: "SUCCESS",
                    }),
                    icon: "pi pi-wallet",
                    severity: "success",
                    message: `${dataUsers.email} membeli voucher ${voucher.name}`,
                    action: "purchase_voucher",
                    userId: vendor.userId,
                  });

                  let messageWa = `Halo ${dataUsers.name},
    
Terima kasih telah membeli voucher WiFi di *${vendor?.["name"] ?? ""}*. Berikut detail transaksi Anda:

ID Pesanan: ${getPaymentList.invoiceId}
Harga: ${new Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    maximumFractionDigits: 0,
                  }).format(getPaymentList.amount)}
Tanggal : ${new Intl.DateTimeFormat("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(getPaymentList.updatedAt)}
Voucher: ${voucher.name}

${voucher.isUsername && voucher.isPassword ? "Username :  " + "*" + username + "*" : "Kode Voucher :  " + "*" + username + "*"}
${voucher.isPassword ? "Password :  " + "*" + password + "*" : ""}

Selamat menggunakan internet! 😊`;

                  const getSubs = await VendorSubscription.findOne({
                    where: {
                      userId: vendor.userId,
                    },
                    include: {
                      model: Package,
                    },
                    raw: true,
                    nest: true,
                  });

                  let tokenDevices = process.env.ACCESS_TOKEN_WA;
                  let waDeviceId = null;
                  if (getSubs?.["package"]) {
                    if (getSubs?.["package"]?.["slug"] == "free") {
                      const watermark = "\n\n_Sent via billing.mybridge.co.id_";
                      messageWa = messageWa + watermark;
                    } else {
                      if (vendor?.["whatsappModuleId"]) {
                        const getdevice = await WhatsappModule.findByPk(
                          vendor.whatsappModuleId,
                        );
                        if (getdevice?.["status"] == 1) {
                          tokenDevices = getdevice.token;
                          waDeviceId = getdevice.id;
                        }
                      }
                    }
                  }

                  // Tanpa device vendor (paket free / device non-aktif):
                  // kirim eksplisit via inbox admin agar seleksi device di
                  // sendMessage tidak salah memilih waba_official company lain.
                  if (!waDeviceId) {
                    const adminWaDevice = await WhatsappModule.findOne({
                      where: { deviceType: "waba_official", userId: null },
                      attributes: ["id"],
                    });
                    waDeviceId = adminWaDevice?.id || null;
                  }

                  let target = [
                    {
                      number: dataUsers.whatsappNo,
                      message: messageWa,
                    },
                  ];

                  const sendResult = await WhatsappClient.sendMessage(
                    target,
                    tokenDevices,
                    undefined,
                    waDeviceId,
                  );

                  try {
                    const transports = transporter(
                      process.env.SMTP_HOST,
                      process.env.SMTP_USERNAME,
                      process.env.SMTP_PASSWORD,
                      process.env.SMTP_PORT,
                    );
                    transports.sendMail({
                      from: `PT. Industri Quality Internasional <${process.env.FROM_MAIL}>`, // sender address
                      to: dataUsers.email,
                      cc: getUser?.["email"] ?? "",
                      subject: "Pembelian voucher",
                      context: {
                        title: "Pembayaran Berhasil",
                        name: dataUsers.name,
                        vendorName: vendor.name,
                        invoice_id: getPaymentList.invoiceId,
                        payment_type:
                          getPaymentList?.["paymentMethod"] ?? "QRIS",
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
                        }).format(getPaymentList.updatedAt),
                        username: voucher.isUsername ? username : null,
                        password: voucher.isPassword ? password : null,
                        status: "Berhasil",
                      },
                      template: "notif_order", // html body
                    }).catch(err => console.error("Email error:", err));
                  } catch (error) {
                    Sentry.captureException(error);
                    console.log(error);
                  }

                  sendNotification({
                    title: "Pembelian Voucher",
                    description: `${dataUsers.email} membeli voucher ${voucher.name}`,
                    slug: "purchase_voucher",
                    payload: JSON.stringify(parseDataPayment.body),
                    route:
                      "/vendor/voucher/transaction/" +
                      getPaymentList?.["invoiceId"],
                    userId: vendor.userId,
                  });

                  await createJournalPaymentVoucher(getPaymentList.id);

                  const message = {
                    icon: "success",
                    title: "Pembelian Voucher Baru",
                    message: `${dataUsers.email} membeli voucher ${voucher.name}`,
                    type: "notif",
                    isStore: true,
                    store: [
                      "vendor/getSummaryData",
                      "vendor/getLogActivity",
                      "getNotification",
                    ],
                  };

                  await sendNotifUser([vendor.userId], message);

                  await HistoryPayment.update(
                    {
                      payload: JSON.stringify(dataUsers),
                    },
                    {
                      where: {
                        id: getPaymentList.id,
                      },
                    },
                  );
                } catch (error) {
                  console.error(error);
                  Sentry.captureException(error);
                  await LogActivity.create({
                    title: `<span>Voucher Gagal di buat</span>`,
                    method: "SYSTEM",
                    payload: JSON.stringify({
                      invoiceId: getPaymentList.invoiceId,
                      amount: new Intl.NumberFormat("id-ID", {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      }).format(getPaymentList.amount),
                      status: "FAILED",
                      username: username,
                      password: password,
                    }),
                    icon: "bi bi-ticket-perforated-fill",
                    severity: "error",
                    message: `${dataUsers.email} membeli voucher ${voucher.name}`,
                    action: "purchase_voucher_generate",
                    userId: vendor.userId,
                  });

                  const message = {
                    icon: "error",
                    title: "Voucher Gagal Di Buat",
                    message: `${dataUsers.email} membeli voucher ${voucher.name}`,
                    type: "notif",
                    isStore: true,
                    store: [
                      "vendor/getSummaryData",
                      "vendor/getLogActivity",
                      "getNotification",
                    ],
                  };
                  await sendNotifUser([vendor.userId], message);
                  Sentry.captureException(error);
                }
              }

              // Penambahan saldo sudah ditangani secara terpusat di fungsi sendNotifMember
              // untuk mencegah double increment dan memastikan akurasi (Total + Admin - Fee).

              if (getPaymentList.paymentType === "withdraw") {
                sendNotification({
                  title: "Penarikan dana berhasil",
                  description: `Dana berhasil di kirim ke renening anda dengan kode invoice #${getPaymentList.invoiceId}`,
                  slug: "withdraw",
                  payload: JSON.stringify(parseDataPayment.body),
                  route: "/vendor/withdraw/" + getPaymentList.invoiceId,
                  userId: vendor.userId,
                });
                const message = {
                  icon: "success",
                  title: "Berhasil",
                  message: "Dana berhasil di kirim ke rekening anda",
                  type: "notif",
                  isStore: true,
                  store: ["vendor/getSummaryData", "vendor/getWithdrawHistory"],
                };
                await sendNotifUser([vendor.userId], message);
              }
            }

            if (getPaymentList.memberId) {
              const members = await Member.findOne({
                where: {
                  id: getPaymentList.memberId,
                },
              });

              if (getPaymentList.paymentType === "payment_subscription") {
                if (members) {
                  await changeMemberActive(members);
                }

                if (members && members.billingType === "rolling") {
                  await Member.update(
                    {
                      billingDate: DateTime.now()
                        .setZone("Asia/Jakarta")
                        .toFormat("dd"),
                    },
                    {
                      where: {
                        id: members.id,
                      },
                    },
                  );
                }

                await sendNotifMember({
                  memberId: getPaymentList.memberId,
                  historyPayment: getPaymentList,
                });

                // Catat jurnal biaya platform untuk WhatsApp Payment
                if (getPaymentList.isPaymentWa) {
                  await createPlatformFeeJournal(getPaymentList.id);
                }
              }
            }
          }

          if (
            responseStatus == "CANCEL" &&
            getPaymentList?.["status"] === "PENDING"
          ) {
            await HistoryPayment.update(
              {
                status: responseStatus,
                approveBy: "system",
              },
              {
                where: {
                  id: getPaymentList.id,
                },
              },
            );

            if (getPaymentList.paymentType === "generate_voucher_reseller") {
              await VoucherGenerator.update(
                {
                  status: responseStatus,
                },
                {
                  where: {
                    id: getPaymentList.referenceId,
                  },
                },
              );
            }
          }

          if (
            responseStatus == "FAILED" &&
            getPaymentList?.["status"] === "PENDING"
          ) {
            await HistoryPayment.update(
              {
                status: responseStatus,
                approveBy: "system",
              },
              {
                where: {
                  id: getPaymentList.id,
                },
              },
            );

            if (getPaymentList.paymentType === "generate_voucher_reseller") {
              await VoucherGenerator.update(
                {
                  status: responseStatus,
                },
                {
                  where: {
                    id: getPaymentList.referenceId,
                  },
                },
              );
            }
          }
        } else {
          return res.status(403).json({
            success: false,
            message: "Forbidden",
          });
        }
      }

      return res.status(200).json({
        success: true,
        message: "Successfully",
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
      });
    }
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

export const danaNotifListener = async (req, res) => {
  const { vendorCode } = req.query;
  const { amount, token, raw_notif, sender } = req.body;
  console.log(token, 'ini token nya')
  // Pastikan amount berupa angka bulat (hapus titik/koma jika ada)
  let cleanAmount = amount;
  if (amount !== undefined && amount !== null) {
    const amountStr = amount.toString().replace(/[^0-9]/g, "");
    cleanAmount = parseInt(amountStr, 10);
  }

  // Deteksi tipe pembayaran berdasarkan sender
  const senderUpper = (sender || "").toUpperCase();
  const paymentTypeMap = {
    DANA: "MANUAL_DANA",
    BCA: "MANUAL_BCA",
    MANDIRI: "MANUAL_MANDIRI",
    BNI: "MANUAL_BNI",
    CIMB: "MANUAL_CIMB",
    SEABANK: "MANUAL_SEABANK",
    QRIS : "MANUAL_QRIS",
  };
  const detectedPaymentMethod =
    paymentTypeMap[senderUpper] || "MANUAL_QRIS";

  try {
    // 1. Authenticate Request
    let isValidToken = false;
    let isPackagePurchase = false;
    let isPackageMaster = false;
    let decodedData = null;

    // Try verifying as JWT first
    try {
      decodedData = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
      if (decodedData) {
        if (decodedData.type === "package_purchase" || decodedData.type === "package_master") {
          isValidToken = true;
          isPackagePurchase = true;
          isPackageMaster = decodedData.type === "package_master";
          console.log("[DanaListener] Token valid via JWT:", decodedData.type);
        } else if (decodedData.type === "balance_topup" || decodedData.type === "whatsapp_topup") {
          isValidToken = true;
          console.log("[DanaListener] Token valid via JWT:", decodedData.type);
        }
      }
    } catch (e) {
      // Not a valid JWT or different secret
    }

    let company = null;
    let rekening = null;

    // 2. If not a package master JWT, we need vendorCode and regular token check
    if (
      !isPackagePurchase ||
      (decodedData &&
        (decodedData.type === "package_purchase" ||
          decodedData.type === "package_master"))
    ) {
      if (!decodedData && !vendorCode) {
        console.log("[DanaListener] Error: vendorCode missing");
        return res.status(400).json({ success: false, message: "vendorCode required" });
      }

      if (decodedData) {
        // JWT terverifikasi: abaikan vendorCode sepenuhnya, perusahaan di-resolve dari userId token
        if (decodedData.userId) {
          company = await CompanyInformation.findOne({
            where: { userId: decodedData.userId },
          });
        }

        // Untuk JWT, perusahaan listener sudah pasti company_information id 1 / userId 2.
        // Token package_master tidak membawa userId sama sekali → langsung pakai listener ini,
        // dan vendorCode tidak pernah dicek.
        if (!company) {
          company = await CompanyInformation.findOne({
            where: { id: 1, userId: 2 },
          });
        }

        if (company) {
          rekening = await RekeningVendor.findOne({
            where: { userId: company.userId },
          });
        }
      } else if (vendorCode) {
        company = await CompanyInformation.findOne({
          where: { vendorCode: vendorCode },
        });

        if (!company) {
          console.log("[DanaListener] Error: Company not found for vendorCode:", vendorCode);
          return res.status(404).json({ success: false, message: "Perusahaan tidak ditemukan" });
        }

        rekening = await RekeningVendor.findOne({
          where: { userId: company.userId },
        });
      }

      if (!isValidToken && rekening) {
          // 1. Check Gateway Key (Optional, legacy)
          if (rekening.key1) {
            try {
              const decryptedKey = decryptData(rekening.key1);
              if (decryptedKey && decryptedKey.trim() === token.trim()) {
                console.log("[DanaListener] Token valid via decrypted key1");
                isValidToken = true;
              }
              
              if (!isValidToken && rekening.key1.trim() === token.trim()) {
                console.log("[DanaListener] Token valid via raw key1");
                isValidToken = true;
              }
            } catch (e) {
              console.log("[DanaListener] Error decrypting key1:", e.message);
            }
          }

          // 2. Check Manual Payment Listener Token
          if (!isValidToken && rekening.manualPaymentConfig) {
            try {
              const manualConfig = typeof rekening.manualPaymentConfig === "string"
                ? JSON.parse(rekening.manualPaymentConfig)
                : rekening.manualPaymentConfig;

              if (manualConfig && manualConfig.listenerToken) {
                const storedToken = manualConfig.listenerToken.trim();
                const receivedToken = token.trim();
                
                if (storedToken === receivedToken) {
                  console.log("[DanaListener] Token valid via manualConfig.listenerToken");
                  isValidToken = true;
                } else {
                  console.log("[DanaListener] Manual token mismatch:", {
                    expected: storedToken.substring(0, 5) + "...",
                    received: receivedToken.substring(0, 5) + "...",
                    equal: storedToken === receivedToken
                  });
                }
              }
            } catch (e) {
              console.log("[DanaListener] Error parsing manualPaymentConfig:", e.message);
            }
          }
        } else if (!rekening && company) {
            console.log("[DanaListener] Error: Rekening not found for userId:", company.userId);
        }
    }

    if (!isValidToken) {
      console.log(`[DanaListener] Unauthorized access attempt:`, {
        vendorCode,
        tokenReceived: token ? (token.substring(0, 5) + "...") : "null",
        companyFound: !!company,
        rekeningFound: !!rekening,
        manualConfig: rekening?.manualPaymentConfig ? "exists" : "missing",
      });
      return res.status(401).json({ success: false, message: "Invalid security token" });
    }

    // 3. Find Matching Invoice — prioritaskan invoiceId dari token, baru nominal
    const isFlatAmount = cleanAmount % 1000 === 0;
    const scopeUserId = decodedData?.userId || company?.userId || null;
    const tokenInvoiceId = decodedData?.invoiceId || null;

    const invoiceResponse = (record) => ({
      invoiceId: record.invoiceId,
      customerName: record.name ?? record.user?.name ?? null,
      amount: Number(record.amount ?? 0),
      receivedAmount: cleanAmount,
      paymentType: record.paymentType ?? null,
      paymentMethod: detectedPaymentMethod,
      status: record.status ?? "SUCCESS",
    });

    const bhpInclude = [
      {
        model: Users,
        include: { model: Vendor },
      },
      {
        model: VendorSubscription,
        include: [{ model: Package }],
      },
    ];

    // 3a. Cek paket/topup DULU di BussinessHistoryPayment (payment_package / balance_topup / whatsapp_topup)
    let bhpCandidates = [];
    if (tokenInvoiceId) {
      // Token membawa invoiceId → tagihan yang dituju sudah pasti, jangan cari berdasar nominal
      bhpCandidates = await BussinessHistoryPayment.findAll({
        where: { status: "PENDING", invoiceId: tokenInvoiceId },
        include: bhpInclude,
        order: [["id", "ASC"]],
        limit: 2,
      });
    } else if (isPackageMaster) {
      // Token package_master tidak punya userId/invoiceId → cocokkan nominal saja.
      // vendorCode diabaikan; guard nominal flat mencegah salah konfirmasi.
      bhpCandidates = await BussinessHistoryPayment.findAll({
        where: { status: "PENDING", amount: cleanAmount },
        include: bhpInclude,
        order: [["id", "ASC"]],
        limit: 2,
      });
    } else if (scopeUserId) {
      // Tanpa invoiceId → cocokkan nominal HANYA untuk pemilik tagihan (vendor) yang sama
      bhpCandidates = await BussinessHistoryPayment.findAll({
        where: { status: "PENDING", amount: cleanAmount, userId: scopeUserId },
        include: bhpInclude,
        order: [["id", "ASC"]],
        limit: 2,
      });
    }

    // Guard: nominal flat dengan lebih dari satu tagihan cocok → jangan menebak
    if (!tokenInvoiceId && isFlatAmount && bhpCandidates.length > 1) {
      await LogActivity.create({
        title: `Manual Payment Ambiguous`,
        method: "POST",
        payload: JSON.stringify(req.body),
        icon: "pi pi-wallet",
        severity: "error",
        message: `Diterima Rp ${cleanAmount.toLocaleString("id-ID")} (Flat), namun ada ${bhpCandidates.length}+ tagihan paket/topup dengan nominal sama. Konfirmasi otomatis dibatalkan untuk menghindari kesalahan.`,
        action: "manual_payment_ambiguous",
        userId: scopeUserId,
      });

      return res.status(409).json({
        success: false,
        isAmbiguous: true,
        message: `Ditemukan lebih dari 1 tagihan dengan nominal sama. Silakan konfirmasi manual di dashboard.`,
      });
    }

    const bhpRecord = bhpCandidates[0] || null;

    // Nominal yang masuk wajib sesuai dengan tagihan yang dituju token
    if (bhpRecord && tokenInvoiceId && Number(bhpRecord.amount) !== cleanAmount) {
      return res.status(400).json({
        success: false,
        message: `Nominal Rp ${cleanAmount.toLocaleString("id-ID")} tidak sesuai tagihan ${tokenInvoiceId} (Rp ${Number(bhpRecord.amount).toLocaleString("id-ID")})`,
        data: invoiceResponse(bhpRecord),
      });
    }

    if (bhpRecord) {
      if (bhpRecord.paymentType === "payment_package") {
        await bhpRecord.update({ status: "SUCCESS", paymentMethod: detectedPaymentMethod });
        await setPayPackage(bhpRecord, "SUCCESS", detectedPaymentMethod);

        await LogActivity.create({
          title: `Pembayaran Paket Manual Berhasil`,
          method: "POST",
          payload: JSON.stringify({
            invoiceId: bhpRecord.invoiceId,
            amount: cleanAmount,
            sender: sender ?? null,
          }),
          icon: "pi pi-wallet",
          severity: "success",
          message: `Pembayaran Rp ${cleanAmount.toLocaleString("id-ID")} via ${detectedPaymentMethod} dikonfirmasi ke tagihan ${bhpRecord.invoiceId}`,
          action: "manual_payment_package",
          userId: bhpRecord.userId,
        });

        return res.json({
          success: true,
          message: "Pembayaran paket berhasil dikonfirmasi dan notifikasi telah dikirim",
          data: invoiceResponse(bhpRecord),
        });
      }

      if (bhpRecord.paymentType === "balance_topup" || bhpRecord.paymentType === "whatsapp_topup") {
        let topUpAmount = parseFloat(bhpRecord.amount);
        try {
          const payload = typeof bhpRecord.payload === "string"
            ? JSON.parse(bhpRecord.payload)
            : bhpRecord.payload;
          if (payload?.originalAmount) {
            topUpAmount = parseFloat(payload.originalAmount);
          } else if (payload?.uniqueCode) {
            topUpAmount = parseFloat(bhpRecord.amount) - parseFloat(payload.uniqueCode);
          }
        } catch (e) {}

        await bhpRecord.update({ status: "SUCCESS", paymentMethod: detectedPaymentMethod });

        if (bhpRecord.paymentType === "whatsapp_topup") {
          // WhatsApp topup → tambah ke wa_balance
          const companyInfo = await CompanyInformation.findOne({ where: { userId: bhpRecord.userId } });
          if (companyInfo) {
            const newBalance = parseFloat(companyInfo.wa_balance || 0) + topUpAmount;
            await companyInfo.update({ wa_balance: newBalance });
            await WhatsappBalanceHistory.create({
              company_information_id: companyInfo.id,
              type: "credit",
              amount: topUpAmount,
              description: `Top Up via ${detectedPaymentMethod} - ${bhpRecord.invoiceId}`,
            });
            SocketIo.sendToUser(bhpRecord.userId, `topup_balance_success_${bhpRecord.userId}`, {
              balance: newBalance, amount: topUpAmount,
              message: `Topup WA saldo Rp ${topUpAmount.toLocaleString("id-ID")} berhasil!`,
            });
          }
        } else {
          // balance_topup → tambah ke rekening_vendor.balance
          const rekeningVendor = await RekeningVendor.findOne({
            where: { userId: bhpRecord.userId },
          });
          if (rekeningVendor) {
            const newBalance = Number(rekeningVendor.balance) + topUpAmount;
            await rekeningVendor.update({ balance: newBalance });
            SocketIo.sendToUser(bhpRecord.userId, `topup_balance_success_${bhpRecord.userId}`, {
              balance: newBalance, amount: topUpAmount,
              message: `Topup saldo sebesar Rp ${topUpAmount.toLocaleString("id-ID")} berhasil dikonfirmasi otomatis!`,
            });
            SocketIo.sendToUser(bhpRecord.userId, `balance_update_${bhpRecord.userId}`, { balance: newBalance });
          }
        }

        await LogActivity.create({
          title: "Manual Payment Topup Success",
          method: "POST",
          payload: JSON.stringify({ invoiceId: bhpRecord.invoiceId, amount: cleanAmount }),
          severity: "info",
          message: `Topup saldo Rp ${cleanAmount.toLocaleString("id-ID")} berhasil dikonfirmasi via listener.`,
          action: "manual_payment_topup",
          userId: bhpRecord.userId,
        });

        return res.json({
          success: true,
          message: "Topup saldo berhasil dikonfirmasi",
          data: invoiceResponse(bhpRecord),
        });
      }
    }

    // 3b. Tidak ketemu di BHP: cari invoice pelanggan di HistoryPayment
    //     (totalAmount + adminFee + uniqueCode = cleanAmount) milik perusahaan listener
    let matchingPayments = [];
    if (tokenInvoiceId) {
      // Token membawa invoiceId → cari tagihan itu saja, jangan berdasar nominal
      matchingPayments = await HistoryPayment.findAll({
        where: {
          status: "PENDING",
          invoiceId: tokenInvoiceId,
          ...(scopeUserId && !company ? { userId: scopeUserId } : {}),
        },
        include: {
          model: Vendor,
          where: company ? { companyInformationId: company.id } : undefined,
          required: !!company,
        },
        order: [["id", "ASC"]],
        limit: 2,
      });

      if (matchingPayments.length > 0) {
        const hp = matchingPayments[0];
        const expectedAmount =
          Number(hp.totalAmount || 0) +
          Number(hp.adminFee || 0) +
          Number(hp.uniqueCode || 0);

        if (expectedAmount !== cleanAmount) {
          return res.status(400).json({
            success: false,
            message: `Nominal Rp ${cleanAmount.toLocaleString("id-ID")} tidak sesuai tagihan ${tokenInvoiceId} (Rp ${expectedAmount.toLocaleString("id-ID")})`,
            data: invoiceResponse(hp),
          });
        }
      }
    } else {
      if (!company) {
        console.log("[DanaListener] Error: company tidak dikenali untuk pencocokan nominal");
        return res.status(401).json({
          success: false,
          message: "vendorCode tidak dikenali, tidak dapat mencocokkan tagihan",
        });
      }

      matchingPayments = await HistoryPayment.findAll({
        where: {
          status: "PENDING",
          paymentType: {
            [Op.in]: ["payment_subscription", "balance_topup", "whatsapp_topup"],
          },
          [Op.and]: [
            db.where(db.literal("totalAmount + COALESCE(adminFee, 0) + COALESCE(uniqueCode, 0)"), cleanAmount),
          ],
        },
        include: {
          model: Vendor,
          where: { companyInformationId: company.id },
          required: true,
        },
        order: [["id", "ASC"]],
      });
    }

    console.log(
      `[DanaListener] Found ${matchingPayments.length} matching payments for amount ${cleanAmount}`,
    );

    if (matchingPayments.length === 0) {
      if (company) {
        await LogActivity.create({
          title: `Manual Payment Match Failed`,
          method: "POST",
          payload: JSON.stringify(req.body),
          severity: "warn",
          message: `Diterima Rp ${cleanAmount.toLocaleString("id-ID")}, namun tidak ada tagihan PENDING yang cocok${tokenInvoiceId ? ` untuk ${tokenInvoiceId}` : ""}.`,
          action: "manual_payment_match_failed",
          userId: company.userId,
        });
      }

      return res
        .status(404)
        .json({
          success: false,
          message: tokenInvoiceId
            ? `Tagihan ${tokenInvoiceId} tidak ditemukan atau sudah diproses`
            : "Tagihan tidak ditemukan atau sudah diproses",
          data: {
            invoiceId: tokenInvoiceId ?? null,
            receivedAmount: cleanAmount,
          },
        });
    }

    // Jika nominal FLAT dan ada lebih dari 1 tagihan yang cocok, batalkan auto-confirm untuk menghindari salah orang
    if (isFlatAmount && matchingPayments.length > 1) {
      await LogActivity.create({
        title: `Manual Payment Ambiguous`,
        method: "POST",
        payload: JSON.stringify(req.body),
        severity: "error",
        message: `Diterima Rp ${cleanAmount.toLocaleString("id-ID")} (Flat), namun ada ${matchingPayments.length} tagihan yang sama. Konfirmasi otomatis dibatalkan untuk menghindari kesalahan.`,
        action: "manual_payment_ambiguous",
        userId: company.userId,
      });

      return res
        .status(409) // Conflict
        .json({
          success: false,
          message: `Ditemukan ${matchingPayments.length} tagihan dengan nominal sama. Silakan konfirmasi manual di dashboard.`,
          isAmbiguous: true,
        });
    }

    // Ambil tagihan pertama (jika unik atau sdh terfilter)
    const payment = matchingPayments[0];

    // ✅ PROTEKSI MODE TEST: Untuk pembayaran pelanggan biasa, jangan update DB jika sender = "Test"
    // Kecuali untuk pembelian paket (isPackagePurchase) yang valid via JWT
    const isTestMode = (sender || "").toLowerCase().includes("test");
    if (isTestMode && !isPackagePurchase) {
      console.log(`[DanaListener] [TEST MODE] Skipping update for ${payment.invoiceId} (${payment.name})`);
      return res.json({
        success: true,
        isTest: true,
        message: `[TEST MODE] Tagihan ditemukan untuk ${payment.name} (ID: ${payment.invoiceId}). Listener Anda berfungsi dengan baik.`,
        data: {
          invoiceId: payment.invoiceId,
          customerName: payment.name,
          paymentType: payment.paymentType,
          amount: cleanAmount
        }
      });
    }

    // Create journal BEFORE updating status
    const journalResult = await createJournalPaymentSubs(payment.id, "107");
    if (!journalResult.success) {
      Sentry.captureException(new Error(`Gagal buat jurnal: ${journalResult.message}`));
      return res.json({
        success: false,
        message: `Gagal membuat jurnal: ${journalResult.message}`,
      });
    }

    await payment.update({
      status: "SUCCESS",
      approveBy: "manual_system",
      paymentMethod: detectedPaymentMethod,
      approveDate: new Date(),
      isSettled : true,
      payload: JSON.stringify({ raw_notif, sender, listener_token: token }),
    });

    try {
    const members = await Member.findByPk(payment.memberId);
    if (members) {
      await changeMemberActive(members);

      if (members.billingType === "rolling") {
        await Member.update(
          {
            billingDate: DateTime.now().setZone("Asia/Jakarta").toFormat("dd"),
          },
          { where: { id: members.id } },
        );
      }
    }

    // ✅ Logika Khusus untuk TOP UP (Balance / WhatsApp)
    if (payment.paymentType === "balance_topup" || payment.paymentType === "whatsapp_topup") {
      const rekeningVendor = await RekeningVendor.findOne({
        where: { userId: company.userId },
      });

      if (rekeningVendor) {
        const topUpAmount = parseFloat(payment.amount);
        const newBalance = Number(rekeningVendor.balance) + topUpAmount;
        await rekeningVendor.update({ balance: newBalance });

        // Kirim notifikasi real-time ke dashboard vendor
        SocketIo.sendToUser(
          company.userId,
          `topup_balance_success_${company.userId}`,
          {
            balance: newBalance,
            amount: topUpAmount,
            message: `Topup saldo sebesar Rp ${topUpAmount.toLocaleString("id-ID")} berhasil dikonfirmasi otomatis!`,
          }
        );
        
        // Juga update balance di socket umum
        SocketIo.sendToUser(company.userId, `balance_update_${company.userId}`, {
          balance: newBalance
        });
      }
    }

    await sendNotifMember({
      memberId: payment.memberId,
      historyPayment: payment,
      skipBalance: true, // Manual payment: uang langsung masuk ke rekening vendor, tidak perlu increment balance_pending
    });

    // ===== Pengurangan Saldo Vendor (Biaya Transaksi Manual) =====
    try {
      if (rekening) {
        let manualConfig = {};
        try {
          manualConfig =
            typeof rekening.manualPaymentConfig === "string"
              ? JSON.parse(rekening.manualPaymentConfig)
              : rekening.manualPaymentConfig;
        } catch (e) {}

        const transactionFee = 1000;

        // ✅ JANGAN POTONG SALDO jika ini adalah TEST
        if (!(sender || "").toLowerCase().includes("test") && transactionFee > 0 && rekening.balance >= transactionFee) {
          const newBalance = Number(rekening.balance) - transactionFee;
          await rekening.update({ balance: newBalance });

          // Create BussinessHistoryPayment for this transaction fee deduction
          await BussinessHistoryPayment.create({
            userId: company.userId,
            paymentType: "balance_deduction",
            invoiceId: `DEDUCT-${DateTime.now().toFormat("yyyyMMddHHmmss")}-${company.userId}`,
            amount: transactionFee,
            status: "SUCCESS",
            payload: JSON.stringify({
              type: "manual_payment_fee",
              sourcePaymentId: payment.id,
              sourceInvoiceId: payment.invoiceId,
              paymentMethod: detectedPaymentMethod,
              memberName: payment.name,
              originalAmount: cleanAmount,
            }),
          });

          // Send socket notification for balance update
          SocketIo.sendToUser(
            company.userId,
            `balance_update_${company.userId}`,
            {
              balance: newBalance,
              deduction: transactionFee,
              message: `Biaya transaksi manual Rp ${transactionFee.toLocaleString("id-ID")} telah dipotong dari saldo Anda. Sisa saldo: Rp ${newBalance.toLocaleString("id-ID")}`,
            },
          );

          console.log(
            `✅ Balance deduction for manual payment | userId: ${company.userId} | fee: ${transactionFee} | remaining: ${newBalance}`,
          );
        } else if (
          transactionFee > 0 &&
          rekening.balance < transactionFee &&
          payment
        ) {
          // Log if balance is insufficient
          await LogActivity.create({
            title: `Saldo Tidak Cukup`,
            method: "SYSTEM",
            payload: JSON.stringify({
              paymentId: payment.id,
              requiredFee: transactionFee,
              currentBalance: rekening.balance,
            }),
            icon: "pi pi-exclamation-triangle",
            severity: "warn",
            message: `Saldo vendor tidak cukup untuk memotong biaya transaksi manual Rp ${transactionFee.toLocaleString("id-ID")}. Saldo saat ini: Rp ${Number(rekening.balance).toLocaleString("id-ID")}`,
            action: "balance_insufficient",
            userId: company.userId,
          });
        }
      }
    } catch (balanceError) {
      console.error("Error processing balance deduction:", balanceError);
    }

    // Log success
    await LogActivity.create({
      title: `Pembayaran Manual${payment ? " Berhasil" : " Diterima"}`,
      method: "POST",
      payload: JSON.stringify(req.body),
      icon: "pi pi-wallet",
      severity: payment ? "success" : "info",
      message: payment
        ? `Pembayaran Rp ${cleanAmount.toLocaleString("id-ID")} via ${detectedPaymentMethod} berhasil dikonfirmasi otomatis ke tagihan ${payment.invoiceId} untuk ${payment.name}`
        : `Notifikasi pembayaran Rp ${cleanAmount.toLocaleString("id-ID")} dari ${sender ?? "-"} diterima (tidak ada matching payment PENDING)`,
      action: payment ? "manual_payment_success" : "manual_payment_received",
      userId: company.userId,
    });
    } catch (sideEffectError) {
      console.error("[DanaListener] Post-success side effect error:", sideEffectError);
      Sentry.captureException(sideEffectError);
    }

    return res.status(200).json({
      success: true,
      message: `Pembayaran berhasil dikonfirmasi ke invoice ${payment.invoiceId}`,
      data: invoiceResponse(payment),
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

function generateVoucherReseller(length, combination = "3", prefix) {
  const upperCaseLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lowerCaseLetters = "abcdefghijklmnopqrstuvwxyz";
  const numbers = "0123456789";

  let characters = "";

  // Set character set based on combination
  switch (combination) {
    case "1":
      characters = upperCaseLetters + numbers;
      break;
    case "2":
      characters = lowerCaseLetters + numbers;
      break;
    case "3":
      characters = lowerCaseLetters;
      break;
    case "4":
      characters = upperCaseLetters;
      break;
    case "5":
      characters = numbers;
      break;
    default:
      throw new Error("Invalid combination. Please choose between 1 and 5.");
  }

  let voucher = "";
  if (prefix) {
    voucher += prefix;
  }
  // Generate the voucher with the given length
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    voucher += characters[randomIndex];
  }

  return voucher;
}

async function velidatePayment(req) {
  const { status, paymentId, vendor, from, body, invoiceId } = req;
  try {
    let output = {
      success: false,
    };
    if (from === "tripay") {
      const { apiKey } = await resolveTripayCredentials(vendor?.["userId"]);
      if (!apiKey) {
        return {
          success: false,
          message: "API Key Tripay belum diatur di Pengaturan Pembayaran.",
        };
      }
      const isSandbox = String(apiKey).startsWith("DEV-");
      const baseURrl = `${tripayApiBase(apiKey)}/transaction/detail?reference=${paymentId}`;

      const getDetail = await axios.get(baseURrl, {
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
      });
      console.log(getDetail.data, "ini detail");
      if (getDetail.data.success) {
        const tripayData = getDetail.data.data;
        let parseStatuses = parseTypePaymentStatus(from, tripayData);
        console.log(status, parseStatuses, "ini status");
        console.log(tripayData.merchant_ref, invoiceId, "ini merchant ref");
        if (isSandbox) {
          output["success"] = true;
        } else {
          output["success"] =
            status === parseStatuses &&
            tripayData.merchant_ref.startsWith(invoiceId);
        }
      }
    }

    return output;
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.response ? error.response.data : error.toString(),
    };
  }
}

async function setPayPackage(getPaymentList, responseStatus, paymentMethod) {
  let payloadData = JSON.parse(getPaymentList.payload);
  const tanggalSekarang = DateTime.now().setZone("Asia/Jakarta");
  const getPackages = await Package.findOne({
    where: {
      id: payloadData.packageId,
    },
    raw: true,
    nest: true,
  });

  const getSubs = await VendorSubscription.findOne({
    where: {
      userId: getPaymentList.userId,
    },
    include: {
      model: Package,
    },
    raw: true,
    nest: true,
  });

  const duration =
    getPackages?.termine === "tahun" ? { years: 1 } : { days: 30 };

  const currentEndDate = getSubs.endDate
    ? DateTime.fromISO(getSubs.endDate).setZone("Asia/Jakarta")
    : null;
  const isPaidActive =
    getSubs.package?.slug !== "free" &&
    currentEndDate &&
    currentEndDate > tanggalSekarang;

  let newEndDate;
  if (isPaidActive) {
    newEndDate = currentEndDate.plus(duration).toFormat("yyyy-LL-dd");
  } else {
    newEndDate = tanggalSekarang.plus(duration).toFormat("yyyy-LL-dd");
  }

  if (getPackages) {
    let dataUpdate = {
      startDate: tanggalSekarang.toFormat("yyyy-LL-dd"),
      endDate: newEndDate,
      status: "active",
      paymentStatus: "SUCCESS",
      userId: getPaymentList.user.id,
      packageId: payloadData.packageId,
    };

    if (!getSubs || getSubs.packageId != getPackages.id) {
      dataUpdate["maxCustomer"] = getPackages.maxCustomer;
      dataUpdate["maxRouter"] = getPackages.maxRouter;
      dataUpdate["maxSmtp"] = getPackages.maxSmtp;
      dataUpdate["maxDevice"] = getPackages.maxDevice;
      dataUpdate["accessRadius"] = getPackages.accessRadius;
      dataUpdate["accessPushNotification"] = getPackages.accessPushNotification;
      dataUpdate["autoSuspend"] = getPackages.autoSuspend;
      dataUpdate["isPaymentCustom"] = getPackages.paymentCustom;
      dataUpdate["price"] = getPackages.price;
    }

    await VendorSubscription.update(dataUpdate, {
      where: {
        id: getPaymentList.vendorSubcriptionId,
      },
    });

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: getPaymentList.user.id,
      },
    });

    const getBillind = await VendorBilling.findOne({
      where: {
        userId: getCompany.userId,
      },
    });

    if (getBillind && getBillind?.whatsappModuleId == 55) {
      await VendorBilling.update(
        {
          whatsappModuleId: null,
        },
        {
          where: {
            userId: getCompany.userId,
          },
        },
      );
    }

    await CompanyInformation.update(
      {
        status: 1,
      },
      {
        where: {
          userId: getPaymentList.user.id,
        },
      },
    );

    const message = {
      icon: "success",
      title: "Berhasil",
      message: "Pembayaran paket berhasil",
      type: "notif",
      isStore: true,
      store: [
        "vendor/getPackageVendor",
        "checkAuth",
        "vendor/getBusinessPayment",
      ],
    };

    await sendNotifUser([getPaymentList.user.id], message);

    sendNotification({
      title: "Pembayaran berhasil",
      description: `Pembayaran untuk pembelian paket ${getPackages.name} telah di terima.`,
      slug: "payment_package",
      payload: JSON.stringify(getPaymentList),
      route: "/vendor/settings/package/" + getPaymentList.invoiceId,
      userId: getPaymentList.user.id,
    });
  }

  const transports = transporter(
    process.env.SMTP_HOST,
    process.env.SMTP_USERNAME,
    process.env.SMTP_PASSWORD,
    process.env.SMTP_PORT,
  );

  transports.sendMail({
    from: `PT. Industri Quality Internasional <${process.env.FROM_MAIL}>`, // sender address
    bcc:
      process.env.NODE_ENV == "development" ? "" : "adeabdurahman7@gmail.com",
    to: getPaymentList.user.email,
    subject: `${getPaymentList.title} ${getPackages.name} Berhasil`,
    context: {
      title: "Pembelian Paket Berhasil",
      text: `Terimakasih telah melakukan pembayaran berikut adalah detail transaksi anda`,
      invoiceId: getPaymentList.invoiceId || null,
      name: getPaymentList.user.name || null,
      payment_type: paymentMethod || null,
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
      }).format(getPaymentList.createdAt),
      paket: getPackages.name,
      textBottom: "",
      status: parseStatus(responseStatus),
    },
    template: "notif_pay_to_users", // html body
  }).catch(err => console.error("Email error:", err));

  SocketIo.sendToUser(
    getPaymentList.user.id,
    `payment_package_success_${getPaymentList.user.id}`,
    {
      invoiceId: getPaymentList.invoiceId,
      packageName: getPackages.name,
      amount: getPaymentList.amount,
      message: `Pembayaran paket ${getPackages.name} berhasil!`,
    },
  );
}

function parseStatus(status) {
  if (status == "SUCCESS") {
    return "Berhasil";
  }
  if (status == "CANCEL") {
    return "Di batalkan";
  }

  if (status == "FAILED") {
    return "Gagal";
  }

  return "PENDING";
}

export const checkPaymentStatus = async (req, res) => {
  try {
    const { invoiceId } = req.query;

    const history = await HistoryPayment.findOne({
      where: { invoiceId },
      include: [
        {
          model: Member,
          required: true,
          attributes: ["customerCode", "id", "vendorId", "address", "whatsappNo", "vendorRegionId", "vendorOdpId", "billingDate", "vendorPackageId"],
          include: [
            {
              model: Users,
              required: true,
              attributes: ["id", "name", "email"],
            },
            {
                model: VendorRegion,
                as: "vendorRegion",
            },
            {
                model: VendorOdp,
                as: "vendor_odp",
            },
            {
                model: VendorPackage,
            }
          ],
        },
        {
          model: HistoryPaymentDetail,
        },
        {
          model: DiscountMasters,
          as: "discount_master",
        },
      ],
    });

    if (!history) {
      return res.json({
        success: false,
        message: "Pembayaran tidak ditemukan",
      });
    }

    history.dataValues["monthYearview"] = DateTime.fromISO(history.monthYear)
      .setLocale("id")
      .toFormat("MMMM yyyy");
    history.dataValues["history"] = [];

    // Cek rantai referencePayment hingga 3 level
    let refId = history.referencePayment;
    for (let i = 0; i < 20 && refId; i++) {
      const ref = await HistoryPayment.findOne({
        where: { id: refId },
        attributes: ["monthYear", "referencePayment", "status"],
        raw: true,
        nest: true,
      });

      if (!ref || ref.status === "SUCCESS") break;
      history.dataValues["history"].push({
        monthYearView: DateTime.fromISO(ref.monthYear)
          .setLocale("id")
          .toFormat("MMMM yyyy"),
      });
      refId = ref.referencePayment;
    }

    // Ambil vendor & rekening vendor
    const vendor = await Vendor.findOne({
      where: { id: history.member.vendorId },
      attributes: [
        "name",
        "email",
        "id",
        "address",
        "vendorLogo",
        "userId",
        "whatsappNo",
      ],
      raw: true,
      nest: true,
    });

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: vendor.userId,
      },
    });

    const rekening = await RekeningVendor.findOne({
      where: { userId: vendor.userId },
      raw: true,
      nest: true,
    });

    // Reset status CANCEL jika bulan ini dan tipe payment default
    const nowMonth = DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM");
    if (
      history.monthYear === nowMonth &&
      history.status === "CANCEL" &&
      rekening.vendorPaymentType === "default"
    ) {
      history.paymentUrl = null;
      history.status = "PENDING";
      await HistoryPayment.update(
        { status: "PENDING", paymentUrl: null },
        { where: { id: history.id } },
      );
    }

    // Handle split of uniqueCode for display and legacy records
    if (history.uniqueCode === 0 && history.paymentMethod && history.paymentMethod.startsWith("MANUAL_") && history.adminFee > 0 && history.adminFee < 1000) {
        history.setDataValue("uniqueCode", history.adminFee);
        history.setDataValue("adminFee", 0);
    }

    // Logika preview adminFee (Biaya yang dibayar pelanggan) sebelum metode dipilih
    // Jika invoice sudah punya uniqueCode > 0, berarti ditujukan untuk manual payment → adminFee = 0
    const hasUniqueCode = parseFloat(history.uniqueCode || 0) > 0;
    const isManualMethod = history.paymentMethod && history.paymentMethod.startsWith("MANUAL_");
    if (!history.paymentUrl && !history.adminFee && !hasUniqueCode && !isManualMethod) {
      if (rekening.feePolicy === "subsidi" || rekening.feePolicy === "full") {
        history.setDataValue("adminFee", rekening.customerAdminFee || 0);
      }
    }

    // Ambil billing config untuk custom invoice
    const billingConfig = await VendorBilling.findOne({
      where: { userId: vendor.userId },
      attributes: ["invoiceNote", "invoiceFooter", "invoiceTitle", "successMessage", "invoiceConfig"],
      raw: true,
    });

    return res.json({
      success: true,
      isTripay:
        rekening.vendorPaymentType === "tripay" ||
        rekening.vendorPaymentType === "default",
      isFlip: false,
      paymentUrl: history.paymentUrl,
      vendor: {
        ...getCompany.get({ plain: true }),
        feePolicy: rekening.feePolicy,
        customerAdminFee: rekening.customerAdminFee,
        manualPaymentConfig: rekening.manualPaymentConfig,
        invoiceNote: billingConfig?.invoiceNote || null,
        invoiceFooter: billingConfig?.invoiceFooter || null,
        invoiceTitle: billingConfig?.invoiceTitle || null,
        successMessage: billingConfig?.successMessage || null,
        vendor_billings: [billingConfig],
      },
      payment: history,
    });
  } catch (error) {
    console.error(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * SEO endpoint for payment page - returns HTML with meta tags for social media crawlers
 * This endpoint is designed to be called by nginx when detecting crawler user agents
 */
export const seoPaymentPage = async (req, res) => {
  try {
    const { code } = req.query;
    const frontendUrl = process.env.FRONTEND_URL || "https://billing.mybridge.co.id";

    if (!code) {
      return res.redirect(frontendUrl);
    }

    const history = await HistoryPayment.findOne({
      where: { invoiceId: code },
      include: [
        {
          model: Member,
          required: true,
          attributes: ["vendorId"],
          include: {
            model: Vendor,
          },
        },
      ],
    });

    let vendorName = "ISP";
    let vendorLogo = `${frontendUrl}/img/logo.png`;
    let description =
      "Segera selesaikan pembayaran tagihan Anda. Pembayaran mudah, cepat, dan aman.";

    if (history) {
      const company = await CompanyInformation.findOne({
        where: { id: history.member.vendor.companyInformationId },
        attributes: ["name", "vendorLogo"],
        raw: true,
      });

      if (company) {
        vendorName = company.name || vendorName;
        vendorLogo = company.vendorLogo || vendorLogo;
        description = `Segera selesaikan pembayaran tagihan Anda di ${vendorName}. Pembayaran mudah, cepat, dan aman.`;
      }
    }

    const pageUrl = `${frontendUrl}/member_payment?code=${code}`;

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${vendorName}</title>
    
    <!-- SEO Meta Tags -->
    <meta name="description" content="${description}">
    <meta name="robots" content="noindex, nofollow">
    
    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website">
    <meta property="og:url" content="${pageUrl}">
    <meta property="og:title" content="${vendorName} - Invoice Pembayaran">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${vendorLogo}">
    <meta property="og:image:width" content="200">
    <meta property="og:image:height" content="200">
    
    <!-- Twitter -->
    <meta name="twitter:card" content="summary">
    <meta name="twitter:url" content="${pageUrl}">
    <meta name="twitter:title" content="${vendorName} - Invoice Pembayaran">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${vendorLogo}">
    
    <!-- Favicon -->
    <link rel="icon" href="${vendorLogo}">
    <link rel="apple-touch-icon" href="${vendorLogo}">
    
    <!-- Redirect to actual page -->
    <meta http-equiv="refresh" content="0; url=${pageUrl}">
</head>
<body>
    <p>Redirecting to <a href="${pageUrl}">${vendorName}</a>...</p>
</body>
</html>`;

    res.set("Content-Type", "text/html");
    return res.send(html);
  } catch (error) {
    console.error("SEO Payment Page Error:", error);
    const frontendUrl = process.env.FRONTEND_URL || "https://billing.mybridge.co.id";
    return res.redirect(
      `${frontendUrl}/member_payment?code=${req.query.code || ""}`,
    );
  }
};

export async function sendNotifMember(req) {
  const { memberId, historyPayment } = req;
  const t = await db.transaction();

  try {
    const member = await Member.findOne({
      where: { id: memberId },
      include: [
        { model: Users, required: true },
        { model: VendorRegion, as: 'vendorRegion' },
        { model: VendorOdp, as: 'vendor_odp' },
        { model: VendorPackage, as: 'vendor_package' }
      ],
      raw: true,
      nest: true,
      transaction: t,
    });

    if (!member) throw new Error("Member tidak ditemukan");
    const vendor = await Vendor.findOne({
      where: { id: member.vendorId },
      raw: true,
      nest: true,
      transaction: t,
    });

    if (!vendor) throw new Error("Vendor tidak ditemukan");

    const getCompany = await CompanyInformation.findOne({
      where: { userId: vendor.userId },
      transaction: t,
    });

    const getRekening = await RekeningVendor.findOne({
      where: { userId: vendor.userId },
      transaction: t,
    });

    if (getRekening && getRekening.vendorPaymentType === "default" && !req.skipBalance) {
      // Hitung biaya gateway: prioritas dari kolom gatewayFee, fallback ke payload
      let actualGatewayFee = parseFloat(historyPayment.gatewayFee || 0);
      if (actualGatewayFee === 0 && historyPayment.payload) {
        try {
          const payload = typeof historyPayment.payload === "string"
            ? JSON.parse(historyPayment.payload)
            : historyPayment.payload;
          actualGatewayFee = parseFloat(payload.total_fee || payload.fee_merchant || 0);
        } catch (e) {}
      }

      // Vendor dapat totalAmount dikurangi subsidi/free sesuai fee policy
      let netIncrement = parseFloat(historyPayment.totalAmount || 0);
      const feePolicy = getRekening.feePolicy || 'full';

      if (feePolicy === 'subsidi') {
        const cap = parseFloat(getRekening.customerAdminFee || 0);
        // Vendor mensubsidi sebesar cap, sehingga dikurangi dari netIncrement
        netIncrement -= cap;
      } else if (feePolicy === 'free') {
        netIncrement -= actualGatewayFee;
      }
      // full: netIncrement tetap totalAmount

      netIncrement = Math.max(0, netIncrement);

      // Potong biaya platform (khusus WhatsApp Payment)
      if (historyPayment.isPaymentWa) {
        const platformFee = historyPayment.platformFee || 1500;
        netIncrement -= platformFee;
      }

      await Vendor.increment("balance_pending", {
        by: netIncrement,
        where: { id: vendor.id },
        transaction: t,
      });

      await historyPayment.update({ isSettled: false }, { transaction: t });
    }

    await LogActivity.create(
      {
        title: `<span><b>${member.user.name}</b> melakukan pembayaran </span>`,
        method: "SYSTEM",
        payload: JSON.stringify({
          invoiceId: historyPayment.invoiceId,
          historyPaymentId: historyPayment.id,
          amount: new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(historyPayment.amount),
          status: historyPayment.status,
        }),
        icon: "pi pi-wallet",
        severity: "success",
        message: `Pembayaran ${historyPayment.invoiceId} berhasil`,
        action: "payment_subscription",
        userId: vendor.userId,
      },
      { transaction: t },
    );

    await t.commit();

    const getPaymentUpdate = await HistoryPayment.findOne({
      where: { id: historyPayment.id },
    });

    console.log(`[Socket] Emitting member_payment_${historyPayment.invoiceId} with status: ${getPaymentUpdate?.status}`);
    SocketIo.emit(`member_payment_${historyPayment.invoiceId}`, {
      data: getPaymentUpdate,
    });

    // ========== NOTIF VENDOR ==========
    const messageVendor = {
      icon: "success",
      title: `Pembayaran Diterima`,
      message: `${member.user.name} melakukan pembayaran`,
      type: "notif",
      isStore: true,
      store: [
        "vendor/getLogActivity",
        "checkAuth",
        "vendor/getWithdrawHistory",
        "vendor/getSummaryData",
      ],
    };

    await sendNotifUser([vendor.userId], messageVendor);

    await sendNotification({
      title: `${member.user.name} melakukan pembayaran`,
      description: `Pembayaran ${historyPayment.invoiceId} berhasil diterima`,
      slug: "payment_subscription",
      payload: JSON.stringify(historyPayment),
      route: "/transaction/invoice/" + historyPayment.invoiceId,
      userId: vendor.userId,
    });

    // ========== NOTIF MEMBER ==========
    const messageMember = {
      icon: "success",
      title: `Pembayaran Diterima`,
      message: `Pembayaran ${historyPayment.invoiceId} berhasil diterima.`,
      type: "notif",
      notifType: "payment",
      isStore: false,
      store: [],
    };

    await sendNotifUser([member.userId], messageMember);

    await sendNotification({
      title: `Pembayaran ${historyPayment.invoiceId} Sukses`,
      description: `Terima kasih ${member.user.name} telah melakukan pembayaran, silakan cek di menu riwayat transaksi.`,
      slug: "payment_subscription",
      payload: JSON.stringify(historyPayment),
      route: "/member_payment?mobile=t&code=" + historyPayment.invoiceId,
      userId: member.userId,
    });

    // ========== EMAIL ==========
    const vendorBillings = await VendorBilling.findOne({
      where: { userId: vendor.userId },
      raw: true,
      nest: true,
    });

    if (!vendorBillings) return { success: true };

    if (vendorBillings.isWhatsapp && vendorBillings.whatsappModuleId) {
      // Trigger if auto-success is enabled OR if it was manually triggered from checkout (isPaymentWa)
      if (vendorBillings.isWhatsappSuccess) {
        const getModule = await WhatsappModule.findOne({
          where: { id: vendorBillings.whatsappModuleId },
          raw: true,
        });

        if (getModule && member.whatsappNo) {
          if ((getModule.deviceType === "apico" || (getModule.deviceType === "general" && getModule.isWaba)) && vendorBillings.messageWhatsappSuccess) {
            // Apico: kirim originalMessage + replacements + templateName
            const replacements = {
              nama_pelanggan: member.user?.name || member.name || "-",
              id_pelanggan: member.customerCode || "-",
              wilayah: member.vendorRegion?.name || member.vendor_region?.name || "-",
              odp: member.vendor_odp?.name || "-",
              paket: member.vendor_package?.name || "-",
              total: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(
                parseFloat(historyPayment.totalAmount || 0) + parseFloat(historyPayment.adminFee || 0) + parseFloat(historyPayment.uniqueCode || 0)
              ),
              invoice_id: historyPayment.invoiceId,
              company_name: getCompany?.name || "-",
              company_email: getCompany?.email || "-",
              payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${historyPayment.invoiceId}`,
            };
            await WhatsappClient.sendMessage([{
              number: member.whatsappNo,
              message: vendorBillings.messageWhatsappSuccess,
              originalMessage: vendorBillings.messageWhatsappSuccess,
              replacements,
              type: "success",
              templateName: vendorBillings.tplSuccess || undefined,
            }], getModule.token, undefined, getModule.id);
          } else {
            let messageWa = `Terima kasih pembayaran telah di terima dengan invoice ${historyPayment.invoiceId}.`;
            if (vendorBillings.messageWhatsappSuccess) {
              messageWa = formatPaymentSuccessMessage(vendorBillings.messageWhatsappSuccess, member, historyPayment, getCompany);
            }
            if (member.whatsappNo) {
              await WhatsappClient.sendMessage([{ number: member.whatsappNo, message: messageWa }], getModule.token, undefined, getModule.id);
            }
          }
        }
      }
    }

    const smtpData = await VendorSmtp.findOne({
      where: { id: vendorBillings.vendorSmtpId },
      raw: true,
      nest: true,
    });

    if (!smtpData) return { success: true };

    const transports = transporter(
      smtpData.host,
      smtpData.email,
      smtpData.password,
      smtpData.port,
    );

    transports.sendMail({
      from: `${vendor.name} <${smtpData.email}>`,
      to: member.user.email,
      subject: "Pembayaran Diterima",
      context: {
        vendorLogo: vendor.vendorLogo ?? `https://billing.mybridge.co.id/img/logo.png`,
        content: `
                <div style="font-family: Arial, sans-serif;">
                    <p style="text-align:center;font-size:10pt;">Layanan Internet ${vendor.name}</p>
                    <p>Hallo, <strong>${member.user.name}</strong></p>
                    <p>Terima kasih telah melakukan pembayaran. Berikut detail transaksi Anda:</p>
                    <ul style="list-style:none;padding:0;font-size:14px;">
                        <li><strong>Invoice:</strong> ${historyPayment.invoiceId}</li>
                        <li><strong>Nama Pelanggan:</strong> ${member.user.name}</li>
                        <li><strong>ID Pelanggan:</strong> ${member.customerCode}</li>
                        <li><strong>Jumlah Tagihan:</strong> ${new Intl.NumberFormat(
                          "id-ID",
                          {
                            style: "currency",
                            currency: "IDR",
                            maximumFractionDigits: 0,
                          },
                        ).format(historyPayment.amount)}</li>
                    </ul>
                    <p>Salam hangat,<br><strong>${vendor.name}</strong><br>${vendor.email}</p>
                </div>
                `,
      },
      template: "reminder_member",
    }).catch(err => console.error("Email error:", err));


    return { success: true };
  } catch (error) {
    if (!t.finished) {
      await t.rollback();
    }
    console.error(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );

    return {
      success: false,
      message: error.toString(),
    };
  }
}

export const changeMemberActive = async (member) => {
  try {
    const getVendor = await Vendor.findOne({
      where: {
        id: member.vendorId,
      },
    });

    await Member.update(
      {
        isolir: false,
      },
      {
        where: {
          id: member.id,
        },
      },
    );

    if (getVendor.vendorMikrotikId) {
      const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
          id: getVendor.vendorMikrotikId,
        },
      });

      if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
          host: decryptData(getMikrotikConfig.host),
          port: decryptData(getMikrotikConfig.port),
          user: decryptData(getMikrotikConfig.username),
          password: decryptData(getMikrotikConfig.password),
          logging: true,
        });

        await clientMikrotik.connect();
        if(member.isolir){
          await isolateCustomer({
            clientMikrotik: clientMikrotik,
            getMember: member,
            connectionType: member?.["memberType"],
            redirectUrl: "203.194.112.96",
            isolir: false,
            isDisabled: false,
          });
        }
        await clientMikrotik.close();
      }
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

async function sendNotifyUser(historyPayment) {
  try {
    const reseller = await Users.findOne({
      where: {
        id: historyPayment.userId,
      },
      raw: true,
      nest: true,
    });

    if (reseller) {
      const getVendor = await Vendor.findOne({
        where: {
          id: historyPayment.vendorId,
        },
      });

      await Vendor.increment("balance", {
        by: parseFloat(historyPayment.amount),
        where: {
          id: getVendor.id,
        },
      });

      const message = {
        icon: "success",
        title: `Pembayaran Di Terima`,
        message: `${reseller.name} melakukan pembayaran`,
        type: "notif",
        isStore: true,
        store: [
          "vendor/getSummaryData",
          "vendor/getLogActivity",
          "getNotification",
        ],
      };

      await sendNotifUser([reseller.id], message);

      await LogActivity.create({
        title: `<span><b>${reseller.name}</b> melakukan pembayaran </span>`,
        method: "SYSTEM",
        payload: JSON.stringify({
          invoiceId: historyPayment.invoiceId,
          historyPaymentId: historyPayment.id,
          amount: new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(historyPayment.amount),
          status: historyPayment.status,
        }),
        icon: "pi pi-wallet",
        severity: "success",
        message: `Pembayaran ${historyPayment.invoiceId} berhasil diterima`,
        action: "generate_voucher_reseller",
        userId: reseller.userId,
      });

      sendNotification({
        title: `${reseller.name} melakukan pembayaran`,
        description: `Pembayaran ${historyPayment.invoiceId} berhasil di terima`,
        slug: "generate_voucher_reseller",
        payload: JSON.stringify(historyPayment),
        route:
          "/vendor/voucher_reseller/transaction/" + historyPayment.invoiceId,
        userId: reseller.userId,
      });

      const transports = transporter(
        process.env.SMTP_HOST,
        process.env.SMTP_USERNAME,
        process.env.SMTP_PASSWORD,
        process.env.SMTP_PORT,
      );
      transports.sendMail({
        from: `PT. Industri Quality Internasional <${process.env.FROM_MAIL}>`, // sender address
        to: reseller.email, // list of receivers
        subject: "Pembayaran Diterima",
        context: {
          vendorLogo: `https://billing.mybridge.co.id/img/logo.png`,
          content: `<div style="font-family: Arial, sans-serif;">
                    <p style="text-align: center; line-height: 1;"><span style="color: #333333; background-color: #ffffff; font-size: 10pt;">Pembelian Voucher Reseller</span></p>
                    <p style="line-height: 1; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Hallo, </span><strong>${reseller.name}</strong></p>
                    <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">Terimakasih telah melakukan pembayaran berikut adalah detail transaksi anda:</p>
                    <ul style="list-style-type: none; padding: 0; font-size: 14px;">
                    <li style="line-height: 1.5;"><strong>Deskripsi :</strong> ${historyPayment.title}</li>
                    <li style="line-height: 1.5;"><strong>Invoice:</strong> ${historyPayment.invoiceId}</li>
                    <li style="line-height: 1.5;"><strong>Harga:</strong> ${new Intl.NumberFormat(
                      "id-ID",
                      {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      },
                    ).format(historyPayment.amount)}</li>
                    <li style="line-height: 1.5;"><strong>Biaya Layanan :</strong> ${new Intl.NumberFormat(
                      "id-ID",
                      {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      },
                    ).format(historyPayment.adminFee)}</li>
                    <li style="line-height: 1.5;"><strong>Total:</strong> ${new Intl.NumberFormat(
                      "id-ID",
                      {
                        style: "currency",
                        currency: "IDR",
                        maximumFractionDigits: 0,
                      },
                    ).format(
                      historyPayment.amount + historyPayment.adminFee,
                    )}</li>
                    </ul>
                    <p style="font-size: 14px;">Terima kasih atas kepercayaan Anda menggunakan layanan kami.</p>
                    <p style="font-size: 14px;">Salam hangat,<br /><strong>PT. Industri Quality Internasional</strong></p>
                    </div>`,
        },
        template: "reminder_member", // html body
      }).catch(err => console.error("Email error:", err));
    }

    return {
      success: true,
    };
  } catch (error) {
    console.log(error, "ini error");
    return {
      success: false,
      message: "Gagal",
    };
  }
}

// ─────────────────────────────────────────────────────────────
// ENDPOINT GUEST (TANPA AUTH) — Halaman Public Pembayaran
// Porting flow platform: member/payment_method_list & member/billing/payment
// ─────────────────────────────────────────────────────────────

export const guestPaymentMethodList = async (req, res) => {
  try {
    const userId = req.query.userId;

    const getRekening = userId
      ? await RekeningVendor.findOne({ where: { userId } })
      : null;

    const { apiKey } = await resolveTripayCredentials(userId);
    if (!apiKey) {
      return res.json({
        success: false,
        message: "API Key Tripay belum diatur di Pengaturan Pembayaran.",
      });
    }

    const baseURrl = `${tripayApiBase(apiKey)}/merchant/payment-channel`;

    const getList = await axios.get(baseURrl, {
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      timeout: 8000,
    });

    if (getList.data.success) {
      const groupedData = getList.data.data.reduce((acc, curr) => {
        if (!curr.active) return acc;

        // Filter berdasarkan pemilihan vendor (kecuali untuk settings vendor)
        if (
          !req.query.forSetting &&
          getRekening &&
          getRekening.paymentMethodSelected &&
          getRekening.paymentMethodSelected !== "" &&
          getRekening.paymentMethodSelected !== "[]" &&
          getRekening.paymentMethodSelected !== "null"
        ) {
          let selected = [];
          try {
            selected = JSON.parse(getRekening.paymentMethodSelected);
          } catch (e) {
            selected = getRekening.paymentMethodSelected.split(",");
          }

          selected = Array.isArray(selected)
            ? selected.filter((code) => code && code.trim() !== "")
            : [];

          if (selected.length > 0 && !selected.includes(curr.code)) {
            return acc;
          }
        }

        const adjustedFee = curr.total_fee;

        const key = curr.group;
        if (!acc[key]) {
          acc[key] = [];
        }
        acc[key].push({
          group: curr.group,
          code: curr.code,
          name: curr.name,
          icon_url: curr.icon_url,
          active: curr.active,
          fee_customer: curr.fee_customer,
          total_fee: adjustedFee,
        });
        return acc;
      }, {});

      return res.json({
        success: true,
        data: groupedData,
      });
    } else {
      return res.json({
        success: false,
        message: getList.data.message,
      });
    }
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

export const guestBillingPayment = async (req, res) => {
  try {
    const { historyPaymentId, paymentMethod, senderBankType } = req.body;

    const history = await HistoryPayment.findOne({
      where: { id: historyPaymentId },
      include: [
        {
          model: Member,
          required: true,
          attributes: ["customerCode", "id", "price", "vendorId"],
          include: {
            model: Users,
            required: true,
            attributes: ["id", "name", "email"],
          },
        },
      ],
      raw: true,
      nest: true,
    });

    if (!history) {
      return res.json({
        success: false,
        message: "Tagihan tidak di temukan",
      });
    }

    const akhirBulan = getLastDateOfCurrentMonth();

    let vendor = await Vendor.findOne({
      where: { id: history.member.vendorId },
      raw: true,
      nest: true,
    });

    const getRekeneing = await RekeningVendor.findOne({
      where: { userId: vendor.userId },
    });

    if (!getRekeneing) {
      return res.json({
        success: false,
        message: "Konfigurasi pembayaran perusahaan tidak ditemukan",
      });
    }

    vendor["key1"] = getRekeneing.key1;
    vendor["key2"] = getRekeneing.key2;

    const tglSekarang = DateTime.now().setZone("Asia/Jakarta").toFormat("dd");

    // -----------------------------------------------------------------
    // LOGIKA KEBIJAKAN BIAYA ADMIN (3 KONDISI)
    // -----------------------------------------------------------------
    const policy = getRekeneing.feePolicy || "full";
    const adminFeeCap = parseFloat(getRekeneing.customerAdminFee || 0);
    const isManual = paymentMethod && paymentMethod.startsWith("MANUAL_");

    // Manual Payment selalu 0 admin fee
    let finalAdminFee = policy === "free" || isManual ? 0 : adminFeeCap;

    // Jika Bebankan Penuh, fee awalnya 0 (menunggu kalkulasi riil dari gateway).
    if (policy === "full" && !isManual) {
      finalAdminFee = 0;
    }

    const isTripayBased = ["default", "tripay"].includes(
      getRekeneing.vendorPaymentType,
    );
    let actualGatewayFee = 0;
    if (isTripayBased && paymentMethod && !isManual && policy !== "free") {
      try {
        const { apiKey } = await resolveTripayCredentials(vendor.userId);
        if (!apiKey) {
          throw new Error(
            "API Key Tripay belum diatur di Pengaturan Pembayaran.",
          );
        }

        const channelUrl = `${tripayApiBase(apiKey)}/merchant/payment-channel`;

        const channels = await axios.get(channelUrl, {
          headers: { Authorization: `Bearer ${apiKey}`, "Accept-Encoding": "gzip, deflate" },
          timeout: 5000,
        });

        if (channels.data.success) {
          const selectedChannel = channels.data.data.find(
            (c) => c.code === paymentMethod,
          );
          if (selectedChannel && selectedChannel.total_fee) {
            const flat = parseFloat(selectedChannel.total_fee.flat || 0);
            const percent = parseFloat(selectedChannel.total_fee.percent || 0);
            actualGatewayFee = Math.ceil(
              (history.totalAmount + flat) / (1 - percent / 100) -
                history.totalAmount,
            );

            if (policy === "full") {
              finalAdminFee = actualGatewayFee;
            } else if (policy === "subsidi") {
              // Subsidi: Vendor mensubsidi sebesar adminFeeCap dari actualGatewayFee
              finalAdminFee = Math.max(0, actualGatewayFee - adminFeeCap);
            }
          }
        }
      } catch (e) {
        console.error("Error calculating dynamic fee:", e.message);
      }
    }

    // Kode Unik hanya berlaku untuk pembayaran MANUAL.
    // Jika ganti ke Tripay, kode unik harus 0 agar nominal sinkron.
    const activeUniqueCode = isManual
      ? parseFloat(history.uniqueCode || 0)
      : 0;

    const baseAmountBeforeUnique = Math.round(
      parseFloat(history.totalAmount || 0) + parseFloat(finalAdminFee || 0),
    );

    const currentTotalAmount = baseAmountBeforeUnique + activeUniqueCode;

    const parmas = {
      vendor: vendor,
      members: history.member,
      amount: currentTotalAmount,
      akhirBulan: akhirBulan - Number(tglSekarang),
      history: history,
      paymentMethod,
      senderBankType,
      origin: req.headers.origin || process.env.HOST_FRONTEND || "http://localhost:8000",
      finalAdminFee: finalAdminFee,
    };

    let response = {
      success: false,
      paymentUrl: null,
    };

    const payload =
      typeof history.payload === "string"
        ? JSON.parse(history.payload || "{}")
        : history.payload || {};

    // Cek apakah metode yang diminta sama dengan yang sedang aktif DAN nominalnya cocok
    const isSameMethod = paymentMethod === history.paymentMethod;

    // Ambil nominal dari payload gateway sebelumnya (untuk reuse link pembayaran lama jika cocok)
    const oldAmount = parseFloat(payload.amount || payload.gross_amount || 0);
    const isAmountMatch = currentTotalAmount === oldAmount;

    // Jika metode sama dan nominal cocok, kembalikan data yang ada (Reuse)
    if (history.paymentUrl && isSameMethod && isAmountMatch) {
      response["success"] = true;
      response["paymentUrl"] = history.paymentUrl;
      response["data"] = payload;
      // Reuse manual payment only if amount exists in payload
    } else if (isSameMethod && isManual && payload.amount) {
      response["success"] = true;
      response["paymentUrl"] = null;
      // Inject uniqueCode to data for frontend reactive update if it exists in history or payload
      const baseNominal = parseFloat(history.totalAmount || 0);
      const currentUnique = parseFloat(history.uniqueCode || 0);
      const payloadAmount = parseFloat(payload.amount || 0);

      const finalUnique = currentUnique > 0 ? currentUnique : Math.max(0, payloadAmount - baseNominal);
      payload.uniqueCode = finalUnique;

      response["data"] = payload;
    } else {
      // Jika beda metode atau nominal berubah, baru create ke Gateway
      if (isManual) {
        // Manual Payment Logic
        let manualConfig = null;
        try {
          manualConfig =
            typeof getRekeneing.manualPaymentConfig === "string"
              ? JSON.parse(getRekeneing.manualPaymentConfig)
              : getRekeneing.manualPaymentConfig;
        } catch (e) {}

        let generatedVa = "";
        let paymentName = "Transfer Manual";
        let bankName = "";

        const parts = paymentMethod.split("_");
        let subType = parts[2];
        let mId = parts.length === 4 ? parts[3] : parts[2];

        let matched = null;
        if (manualConfig && manualConfig.methods) {
          matched = manualConfig.methods.find((m) => String(m.id) === String(mId));
          if (matched) {
            if (matched.type === "dana") {
              const noHp = matched.phoneNumber;
              if (subType === "DANA") { generatedVa = noHp; paymentName = "DANA App"; bankName = "DANA"; }
              else if (subType === "BCA") { generatedVa = `3901${noHp}`; paymentName = "BCA (DANA VA)"; bankName = "BCA"; }
              else if (subType === "MANDIRI") { generatedVa = `89508${noHp}`; paymentName = "Mandiri (DANA VA)"; bankName = "Mandiri"; }
              else if (subType === "BNI") { generatedVa = `8810${noHp}`; paymentName = "BNI (DANA VA)"; bankName = "BNI"; }
              else if (subType === "BRI") { generatedVa = `88810${noHp}`; paymentName = "BRI (DANA VA)"; bankName = "BRI"; }
            } else if (matched.type === "qris") {
              generatedVa = "";
              paymentName = matched.label || "QRIS";
              bankName = "QRIS";
            } else {
              generatedVa = matched.accountNumber;
              paymentName = `${matched.label || matched.bankName}`;
              bankName = matched.bankName || matched.label;
            }
          }
        }

        const accountName = matched
          ? matched.accountName || matched.ownerName || matched.accountHolder || ""
          : "";

        // --- UNIQUE CODE COLLISION CHECK (khusus Manual Payments) ---
        let uniqueCodeAdded = 0;
        let isUnique = false;
        let attempts = 0;
        const maxAttempts = 50;
        let manualAmount = currentTotalAmount;
        const baseAmount = baseAmountBeforeUnique;

        while (!isUnique && attempts < maxAttempts) {
          if (attempts === 0) {
            // Prioritaskan reuse kode unik yang sudah ada di database
            if (history.uniqueCode > 0) {
              uniqueCodeAdded = parseFloat(history.uniqueCode);
            } else if (history.paymentMethod && history.paymentMethod.startsWith("MANUAL_") && payload.amount) {
              // Fallback legacy: hitung dari payload jika field uniqueCode di DB masih 0
              uniqueCodeAdded = parseFloat(payload.amount) - baseAmount;
            }
          }

          // Jika belum ada kode unik valid atau terjadi tabrakan (attempts > 0), generate baru
          if (uniqueCodeAdded <= 0 || uniqueCodeAdded > 999 || attempts > 0) {
            uniqueCodeAdded = Math.floor(Math.random() * 899) + 100;
          }

          manualAmount = baseAmount + uniqueCodeAdded;

          // Cek apakah nominal ini sudah dipakai invoice PENDING lain di vendor yang sama
          const checkCollision = await HistoryPayment.findOne({
            where: {
              id: { [Op.ne]: history.id },
              status: "PENDING",
              [db.literal("1")]: db.literal(
                `1 AND totalAmount + adminFee + uniqueCode = ${manualAmount}`,
              ),
            },
            include: [
              {
                model: Member,
                where: { vendorId: history.member.vendorId },
                required: true,
              },
            ],
          });

          if (!checkCollision) {
            isUnique = true;
          } else {
            attempts++;
            uniqueCodeAdded = 0;
          }
        }

        let qrUrl = null;
        if (matched && matched.type === "qris") {
          qrUrl = matched.imageUrl || null;
        }

        const resPayload = {
          payment_name: paymentName,
          pay_code: generatedVa,
          account_name: accountName,
          amount: manualAmount,
          uniqueCode: uniqueCodeAdded,
          qr_url: qrUrl,
          instructions: [
            {
              title: "Cara Pembayaran",
              steps:
                matched && matched.type === "qris"
                  ? [
                      "Buka aplikasi e-wallet atau mobile banking yang mendukung QRIS",
                      "Pilih menu <b>Scan QR</b> atau <b>QRIS</b>",
                      "Scan kode QR yang tertera pada halaman ini",
                      `Pastikan nominal pembayaran sesuai dengan total <b>Rp ${manualAmount.toLocaleString("id-ID")}</b>`,
                      "Konfirmasi pembayaran dan masukkan PIN",
                      "Pembayaran akan otomatis diverifikasi oleh sistem dalam 1-5 menit.",
                    ]
                  : [
                      `Buka aplikasi m-banking atau ATM ${bankName || "bank Anda"}`,
                      `Pilih menu Transfer ke ${paymentName.includes("VA") ? "Virtual Account" : "Rekening Bank"}`,
                      `Masukkan nomor tujuan <b>${generatedVa}</b> ${accountName ? `(a.n. ${accountName})` : ""}`,
                      `Masukkan nominal transfer TEPAT sebesar <b>Rp ${manualAmount.toLocaleString("id-ID")}</b> (hingga 3 digit terakhir)`,
                      "Pembayaran akan otomatis diverifikasi oleh sistem dalam 1-5 menit.",
                    ],
            },
          ],
        };

        response = {
          success: true,
          paymentUrl: null,
          data: resPayload,
        };

        await HistoryPayment.update(
          {
            adminFee: finalAdminFee,
            uniqueCode: uniqueCodeAdded,
            gatewayFee: actualGatewayFee,
            paymentMethod: paymentMethod,
            payload: JSON.stringify(resPayload),
          },
          { where: { id: history.id } },
        );
      } else {
        if (!["default", "tripay"].includes(getRekeneing.vendorPaymentType)) {
          return res.json({
            success: false,
            message: "Gateway pembayaran tidak didukung",
          });
        }
        if (getRekeneing.vendorPaymentType === "default") {
          response = await setPaymentStepDirectApi(parmas);
        }
        if (getRekeneing.vendorPaymentType === "tripay") {
          response = await setPaymentTripay(parmas);
        }

        // Update HistoryPayment dengan detail baru jika pembayaran baru dibuat
        if (response.success) {
          await HistoryPayment.update(
            {
              adminFee: finalAdminFee,
              gatewayFee: actualGatewayFee,
              paymentMethod: paymentMethod,
              uniqueCode: 0, // Reset kode unik jika pindah dari manual ke gateway
            },
            { where: { id: history.id } },
          );
        }
      }
    }

    return res.json(response);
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
