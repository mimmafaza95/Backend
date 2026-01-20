import BroadcastBot from "../../models/BroadcastBot.js";
import * as Sentry from "@sentry/node";
import Member from "../../models/Member.js";
import { Op } from "sequelize";
import WhatsappModule from "../../models/WhatsappModule.js";
import LogActivity from "../../models/LogActivity.js";
import Users from "../../models/Users.js";

import {
  createJobsWhatsappBroadcast,
  getWhatsappQueue,
} from "../../helper/job/jobWhatsappBot.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";

export const getListBot = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null } = req.query;

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });
    let whereCondition = {
      companyInformationId: getCompany.id,
    };

    if (search) {
      whereCondition = {
        companyInformationId: getCompany.id,
        [Op.or]: {
          title: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    const getList = await BroadcastBot.findAndCountAll({
      where: whereCondition,
      offset: (Number(page) - 1) * Number(pageSize),
      limit: Number(pageSize),
    });

    return res.json({
      success: true,
      data: getList,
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

export const createBroadcast = async (req, res) => {
  let dataValidate = [];
  try {
    const {
      title,
      memberListId,
      message,
      targetAll,
      whatsappModuleId,
      autoSend,
    } = req.body;

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });
    let bodyCreate = {
      title,
      message,
      targetAll,
      whatsappModuleId,
      companyInformationId: getCompany.id,
    };

    const getDevice = await WhatsappModule.findOne({
      where: {
        id: whatsappModuleId,
      },
    });

    if (autoSend && getDevice.status == 0) {
      throw new Error("Device tidak terhubung");
    }

    // return res.json(bodyCreate)
    if (!whatsappModuleId) {
      dataValidate.push({
        message: "WhatsApp Device wajib di isi",
        path: "whatsappModuleId",
      });
    }

    if (!targetAll) {
      bodyCreate.memberListId = memberListId.toString();
    }

    await BroadcastBot.build({
      title,
      memberListId: bodyCreate.memberListId,
      message,
      targetAll,
    }).validate();
    if (dataValidate.length > 0) {
      throw new Error(JSON.stringify(dataValidate));
    }

    // return res.json(bodyCreate)

    const create = await BroadcastBot.create(bodyCreate);

    res.json({
      success: true,
      message: "Broadcast berhasil di buat",
      data: create,
    });

    if (autoSend) {
      await sendMessageBot({
        params: {
          id: create.id,
        },
        query: {
          type: "backend",
        },
      });
    }
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: [
          ...error.errors.map((item) => {
            return {
              message: item.message,
              path: item.path,
            };
          }),
          ...dataValidate,
        ],
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const updateBot = async (req, res) => {
  let dataValidate = [];
  const {
    title,
    memberListId,
    message,
    targetAll,
    whatsappModuleId,
    autoSend,
  } = req.body;
  try {
    let bodyCreate = {
      title,
      message,
      targetAll,
      whatsappModuleId,
      vendorId: req.vendorId,
    };

    const getDevice = await WhatsappModule.findOne({
      where: {
        id: whatsappModuleId,
      },
    });

    if (autoSend && getDevice.status == 0) {
      throw new Error("Device tidak terhubung");
    }

    if (!whatsappModuleId) {
      dataValidate.push({
        message: "WhatsApp Device wajib di isi",
        path: "whatsappModuleId",
      });
    }

    if (!targetAll) {
      bodyCreate.memberListId = memberListId.toString();
    }

    await BroadcastBot.build({
      title,
      memberListId: bodyCreate.memberListId,
      message,
      targetAll,
    }).validate();
    if (dataValidate.length > 0) {
      throw new Error(JSON.stringify(dataValidate));
    }
    const bot = await BroadcastBot.update(bodyCreate, {
      where: { id: req.params.id },
    });

    res.json({
      success: true,
      message: "Pesan berhasil di ubah",
    });

    if (autoSend) {
      await sendMessageBot({
        params: {
          id: Number(req.params.id),
        },
        query: {
          type: "backend",
        },
      });
    }
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: [
          ...error.errors.map((item) => {
            return {
              message: item.message,
              path: item.path,
            };
          }),
          ...dataValidate,
        ],
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const deleteBot = async (req, res) => {
  try {
    const id = req.params.id;
    await BroadcastBot.destroy({
      where: {
        id: id,
      },
    });
    return res.json({
      success: true,
      message: "Pesan berhasil di hapus",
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

export const getQueueStatus = async (req, res) => {
  try {
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });
    const broadcastId = req.params.id;
    const queue = getWhatsappQueue(`${getCompany.vendorCode}-${broadcastId}`);
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getCompletedCount(),
      queue.getFailedCount(),
      queue.getDelayedCount(),
    ]);

    // Get some recent jobs for history if needed
    const completedJobs = await queue.getCompleted(0, 10);
    const failedJobs = await queue.getFailed(0, 10);
    const delayedJobs = await queue.getDelayed(0, 10);

    return res.json({
      success: true,
      data: {
        counts: {
          waiting,
          active,
          completed,
          failed,
          delayed,
          total: waiting + active + completed + failed + delayed,
        },
        history: {
          completed: completedJobs.map((job) => ({
            id: job.id,
            data: job.data,
            finishedOn: job.finishedOn,
            processedOn: job.processedOn,
          })),
          failed: failedJobs.map((job) => ({
            id: job.id,
            data: job.data,
            failedReason: job.failedReason,
            finishedOn: job.finishedOn,
          })),
          delayed: delayedJobs.map((job) => ({
            id: job.id,
            data: job.data,
            delay: job.delay,
            processedOn: job.timestamp,
          })),
        },
      },
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const sendMessageBot = async (req, res) => {
  const botId = req.params.id;
  const fromType = req.query.type;
  try {
    const getBot = await BroadcastBot.findOne({
      where: {
        id: botId,
      },
      raw: true,
      nest: true,
    });

    if (getBot) {
      const getModule = await WhatsappModule.findOne({
        where: {
          id: getBot.whatsappModuleId,
        },
      });
      const getCompany = await CompanyInformation.findByPk(
        getBot.companyInformationId,
      );
      const getVendorAll = await Vendor.findAll({
        where: {
          companyInformationId: getBot.companyInformationId,
        },
      });

      let whereCondition = {
        vendorId: {
          [Op.in]: getVendorAll.map((item) => item.id),
        },
      };

      if (!getBot.targetAll) {
        let listId = getBot.memberListId.split(",").map((item) => Number(item));
        whereCondition = {
          id: {
            [Op.in]: listId,
          },
        };
      }

      const getMember = await Member.findAll({
        where: whereCondition,
        include: [
          {
            model: Users,
            required: true,
          },
        ],
        raw: true,
        nest: true,
      });

      console.log(
        getMember.map((item) => item.id),
        "list member",
      );

      const dataNomor = getMember.map((item) => {
        return {
          number: item.whatsappNo,
          name: item.user.name,
          customerCode: item.customerCode,
        };
      });

      let target = dataNomor
        .filter((items) => items.number)
        .map((item) => {
          const replacements = {
            nama_pelanggan: item.name,
            kode_pelanggan: item.customerCode,
          };

          // paksa jadi string kosong jika null / undefined
          let dataMessage = String(getBot?.message ?? "");

          dataMessage = dataMessage.replace(/\[([^\]]+)\]/g, (match, key) => {
            return replacements[key] ?? match;
          });

          return {
            number: formatNumber(item.number),
            message: dataMessage,
          };
        });

      console.log(target, "ini target");

      let bagiArrays = bagiArray(target, 50);

      if (getModule.status == 1) {
        const delay = (ms) => new Promise((res) => setTimeout(res, ms));
        for (let i = 0; i < bagiArrays.length; i++) {
          let companyCode = `${getCompany.vendorCode}-${getBot.id}`;
          await createJobsWhatsappBroadcast({
            companyId: companyCode,
            token: getModule.token,
            body: bagiArrays[i],
            broadcastId: getBot.id,
            broadcastTitle: getBot.title,
          });

          await delay(3000);
        }

        if (fromType === "backend") {
          return {
            success: true,
          };
        } else {
          return res.json({
            success: true,
            message: "Pesan sedang di kirim",
          });
        }
      } else {
        await LogActivity.create({
          title: "Kirim pesan gagal",
          message: `Sesi whatsapp kadaluwarsa`,
          logType: "send_broadcast",
          method: "GET",
          payload: JSON.stringify({
            botId: getBot.id,
            fromType: fromType,
          }),
          action: "",
          icon: "pi pi-send",
          severity: "danger",
          userId: getModule.userId,
        });

        if (fromType === "backend") {
          return {
            success: false,
          };
        } else {
          return res.json({
            success: false,
            message: "Device Tidak terhubung",
          });
        }
      }
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (fromType === "backend") {
      return {
        success: false,
        message: error.toString(),
      };
    } else {
      return res.json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

function bagiArray(array, ukuran) {
  const hasil = [];
  for (var i = 0; i < array.length; i += ukuran) {
    hasil.push(array.slice(i, i + ukuran));
  }
  return hasil;
}

function formatNumber(number) {
  if (!number) return null; // ⬅️ PENTING

  let cleaned = String(number).replace(/\D/g, "");

  if (cleaned.startsWith("62")) {
    cleaned = "0" + cleaned.slice(2);
  } else if (cleaned.startsWith("0")) {
    // sudah benar
  } else {
    cleaned = "0" + cleaned;
  }

  return cleaned;
}
