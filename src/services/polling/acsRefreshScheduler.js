import cron from "node-cron";
import { Op } from "sequelize";
import VendorConfigAcs from "../../models/VendorConfigAcs.js";
import DeviceAcs from "../../models/DeviceAcs.js";
import GenieACSHelper from "../../helper/GenieACSHelper.js";
import { extractAcsParameters } from "../../controller/vendor/genieAcsController.js";

export const startAcsRefreshScheduler = () => {
  cron.schedule(
    "0 */6 * * *",
    async () => {
      console.log("[AcsRefreshScheduler] Starting periodic ACS refresh...");

      try {
        const configs = await VendorConfigAcs.findAll({
          where: { url: { [Op.ne]: null } },
        });

        if (configs.length === 0) {
          console.log("[AcsRefreshScheduler] No ACS configs found");
          return;
        }

        for (const config of configs) {
          const companyId = config.companyInformationId;
          console.log(`[AcsRefreshScheduler] Refreshing company ${companyId}...`);

          try {
            const acsModule = config.url
              ? new GenieACSHelper(config.url, config.jwtToken || "")
              : new GenieACSHelper();

            const existingDevices = await DeviceAcs.findAll({
              where: { companyInformationId: companyId },
            });

            if (existingDevices.length === 0) {
              console.log(`[AcsRefreshScheduler] No devices for company ${companyId}`);
              continue;
            }

            const deviceMap = {};
            for (const dev of existingDevices) {
              deviceMap[dev.deviceId] = dev;
            }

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

            const nonaktifIds = existingDevices
              .filter((d) => !foundInAcs.has(d.id))
              .map((d) => d.id);
            if (nonaktifIds.length > 0) {
              await DeviceAcs.update(
                { status: 'nonaktif' },
                { where: { id: { [Op.in]: nonaktifIds } } },
              );
            }

            console.log(
              `[AcsRefreshScheduler] Company ${companyId}: ${updatedCount}/${existingDevices.length} devices refreshed`,
            );
          } catch (err) {
            console.error(`[AcsRefreshScheduler] Error refreshing company ${companyId}:`, err.message);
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
