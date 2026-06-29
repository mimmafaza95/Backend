import GenieACSHelper from "../../helper/genieAcsHelper.js";
import DeviceAcs from "../../models/DeviceAcs.js";
import Member from "../../models/Member.js";
import DeviceConfigAcs from "../../models/VendorConfigAcs.js";

export const checkDevice = async (req, res) => {
  try {
    const getMember = await Member.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (!getMember) {
      return res.json({
        success: false,
        message: "Member not found",
        data : []
      });
    }

    const getDevice = await DeviceAcs.findOne({
      where: {
        memberId: getMember.id,
      },
    });

    if (!getDevice) {
      return res.json({
        success: false,
        message: "Device not found",
        data : []
      });
    }

    return res.status(200).json({
      success: true,
      message: "Device ditemukan",
      data: getDevice,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const getDeviceMember = async (req, res) => {
  try {
    const getMember = await Member.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (!getMember) {
      return res.status(404).json({
        success: false,
        message: "Member not found",
      });
    }

    const getDevice = await DeviceAcs.findOne({
      where: {
        memberId: getMember.id,
      },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device not found",
      });
    }

    const getConfig = await DeviceConfigAcs.findOne({
      where: {
        companyInformationId: getDevice.companyInformationId,
      },
    });

    let acsModule = null;
    if (getConfig && getConfig?.["url"]) {
      acsModule = new GenieACSHelper(
        getConfig?.["url"],
        getConfig?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    const rawDeviceId = decodeURIComponent(getDevice.deviceId);
    const getAcsDevice = await acsModule.getDevices(
      JSON.stringify({ _id: rawDeviceId }),
    );

    let lanDevice = getAcsDevice[0].InternetGatewayDevice?.["LANDevice"]?.["1"];

    // Load SSID visibility preferences from database
    let ssidVisibility = {};
    try {
      if (getDevice.ssid_visibility) {
        ssidVisibility = JSON.parse(getDevice.ssid_visibility);
      }
    } catch (e) {
      ssidVisibility = {};
    }

    let allEntries = [];
    let tampungLan = [];
    Object.keys(lanDevice?.["WLANConfiguration"] || []).forEach((item) => {
      if (item === "_object" || item === "_version" || item === "_timestamp") return;
      if (lanDevice?.["WLANConfiguration"][item]["SSID"]) {
        const index = Number(item);
        const rawSsid = lanDevice["WLANConfiguration"][item]["SSID"]?.["_value"];
        const rawName = lanDevice["WLANConfiguration"][item]["Name"]?.["_value"];
        const dbSsid = getDevice.SSID || "";
        const ssidValue = rawSsid || rawName || (item === "1" ? dbSsid : `${dbSsid} ${item}`);
        let dataLan = {
          ParameterSSID: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${index}.SSID`,
          ParameterPassword: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${index}.PreSharedKey.1.KeyPassphrase`,
          SSID: ssidValue,
          enable: (() => {
              const v = lanDevice["WLANConfiguration"][item]["Enable"]?.["_value"];
              if (v === "1" || v === true || v === 1) return true;
              if (v === "0" || v === false || v === 0) return false;
              if (lanDevice["WLANConfiguration"][item]["Enable"] && lanDevice["WLANConfiguration"][item]["Enable"]["_value"] === undefined) {
                const status = lanDevice["WLANConfiguration"][item]?.["Status"]?.["_value"];
                if (status === "Up") return true;
                if (status === "Down") return false;
                const assocDev = lanDevice["WLANConfiguration"]?.[item]?.["AssociatedDevice"] || {};
                var assocCount = 0;
                for (var ak in assocDev) { if (ak !== "_object" && ak !== "_timestamp" && ak !== "_writable") assocCount++; }
                if (assocCount > 0) return true;
                return true;
              }
              return Number(lanDevice["WLANConfiguration"]?.[item]?.["TotalAssociations"]?.["_value"]) > 0 ||
                     Number(lanDevice["WLANConfiguration"]?.[item]?.["WLAN_AssociatedDeviceNumberOfEntries"]?.["_value"]) > 0;
            })(),
          hasPassword: !!lanDevice?.["WLANConfiguration"]?.[item]?.["PreSharedKey"]?.["1"]?.["KeyPassphrase"]?.["_value"],
        };

        // Filter by vendor visibility preference — default to visible if not set
        const isVisible = ssidVisibility[dataLan.ParameterSSID] !== false;
        allEntries.push({ ...dataLan, showToCustomer: isVisible });
        if (dataLan.enable && isVisible) {
          tampungLan.push({ ...dataLan, showToCustomer: isVisible });
        }
      }
    });

    return res.status(200).json({
      success: true,
      deviceId: getDevice.deviceId,
      data: tampungLan.length > 0 ? tampungLan : [],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateParameterAcsMember = async (req, res) => {
  try {
    const { deviceId, parameter } = req.body;

    if (!parameter || !Array.isArray(parameter) || parameter.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Parameter tidak valid",
      });
    }

    for (const item of parameter) {
      if (!item.parameter || typeof item.parameter !== "string") {
        return res.status(400).json({
          success: false,
          message: "Parameter name tidak valid",
        });
      }
      if (item.parameter.includes("SSID") && (!item.value || !item.value.toString().trim())) {
        return res.status(400).json({
          success: false,
          message: "SSID tidak boleh kosong",
        });
      }
      if (item.parameter.includes("KeyPassphrase") && item.value && item.value.toString().trim().length < 8) {
        return res.status(400).json({
          success: false,
          message: "Password minimal 8 karakter",
        });
      }
    }

    const getMember = await Member.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (!getMember) {
      return res.status(404).json({
        success: false,
        message: "Pelanggan tidak ditemukan",
      });
    }

    const getDevice = await DeviceAcs.findOne({
      where: {
        memberId: getMember.id,
        deviceId: deviceId,
      },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Perangkat tidak ditemukan",
      });
    }

    const getConfig = await DeviceConfigAcs.findOne({
      where: {
        companyInformationId: getDevice.companyInformationId,
      },
    });

    let acsModule = null;
    if (getConfig?.["url"]) {
      acsModule = new GenieACSHelper(
        getConfig?.["url"],
        getConfig?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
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

    return res.status(200).json({
      success: true,
      message: "Parameter berhasil diupdate",
      data: response,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
