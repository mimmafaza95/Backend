import dgram from "dgram";
import radius from "radius";
import md4 from "js-md4";
import { Buffer } from "buffer";
import crypto from "crypto";
import path from "path";

import VendorRadius from "../models/VendorRadius.js";
import Vendor from "../models/Vendor.js";
import * as Sentry from "@sentry/node";
import AccountList from "../models/AccountList.js";
import { Op } from "sequelize";
import VoucherGenerator from "../models/VoucherGenerator.js";
import __dirname from "../config/dirname.js";
import Member from "../models/Member.js";
import MemberSession from "../models/MemberSession.js";
import MemberBandwidthUsage from "../models/MemberBandwidthUsage.js";
import RadiusAuthLog from "../models/RadiusAuthLog.js";

// ==================== DEBOUNCE & RATE LIMITING ====================
// Cache untuk VendorRadius config (hindari query DB setiap request)
const vendorRadiusCache = new Map();
const VENDOR_CACHE_TTL = 60000; // 1 menit

// Rate limiting: batasi request per IP (MikroTik)
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW = 1000; // 1 detik
const RATE_LIMIT_MAX = 200; // maks 200 request per detik per IP

// Debounce: deduplicate request dari IP + username yang sama
const debounceMap = new Map();
const DEBOUNCE_WINDOW = 500; // 500ms debounce

// Rate limiter: cek apakah IP masih dalam batas
function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record || now - record.windowStart > RATE_LIMIT_WINDOW) {
    rateLimitMap.set(ip, { windowStart: now, count: 1 });
    return true;
  }

  record.count++;
  if (record.count > RATE_LIMIT_MAX) {
    console.warn(`[RATE LIMIT] Dropped request from ${ip} (${record.count}/${RATE_LIMIT_MAX})`);
    return false;
  }
  return true;
}

// Debounce: cek apakah request dari IP+username yang sama dalam window
function isDuplicateRequest(ip, username) {
  const key = `${ip}:${username}`;
  const now = Date.now();
  const record = debounceMap.get(key);

  if (record && now - record.timestamp < DEBOUNCE_WINDOW) {
    return true;
  }

  debounceMap.set(key, { timestamp: now });
  return false;
}

// Cleanup maps secara berkala (setiap 5 menit)
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimitMap) {
    if (now - record.windowStart > RATE_LIMIT_WINDOW * 2) {
      rateLimitMap.delete(key);
    }
  }
  for (const [key, record] of debounceMap) {
    if (now - record.timestamp > DEBOUNCE_WINDOW * 10) {
      debounceMap.delete(key);
    }
  }
}, 300000);

// Helper function untuk MS-CHAP
function generateNTResponse(challenge, peerChallenge, username, password) {
  // Generate NT-Hash dari password
  const passwordBuffer = Buffer.from(password, "utf16le");
  const ntHashHex = md4(passwordBuffer);
  const ntHash = Buffer.from(ntHashHex, "hex");

  // Generate Challenge Hash
  const challengeHash = crypto
    .createHash("sha1")
    .update(peerChallenge)
    .update(challenge)
    .update(Buffer.from(username, "utf8"))
    .digest()
    .slice(0, 8);

  // Generate NT Response menggunakan DES
  return desEncrypt(ntHash, challengeHash);
}

function desEncrypt(key, data) {
  // Expand key dari 16 bytes menjadi 21 bytes dengan padding
  const expandedKey = Buffer.concat([key, Buffer.alloc(5, 0)]);

  const result = Buffer.alloc(24);

  // Proses 3 blok DES
  for (let i = 0; i < 3; i++) {
    const desKey = expandedKey.slice(i * 7, i * 7 + 7);
    const key64 = createDesKey(desKey);

    const cipher = crypto.createCipheriv("des-ecb", key64, "");
    cipher.setAutoPadding(false);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    encrypted.copy(result, i * 8);
  }

  return result;
}

