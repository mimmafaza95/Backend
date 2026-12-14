import * as Sentry from "@sentry/node";
import SocketManager from "../helper/Socket-io.js";
import AccountList from "../models/AccountList.js";
import { Op } from "sequelize";
import HistoryPayment from "../models/HistoryPayment.js";
import VoucherGenerator from "../models/VoucherGenerator.js";
import {
  createJournalData,
  decryptData,
  decryptSession,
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
import Member from "../models/Member.js";
import MemberSession from "../models/MemberSession.js";
import MemberSessionHistory from "../models/MemberSessionHistory.js";
import MemberMonitoringConfig from "../models/MemberMonitoringConfig.js";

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

/**
 * POST /session_event
 * Webhook dari script on-up/on-down MikroTik (ditanam per profile paket).
 * Auth: header Authorization = vendor.sessionToken (sama dengan /monitoring_receive).
 * Selalu merespons 200 selama auth valid agar router tidak retry.
 */
export const receiveSessionEvent = async (req, res) => {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: "Authorization header missing",
      });
    }

    const sessionRaw = decryptSession(authHeader);
    if (!sessionRaw) {
      return res.status(401).json({
        success: false,
        message: "Invalid session token",
      });
    }

    let dataVendor;
    try {
      dataVendor = JSON.parse(sessionRaw);
    } catch (_) {
      return res.status(401).json({
        success: false,
        message: "Invalid session token",
      });
    }
    if (!dataVendor?.mikrotikId) {
      return res.status(401).json({
        success: false,
        message: "Invalid session token",
      });
    }

    const {
      event,
      username,
      ipAddress,
      macAddress,
      interface: ifName,
      routerIdentity,
    } = req.body || {};

    if (!username || (event !== "up" && event !== "down")) {
      return res.json({ success: false, message: "Payload tidak lengkap" });
    }

    // Resolve router fisik (token bisa berasal dari row clone mitra).
    const tokenRow = await VendorMikrotik.findByPk(dataVendor.mikrotikId, {
      raw: true,
    });
    const physicalId = tokenRow?.sourceMikrotikId || dataVendor.mikrotikId;

    // Semua vendor pemakai router ini (fisik + clone) → pelanggan ISP & mitra.
    const cloneRows = await VendorMikrotik.findAll({
      where: { sourceMikrotikId: physicalId },
      attributes: ["id"],
      raw: true,
    });
    const rowIds = [physicalId, ...cloneRows.map((r) => r.id)];
    const vendors = await Vendor.findAll({
      where: { vendorMikrotikId: { [Op.in]: rowIds } },
      attributes: ["id", "userId"],
      raw: true,
    });
    const vendorIds = vendors.length
      ? vendors.map((v) => v.id)
      : dataVendor.vendorId
        ? [dataVendor.vendorId]
        : [];

    const member = await Member.findOne({
      where: {
        username,
        vendorId: { [Op.in]: vendorIds.length ? vendorIds : [-1] },
      },
      include: [
        { model: Users, as: "user", attributes: ["name"], required: false },
        { model: Vendor, attributes: ["id", "userId"], required: false },
      ],
      order: [["id", "DESC"]],
    });

    // Member tidak ditemukan (akun voucher, dsb.) — bukan error.
    if (!member) {
      return res.json({ success: true, message: "Member tidak ditemukan" });
    }

    // Idempoten: abaikan event identik dalam 5 detik (replay/dobel).
    const lastEvent = await MemberSessionHistory.findOne({
      where: { memberId: member.id },
      order: [["createdAt", "DESC"]],
    });
    if (
      lastEvent &&
      lastEvent.event === event &&
      Date.now() - new Date(lastEvent.createdAt).getTime() < 5000
    ) {
      return res.json({ success: true, message: "Duplikat diabaikan" });
    }

    let durationSec = null;
    if (event === "down" && lastEvent && lastEvent.event === "up") {
      durationSec = Math.max(
        0,
        Math.round(
          (Date.now() - new Date(lastEvent.createdAt).getTime()) / 1000,
        ),
      );
    }

    await MemberSessionHistory.create({
      memberId: member.id,
      memberType: member.memberType,
      username: member.username,
      event,
      ipAddress: ipAddress || null,
      macAddress: macAddress || null,
      interface: ifName || null,
      routerIdentity: routerIdentity || null,
      durationSec,
    });

    // Sinkronkan sesi aktif agar konsisten dengan data polling.
    if (event === "up" && ipAddress) {
      const existingSession = await MemberSession.findOne({
        where: { memberId: member.id, ipAddress },
      });
      if (existingSession) {
        await existingSession.update({
          macAddress: macAddress || null,
          uptime: "0s",
          rxBytes: 0,
          txBytes: 0,
        });
      } else {
        await MemberSession.create({
          memberId: member.id,
          memberType: member.memberType,
          username: member.username,
          ipAddress,
          macAddress: macAddress || null,
          uptime: "0s",
          rxBytes: 0,
          txBytes: 0,
        });
      }
      if (!member.isConnected) {
        await member.update({ isConnected: true });
      }
    } else if (event === "down") {
      const whereSession = { memberId: member.id };
      if (ipAddress) whereSession.ipAddress = ipAddress;
      await MemberSession.destroy({ where: whereSession });

      // Offline hanya bila tidak ada sesi aktif tersisa.
      const remaining = await MemberSession.count({
        where: { memberId: member.id },
      });
      if (remaining === 0 && member.isConnected) {
        await member.update({ isConnected: false });
      }
    }

    // Emit socket: room pemilik pelanggan (ISP / mitra masing-masing).
    const memberOwnerUserId = member.vendor?.userId || dataVendor.userId;
    try {
      let io;
      try {
        io = SocketManager.getIO();
      } catch (_) {
        io = null;
      }

      if (io && memberOwnerUserId) {
        // Toast in-app: kirim payload kaya HANYA bila setting mengizinkan.
        // isActive && (isToastDown untuk down | isToastUp untuk up)
        let allowToast = false;
        try {
          const company = await CompanyInformation.findOne({
            where: { userId: memberOwnerUserId },
            attributes: ["id"],
          });
          if (company) {
            const cfg = await MemberMonitoringConfig.findOne({
              where: { companyInformationId: company.id, scope: "customer" },
            });
            allowToast =
              !!cfg?.isActive &&
              (event === "down" ? !!cfg.isToastDown : !!cfg.isToastUp);
          }
        } catch (_) {
          allowToast = false;
        }

        const payload = { mikrotikId: physicalId };
        if (allowToast) {
          payload.sessionEvent = event;
          payload.member = {
            id: member.id,
            customerCode: member.customerCode,
            username: member.username,
            name: member.user?.name || member.username,
          };
          payload.durationSec = durationSec;
          payload.routerIdentity = routerIdentity || null;
        }

        io.to(`company_${memberOwnerUserId}`).emit(
          "member:status:update",
          payload,
        );

        // Pemilik router berbeda dari pemilik member → refresh tabel saja.
        if (Number(dataVendor.userId) !== Number(memberOwnerUserId)) {
          io.to(`company_${dataVendor.userId}`).emit("member:status:update", {
            mikrotikId: physicalId,
          });
        }
      }
    } catch (_) {
      // socket belum siap — abaikan
    }

    return res.json({ success: true });
  } catch (error) {
    console.error("receiveSessionEvent error:", error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
