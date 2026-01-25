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

export const getdeviceMember = async (req, res) => {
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

    if (!getConfig) {
      return res.status(404).json({
        success: false,
        message: "Config not found",
      });
    }

    let acsModule = null;
    if (getConfig?.["url"]) {
      acsModule = new GenieACSHelper(
        getConfig?.["url"],
        getConfig?.["jwtToken"],
      );
    } else {
      acsModule = new GenieACSHelper();
    }

    const getAcsDevice = await acsModule.getDevices(
      JSON.stringify({ _id: getDevice.deviceId }),
    );

    let lanDevice = getAcsDevice[0].InternetGatewayDevice["LANDevice"]["1"];

    let tampungLan = [];
    Object.keys(lanDevice["WLANConfiguration"]).forEach((item, s) => {
      if (lanDevice["WLANConfiguration"][item]["SSID"]) {
        let dataLan = {
          ParameterSSID: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${
            s + 1
          }.SSID`,
          ParameterPassword: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${
            s + 1
          }.PreSharedKey.1.KeyPassphrase`,
          SSID: lanDevice["WLANConfiguration"][item]["SSID"]?.["_value"],
          enable: lanDevice["WLANConfiguration"][item]["Enable"]?.["_value"],
          password:
            lanDevice?.["WLANConfiguration"]?.[item]?.["PreSharedKey"]?.["1"]?.[
              "KeyPassphrase"
            ]?.["_value"] || "",
        };
        if (dataLan.enable || dataLan.enable == "true") {
          tampungLan.push(dataLan);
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

    if (!getConfig) {
      return res.status(404).json({
        success: false,
        message: "Config tidak ditemukan",
      });
    }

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

    const response = await acsModule.setParameterValues(
      getDevice.deviceId,
      bodyParameter,
    );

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
