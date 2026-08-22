import { Op } from "sequelize";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorRegion from "../../models/VendorRegion.js";

export const getIspRegionList = async (req, res) => {
  try {
    const ispId = req.userId;
    const { search } = req.query;

    const companies = await CompanyInformation.findAll({
      where: { ispId },
      attributes: ["id"],
      raw: true,
    });

    const ownCompany = await CompanyInformation.findOne({
      where: { userId: ispId },
      attributes: ["id"],
      raw: true,
    });

    const companyIds = [
      ...companies.map((c) => c.id),
      ...(ownCompany ? [ownCompany.id] : []),
    ].filter(Boolean);

    if (!companyIds.length) {
      return res.json({ success: true, data: [] });
    }

    const where = { companyInformationId: { [Op.in]: companyIds } };
    if (search) where.name = { [Op.like]: `%${search}%` };

    const rows = await VendorRegion.findAll({
      where,
      attributes: ["id", "name", "companyInformationId", "createdAt", "updatedAt"],
      order: [["createdAt", "DESC"]],
    });

    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.json({ success: false, message: error.toString(), data: [] });
  }
};
