import snmp from "net-snmp";
import pLimit from "p-limit";
import SnmpDevice from "../../models/SnmpDevice.js";
import SnmpOid from "../../models/SnmpOid.js";
import SnmpMatric from "../../models/SnmpMatric.js";
import SnmpInterface from "../../models/SnmpInterface.js";

class SnmpManager {
  constructor(concurrency = 50) {
    this.limit = pLimit(concurrency);
    this.oidCache = new Map();
  }

  /**
   * Load OIDs from database and cache them by vendor + deviceType
   */
  async refreshOidCache() {
    const oids = await SnmpOid.findAll();
    this.oidCache.clear();

    oids.forEach((o) => {
      const key = `${o.vendor}:${o.deviceType}`;
      if (!this.oidCache.has(key)) this.oidCache.set(key, []);
      this.oidCache.get(key).push(o);
    });
    console.log(
      `[SnmpManager] OID Cache refreshed. Total groups: ${this.oidCache.size}`,
    );
  }

  /**
   * Main entry point for polling
   */
  async pollAllActiveDevices() {
    console.time("PollingCycle");

    // 1. Refresh OID Cache
    await this.refreshOidCache();

    // 2. Get All active devices (bisa ribuan)
    const devices = await SnmpDevice.findAll({
      where: { isActive: true },
      include: [{ model: SnmpInterface }],
    });

    console.log(`[SnmpManager] Starting poll for ${devices.length} devices...`);

    // 3. Dispatch with concurrency limit
    const tasks = devices.map((device) => {
      return this.limit(() => this.processDevice(device));
    });

    const results = await Promise.all(tasks);

    // 4. Cleanup & Summary
    const successCount = results.filter((r) => r === true).length;
    console.log(
      `[SnmpManager] Polling finished. Success: ${successCount}/${devices.length}`,
    );
    console.timeEnd("PollingCycle");
  }

  /**
   * Process single device
   */
  async processDevice(device) {
    const oids =
      this.oidCache.get(`${device.vendor}:${device.deviceType}`) ||
      this.oidCache.get(`generic:all`) ||
      [];

    if (oids.length === 0) return false;

    const session = snmp.createSession(device.ipAddress, device.community, {
      version: device.snmpVersion === "v1" ? snmp.Version1 : snmp.Version2c,
      port: device.snmpPort || 161,
      timeout: device.timeout || 3000,
      retries: device.retry || 1,
    });

    try {
      const metricsToSave = [];

      // Misalkan kita buat logic simple:
      // - Jika isTable=false -> session.get
      // - Jika isTable=true -> session.subtree (walk)

      const scalarOids = oids.filter((o) => !o.isTable).map((o) => o.oid);
      const tableOids = oids.filter((o) => o.isTable);

      // Fetch Scalars (CPU, Uptime, etc)
      if (scalarOids.length > 0) {
        const scalarResults = await this._getOids(session, scalarOids);
        scalarResults.forEach((res) => {
          const oidDef = oids.find((o) => o.oid === res.oid);
          metricsToSave.push({
            vendor: device.vendor,
            deviceType: device.deviceType,
            metric: oidDef ? oidDef.metric : "unknown",
            value: this._parseValue(res.value),
            snmpDeviceId: device.id,
          });
        });
      }

      // Fetch Tables (Traffic per interface)
      // Note: Untuk skalabilitas OLT, kita walk interface traffic
      for (const tOid of tableOids) {
        const tableResults = await this._walkOid(session, tOid.oid);
        // Cocokkan index interface dengan snmp_interface yang sudah ada di DB
        tableResults.forEach((res) => {
          const ifIndex = res.oid.split(".").pop();
          const targetIf = device.snmp_interfaces?.find(
            (i) => i.ifIndex == ifIndex,
          );

          if (targetIf) {
            metricsToSave.push({
              vendor: device.vendor,
              deviceType: device.deviceType,
              metric: tOid.metric,
              value: this._parseValue(res.value),
              snmpDeviceId: device.id,
              snmpInterfaceId: targetIf.id,
            });
          }
        });
      }

      // Bulk Save Metrics (High Performance)
      if (metricsToSave.length > 0) {
        await SnmpMatric.bulkCreate(metricsToSave);
      }

      // Update status
      await device.update({ lastSeenAt: new Date() });

      return true;
    } catch (err) {
      console.error(
        `[SnmpManager] Error device ${device.name} (${device.ipAddress}):`,
        err.message,
      );
      return false;
    } finally {
      session.close();
    }
  }

  /**
   * Promisified SNMP Get
   */
  _getOids(session, oids) {
    return new Promise((resolve, reject) => {
      session.get(oids, (err, varbinds) => {
        if (err) return reject(err);
        resolve(varbinds);
      });
    });
  }

  /**
   * Promisified SNMP Walk/Subtree
   */
  _walkOid(session, oid) {
    return new Promise((resolve) => {
      const results = [];
      session.subtree(
        oid,
        (varbinds) => {
          for (const vb of varbinds) {
            if (snmp.isVarbindError(vb)) continue;
            results.push(vb);
          }
        },
        (err) => {
          if (err) console.error("Walk Error:", err);
          resolve(results);
        },
      );
    });
  }

  _parseValue(val) {
    if (Buffer.isBuffer(val)) return val.toString();
    return val;
  }
}

export default new SnmpManager();