function createDesKey(key7) {
  // Konversi 7 bytes key menjadi 8 bytes DES key dengan parity bits
  const key8 = Buffer.alloc(8);

  key8[0] = key7[0] & 0xfe;
  key8[1] = ((key7[0] << 7) | (key7[1] >> 1)) & 0xfe;
  key8[2] = ((key7[1] << 6) | (key7[2] >> 2)) & 0xfe;
  key8[3] = ((key7[2] << 5) | (key7[3] >> 3)) & 0xfe;
  key8[4] = ((key7[3] << 4) | (key7[4] >> 4)) & 0xfe;
  key8[5] = ((key7[4] << 3) | (key7[5] >> 5)) & 0xfe;
  key8[6] = ((key7[5] << 2) | (key7[6] >> 6)) & 0xfe;
  key8[7] = (key7[6] << 1) & 0xfe;

  return key8;
}

// Generate Authenticator Response untuk MS-CHAPv2
function generateAuthenticatorResponse(
  password,
  ntResponse,
  peerChallenge,
  challenge,
  username,
) {
  const passwordBuffer = Buffer.from(password, "utf16le");
  const ntHashHex = md4(passwordBuffer);
  const ntHash = Buffer.from(ntHashHex, "hex");
  const passwordHashHashHex = md4(ntHash);
  const passwordHashHash = Buffer.from(passwordHashHashHex, "hex");

  const magic1 = Buffer.from([
    0x4d, 0x61, 0x67, 0x69, 0x63, 0x20, 0x73, 0x65, 0x72, 0x76, 0x65, 0x72,
    0x20, 0x74, 0x6f, 0x20, 0x63, 0x6c, 0x69, 0x65, 0x6e, 0x74, 0x20, 0x73,
    0x69, 0x67, 0x6e, 0x69, 0x6e, 0x67, 0x20, 0x63, 0x6f, 0x6e, 0x73, 0x74,
    0x61, 0x6e, 0x74,
  ]);

  const magic2 = Buffer.from([
    0x50, 0x61, 0x64, 0x20, 0x74, 0x6f, 0x20, 0x6d, 0x61, 0x6b, 0x65, 0x20,
    0x69, 0x74, 0x20, 0x64, 0x6f, 0x20, 0x6d, 0x6f, 0x72, 0x65, 0x20, 0x74,
    0x68, 0x61, 0x6e, 0x20, 0x6f, 0x6e, 0x65, 0x20, 0x69, 0x74, 0x65, 0x72,
    0x61, 0x74, 0x69, 0x6f, 0x6e,
  ]);

  const sha1 = crypto.createHash("sha1");
  sha1.update(passwordHashHash);
  sha1.update(ntResponse);
  sha1.update(magic1);
  const digest = sha1.digest();

  const challengeHash = crypto
    .createHash("sha1")
    .update(peerChallenge)
    .update(challenge)
    .update(Buffer.from(username, "utf8"))
    .digest()
    .slice(0, 8);

  const authResponse = crypto
    .createHash("sha1")
    .update(digest)
    .update(challengeHash)
    .update(magic2)
    .digest();

  return authResponse;
}

// Verify MS-CHAP
function verifyMSChap(password, challenge, response) {
  try {
    const passwordBuffer = Buffer.from(password, "utf16le");
    const ntHashHex = md4(passwordBuffer);
    const ntHash = Buffer.from(ntHashHex, "hex");
    const expectedResponse = desEncrypt(ntHash, challenge);
    return expectedResponse.equals(response);
  } catch (error) {
    console.error("Error verifying MS-CHAP:", error);
    return false;
  }
}

// Verify MS-CHAPv2
function verifyMSChapV2(
  password,
  challenge,
  peerChallenge,
  response,
  username,
) {
  try {
    const expectedResponse = generateNTResponse(
      challenge,
      peerChallenge,
      username,
      password,
    );
    return expectedResponse.equals(response);
  } catch (error) {
    console.error("Error verifying MS-CHAPv2:", error);
    return false;
  }
}

// Verify CHAP (existing function)
function verifyChap(password, chapPassword, chapChallenge) {
  try {
    // chapPassword dan chapChallenge sudah dalam bentuk Buffer
    // Tidak perlu konversi lagi
    const chapPasswordBuf = chapPassword;
    const chapChallengeBuf = chapChallenge;

    // Byte pertama adalah CHAP ID
    const chapId = chapPasswordBuf[0];

    // 16 byte berikutnya adalah hash yang diterima
    const receivedHash = chapPasswordBuf.slice(1);

    // Hitung hash dengan MD5(ID + Password + Challenge)
    const calculatedHash = crypto
      .createHash("md5")
      .update(Buffer.from([chapId]))
      .update(Buffer.from(password, "utf8")) // Pastikan encoding UTF-8
      .update(chapChallengeBuf)
      .digest();

    const isValid = receivedHash.equals(calculatedHash);

    return isValid;
  } catch (error) {
    console.error("Error verifying CHAP:", error);
    return false;
  }
}

