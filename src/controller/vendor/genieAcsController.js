import GenieACSHelper from "../../helper/genieAcsHelper.js";
import * as Sentry from "@sentry/node";
import DeviceAcs from "../../models/DeviceAcs.js";
import Member from "../../models/Member.js";
import { Op } from "sequelize";
import dotenv from "dotenv";
import VendorConfigAcs from "../../models/VendorConfigAcs.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import AcsParameterTemplate from "../../models/AcsParameterTemplate.js";



dotenv.config();

export const getMemberAvalilable = async (req, res) => {
  try {
    const mikrotikId = req.query["mikrotikId"];

    let whereVendor = {
      userId: req.userId,
    };

    if (mikrotikId && mikrotikId != "Semua") {
      whereVendor = {
        userId: req.userId,
        vendorMikrotikId: Number(mikrotikId),
      };
    }

    const getVendor = await Vendor.findAll({
      where: whereVendor,
    });

    const getMember = await Member.findAll({
      where: {
        vendorId: {
          [Op.in]: getVendor.map((item) => item.id),
        },
      },
      include: {
        model: Users,
        attributes: ["name"],
      },
      attributes: ["id"],
      order: [["createdAt", "DESC"]],
    });

    const getAllDevice = await DeviceAcs.findAll({
      where: {
        vendorId: {
          [Op.in]: getVendor.map((item) => item.id),
        },
      },
    });

    let filterMember = getMember.filter(
      (val) => !getAllDevice.find((d) => d.memberId == val.id),
    );

    return res.json({
      success: true,
      total: filterMember.length,
      data: filterMember,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getListAcs = async (req, res) => {
  try {
    const mikrotikId = req.query.mikrotikId;
    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikId,
      },
    });

    const acsModule = new GenieACSHelper(getVendor.id);
    const getDevice = await acsModule.getDevices();

    return res.json({
      success: true,
      data: getDevice.map((item) => {
        const pppConn = findWanPppConn(item);
        const devInfo = item?.InternetGatewayDevice?.DeviceInfo || item?.Device?.DeviceInfo || {};
        return {
          id: item["_id"],
          serialNumber: item._deviceId?._SerialNumber,
          Manufacturer: item._deviceId?._Manufacturer,
          ProductClass: item._deviceId?._ProductClass,
          HardwareVersion: devInfo?.HardwareVersion?.["_value"],
          SoftwareVersion: devInfo?.SoftwareVersion?.["_value"],
          pppoeIP: pppConn?.ExternalIPAddress?.["_value"],
          pppoeUsername: pppConn?.Username?.["_value"],
        };
      }),
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deviceList = async (req, res) => {
  try {
    const {
      search = "",
      page = null,
      pageSize = 10,
      sortKey = "createdAt",
      sortOrder = "DESC",
      sortField = null,
    } = req.query;

    const mikrotikId = req.query["mikrotikId"];

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (mikrotikId && mikrotikId != "Semua") {
      whereVendor = {
        userId: req.userId,
        vendorMikrotikId: Number(mikrotikId),
      };
    }

    // Mapping sortField to DeviceAcs model columns only
    const sortFieldMapping = {
      'SSID': 'SSID',
      'serialNumber': 'serialNumber',
      'getSerialNumber': 'serialNumber',
      'macAddress': 'macAddress',
      'PonMac': 'macAddress',
      'createdAt': 'createdAt',
    };

    // Use mapped column or default to createdAt
    let orderColumn = sortField && sortFieldMapping[sortField] ? sortFieldMapping[sortField] : 'createdAt';
    let orderDirection = sortOrder == 1 ? 'ASC' : 'DESC';

    let whereCondition = {
      where: {
        companyInformationId: getCompany.id,
      },
      order: [[orderColumn, orderDirection]],
    };

    if (search) {
      whereCondition["where"] = {
        companyInformationId: getCompany.id,
        [Op.or]: [
          { SSID: { [Op.like]: `%${search}%` } },
          { serialNumber: { [Op.like]: `%${search}%` } },
          { deviceId : { [Op.like]: `%${search}%` } },
        ],
      };
    }

    if (page !== null) {
      whereCondition.limit = Number(pageSize);
      whereCondition.offset = (Number(page) - 1) * Number(pageSize);
    }

    const getDevice = await DeviceAcs.findAndCountAll({
      ...whereCondition,
      ...{
        include: [
          {
            model: Member,
            attributes: ["id", "username", "password"],
            include: [
              {
                model: Users,
                attributes: ["name", "id", "email"],
              },
            ],
          },
        ],
      },
    });

    // Lookup members by username (not memberId) for password fallback
    const memberByUsername = {};
    try {
      const vendorRec = await Vendor.findOne({
        where: { companyInformationId: getCompany.id },
      });
      if (vendorRec) {
        const allMembers = await Member.findAll({
          where: { vendorId: vendorRec.id },
          attributes: ["username", "password"],
        });
        for (const m of allMembers) {
          if (m.username) {
            memberByUsername[m.username.toUpperCase()] = m.password;
          }
        }
      }
    } catch (e) {
      console.log("Member lookup error:", e);
    }

    getDevice.rows = getDevice.rows.map((row) => {
      const data = row.toJSON ? row.toJSON() : row;
      const hasAcsData = !!data.parameters;
      const member = data.member || null;
      delete data.member;
      if (data.parameters) {
        try {
          const parsed = JSON.parse(data.parameters);
          delete data.parameters;
          const acsUsername = parsed.pppoeUsername || null;
          const memberPw = acsUsername ? memberByUsername[acsUsername.toUpperCase()] : null;
          return {
            ...data,
            ...parsed,
            hasAcsData,
            member,
            pppoeIP: parsed.pppoeIP || null,
            pppoeUsername: acsUsername || member?.username || null,
            pppoePassword: parsed.pppoePassword || member?.password || memberPw || null,
            RXPower: parsed.RXPower || null,
          };
        } catch {
          delete data.parameters;
          return {
            ...data,
            hasAcsData: false,
            member,
            pppoeIP: null,
            pppoeUsername: member?.username || null,
            pppoePassword: member?.password || null,
            RXPower: null,
          };
        }
      }
      return {
        ...data,
        hasAcsData: false,
        member,
        pppoeIP: null,
        pppoeUsername: member?.username || null,
        pppoePassword: member?.password || null,
        RXPower: null,
      };
    });

    return res.json({
      success: true,
      data: getDevice,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Async backfill for all devices with null/incomplete parameters
async function backfillAllAcsDevices(getAcsVendor, companyId) {
  let acsModule = null;
  if (getAcsVendor?.url) {
    acsModule = new GenieACSHelper(getAcsVendor.url, getAcsVendor.jwtToken || "");
  } else {
    acsModule = new GenieACSHelper();
  }
  const [acsDevices, allDeviceRows] = await Promise.all([
    acsModule.getDevices(),
    DeviceAcs.findAll({
      where: { companyInformationId: companyId },
      attributes: ["id", "deviceId", "parameters"],
    }),
  ]);
  const acsMap = {};
  for (const d of acsDevices) {
    acsMap[d._id] = d;
  }
  let updated = 0;
  let skippedNotFound = 0;
  let skippedSame = 0;
  for (const row of allDeviceRows) {
    if (!row.deviceId) continue;
    const acsDevice = acsMap[row.deviceId];
    if (!acsDevice) {
      if (row.deviceId.includes('HG8145V5')) {
        console.log(`Full backfill: device ${row.deviceId} NOT FOUND in ACS map`);
      }
      skippedNotFound++;
      continue;
    }
    const freshParams = JSON.stringify(extractAcsParameters(acsDevice));
    if (freshParams !== row.parameters) {
      if (row.deviceId.includes('HG8145V5') || row.deviceId.includes('485754438488A2B4')) {
        console.log(`Full backfill: UPDATING ${row.deviceId}`);
        console.log(`  stored: ${row.parameters}`);
        console.log(`  fresh: ${freshParams}`);
      }
      await DeviceAcs.update(
        { parameters: freshParams },
        { where: { id: row.id } },
      );
      updated++;
    } else {
      if (row.deviceId.includes('HG8145V5') || row.deviceId.includes('485754438488A2B4')) {
        console.log(`Full backfill: SAME for ${row.deviceId}`);
        console.log(`  stored: ${row.parameters}`);
        console.log(`  fresh: ${freshParams}`);
      }
      skippedSame++;
    }
  }
  console.log(`Full backfill done: ${updated}/${allDeviceRows.length} devices updated (notFound=${skippedNotFound}, same=${skippedSame})`);
}

export const deviceDetail = async (req, res) => {
  try {
    const serialNumber = req.params.serialNumber;

    let getDevice = await DeviceAcs.findOne({
      where: {
        [Op.or]: [
          { serialNumber: serialNumber },
          { deviceId: { [Op.like]: `%${serialNumber}%` } },
        ],
      },
      include: {
        model: Member,
      },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    let acsModule = null;
    if (getAcsVendor?.url) {
      acsModule = new GenieACSHelper(
        getAcsVendor?.["url"],
        getAcsVendor?.["jwtToken"] || "",
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    let tampungLan = [];
    let tampungActive = [];
    let overviewData = {};
    let networkList = {};
    let wanConnectionList = [];
    const rawDeviceId = decodeURIComponent(getDevice.deviceId);
    const getAcs = await acsModule.getDevices(
      JSON.stringify({ _id: rawDeviceId }),
    );
    if (getAcs.length > 0) {
      let acsDetail = getAcs[0];
      getDevice.dataValues["device"] = acsDetail;

      const extractedParams = extractAcsParameters(acsDetail);
      if (extractedParams) {
        await getDevice.update({ parameters: JSON.stringify(extractedParams) });
      }

      const vp = acsDetail?.VirtualParameters || {};
      const detailDeviceInfo = acsDetail?.InternetGatewayDevice?.DeviceInfo ||
        acsDetail?.Device?.DeviceInfo || {};

      overviewData = {
        Manufacturer: acsDetail?.["_deviceId"]?.["_Manufacturer"],
        Model: acsDetail?.["_deviceId"]?.["_ProductClass"],
        "Serial Number": vp?.getSerialNumber?._value || acsDetail?.["_deviceId"]?.["_SerialNumber"],
        "Firmware Version":
          detailDeviceInfo?.SoftwareVersion?.["_value"],
        "Device Uptime":
          vp?.getdeviceuptime?._value || detailDeviceInfo?.UpTime?.["_value"],
      };

      // Active WiFi clients (support all vendor devices)
      const ObjectActiveList =
        acsDetail?.InternetGatewayDevice?.LANDevice?.["1"]?.WLANConfiguration?.["1"]?.AssociatedDevice ||
        acsDetail?.Device?.LANDevice?.["1"]?.WLANConfiguration?.["1"]?.AssociatedDevice || {};
      Object.keys(ObjectActiveList).forEach((item) => {
        if (item === "_object") return;
        const client = ObjectActiveList[item];
        if (!client) return;
        // Use MACAddress as primary identifier — all vendors expose this
        const mac = client?.["AssociatedDeviceMACAddress"]?.["_value"];
        if (!mac) return;
        tampungActive.push({
          HostName: client?.["X_HW_AssociatedDevicedescriptions"]?.["_value"] ||
                    client?.["AssociatedDeviceName"]?.["_value"] ||
                    client?.["HostName"]?.["_value"] || "",
          IPAddress: client?.["AssociatedDeviceIPAddress"]?.["_value"] || "",
          MACAddress: mac,
          InterfaceType: client?.["X_HW_AssociatedDeviceInterfaceType"]?.["_value"] || "",
        });
      });

      // SSID / WiFi config — use actual key for parameter path
      let lanDevice = acsDetail?.InternetGatewayDevice?.["LANDevice"]?.["1"]?.["WLANConfiguration"] ||
                      acsDetail?.Device?.["LANDevice"]?.["1"]?.["WLANConfiguration"] || {};
      const dbSsid = getDevice.SSID || "";
      Object.keys(lanDevice).forEach((item) => {
        if (item === "_object") return;
        if (lanDevice[item]?.["SSID"]) {
          const rawSsid = lanDevice[item]["SSID"]?.["_value"];
          const rawName = lanDevice[item]["Name"]?.["_value"];
          const ssidValue = rawSsid || rawName || (item === "1" ? dbSsid : `${dbSsid} ${item}`);
          tampungLan.push({
            ParameterSSID: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${item}.SSID`,
            ParameterPassword: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${item}.PreSharedKey.1.KeyPassphrase`,
            SSID: ssidValue,
            enable: (() => {
              const v = lanDevice[item]["Enable"]?.["_value"];
              if (v === "1" || v === true || v === 1) return true;
              if (v === "0" || v === false || v === 0) return false;
              if (lanDevice[item]["Enable"] && lanDevice[item]["Enable"]["_value"] === undefined) {
                const status = lanDevice[item]?.["Status"]?.["_value"];
                if (status === "Up") return true;
                if (status === "Down") return false;
                const assocDev = lanDevice[item]?.["AssociatedDevice"] || {};
                var assocCount = 0;
                for (var ak in assocDev) { if (ak !== "_object" && ak !== "_timestamp" && ak !== "_writable") assocCount++; }
                if (assocCount > 0) return true;
                return "unknown";
              }
              return Number(lanDevice[item]?.["TotalAssociations"]?.["_value"]) > 0 ||
                     Number(lanDevice[item]?.["WLAN_AssociatedDeviceNumberOfEntries"]?.["_value"]) > 0;
            })(),
            password: lanDevice[item]?.["PreSharedKey"]?.["1"]?.["KeyPassphrase"]?.["_value"] || "",
          });
        }
      });

      // Merge SSID visibility preferences from database
      let ssidVisibility = {};
      try {
        if (getDevice.ssid_visibility) {
          ssidVisibility = JSON.parse(getDevice.ssid_visibility);
        }
      } catch (e) {
        ssidVisibility = {};
      }
      tampungLan = tampungLan.map((ssid) => ({
        ...ssid,
        showToCustomer: ssidVisibility[ssid.ParameterSSID] !== false,
      }));

      // WAN / WAN connection info (support PPPoE, IPoE, Bridge)
      const wanPppConn = findWanPppConn(acsDetail);

      // Determine the actual connection type for parameter paths
      let wanConnType = "WANPPPConnection";
      let wanConnIndex = "1";
      const wanDevice = acsDetail?.InternetGatewayDevice?.WANDevice?.["1"] ||
                        acsDetail?.Device?.WANDevice?.["1"] || {};
      const connDevices = wanDevice.WANConnectionDevice || {};
      for (const key of Object.keys(connDevices)) {
        if (key === "_object") continue;
        const connDevice = connDevices[key];
        if (connDevice?.WANPPPConnection) { wanConnType = "WANPPPConnection"; wanConnIndex = Object.keys(connDevice.WANPPPConnection).find(k => k !== "_object") || "1"; break; }
        if (connDevice?.WANIPConnection) { wanConnType = "WANIPConnection"; wanConnIndex = Object.keys(connDevice.WANIPConnection).find(k => k !== "_object") || "1"; break; }
        if (connDevice?.WANPPPoE) { wanConnType = "WANPPPoE"; wanConnIndex = Object.keys(connDevice.WANPPPoE).find(k => k !== "_object") || "1"; break; }
      }

      networkList = {
        "IP Address": vp?.AddressWanPPP?._value || vp?.AddressWanIP?._value || wanPppConn?.ExternalIPAddress?.["_value"],
        "MAC Address": (vp?.MacWAN?._value || vp?.MacDevice?._value || wanPppConn?.MACAddress?.["_value"] || acsDetail?.InternetGatewayDevice?.LANDevice?.["1"]?.LANEthernetInterfaceConfig?.["1"]?.MACAddress?.["_value"] || "")?.toUpperCase(),
        Uptime: vp?.getdeviceuptime?._value || vp?.getpppuptime?._value || wanPppConn?.Uptime?.["_value"],
        "PPP Username": vp?.pppoeUsername?._value || wanPppConn?.Username?.["_value"],
        "PPP Password": vp?.pppoePassword?._value || wanPppConn?.Password?.["_value"] || "",
        parameterUsernamePPP: `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.{i}.${wanConnType}.${wanConnIndex}.Username`,
        parameterPasswordPPP: `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.{i}.${wanConnType}.${wanConnIndex}.Password`,
      };

      // Extract all WAN connections for multi-instance display
      for (const key of Object.keys(connDevices)) {
        if (key === "_object" || key === "_timestamp" || key === "_writable") continue;
        const connDevice = connDevices[key];
        for (const connType of ["WANPPPConnection", "WANIPConnection", "WANPPPoE"]) {
          const conn = connDevice?.[connType] || {};
          for (const connKey of Object.keys(conn)) {
            if (connKey.startsWith("_")) continue;
            const c = conn[connKey];
            const wanInfo = {
              instance: Number(key),
              type: connType,
              subIndex: connKey,
              Enable: c?.Enable?._value,
              ConnectionType: c?.ConnectionType?._value,
              Username: c?.Username?._value,
              Password: c?.Password?._value,
              ExternalIPAddress: c?.ExternalIPAddress?._value,
              MACAddress: c?.MACAddress?._value,
              NATEnabled: c?.NATEnabled?._value,
              Name: c?.Name?._value,
              Status: c?.Status?._value || c?.ConnectionStatus?._value,
              Uptime: c?.Uptime?._value,
            };
            wanConnectionList.push(wanInfo);
            break;
          }
        }
      }
    }

    // Fallback: use stored parameters when device not found in GenieACS
    if (getAcs.length === 0 && getDevice.parameters) {
      try {
        const storedParams = JSON.parse(getDevice.parameters);
        const fakeVp = {
          gettemp: { _value: storedParams.Temperature },
          RXPower: { _value: storedParams.RXPower },
          getSerialNumber: { _value: storedParams.serialNumber },
          AddressWanPPP: { _value: storedParams.pppoeIP },
          pppoeUsername: { _value: storedParams.pppoeUsername },
          pppoePassword: { _value: storedParams.pppoePassword },
        };
        getDevice.dataValues["device"] = {
          VirtualParameters: fakeVp,
          _deviceId: { _Manufacturer: storedParams.Manufacturer, _ProductClass: storedParams.ProductClass, _SerialNumber: storedParams.serialNumber },
        };
        overviewData = {
          Manufacturer: storedParams.Manufacturer,
          Model: storedParams.ProductClass,
          "Serial Number": storedParams.serialNumber,
          "Firmware Version": storedParams.SoftwareVersion,
        };
        networkList = {
          "IP Address": storedParams.pppoeIP,
          "PPP Username": storedParams.pppoeUsername,
          "PPP Password": storedParams.pppoePassword || "",
        };
      } catch (e) {
        console.log("Failed to parse stored parameters:", e);
      }
    }

    // Extract array parameters from templates
    const arrayTemplates = await AcsParameterTemplate.findAll({
      where: {
        companyInformationId: getCompany.id,
        isArray: true,
        [Op.or]: [{ scope: "global" }, { deviceAcsId: getDevice.id }],
      },
    });

    const arrayParameters = {};
    if (getAcs.length > 0) {
      const acsDetail = getAcs[0];
      arrayTemplates.forEach((template) => {
        const category = template.category || "other";
        arrayParameters[category] = extractArrayParameter(acsDetail, template);
      });
    }

    return res.json({
      success: true,
      data: getDevice,
      hostActiveList: tampungActive,
      ssidList: tampungLan,
      overviewData,
      networkList,
      wanConnectionList,
      arrayParameters, // NEW: Include array parameters
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const rebootDevices = async (req, res) => {
  try {
    const deviceId = req.params.id;
    const getDevice = await DeviceAcs.findByPk(deviceId);
    const getCompany = await CompanyInformation.findOne({
      where : {
        userId : req.userId
      }
    })
    
    const getAcsVendor = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    let acsModule = null;
    if (getAcsVendor?.["url"]) {
      acsModule = new GenieACSHelper(
        getAcsVendor?.["url"],
        getAcsVendor?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    await acsModule.rebootDevice(decodeURIComponent(getDevice.deviceId));

    return res.json({
      success: true,
      message: "Device berhasil di reboot",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const mappingRouterAcs = async (req, res) => {
  const { macAddress, memberId } = req.body;
  let acsUrl = null;
  let jwtToken = null;
  try {
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    if (getAcsVendor && getAcsVendor.url) {
      acsUrl = getAcsVendor.url;
      jwtToken = getAcsVendor.jwtToken || null;
    } else {
      acsUrl = process.env.GENIEACS_URL;
      jwtToken = process.env.JWT_ACS;
    }

    if (!macAddress) {
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        errors: [
          {
            path: "macAddress",
            message: "Mac Address / Serial Number wajib di isi",
          },
        ],
      });
    }

    const cleanMac = macAddress.trim();
    const cleanMacUpper = cleanMac.toUpperCase();

    let acsModule = new GenieACSHelper(acsUrl, jwtToken);

    let filterDevice = await acsModule.getDevices(
      JSON.stringify({
        "_deviceId._SerialNumber": cleanMac,
      }),
    );
    console.log("Filter Device by _SerialNumber:", filterDevice);
    if (filterDevice.length == 0) {
      filterDevice = await acsModule.getDevices(
        JSON.stringify({
          "_deviceId._SerialNumber": cleanMacUpper,
        }),
      );
    }
    if (filterDevice.length == 0) {
      filterDevice = await acsModule.getDevices(
        JSON.stringify({
          "InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.MACAddress": cleanMac,
        }),
      );
    }
    if (filterDevice.length == 0) {
      filterDevice = await acsModule.getDevices(
        JSON.stringify({
          "InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.MACAddress": cleanMacUpper,
        }),
      );
    }
    if (filterDevice.length == 0) {
      filterDevice = await acsModule.getDevices(
        JSON.stringify({
          "Device.Ethernet.Interface.1.MACAddress": cleanMac,
        }),
      );
    }
    if (filterDevice.length == 0) {
      filterDevice = await acsModule.getDevices(
        JSON.stringify({
          "Device.Ethernet.Interface.1.MACAddress": cleanMacUpper,
        }),
      );
    }
    // return res.json(filterDevice)
    if (filterDevice.length > 0) {
      const getMember = await Member.findOne({
        where: {
          id: memberId,
        },
        include: {
          model: Users,
        },
      });

      let memberName = getMember?.user?.["name"];

      let getAcsOld = await DeviceAcs.findOne({
        where: {
          deviceId: filterDevice[0]["_id"],
        },
      });

      const vpMap = filterDevice[0]?.VirtualParameters || {};

      if (!getAcsOld) {
        getAcsOld = await DeviceAcs.create({
          SSID:
            memberName ??
            filterDevice[0]?.["InternetGatewayDevice"]?.["LANDevice"]?.["1"]?.["WLANConfiguration"]?.["1"]?.["SSID"]?.["_value"] ??
            vpMap?.getSerialNumber?._value ??
            filterDevice[0]?.["_deviceId"]?.["_SerialNumber"],
          macAddress:
            vpMap?.MacDevice?._value ||
            vpMap?.MacWAN?._value ||
            macAddress,
          serialNumber: vpMap?.getSerialNumber?._value || filterDevice[0]?.["_deviceId"]?.["_SerialNumber"],
          memberId: memberId,
          deviceId: filterDevice[0]["_id"],
          companyInformationId: getCompany.id,
          parameters: JSON.stringify(extractAcsParameters(filterDevice[0])),
          status: 'aktif',
        });
      } else {
        await DeviceAcs.update(
          {
            SSID:
              memberName ??
              filterDevice[0]?.["InternetGatewayDevice"]?.["LANDevice"]?.["1"]?.["WLANConfiguration"]?.["1"]?.["SSID"]?.["_value"] ??
              vpMap?.getSerialNumber?._value ??
              filterDevice[0]?.["_deviceId"]?.["_SerialNumber"],
            macAddress:
              vpMap?.MacDevice?._value ||
              vpMap?.MacWAN?._value ||
              macAddress,
            serialNumber: vpMap?.getSerialNumber?._value || filterDevice[0]?.["_deviceId"]?.["_SerialNumber"],
            memberId: memberId,
            deviceId: filterDevice[0]["_id"],
            companyInformationId: getCompany.id,
            parameters: JSON.stringify(extractAcsParameters(filterDevice[0])),
            status: 'aktif',
          },
          {
            where: {
              id: getAcsOld.id,
            },
          },
        );
      }

      return res.json({
        success: true,
        data: getAcsOld,
        message: "Device berhasil di tambahkan",
      });
    } else {
      return res.json({
        success: false,
        message: "Device tidak di temukan",
      });
    }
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

export const saveSsidVisibility = async (req, res) => {
  try {
    const deviceId = req.params.id;
    const { visibility } = req.body;

    const getDevice = await DeviceAcs.findByPk(deviceId);
    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    await getDevice.update({
      ssid_visibility: JSON.stringify(visibility || {}),
    });

    return res.json({
      success: true,
      message: "Visibilitas SSID berhasil diperbarui",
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

export const syncAcsDevices = async (req, res) => {
  try {
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    let acsModule = null;
    if (getAcsVendor?.url) {
      acsModule = new GenieACSHelper(
        getAcsVendor?.["url"],
        getAcsVendor?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    // 1. Get all members for this company
    const getVendors = await Vendor.findAll({
      where: { userId: req.userId },
    });

    const allMembers = await Member.findAll({
      where: {
        vendorId: {
          [Op.in]: getVendors.map((item) => item.id),
        },
      },
      include: {
        model: Users,
        attributes: ["name"],
      },
      attributes: ["id", "username", "vendorId"],
    });

    // 2. Get all currently mapped devices
    const mappedDevices = await DeviceAcs.findAll({
      where: {
        companyInformationId: getCompany.id,
      },
    });
    const mappedAcsIds = mappedDevices.map((d) => d.deviceId);

    // 3. Get all devices from GenieACS
    const acsDevices = await acsModule.getDevices();

    let addedCount = 0;
    const addedDevices = [];

    for (const acsDevice of acsDevices) {
      // Skip if already mapped
      if (mappedAcsIds.includes(acsDevice._id)) continue;

      const pppConn = findWanPppConn(acsDevice);
      const pppoeUsername = pppConn?.Username?.["_value"] || null;
      const matchedMember = pppoeUsername
        ? allMembers.find((m) => m.username === pppoeUsername)
        : null;

      const devInfo = acsDevice?.InternetGatewayDevice?.DeviceInfo ||
        acsDevice?.Device?.DeviceInfo || {};

      const vpSync = acsDevice?.VirtualParameters || {};

      // Auto-add device from GenieACS
      const newDevice = await DeviceAcs.create({
        SSID:
          matchedMember?.user?.name ||
          acsDevice?.["InternetGatewayDevice"]?.["LANDevice"]?.["1"]?.["WLANConfiguration"]?.["1"]?.["SSID"]?.["_value"] ||
          acsDevice?._deviceId?._ProductClass ||
          "ONU",
        macAddress:
          vpSync?.MacDevice?._value ||
          vpSync?.MacWAN?._value ||
          (acsDevice?.InternetGatewayDevice?.LANDevice?.["1"]?.LANEthernetInterfaceConfig?.["1"]?.MACAddress?.["_value"] ||
           acsDevice?.Device?.Ethernet?.Interface?.["1"]?.MACAddress?.["_value"] ||
           "00:00:00:00:00:00"),
        serialNumber:
          vpSync?.getSerialNumber?._value ||
          acsDevice._deviceId?._SerialNumber ||
          "SN-UNKNOWN",
        memberId: matchedMember?.id || null,
        vendorId: matchedMember?.vendorId || null,
        deviceId: acsDevice._id,
        companyInformationId: getCompany.id,
        parameters: JSON.stringify(extractAcsParameters(acsDevice)),
      });
      addedDevices.push(newDevice);
      addedCount++;
    }

    return res.json({
      success: true,
      message: `${addedCount} device berhasil ditambahkan otomatis`,
      data: addedDevices,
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

export const editParameterDevice = async (req, res) => {
  try {
    const deviceId = req.params.id;
    let parameter = req.body || [];
    if (!parameter) {
      return res.status(400).json({
        success: false,
        message: "Parameter tidak boleh kosong",
      });
    }
    const getDevice = await DeviceAcs.findOne({
      where: {
        id: deviceId,
      },
    });

    const getCompany = await CompanyInformation.findOne({
      where : {
        userId : req.userId
      }
    })
    
    const getAcsVendor = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    let acsModule = null;
    if (getAcsVendor?.["url"]) {
      acsModule = new GenieACSHelper(
        getAcsVendor?.["url"],
        getAcsVendor?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    // return res.json(deviceId)
    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device tidak di temukan",
      });
    }

    let bodyParameter = parameter.map((item) => {
      return [item.parameter, item.value];
    });

    const rawDeviceId = decodeURIComponent(getDevice.deviceId);
    const response = await acsModule.setParameterValues(
      rawDeviceId,
      bodyParameter,
    );

    await acsModule.rebootDevice(rawDeviceId);

    return res.json({
      success: true,
      data: response,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deleteDevice = async (req, res) => {
  try {
    const deviceId = req.params.id;
    const getDevice = await DeviceAcs.findOne({
      where: {
        id: deviceId,
      },
    });

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });
    const getAcsVendor = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    let acsModule = null;
    if (getAcsVendor?.["url"]) {
      acsModule = new GenieACSHelper(
        getAcsVendor?.["url"],
        getAcsVendor?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    if (!getDevice) {
      return res.json({
        success: false,
        message: "Device tidak di temukan",
      });
    }

    await acsModule.deleteDevice(decodeURIComponent(getDevice.deviceId));

    await DeviceAcs.destroy({
      where: {
        id: getDevice.id,
      },
    });

    return res.json({
      success: true,
      message: "Device berhasil di hapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

function findWanPppConn(acsDetail) {
  const wanDevice = acsDetail?.InternetGatewayDevice?.WANDevice?.["1"] ||
                    acsDetail?.Device?.WANDevice?.["1"] || {};
  const connDevices = wanDevice.WANConnectionDevice || {};
  for (const key of Object.keys(connDevices)) {
    if (key === "_object") continue;
    const connDevice = connDevices[key];
    // Try WANPPPConnection first, then WANIPConnection, then WANPPPoE
    const connTypes = ["WANPPPConnection", "WANIPConnection", "WANPPPoE"];
    for (const connType of connTypes) {
      const conn = connDevice?.[connType] || {};
      for (const connKey of Object.keys(conn)) {
        if (connKey.startsWith("_")) continue;
        return conn[connKey];
      }
    }
    // Fallback: if the connection device itself has IP/PPP fields, return it directly
    if (connDevice?.ExternalIPAddress?.["_value"] || connDevice?.MACAddress?.["_value"]) {
      return connDevice;
    }
  }
  return {};
}

function countActiveWifi(acsDetail) {
  try {
    const lanWifi = acsDetail?.InternetGatewayDevice?.LANDevice?.["1"]?.WLANConfiguration || {};
    let total = 0;
    for (const key of Object.keys(lanWifi)) {
      if (key === "_object") continue;
      const associated = lanWifi[key]?.AssociatedDevice || {};
      total += Object.keys(associated).filter(k => k !== "_object").length;
    }
    return total || null;
  } catch (e) { return null; }
}

function findRxPower(acsDetail) {
  try {
    const wan = acsDetail?.InternetGatewayDevice?.WANDevice?.["1"] || {};
    const dev = acsDetail?.Device || {};
    const devWan = dev?.WANDevice?.["1"] || {};
    return wan?.X_HW_Optical?.RXPower?.["_value"] ||
           dev?.X_HW_Optical?.RXPower?.["_value"] ||
           wan?.X_FT_Optical?.RXPower?.["_value"] ||
           devWan?.X_FT_Optical?.RXPower?.["_value"] ||
           wan?.["X_CT-COM_EponInterfaceConfig"]?.RXPower?.["_value"] ||
           wan?.["X_CT-COM_GponInterfaceConfig"]?.RXPower?.["_value"] ||
           wan?.["X_GponInterafceConfig"]?.RXPower?.["_value"] ||
            wan?.["X_ZTE-COM_Optical"]?.RXPower?.["_value"] ||
            devWan?.["X_ZTE-COM_Optical"]?.RXPower?.["_value"] ||
            wan?.["X_ZTE_Optical"]?.RXPower?.["_value"] ||
            devWan?.["X_ZTE_Optical"]?.RXPower?.["_value"] ||
            wan?.["X_ZTE-COM_GponInterfaceConfig"]?.RXPower?.["_value"] ||
            wan?.["X_ZTE-COM_WANPONInterfaceConfig"]?.RXPower?.["_value"] ||
            dev?.Optical?.RXPower?.["_value"] ||
           null;
  } catch (e) { return null; }
}

function findTxPower(acsDetail) {
  try {
    const wan = acsDetail?.InternetGatewayDevice?.WANDevice?.["1"] || {};
    const dev = acsDetail?.Device || {};
    const devWan = dev?.WANDevice?.["1"] || {};
    return wan?.X_HW_Optical?.TXPower?.["_value"] ||
           dev?.X_HW_Optical?.TXPower?.["_value"] ||
           wan?.X_FT_Optical?.TXPower?.["_value"] ||
           devWan?.X_FT_Optical?.TXPower?.["_value"] ||
           wan?.["X_CT-COM_EponInterfaceConfig"]?.TXPower?.["_value"] ||
           wan?.["X_CT-COM_GponInterfaceConfig"]?.TXPower?.["_value"] ||
           wan?.["X_GponInterafceConfig"]?.TXPower?.["_value"] ||
           wan?.["X_ZTE-COM_Optical"]?.TXPower?.["_value"] ||
           devWan?.["X_ZTE-COM_Optical"]?.TXPower?.["_value"] ||
           wan?.["X_ZTE_Optical"]?.TXPower?.["_value"] ||
           devWan?.["X_ZTE_Optical"]?.TXPower?.["_value"] ||
           dev?.Optical?.TXPower?.["_value"] ||
           null;
  } catch (e) { return null; }
}

function findTemperature(acsDetail) {
  try {
    const wan = acsDetail?.InternetGatewayDevice?.WANDevice?.["1"] || {};
    const dev = acsDetail?.Device || {};
    const devWan = dev?.WANDevice?.["1"] || {};
    const info = acsDetail?.InternetGatewayDevice?.DeviceInfo || dev?.DeviceInfo || {};
    let temp = wan?.X_HW_Optical?.Temperature?.["_value"] ||
               dev?.X_HW_Optical?.Temperature?.["_value"] ||
               wan?.["X_ZTE-COM_Optical"]?.Temperature?.["_value"] ||
               devWan?.["X_ZTE-COM_Optical"]?.Temperature?.["_value"] ||
               wan?.["X_ZTE_Optical"]?.Temperature?.["_value"] ||
               devWan?.["X_ZTE_Optical"]?.Temperature?.["_value"] ||
               wan?.["X_GponInterafceConfig"]?.TransceiverTemperature?.["_value"] ||
               wan?.["X_ZTE-COM_GponInterfaceConfig"]?.TransceiverTemperature?.["_value"] ||
               wan?.["X_ZTE-COM_WANPONInterfaceConfig"]?.TransceiverTemperature?.["_value"] ||
               dev?.Optical?.Temperature?.["_value"] ||
               null;
    const omciTemp = wan?.["X_CT-COM_EponInterfaceConfig"]?.TransceiverTemperature?.["_value"] ||
                     wan?.["X_CT-COM_GponInterfaceConfig"]?.TransceiverTemperature?.["_value"] ||
                     wan?.["X_ZTE-COM_GponInterfaceConfig"]?.TransceiverTemperature?.["_value"] ||
                     wan?.["X_ZTE-COM_WANPONInterfaceConfig"]?.TransceiverTemperature?.["_value"];
    if (omciTemp !== null && omciTemp !== undefined && omciTemp !== 0) {
      temp = parseFloat((omciTemp / 256).toFixed(1));
    }
    if (temp === 0 || temp === "0") temp = null;
    return temp || info?.TemperatureStatus?.["_value"] || null;
  } catch (e) { return null; }
}

function findPonMode(acsDetail) {
  try {
    const wan = acsDetail?.InternetGatewayDevice?.WANDevice?.["1"] || {};
    const devWan = acsDetail?.Device?.WANDevice?.["1"] || {};
    return wan?.X_HW_SFP?.GPONMode?.["_value"] ||
           wan?.X_HW_Optical?.GPONMode?.["_value"] ||
           devWan?.X_HW_SFP?.GPONMode?.["_value"] ||
           devWan?.X_HW_Optical?.GPONMode?.["_value"] ||
           (wan?.["X_CT-COM_GponInterfaceConfig"] ? "GPON" : null) ||
           (wan?.["X_CT-COM_EponInterfaceConfig"] ? "EPON" : null) ||
           (wan?.["X_GponInterafceConfig"] ? "GPON" : null) ||
           null;
  } catch (e) { return null; }
}

export function extractAcsParameters(acsDevice) {
  if (!acsDevice) return null;

  const vp = acsDevice?.VirtualParameters || {};
  const deviceIdObj = acsDevice._deviceId || {};
  const deviceInfo = acsDevice?.InternetGatewayDevice?.DeviceInfo || acsDevice?.Device?.DeviceInfo || {};
  const pppConn = findWanPppConn(acsDevice);

  return {
    Manufacturer: deviceIdObj._Manufacturer || null,
    ProductClass: deviceIdObj._ProductClass || null,
    serialNumber: vp?.getSerialNumber?._value || deviceIdObj._SerialNumber || null,
    HardwareVersion: deviceInfo?.HardwareVersion?.["_value"] || null,
    SoftwareVersion: deviceInfo?.SoftwareVersion?.["_value"] || null,
    activedevices: vp?.activedevices?._value ?? countActiveWifi(acsDevice),
    RXPower: vp?.RXPower?._value || findRxPower(acsDevice),
    TXPower: vp?.TXPower?._value || findTxPower(acsDevice),
    Temperature: vp?.gettemp?._value || findTemperature(acsDevice),
    pppoeIP: vp?.AddressWanPPP?._value || vp?.AddressWanIP?._value || pppConn?.ExternalIPAddress?.["_value"] || null,
    pppoeUsername: vp?.pppoeUsername?._value || pppConn?.Username?.["_value"] || null,
    pppoePassword: vp?.pppoePassword?._value || pppConn?.Password?.["_value"] || null,
    getponmode: vp?.getponmode?._value || findPonMode(acsDevice),
  };
}

export const getConfig = async (req, res) => {
  try {
    const mikrotikId = req.query["mikrotikId"];

    let whereVendor = {
      userId: req.userId,
    };

    if (mikrotikId && mikrotikId != "Semua") {
      whereVendor = {
        userId: req.userId,
        vendorMikrotikId: Number(mikrotikId),
      };
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const config = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    return res.json({
      success: true,
      data: config,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

function timeout(ms) {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`Timeout ${ms}ms`)), ms);
  });
}

export const saveConfig = async (req, res) => {
  let isRes = false;
  try {
    let { url, jwtToken } = req.body;

    if (url && url.includes("http://203.194.112.96:7557")) {
      return res.status(400).json({
        success: false,
        message: "Tidak di izinkan",
      });
    }

    if (!url) {
      url = null;
    }

    VendorConfigAcs.build({ url }).validate();

    let getByUsername = [];
    if (url) {
      try {
        let acsModule = null;
        if (url) {
          acsModule = new GenieACSHelper(url, jwtToken || "");
        } else {
          acsModule = new GenieACSHelper();
        }

        getByUsername = await Promise.race([
          acsModule.getDevices(),
          timeout(100000000),
        ]);
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: `Gagal terhubung ke GenieACS ${url}: ${error.message || "Pastikan URL benar"}`,
        });
      }
    }
    // return res.json(getByUsername)
    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    let getConfig = await VendorConfigAcs.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    if (!getConfig) {
      getConfig = await VendorConfigAcs.create({
        url: url,
        jwtToken: jwtToken,
        companyInformationId: getCompany.id,
        vendorId: null,
      });
    } else {
      await VendorConfigAcs.update(
        {
          url: url,
          jwtToken: jwtToken,
        },
        {
          where: {
            id: getConfig.id,
          },
        },
      );
    }

    if (url) {
      res.json({
        success: true,
        data: getByUsername,
        message: "Data berhasil disimpan dan disinkronasi",
      });

      isRes = true;

      try {
        for (let i = 0; i < getByUsername.length; i++) {
          const item = getByUsername[i];
          if (getByUsername.length > 0) {
            const getBefore = await DeviceAcs.findOne({
              where: {
                deviceId: item["_id"],
              },
            });

            const vpSave = item?.VirtualParameters || {};
            const macAddr = vpSave?.MacDevice?._value ||
              vpSave?.MacWAN?._value ||
              item?.InternetGatewayDevice?.LANDevice?.["1"]?.LANEthernetInterfaceConfig?.["1"]?.MACAddress?.["_value"] ||
              item?.Device?.Ethernet?.Interface?.["1"]?.MACAddress?.["_value"]
            const deviceData = {
              SSID: item["InternetGatewayDevice"]?.["LANDevice"]?.["1"]?.[
                "WLANConfiguration"
              ]?.["1"]?.["SSID"]?.["_value"] ||
              vpSave?.getSerialNumber?._value ||
              item?.["_deviceId"]?.["_ProductClass"],
              macAddress: macAddr || null,
              serialNumber: vpSave?.getSerialNumber?._value || item?.["_deviceId"]?.["_SerialNumber"] || null,
              deviceId: item["_id"],
              companyInformationId: getCompany.id,
              parameters: JSON.stringify(extractAcsParameters(item)),
            };

            if (!getBefore) {
              await DeviceAcs.create(deviceData);
            } else {
              await DeviceAcs.update(deviceData, {
                where: {
                  id: getBefore.id,
                },
              });
            }
          }
        }
      } catch (error) {
        console.log("Sync error:", error);
      }
    } else {
      return res.json({
        success: true,
        message: "Konfigurasi berhasil dihapus",
      });
    }
  } catch (error) {
    console.log(error);
    let validateData = [];
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (!isRes) {
      if (validateData.length > 0) {
        return res.status(400).json({
          success: false,
          message: "Validasi gagal",
          errors: validateData,
        });
      } else {
        return res.status(400).json({
          success: false,
          data: {
            rows: [],
            count: 0,
          },
          message: error.toString(),
        });
      }
    }
  }
};

function flattenAllParameters(obj, prefix = "", result = []) {
  if (!obj || typeof obj !== "object") return result;

  for (const [key, value] of Object.entries(obj)) {
    // Skip internal keys
    if (key.startsWith("_") && key !== "_value") continue;

    const currentPath = prefix ? `${prefix}.${key}` : key;

    if (value && typeof value === "object") {
      // If this object has _value, it's a leaf node with value
      if ("_value" in value) {
        const paramValue = value._value;
        // Only include if has actual value
        if (
          paramValue !== null &&
          paramValue !== undefined &&
          paramValue !== ""
        ) {
          result.push({
            path: currentPath,
            value: paramValue,
            type: typeof paramValue,
            writable: value._writable || false,
          });
        }
      } else {
        // Recurse into nested object
        flattenAllParameters(value, currentPath, result);
      }
    }
  }

  return result;
}

/**
 * Get nested value from object using dot notation path
 * @param {object} obj - Source object
 * @param {string} path - Dot notation path (e.g., "LANDevice.1.WLANConfiguration")
 * @returns {any} Value at path or null
 */
function getNestedValue(obj, path) {
  if (!obj || !path) return null;

  const parts = path.split(".");
  let current = obj;

  for (const part of parts) {
    if (current === null || current === undefined) return null;
    current = current[part];
  }

  return current;
}

/**
 * Get value with fallback paths
 * @param {object} obj - Source object
 * @param {string} primaryPath - Primary path to try
 * @param {array} fallbackPaths - Array of fallback paths
 * @returns {any} Value or null
 */
function getValueWithFallback(obj, primaryPath, fallbackPaths = []) {
  // Try primary path first
  let value = getNestedValue(obj, primaryPath);
  if (value !== null && value !== undefined) return value;

  // Try fallback paths
  for (const fallbackPath of fallbackPaths) {
    value = getNestedValue(obj, fallbackPath);
    if (value !== null && value !== undefined) return value;
  }

  return null;
}

/**
 * Extract array parameter using template configuration
 * @param {object} deviceData - Full device data from GenieACS
 * @param {object} template - Parameter template with basePath and fieldMappings
 * @returns {array} Extracted array data
 */
function extractArrayParameter(deviceData, template) {
  if (!template.isArray || !template.basePath) return [];

  const baseData = getNestedValue(deviceData, template.basePath);
  if (!baseData || typeof baseData !== "object") return [];

  const result = [];
  const fieldMappings = template.fieldMappings || [];

  // Iterate through array items (could be object keys or array indices)
  Object.keys(baseData).forEach((key) => {
    // Skip internal keys
    if (key.startsWith("_")) return;

    const item = baseData[key];
    const extractedItem = {};

    // Extract each field according to mapping
    fieldMappings.forEach((mapping) => {
      const value = getValueWithFallback(
        item,
        mapping.parameterPath,
        mapping.fallbackPaths || [],
      );
      extractedItem[mapping.fieldName] = value;
    });

    // Only add if at least one field has value
    const hasValue = Object.values(extractedItem).some(
      (v) => v !== null && v !== undefined,
    );
    if (hasValue) {
      result.push(extractedItem);
    }
  });

  return result;
}

/**
 * Get all raw parameters from a device
 */
export const getRawParameters = async (req, res) => {
  try {
    const deviceId = req.params.deviceId;

    const getDevice = await DeviceAcs.findByPk(deviceId);
    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: { companyInformationId: getCompany.id },
    });

    let acsModule = null;
    if (getAcsVendor?.["url"]) {
      acsModule = new GenieACSHelper(
        getAcsVendor?.["url"],
        getAcsVendor?.["jwtToken"] || "",
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    const rawDeviceId = decodeURIComponent(getDevice.deviceId);
    const getAcs = await acsModule.getDevices(
      JSON.stringify({ _id: rawDeviceId }),
    );

    if (getAcs.length === 0) {
      return res.json({
        success: true,
        data: [],
        message: "Device tidak ditemukan di GenieACS",
      });
    }

    const acsDetail = getAcs[0];

    // Flatten all parameters
    const allParameters = flattenAllParameters(acsDetail);

    // Sort by path for easier navigation
    allParameters.sort((a, b) => a.path.localeCompare(b.path));

    return res.json({
      success: true,
      data: allParameters,
      total: allParameters.length,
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

/**
 * Get all parameter templates for the company
 */
export const getParameterTemplates = async (req, res) => {
  try {
    const { scope, deviceAcsId } = req.query;

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    let whereCondition = {
      companyInformationId: getCompany.id,
    };

    // Filter by scope if provided
    if (scope) {
      whereCondition.scope = scope;
    }

    // Filter by device if provided - include global + device-specific
    if (deviceAcsId) {
      whereCondition[Op.or] = [
        { scope: "global" },
        { deviceAcsId: deviceAcsId },
      ];
    }

    const templates = await AcsParameterTemplate.findAll({
      where: whereCondition,
      order: [
        ["sortOrder", "ASC"],
        ["createdAt", "ASC"],
      ],
      include: {
        model: DeviceAcs,
        attributes: ["id", "SSID", "serialNumber"],
      },
    });

    return res.json({
      success: true,
      data: templates,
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

/**
 * Create a new parameter template
 */
export const createParameterTemplate = async (req, res) => {
  try {
    const {
      parameterPath,
      label,
      scope,
      deviceAcsId,
      isEditable,
      category,
      sortOrder,
    } = req.body;

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    // Validate required fields
    if (!parameterPath || !label) {
      return res.status(400).json({
        success: false,
        message: "Parameter path dan label wajib diisi",
        errors: [
          {
            path: "parameterPath",
            message: !parameterPath ? "Parameter path wajib diisi" : null,
          },
          { path: "label", message: !label ? "Label wajib diisi" : null },
        ].filter((e) => e.message),
      });
    }

    // Check for duplicate
    const existingTemplate = await AcsParameterTemplate.findOne({
      where: {
        companyInformationId: getCompany.id,
        parameterPath: parameterPath,
        scope: scope || "global",
        deviceAcsId: scope === "device" ? deviceAcsId : null,
      },
    });

    if (existingTemplate) {
      return res.status(400).json({
        success: false,
        message: "Parameter template dengan path yang sama sudah ada",
      });
    }

    const template = await AcsParameterTemplate.create({
      parameterPath,
      label,
      scope: scope || "global",
      deviceAcsId: scope === "device" ? deviceAcsId : null,
      isDefault: false,
      isEditable: isEditable !== undefined ? isEditable : true,
      category: category || null,
      sortOrder: sortOrder || 0,
      companyInformationId: getCompany.id,
    });

    return res.json({
      success: true,
      data: template,
      message: "Parameter template berhasil ditambahkan",
    });
  } catch (error) {
    console.log(error);
    let validateData = [];
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );

    if (error["name"] === "SequelizeValidationError") {
      validateData = error.errors.map((item) => ({
        message: item.message,
        path: item.path,
      }));
    }

    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        errors: validateData,
      });
    }

    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Update a parameter template
 */
export const updateParameterTemplate = async (req, res) => {
  try {
    const templateId = req.params.id;
    const { label, scope, deviceAcsId, isEditable, category, sortOrder } =
      req.body;

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const template = await AcsParameterTemplate.findOne({
      where: {
        id: templateId,
        companyInformationId: getCompany.id,
      },
    });

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Parameter template tidak ditemukan",
      });
    }

    // Prevent editing default templates
    if (template.isDefault) {
      return res.status(400).json({
        success: false,
        message: "Parameter default tidak dapat diedit",
      });
    }

    await AcsParameterTemplate.update(
      {
        label: label || template.label,
        scope: scope || template.scope,
        deviceAcsId: scope === "device" ? deviceAcsId : null,
        isEditable: isEditable !== undefined ? isEditable : template.isEditable,
        category: category !== undefined ? category : template.category,
        sortOrder: sortOrder !== undefined ? sortOrder : template.sortOrder,
      },
      {
        where: { id: templateId },
      },
    );

    const updatedTemplate = await AcsParameterTemplate.findByPk(templateId);

    return res.json({
      success: true,
      data: updatedTemplate,
      message: "Parameter template berhasil diupdate",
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

/**
 * Delete a parameter template
 */
export const deleteParameterTemplate = async (req, res) => {
  try {
    const templateId = req.params.id;

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const template = await AcsParameterTemplate.findOne({
      where: {
        id: templateId,
        companyInformationId: getCompany.id,
      },
    });

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Parameter template tidak ditemukan",
      });
    }

    // Prevent deleting default templates
    if (template.isDefault) {
      return res.status(400).json({
        success: false,
        message: "Parameter default tidak dapat dihapus",
      });
    }

    await AcsParameterTemplate.destroy({
      where: { id: templateId },
    });

    return res.json({
      success: true,
      message: "Parameter template berhasil dihapus",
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

/**
 * Refresh all existing device_acs parameters from GenieACS VirtualParameters
 */
export const refreshAcsParameters = async (req, res) => {
  try {
    const companyId = req.query.companyId || null;
    let getCompany;
    if (companyId) {
      getCompany = await CompanyInformation.findByPk(companyId);
      if (!getCompany) {
        return res.status(404).json({
          success: false,
          message: "Company tidak ditemukan",
        });
      }
    } else {
      getCompany = await CompanyInformation.findOne({
        where: { userId: req.userId },
      });
    }

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: { companyInformationId: getCompany.id },
    });

    let acsModule = null;
    if (getAcsVendor?.url) {
      acsModule = new GenieACSHelper(getAcsVendor.url, getAcsVendor.jwtToken);
    } else {
      acsModule = new GenieACSHelper();
    }

    // Get all existing mapped devices from MySQL
    const existingDevices = await DeviceAcs.findAll({
      where: { companyInformationId: getCompany.id },
    });

    if (existingDevices.length === 0) {
      return res.json({
        success: true,
        message: "Tidak ada device untuk di-refresh",
        updatedCount: 0,
      });
    }

    // Build a map of deviceId -> record for quick lookup
    const deviceMap = {};
    for (const dev of existingDevices) {
      deviceMap[dev.deviceId] = dev;
    }

    // Get all devices from GenieACS
    const acsDevices = await acsModule.getDevices();

    let updatedCount = 0;
    const batchSize = 50;
    const updateQueue = [];
    const foundInAcs = new Set();

    for (const acsDevice of acsDevices) {
      const existing = deviceMap[acsDevice._id];
      if (!existing) continue;
      foundInAcs.add(existing.id);

      const vpSync = acsDevice?.VirtualParameters || {};
      const freshParams = JSON.stringify(extractAcsParameters(acsDevice));

      updateQueue.push({
        id: existing.id,
        SSID:
          existing.SSID ||
          acsDevice?.["InternetGatewayDevice"]?.["LANDevice"]?.["1"]?.["WLANConfiguration"]?.["1"]?.["SSID"]?.["_value"] ||
          vpSync?.getSerialNumber?._value ||
          acsDevice?.["_deviceId"]?.["_SerialNumber"],
        macAddress:
          vpSync?.MacDevice?._value ||
          vpSync?.MacWAN?._value ||
          acsDevice?.InternetGatewayDevice?.LANDevice?.["1"]?.LANEthernetInterfaceConfig?.["1"]?.MACAddress?.["_value"] ||
          acsDevice?.Device?.Ethernet?.Interface?.["1"]?.MACAddress?.["_value"] ||
          "00:00:00:00:00:00",
        serialNumber:
          vpSync?.getSerialNumber?._value ||
          acsDevice._deviceId?._SerialNumber ||
          existing.serialNumber,
        parameters: freshParams,
      });
    }

    // Batch update with status aktif
    for (let i = 0; i < updateQueue.length; i += batchSize) {
      const batch = updateQueue.slice(i, i + batchSize);
      await Promise.all(
        batch.map((item) =>
          DeviceAcs.update(
            {
              SSID: item.SSID,
              macAddress: item.macAddress,
              serialNumber: item.serialNumber,
              parameters: item.parameters,
              status: 'aktif',
            },
            { where: { id: item.id } },
          ),
        ),
      );
      updatedCount += batch.length;
    }

    // Mark devices not found in ACS as nonaktif
    const nonaktifIds = existingDevices
      .filter((d) => !foundInAcs.has(d.id))
      .map((d) => d.id);
    if (nonaktifIds.length > 0) {
      await DeviceAcs.update(
        { status: 'nonaktif' },
        { where: { id: { [Op.in]: nonaktifIds } } },
      );
    }

    return res.json({
      success: true,
      message: `${updatedCount} device berhasil di-refresh, ${nonaktifIds.length} device nonaktif dari ${existingDevices.length} total device`,
      updatedCount,
      totalDevices: existingDevices.length,
      nonaktifCount: nonaktifIds.length,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const addWanConnection = async (req, res) => {
  try {
    const { serialNumber } = req.params;
    const { connectionType, parameters } = req.body;

    if (!connectionType) {
      return res.status(400).json({
        success: false,
        message: "Tipe koneksi WAN harus diisi",
      });
    }

    const getDevice = await DeviceAcs.findOne({
      where: { serialNumber },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: { companyInformationId: getCompany.id },
    });

    let acsModule = null;
    if (getAcsVendor?.url) {
      acsModule = new GenieACSHelper(getAcsVendor.url, getAcsVendor.jwtToken);
    } else {
      acsModule = new GenieACSHelper();
    }

    const rawDeviceId = decodeURIComponent(getDevice.deviceId);

    // Get current device data to determine next instance number
    const deviceData = await acsModule.getDevice(rawDeviceId);
    const wanDevicePath =
      deviceData?.InternetGatewayDevice?.WANDevice?.["1"] ?
        ["InternetGatewayDevice", "WANDevice", "1"] :
        deviceData?.Device?.WANDevice?.["1"] ?
          ["Device", "WANDevice", "1"] : null;

    if (!wanDevicePath) {
      return res.status(400).json({
        success: false,
        message: "Device tidak memiliki struktur WANDevice di GenieACS",
      });
    }

    const [rootObj, wanDeviceKey, wanIndex] = wanDevicePath;
    const wanDevice = deviceData[rootObj]?.[wanDeviceKey]?.[wanIndex] || {};
    const connDevices = wanDevice.WANConnectionDevice || {};

    // Find existing instance numbers
    const existingInstances = Object.keys(connDevices)
      .filter(k => k !== "_object" && k !== "_timestamp" && k !== "_writable")
      .map(Number)
      .filter(n => !isNaN(n));

    const nextInstance = existingInstances.length > 0 ? Math.max(...existingInstances) + 1 : 1;

    // Build parameter paths based on connection type
    const connTypeMap = {
      "pppoe": { cwmpType: "WANPPPConnection", connType: "IP_Routed" },
      "pppoa": { cwmpType: "WANPPPConnection", connType: "IP_Routed" },
      "ipoe": { cwmpType: "WANIPConnection", connType: "IP_Routed" },
      "dhcp": { cwmpType: "WANIPConnection", connType: "IP_Routed" },
      "static": { cwmpType: "WANIPConnection", connType: "IP_Routed" },
      "bridge": { cwmpType: "WANPPPConnection", connType: "Bridged" },
    };

    const selectedType = connTypeMap[connectionType];
    if (!selectedType) {
      return res.status(400).json({
        success: false,
        message: `Tipe koneksi ${connectionType} tidak dikenal`,
      });
    }
    const baseWanConnPath = `${rootObj}.${wanDeviceKey}.${wanIndex}.WANConnectionDevice.${nextInstance}`;
    const basePath = `${baseWanConnPath}.${selectedType.cwmpType}.1`;

    // Submit addObject task
    const addObjectPath = `${rootObj}.${wanDeviceKey}.${wanIndex}.WANConnectionDevice.`;
    const addResult = await acsModule.addObject(rawDeviceId, addObjectPath);

    // Build parameter value pairs from dynamic form data
    const params = [];
    if (parameters && Array.isArray(parameters)) {
      parameters.forEach(p => {
        if (p.path && p.value !== undefined && p.value !== null && p.value !== '') {
          params.push([`${basePath}.${p.path}`, p.value]);
        }
      });
    }

    // Ensure core params always set
    if (!params.some(p => p[0] === `${basePath}.Enable`)) {
      params.push([`${basePath}.Enable`, true]);
    }
    if (!params.some(p => p[0] === `${basePath}.ConnectionType`)) {
      params.push([`${basePath}.ConnectionType`, selectedType.connType]);
    }

    if (params.length > 0) {
      await acsModule.setParameterValues(rawDeviceId, params);
    }

    // Submit reboot task
    await acsModule.rebootDevice(rawDeviceId);

    return res.json({
      success: true,
      message: `Koneksi ${connectionType.toUpperCase()} berhasil ditambahkan pada instance ${nextInstance}. Device akan reboot.`,
      data: {
        addTaskId: addResult?._id,
        instanceNumber: nextInstance,
        connectionType: selectedType.cwmpType,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.response ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const detectWanParams = async (req, res) => {
  try {
    const { serialNumber } = req.params;

    const getDevice = await DeviceAcs.findOne({
      where: { serialNumber },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const getAcsVendor = await VendorConfigAcs.findOne({
      where: { companyInformationId: getCompany.id },
    });

    let acsModule = null;
    if (getAcsVendor?.url) {
      acsModule = new GenieACSHelper(getAcsVendor.url, getAcsVendor.jwtToken);
    } else {
      acsModule = new GenieACSHelper();
    }

    const rawDeviceId = decodeURIComponent(getDevice.deviceId);
    const deviceData = await acsModule.getDevice(rawDeviceId);

    // Detect WAN device path
    const wanDevicePath =
      deviceData?.InternetGatewayDevice?.WANDevice?.["1"] ?
        ["InternetGatewayDevice", "WANDevice", "1"] :
        deviceData?.Device?.WANDevice?.["1"] ?
          ["Device", "WANDevice", "1"] : null;

    // Device info
    const devInfo = deviceData?.InternetGatewayDevice?.DeviceInfo ||
                    deviceData?.Device?.DeviceInfo || {};
    const manufacturer = devInfo?.Manufacturer?._value || "-";
    const modelName = devInfo?.ModelName?._value || "-";
    const softwareVersion = devInfo?.AdditionalSoftwareVersion?._value ||
                           devInfo?.SoftwareVersion?._value || "-";

    if (!wanDevicePath) {
      return res.json({
        success: true,
        data: {
          manufacturer,
          modelName,
          softwareVersion,
          hasWanStructure: false,
          message: "Device tidak memiliki struktur WANDevice",
          connectionTypes: [],
          parameters: [],
        },
      });
    }

    const [rootObj, wanDeviceKey, wanIndex] = wanDevicePath;
    const wanDevice = deviceData[rootObj]?.[wanDeviceKey]?.[wanIndex] || {};
    const connDevices = wanDevice.WANConnectionDevice || {};

    // Count existing instances
    const existingInstances = Object.keys(connDevices)
      .filter(k => k !== "_object" && k !== "_timestamp" && k !== "_writable")
      .map(Number)
      .filter(n => !isNaN(n));

    const nextInstance = existingInstances.length > 0 ? Math.max(...existingInstances) + 1 : 1;

    // Look at the first existing connection to detect writable parameters
    const firstConnKey = existingInstances.length > 0 ? String(Math.min(...existingInstances)) : null;
    const firstConn = firstConnKey ? (connDevices[firstConnKey] || {}) : {};

    // Detect available connection types from existing connections
    const availableTypes = [];
    for (const key of Object.keys(connDevices)) {
      if (key === "_object" || key === "_timestamp" || key === "_writable") continue;
      const conn = connDevices[key];
      if (conn?.WANPPPConnection) availableTypes.push("pppoe");
      if (conn?.WANIPConnection && !availableTypes.includes("ipoe")) availableTypes.push("ipoe");
    }
    if (availableTypes.length === 0) {
      // Default: most devices support both
      availableTypes.push("pppoe", "ipoe");
    }

    // Detect writable parameters from existing connection
    const sampleConn = firstConn?.WANPPPConnection?.["1"] ||
                       firstConn?.WANIPConnection?.["1"] || {};

    const scannedParams = [];
    for (const [key, val] of Object.entries(sampleConn)) {
      if (key.startsWith("_") || !val?._writable) continue;
      const path = key;
      const writable = val._writable === true || val._writable === "true";
      const type = val._type || "xsd:string";
      let fieldType = "text";
      if (type.includes("boolean")) fieldType = "boolean";
      else if (type.includes("unsignedInt") || type.includes("int")) fieldType = "number";
      scannedParams.push({ path, writable, type: fieldType, label: path });
    }

    // Standard WAN parameters (always shown if not detected)
    const standardParams = [
      { path: "Enable", label: "Aktifkan", type: "boolean", default: true },
      { path: "ConnectionType", label: "Tipe Koneksi", type: "select", options: ["IP_Routed", "Bridged"], default: "IP_Routed" },
      { path: "Username", label: "Username PPPoE", type: "text", placeholder: "Masukkan username" },
      { path: "Password", label: "Password PPPoE", type: "password", placeholder: "Masukkan password" },
      { path: "NATEnabled", label: "Aktifkan NAT", type: "boolean", default: true },
      { path: "MACAddress", label: "MAC Address", type: "text", placeholder: "Contoh: 00:11:22:33:44:55" },
      { path: "Name", label: "Nama Koneksi", type: "text", placeholder: "Contoh: INTERNET" },
    ];

    // Check for VLAN-related parameters (vendor-specific)
    const vlanParams = [];
    for (const key of Object.keys(sampleConn).concat(Object.keys(firstConn))) {
      const lower = key.toLowerCase();
      if (lower.includes("vlan") || lower.includes("vlanid")) {
        vlanParams.push({ path: key, label: `VLAN ${key.replace(/[A-Z]/g, ' $&').trim()}`, type: "number", placeholder: "Contoh: 10" });
      }
    }

    // Merge: standard params first, then scanned writable ones, then VLAN
    const mergedParams = [];
    const addedPaths = new Set();

    for (const sp of standardParams) {
      mergedParams.push(sp);
      addedPaths.add(sp.path);
    }

    for (const sp of scannedParams) {
      if (!addedPaths.has(sp.path)) {
        mergedParams.push(sp);
        addedPaths.add(sp.path);
      }
    }

    for (const vp of vlanParams) {
      if (!addedPaths.has(vp.path)) {
        mergedParams.push(vp);
        addedPaths.add(vp.path);
      }
    }

    return res.json({
      success: true,
      data: {
        manufacturer,
        modelName,
        softwareVersion,
        hasWanStructure: true,
        connectionTypes: availableTypes,
        nextInstance,
        existingCount: existingInstances.length,
        wanBasePath: `${rootObj}.${wanDeviceKey}.${wanIndex}`,
        parameters: mergedParams,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.response ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};
