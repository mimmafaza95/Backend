import BroadcastBot from "../../models/BroadcastBot.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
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
import { getAllQueues } from "../../helper/job/registerQueue.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorOdp from "../../models/vendorOdp.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorPackage from "../../models/VendorPackage.js";
import TaxMasters from "../../models/TaxModule.js";
import VendorBilling from "../../models/VendorBilling.js";
import { DateTime } from "luxon";
import HistoryPayment from "../../models/HistoryPayment.js";

const toYearMonth = (d) => {
  if (!d) return null;
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
};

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
      filterBy,
      monthYear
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
      filterBy,
      monthYear: monthYear ? toYearMonth(monthYear) : null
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
    filterBy,
    monthYear
  } = req.body;
  try {
    let bodyCreate = {
      title,
      message,
      targetAll,
      whatsappModuleId,
      vendorId: req.vendorId,
      filterBy,
      monthYear: monthYear ? toYearMonth(monthYear) : null
    };

    const getDevice = await WhatsappModule.findOne({
      where: {
        id: whatsappModuleId,
      },
    });

    // if (autoSend && getDevice.status == 0) {
    //   throw new Error("Device tidak terhubung");
    // }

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
    const id = req.params.id;
    let queue;

    if (isNaN(id) || id.includes("-")) {
      // It's a full queue name
      const allQueues = getAllQueues();
      queue = allQueues.find((q) => q.name === id);
    } else {
      // It's a broadcast ID
      queue = getWhatsappQueue(`${getCompany.vendorCode}-${id}`);
    }

    if (!queue) throw new Error("Antrean tidak ditemukan atau belum aktif");

    const [waiting, active, completed, failed, delayed, paused] =
      await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount(),
        queue.getDelayedCount(),
        queue.isPaused(),
      ]);

    // Get some recent jobs for history if needed
    const completedJobs = await queue.getCompleted(0, 50);
    const failedJobs = await queue.getFailed(0, 50);
    const delayedJobs = await queue.getDelayed(0, 50);
    const activeJobs = await queue.getActive(0, 50);
    const waitingJobs = await queue.getWaiting(0, 50);

    return res.json({
      success: true,
      data: {
        isPaused: paused,
        counts: {
          waiting,
          active,
          completed,
          failed,
          delayed,
          total: waiting + active + completed + failed + delayed,
        },
        history: {
          active: activeJobs.map((job) => ({
            id: job.id,
            data: job.data,
            processedOn: job.processedOn,
            timestamp: job.timestamp,
          })).filter((job) => !job.data?.type?.includes('TRIGGER')),
          waiting: waitingJobs.map((job) => ({
            id: job.id,
            data: job.data,
            timestamp: job.timestamp,
          })).filter((job) => !job.data?.type?.includes('TRIGGER')),
          completed: completedJobs.map((job) => ({
            id: job.id,
            data: job.data,
            finishedOn: job.finishedOn,
            processedOn: job.processedOn,
          })).filter((job) => !job.data.type?.includes('TRIGGER')),
          failed: failedJobs.map((job) => ({
            id: job.id,
            data: job.data,
            failedReason: job.failedReason,
            finishedOn: job.finishedOn,
            processedOn: job.processedOn,
            timestamp: job.timestamp,
          })).filter((job) => !job.data?.type?.includes('TRIGGER')),
          delayed: delayedJobs.map((job) => ({
            id: job.id,
            data: job.data,
            delay: job.delay,
            processedOn: job.timestamp,
            timestamp: job.timestamp,
          })).filter((job) => !job.data?.type?.includes('TRIGGER')),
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

export const getAllQueuesStatus = async (req, res) => {
  try {
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const vendorCode = getCompany.vendorCode;
    const allQueues = getAllQueues();

    // Filter queues that contain this vendor's code strictly
    const companyQueues = allQueues.filter((q) => {
      const parts = q.name.split("-");
      return parts.includes(vendorCode);
    });

    // console.log(companyQueues,'companyQueues')

    const statusList = await Promise.all(
      companyQueues.map(async (queue) => {
        const [waiting, active, completed, failed, delayed, paused] =
          await Promise.all([
            queue.getWaitingCount(),
            queue.getActiveCount(),
            queue.getCompletedCount(),
            queue.getFailedCount(),
            queue.getDelayedCount(),
            queue.isPaused(),
          ]);

        // Attempt to find a matching broadcast title if it's a broadcast queue
        let displayName = queue.name;
        if (queue.name.startsWith("whatsappListQueue-")) {
          const broadcastId = queue.name.split("-").pop();
          if (!isNaN(broadcastId)) {
            const bot = await BroadcastBot.findByPk(broadcastId);
            if (bot) displayName = `Broadcast: ${bot.title}`;
          }
        } else if (queue.name.startsWith("billingQueue-")) {
          displayName = "Notifikasi Tagihan (Billing)";
        } else if (queue.name.startsWith("SuspendMember-")) {
          displayName = "Notifikasi Isolir (Suspend)";
        }

        return {
          id: queue.name, // Use full name as ID for management
          name: queue.name,
          displayName: displayName,
          isPaused: paused,
          counts: {
            waiting,
            active,
            completed,
            failed,
            delayed,
            total: waiting + active + completed + failed + delayed,
          },
        };
      }),
    );

    return res.json({
      success: true,
      data: statusList,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const retryFailedJobs = async (req, res) => {
  try {
    const id = req.params.id;
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    let queue;
    if (isNaN(id) || id.includes("-") || id.includes("ListQueue")) {
      const allQueues = getAllQueues();
      queue = allQueues.find((q) => q.name === id);
    } else {
      queue = getWhatsappQueue(`${getCompany.vendorCode}-${id}`);
    }

    if (!queue) throw new Error("Antrean tidak ditemukan");

    const failedJobs = await queue.getFailed();
    await Promise.all(failedJobs.map((job) => job.retry()));

    return res.json({
      success: true,
      message: `${failedJobs.length} pekerjaan yang gagal telah dikirim ulang`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const pauseQueue = async (req, res) => {
  try {
    const id = req.params.id;
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    let queue;
    if (isNaN(id) || id.includes("-") || id.includes("ListQueue")) {
      const allQueues = getAllQueues();
      queue = allQueues.find((q) => q.name === id);
    } else {
      queue = getWhatsappQueue(`${getCompany.vendorCode}-${id}`);
    }

    if (!queue) throw new Error("Antrean tidak ditemukan");

    const isPaused = await queue.isPaused();
    if (isPaused) {
      await queue.resume();
    } else {
      await queue.pause();
    }

    return res.json({
      success: true,
      message: isPaused ? "Antrean dilanjutkan" : "Antrean ditunda",
      isPaused: !isPaused,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const removeJob = async (req, res) => {
  try {
    const id = req.params.id;
    const jobId = req.params.jobId
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    let queue;
    if (isNaN(id) || id.includes("-") || id.includes("ListQueue")) {
      const allQueues = getAllQueues();
      queue = allQueues.find((q) => q.name === id);
    } else {
      queue = getWhatsappQueue(`${getCompany.vendorCode}-${id}`);
    }

    if (!queue) throw new Error("Antrean tidak ditemukan");

    const job = await queue.getJob(jobId);

    if (job) {
      await job.remove();
      return res.json({
        success: true,
        message: "Pekerjaan berhasil dihapus",
      });
    }

    return res.status(404).json({
      success: false,
      message: "Pekerjaan tidak ditemukan",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const clearQueue = async (req, res) => {
  try {
    const id = req.params.id;
    const { type = "failed" } = req.query; // failed, completed, waiting, delayed
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    let queue;
    if (isNaN(id) || id.includes("-") || id.includes("ListQueue")) {
      const allQueues = getAllQueues();
      queue = allQueues.find((q) => q.name === id);
    } else {
      queue = getWhatsappQueue(`${getCompany.vendorCode}-${id}`);
    }

    if (!queue) throw new Error("Antrean tidak ditemukan");

    if (type === "failed") {
      await queue.clean(0, 0, "failed");
    } else if (type === "completed") {
      await queue.clean(0, 0, "completed");
    } else if (type === "all") {
      await queue.drain(true);
      await queue.clean(0, 0, "failed");
      await queue.clean(0, 0, "completed");
      await queue.clean(0, 0, "delayed");
    }

    return res.json({
      success: true,
      message: `Antrean ${type} berhasil dibersihkan`,
    });
  } catch (error) {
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

      const getVendorBilling = await VendorBilling.findOne({
        where: {
          userId: getModule.userId,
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
          {
            model: Vendor,
            required: true,
          },
          {
            model: VendorOdp,
            required: false,
          },
          {
            model: VendorRegion,
            as: "vendorRegion",
            required: false,
          },
          {
            model: VendorPackage,
            required: true,
          },
          {
            model: TaxMasters,
            required: false,
          },
          {
            model: HistoryPayment,
            required: false,
          },
        ],
        order: [[HistoryPayment, 'createdAt', 'DESC']]
      });

      console.log(
        getMember.map((item) => item.id),
        "list member",
      );

      let target = getMember
        .filter((items) => items.whatsappNo)
        .filter((items) => {
          const digits = String(items.whatsappNo).replace(/\D/g, "");
          const norm = digits.startsWith("0")
            ? "62" + digits.slice(1)
            : digits.startsWith("62")
              ? digits
              : "62" + digits;
          return norm.length >= 9;
        })
        .map((item) => {
          const hp = item.history_payments?.[0];
          const harga = parseFloat(item?.price);
          // Gunakan totalAmount dari invoice (sudah termasuk diskon & pajak)
          const invoiceTotal = hp?.totalAmount != null && hp.totalAmount !== ''
            ? parseFloat(hp.totalAmount)
            : null;
          let totalAmount = invoiceTotal ?? harga;

          let taxAmount = 0;
          if (item.taxable && item.tax_master) {
            const taxRate = item.tax_master.percentage / 100;
            const base = invoiceTotal ?? harga;
            if (item?.inclusiveTax) {
              const dpp = +(base / (1 + taxRate)).toFixed(2);
              taxAmount = +(base - dpp).toFixed(2);
            } else {
              taxAmount = +(base * taxRate).toFixed(2);
            }
          }

          let billingDate = item.billingDate || getVendorBilling?.billingDate;

          let suspendDays = item.dueDateInterval ?? getVendorBilling?.numberOfDaySuspend ?? 0;
          let timezone = getCompany?.timeZone || "Asia/Jakarta";

          if (hp?.adminFee) {
            totalAmount += parseFloat(hp.adminFee);
          }

          if (hp?.uniqueCode) {
            totalAmount += parseFloat(hp.uniqueCode);
          }
          
          let now = DateTime.now().setZone(timezone);
          let dueDate = now
            .startOf("month")
            .plus({ days: Number(billingDate) - 1 })
            .plus({ days: Number(suspendDays) });

          let isolirDays = item.isolirInterval || 0;
          let isolirDate = dueDate.plus({ days: Number(isolirDays) });
          let expiredDate = isolirDate.setLocale("id").toFormat("dd MMMM yyyy");

          let jatuhTempo = dueDate.setLocale("id").toFormat("dd MMMM yyyy");

          const replacements = {
            nama_pelanggan: item.user?.name,
            id_pelanggan: item.customerCode,
            wilayah: item.vendorRegion?.name || "-",
            odp: item.vendor_odp?.name || "-",
            paket: item.vendor_package?.name || "-",
            harga_paket: Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
            }).format(item?.price),
            company_email: getCompany?.email || "-",
            company_whatsapp: getCompany?.whatsappNo || "-",
            company_name: getCompany?.name || "-",
            username: item?.username || "-",
            password: item?.password || "-",
            ppn: Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
            }).format(taxAmount),
            total: Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
            }).format(totalAmount),
            jatuh_tempo: jatuhTempo || "-",
            expired_date: expiredDate || "-",
            tanggal_tagihan: billingDate ? `${billingDate} ${now.setLocale("id").toFormat("MMMM yyyy")}` : "-",
            jumlah_tagihan: Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
            }).format(totalAmount),
            contact: getCompany?.whatsappNo || "-",
            payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${item.history_payments?.[0]?.invoiceId}`,
          };
          // paksa jadi string kosong jika null / undefined
          let dataMessage = String(getBot?.message ?? "");

          dataMessage = dataMessage.replace(/\[([^\]]+)\]/g, (match, key) => {
            return replacements[key.trim().toLowerCase()] ?? match;
          });
          return {
            number: formatNumber(item.whatsappNo),
            message: dataMessage,
            invoiceId: null
          };
        });

      console.log(target, "ini target");

      if (getModule.status == 1) {
        if (getModule.deviceType === 'waba_official' || getModule.deviceType === 'apico' || getModule.deviceType === 'general' || getModule.deviceType === 'waba_official') {
          // Direct API: Send directly in background (it's fast and doesn't need human-like delays)
          WhatsappClient.sendMessage(target, getModule.token, undefined, getModule.id).catch(err => {
            console.error(`[OFFICIAL BROADCAST ERROR] Bot ID: ${getBot.id}`, err);
          });
        } else {
          // Scanner/Fonnte: Use job queue with delays to prevent anti-spam bans
          for (let i = 0; i < target.length; i++) {
            let companyCode = `${getCompany.vendorCode}-${getBot.id}`;
            await createJobsWhatsappBroadcast({
              companyId: companyCode,
              token: getModule.token,
              body: [target[i]],
              broadcastId: getBot.id,
              broadcastTitle: getBot.title,
              invoiceId: target[i].invoiceId
            });
          }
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

export const retryCompletedJob = async (req, res) => {
  try {
    const { id: queueName, jobId } = req.params;
    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    let queue;
    if (isNaN(queueName) || queueName.includes("-") || queueName.includes("ListQueue")) {
      const allQueues = getAllQueues();
      queue = allQueues.find((q) => q.name === queueName);
    } else {
      queue = getWhatsappQueue(`${getCompany.vendorCode}-${queueName}`);
    }

    if (!queue) throw new Error("Antrean tidak ditemukan");

    const job = await queue.getJob(jobId);
    if (!job) throw new Error("Pekerjaan tidak ditemukan");

    await queue.add(job.name || "whatsapp-broadcast", job.data, {
      delay: 1000,
      attempts: 3,
      backoff: { type: "exponential", delay: 60000 },
    });

    return res.json({
      success: true,
      message: "Pekerjaan berhasil dikirim ulang",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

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
