import * as Sentry from "@sentry/node";
import PaymentMethod from "../../models/PaymentMethod.js";
import db from "../../config/database.js";
import { Op } from "sequelize";

export const getPaymentMethodList = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "" } = req.query;
    const offset = (page - 1) * pageSize;

    const { count, rows } = await PaymentMethod.findAndCountAll({
      where: {
        name: {
          [Op.like]: `%${search}%`,
        },
      },
      offset: parseInt(offset),
      limit: parseInt(pageSize),
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: {
        count,
        rows,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const createPaymentMethod = async (req, res) => {
  try {
    const data = req.body;
    if (Array.isArray(data)) {
      await PaymentMethod.bulkCreate(data);
    } else {
      await PaymentMethod.create(data);
    }
    return res.json({
      success: true,
      message: "Data berhasil ditambahkan",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (
      error.name === "SequelizeValidationError" ||
      error.name === "SequelizeUniqueConstraintError"
    ) {
      return res.status(400).json({
        success: false,
        message: "validation_error",
        error: error.errors.map((item) => ({
          message: item.message,
          path: item.path,
        })),
      });
    }
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updatePaymentMethod = async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body;
    await PaymentMethod.update(data, { where: { id } });
    return res.json({
      success: true,
      message: "Data berhasil diperbarui",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deletePaymentMethod = async (req, res) => {
  try {
    const { id } = req.params;
    await PaymentMethod.destroy({ where: { id } });
    return res.json({
      success: true,
      message: "Data berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};
