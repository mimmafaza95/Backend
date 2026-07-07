import { Op } from "sequelize";
import TaxMasters from "../../models/TaxModule.js";
import CompanyInformation from "../../models/CompanyInformation.js";

export const getTaxList = async (req, res) => {
  try {
    const { page = null, pageSize = 10, search = "" } = req.query;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.json({ success: false, message: "Company not found" });

    let where = { companyInformationId: company.id };
    if (search) where.description = { [Op.like]: `%${search}%` };

    const allWhere = { where, order: [["createdAt", "DESC"]] };
    if (page) { allWhere.limit = Number(pageSize); allWhere.offset = (Number(page) - 1) * Number(pageSize); }

    const count = await TaxMasters.count({ where });
    const rows = await TaxMasters.findAll(allWhere);

    return res.json({ success: true, data: { count, rows } });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const createTax = async (req, res) => {
  try {
    const { description, percentage, isBhpUso, bhpPercentage, usoPercentage, showBhpUso, isActive } = req.body;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const tax = await TaxMasters.create({
      description,
      percentage: percentage || 0,
      isBhpUso: isBhpUso || false,
      bhpPercentage: isBhpUso ? bhpPercentage : null,
      usoPercentage: isBhpUso ? usoPercentage : null,
      showBhpUso: isBhpUso ? (showBhpUso || false) : false,
      isActive: isActive !== undefined ? isActive : true,
      companyInformationId: company.id,
    });

    return res.status(201).json({ success: true, message: "Pajak berhasil ditambahkan", data: tax });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const updateTax = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const tax = await TaxMasters.findOne({ where: { id, companyInformationId: company.id } });
    if (!tax) return res.status(404).json({ success: false, message: "Pajak tidak ditemukan" });

    const { description, percentage, isBhpUso, bhpPercentage, usoPercentage, showBhpUso, isActive } = req.body;

    await tax.update({
      description: description || tax.description,
      percentage: percentage !== undefined ? percentage : tax.percentage,
      isBhpUso: isBhpUso !== undefined ? isBhpUso : tax.isBhpUso,
      bhpPercentage: isBhpUso ? (bhpPercentage !== undefined ? bhpPercentage : tax.bhpPercentage) : null,
      usoPercentage: isBhpUso ? (usoPercentage !== undefined ? usoPercentage : tax.usoPercentage) : null,
      showBhpUso: isBhpUso ? (showBhpUso !== undefined ? showBhpUso : tax.showBhpUso) : false,
      isActive: isActive !== undefined ? isActive : tax.isActive,
    });

    return res.json({ success: true, message: "Pajak berhasil diupdate", data: tax });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteTax = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const tax = await TaxMasters.findOne({ where: { id, companyInformationId: company.id } });
    if (!tax) return res.status(404).json({ success: false, message: "Pajak tidak ditemukan" });

    await tax.destroy();
    return res.json({ success: true, message: "Pajak berhasil dihapus" });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