// Helper untuk logging auth radius secara non-blocking
const logRadiusAuth = (data) => {
  RadiusAuthLog.create(data).catch((err) => {
    console.error("Error saving RADIUS auth log:", err);
  });
};

async function verifyUser(server, msg, rinfo) {
  try {
    var username, password, packet;
    console.log(rinfo.address, "ini address");

    // Gunakan cache untuk VendorRadius config (hindari query DB berulang)
    let getRadius;
    const cacheKey = rinfo.address;
    const cached = vendorRadiusCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < VENDOR_CACHE_TTL) {
      getRadius = cached.data;
    } else {
      getRadius = await VendorRadius.findOne({
        where: {
          mikrotikIp: rinfo.address,
        },
        include: {
          model: Vendor,
          required: true,
          where: {
            status: 1,
          },
        },
        raw: true,
        nest: true,
      });

      if (getRadius) {
        vendorRadiusCache.set(cacheKey, {
          data: getRadius,
          timestamp: Date.now(),
        });
      }
    }

    if (getRadius) {
      packet = radius.decode({
        packet: msg,
        secret: getRadius.secret.toString(),
        raw: true,
      });

      let parameters = {
        packet,
        code: null,
        secret: getRadius.secret.toString(),
      };

      if (packet.code != "Access-Request") {
        return;
      }

      username = packet.attributes["User-Name"];
      password = packet.attributes?.["User-Password"] || null;

      // Debounce: skip request duplikat dari IP+username yang sama dalam 500ms
      if (isDuplicateRequest(rinfo.address, username)) {
        console.log(`[DEBOUNCE] Dropped duplicate from ${rinfo.address} user:${username}`);
        return;
      }

      const cekMember = await AccountList.findOne({
        where: {
          username: username,
          vendorId: {
            [Op.like]: `%${getRadius.vendorId}%`,
          },
        },
        include: [
          {
            model: VoucherGenerator,
            required: false,
          },
          {
            model: Member,
            required: false,
          },
        ],
        raw: true,
        nest: true,
      });

      if (cekMember) {
        let isAuthenticated = false;
        password = cekMember.password;

        // Cek apakah ada Vendor-Specific attributes (untuk MS-CHAP dari MikroTik)
        const vendorAttrs = packet.attributes["Vendor-Specific"] || {};

        // MS-CHAPv2 Authentication (prioritas tertinggi)
        if (vendorAttrs["MS-CHAP2-Response"]) {
          console.log("Using MS-CHAPv2 authentication");
          const msChapResponse = Buffer.isBuffer(
            vendorAttrs["MS-CHAP2-Response"],
          )
            ? vendorAttrs["MS-CHAP2-Response"]
            : Buffer.from(vendorAttrs["MS-CHAP2-Response"], "binary");
          const challenge = Buffer.isBuffer(vendorAttrs["MS-CHAP-Challenge"])
            ? vendorAttrs["MS-CHAP-Challenge"]
            : Buffer.from(vendorAttrs["MS-CHAP-Challenge"], "binary");

          // MS-CHAP2-Response format: Ident (1) + Flags (1) + Peer-Challenge (16) + Reserved (8) + NT-Response (24)
          const peerChallenge = msChapResponse.slice(2, 18);
          const ntResponse = msChapResponse.slice(26, 50);

          isAuthenticated = verifyMSChapV2(
            cekMember.password || cekMember.username,
            challenge,
            peerChallenge,
            ntResponse,
            username,
          );

          if (isAuthenticated) {
            // Generate MS-CHAP2-Success untuk response
            const authResponse = generateAuthenticatorResponse(
              cekMember.password || cekMember.username,
              ntResponse,
              peerChallenge,
              challenge,
              username,
            );

            const ident = msChapResponse[0];
            const successMessage = `S=${authResponse
              .toString("hex")
              .toUpperCase()}`;
            const msChap2Success = Buffer.concat([
              Buffer.from([ident]),
              Buffer.from(successMessage, "utf8"),
            ]);

            // Tambahkan MS-CHAP2-Success sebagai Vendor-Specific attribute
            const vendorId = Buffer.alloc(4);
            vendorId.writeUInt32BE(311); // Microsoft vendor ID

            const vendorType = Buffer.from([26]); // MS-CHAP2-Success type
            const vendorLen = Buffer.from([msChap2Success.length + 2]);
            const msChap2SuccessVsa = Buffer.concat([
              vendorId,
              vendorType,
              vendorLen,
              msChap2Success,
            ]);

            // Simpan untuk ditambahkan ke attributes nanti
            parameters["msChap2SuccessVsa"] = msChap2SuccessVsa;
          }
        }
        // MS-CHAP Authentication
        else if (vendorAttrs["MS-CHAP-Response"]) {
          const msChapResponse = Buffer.isBuffer(
            vendorAttrs["MS-CHAP-Response"],
          )
            ? vendorAttrs["MS-CHAP-Response"]
            : Buffer.from(vendorAttrs["MS-CHAP-Response"], "binary");
          const challenge = Buffer.isBuffer(vendorAttrs["MS-CHAP-Challenge"])
            ? vendorAttrs["MS-CHAP-Challenge"]
            : Buffer.from(vendorAttrs["MS-CHAP-Challenge"], "binary");

          // MS-CHAP-Response format: Ident (1) + Flags (1) + LM-Response (24) + NT-Response (24)
          const ntResponse = msChapResponse.slice(26, 50);

          isAuthenticated = verifyMSChap(
            cekMember.password || cekMember.username,
            challenge,
            ntResponse,
          );
        }
        // CHAP Authentication
        else if (
          packet.attributes?.["CHAP-Challenge"] &&
          packet.attributes["CHAP-Password"]
        ) {
          isAuthenticated = verifyChap(
            cekMember.password || cekMember.username,
            packet.attributes["CHAP-Password"],
            packet.attributes["CHAP-Challenge"],
          );
        } else if (password) {
          isAuthenticated = password === cekMember.password;
        }

        // Update status untuk voucher generator
        if (isAuthenticated && cekMember.voucher_generator) {
          await AccountList.update(
            {
              status: 1,
            },
            {
              where: {
                id: cekMember.id,
              },
            },
          );
        }

        // Setup attributes berdasarkan member type
        if (cekMember.member && cekMember.member?.["memberType"] == "ppoe") {
          let profiles = cekMember.member.isolir
            ? "SUSPEND"
            : cekMember.profile.toString();
          const vendorId = Buffer.alloc(4);
          vendorId.writeUInt32BE(14988); // MikroTik vendor ID

          const groupValue = Buffer.from(profiles, "utf8");
          const vendorType = Buffer.from([3]); // Mikrotik-Group
          const vendorLen = Buffer.from([groupValue.length + 2]);
          const mikrotikGroupVsa = Buffer.concat([
            vendorId,
            vendorType,
            vendorLen,
            groupValue,
          ]);

          parameters["attributes"] = [
            ["User-Name", username],
            ["Service-Type", "Framed-User"],
            ["Framed-Protocol", "PPP"],
            ["Vendor-Specific", mikrotikGroupVsa],
          ];

          // Tambahkan MS-CHAP2-Success jika ada
          if (parameters["msChap2SuccessVsa"]) {
            parameters["attributes"].push([
              "Vendor-Specific",
              parameters["msChap2SuccessVsa"],
            ]);
          }
        } else {
          parameters["attributes"] = [
            ["User-Name", username],
            ["Filter-Id", cekMember.profile.toString()],
          ];

          if (parameters["msChap2SuccessVsa"]) {
            parameters["attributes"].push([
              "Vendor-Specific",
              parameters["msChap2SuccessVsa"],
            ]);
          }
        }

        if (isAuthenticated) {
          const hasActiveMember = cekMember.member?.status === 1;
          const hasVoucher = Boolean(cekMember.voucher_generator);

          if (hasActiveMember || hasVoucher) {
            parameters.code = "Access-Accept";
            logRadiusAuth({
              username,
              status: "Accept",
              nasIp: rinfo.address,
              vendorId: getRadius.vendorId,
              callingStationId: packet.attributes["Calling-Station-Id"] || null,
              authType: vendorAttrs["MS-CHAP2-Response"]
                ? "MS-CHAPv2"
                : vendorAttrs["MS-CHAP-Response"]
                  ? "MS-CHAP"
                  : packet.attributes["CHAP-Password"]
                    ? "CHAP"
                    : "PAP",
            });
          } else {
            parameters.code = "Access-Reject";
            logRadiusAuth({
              username,
              status: "Reject",
              reason: "Member is inactive or voucher not found",
              nasIp: rinfo.address,
              vendorId: getRadius.vendorId,
              callingStationId: packet.attributes["Calling-Station-Id"] || null,
              authType: vendorAttrs["MS-CHAP2-Response"]
                ? "MS-CHAPv2"
                : vendorAttrs["MS-CHAP-Response"]
                  ? "MS-CHAP"
                  : packet.attributes["CHAP-Password"]
                    ? "CHAP"
                    : "PAP",
            });
          }
        } else {
          parameters.code = "Access-Reject";
          logRadiusAuth({
            username,
            status: "Reject",
            reason: "Invalid password",
            nasIp: rinfo.address,
            vendorId: getRadius.vendorId,
            callingStationId: packet.attributes["Calling-Station-Id"] || null,
            authType: vendorAttrs["MS-CHAP2-Response"]
              ? "MS-CHAPv2"
              : vendorAttrs["MS-CHAP-Response"]
                ? "MS-CHAP"
                : packet.attributes["CHAP-Password"]
                  ? "CHAP"
                  : "PAP",
          });
        }
      } else {
        parameters.code = "Access-Reject";
        logRadiusAuth({
          username,
          status: "Reject",
          reason: "Username tidak di temukan",
          nasIp: rinfo.address,
          vendorId: getRadius.vendorId,
          callingStationId: packet.attributes["Calling-Station-Id"] || null,
          authType: packet.attributes["CHAP-Password"] ? "CHAP" : "PAP",
        });
      }

      var response = radius.encode_response(parameters);

      server.send(
        response,
        0,
        response.length,
        rinfo.port,
        rinfo.address,
        function (err, bytes) {
          if (err) {
            console.log("Error sending response to ", rinfo);
          }
        },
      );
    } else {
      packet = radius.decode({
        packet: msg,
        secret: "x",
      });
      let parameters = {
        packet,
        code: "Access-Reject",
        secret: "x",
      };
      var response = radius.encode_response(parameters);
      server.send(
        response,
        0,
        response.length,
        rinfo.port,
        rinfo.address,
        function (err, bytes) {
          if (err) {
            console.log("Error sending response to ", rinfo);
          }
        },
      );
    }
    return true;
  } catch (error) {
    console.error(`Error processing address ${rinfo.address}: ${error}`);
  }
}

