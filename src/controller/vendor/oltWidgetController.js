import OltWidget from "../../models/OltWidget.js";
import SnmpDevice from "../../models/SnmpDevice.js";
import CompanyInformation from "../../models/CompanyInformation.js";

export const listWidgets = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const widgets = await OltWidget.findAll({
      where: { snmpDeviceId: deviceId, companyInformationId: company.id },
      order: [["position", "ASC"], ["createdAt", "ASC"]],
    });

    return res.json({ success: true, data: widgets });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const createWidget = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { title, command, displayType } = req.body;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const device = await SnmpDevice.findOne({
      where: { id: deviceId, companyInformationId: company.id },
    });
    if (!device) {
      return res
        .status(404)
        .json({ success: false, message: "Device tidak ditemukan" });
    }

    const count = await OltWidget.count({
      where: { snmpDeviceId: deviceId },
    });

    const widget = await OltWidget.create({
      title,
      command,
      displayType: displayType || "raw",
      position: count,
      snmpDeviceId: deviceId,
      companyInformationId: company.id,
    });

    return res.json({
      success: true,
      message: "Card berhasil ditambahkan",
      data: widget,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateWidget = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, command, displayType, lastOutput } = req.body;

    const widget = await OltWidget.findByPk(id);
    if (!widget) {
      return res
        .status(404)
        .json({ success: false, message: "Card tidak ditemukan" });
    }

    await widget.update({ title, command, displayType, lastOutput });

    return res.json({
      success: true,
      message: "Card berhasil diperbarui",
      data: widget,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteWidget = async (req, res) => {
  try {
    const { id } = req.params;
    const widget = await OltWidget.findByPk(id);
    if (!widget) {
      return res
        .status(404)
        .json({ success: false, message: "Card tidak ditemukan" });
    }

    await widget.destroy();

    return res.json({
      success: true,
      message: "Card berhasil dihapus",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const reorderWidgets = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { order } = req.body;

    if (!Array.isArray(order)) {
      return res
        .status(400)
        .json({ success: false, message: "Format order tidak valid" });
    }

    for (let i = 0; i < order.length; i++) {
      await OltWidget.update(
        { position: i },
        { where: { id: order[i], snmpDeviceId: deviceId } }
      );
    }

    return res.json({ success: true, message: "Urutan berhasil diperbarui" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
