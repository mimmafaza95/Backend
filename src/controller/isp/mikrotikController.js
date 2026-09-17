import VendorMikrotik from "../../models/VendorMikrotik.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import UserPermissions from "../../models/UserPermissions.js";
import {
  decryptData,
  encryptData,
  encryptSession,
  generateRandomString,
  generateCodeCustomer,
} from "../../helper/HelperAll.js";
import { createUserSecret, deleteUserSecret } from "../../helper/userSecret.js";
import { RouterOSAPI } from "node-routeros";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";
import AiCustomerAnalysisService from "../../services/AiCustomerAnalysisService.js";

const findIspCompanyIds = async (ispId) => {
  const companies = await CompanyInformation.findAll({
    where: { ispId },
    attributes: ["userId"],
    raw: true,
  });
  return companies.map((c) => c.userId).filter(Boolean);
};

export const getIspMikrotikList = async (req, res) => {
  try {
    const companyUserIds = await findIspCompanyIds(req.userId);
    const ownerIds = [req.userId, ...companyUserIds];

    const mikrotikData = await VendorMikrotik.findAll({
      where: { userId: { [Op.in]: ownerIds } },
      include: {
        model: Vendor,
        required: false,
        attributes: ["id", "name", "vendorCode", "userId"],
      },
      order: [["createdAt", "DESC"]],
      raw: true,
      nest: true,
    });

    const memberCounts = await Member.findAll({
      attributes: [
        "vendorId",
        [Member.sequelize.fn("COUNT", Member.sequelize.col("id")), "total"],
      ],
      group: ["vendorId"],
      raw: true,
    });
    const countMap = {};
    memberCounts.forEach((m) => {
      countMap[m.vendorId] = m.total;
    });

    const companyMap = {};
    const allIds = [...new Set([req.userId, ...companyUserIds])];
    if (allIds.length) {
      const companies = await CompanyInformation.findAll({
        where: { userId: { [Op.in]: allIds } },
        attributes: ["userId", "name"],
        raw: true,
      });
      companies.forEach((c) => {
        companyMap[c.userId] = c.name;
      });
    }

    const result = mikrotikData.map((item) => {
      const vendor = item.Vendor || {};
      const totalCustomer = countMap[vendor.id] || 0;
      return {
        id: item.id,
        name: item.name,
        host: decryptData(item.host),
        port: decryptData(item.port),
        accessType: item.accessType,
        isActive: item.isActive,
        status: item.isActive ? "online" : "offline",
        model: item.model,
        host_remote_router: item.host_remote_router,
        dstPort: item.dstPort,
        vendorId: vendor.id,
        vendorName: vendor.name || companyMap[item.userId] || "",
        userId: item.userId,
        totalCustomer,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getIspMikrotikProfileList = async (req, res) => {
  try {
    const device = await VendorMikrotik.findByPk(req.query.mikrotikId, { raw: true });
    if (!device) return res.status(404).json({ success: false, message: "Perangkat tidak ditemukan" });

    const client = new RouterOSAPI({
      host: decryptData(device.host),
      port: Number(decryptData(device.port)) || 8728,
      user: decryptData(device.username),
      password: decryptData(device.password),
      timeout: 10000,
    });

    await client.connect();
    const type = req.query.type;
    const profiles = type === 'ppoe'
      ? await client.write('/ppp/profile/print')
      : await client.write('/ip/hotspot/user/profile/print');
    await client.close();

    return res.json({ success: true, data: profiles });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getIspMikrotikUserList = async (req, res) => {
  try {
    const device = await VendorMikrotik.findByPk(req.query.mikrotikId, { raw: true });
    if (!device) return res.status(404).json({ success: false, message: "Perangkat tidak ditemukan" });

    const client = new RouterOSAPI({
      host: decryptData(device.host),
      port: Number(decryptData(device.port)) || 8728,
      user: decryptData(device.username),
      password: decryptData(device.password),
      timeout: 10000,
    });

    await client.connect();
    const type = req.query.type;
    let users = [];
    if (type === 'hotspot') {
      users = await client.write('/ip/hotspot/user/print');
    } else if (type === 'ppoe') {
      users = await client.write('/ppp/secret/print');
    } else if (type === 'static') {
      users = await client.write('/ip/address/print');
    }
    await client.close();

    return res.json({ success: true, data: users });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({ success: false, data: [], message: error.toString() });
  }
};

export const createIspMikrotik = async (req, res) => {
  const { name, host, username, password, port = null, accessType } = req.body;

  let params = {
    host: host,
    user: username,
    password: password,
    logging: true,
  };
  if (port) params["port"] = port;

  let clientMikrotik = null;
  try {
    if (accessType === "public") {
      clientMikrotik = new RouterOSAPI(params);
      await clientMikrotik.connect();
    }

    let identity = [{ name: null }];
    if (accessType === "public" && clientMikrotik) {
      identity = await clientMikrotik.write("/system/identity/print");
      await clientMikrotik.close();
      clientMikrotik = null;
    }

    let hostToSave = host || "";
    let usernameVpn = null;
    let passwordVpn = null;

    if (accessType === "privat") {
      usernameVpn = generateRandomString(6);
      passwordVpn = generateRandomString(6);
      const createUSer = await createUserSecret({ username: usernameVpn, password: passwordVpn });
      if (createUSer.success) {
        hostToSave = createUSer.data.host;
      } else {
        return res.status(400).json({
          success: false,
          message: `Gagal membuat VPN user: ${createUSer.message || "Terjadi kesalahan pada server VPN"}`,
        });
      }
    }

    let companyInfo = await CompanyInformation.findOne({ where: { userId: req.userId } });
    if (!companyInfo) {
      companyInfo = await CompanyInformation.create({
        userId: req.userId,
        name: name || "ISP " + req.name,
        email: req.email,
        whatsappNo: "",
        timeZone: "Asia/Jakarta",
        address: "",
        status: 1,
        ispId: req.userId,
      });
    }

    const mikrotikName = identity[0]?.["name"] || name || "Mikrotik";
    const createMikrotiks = await VendorMikrotik.create({
      name: mikrotikName,
      host: encryptData(hostToSave),
      username: encryptData(username),
      password: encryptData(password),
      port: encryptData(port),
      userId: req.userId,
      usernameVpn: usernameVpn ? encryptData(usernameVpn) : null,
      passwordVpn: passwordVpn ? encryptData(passwordVpn) : null,
      isActive: true,
      accessType: accessType,
    });

    const existingVendor = await Vendor.findOne({ where: { userId: req.userId } });

    if (existingVendor) {
      await Vendor.update(
        { vendorMikrotikId: createMikrotiks.id },
        { where: { id: existingVendor.id } }
      );
      const dataSession = encryptSession(
        JSON.stringify({
          userId: req.userId,
          vendorId: existingVendor.id,
          mikrotikId: createMikrotiks.id,
          companyInformationId: companyInfo.id,
        })
      );
      await Vendor.update(
        { sessionToken: dataSession },
        { where: { id: existingVendor.id } }
      );
    } else {
      const createVendor = await Vendor.create({
        userId: req.userId,
        name: mikrotikName,
        email: null,
        vendorCode: generateCodeCustomer(5),
        whatsappNo: null,
        timeZone: companyInfo.timeZone || "Asia/Jakarta",
        status: 1,
        vendorMikrotikId: createMikrotiks.id,
        companyInformationId: companyInfo.id,
      });
      const dataSession = encryptSession(
        JSON.stringify({
          userId: req.userId,
          vendorId: createVendor.id,
          mikrotikId: createMikrotiks.id,
          companyInformationId: companyInfo.id,
        })
      );
      await Vendor.update(
        { sessionToken: dataSession },
        { where: { id: createVendor.id } }
      );
    }

    const getPermission = await UserPermissions.findOne({ where: { userId: req.userId } });
    if (getPermission) {
      let mikrotikList = [createMikrotiks.id];
      if (getPermission.mikrotikAccessList) {
        const existing = getPermission.mikrotikAccessList.split(",").map(Number);
        mikrotikList = mikrotikList.concat(existing);
      }
      await UserPermissions.update(
        { mikrotikAccessList: mikrotikList.toString() },
        { where: { id: getPermission.id } }
      );
    }

    return res.status(201).json({
      success: true,
      message: "Mikrotik berhasil ditambahkan",
    });
  } catch (error) {
    Sentry.captureException(error);
    if (error.name === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error.name,
        error: error.errors.map((item) => ({ message: item.message, path: item.path })),
      });
    }
    return res.status(400).json({ success: false, message: error.toString() });
  } finally {
    if (clientMikrotik) {
      try { await clientMikrotik.close(); } catch (_) {}
    }
  }
};

export const updateIspMikrotik = async (req, res) => {
  const { id } = req.params;
  const { host, username, password, port = null, accessType, name = null } = req.body;

  try {
    const companyUserIds = await findIspCompanyIds(req.userId);
    const ownerIds = [req.userId, ...companyUserIds];
    const getMikrotik = await VendorMikrotik.findByPk(id);
    if (!getMikrotik) {
      return res.status(404).json({ success: false, message: "Mikrotik tidak ditemukan" });
    }
    if (!ownerIds.includes(getMikrotik.userId)) {
      return res.status(403).json({ success: false, message: "Perangkat bukan milik ISP Anda" });
    }

    let identity = [{ name: null }];
    let clientMikrotik = null;

    if (accessType === "public") {
      const connUser = username || decryptData(getMikrotik.username);
      const connPass = password || decryptData(getMikrotik.password);
      const connHost = host || decryptData(getMikrotik.host);
      const connPort = port || decryptData(getMikrotik.port);

      clientMikrotik = new RouterOSAPI({
        host: connHost,
        port: Number(connPort) || undefined,
        user: connUser,
        password: connPass,
      });
      await clientMikrotik.connect();
      identity = await clientMikrotik.write("/system/identity/print");
      await clientMikrotik.close();
      clientMikrotik = null;
    }

    let payload = {
      name: identity[0]?.["name"] || name || getMikrotik.name,
      host: encryptData(host || decryptData(getMikrotik.host)),
      port: encryptData(port || decryptData(getMikrotik.port)),
      accessType,
      isActive: true,
    };

    if (accessType === "privat") {
      const existingVpnUser = decryptData(getMikrotik.usernameVpn);
      const { getListUserSecret } = await import("../../helper/userSecret.js");
      const getListSecret = await getListUserSecret();
      const findUsername = getListSecret.find((val) => val.username === existingVpnUser);

      if (!findUsername) {
        let usernameVpn = generateRandomString(6);
        let passwordVpn = generateRandomString(6);
        const createUSer = await createUserSecret({ username: usernameVpn, password: passwordVpn });
        payload.host = encryptData(createUSer.data.host);
        payload.usernameVpn = encryptData(usernameVpn);
        payload.passwordVpn = encryptData(passwordVpn);
      } else {
        payload.host = encryptData(findUsername.ip);
        payload.usernameVpn = encryptData(findUsername.username);
        payload.passwordVpn = encryptData(findUsername.password);
      }
    }

    if (username) payload.username = encryptData(username);
    if (password) payload.password = encryptData(password);

    await VendorMikrotik.update(payload, { where: { id } });

    return res.json({ success: true, message: "Konfigurasi berhasil diubah" });
  } catch (error) {
    Sentry.captureException(error);
    await VendorMikrotik.update({ isActive: false }, { where: { id } });
    if (error.name === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error.name,
        error: error.errors.map((item) => ({ message: item.message, path: item.path })),
      });
    }
    return res.status(400).json({ success: false, message: error.toString() });
  } finally {
    if (clientMikrotik) {
      try { await clientMikrotik.close(); } catch (_) {}
    }
  }
};

export const deleteIspMikrotik = async (req, res) => {
  const { id } = req.params;
  try {
    const companyUserIds = await findIspCompanyIds(req.userId);
    const ownerIds = [req.userId, ...companyUserIds];
    const getMikrotiks = await VendorMikrotik.findByPk(id);
    if (!getMikrotiks) {
      return res.status(404).json({ success: false, message: "Mikrotik tidak ditemukan" });
    }
    if (!ownerIds.includes(getMikrotiks.userId)) {
      return res.status(403).json({ success: false, message: "Perangkat bukan milik ISP Anda" });
    }

    const getVendor = await Vendor.findOne({ where: { vendorMikrotikId: getMikrotiks.id } });
    if (getVendor) {
      const getMember = await Member.findOne({ where: { vendorId: getVendor.id } });
      if (getMember) {
        return res.json({
          success: false,
          message: "Tidak bisa dihapus, masih ada pelanggan yang terhubung dengan mikrotik ini",
        });
      }
    }

    await Vendor.update({ vendorMikrotikId: null }, { where: { vendorMikrotikId: getMikrotiks.id } });
    deleteUserSecret(decryptData(getMikrotiks.host));

    const getPermission = await UserPermissions.findOne({ where: { userId: getMikrotiks.userId } });
    if (getPermission && getPermission.mikrotikAccessList) {
      let listId = getPermission.mikrotikAccessList.split(",").map(Number);
      listId = listId.filter((val) => val != id);
      await UserPermissions.update(
        { mikrotikAccessList: listId.length > 0 ? listId.toString() : null },
        { where: { id: getPermission.id } }
      );
    }

    await VendorMikrotik.destroy({ where: { id } });

    return res.json({ success: true, message: "Config berhasil dihapus" });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const testIspMikrotikConnection = async (req, res) => {
  const { id } = req.params;
  let clientMikrotik = null;

  try {
    const companyUserIds = await findIspCompanyIds(req.userId);
    const ownerIds = [req.userId, ...companyUserIds];
    const getMikrotiks = await VendorMikrotik.findByPk(id, { raw: true });
    if (!getMikrotiks) {
      return res.status(404).json({ success: false, message: "Mikrotik tidak ditemukan" });
    }
    if (!ownerIds.includes(getMikrotiks.userId)) {
      return res.status(403).json({ success: false, message: "Perangkat bukan milik ISP Anda" });
    }

    clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotiks.host),
      port: Number(decryptData(getMikrotiks.port)),
      user: decryptData(getMikrotiks.username),
      password: decryptData(getMikrotiks.password),
      logging: false,
    });

    await clientMikrotik.connect();

    const [identity] = await clientMikrotik.write("/system/identity/print");
    const [resource] = await clientMikrotik.write("/system/resource/print");

    await VendorMikrotik.update(
      {
        model: resource?.["board-name"] ?? null,
        isActive: true,
        ...(getMikrotiks.name ? {} : { name: identity?.name }),
      },
      { where: { id } }
    );

    return res.json({
      success: true,
      message: `Koneksi berhasil ke ${identity?.name}`,
    });
  } catch (error) {
    Sentry.captureException(error);
    await VendorMikrotik.update({ isActive: false }, { where: { id } });
    return res.status(400).json({
      success: false,
      message: "Gagal koneksi ke MikroTik. Periksa IP, port, user, atau firewall.",
    });
  } finally {
    if (clientMikrotik) {
      try { await clientMikrotik.close(); } catch (_) {}
    }
  }
};

export const getIspMikrotikSummary = async (req, res) => {
  const { id } = req.params;
  let clientMikrotik = null;

  try {
    const companyUserIds = await findIspCompanyIds(req.userId);
    const ownerIds = [req.userId, ...companyUserIds];
    const getMikrotiks = await VendorMikrotik.findByPk(id, { raw: true });
    if (!getMikrotiks) {
      return res.status(404).json({ success: false, message: "Mikrotik tidak ditemukan" });
    }
    if (!ownerIds.includes(getMikrotiks.userId)) {
      return res.status(403).json({ success: false, message: "Perangkat bukan milik ISP Anda" });
    }

    clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotiks.host),
      port: Number(decryptData(getMikrotiks.port)),
      user: decryptData(getMikrotiks.username),
      password: decryptData(getMikrotiks.password),
      logging: false,
    });

    await clientMikrotik.connect();

    const [identity] = await clientMikrotik.write("/system/identity/print");
    const [resource] = await clientMikrotik.write("/system/resource/print");
    const pppActive = await clientMikrotik.write("/ppp/active/print").catch(() => []);
    const pppSecrets = await clientMikrotik.write("/ppp/secret/print").catch(() => []);
    const hotspotActive = await clientMikrotik.write("/ip/hotspot/active/print").catch(() => []);

    await VendorMikrotik.update(
      {
        model: resource?.["board-name"] ?? null,
        isActive: true,
        ...(getMikrotiks.name ? {} : { name: identity?.name }),
      },
      { where: { id } }
    );

    return res.json({
      success: true,
      data: {
        id: getMikrotiks.id,
        name: getMikrotiks.name || identity?.name,
        host: decryptData(getMikrotiks.host),
        port: decryptData(getMikrotiks.port),
        accessType: getMikrotiks.accessType,
        identity: identity?.name,
        version: resource?.version,
        board: resource?.["board-name"],
        uptime: resource?.uptime,
        cpuLoad: resource?.["cpu-load"] ? Number(resource["cpu-load"]) : undefined,
        freeMemory: resource?.["free-memory"] ? Number(resource["free-memory"]) : undefined,
        totalMemory: resource?.["total-memory"] ? Number(resource["total-memory"]) : undefined,
        freeHddSpace: resource?.["free-hdd-space"] ? Number(resource["free-hdd-space"]) : undefined,
        totalHddSpace: resource?.["total-hdd-space"] ? Number(resource["total-hdd-space"]) : undefined,
        activePppoe: Array.isArray(pppActive) ? pppActive.length : 0,
        totalPppSecrets: Array.isArray(pppSecrets) ? pppSecrets.length : 0,
        activeHotspot: Array.isArray(hotspotActive) ? hotspotActive.length : 0,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    await VendorMikrotik.update({ isActive: false }, { where: { id } });
    return res.status(400).json({
      success: false,
      message: "Gagal mengambil data summary. Periksa koneksi ke MikroTik.",
    });
  } finally {
    if (clientMikrotik) {
      try { await clientMikrotik.close(); } catch (_) {}
    }
  }
};

export const getIspMikrotikHealth = async (req, res) => {
  const { id } = req.params;
  let clientMikrotik = null;

  try {
    const device = await VendorMikrotik.findByPk(id, { raw: true });
    if (!device) {
      return res.status(404).json({ success: false, message: "Perangkat tidak ditemukan" });
    }

    clientMikrotik = new RouterOSAPI({
      host: decryptData(device.host),
      port: Number(decryptData(device.port)) || 8728,
      user: decryptData(device.username),
      password: decryptData(device.password),
      timeout: 10000,
      keepalive: false,
      logging: false,
    });

    await clientMikrotik.connect();

    const [identityCmd, resourceCmd, healthCmd, logsCmd, interfacesCmd] = await Promise.all([
      clientMikrotik.write("/system/identity/print"),
      clientMikrotik.write("/system/resource/print"),
      clientMikrotik.write("/system/health/print").catch(() => []),
      clientMikrotik.write("/log/print").catch(() => []),
      clientMikrotik.write("/interface/print").catch(() => []),
    ]);

    const identity = identityCmd[0];
    const resource = resourceCmd[0];
    const rawLogs = logsCmd.slice(-20);
    const interfaces = interfacesCmd;

    const freeMemory = parseInt(resource["free-memory"]) || 0;
    const totalMemory = parseInt(resource["total-memory"]) || 0;
    const memoryPercentage = totalMemory > 0 ? Math.round(((totalMemory - freeMemory) / totalMemory) * 100) : 0;

    const freeHddSpace = parseInt(resource["free-hdd-space"]) || 0;
    const totalHddSpace = parseInt(resource["total-hdd-space"]) || 0;
    const storagePercentage = totalHddSpace > 0 ? Math.round(((totalHddSpace - freeHddSpace) / totalHddSpace) * 100) : 0;

    const cpuLoad = parseInt(resource?.["cpu-load"]) || 0;

    const issues = [];
    if (cpuLoad >= 90) issues.push({ title: "CPU Load Kritis", description: `CPU ${cpuLoad}%`, severity: "critical" });
    else if (cpuLoad >= 75) issues.push({ title: "CPU Load Tinggi", description: `CPU ${cpuLoad}%`, severity: "warning" });
    if (memoryPercentage >= 90) issues.push({ title: "Memory Hampir Habis", severity: "critical" });
    if (storagePercentage >= 90) issues.push({ title: "Storage Penuh", severity: "critical" });

    const hardwareSensors = [];
    if (healthCmd?.length > 0) {
      const firstHealth = healthCmd[0];
      Object.keys(firstHealth).forEach(key => {
        if (key.startsWith('.')) return;
        hardwareSensors.push({
          name: key.replace(/-/g, ' '),
          value: firstHealth[key],
          unit: key.toLowerCase().includes('temp') ? '°C' :
                key.toLowerCase().includes('voltage') ? 'V' :
                key.toLowerCase().includes('current') ? 'A' : '',
        });
      });
    }

    const healthData = {
      cpu: { load: cpuLoad, status: cpuLoad >= 90 ? "critical" : cpuLoad >= 75 ? "warning" : "good", model: resource?.cpu || "-" },
      memory: { percentage: memoryPercentage, status: memoryPercentage >= 90 ? "critical" : "good", used: totalMemory - freeMemory, total: totalMemory },
      storage: { percentage: storagePercentage, status: storagePercentage >= 90 ? "critical" : "good", used: totalHddSpace - freeHddSpace, total: totalHddSpace },
      uptime: { value: resource?.uptime || "0s", status: "good" },
      hardware: hardwareSensors.length > 0 ? hardwareSensors : [{ name: 'Sensor', value: 'Not Supported', unit: '' }],
      interfaces: interfaces
        .filter(iface => iface.type === "bridge" || iface.running === "true")
        .map(iface => ({ name: iface.name, type: iface.type, running: iface.running === "true" })),
      system: { version: resource?.version || "-", model: resource?.["board-name"] || "-", identity: identity?.name || "-" },
      issues,
    };

    const aiAnalysis = await AiCustomerAnalysisService.analyzeMikrotikHealth(healthData, device.name, rawLogs);

    return res.json({
      success: true,
      data: healthData,
      logs: rawLogs,
      aiAnalysis: aiAnalysis.success ? aiAnalysis.analysis : null,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: "Gagal mengambil health data. Periksa koneksi atau kredensial.",
    });
  } finally {
    if (clientMikrotik) {
      try { await clientMikrotik.close(); } catch (_) {}
    }
  }
};

export const requestIspVpn = async (req, res) => {
  const { id } = req.params;
  const { port, username, password } = req.body;

  try {
    const companyUserIds = await findIspCompanyIds(req.userId);
    const ownerIds = [req.userId, ...companyUserIds];
    const getMikrotik = await VendorMikrotik.findByPk(id);
    if (!getMikrotik) {
      return res.status(404).json({ success: false, message: "Mikrotik tidak ditemukan" });
    }
    if (!ownerIds.includes(getMikrotik.userId)) {
      return res.status(403).json({ success: false, message: "Perangkat bukan milik ISP Anda" });
    }

    if (!port) {
      return res.status(400).json({ success: false, error: [{ path: "port", message: "Port wajib diisi" }] });
    }

    let usernameVpn = generateRandomString(6);
    let passwordVpn = generateRandomString(6);

    let createUSer;
    try {
      createUSer = await createUserSecret({ username: usernameVpn, password: passwordVpn });
    } catch (err) {
      return res.status(400).json({ success: false, message: "Server VPN tidak tersedia. Hubungi administrator." });
    }
    if (!createUSer.success) {
      return res.status(400).json({ success: false, message: createUSer.message || "Gagal membuat VPN user" });
    }

    await VendorMikrotik.update(
      {
        host: encryptData(createUSer.data.host),
        usernameVpn: encryptData(usernameVpn),
        passwordVpn: encryptData(passwordVpn),
        username: encryptData(username || decryptData(getMikrotik.username)),
        password: encryptData(password || decryptData(getMikrotik.password)),
        ip: "10.100.0.1",
        port: encryptData(port),
        accessType: "privat",
      },
      { where: { id } }
    );

    const getVendor = await Vendor.findOne({ where: { vendorMikrotikId: id } });
    if (getVendor) {
      const VendorRadius = (await import("../../models/VendorRadius.js")).default;
      await VendorRadius.update(
        { mikrotikIp: createUSer.data.host },
        { where: { vendorId: getVendor.id } }
      );
    }

    return res.json({ success: true, message: "VPN berhasil dibuat", data: { host: createUSer.data.host, username: usernameVpn } });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};