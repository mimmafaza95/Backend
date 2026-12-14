import { RouterOSAPI } from "node-routeros";
import { Op } from "sequelize";
import Vendor from "../models/Vendor.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import MappingProfile from "../models/MappingProfile.js";
import VendorPackage from "../models/VendorPackage.js";
import CompanyInformation from "../models/CompanyInformation.js";
import {
  paramsLogins,
  decryptSession,
  encryptSession,
} from "./HelperAll.js";

// Marker agar script bisa dideteksi & tidak dipasang dobel.
const SESSION_MARKER = "# isp-session-event";

// Base URL webhook riwayat up/down.
// Prioritas: env SESSION_WEBHOOK_BASE_URL (explicit) → fallback NODE_ENV.
const getBaseUrl = () => {
  if (process.env.SESSION_WEBHOOK_BASE_URL) {
    return process.env.SESSION_WEBHOOK_BASE_URL.replace(/\/+$/, "");
  }
  return process.env.NODE_ENV === "development"
    ? "http://171.0.81.252:5000"
    : "https://api.mybridge.co.id";
};

const getEndpoint = () => `${getBaseUrl()}/session_event`;

/**
 * Script POST webhook riwayat up/down.
 * Dipakai untuk field on-up/on-down (/ppp profile)
 * dan on-login/on-logout (/ip hotspot user profile).
 *
 * @param {"up"|"down"} event
 * @param {string} apiToken vendor.sessionToken
 * @param {"ppp"|"hotspot"} mode
 */
export const generateSessionEventScript = (event, apiToken, mode = "ppp") => {
  const endpoint = getEndpoint();

  // Sumber variabel event berbeda antara PPP dan Hotspot.
  const sourceLines =
    mode === "ppp"
      ? `
:local userName $user
:local ipAddr $"remote-address"
:local macAddr $"caller-id"
:local ifName ""
:do { :set ifName [/interface get $interface name] } on-error={}
`
      : `
:local userName $user
:local ipAddr $ip
:local macAddr $mac
:local ifName ""
`;

  return `${SESSION_MARKER}
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]
${sourceLines}
:local data ("{\\"event\\":\\"${event}\\",\\"username\\":\\"" . $userName . "\\",\\"ipAddress\\":\\"" . $ipAddr . "\\",\\"macAddress\\":\\"" . $macAddr . "\\",\\"interface\\":\\"" . $ifName . "\\",\\"routerIdentity\\":\\"" . $routerId . "\\"}")
:do {
    /tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no check-certificate=no
} on-error={}
`;
};

/**
 * Gabungkan script ke field yang sudah terisi (append, jangan timpa).
 * Bila script lama sudah ada tapi endpoint-nya berbeda, blok lama DIGANTI
 * dengan yang baru — script pihak lain sebelum marker tetap dipertahankan.
 * @returns {string|null} null bila script sudah terpasang & endpoint sesuai
 */
export const appendScript = (existing, addition) => {
  const base = (existing || "").trim();
  const markerIdx = base.indexOf(SESSION_MARKER);

  // Belum ada script → append.
  if (markerIdx === -1) {
    if (!base) return addition;
    return base.endsWith(";") ? `${base}\n${addition}` : `${base};\n${addition}`;
  }

  // Sudah ada: cek apakah endpoint yang tertanam sudah sesuai sekarang.
  const oldBlock = base.slice(markerIdx);
  if (oldBlock.includes(getEndpoint())) return null; // sudah benar, skip

  // Endpoint lama berbeda → ganti hanya blok setelah marker.
  const thirdParty = base.slice(0, markerIdx).trimEnd();
  if (!thirdParty) return addition;
  return thirdParty.endsWith(";")
    ? `${thirdParty}\n${addition}`
    : `${thirdParty};\n${addition}`;
};

/**
 * Ambil/generate sessionToken untuk router fisik.
 * Token lama dipakai hanya bila payload-nya menunjuk router fisik yang sama;
 * selain itu di-regenerate agar webhook resolve router dengan benar.
 * @returns {string|null} null bila tidak ada vendor untuk router itu
 */
const resolveSessionToken = async (physicalRow) => {
  // Utamakan vendor pemilik router, lalu vendor lain yang menunjuk router itu.
  let vendor = await Vendor.findOne({
    where: { vendorMikrotikId: physicalRow.id, userId: physicalRow.userId },
    raw: true,
  });
  if (!vendor) {
    vendor = await Vendor.findOne({
      where: { vendorMikrotikId: physicalRow.id },
      raw: true,
    });
  }
  if (!vendor) return null;

  if (vendor.sessionToken) {
    try {
      const payload = JSON.parse(decryptSession(vendor.sessionToken) || "{}");
      if (Number(payload.mikrotikId) === Number(physicalRow.id)) {
        return vendor.sessionToken;
      }
    } catch (_) {
      // token rusak → regenerate di bawah
    }
  }

  let companyInformationId = vendor.companyInformationId;
  if (!companyInformationId) {
    const company = await CompanyInformation.findOne({
      where: { userId: physicalRow.userId },
      attributes: ["id"],
      raw: true,
    });
    companyInformationId = company?.id || null;
  }

  const newToken = encryptSession(
    JSON.stringify({
      userId: physicalRow.userId,
      vendorId: vendor.id,
      mikrotikId: physicalRow.id,
      companyInformationId,
    }),
  );
  await Vendor.update({ sessionToken: newToken }, { where: { id: vendor.id } });
  return newToken;
};

