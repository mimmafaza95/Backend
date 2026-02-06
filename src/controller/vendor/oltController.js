import snmp from "net-snmp";
import * as Sentry from "@sentry/node";
import SnmpDevice from "../../models/SnmpDevice.js";
import SnmpInterface from "../../models/SnmpInterface.js";

// Ambil daftar semua perangkat SNMP/OLT
export const listDevices = async (req, res) => {
  try {
    const devices = await SnmpDevice.findAll({
      where: {
        // companyInformationId: req.user.companyId // Aktifkan jika ada middleware auth
      },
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
      pollingInterval,
      location,
      vendorRegionId,
    } = req.body;

    const companyId = req.user?.companyInformationId || 1;

    const newDevice = await SnmpDevice.create({
      name,
      ipAddress,
      deviceType: deviceType || "olt",
      vendor,
      snmpVersion: snmpVersion || "v2c",
      snmpPort: snmpPort || 161,
      community: community || "public",
      pollingInterval: pollingInterval || 60,
      location,
      isActive: true,
      companyInformationId: companyId,
      vendorRegionId: vendorRegionId || null,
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

    // Gunakan kredensial dari database
    const session = snmp.createSession(device.ipAddress, device.community, {
      version: device.snmpVersion === "v1" ? snmp.Version1 : snmp.Version2c,
      port: device.snmpPort || 161,
      timeout: 5000,
    });

    const oids = [
      "1.3.6.1.2.1.1.1.0",
      "1.3.6.1.2.1.1.3.0",
      "1.3.6.1.2.1.1.5.0",
    ];

    session.get(oids, (error, varbinds) => {
      if (error) {
        console.error(error);
        return res.status(500).json({
          success: false,
          message: "Gagal terhubung ke OLT: " + error.toString(),
        });
      }

      const data = {
        description: varbinds[0].value.toString(),
        uptime: varbinds[1].value.toString(),
        name: varbinds[2].value.toString(),
        ipAddress: device.ipAddress,
        lastSeenAt: device.lastSeenAt,
      };

      session.close();

      return res.json({
        success: true,
        data: data,
      });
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

// Fungsi untuk simulasi data OLT
export const getOltSimulatorData = async (req, res) => {
  try {
    // Simulasi data OLT
    const simulatedData = {
      deviceInfo: {
        name: "OLT Simulator",
        model: "OLT-SIM-1000",
        uptime: "10 days",
        temperature: "45°C",
      },
      ports: [
        {
          portId: 1,
          status: "active",
          signalStrength: "-20dBm",
          connectedOnus: 8,
        },
        {
          portId: 2,
          status: "active",
          signalStrength: "-22dBm",
          connectedOnus: 6,
        },
      ],
      onus: [
        {
          onuId: "ZTEG-1234",
          status: "online",
          distance: "1.2km",
          rxPower: "-18dBm",
          txPower: "-12dBm",
        },
      ],
    };

    return res.json({
      success: true,
      data: simulatedData,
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

// Fungsi untuk sinkronisasi interface OLT (Discovery)
export const syncOltInterfaces = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const device = await SnmpDevice.findByPk(deviceId);

    if (!device) {
      return res
        .status(404)
        .json({ success: false, message: "Device tidak ditemukan" });
    }

    const session = snmp.createSession(device.ipAddress, device.community, {
      version: device.snmpVersion === "v1" ? snmp.Version1 : snmp.Version2c,
      port: device.snmpPort || 161,
    });

    const ifData = new Map(); // ifIndex -> { name, desc, type }

    // Helper untuk mempromisikan walk subtree
    const walk = (oid, fieldName) => {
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

    // 1. Walk ifDescr (Nama Port)
    await walk("1.3.6.1.2.1.2.2.1.2", "name");
    // 2. Walk ifAlias (Deskripsi/Label Port)
    await walk("1.3.6.1.2.1.31.1.1.1.18", "description");
    // 3. Walk ifType (Tipe Port)
    await walk("1.3.6.1.2.1.2.2.1.3", "type");

    session.close();

    // Siapkan data untuk bulk upsert
    const interfaces = Array.from(ifData.values()).map((item) => ({
      snmpDeviceId: device.id,
      ifIndex: item.ifIndex,
      name: item.name || `Interface ${item.ifIndex}`,
      description: item.description || "",
      type: item.type ? item.type.toString() : "6", // default ethernet
      isMonitoring: true,
    }));

    // Simpan ke database
    // Kita gunakan loop atau bulk create dengan updateOnDuplicate jika didukung
    for (const iface of interfaces) {
      await SnmpInterface.upsert(iface, {
        where: { snmpDeviceId: device.id, ifIndex: iface.ifIndex },
      });
    }

    return res.json({
      success: true,
      message: `Berhasil menemukan ${interfaces.length} interface`,
      data: interfaces,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
