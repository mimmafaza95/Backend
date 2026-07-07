import { Op } from "sequelize";
import DiscountMasters from "../../models/DiscountMasters.js";
import CompanyInformation from "../../models/CompanyInformation.js";

export const getDiscountList = async (req, res) => {
  try {
    const { page = null, pageSize = 10, search = "" } = req.query;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.json({ success: false, message: "Company not found" });

    let where = { companyInformationId: company.id };
    if (search) where.name = { [Op.like]: `%${search}%` };

    const allWhere = { where, order: [["createdAt", "DESC"]] };
    if (page) { allWhere.limit = Number(pageSize); allWhere.offset = (Number(page) - 1) * Number(pageSize); }

    const count = await DiscountMasters.count({ where });
    const rows = await DiscountMasters.findAll(allWhere);

    return res.json({ success: true, data: { count, rows } });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const createDiscount = async (req, res) => {
  try {
    const { name, description, discountType, discountValue, startDate, endDate, durationMonths, isActive } = req.body;
    if (!name) return res.status(400).json({ success: false, message: "Nama diskon wajib diisi" });
    if (!discountValue || discountValue <= 0) return res.status(400).json({ success: false, message: "Nilai diskon harus lebih dari 0" });
    if (discountType === 'percentage' && discountValue > 100) return res.status(400).json({ success: false, message: "Diskon persentase maksimal 100%" });

    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const discount = await DiscountMasters.create({
      name, description: description || null,
      discountType: discountType || 'percentage',
      discountValue,
      startDate: startDate || null,
      endDate: endDate || null,
      durationMonths: durationMonths || null,
      isActive: isActive !== undefined ? isActive : true,
      companyInformationId: company.id,
    });

    return res.status(201).json({ success: true, message: "Diskon berhasil ditambahkan", data: discount });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const updateDiscount = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const discount = await DiscountMasters.findOne({ where: { id, companyInformationId: company.id } });
    if (!discount) return res.status(404).json({ success: false, message: "Diskon tidak ditemukan" });

    const { name, description, discountType, discountValue, startDate, endDate, durationMonths, isActive } = req.body;

    await discount.update({
      name: name || discount.name,
      description: description !== undefined ? description : discount.description,
      discountType: discountType || discount.discountType,
      discountValue: discountValue !== undefined ? discountValue : discount.discountValue,
      startDate: startDate !== undefined ? startDate : discount.startDate,
      endDate: endDate !== undefined ? endDate : discount.endDate,
      durationMonths: durationMonths !== undefined ? durationMonths : discount.durationMonths,
      isActive: isActive !== undefined ? isActive : discount.isActive,
    });

    return res.json({ success: true, message: "Diskon berhasil diupdate", data: discount });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteDiscount = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const discount = await DiscountMasters.findOne({ where: { id, companyInformationId: company.id } });
    if (!discount) return res.status(404).json({ success: false, message: "Diskon tidak ditemukan" });

    await discount.destroy();
    return res.json({ success: true, message: "Diskon berhasil dihapus" });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