/**
 * Tanam script riwayat up/down ke semua profile paket
 * yang menjadi mapping router fisik ini (termasuk row clone mitra —
 * clone menunjuk perangkat yang sama, jadi profile-nya juga sama).
 * Idempoten — aman dipanggil berkali-kali.
 *
 * @param {number} mikrotikId
 * @returns {Promise<{installed:number, skipped:number}|null>}
 */
export const installSessionScripts = async (mikrotikId) => {
  try {
    const row = await VendorMikrotik.findByPk(mikrotikId, { raw: true });
    if (!row) return null;

    // Clone → resolve ke router fisik (script hanya ditanam di fisik).
    const physicalId = row.sourceMikrotikId || row.id;
    const physicalRow =
      physicalId === row.id
        ? row
        : await VendorMikrotik.findByPk(physicalId, { raw: true });
    if (!physicalRow) return null;

    const apiToken = await resolveSessionToken(physicalRow);
    if (!apiToken) {
      console.log(
        `[SESSION SCRIPT] tidak ada vendor untuk mikrotik ${physicalId}, lewati`,
      );
      return null;
    }

    // Kumpulkan mapping profile router fisik + clone-nya.
    const cloneRows = await VendorMikrotik.findAll({
      where: { sourceMikrotikId: physicalId },
      attributes: ["id"],
      raw: true,
    });
    const rowIds = [physicalId, ...cloneRows.map((r) => r.id)];

    const mappings = await MappingProfile.findAll({
      where: { vendorMikrotikId: { [Op.in]: rowIds } },
      include: {
        model: VendorPackage,
        attributes: ["id", "name", "packageType"],
        required: true,
      },
      raw: true,
      nest: true,
    });

    // Profile PPPOE → field on-up/on-down di /ppp/profile
    // Profile hotspot → field on-login/on-logout di /ip/hotspot/user/profile
    const pppProfiles = [
      ...new Set(
        mappings
          .filter(
            (m) => m.vendor_package?.packageType === "ppoe" && m.profile,
          )
          .map((m) => m.profile),
      ),
    ];
    const hotspotProfiles = [
      ...new Set(
        mappings
          .filter(
            (m) => m.vendor_package?.packageType === "hotspot" && m.profile,
          )
          .map((m) => m.profile),
      ),
    ];

    if (!pppProfiles.length && !hotspotProfiles.length) return null;

    const client = new RouterOSAPI(paramsLogins(physicalRow));
    let installed = 0;
    let skipped = 0;

    try {
      await client.connect();

      for (const profileName of pppProfiles) {
        try {
          const rows = await client.write("/ppp/profile/print", [
            `?name=${profileName}`,
          ]);
          if (!rows?.length) continue;

          const onUp = appendScript(
            rows[0]["on-up"],
            generateSessionEventScript("up", apiToken, "ppp"),
          );
          const onDown = appendScript(
            rows[0]["on-down"],
            generateSessionEventScript("down", apiToken, "ppp"),
          );

          if (onUp === null && onDown === null) {
            skipped++;
            continue;
          }

          const params = [`=numbers=${rows[0][".id"]}`];
          if (onUp !== null) params.push(`=on-up=${onUp}`);
          if (onDown !== null) params.push(`=on-down=${onDown}`);
          await client.write("/ppp/profile/set", params);
          installed++;
        } catch (error) {
          console.error(
            `[SESSION SCRIPT] gagal tanam ppp profile ${profileName}:`,
            error.message,
          );
        }
      }

      for (const profileName of hotspotProfiles) {
        try {
          const rows = await client.write(
            "/ip/hotspot/user/profile/print",
            [`?name=${profileName}`],
          );
          if (!rows?.length) continue;

          const onLogin = appendScript(
            rows[0]["on-login"],
            generateSessionEventScript("up", apiToken, "hotspot"),
          );
          const onLogout = appendScript(
            rows[0]["on-logout"],
            generateSessionEventScript("down", apiToken, "hotspot"),
          );

          if (onLogin === null && onLogout === null) {
            skipped++;
            continue;
          }

          const params = [`=numbers=${rows[0][".id"]}`];
          if (onLogin !== null) params.push(`=on-login=${onLogin}`);
          if (onLogout !== null) params.push(`=on-logout=${onLogout}`);
          await client.write("/ip/hotspot/user/profile/set", params);
          installed++;
        } catch (error) {
          console.error(
            `[SESSION SCRIPT] gagal tanam hotspot profile ${profileName}:`,
            error.message,
          );
        }
      }
    } finally {
      client.close();
    }

    console.log(
      `[SESSION SCRIPT] mikrotik ${physicalId}: ${installed} profile dipasangi, ${skipped} sudah terpasang`,
    );
    return { installed, skipped };
  } catch (error) {
    console.error(
      `[SESSION SCRIPT] install error mikrotik ${mikrotikId}:`,
      error.message,
    );
    return null;
  }
};
