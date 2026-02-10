import snmp from "net-snmp";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import SnmpDevice from "../../models/SnmpDevice.js";
import SnmpInterface from "../../models/SnmpInterface.js";
import SnmpOnu from "../../models/SnmpOnu.js";
import SnmpOid from "../../models/SnmpOid.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";

// Helper untuk membuat session SNMP (v1, v2c, v3)
const createSnmpSession = (device) => {
  const options = {
    port: device.snmpPort || 161,
    timeout: 10000,
    retries: 1,
  };

  console.log(
    `[SNMP] Creating session for ${device.ipAddress}:${options.port} version ${device.snmpVersion} community ${device.community}`,
  );

  if (device.snmpVersion === "v3") {
    const user = {
      name: device.v3Username,
      level: snmp.SecurityLevel.noAuthNoPriv, // Default level
    };

    // Jika ada password autentikasi
    if (device.v3AuthPassword) {
      user.level = snmp.SecurityLevel.authNoPriv;
      user.authProtocol =
        device.v3AuthProtocol === "SHA"
          ? snmp.AuthProtocols.sha
          : snmp.AuthProtocols.md5;
      user.authKey = device.v3AuthPassword;
    }

    // Jika ada password enkripsi (Privacy)
    if (device.v3PrivPassword) {
      user.level = snmp.SecurityLevel.authPriv;
      user.privProtocol =
        device.v3PrivProtocol === "AES"
          ? snmp.PrivProtocols.aes
          : snmp.PrivProtocols.des;
      user.privKey = device.v3PrivPassword;
    }

    return snmp.createV3Session(device.ipAddress, user, options);
  } else {
    // v1 atau v2c
    options.version =
      device.snmpVersion === "v1" ? snmp.Version1 : snmp.Version2c;
    return snmp.createSession(device.ipAddress, device.community, options);
  }
};

