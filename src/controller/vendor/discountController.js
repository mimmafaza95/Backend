import DiscountMasters from "../../models/DiscountMasters.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { handleError } from "../../helper/HelperAll.js";
import { Op } from "sequelize";

/**
 * Get all discount masters for the vendor
 */
export const getDiscountList = async (req, res) => {
  try {
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const discountList = await DiscountMasters.findAll({
      where: {
        companyInformationId: getCompany.id,
      },
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: discountList,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * Get active discounts (for dropdown selection)
 */
export const getActiveDiscounts = async (req, res) => {
  try {
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const today = new Date().toISOString().split("T")[0];

    const discountList = await DiscountMasters.findAll({
      where: {
        companyInformationId: getCompany.id,
        isActive: true,
        [Op.or]: [
          // No date restriction
          {
            startDate: null,
            endDate: null,
          },
          // Within date range
          {
            startDate: { [Op.lte]: today },
            endDate: { [Op.gte]: today },
          },
          // Only start date, no end date
          {
            startDate: { [Op.lte]: today },
            endDate: null,
          },
          // Only end date, no start date
          {
            startDate: null,
            endDate: { [Op.gte]: today },
          },
        ],
      },
      order: [["name", "ASC"]],
    });

    return res.json({
      success: true,
      data: discountList,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * Create new discount master
 */
export const createDiscount = async (req, res) => {
  try {
    const {
      name,
      description,
      discountType,
      discountValue,
      startDate,
      endDate,
      durationMonths,
      isActive,
    } = req.body;

    // Validation
    if (!name || name.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "Nama diskon wajib diisi",
      });
    }

    if (!discountValue || discountValue <= 0) {
      return res.status(400).json({
        success: false,
        message: "Nilai diskon harus lebih dari 0",
      });
    }

    if (discountType === "percentage" && discountValue > 100) {
      return res.status(400).json({
        success: false,
        message: "Persentase diskon tidak boleh lebih dari 100%",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const createData = await DiscountMasters.create({
      name: name.trim(),
      description: description?.trim() || null,
      discountType: discountType || "percentage",
      discountValue,
      startDate: startDate || null,
      endDate: endDate || null,
      durationMonths: durationMonths || null,
      isActive: isActive !== undefined ? isActive : true,
      companyInformationId: getCompany.id,
    });

    return res.json({
      success: true,
      message: "Diskon berhasil dibuat",
      data: createData,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * Update discount master
 */
export const updateDiscount = async (req, res) => {
  try {
    const {
      name,
      description,
      discountType,
      discountValue,
      startDate,
      endDate,
      durationMonths,
      isActive,
    } = req.body;

    const discountId = req.params.id;

    // Validation
    if (!name || name.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "Nama diskon wajib diisi",
      });
    }

    if (!discountValue || discountValue <= 0) {
      return res.status(400).json({
        success: false,
        message: "Nilai diskon harus lebih dari 0",
      });
    }

    if (discountType === "percentage" && discountValue > 100) {
      return res.status(400).json({
        success: false,
        message: "Persentase diskon tidak boleh lebih dari 100%",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    await DiscountMasters.update(
      {
        name: name.trim(),
        description: description?.trim() || null,
        discountType: discountType || "percentage",
        discountValue,
        startDate: startDate || null,
        endDate: endDate || null,
        durationMonths: durationMonths || null,
        isActive: isActive !== undefined ? isActive : true,
        companyInformationId: getCompany.id,
      },
      {
        where: {
          id: Number(discountId),
        },
      },
    );

    const getDiscount = await DiscountMasters.findByPk(discountId);

    return res.json({
      success: true,
      message: "Diskon berhasil diubah",
      data: getDiscount,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * Delete discount master
 */
export const deleteDiscount = async (req, res) => {
  try {
    await DiscountMasters.destroy({
      where: {
        id: req.params.id,
      },
    });

    return res.json({
      success: true,
      message: "Diskon berhasil dihapus",
    });
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * Get discount detail by ID
 */
export const getDiscountDetail = async (req, res) => {
  try {
    const discount = await DiscountMasters.findByPk(req.params.id);

    if (!discount) {
      return res.status(404).json({
        success: false,
        message: "Diskon tidak ditemukan",
      });
    }

    return res.json({
      success: true,
      data: discount,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * Calculate discount amount for a given price and discount
 * Helper function to be used in billing calculations
 */
export const calculateDiscount = (price, discount) => {
  if (!discount || !price) return 0;

  if (discount.discountType === "percentage") {
    return (price * discount.discountValue) / 100;
  } else {
    // Fixed discount, but cannot exceed price
    return Math.min(discount.discountValue, price);
  }
};
