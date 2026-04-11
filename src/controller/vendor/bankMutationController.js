import crypto from "crypto";
import BankMutation from "../../models/BankMutation.js";
import EmailInbox from "../../models/EmailInbox.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import BankMutationService from "../../services/BankMutationService.js";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";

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

/**
 * Get inbox emails from database (not IMAP)
 */
export const getInboxHistory = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, search = "" } = req.query;
    const offset = (page - 1) * pageSize;

    // Only show emails where a bank was detected
    const whereCondition = {
        userId: req.userId,
        bankName: { [Op.ne]: null }
    };

    if (search) {
        whereCondition[Op.or] = [
            { fromEmail: { [Op.like]: `%${search}%` } },
            { subject: { [Op.like]: `%${search}%` } }
        ];
    }

    const { count, rows } = await EmailInbox.findAndCountAll({
      where: whereCondition,
      limit: parseInt(pageSize),
      offset: parseInt(offset),
      order: [["emailDate", "DESC"]],
    });

    return res.json({
      success: true,
      data: rows,
      totalRows: count,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Sync inbox emails from IMAP server to database
 */
export const syncInbox = async (req, res) => {
  try {
    const smtpConfigs = await VendorSmtp.findAll({
      where: {
        userId: req.userId,
        isMutationActive: true,
      },
    });

    if (smtpConfigs.length === 0) {
      return res.json({
        success: false,
        message: "Aktifkan Cek Mutasi pada salah satu email di menu SMTP Setup terlebih dahulu",
      });
    }

    let totalNew = 0;
    let errors = [];

    for (const config of smtpConfigs) {
      if (config.authType === "manual" && !config.imapHost) continue;

      try {
        const result = await BankMutationService.syncInbox(config);
        totalNew += result.newCount;
      } catch (err) {
        console.error(`Error syncing inbox for ${config.email}:`, err);
        errors.push(config.email);
      }
    }

    const message = errors.length > 0
      ? `Sync selesai dengan ${errors.length} error. ${totalNew} email baru ditambahkan.`
      : `Sync selesai. ${totalNew} email baru ditambahkan.`;

    return res.json({
      success: true,
      message,
      newCount: totalNew,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Handle MutasiBank Webhook
 */
export const handleMutasiBankWebhook = async (req, res) => {
  try {
    const signature = req.headers['x-mutasibank-signature'];
    const timestamp = req.headers['x-mutasibank-timestamp'];

    if (!signature || !timestamp) {
      return res.status(401).json({ 
        success: false,
        message: 'Missing signature or timestamp header' 
      });
    }

    // Check timestamp (5 menit tolerance)
    if (Math.abs(Date.now() / 1000 - parseInt(timestamp)) > 300) {
      return res.status(401).json({ 
        success: false,
        message: 'Request expired' 
      });
    }

    // Get raw body
    const payload = JSON.stringify(req.body);

    // Calculate expected signature
    const secret = process.env.MUTASIBANK_WEBHOOK_SECRET;
    if (!secret) {
      console.error('[MutasiBank] WEBHOOK_SECRET not configured');
      return res.status(500).json({ 
        success: false,
        message: 'Server configuration error' 
      });
    }

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');

    // Verify with timingSafeEqual
    const signatureBuffer = Buffer.from(signature, 'hex');
    const expectedBuffer = Buffer.from(expectedSignature, 'hex');

    if (signatureBuffer.length !== expectedBuffer.length || 
        !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
      return res.status(401).json({ 
        success: false,
        message: 'Invalid signature' 
      });
    }

    // Process webhook mutation
    // Format payload dari MutasiBank:
    // {
    //   "id": "mutation_id",
    //   "bank": "BCA",
    //   "account_number": "1234567890",
    //   "amount": 100000,
    //   "type": "CR", // or "DB"
    //   "description": "Transfer from XYZ",
    //   "mutation_date": "2024-01-01T00:00:00Z",
    //   "reference": "REF123"
    // }
    const mutation = req.body;
    
    if (mutation && mutation.id && mutation.amount) {
      // Check if already exists
      const existing = await BankMutation.findOne({
        where: { reference: mutation.id }
      });

      if (!existing) {
        await BankMutation.create({
          userId: 1, // Default - perlu handle via config
          bankName: mutation.bank || 'Unknown',
          accountNumber: mutation.account_number || '',
          amount: parseFloat(mutation.amount),
          type: mutation.type === 'DB' ? 'DB' : 'CR',
          description: mutation.description || '',
          mutationDate: mutation.mutation_date ? new Date(mutation.mutation_date) : new Date(),
          reference: mutation.id
        });

        console.log(`[MutasiBank] New mutation saved: ${mutation.id}`);
      }
    }

    return res.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[MutasiBank] Webhook error:', error);
    return res.status(500).json({ 
      success: false,
      message: error.toString() 
    });
  }
};

/**
 * Fetch mutations from MutasiBank API
 */
export const fetchMutasiBankMutations = async (req, res) => {
  try {
    const apiKey = process.env.MUTASIBANK_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ 
        success: false,
        message: 'MutasiBank API key not configured' 
      });
    }

    const { bankId, dateFrom, dateTo, page = 1, limit = 50 } = req.query;

    const result = await BankMutationService.fetchFromApi(apiKey, {
      bankId,
      dateFrom,
      dateTo,
      page: parseInt(page),
      limit: parseInt(limit)
    });

    return res.json({
      success: true,
      data: result
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ 
      success: false,
      message: error.toString() 
    });
  }
};

/**
 * Get list of connected bank accounts from MutasiBank
 */
export const getMutasiBankAccounts = async (req, res) => {
  try {
    const apiKey = process.env.MUTASIBANK_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ 
        success: false,
        message: 'MutasiBank API key not configured' 
      });
    }

    const result = await BankMutationService.getBankAccounts(apiKey);

    return res.json({
      success: true,
      data: result
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ 
      success: false,
      message: error.toString() 
    });
  }
};
