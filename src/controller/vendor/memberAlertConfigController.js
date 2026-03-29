import CompanyInformation from "../../models/CompanyInformation.js";
import MemberAlertConfig from "../../models/MemberAlertConfig.js";
import MemberAlertRecipients from "../../models/MemberAlertRecipients.js";
import MemberAlertMember from "../../models/MemberAlertMember.js";
import { Op } from "sequelize";


export const getMemberAlertConfigs = async (req, res) => {
  try {
    const userId = req.userId;

    const {
      page = 1,
      pageSize = 10,
      search = ''
    } = req.query;

    const limit = parseInt(pageSize);
    const offset = (parseInt(page) - 1) * limit;

    const company = await CompanyInformation.findOne({ where: { userId } });
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // ================= SEARCH CONDITION =================
    const whereCondition = {
      companyInformationId: company.id
    };

    if (search) {
      whereCondition[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { metric: { [Op.like]: `%${search}%` } },
        { severity: { [Op.like]: `%${search}%` } },
        { scope: { [Op.like]: `%${search}%` } }
      ];
    }

    // ================= QUERY =================
    const datas = await MemberAlertConfig.findAndCountAll({
      where: whereCondition,
      include: [
        {
          model: MemberAlertMember,
          as: 'members',
          attributes: ['id', 'memberId']
        },
        {
          model: MemberAlertRecipients,
          attributes: ['id', 'userId']
        }
      ],
      limit,
      offset,
      order: [['createdAt', 'DESC']],
      distinct: true // penting karena join
    });

    // ================= RESPONSE =================
    res.json({
      success: true,
      data: datas,
    });

  } catch (error) {
    console.error('getMemberAlertConfigs error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};


export const getMemberAlertConfigById = async (req, res) => {
  try {
    const { id } = req.params;

    const alert = await MemberAlertConfig.findOne({
      where: { id },
      include: [
        {
          model: MemberAlertMember,
          as: 'members',
          attributes: ['id', 'memberId']
        }
      ]
    });

    if (!alert) {
      return res.status(404).json({ message: 'Alert config not found' });
    }

    res.json({
      success: true,
      data: alert
    });

  } catch (error) {
    console.error('getMemberAlertConfigById error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


export const createMemberAlertConfig = async (req, res) => {
  try {
    const userId = req.userId;

    const {
      name,
      scope,
      memberIds = [], // array
      recipientIds = [],
      memberType,
      metric,
      operator,
      thresholdValue,
      thresholdType,
      durationSec,
      cooldownSec,
      isActive,
      sendWhatsapp,
      sendEmail,
      severity
    } = req.body;

    const company = await CompanyInformation.findOne({ where: { userId } });
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // ================= VALIDATION =================
    if (scope === 'member' && (!Array.isArray(memberIds) || memberIds.length === 0)) {
      return res.status(400).json({ message: 'memberIds wajib jika scope = member' });
    }

    if (scope === 'global' && memberIds.length > 0) {
      return res.status(400).json({ message: 'memberIds harus kosong jika scope = global' });
    }

    // ================= VALIDATION DUPLIKASI =================
    const dupWhereCreate = {
      companyInformationId: company.id,
      scope,
      memberType,
      metric,
      operator,
      thresholdValue,
      thresholdType,
      durationSec: durationSec || null
    };

    const isDuplicateCreate = await MemberAlertConfig.findOne({ where: dupWhereCreate });
    if (isDuplicateCreate) {
      return res.status(400).json({ message: 'Gagal: Aturan peringatan dengan metrik dan kondisi batas yang persis sama sudah ada sebelumnya.' });
    }

    // ================= CREATE ALERT =================
    const alert = await MemberAlertConfig.create({
      name,
      scope,
      companyInformationId: company.id,
      memberType,
      metric,
      operator,
      thresholdValue,
      thresholdType,
      durationSec,
      cooldownSec,
      isActive,
      sendWhatsapp,
      sendEmail,
      severity
    });

    // ================= INSERT PIVOT =================
    if (scope === 'member') {
      const rows = memberIds.map(memberId => ({
        memberAlertConfigId: alert.id,
        memberId
      }));

      await MemberAlertMember.bulkCreate(rows);
    }



    if (recipientIds.length > 0) {
      const rows = recipientIds.map(userId => ({
        memberAlertConfigId: alert.id,
        userId
      }));

      await MemberAlertRecipients.bulkCreate(rows);
    }

    return res.json({
      success: true,
      message: 'Alert config created',
      data: alert
    });

  } catch (error) {
    console.error('createMemberAlertConfig error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};



export const updateMemberAlertConfig = async (req, res) => {
  try {
    const { id } = req.params;

    const {
      name,
      scope,
      memberIds = [],
      recipientIds = [],
      memberType,
      metric,
      operator,
      thresholdValue,
      thresholdType,
      durationSec,
      cooldownSec,
      isActive,
      sendWhatsapp,
      sendEmail,
      severity
    } = req.body;

    const alert = await MemberAlertConfig.findByPk(id);
    if (!alert) {
      return res.status(404).json({ message: 'Alert config not found' });
    }

    // ================= VALIDATION =================
    if (scope === 'member' && (!Array.isArray(memberIds) || memberIds.length === 0)) {
      return res.status(400).json({ message: 'Pelanggan wajib jika scope = Pelanggan' });
    }

    if (scope === 'global' && memberIds.length > 0) {
      return res.status(400).json({ message: 'Pelanggan harus kosong jika scope = global' });
    }

    // ================= VALIDATION DUPLIKASI =================
    const dupWhereUpdate = {
      id: { [Op.ne]: alert.id },
      companyInformationId: alert.companyInformationId,
      scope,
      memberType,
      metric,
      operator,
      thresholdValue,
      thresholdType,
      durationSec: durationSec || null
    };

    const isDuplicateUpdate = await MemberAlertConfig.findOne({ where: dupWhereUpdate });
    if (isDuplicateUpdate) {
      return res.status(400).json({ message: 'Gagal: Aturan peringatan dengan metrik dan kondisi batas yang persis sama sudah ada sebelumnya.' });
    }

    // ================= UPDATE MAIN =================
    await alert.update({
      name,
      scope,
      memberType,
      metric,
      operator,
      thresholdValue,
      thresholdType,
      durationSec,
      cooldownSec,
      isActive,
      sendWhatsapp,
      sendEmail,
      severity
    });

    // ================= UPDATE PIVOT =================
    await MemberAlertMember.destroy({
      where: { memberAlertConfigId: alert.id }
    });

    if (scope === 'member') {
      const rows = memberIds.map(memberId => ({
        memberAlertConfigId: alert.id,
        memberId
      }));

      await MemberAlertMember.bulkCreate(rows);
    }

    await MemberAlertRecipients.destroy({
      where: {
        memberAlertConfigId: alert.id
      }
    })

    if (recipientIds.length > 0) {
      const rows = recipientIds.map(userId => ({
        memberAlertConfigId: alert.id,
        userId
      }));

      await MemberAlertRecipients.bulkCreate(rows);
    }

    res.json({
      success: true,
      message: 'Alert config updated',
      data: alert
    });

  } catch (error) {
    console.error('updateMemberAlertConfig error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


export const deleteMemberAlertConfig = async (req, res) => {
  try {
    const { id } = req.params;

    const alert = await MemberAlertConfig.findByPk(id);
    if (!alert) {
      return res.status(404).json({ message: 'Alert config not found' });
    }

    await alert.destroy(); // pivot auto kehapus (CASCADE)

    res.json({
      success: true,
      message: 'Alert config deleted'
    });

  } catch (error) {
    console.error('deleteMemberAlertConfig error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