export const startRadiusServer = () => {
  try {
    radius.add_dictionary(
      path.join(__dirname, "../../dictionary_mikrotik/share/dictionary"),
    );
    radius.add_dictionary(
      path.join(
        __dirname,
        "../../dictionary_mikrotik/share/dictionary.mikrotik",
      ),
    );

    const server = dgram.createSocket("udp4");

    server.on("message", async (msg, rinfo) => {
      try {
        // Rate limiting: batasi request per IP
        if (!checkRateLimit(rinfo.address)) {
          return; // Drop request yang melebihi batas
        }

        await verifyUser(server, msg, rinfo);
      } catch (error) {
        console.error("Error processing RADIUS request:", error);
        Sentry.captureException(error);
      }
    });

    server.on("accounting", (req, res) => {
      console.log(req, "hasil accounting");
    });

    server.on("listening", () => {
      const address = server.address();
      console.log(
        "RADIUS server listening on " + address.address + ":" + address.port,
      );
    });

    server.bind(1812);
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
  }
};

export const startAccountingRadius = () => {
  try {
    radius.add_dictionary(
      path.join(__dirname, "../../dictionary_mikrotik/share/dictionary"),
    );
    radius.add_dictionary(
      path.join(
        __dirname,
        "../../dictionary_mikrotik/share/dictionary.mikrotik",
      ),
    );

    const server = dgram.createSocket("udp4");

    server.on("message", async (msg, rinfo) => {
      try {
        // Rate limiting untuk accounting juga
        if (!checkRateLimit(`acct:${rinfo.address}`)) {
          return;
        }

        await accountingUser(server, msg, rinfo);
      } catch (error) {
        console.error("Error processing RADIUS accounting:", error);
        Sentry.captureException(error);
      }
    });

    server.on("accounting", (req, res) => {
      console.log(req, "hasil accounting");
    });

    server.on("listening", () => {
      const address = server.address();
      console.log(
        "RADIUS server listening on " + address.address + ":" + address.port,
      );
    });

    server.bind(1813);
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
  }
};

