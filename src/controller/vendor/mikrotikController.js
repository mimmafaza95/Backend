import VendorMikrotik from "../../models/VendorMikrotik.js";
import { resolveOwnerIds } from "../../helper/ispScope.js";
import AiCustomerAnalysisService from "../../services/AiCustomerAnalysisService.js";
import {
  cekPackagesVendors,
  decryptData,
  generateRandomString,
  encryptData,
  encryptSession,
  generateCodeCustomer,
} from "../../helper/HelperAll.js";
import * as Sentry from "@sentry/node";
import Vendor from "../../models/Vendor.js";
import { RouterOSAPI } from "node-routeros";
import UserPermissions from "../../models/UserPermissions.js";
import { Op } from "sequelize";
import dotenv from "dotenv";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import {
  createUserSecret,
  deleteUserSecret,
  getListUserSecret,
} from "../../helper/userSecret.js";
import VendorRadius from "../../models/VendorRadius.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorPackage from "../../models/VendorPackage.js";
import Member from "../../models/Member.js";

dotenv.config();

export const getMikrotikConfig = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null } = req.query;

    const permissions = await UserPermissions.findOne({
      where: {
        userId: req.userChildId ?? req.userId,
      },
    });

    let whereCondition = {
      userId: req.userId,
    };

    if (permissions.mikrotikAccessList) {
      whereCondition["id"] = {
        [Op.in]: permissions.mikrotikAccessList
          .split(",")
          .map((item) => Number(item)),
      };
    }

    let mikrotikData = await VendorMikrotik.findAll({
      where: whereCondition,
      include: {
        model: Vendor,
        required: true,
        attributes: [
          "name",
          "address",
          "id",
          "bannerImage",
          "vendorLogo",
          "shopDescription",
          "whatsappModuleId",
          "vendorMikrotikId",
          "vendorCode",
          "balance",
          "balance_pending",
        ],
      },
      order: [["createdAt", "DESC"]],
      raw: true,
      nest: true,
    });

    for (let i = 0; i < mikrotikData.length; i++) {
      mikrotikData[i]["host"] = decryptData(mikrotikData[i]["host"]);
      mikrotikData[i]["username"] = decryptData(mikrotikData[i]["username"]);
      mikrotikData[i]["password"] = decryptData(mikrotikData[i]["password"]);
      mikrotikData[i]["usernameVpn"] = decryptData(
        mikrotikData[i]["usernameVpn"],
      );
      mikrotikData[i]["passwordVpn"] = decryptData(
        mikrotikData[i]["passwordVpn"],
      );
      mikrotikData[i]["port"] = decryptData(mikrotikData[i]["port"]);
    }

    return res.json({
      success: true,
      data: mikrotikData,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const mikrotikCreate = async (req, res) => {
  let { name, host, username, password, port = null, accessType } = req.body;
  let params = {
    host: host,
    user: username,
    password: password,
    logging: true,
  };

  if (port != null) {
    params["port"] = port;
  }

  const getPackage = await VendorSubscription.findOne({
    where: {
      userId: req.userId,
    },
    attributes: ["id"],
    include: {
      model: Package,
      attributes: ["name", "slug"],
    },
  });

  const clientMikrotik = new RouterOSAPI(params);
  try {
    if (getPackage && getPackage?.["package"]?.["slug"] != "free") {
      if (!port) {
        return res.status(400).json({
          success: false,
          message: "Port API Mikrotik wajib di isi",
          error: [
            {
              path: "port",
              message: "Port API Mikrotik wajib di isi",
            },
          ],
        });
      }
      await VendorMikrotik.build({ port, username, password }).validate();
    }

    const cekPermission = await cekPackagesVendors({
      userId: req.userId,
      name: "router",
    });

    if (!cekPermission.success) {
      return res.json({
        success: cekPermission.success,
        message: cekPermission.message,
      });
    }

    let identity = [
      {
        name: null,
      },
    ];

    let usernameVpn = null;
    let passwordVpn = null;

    if (accessType == "public") {
      await clientMikrotik.connect();
      identity = await clientMikrotik.write("/system/identity/print");
      await clientMikrotik.close();
    } else {
      usernameVpn = generateRandomString(6);
      passwordVpn = generateRandomString(6);

      const createUSer = await createUserSecret({
        username: usernameVpn,
        password: passwordVpn,
      });

      if (createUSer.success) {
        host = createUSer.data.host;
      } else {
        return res.status(400).json({
          success: false,
          message: `Gagal membuat VPN user: ${createUSer.message || 'Terjadi kesalahan pada server VPN'}`,
        });
      }
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    // Untuk VPN (privat), host sudah otomatis terisi dari createUserSecret
    // Jadi validasi model tidak perlu menyertakan host jika accessType privat
    const buildData = {
      name: name || identity[0]?.["name"] || "Mikrotik",
      username,
      password,
    };
    if (accessType !== "privat") {
      buildData.host = host;
    } else {
      buildData.host = host || "vpn-pending"; // placeholder, akan di-overwrite saat create
    }
    await VendorMikrotik.build(buildData).validate();

    const createMikrotiks = await VendorMikrotik.create({
      name: identity[0]?.["name"] || "Mikrotik",
      host: encryptData(host),
      username: encryptData(username),
      userId: req.userId,
      password: encryptData(password),
      port: encryptData(port),
      usernameVpn: usernameVpn ? encryptData(usernameVpn) : null,
      passwordVpn: passwordVpn ? encryptData(passwordVpn) : null,
      isActive: true,
      userId: req.userId,
      accessType: accessType,
    });

    const createVendor = await Vendor.create({
      userId: req.userId,
      name: createMikrotiks.name,
      email: null,
      vendorCode: generateCodeCustomer(5),
      whatsappNo: null,
      timeZone: getCompany.timeZone,
      status: 1,
      vendorMikrotikId: createMikrotiks.id,
      companyInformationId: getCompany.id,
    });

    const dataSession = encryptSession(
      JSON.stringify({
        userId: req.userId,
        vendorId: createVendor.id,
        mikrotikId: createMikrotiks.id,
        companyInformationId: getCompany.id,
      }),
    );

    await Vendor.update(
      {
        sessionToken: dataSession,
      },
      {
        where: {
          id: createVendor.id,
        },
      },
    );

    let mikrotikList = [createMikrotiks.id];

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (getPermission.mikrotikAccessList) {
      let listId = getPermission.mikrotikAccessList
        .split(",")
        .map((item) => Number(item));
      mikrotikList = mikrotikList.concat(listId);
    }

    await UserPermissions.update(
      {
        mikrotikAccessList: mikrotikList.toString(),
      },
      {
        where: {
          id: getPermission.id,
        },
      },
    );

    return res.status(201).json({
      success: true,
      message: "Mikrotik berhasil di tambahkan",
      sessionToken: null,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  } finally {
    if (getPackage && getPackage?.["package"]?.["slug"] === "free") {
      await clientMikrotik.close();
    }
  }
};

export const requestNewVpn = async (req, res) => {
  const { port, username, password } = req.body;
  try {
    if (!port) {
      return res.status(400).json({
        success: false,
        error: [
          {
            path: "port",
            message: "Port Wajib di isi",
          },
        ],
      });
    }

    let newIpAddress = "";
    await VendorMikrotik.build({ port, username, password }).validate();
    let usernameVpn = generateRandomString(6);
    let passwordVpn = generateRandomString(6);

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: req.params.id,
        userId: req.userId,
      },
    });

    const createUSer = await createUserSecret({
      username: usernameVpn,
      password: passwordVpn,
    });

    if (createUSer.success) {
      newIpAddress = createUSer.data.host;
    } else {
      return res.status(400).json({
        success: false,
        message: createUSer.message,
      });
    }

    await VendorRadius.update(
      {
        mikrotikIp: newIpAddress,
      },
      {
        where: {
          vendorId: getVendor.id,
        },
      },
    );

    await VendorMikrotik.update(
      {
        host: encryptData(newIpAddress),
        usernameVpn: encryptData(usernameVpn),
        passwordVpn: encryptData(passwordVpn),
        username: encryptData(username),
        password: encryptData(password),
        ip: "10.100.0.1",
        port: encryptData(port),
        accessType: "privat",
      },
      {
        where: {
          id: getVendor.vendorMikrotikId,
        },
      },
    );
    // return
    return res.json({
      success: true,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const mikrotikConfigUpdate = async (req, res) => {
  let {
    host,
    username,
    password,
    port = null,
    isActive,
    accessType,
    name = null,
  } = req.body;
  const mikrotikId = req.params.id;
  try {
    let validate = [];
    // Host tidak wajib jika accessType 'privat' (VPN Wiku), karena host otomatis dari L2TP
    if (!host && accessType !== "privat") {
      validate.push({
        path: "host",
        message: "Host / IP wajib di isi",
      });
    }

    if (validate.length > 0) {
      return res.json({
        success: false,
        message: "Validasi gagal",
        error: validate,
      });
    }

    let identity = [
      {
        name: null,
      },
    ];

    const getMikrotik = await VendorMikrotik.findByPk(mikrotikId);

    if (accessType == "public") {
      if (!username || !password) {
        username = decryptData(getMikrotik.username);
        password = decryptData(getMikrotik.password);
      }

      const clientMikrotik = new RouterOSAPI({
        host,
        port: Number(port),
        user: username,
        password,
      });

      await clientMikrotik.connect();
      identity = await clientMikrotik.write("/system/identity/print");
      await clientMikrotik.close();
    }

    let payload = {
      name: identity[0]?.["name"] || name || "Mikrotik",
      host: encryptData(host),
      port: encryptData(port),
      accessType,
    };

    if (accessType == "privat") {
      const getListSecret = await getListUserSecret();
      let findUsername = getListSecret.find(
        (val) => val.username == decryptData(getMikrotik.usernameVpn),
      );
      if (!findUsername) {
        let usernameVpn = generateRandomString(6);
        let passwordVpn = generateRandomString(6);

        const createUSer = await createUserSecret({
          username: usernameVpn,
          password: passwordVpn,
        });
        payload["host"] = encryptData(createUSer.data.host);
        payload["usernameVpn"] = encryptData(usernameVpn);
        payload["passwordVpn"] = encryptData(passwordVpn);
      } else {
        payload["host"] = encryptData(findUsername.ip);
        payload["usernameVpn"] = encryptData(findUsername.username);
        payload["passwordVpn"] = encryptData(findUsername.password);
      }
    }

    if (username) {
      payload["username"] = encryptData(username);
    }

    if (password) {
      payload["password"] = encryptData(password);
    }

    payload["isActive"] = true;

    await VendorMikrotik.update(payload, {
      where: {
        id: mikrotikId,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Konfigurasi berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    await VendorMikrotik.update(
      {
        isActive: false,
      },
      {
        where: { id: mikrotikId },
      },
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const updateLocationMikrotik = async (req, res) => {
  try {
    const { id } = req.params;
    const { latitude, longitude } = req.body;

    if (!Object.prototype.hasOwnProperty.call(req.body, 'latitude') || !Object.prototype.hasOwnProperty.call(req.body, 'longitude')) {
      return res.status(400).json({
        success: false,
        message: "Payload tidak lengkap (latitude/longitude wajib disertakan)",
      });
    }

    const getMikrotik = await VendorMikrotik.findByPk(id);
    const ownerIds = await resolveOwnerIds(req);
    if (!getMikrotik || !ownerIds.includes(getMikrotik.userId)) {
      return res.status(404).json({
        success: false,
        message: "Perangkat Mikrotik tidak ditemukan",
      });
    }

    const [affectedRows] = await VendorMikrotik.update(
      { latitude, longitude },
      { where: { id } }
    );

    if (affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Perangkat Mikrotik tidak ditemukan atau tidak ada perubahan",
      });
    }

    return res.json({
      success: true,
      message: "Lokasi server berhasil diperbarui",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const deleteMikrotik = async (req, res) => {
  const id = req.params.id;
  try {
    const getMikrotiks = await VendorMikrotik.findOne({
      where: {
        id: id,
      },
    });

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: getMikrotiks.id,
      },
    });

    const getMember = await Member.findOne({
      where: {
        vendorId: getVendor.id,
      },
    });

    if (getMember) {
      return res.json({
        success: false,
        message:
          "Tidak bisa di hapus, karena masih ada pelanggan yang terhubung dengan mikrotik ini",
      });
    }

    await Vendor.update(
      {
        vendorMikrotikId: null,
      },
      {
        where: {
          vendorMikrotikId: getMikrotiks.id,
        },
      },
    );

    deleteUserSecret(decryptData(getMikrotiks.host));

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (getPermission.mikrotikAccessList) {
      let listId = getPermission.mikrotikAccessList
        .split(",")
        .map((item) => Number(item));
      listId = listId.filter((val) => val != id);

      await UserPermissions.update(
        {
          mikrotikAccessList: listId.length > 0 ? listId.toString() : null,
        },
        {
          where: {
            id: getPermission.id,
          },
        },
      );
    }

    await VendorMikrotik.destroy({
      where: {
        id: id,
      },
    });

    return res.json({
      success: true,
      message: "Config berhasil di hapus",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const testConnectionMikrotik = async (req, res) => {
  const mikrotikId = req.params.id;
  let clientMikrotik = null;

  try {
    const getMikrotiks = await VendorMikrotik.findByPk(mikrotikId, {
      raw: true,
    });

    if (!getMikrotiks) {
      return res.status(404).json({
        success: false,
        message: "Mikrotik tidak ditemukan",
      });
    }

    const getVendor = await Vendor.findOne({
      where: { vendorMikrotikId: getMikrotiks.id },
      raw: true,
    });
    console.log(
      decryptData(getMikrotiks.port),
      Number(decryptData(getMikrotiks.port)),
      "ini port nya",
    );
    clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotiks.host),
      port: Number(decryptData(getMikrotiks.port)),
      user: decryptData(getMikrotiks.username),
      password: decryptData(getMikrotiks.password),
      logging: false,
    });

    // 🔑 CONNECT (AMAN)
    await clientMikrotik.connect();

    const [identity] = await clientMikrotik.write("/system/identity/print");
    const [resource] = await clientMikrotik.write("/system/resource/print");

    // =========================
    // MAPPING PROFILE (AMAN)
    // =========================
    const mappings = await MappingProfile.findAll({
      include: {
        model: VendorPackage,
        where: { type: "voucher" },
        attributes: [],
        required: true,
      },
      where: { vendorMikrotikId: getMikrotiks.id },
      raw: true,
    });

    for (const map of mappings || []) {
      if (!map.profile) continue;

      try {
        const profiles = await clientMikrotik.write(
          "/ip/hotspot/user/profile/print",
          [`?name=${map.profile}`],
        );
        if (!profiles?.length) continue;

        const profile = profiles[0];
        const currentScript = profile["on-login"] || "";
        const newScript = `/tool fetch url="https://api.wiku.app/activate_user/?vendorCode=${getVendor?.vendorCode}&username=$user" http-method=get output=none;`;

        if (!currentScript.includes("activate_user")) {
          let updated = currentScript.trim();
          if (updated && !updated.endsWith(";")) updated += ";";
          updated += newScript;
          console.log(updated, "ini script baru");
          await clientMikrotik.write("/ip/hotspot/user/profile/set", [
            `=numbers=${profile[".id"]}`,
            `=on-login=${updated}`,
          ]);
        }
      } catch (err) {
        console.error(`Profile ${map.profile} error:`, err.message);
      }
    }

    // =========================
    // UPDATE DB
    // =========================
    let payloadUpdate = {
      model: resource?.["board-name"] ?? null,
      isActive: true,
    };

    if (!getMikrotiks?.name) {
      payloadUpdate["name"] = identity?.name;
    }

    await VendorMikrotik.update(payloadUpdate, {
      where: { id: mikrotikId },
    });

    return res.json({
      success: true,
      message: `Koneksi berhasil ke ${identity?.name}`,
      data: { name: identity?.name },
    });
  } catch (error) {
    console.error("Mikrotik connection error:", error);
    Sentry.captureException(error);
    await VendorMikrotik.update(
      {
        isActive: false,
      },
      {
        where: { id: mikrotikId },
      },
    );
    return res.status(400).json({
      success: false,
      message:
        "Gagal koneksi ke MikroTik. Periksa IP, port, user, atau firewall.",
    });
  } finally {
    // 🔥 INI PALING PENTING
    if (clientMikrotik) {
      try {
        await clientMikrotik.close();
      } catch (_) {}
    }
  }
};

export const chageActive = async (req, res) => {
  const mikrotikId = req.params.id;
  try {
    const cekMikrotik = await VendorMikrotik.findOne({
      where: {
        id: mikrotikId,
      },
      raw: true,
      nest: true,
    });

    const vendors = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikId,
      },
      raw: true,
      nest: true,
    });

    return res.json({
      success: true,
      message: `${cekMikrotik.name} di aktifkan`,
      sessionToken: vendors.sessionToken,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateHostRemote = async (req, res) => {
  try {
    const id = req.params.id;
    let { host, dstPort, remoteAddress = null } = req.body;
    if (dstPort == "") {
      dstPort = "6767";
    }

    if (!host.startsWith("http://") && !host.startsWith("https://")) {
      host = `http://${host}`;
    }

    await VendorMikrotik.update(
      {
        host_remote_router: host,
        dstPort: dstPort,
      },
      {
        where: { id },
      },
    );

    const getMikrotikConfig = await VendorMikrotik.findOne({
      where: { id },
    });

    if (getMikrotikConfig) {
      const clientMikrotik = new RouterOSAPI({
        host: decryptData(getMikrotikConfig.host),
        port: decryptData(getMikrotikConfig.port),
        user: decryptData(getMikrotikConfig.username),
        password: decryptData(getMikrotikConfig.password),
        logging: true,
      });
      await clientMikrotik.connect();
      await ensureNatExists(clientMikrotik, dstPort, remoteAddress);
      await clientMikrotik.close();
      // return res.json(getList)
    }

    return res.json({
      success: true,
      message: "Data berhasil di perbarui.",
      remoteUrl: host,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getMikrotikSummary = async (req, res) => {
  const mikrotikId = req.params.id;
  let clientMikrotik = null;

  try {
    const getMikrotiks = await VendorMikrotik.findByPk(mikrotikId, {
      raw: true,
    });

    if (!getMikrotiks) {
      return res.status(404).json({
        success: false,
        message: "Mikrotik tidak ditemukan",
      });
    }

    clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotiks.host),
      port: Number(decryptData(getMikrotiks.port)) || 8728,
      user: decryptData(getMikrotiks.username),
      password: decryptData(getMikrotiks.password),
      timeout: 10000,
      keepalive: false,
      logging: false,
    });

    await clientMikrotik.connect();

    // Get System Identity
    const [identity] = await clientMikrotik.write("/system/identity/print");

    // Get System Resource (CPU, Memory, Uptime, etc)
    const [resource] = await clientMikrotik.write("/system/resource/print");

    // Get RouterOS Version
    const [routerboard] = await clientMikrotik
      .write("/system/routerboard/print")
      .catch(() => [{}]);

    // Get PPP Active Connections
    let pppActive = [];
    try {
      pppActive = await clientMikrotik.write("/ppp/active/print");
    } catch (e) {
      console.log("PPP Active not available:", e.message);
    }

    // Get PPP Secrets (Total registered PPP users)
    let pppSecrets = [];
    try {
      pppSecrets = await clientMikrotik.write("/ppp/secret/print");
    } catch (e) {
      console.log("PPP Secrets not available:", e.message);
    }

    // Get PPP Profiles
    let pppProfiles = [];
    try {
      pppProfiles = await clientMikrotik.write("/ppp/profile/print");
    } catch (e) {
      console.log("PPP Profiles not available:", e.message);
    }

    // Get Hotspot Active Users
    let hotspotActive = [];
    try {
      hotspotActive = await clientMikrotik.write("/ip/hotspot/active/print");
    } catch (e) {
      console.log("Hotspot Active not available:", e.message);
    }

    // Get Hotspot Users (Total registered hotspot users)
    let hotspotUsers = [];
    try {
      hotspotUsers = await clientMikrotik.write("/ip/hotspot/user/print");
    } catch (e) {
      console.log("Hotspot Users not available:", e.message);
    }

    // Get Hotspot User Profiles
    let hotspotProfiles = [];
    try {
      hotspotProfiles = await clientMikrotik.write(
        "/ip/hotspot/user/profile/print",
      );
    } catch (e) {
      console.log("Hotspot Profiles not available:", e.message);
    }

    // Get DHCP Leases
    let dhcpLeases = [];
    try {
      dhcpLeases = await clientMikrotik.write("/ip/dhcp-server/lease/print");
    } catch (e) {
      console.log("DHCP Leases not available:", e.message);
    }

    // Get Interfaces
    let interfaces = [];
    try {
      interfaces = await clientMikrotik.write("/interface/print");
    } catch (e) {
      console.log("Interfaces not available:", e.message);
    }

    // Get Queues
    let queues = [];
    try {
      queues = await clientMikrotik.write("/queue/simple/print");
    } catch (e) {
      console.log("Queues not available:", e.message);
    }

    // Get Firewall Rules Count
    let firewallFilter = [];
    try {
      firewallFilter = await clientMikrotik.write("/ip/firewall/filter/print");
    } catch (e) {
      console.log("Firewall Filter not available:", e.message);
    }

    // Parse memory info
    const freeMemory = parseInt(resource["free-memory"]) || 0;
    const totalMemory = parseInt(resource["total-memory"]) || 0;
    const usedMemory = totalMemory - freeMemory;
    const memoryPercentage =
      totalMemory > 0 ? Math.round((usedMemory / totalMemory) * 100) : 0;

    // Parse HDD/Storage info
    const freeHddSpace = parseInt(resource["free-hdd-space"]) || 0;
    const totalHddSpace = parseInt(resource["total-hdd-space"]) || 0;
    const usedHddSpace = totalHddSpace - freeHddSpace;
    const storagePercentage =
      totalHddSpace > 0 ? Math.round((usedHddSpace / totalHddSpace) * 100) : 0;

    // Count active interfaces
    const activeInterfaces = interfaces.filter(
      (iface) => iface.running === "true" || iface.running === true,
    ).length;

    // Count active DHCP leases
    const activeDhcpLeases = dhcpLeases.filter(
      (lease) => lease.status === "bound",
    ).length;

    const summaryData = {
      // System Information
      system: {
        identity: identity?.name || "Unknown",
        model: resource?.["board-name"] || "Unknown",
        serialNumber: routerboard?.["serial-number"] || "N/A",
        routerOsVersion: resource?.version || "Unknown",
        firmwareVersion: routerboard?.["current-firmware"] || "N/A",
        uptime: resource?.uptime || "Unknown",
        architecture: resource?.["architecture-name"] || "Unknown",
        cpuModel: resource?.cpu || "Unknown",
        cpuCount: resource?.["cpu-count"] || 1,
        cpuFrequency: resource?.["cpu-frequency"] || "Unknown",
        cpuLoad: `${resource?.["cpu-load"] || 0}%`,
      },

      // Memory Information
      memory: {
        total: totalMemory,
        used: usedMemory,
        free: freeMemory,
        percentage: memoryPercentage,
        totalFormatted: formatBytes(totalMemory),
        usedFormatted: formatBytes(usedMemory),
        freeFormatted: formatBytes(freeMemory),
      },

      // Storage Information
      storage: {
        total: totalHddSpace,
        used: usedHddSpace,
        free: freeHddSpace,
        percentage: storagePercentage,
        totalFormatted: formatBytes(totalHddSpace),
        usedFormatted: formatBytes(usedHddSpace),
        freeFormatted: formatBytes(freeHddSpace),
      },

      // PPP Statistics
      ppp: {
        activeConnections: pppActive.length,
        totalSecrets: pppSecrets.length,
        totalProfiles: pppProfiles.length,
        activeList: pppActive.map((item) => ({
          name: item.name,
          uptime: item.uptime,
          address: item.address,
          callerId: item["caller-id"] || "-",
        })),
        inactiveList: pppSecrets
          .filter(
            (secret) =>
              !pppActive.find((active) => active.name === secret.name),
          )
          .map((item) => ({
            name: item.name,
            service: item.service || "any",
            profile: item.profile || "default",
            comment: item.comment || "",
          })),
      },

      // Hotspot Statistics
      hotspot: {
        activeUsers: hotspotActive.length,
        totalUsers: hotspotUsers.length,
        totalProfiles: hotspotProfiles.length,
        activeList: hotspotActive.map((item) => ({
          user: item.user,
          address: item.address,
          uptime: item.uptime,
          macAddress: item["mac-address"] || "-",
        })),
        inactiveList: hotspotUsers
          .filter(
            (user) =>
              !hotspotActive.find((active) => active.user === user.name),
          )
          .map((item) => ({
            name: item.name,
            profile: item.profile || "default",
            comment: item.comment || "",
          })),
      },

      // Network Statistics
      network: {
        totalInterfaces: interfaces.length,
        activeInterfaces: activeInterfaces,
        dhcpLeases: dhcpLeases.length,
        activeDhcpLeases: activeDhcpLeases,
        simpleQueues: queues.length,
        firewallRules: firewallFilter.length,
      },
    };

    return res.json({
      success: true,
      data: summaryData,
    });
  } catch (error) {
    console.error("Mikrotik summary error:", error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message:
        "Gagal mengambil summary MikroTik. Periksa koneksi atau kredensial.",
    });
  } finally {
    if (clientMikrotik) {
      try {
        await clientMikrotik.close();
      } catch (_) {}
    }
  }
};

export const getMikrotikHealth = async (req, res) => {
  const mikrotikId = req.params.id;
  let clientMikrotik = null;

  try {
    const getMikrotiks = await VendorMikrotik.findByPk(mikrotikId, {
      raw: true,
    });

    if (!getMikrotiks) {
      return res.status(404).json({
        success: false,
        message: "Mikrotik tidak ditemukan",
      });
    }

    clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotiks.host),
      port: Number(decryptData(getMikrotiks.port)) || 8728,
      user: decryptData(getMikrotiks.username),
      password: decryptData(getMikrotiks.password),
      timeout: 10000,
      keepalive: false,
      logging: false,
    });

    await clientMikrotik.connect();

    // 🚀 Ambil semua data secara paralele agar cepat
    const [identityCmd, resourceCmd, healthCmd, logsCmd, interfacesCmd] = await Promise.all([
      clientMikrotik.write("/system/identity/print"),
      clientMikrotik.write("/system/resource/print"),
      clientMikrotik.write("/system/health/print").catch(() => []), 
      clientMikrotik.write("/log/print").catch(() => []),
      clientMikrotik.write("/interface/print").catch(() => []),
    ]);

    const identity = identityCmd[0];
    const resource = resourceCmd[0];
    const rawLogs = logsCmd.slice(-20); // Ambil 20 log terakhir
    const interfaces = interfacesCmd;

    // Hitung Resource
    const freeMemory = parseInt(resource["free-memory"]) || 0;
    const totalMemory = parseInt(resource["total-memory"]) || 0;
    const usedMemory = totalMemory - freeMemory;
    const memoryPercentage = totalMemory > 0 ? Math.round((usedMemory / totalMemory) * 100) : 0;

    const freeHddSpace = parseInt(resource["free-hdd-space"]) || 0;
    const totalHddSpace = parseInt(resource["total-hdd-space"]) || 0;
    const usedHddSpace = totalHddSpace - freeHddSpace;
    const storagePercentage = totalHddSpace > 0 ? Math.round((usedHddSpace / totalHddSpace) * 100) : 0;

    const cpuLoad = parseInt(resource?.["cpu-load"]) || 0;
    const uptime = resource?.uptime || "0s";

    // Analisa Interface
    const interfacesIssues = [];
    for (const iface of interfaces) {
      if (iface.type === "bridge" && (iface.disabled === "true" || iface.disabled === true)) {
        interfacesIssues.push({
          title: `Bridge ${iface.name} Disabled`,
          description: "Bridge utama dalam keadaan nonaktif",
          severity: "critical",
        });
      } else if ((iface.running === "false" || iface.running === false) && iface.type === "bridge") {
        interfacesIssues.push({
          title: `Interface ${iface.name} Tidak Running`,
          description: "Interface bridge tidak running (cek fisik/kabel)",
          severity: "warning",
        });
      }
    }

    const issues = [];
    if (cpuLoad >= 90) issues.push({ title: "CPU Load Kritis", description: `CPU ${cpuLoad}%`, severity: "critical" });
    else if (cpuLoad >= 75) issues.push({ title: "CPU Load Tinggi", description: `CPU ${cpuLoad}%`, severity: "warning" });

    if (memoryPercentage >= 90) issues.push({ title: "Memory Hampir Habis", description: `Usage ${memoryPercentage}%`, severity: "critical" });
    if (storagePercentage >= 90) issues.push({ title: "Storage Penuh", description: `HDD ${storagePercentage}%`, severity: "critical" });

    issues.push(...interfacesIssues);

    // Normalisasi Data Hardware Sensor
    const hardwareSensors = [];
    if (healthCmd && healthCmd.length > 0) {
      const firstHealth = healthCmd[0];
      Object.keys(firstHealth).forEach(key => {
        // Abaikan kolom ID atau kolom non-sensor jika ada
        if (key.startsWith('.')) return;
        
        hardwareSensors.push({
          name: key.replace(/-/g, ' '), // Ubah cpu-temperature jadi cpu temperature
          value: firstHealth[key],
          unit: key.toLowerCase().includes('temp') ? '°C' : 
                key.toLowerCase().includes('voltage') ? 'V' : 
                key.toLowerCase().includes('current') ? 'A' : ''
        });
      });
    }

    const healthData = {
      cpu: { load: cpuLoad, status: cpuLoad >= 90 ? "critical" : cpuLoad >= 75 ? "warning" : "good", model: resource?.cpu || "-" },
      memory: { percentage: memoryPercentage, status: memoryPercentage >= 90 ? "critical" : "good", used: usedMemory, total: totalMemory },
      storage: { percentage: storagePercentage, status: storagePercentage >= 90 ? "critical" : "good", used: usedHddSpace, total: totalHddSpace },
      uptime: { value: uptime, status: "good" },
      hardware: hardwareSensors.length > 0 ? hardwareSensors : [{ name: 'Sensor', value: 'Not Supported', unit: '' }], 
      interfaces: interfaces
        .filter(iface => {
          // Hanya kirim interface yang AKTIF atau tipe BRIDGE
          const isRunning = iface.running === "true" || iface.running === true;
          return iface.type === "bridge" || isRunning;
        })
        .map(iface => ({ name: iface.name, type: iface.type, running: iface.running === "true" || iface.running === true, disabled: iface.disabled === "true" || iface.disabled === true })),
      system: { version: resource?.version || "-", model: resource?.["board-name"] || "-", identity: identity?.name || "-" },
      issues: issues,
    };

    // Call AI Analysis Service dengan tambahan LOGS
    const aiAnalysis = await AiCustomerAnalysisService.analyzeMikrotikHealth(
      healthData,
      getMikrotiks.name,
      rawLogs // Kirim log ke AI
    );


    return res.json({
      success: true,
      data: healthData,
      logs: rawLogs, // Dikirim ke frontend untuk ditampilkan
      aiAnalysis: aiAnalysis.success ? aiAnalysis.analysis : null,
    });
  } catch (error) {
    console.error("Mikrotik health error:", error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: "Gagal mengambil health data. Periksa koneksi atau kredensial.",
    });
  } finally {
    if (clientMikrotik) {
      try {
        await clientMikrotik.close();
      } catch (_) {}
    }
  }
};

// Helper function to format bytes
const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

const ensureNatExists = async (clientMikrotik, dstPort, address) => {
  try {
    const existing = await clientMikrotik.write("/ip/firewall/nat/print", [
      `?dst-port=${dstPort}`,
      "?chain=dstnat",
    ]);

    if (existing.length > 0) {
      console.log("NAT sudah ada.");
      console.log(existing);
      return existing[0];
    }

    await clientMikrotik.write("/ip/firewall/nat/add", [
      "=chain=dstnat",
      `=action=dst-nat`,
      `=protocol=tcp`,
      `=dst-port=${dstPort}`,
      `=to-addresses=${address}`,
      `=to-ports=80`,
    ]);

    return true;
  } catch (err) {
    console.error("Gagal memastikan NAT:", err);
    return err;
  }
};
