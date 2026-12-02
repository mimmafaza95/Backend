import * as Sentry from "@sentry/node";
import SocketManager from "../helper/Socket-io.js";
import AccountList from "../models/AccountList.js";
import { Op } from "sequelize";
import HistoryPayment from "../models/HistoryPayment.js";
import VoucherGenerator from "../models/VoucherGenerator.js";
import {
  createJournalData,
  decryptData,
  generateRandomNumber,
} from "../helper/HelperAll.js";
import Vendor from "../models/Vendor.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import { DateTime } from "luxon";
import WhatsappModule from "../models/WhatsappModule.js";
import WhatsappHistory from "../models/WhatsappHistory.js";
import Users from "../models/Users.js";
import { sendNotifUser } from "../helper/WebPush.js";
import VendorPackage from "../models/VendorPackage.js";
import MappingProfile from "../models/MappingProfile.js";
import CompanyInformation from "../models/CompanyInformation.js";

export const receiveMessageDevice = async (req, res) => {
  try {
    const { params } = req.query;
    const { deviceToken, from, message, type, messageId } = req.body;

    if (params != "7h3W0rLd1nY0urH4n") {
      return res.status(400).json({
        success: false,
        message: "Forbidden",
      });
    }

    const getDevice = await WhatsappModule.findOne({
      where: { token: deviceToken },
      include: {
        model: Users,
        include: { model: CompanyInformation },
      },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device not found",
      });
    }

    const savedMessage = await WhatsappHistory.create({
      whatsapp_module_id: getDevice.id,
      from: from,
      to: getDevice.number,
      message: message || "[Media]",
      messageId: messageId || null,
      type: type || "text",
      isIncoming: true,
      status: "read",
    });

    const vendorCode = getDevice?.user?.company_information?.vendorCode;
    const eventName = vendorCode
      ? `whatsapp:new-message:${vendorCode}`
      : "whatsapp:new-message";
    SocketManager.emit(eventName, savedMessage);
    SocketManager.emit("whatsapp:new-message", savedMessage);

    return res.json({
      success: true,
      message: "Pesan diterima",
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const activateUsers = async (req, res) => {
  const { vendorCode, username, mac = null } = req.query;
  try {
    if (vendorCode) {
      const getVendor = await Vendor.findOne({
        where: {
          vendorCode: vendorCode,
          status: 1,
        },
        attributes: ["id", "name", "vendorMikrotikId", "userId"],
        raw: true,
        nest: true,
      });
      if (getVendor) {
        const getUsers = await AccountList.findOne({
          where: {
            username: username,
            vendorId: {
              [Op.like]: `%${getVendor.id}%`,
            },
            memberId: null,
            status: 0,
          },
          include: {
            model: VoucherGenerator,
            required: true,
          },
          raw: true,
          nest: true,
        });
        const getHistory = await HistoryPayment.findOne({
          where: {
            paymentType: "purchase_voucher_generator",
            name: username,
            vendorId: getVendor.id,
          },
        });
        if (getUsers) {
          await AccountList.update(
            {
              status: 1,
            },
            {
              where: {
                id: getUsers.id,
              },
            }
          );

          if (!getHistory) {
            const invoiceId = `TICKET-${generateRandomNumber()}`;
            let bodyCreate = {
              invoiceId: invoiceId,
              title: "Pembelian Voucher",
              name: username,
              status: "SUCCESS",
              paymentType: "purchase_voucher_generator",
              paymentMethod: "Cash",
              referenceId: getUsers?.["id"] || null,
              payload: JSON.stringify({
                accountId: getUsers?.["id"] || username,
              }),
              amount: getUsers.voucher_generator?.["resellerId"]
                ? getUsers.voucher_generator.resellerPrice
                : getUsers.voucher_generator.price,
              totalAmount: getUsers.voucher_generator?.["resellerId"]
                ? getUsers.voucher_generator.resellerPrice
                : getUsers.voucher_generator.price,
              adminFee: 0,
              vendorId: getVendor.id,
              userId: getUsers.voucher_generator?.["resellerId"]
                ? getUsers.voucher_generator.resellerId
                : getUsers.voucher_generator.userId,
            };

            const createHistory = await HistoryPayment.create(bodyCreate);
            if (!getUsers.voucher_generator?.["resellerId"]) {
              await createJournalData(
                createHistory,
                getVendor.id,
                "VG",
                "101",
                "303",
                "in"
              );
            }
          }
        } else {
          // return res.json(getVendor)
          if (getVendor.vendorMikrotikId) {
            const getMikrotik = await VendorMikrotik.findByPk(
              getVendor.vendorMikrotikId
            );
            if (getMikrotik) {
              const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotik.host),
                port: decryptData(getMikrotik.port),
                user: decryptData(getMikrotik.username),
                password: decryptData(getMikrotik.password),
                logging: true,
              });

              await clientMikrotik.connect();

              let getUserList = await clientMikrotik.write(
                "/ip/hotspot/user/print",
                [`?name=${username}`]
              );

              const getCompany = await CompanyInformation.findOne({
                where: {
                  userId: getVendor.userId,
                },
              });

              if (getUserList.length > 0) {
                let userInfo = getUserList[0];

                const getPackage = await VendorPackage.findOne({
                  where: {
                    companyInformationId: getCompany.id,
                  },
                  include: [
                    {
                      model: MappingProfile,
                      where: {
                        profile: userInfo?.["profile"],
                        vendorMikrotikId: getVendor.vendorMikrotikId,
                      },
                      required: true,
                    },
                  ],
                });
                // return res.json(getPackage)

                if (getPackage && !getHistory) {
                  const invoiceId = `TICKET-${generateRandomNumber()}`;
                  let bodyCreate = {
                    invoiceId: invoiceId,
                    title: "Pembelian Voucher",
                    name: username,
                    status: "SUCCESS",
                    paymentType: "purchase_voucher_generator",
                    paymentMethod: "Cash",
                    referenceId: null,
                    payload: JSON.stringify({ accountId: username }),
                    amount: getPackage.price,
                    totalAmount: getPackage.price,
                    adminFee: 0,
                    vendorId: getVendor.id,
                    userId: getVendor.userId,
                  };
                  const createHistorys = await HistoryPayment.create(
                    bodyCreate
                  );
                  await createJournalData(
                    createHistorys,
                    getVendor.id,
                    "VG",
                    "101",
                    "303",
                    "in"
                  );
                }
              }

              await clientMikrotik.close();
            }
          }
        }
      }
    }

    return res.json({
      success: true,
      data: "success",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const receiveUpdateDevice = async (req, res) => {
  try {
    const { params } = req.query;
    const { type, deviceToken } = req.body;
    if (params == "7h3W0rLd1nY0urH4n") {
      console.log(req.body, "masuk erceive");
      const getDevice = await WhatsappModule.findOne({
        where: {
          token: deviceToken,
        },
      });

      if (!getDevice) {
        return res.status(404).json({
          success: false,
          message: "Device not found",
        });
      }

      await WhatsappModule.update(
        {
          status: type == "connected" ? 1 : 0,
        },
        {
          where: {
            token: deviceToken,
          },
        }
      );

      SocketManager.emit(`whatsapp:device-status:${getDevice.userId}`, {
        type,
        deviceToken,
        status: type == "connected" ? 1 : 0,
      });

      SocketManager.emit(`whatsapp:device-status:${getDevice.id}`, {
        type,
        deviceToken,
        status: type == "connected" ? 1 : 0,
      });

      const message = {
        icon: type == "connected" ? "success" : "error",
        title: type == "connected" ? "Berhasil" : "Whatsapp Disconnect",
        message:
          type == "connected"
            ? `Whatsapp berhasil terhubung`
            : "Whatsapp tidak terhubung",
        type: "notif",
        isState: true,
        role: "vendor",
        stateSetType: "set",
        state: {
          key: "qrScan",
          value: type == "connected" ? 1 : 0,
        },
        url: `${process.env.HOST_FRONTEND}/vendor/whatsapp_device`,
        isStore: true,
        store: ["vendor/getWhatsappDevice"],
      };
      await sendNotifUser([getDevice.userId], message);

      return res.json({
        success: true,
        message:
          type == "connected"
            ? "Device berhasil terhubung"
            : "Device Tidak Terhubung",
      });
    } else {
      return res.status(400).json({
        success: false,
        message: "Forbidden",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};
