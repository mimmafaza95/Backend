import cron from "node-cron";
import { Op } from "sequelize";
import VendorConfigAcs from "../../models/VendorConfigAcs.js";
import DeviceAcs from "../../models/DeviceAcs.js";
import GenieACSHelper from "../../helper/genieAcsHelper.js";
import { extractAcsParameters } from "../../controller/vendor/genieAcsController.js";

export const startAcsRefreshScheduler = () => {
  cron.schedule(
    "0 */6 * * *",
    async () => {
      console.log("[AcsRefreshScheduler] Starting periodic ACS refresh...");

      try {
        const configs = await VendorConfigAcs.findAll();

        const groups = new Map();

        for (const config of configs) {
          const key = config.url || "__default__";
          if (!groups.has(key)) {
            groups.set(key, {
              acsModule: config.url
                ? new GenieACSHelper(config.url, config.jwtToken || "")
                : null,
              companyIds: [],
            });
          }
          groups.get(key).companyIds.push(config.companyInformationId);
        }

        for (const [key, group] of groups) {
          const acsModule = group.acsModule || new GenieACSHelper();

          console.log(`[AcsRefreshScheduler] Fetching devices for ACS ${key} (${group.companyIds.length} companies)...`);

          let acsDevices;
          try {
            acsDevices = await acsModule.getDevices();
          } catch (err) {
            console.error(`[AcsRefreshScheduler] Failed to fetch from ${key}:`, err.message);
            continue;
          }

          if (!acsDevices || acsDevices.length === 0) {
            console.log(`[AcsRefreshScheduler] No devices returned from ${key}`);
            continue;
          }

          const acsByDeviceId = new Map();
          for (const d of acsDevices) {
            acsByDeviceId.set(d._id, d);
          }

          for (const companyId of group.companyIds) {
            try {
              const existingDevices = await DeviceAcs.findAll({
                where: { companyInformationId: companyId },
              });

              if (existingDevices.length === 0) continue;

              const batchSize = 50;
              const updateQueue = [];
              const foundIds = new Set();

              for (const dev of existingDevices) {
                const acsDevice = acsByDeviceId.get(dev.deviceId);
                if (!acsDevice) continue;

                foundIds.add(dev.id);
                const freshParams = JSON.stringify(extractAcsParameters(acsDevice));
                const vpSync = acsDevice?.VirtualParameters || {};

                updateQueue.push({
                  id: dev.id,
                  parameters: freshParams,
                  SSID:
                    dev.SSID ||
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
                    dev.serialNumber,
                });
              }

              for (let i = 0; i < updateQueue.length; i += batchSize) {
                const batch = updateQueue.slice(i, i + batchSize);
                await Promise.all(
                  batch.map((item) =>
                    DeviceAcs.update(
                      {
                        parameters: item.parameters,
                        SSID: item.SSID,
                        macAddress: item.macAddress,
                        serialNumber: item.serialNumber,
                        status: "aktif",
                      },
                      { where: { id: item.id } },
                    ),
                  ),
                );
              }

              const nonaktifIds = existingDevices
                .filter((d) => !foundIds.has(d.id))
                .map((d) => d.id);
              if (nonaktifIds.length > 0) {
                await DeviceAcs.update(
                  { status: "nonaktif" },
                  { where: { id: { [Op.in]: nonaktifIds } } },
                );
              }

              console.log(
                `[AcsRefreshScheduler] Company ${companyId}: ${updateQueue.length}/${existingDevices.length} devices updated`,
              );
            } catch (err) {
              console.error(`[AcsRefreshScheduler] Error for company ${companyId}:`, err.message);
            }
          }
        }

        console.log("[AcsRefreshScheduler] Periodic refresh completed");
      } catch (error) {
        console.error("[AcsRefreshScheduler] Error:", error.message);
      }
    },
    {
      scheduled: true,
      timezone: "Asia/Jakarta",
    },
  );

  console.log("[AcsRefreshScheduler] initialized (every 6 hours)");
};
