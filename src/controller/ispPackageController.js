import IspPackage from "../models/IspPackage.js";
import Sentry from "@sentry/node";

export const getIspPackages = async (req, res) => {
  try {
    const packages = await IspPackage.findAll({
      order: [["price", "ASC"]],
    });

    return res.json({
      success: true,
      data: packages,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
