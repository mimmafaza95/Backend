import VendorPackage from "../../models/VendorPackage.js";
import MappingProfile from "../../models/MappingProfile.js";
import Vendor from "../../models/Vendor.js";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";

export const getPackageList = async (req, res) => {
  try {
    const {
      page = null,
      pageSize = 10,
      search = "",
      type = null,
      packageType = null,
    } = req.query;

    console.log(req, "ini vendorId");
    // Get the vendor for this reseller to find the active Mikrotik
    const vendor = await Vendor.findOne({
      where: { id: req.vendorId },
    });

    if (!vendor || !vendor.vendorMikrotikId) {
      return res.json({
        success: true,
        data: { rows: [], count: 0 },
        vendor,
      });
    }

    let whereCondition = {
      vendorMikrotikId: vendor.vendorMikrotikId,
    };

    if (search) {
      whereCondition[Op.or] = [
        { profile: { [Op.like]: `%${search}%` } },
        { "$vendor_package.name$": { [Op.like]: `%${search}%` } },
      ];
    }

    let packageWhere = {};

    if (packageType) {
      packageWhere["packageType"] = packageType;
    }
    if (type) {
      packageWhere["type"] = type;
    }
    console.log(packageWhere, "ini packageWhere");
    let allWhere = {
      where: whereCondition,
      include: [
        {
          model: VendorPackage,
          where:
            Object.keys(packageWhere).length > 0 ? packageWhere : undefined,
          required: true,
        },
      ],
      order: [["createdAt", "DESC"]],
    };

    if (page) {
      allWhere["limit"] = Number(pageSize);
      allWhere["offset"] = (Number(page) - 1) * Number(pageSize);
    }

    const paket = await MappingProfile.findAndCountAll(allWhere);

    // Flatten the data for easier consumption in frontend
    const rows = paket.rows.map((item) => {
      const data = item.get({ plain: true });
      return {
        id: data.id,
        name: data.vendor_package?.name || data.profile,
        profile: data.profile,
        profileId: data.profileId,
        price: data.vendor_package?.price || 0,
        resellerPrice:
          data.vendor_package?.resellerPrice || data.vendor_package?.price || 0,
        type: data.vendor_package?.type,
        packageType: data.vendor_package?.packageType,
        vendorPackageId: data.vendorPackageId,
        vendorMikrotikId: data.vendorMikrotikId,
      };
    });

    return res.json({
      success: true,
      data: {
        count: paket.count,
        rows: rows,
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
