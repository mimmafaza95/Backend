import dotenv from "dotenv";
import { Sequelize, DataTypes } from "sequelize";
import axios from "axios";

dotenv.config();

// === DB CONNECTION ===
const host = process.env.DATABASE_HOST;
const database = process.env.DATABASE_NAME;
const username = process.env.DATABASE_USERNAME;
const password = process.env.DATABASE_PASSWORD;
const port = process.env.DATABASE_PORT ?? '';

const db = new Sequelize(database, username, password, {
  host,
  dialect: "mysql",
  port,
  timezone: '+07:00',
  dialectOptions: { charset: 'utf8mb4', connectTimeout: 60000 },
  pool: { max: 20, min: 2, acquire: 30000, idle: 10000, evict: 1000 },
  define: { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' },
  logging: false
});

// === GENIEACS HELPER ===
class GenieACSHelper {
  constructor(url = process.env.GENIEACS_URL, jwtToken = process.env.JWT_ACS) {
    this.client = axios.create({
      baseURL: url,
      headers: jwtToken ? { Authorization: `Bearer ${jwtToken}` } : {}
    });
  }
  async getDevices(query = null) {
    let url = '/devices';
    const params = [];
    if (query) params.push('query=' + encodeURIComponent(query));
    if (params.length > 0) url += '/?' + params.join('&');
    const res = await this.client.get(url);
    return res.data;
  }
}

// === MODELS ===
const Member = db.define('member', {
  customerCode: { type: DataTypes.STRING },
  userId: { type: DataTypes.INTEGER }
}, { freezeTableName: true });

const DeviceAcs = db.define('device_acs', {
  SSID: { type: DataTypes.STRING },
  serialNumber: { type: DataTypes.TEXT('long') },
  deviceId: { type: DataTypes.TEXT('long') },
  memberId: { type: DataTypes.INTEGER },
  ssid_visibility: { type: DataTypes.TEXT('long') },
  parameters: { type: DataTypes.TEXT('long') }
}, { freezeTableName: true });

const CompanyInformation = db.define('company_information', {
  id: { type: DataTypes.INTEGER, primaryKey: true }
}, { freezeTableName: true });

const VendorConfigAcs = db.define('vendor_config_acs', {
  companyInformationId: { type: DataTypes.INTEGER },
  url: { type: DataTypes.STRING },
  jwtToken: { type: DataTypes.TEXT('long') }
}, { freezeTableName: true });

async function main() {
  const CUSTOMER_CODE = '7382158643';

  console.log('=== DEBUG SSID CUSTOMER ===');
  console.log('Customer Code:', CUSTOMER_CODE);
  console.log('');

  // 1. Find member
  const member = await Member.findOne({ where: { customerCode: CUSTOMER_CODE } });
  if (!member) {
    console.log('ERROR: Member not found');
    process.exit(1);
  }
  console.log('Member ID:', member.id);
  console.log('Member User ID:', member.userId);
  console.log('');

  // 2. Find DeviceAcs
  const device = await DeviceAcs.findOne({ where: { memberId: member.id } });
  if (!device) {
    console.log('ERROR: Device not found');
    process.exit(1);
  }
  console.log('Device ID:', device.id);
  console.log('Device deviceId:', device.deviceId);
  console.log('Device SSID (stored):', device.SSID);
  console.log('');

  // 3. Read ssid_visibility
  let ssidVisibility = {};
  try {
    if (device.ssid_visibility) ssidVisibility = JSON.parse(device.ssid_visibility);
  } catch (e) {
    ssidVisibility = {};
  }
  console.log('=== SSID VISIBILITY FROM DB ===');
  console.log(JSON.stringify(ssidVisibility, null, 2));
  console.log('');

  // 4. Get ACS config
  const companyId = device.companyInformationId;
  console.log('Company ID:', companyId);
  
  let acsConfig;
  if (companyId) {
    acsConfig = await VendorConfigAcs.findOne({ where: { companyInformationId: companyId } });
  }
  if (!acsConfig) {
    // Try to look up directly without company info
    console.log('No per-company ACS config, using default from .env');
  }
  let acsModule;
  if (acsConfig?.url) {
    acsModule = new GenieACSHelper(acsConfig.url, acsConfig.jwtToken);
    console.log('Using ACS config from DB:', acsConfig.url);
  } else {
    acsModule = new GenieACSHelper();
    console.log('Using default ACS config');
  }
  console.log('ACS URL:', process.env.GENIEACS_URL);

  // 5. Fetch device from GenieACS
  const rawDeviceId = decodeURIComponent(device.deviceId);
  const acsDevices = await acsModule.getDevices(JSON.stringify({ _id: rawDeviceId }));
  
  if (acsDevices.length === 0) {
    console.log('ERROR: Device not found in GenieACS');
    process.exit(1);
  }

  const acsDevice = acsDevices[0];
  console.log('');
  console.log('=== ACS DEVICE FOUND ===');
  console.log('ID:', acsDevice._id?._value || acsDevice._deviceId?._SerialNumber);
  console.log('');

  // 6. WLANConfiguration details
  let wlanConfig = acsDevice?.InternetGatewayDevice?.["LANDevice"]?.["1"]?.["WLANConfiguration"];
  if (!wlanConfig) {
    wlanConfig = acsDevice?.Device?.["LANDevice"]?.["1"]?.["WLANConfiguration"];
  }

  if (!wlanConfig) {
    console.log('ERROR: WLANConfiguration not found in ACS device');
    console.log('Available root keys:', Object.keys(acsDevice).join(', '));
    process.exit(1);
  }

  console.log('=== WLANCONFIGURATION KEYS ===');
  const keys = Object.keys(wlanConfig);
  console.log('Keys:', keys.join(', '));
  console.log('');

  // Process each WLAN entry
  console.log('=== SSID DETAILS ===');
  const allEntries = [];
  const tampungLan = [];

  keys.forEach((item) => {
    if (item === "_object" || item === "_version" || item === "_timestamp") return;

    const entry = wlanConfig[item];
    if (!entry?.SSID) return;

    const enableValue = entry.Enable?._value;
    const statusValue = entry.Status?._value;
    const totalAssoc = entry.TotalAssociations?._value;
    const assocEntries = entry.WLAN_AssociatedDeviceNumberOfEntries?._value;

    // Count AssociatedDevice
    const assocDev = entry.AssociatedDevice || {};
    let assocCount = 0;
    for (const ak in assocDev) {
      if (ak !== "_object" && ak !== "_timestamp" && ak !== "_writable") assocCount++;
    }

    // Enable detection
    let enable;
    const v = entry.Enable?._value;
    if (v === "1" || v === true || v === 1) enable = true;
    else if (v === "0" || v === false || v === 0) enable = false;
    else if (entry.Enable && entry.Enable._value === undefined) {
      if (statusValue === "Up") enable = true;
      else if (statusValue === "Down") enable = false;
      else if (assocCount > 0) enable = true;
      else enable = "unknown";
    } else {
      enable = Number(totalAssoc) > 0 || Number(assocEntries) > 0;
    }

    const ssid = entry.SSID?._value || device.SSID || '';
    const password = entry.PreSharedKey?.["1"]?.KeyPassphrase?._value || '';

    // ParameterSSID (using actual item key - same as vendor)
    const index = Number(item);
    const paramSSID = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${index}.SSID`;
    const paramPass = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${index}.PreSharedKey.1.KeyPassphrase`;

    // Visibility lookup
    const isVisible = ssidVisibility[paramSSID] !== false;

    console.log(`--- WLAN [${item}] (index=${index}) ---`);
    console.log('  SSID:', ssid);
    console.log('  Enable._value type:', typeof v, 'value:', JSON.stringify(v));
    console.log('  Enable object exists:', !!entry.Enable);
    console.log('  Enable detection result:', enable);
    console.log('  Status._value:', statusValue);
    console.log('  TotalAssociations:', totalAssoc);
    console.log('  WLAN_AssociatedDeviceNumberOfEntries:', assocEntries);
    console.log('  AssociatedDevice count:', assocCount);
    console.log('  hasPassword:', !!password);
    console.log('  ParameterSSID:', paramSSID);
    console.log('  ssidVisibility[paramSSID]:', ssidVisibility[paramSSID]);
    console.log('  isVisible:', isVisible);
    console.log('  Passes enable filter (enable===true):', enable === true);
    console.log('  Passes old filter (enable || enable=="true"):', !!(enable || enable == "true"));
    console.log('');

    allEntries.push({ SSID: ssid, enable, isVisible, paramSSID });

    // My new filter
    if (enable === true && isVisible) {
      tampungLan.push({ SSID: ssid, enable, isVisible });
    }
  });

  console.log('=== SUMMARY ===');
  console.log('Total WLAN entries:', allEntries.length);
  console.log('Entries passing (enable===true && isVisible):', tampungLan.length);
  console.log('Entries that would pass old filter:', allEntries.filter(e => (e.enable || e.enable == "true") && e.isVisible).length);

  if (tampungLan.length === 0) {
    console.log('');
    console.log('=== ROOT CAUSE ANALYSIS ===');
    console.log('No SSIDs pass the filter. Possible reasons:');
    const enableTrueCount = allEntries.filter(e => e.enable === true).length;
    const visibleCount = allEntries.filter(e => e.isVisible).length;
    console.log(`- SSIDs with enable===true: ${enableTrueCount}/${allEntries.length}`);
    console.log(`- SSIDs with isVisible: ${visibleCount}/${allEntries.length}`);
    
    if (enableTrueCount === 0) {
      console.log('  -> Enable detection is failing for ALL SSIDs.');
      console.log('  -> The Enable._value is likely not "1"/"0"/true/false/1/0.');
      console.log('  -> Check the "Enable._value type" and "value" for each entry above.');
    }
    if (visibleCount === 0) {
      console.log('  -> Visibility filter is hiding ALL SSIDs.');
      console.log('  -> Check ssidVisibility keys vs ParameterSSID values.');
    }
  }

  await db.close();
}

main().catch(err => {
  console.error('FATAL:', err);
  process.exit(1);
});
