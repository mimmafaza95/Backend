import SnmpOid from "../../models/SnmpOid.js";

// Ambil semua daftar OID
export const listOids = async (req, res) => {
  try {
    const { vendor, deviceType } = req.query;

    let whereCondition = {};
    if (vendor) {
      whereCondition.vendor = vendor;
    }
    if (deviceType) {
      whereCondition.deviceType = deviceType;
    }

    const oids = await SnmpOid.findAll({
      where: whereCondition,
    });
    return res.json({
      success: true,
      data: oids,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// Tambah OID baru
export const createOid = async (req, res) => {
  try {
    const { vendor, deviceType, metric, oid, isTable, description } = req.body;

    const newOid = await SnmpOid.create({
      vendor: vendor?.toLowerCase(),
      deviceType: deviceType || "olt",
      metric,
      oid,
      isTable: isTable || false,
      description,
    });

    return res.json({
      success: true,
      message: "OID SNMP berhasil ditambahkan",
      data: newOid,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// Update OID
export const updateOid = async (req, res) => {
  try {
    const { id } = req.params;
    const { vendor, deviceType, metric, oid, isTable, description } = req.body;

    const snmpOid = await SnmpOid.findByPk(id);
    if (!snmpOid) {
      return res
        .status(404)
        .json({ success: false, message: "OID tidak ditemukan" });
    }

    await snmpOid.update({
      vendor: vendor?.toLowerCase(),
      deviceType,
      metric,
      oid,
      isTable,
      description,
    });

    return res.json({
      success: true,
      message: "OID SNMP berhasil diperbarui",
      data: snmpOid,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// Hapus OID
export const deleteOid = async (req, res) => {
  try {
    const { id } = req.params;
    const snmpOid = await SnmpOid.findByPk(id);

    if (!snmpOid) {
      return res
        .status(404)
        .json({ success: false, message: "OID tidak ditemukan" });
    }

    await snmpOid.destroy();

    return res.json({
      success: true,
      message: "OID SNMP berhasil dihapus",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