// Ambil daftar semua perangkat SNMP/OLT
export const listDevices = async (req, res) => {
  try {
    const { vendor, deviceType } = req.query;

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    let whereCondition = {
      companyInformationId: getCompany.id,
    };

    if (vendor) {
      whereCondition.vendor = vendor;
    }
    if (deviceType) {
      whereCondition.deviceType = deviceType;
    }

    const devices = await SnmpDevice.findAll({
      where: whereCondition,
    });

    return res.json({
      success: true,
      data: devices,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
// Tambah perangkat SNMP/OLT baru
export const createDevice = async (req, res) => {
  try {
    const {
      name,
      ipAddress,
      deviceType,
      vendor,
      snmpVersion,
      snmpPort,
      community,
      location,
      v3Username,
      v3AuthProtocol,
      v3AuthPassword,
      v3PrivProtocol,
      v3PrivPassword,
    } = req.body;

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const companyId = getCompany.id;

    const newDevice = await SnmpDevice.create({
      name,
      ipAddress,
      deviceType: deviceType || "olt",
      vendor,
      snmpVersion: snmpVersion || "v2c",
      snmpPort: snmpPort || 161,
      community: community || "public",
      location,
      v3Username,
      v3AuthProtocol: v3AuthProtocol || "SHA",
      v3AuthPassword,
      v3PrivProtocol: v3PrivProtocol || "AES",
      v3PrivPassword,
      isActive: true,
      companyInformationId: companyId,
    });

    return res.json({
      success: true,
      message: "Perangkat OLT berhasil ditambahkan",
      data: newDevice,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// Update perangkat SNMP/OLT
export const updateDevice = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      ipAddress,
      deviceType,
      vendor,
      snmpVersion,
      snmpPort,
      community,
      location,
      v3Username,
      v3AuthProtocol,
      v3AuthPassword,
      v3PrivProtocol,
      v3PrivPassword,
    } = req.body;

    const device = await SnmpDevice.findByPk(id);

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Perangkat SNMP tidak ditemukan",
      });
    }

    await device.update({
      name,
      ipAddress,
      deviceType,
      vendor,
      snmpVersion,
      snmpPort,
      community,
      location,
      v3Username,
      v3AuthProtocol,
      v3AuthPassword,
      v3PrivProtocol,
      v3PrivPassword,
    });

    return res.json({
      success: true,
      message: "Perangkat OLT berhasil diperbarui",
      data: device,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// Hapus perangkat SNMP/OLT
export const deleteDevice = async (req, res) => {
  try {
    const { id } = req.params;

    const device = await SnmpDevice.findByPk(id);

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Perangkat SNMP tidak ditemukan",
      });
    }

    // Hapus interface terkait
    await SnmpInterface.destroy({
      where: { deviceId: id },
    });

    // Hapus device
    await device.destroy();

    return res.json({
      success: true,
      message: "Perangkat OLT berhasil dihapus",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const getOltData = async (req, res) => {
  try {
    const { deviceId } = req.params;

    // Cari perangkat berdasarkan ID
    const device = await SnmpDevice.findByPk(deviceId);

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Perangkat SNMP tidak ditemukan",
      });
    }

    // Jika refresh=true, lakukan sinkronisasi real-time via SNMP
    if (req.query.refresh === "true") {
      try {
        // Kita panggil fungsi sync secara internal (tanpa mengirim response dulu)
        // Kita buat helper function atau langsung panggil logika sync
        await performSync(device);
      } catch (syncError) {
        console.error("Auto-sync error:", syncError);
        // Lanjutkan saja, tampilkan data yang ada di DB
      }
    }

    // Ambil 10 data ONU pertama untuk tampilan awal (lengkap dengan member)
    // Ambil data ONU hanya colum tertentu untuk hitung statistik (lebih ringan)
    const allOnusForStats = await SnmpOnu.findAll({
      where: { deviceId: device.id },
      attributes: ["onuRegistrationStatus", "onuRxPower"],
    });

    // Ambil data interface dari database
    const interfaces = await SnmpInterface.findAll({
      where: { deviceId: device.id },
    });

    // Inisialisasi data response
    const data = {
      id: device.id,
      name: device.name,
      ipAddress: device.ipAddress,
      lastSeenAt: device.lastSeenAt,
      vendor: device.vendor,
      deviceType: device.deviceType,
      cpuUsage: device.cpuUsage,
      memoryUsage: device.memoryUsage,
      chassisTemp: device.chassisTemp,
      fanStatus: device.fanStatus,
      uptime: device.uptime,
      onuStats: { total: 0, online: 0, offline: 0, warning: 0 },
      onus: [],
      interfaces: interfaces,
    };

    // Hitung Statistik
    allOnusForStats.forEach((onu) => {
      const status = onu.onuRegistrationStatus;
      const isOnline =
        status == "1" ||
        status == "3" ||
        status == "4" ||
        status == "5" ||
        status === "working" ||
        status === "online" ||
        status === "up";

      if (isOnline) data.onuStats.online++;
      else data.onuStats.offline++;

      if (onu.onuRxPower && parseInt(onu.onuRxPower) < -2700) {
        data.onuStats.warning++;
      }
    });

    data.onuStats.total = allOnusForStats.length;
    data.onus = []; // Kosongkan, karena akan di-load lewat getOltOnus (pagination)

    console.log(
      `Final stats for ${device.name}: total=${data.onuStats.total}, online=${data.onuStats.online}, offline=${data.onuStats.offline}`,
    );

    return res.json({
      success: true,
      data: data,
    });
  } catch (error) {
    console.error("Error fetching OLT data from DB:", error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Fungsi untuk mengambil data dari OLT asli
export const getRealOltData = async (req, res) => {
  try {
    const { ipAddress, community, port = 161 } = req.body;

    // Buat session SNMP
    const session = snmp.createSession(ipAddress, community, {
      port: port,
      timeout: 5000,
      retries: 1,
      transport: "udp4",
    });

    // OID yang umum digunakan untuk OLT
    const oids = [
      "1.3.6.1.2.1.1.1.0", // System Description
      "1.3.6.1.2.1.1.3.0", // System Uptime
      "1.3.6.1.2.1.1.5.0", // System Name
      "1.3.6.1.2.1.2.2.1.2", // Interface Description
      "1.3.6.1.2.1.2.2.1.8", // Interface Operational Status
      "1.3.6.1.4.1.3902.1012.3.28.1.1", // ONU Serial Number (contoh OID untuk ZTE OLT)
    ];

    session.get(oids, (error, varbinds) => {
      if (error) {
        console.error(error);
        return res.json({
          success: false,
          message: "Gagal mengambil data OLT: " + error.toString(),
        });
      }

      const oltData = {
        systemInfo: {},
        interfaces: [],
        onus: [],
      };

      varbinds.forEach((varbind) => {
        if (snmp.isVarbindError(varbind)) {
          console.error(
            `Error pada OID ${varbind.oid}: ${snmp.varbindError(varbind)}`,
          );
        } else {
          // Parse data sesuai OID
          if (varbind.oid === "1.3.6.1.2.1.1.1.0") {
            oltData.systemInfo.description = varbind.value.toString();
          } else if (varbind.oid === "1.3.6.1.2.1.1.3.0") {
            oltData.systemInfo.uptime = varbind.value.toString();
          }
          // Tambahkan parsing untuk OID lainnya
        }
      });

      session.close();

      return res.json({
        success: true,
        data: oltData,
      });
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

// Helper untuk sinkronisasi interface & data OLT (Discovery)
const performSync = async (device) => {
  const session = createSnmpSession(device);

  // Ambil OID dari database berdasarkan vendor & tipe perangkat
  const dbOids = await SnmpOid.findAll({
    where: {
      vendor: device.vendor,
      deviceType: device.deviceType,
    },
  });
  console.log(dbOids, "lalala");
  const oidMap = {};
  dbOids.forEach((o) => {
    oidMap[o.metric] = o.oid;
  });

  // --- 1. Sinkronisasi Interfaces ---
  const ifData = new Map();
  const ifDescrOid = oidMap["ifDescr"] || "1.3.6.1.2.1.2.2.1.2";
  const ifAliasOid = oidMap["ifAlias"] || "1.3.6.1.2.1.31.1.1.1.18";
  const ifTypeOid = oidMap["ifType"] || "1.3.6.1.2.1.2.2.1.3";

  const walkInterface = (oid, fieldName) => {
    return new Promise((resolve) => {
      session.subtree(
        oid,
        (varbinds) => {
          for (const vb of varbinds) {
            const index = vb.oid.split(".").pop();
            if (!ifData.has(index)) ifData.set(index, { ifIndex: index });
            let val = vb.value;
            if (Buffer.isBuffer(val)) val = val.toString();
            ifData.get(index)[fieldName] = val;
          }
        },
        (err) => {
          if (err) console.error(`Walk Error ${oid}:`, err);
          resolve();
        },
      );
    });
  };

  await Promise.all([
    walkInterface(ifDescrOid, "name"),
    walkInterface(ifAliasOid, "description"),
    walkInterface(ifTypeOid, "type"),
  ]);

  const interfaces = Array.from(ifData.values()).map((item) => ({
    deviceId: device.id,
    ifIndex: item.ifIndex,
    name: item.name || `Interface ${item.ifIndex}`,
    description: item.description || "",
    type: item.type ? item.type.toString() : "6",
    isMonitoring: true,
  }));

  const foundIfIndexes = [];
  for (const iface of interfaces) {
    foundIfIndexes.push(iface.ifIndex);
    const existing = await SnmpInterface.findOne({
      where: { deviceId: device.id, ifIndex: iface.ifIndex },
    });
    if (existing) await existing.update(iface);
    else await SnmpInterface.create(iface);
  }

  // Cleanup: Hapus interface yang sudah tidak ada di OLT
  await SnmpInterface.destroy({
    where: {
      deviceId: device.id,
      ifIndex: { [Op.notIn]: foundIfIndexes },
    },
  });

  // --- 2. Sinkronisasi ONUs ---
  const tableOids = dbOids.filter(
    (o) => o.isTable && o.metric.startsWith("onu"),
  );
  if (tableOids.length > 0) {
    const onuMap = new Map();
    const walkOnu = (oid, metric) => {
      return new Promise((resolve) => {
        session.subtree(
          oid,
          (vbs) => {
            for (const vb of vbs) {
              const index = vb.oid.replace(oid + ".", "");
              if (!onuMap.has(index)) onuMap.set(index, { index });
              let val = vb.value;
              if (Buffer.isBuffer(val)) {
                if (metric === "onuSn") val = val.toString("hex").toUpperCase();
                else val = val.toString();
              }
              onuMap.get(index)[metric] = val;
            }
          },
          (err) => {
            if (err)
              console.error(`[SNMP] Walk Error ${metric} (OID: ${oid}):`, err);
            resolve();
          },
        );
      });
    };

    await Promise.all(tableOids.map((o) => walkOnu(o.oid, o.metric)));
    const rawOnus = Array.from(onuMap.values());

    const foundOnuIndexes = [];
    for (const onu of rawOnus) {
      foundOnuIndexes.push(onu.index);
      const payload = {
        deviceId: device.id,
        onuIndex: onu.index,
        onuSn: onu.onuSn,
        onuDescription: onu.onuDescription,
        onuRegistrationStatus:
          onu.onuRegistrationStatus?.toString() || "unknown",
        onuRxPower: onu.onuRxPower?.toString(),
        onuDistance: onu.onuDistance?.toString(),
        lastSeenAt: new Date(),
      };
      const existing = await SnmpOnu.findOne({
        where: { deviceId: device.id, onuIndex: onu.index },
      });

      if (existing) {
        // Hanya update field teknis dari SNMP, biarkan memberId tetap
        await existing.update({
          onuSn: payload.onuSn,
          onuDescription: payload.onuDescription,
          onuRegistrationStatus: payload.onuRegistrationStatus,
          onuRxPower: payload.onuRxPower,
          onuDistance: payload.onuDistance,
          lastSeenAt: payload.lastSeenAt,
        });
      } else {
        await SnmpOnu.create(payload);
      }
    }

    // Cleanup: Hapus ONU yang sudah tidak terdaftar di OLT
    await SnmpOnu.destroy({
      where: {
        deviceId: device.id,
        onuIndex: { [Op.notIn]: foundOnuIndexes },
      },
    });
  }

  // --- 3. Sinkronisasi System Metrics ---
  const systemPayload = { lastSeenAt: new Date() };
  const scalarMetrics = [
    { key: "cpuUsage", metric: "cpuUsage" },
    { key: "memoryUsage", metric: "memoryUsage" },
    { key: "chassisTemp", metric: "chassisTemp" },
    { key: "fanStatus", metric: "fanStatus" },
  ];

  const getScalar = (oid, key) => {
    return new Promise((resolve) => {
      session.get([oid], (err, varbinds) => {
        if (!err && varbinds && varbinds.length > 0) {
          let val = varbinds[0].value;
          if (Buffer.isBuffer(val)) val = val.toString();
          if (key === "cpuUsage" || key === "memoryUsage") {
            const num = parseInt(val);
            if (!isNaN(num)) systemPayload[key] = num;
          } else systemPayload[key] = val;
        }
        resolve();
      });
    });
  };

  const formatTicks = (ticks) => {
    const totalSeconds = Math.floor(parseInt(ticks) / 100);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    return parts.join(" ") || `${totalSeconds}s`;
  };

  const sysUpTimeOid = "1.3.6.1.2.1.1.3.0";
  await new Promise((resolve) => {
    session.get([sysUpTimeOid], (err, varbinds) => {
      if (!err && varbinds.length > 0)
        systemPayload.uptime = formatTicks(varbinds[0].value);
      resolve();
    });
  });

  await Promise.all(
    scalarMetrics
      .filter((m) => oidMap[m.metric])
      .map((m) => getScalar(oidMap[m.metric], m.key)),
  );
  await device.update(systemPayload);
  session.close();
  return {
    interfaceCount: interfaces.length,
    onuCount: tableOids.length > 0 ? Array.from(ifData.values()).length : 0,
  };
};

// Fungsi untuk sinkronisasi interface & data OLT (Discovery)
export const syncOltInterfaces = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const device = await SnmpDevice.findByPk(deviceId);
    if (!device)
      return res
        .status(404)
        .json({ success: false, message: "Device tidak ditemukan" });

    const result = await performSync(device);

    return res.json({
      success: true,
      message: `Sinkronisasi berhasil diperbarui`,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const getOltOnus = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const {
      page = 1,
      limit = 10,
      search = "",
      sortField = "onuIndex",
      sortOrder = "ASC",
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const searchCondition = search
      ? {
          [Op.or]: [
            { onuIndex: { [Op.like]: `%${search}%` } },
            { onuSn: { [Op.like]: `%${search}%` } },
            { onuDescription: { [Op.like]: `%${search}%` } },
            { memberName: { [Op.like]: `%${search}%` } },
            { "$member.username$": { [Op.like]: `%${search}%` } },
          ],
        }
      : {};

    const { count, rows } = await SnmpOnu.findAndCountAll({
      where: {
        deviceId,
        ...searchCondition,
      },
      include: [
        {
          model: Member,
          attributes: ["id", "username", "customerCode"],
          include: [{ model: Users, attributes: ["name"] }],
        },
      ],
      order: [
        [sortField, sortOrder],
        ["id", "ASC"], // Sortir kedua agar urutan data stabil
      ],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });

    return res.json({
      success: true,
      data: rows,
      total: count,
    });
  } catch (error) {
    console.error("Error fetching paginated ONUs:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const mapOnuToMember = async (req, res) => {
  try {
    const { onuId } = req.params;
    const { memberId } = req.body;

    const onu = await SnmpOnu.findByPk(onuId);
    if (!onu)
      return res
        .status(404)
        .json({ success: false, message: "ONU tidak ditemukan" });

    let memberName = null;
    if (memberId) {
      const member = await Member.findByPk(memberId, {
        include: [{ model: Users, attributes: ["name"] }],
      });
      if (member) {
        memberName = member.User?.name || member.user?.name;
      }
    }

    await onu.update({
      memberId: memberId || null,
      memberName: memberName,
    });

    return res.json({
      success: true,
      message: memberId
        ? `Berhasil menghubungkan ke ${memberName || "pelanggan"}`
        : "Berhasil memutuskan hubungan pelanggan",
    });
  } catch (error) {
    console.error("Error mapping ONU:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const searchMembers = async (req, res) => {
  try {
    const { query } = req.query;
    const members = await Member.findAll({
      limit: 10,
      include: [
        {
          model: Users,
          attributes: ["name"],
          where: query ? { name: { [Op.like]: `%${query}%` } } : {},
        },
        {
          model: Vendor,
          required: true,
          where: { userId: req.userId },
        },
      ],
      attributes: ["id", "username", "customerCode"],
    });

    return res.json({
      success: true,
      data: members,
    });
  } catch (error) {
    console.error("Error searching members:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
