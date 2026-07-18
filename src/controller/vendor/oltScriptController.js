import { Op } from "sequelize";
import OltScript from "../../models/OltScript.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import SnmpDevice from "../../models/SnmpDevice.js";

export const listScripts = async (req, res) => {
  try {
    const { vendor, deviceId, connectionType } = req.query;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const where = { companyInformationId: company.id };

    if (deviceId) {
      where[Op.or] = [
        { snmpDeviceId: deviceId },
        { snmpDeviceId: null },
      ];
    }

    if (vendor) where.vendor = vendor;
    if (connectionType) where.connectionType = connectionType;

    const scripts = await OltScript.findAll({
      where,
      include: [
        {
          model: SnmpDevice,
          attributes: ["id", "name"],
          required: false,
        },
      ],
      order: [["name", "ASC"]],
    });

    return res.json({ success: true, data: scripts });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const createScript = async (req, res) => {
  try {
    const { name, command, vendor, description, deviceId, connectionType } = req.body;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (deviceId) {
      const device = await SnmpDevice.findOne({
        where: { id: deviceId, companyInformationId: company.id },
      });
      if (!device) {
        return res.status(400).json({
          success: false,
          message: "Perangkat OLT tidak ditemukan",
        });
      }
    }

    const script = await OltScript.create({
      name,
      command,
      vendor: vendor || "zte",
      description,
      connectionType: connectionType || "ssh",
      snmpDeviceId: deviceId || null,
      companyInformationId: company.id,
    });

    return res.json({
      success: true,
      message: "Script berhasil ditambahkan",
      data: script,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateScript = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, command, vendor, description, deviceId, connectionType } = req.body;

    const script = await OltScript.findByPk(id);
    if (!script) {
      return res
        .status(404)
        .json({ success: false, message: "Script tidak ditemukan" });
    }

    await script.update({
      name,
      command,
      vendor,
      description,
      connectionType,
      snmpDeviceId: deviceId || null,
    });

    return res.json({
      success: true,
      message: "Script berhasil diperbarui",
      data: script,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteScript = async (req, res) => {
  try {
    const { id } = req.params;
    const script = await OltScript.findByPk(id);
    if (!script) {
      return res
        .status(404)
        .json({ success: false, message: "Script tidak ditemukan" });
    }

    await script.destroy();

    return res.json({
      success: true,
      message: "Script berhasil dihapus",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