const accountingUser = async (server, msg, rinfo) => {
  try {
    console.log("Accounting request from:", rinfo.address);

    // Find the radius configuration based on the mikrotik IP (dengan cache)
    let getRadius;
    const cacheKey = `acct:${rinfo.address}`;
    const cached = vendorRadiusCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < VENDOR_CACHE_TTL) {
      getRadius = cached.data;
    } else {
      getRadius = await VendorRadius.findOne({
        where: {
          mikrotikIp: rinfo.address,
        },
        include: {
          model: Vendor,
          required: true,
          where: {
            status: 1,
          },
        },
        raw: true,
        nest: true,
      });

      if (getRadius) {
        vendorRadiusCache.set(cacheKey, {
          data: getRadius,
          timestamp: Date.now(),
        });
      }
    }

    if (!getRadius) {
      console.log("Unknown RADIUS client:", rinfo.address);
      return;
    }

    // Decode the RADIUS accounting packet
    const packet = radius.decode({
      packet: msg,
      secret: getRadius.secret.toString(),
    });

    if (packet.code !== "Accounting-Request") {
      console.log("Not an accounting request, ignoring");
      return;
    }

    const statusType = packet.attributes["Acct-Status-Type"];
    const username = packet.attributes["User-Name"];
    const sessionId = packet.attributes["Acct-Session-Id"];
    const framedIpAddress = packet.attributes["Framed-IP-Address"] || "";
    const callingStationId = packet.attributes["Calling-Station-Id"] || ""; // MAC address
    const sessionTime = packet.attributes["Acct-Session-Time"] || 0; // session time in seconds
    const inputOctets = packet.attributes["Acct-Input-Octets"] || 0; // bytes received (download)
    const outputOctets = packet.attributes["Acct-Output-Octets"] || 0; // bytes sent (upload)
    const inputGigawords = packet.attributes["Acct-Input-Gigawords"] || 0;
    const outputGigawords = packet.attributes["Acct-Output-Gigawords"] || 0;

    // Calculate total bytes (gigawords are 4GB multipliers for overflow handling)
    const totalInputBytes =
      BigInt(inputOctets) + BigInt(inputGigawords) * BigInt(4294967296);
    const totalOutputBytes =
      BigInt(outputOctets) + BigInt(outputGigawords) * BigInt(4294967296);

    // Find the member based on username
    const accountList = await AccountList.findOne({
      where: {
        username: username,
        vendorId: {
          [Op.like]: `%${getRadius.vendorId}%`,
        },
      },
      include: [
        {
          model: Member,
          required: false,
        },
      ],
      raw: true,
      nest: true,
    });

    if (!accountList || !accountList.member) {
      console.log(`Member not found for username: ${username}`);
      // Still send accounting response even if member not found
      sendAccountingResponse(
        server,
        packet,
        getRadius.secret.toString(),
        rinfo,
      );
      return;
    }

    const member = accountList.member;
    const memberId = member.id;
    const memberType = member.memberType || "hotspot";

    switch (statusType) {
      case "Start":
        // Create new session when user logs in
        const existingSession = await MemberSession.findOne({
          where: {
            memberId: memberId,
            ipAddress: framedIpAddress,
          },
        });

        if (existingSession) {
          // Session exists with same IP - update it with new session info
          await MemberSession.update(
            {
              sessionId: sessionId,
              sessionKey: `${sessionId}_${Date.now()}`,
              username: username,
              macAddress: callingStationId,
              uptime: "0s",
              rxBytes: 0,
              txBytes: 0,
            },
            {
              where: {
                memberId: memberId,
                ipAddress: framedIpAddress,
              },
            },
          );
        } else {
          // No existing session with this IP - create new one
          try {
            await MemberSession.create({
              memberId: memberId,
              memberType: memberType,
              sessionId: sessionId,
              sessionKey: `${sessionId}_${Date.now()}`,
              username: username,
              ipAddress: framedIpAddress,
              macAddress: callingStationId,
              uptime: "0s",
              rxBytes: 0,
              txBytes: 0,
            });
          } catch (createError) {
            // Handle race condition - if another request created session in between
            if (createError.name === "SequelizeUniqueConstraintError") {
              await MemberSession.update(
                {
                  sessionId: sessionId,
                  sessionKey: `${sessionId}_${Date.now()}`,
                  username: username,
                  macAddress: callingStationId,
                  uptime: "0s",
                  rxBytes: 0,
                  txBytes: 0,
                },
                {
                  where: {
                    memberId: memberId,
                    ipAddress: framedIpAddress,
                  },
                },
              );
            } else {
              throw createError;
            }
          }
        }
        break;

      case "Interim-Update":
        // Update session data periodically
        await MemberSession.update(
          {
            uptime: formatUptime(sessionTime),
            rxBytes: totalInputBytes.toString(),
            txBytes: totalOutputBytes.toString(),
          },
          {
            where: {
              sessionId: sessionId,
              memberId: memberId,
            },
          },
        );
        break;

      case "Stop":
        await MemberSession.update(
          {
            uptime: formatUptime(sessionTime),
            rxBytes: totalInputBytes.toString(),
            txBytes: totalOutputBytes.toString(),
          },
          {
            where: {
              sessionId: sessionId,
              memberId: memberId,
            },
          },
        );

        const [bandwidthUsage, created] =
          await MemberBandwidthUsage.findOrCreate({
            where: { memberId: memberId },
            defaults: {
              memberId: memberId,
              memberType: memberType,
              uptimeSec: sessionTime,
              rxBytes: totalInputBytes.toString(),
              txBytes: totalOutputBytes.toString(),
              totalBytes: (totalInputBytes + totalOutputBytes).toString(),
              rateRx:
                sessionTime > 0
                  ? Math.floor(Number(totalInputBytes) / sessionTime)
                  : 0,
              rateTx:
                sessionTime > 0
                  ? Math.floor(Number(totalOutputBytes) / sessionTime)
                  : 0,
            },
          });

        if (!created) {
          await MemberBandwidthUsage.update(
            {
              memberType: memberType,
              uptimeSec: Number(bandwidthUsage.uptimeSec) + sessionTime,
              rxBytes: (
                BigInt(bandwidthUsage.rxBytes) + totalInputBytes
              ).toString(),
              txBytes: (
                BigInt(bandwidthUsage.txBytes) + totalOutputBytes
              ).toString(),
              totalBytes: (
                BigInt(bandwidthUsage.totalBytes) +
                totalInputBytes +
                totalOutputBytes
              ).toString(),
              rateRx:
                sessionTime > 0
                  ? Math.floor(Number(totalInputBytes) / sessionTime)
                  : 0,
              rateTx:
                sessionTime > 0
                  ? Math.floor(Number(totalOutputBytes) / sessionTime)
                  : 0,
            },
            {
              where: { memberId: memberId },
            },
          );
        }

        // Delete session when user logs out
        await MemberSession.destroy({
          where: {
            sessionId: sessionId,
            memberId: memberId,
          },
        });
        console.log(`Session ended and removed for member ${memberId}`);
        break;

      default:
        console.log(`Unknown Acct-Status-Type: ${statusType}`);
    }

    // Send accounting response
    sendAccountingResponse(server, packet, getRadius.secret.toString(), rinfo);
  } catch (error) {
    console.log("Accounting error:", error);
    Sentry.captureException(error);
  }
};

// Helper function to send accounting response
const sendAccountingResponse = (server, packet, secret, rinfo) => {
  try {
    const response = radius.encode_response({
      packet: packet,
      code: "Accounting-Response",
      secret: secret,
    });

    server.send(
      response,
      0,
      response.length,
      rinfo.port,
      rinfo.address,
      (err) => {
        if (err) {
          console.log("Error sending accounting response:", err);
        } else {
          console.log("Accounting response sent successfully");
        }
      },
    );
  } catch (error) {
    console.log("Error encoding accounting response:", error);
    Sentry.captureException(error);
  }
};

// Helper function to format uptime from seconds to readable string
const formatUptime = (seconds) => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  let result = "";
  if (days > 0) result += `${days}d `;
  if (hours > 0) result += `${hours}h `;
  if (minutes > 0) result += `${minutes}m `;
  result += `${secs}s`;

  return result.trim();
};
