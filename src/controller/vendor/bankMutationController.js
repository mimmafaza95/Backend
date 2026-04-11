import BankMutation from "../../models/BankMutation.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import BankMutationService from "../../service/BankMutationService.js";
import * as Sentry from "@sentry/node";

export const getMutations = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "" } = req.query;
    const offset = (page - 1) * pageSize;

    const whereCondition = {
      userId: req.userId,
    };

    if (search) {
      whereCondition[Op.or] = [
        { bankName: { [Op.like]: `%${search}%` } },
        { description: { [Op.like]: `%${search}%` } },
        { reference: { [Op.like]: `%${search}%` } },
      ];
    }

    const { count, rows } = await BankMutation.findAndCountAll({
      where: whereCondition,
      limit: parseInt(pageSize),
      offset: parseInt(offset),
      order: [["mutationDate", "DESC"]],
    });

    return res.json({
      success: true,
      data: rows,
      totalRows: count,
      message: "Success get mutations",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const syncMutations = async (req, res) => {
  try {
    const smtpConfigs = await VendorSmtp.findAll({
      where: { 
        userId: req.userId,
        isMutationActive: true
      },
    });

    if (smtpConfigs.length === 0) {
      return res.json({
        success: false,
        message: "Belum ada email yang diaktifkan untuk Cek Mutasi",
      });
    }

    let allProcessed = [];
    for (const config of smtpConfigs) {
      // Skip if no IMAP settings for manual type
      if (config.authType === "manual" && !config.imapHost) continue;

      try {
        const mutations = await BankMutationService.syncMutations(config);
        allProcessed = allProcessed.concat(mutations);
      } catch (err) {
        console.error(`Error syncing for ${config.email}:`, err);
      }
    }

    return res.json({
      success: true,
      message: `Sync selesai. Terdeteksi ${allProcessed.length} mutasi baru.`,
      newMutations: allProcessed,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deleteMutation = async (req, res) => {
    try {
        const { id } = req.params;
        await BankMutation.destroy({
            where: { id, userId: req.userId }
        });
        return res.json({ success: true, message: "Mutasi berhasil dihapus" });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.toString() });
    }
};

export const getInboxHistory = async (req, res) => {
  try {
    const smtpConfig = await VendorSmtp.findOne({
      where: { 
        userId: req.userId,
        isMutationActive: true
      },
    });

    if (!smtpConfig) {
      return res.json({
        success: false,
        message: "Aktifkan Cek Mutasi pada salah satu email di menu SMTP Setup terlebih dahulu",
      });
    }

    const emails = await BankMutationService.getRawInbox(smtpConfig);

    return res.json({
      success: true,
      data: emails,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};
