import { RouterOSAPI } from "node-routeros";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import { decryptData } from "../../helper/HelperAll.js";
import SnmpDevice from "../../models/SnmpDevice.js";
import SnmpInterface from "../../models/SnmpInterface.js";
import SnmpOnu from "../../models/SnmpOnu.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";

const COMMANDS = {
  zte: {
    onuState: "show gpon onu state all",
    onuOptical: "show gpon onu optical-info all",
    onuUncfg: "show gpon onu uncfg",
    cpu: "show cpu",
    memory: "show memory",
    environment: "show environment",
    uptime: "show system uptime",
  },
  hsgq: {
    onuState: "show ont-info all",
    onuOptical: "show ont-optical all",
    cpu: "show cpu-usage",
    memory: "show memory all",
  },
};

async function executeViaMikrotik(mikrotik, oltDevice, command) {
  const client = new RouterOSAPI({
    host: decryptData(mikrotik.host),
    port: Number(decryptData(mikrotik.port)),
    user: decryptData(mikrotik.username),
    password: decryptData(mikrotik.password),
    timeout: 30000,
    keepalive: false,
    logging: false,
  });

  try {
    await client.connect();

    const cmd = oltDevice.connectionType === "telnet" ? "/tool/telnet" : "/tool/ssh";
    const params = [
      `=address=${oltDevice.ipAddress}`,
      `=user=${oltDevice.telnetUsername}`,
      `=port=${oltDevice.connectionType === "telnet" ? 23 : oltDevice.telnetPort || 22}`,
    ];

    if (oltDevice.telnetPassword) {
      params.push(`=password=${oltDevice.telnetPassword}`);
    }

    if (oltDevice.connectionType !== "telnet") {
      params.push(`=command=${command}`);
    }

    const result = await client.write(`/${cmd}`, params);

    let output = "";
    if (Array.isArray(result)) {
      output = result
        .map((item) => {
          if (typeof item === "string") return item;
          if (item?.resp) return item.resp;
          if (item?.message) return item.message;
          return Object.values(item || {}).join(" ");
        })
        .join("\n");
    } else if (typeof result === "string") {
      output = result;
    }

    return output;
  } finally {
    try {
      await client.close();
    } catch (_) {}
  }
}

function parseZteOnuState(output) {
  const onus = [];
  const lines = output.split("\n").map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    if (line.includes("Index") || line.includes("---") || line.includes("=") || line.match(/^\d+\s+cards?$/i)) {
      continue;
    }

    const parts = line.split(/\s{2,}|\t+/);
    if (parts.length < 2) {
      const spaced = line.trim().split(/\s+/);
      if (spaced.length >= 4) {
        const idx = spaced[0];
        const sn = spaced[1];
        const status = spaced[2] || "unknown";
        const rest = spaced.slice(3).join(" ");

        onus.push({
          index: idx,
          sn,
          status,
          raw: line,
        });
      }
      continue;
    }

    const idx = parts[0].trim();
    const sn = parts[1].trim();
    const status = parts[2]?.trim() || "unknown";

    onus.push({
      index: idx,
      sn,
      status,
      raw: line,
    });
  }

  return onus;
}

function parseZteOnuOptical(output) {
  const onuMap = {};
  const lines = output.split("\n").map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    if (line.includes("Index") || line.includes("---") || line.match(/^\d+\s+cards?$/i)) {
      continue;
    }

    const parts = line.split(/\s{2,}|\t+/);
    if (parts.length < 2) {
      const spaced = line.trim().split(/\s+/);
      if (spaced.length >= 4) {
        const idx = spaced[0];
        const rxPower = spaced.find((p) => p.startsWith("-") && p.includes("."));
        const distance = spaced.find((p) => p.includes("km") || p.includes("m"));
        if (idx) {
          onuMap[idx] = {
            rxPower: rxPower || null,
            distance: distance || null,
          };
        }
      }
      continue;
    }

    const idx = parts[0].trim();
    onuMap[idx] = {
      rxPower: parts.slice(1).find((p) => p.startsWith("-") && p.includes(".")) || null,
      distance: parts.slice(1).find((p) => p.includes("km") || p.includes("m")) || null,
    };
  }

  return onuMap;
}

function parseZteCpu(output) {
  const match = output.match(/CPU\s+usage\D*(\d+)/i) || output.match(/(\d+)%/);
  return match ? parseInt(match[1]) : 0;
}

function parseZteMemory(output) {
  const match = output.match(/memory\s+usage\D*(\d+)/i) || output.match(/total.*?(\d+).*?used.*?(\d+)/i);
  if (match && match[2]) {
    return Math.round((parseInt(match[2]) / parseInt(match[1])) * 100);
  }
  return match ? parseInt(match[1]) : 0;
}

function parseZteTemperature(output) {
  const tempMatch = output.match(/(\d+)\s*[°Cc]/);
  return tempMatch ? tempMatch[1] : null;
}

function parseZteUptime(output) {
  const match = output.match(/(\d+\s*(?:d|day|h|hour|m|min|s|sec)[\s\d\w]*)/i);
  return match ? match[1].trim() : null;
}

function convertPowerToDBM(rawPower) {
  if (!rawPower) return null;
  const cleaned = rawPower.replace(/[^\d.-]/g, "");
  const num = parseFloat(cleaned);
  if (isNaN(num)) return null;
  return Math.round(num * 100);
}

function convertDistance(rawDistance) {
  if (!rawDistance) return null;
  const kmMatch = rawDistance.match(/([\d.]+)\s*km/i);
  if (kmMatch) return Math.round(parseFloat(kmMatch[1]) * 1000);
  const mMatch = rawDistance.match(/([\d.]+)\s*m/i);
  if (mMatch) return Math.round(parseFloat(mMatch[1]));
  const num = parseFloat(rawDistance.replace(/[^\d.-]/g, ""));
  if (isNaN(num)) return null;
  return Math.round(num);
}

function parseHsgqOnuState(output) {
  const onus = [];
  const lines = output.split("\n");
  let started = false;
  for (const line of lines) {
    const raw = line.replace(/\r$/, "");
    if (!raw.trim()) continue;
    if (/^-{3,}/.test(raw.trim())) { started = true; continue; }
    if (!started) continue;
    if (/^Total:/i.test(raw.trim())) continue;
    if (/^(PON\/ONU|Serial|Number)/.test(raw.trim())) continue;
    if (/^OLT[#>]/.test(raw.trim())) continue;
    const idx = raw.slice(0, 8).trim();
    const sn = raw.slice(9, 21).trim();
    const runState = raw.slice(37, 43).trim();
    const name = raw.slice(86).trim();
    const isOnline = runState === "Online" || runState === "online";
    if (!idx || !sn || !/^\d/.test(idx)) continue;
    onus.push({ index: idx, sn, status: isOnline ? "online" : "offline", name });
  }
  return onus;
}

function parseHsgqCpu(output) {
  const match = output.match(/CPU\s+usage\s+is\s+([\d.]+)/i);
  if (match) return Math.round(parseFloat(match[1]));
  const pct = output.match(/([\d.]+)%/);
  return pct ? Math.round(parseFloat(pct[1])) : 0;
}

function parseHsgqMemory(output) {
  const match = output.match(/(\d+)\s*%/);
  return match ? parseInt(match[1]) : 0;
}

import { Client as SshClient } from "ssh2";
import net from "net";

async function checkMikrotikTools(mikrotikId) {
  try {
    const mikrotik = await VendorMikrotik.findByPk(mikrotikId);
    if (!mikrotik) return { hasTools: false, message: "MikroTik tidak ditemukan" };
    const client = new RouterOSAPI({
      host: decryptData(mikrotik.host),
      port: Number(decryptData(mikrotik.port)),
      user: decryptData(mikrotik.username),
      password: decryptData(mikrotik.password),
      timeout: 10000,
    });
    await client.connect();
    const pkgs = await client.write("/system/package/print");
    await client.close();
    const names = pkgs.map(p => p.name);
    const hasTools = names.includes("tools");
    return {
      hasTools,
      packages: names,
      message: hasTools ? "OK" : "Package 'tools' belum terinstall. Buka WinBox → System → Packages → centang 'tools' → Download & Install → Reboot.",
    };
  } catch (e) {
    return { hasTools: false, message: "Gagal konek ke MikroTik: " + e.message };
  }
}

async function executeViaSshTunnel(mikrotik, device, command) {
  const mikHost = decryptData(mikrotik.host);
  const mikUser = decryptData(mikrotik.username);
  const mikPass = decryptData(mikrotik.password);
  const targetPort = device.connectionType === "telnet" ? (device.telnetPort || 23) : 22;

  if (device.connectionType !== "telnet") {
    // SSH via tunnel: nested SSH through MikroTik
    return new Promise((resolve, reject) => {
      const proxy = new SshClient();
      proxy.on("ready", () => {
        proxy.forwardOut("127.0.0.1", 0, device.ipAddress, targetPort, (err, tunnel) => {
          if (err) { proxy.end(); reject(new Error("Tunnel: " + err.message)); return; }
          const inner = new SshClient();
          inner.on("ready", () => {
            inner.exec(command, (err, stream) => {
              if (err) { inner.end(); proxy.end(); reject(err); return; }
              let out = "";
              stream.on("data", d => out += d.toString());
              stream.on("close", () => { inner.end(); proxy.end(); resolve(out); });
            });
          }).on("error", e => { proxy.end(); reject(e); })
          .connect({ sock: tunnel, username: device.telnetUsername, password: device.telnetPassword, readyTimeout: 15000 });
        });
      }).on("error", e => reject(e))
      .connect({ host: mikHost, port: 22, username: mikUser, password: mikPass, readyTimeout: 15000 });
    });
  }

  // Telnet via tunnel
  return new Promise((resolve, reject) => {
    const proxy = new SshClient();
    proxy.on("ready", () => {
      proxy.forwardOut("127.0.0.1", 0, device.ipAddress, targetPort, (err, tunnel) => {
        if (err) { proxy.end(); reject(new Error("Tunnel: " + err.message)); return; }
        let output = "";
        let step = "login";
        tunnel.on("data", (data) => {
          const text = data.toString();
          output += text;
          if (step === "login" && /login:|Login:|Username:|user:/i.test(text)) {
            tunnel.write((device.telnetUsername || "") + "\r\n");
            step = "password";
          } else if (step === "password" && /[Pp]assword:/i.test(text)) {
            tunnel.write((device.telnetPassword || "") + "\r\n");
            step = "prompt";
          } else if (step === "prompt" && /[>#$]/i.test(text)) {
            tunnel.write(command + "\r\n");
            step = "wait";
            setTimeout(() => { tunnel.end(); }, 3000);
          } else if (step === "prompt" && text.length > 10) {
            tunnel.write(command + "\r\n");
            step = "wait";
            setTimeout(() => { tunnel.end(); }, 3000);
          }
        });
        tunnel.on("close", () => { proxy.end(); resolve(output); });
        tunnel.on("error", (e) => { proxy.end(); reject(e); });
        setTimeout(() => { tunnel.end(); }, 20000);
      });
    }).on("error", e => reject(e))
    .connect({ host: mikHost, port: 22, username: mikUser, password: mikPass, readyTimeout: 15000 });
  });
}

async function executeTelnetViaTunnel(mikrotik, device, command) {
  const mikHost = decryptData(mikrotik.host);
  const mikUser = decryptData(mikrotik.username);
  const mikPass = decryptData(mikrotik.password);

  return new Promise((resolve, reject) => {
    const ssh = new SshClient();
    ssh.on("ready", () => {
      ssh.forwardOut("127.0.0.1", 0, device.ipAddress, device.telnetPort || 23, (err, tunnelStream) => {
        if (err) { ssh.end(); reject(new Error("Tunnel: " + err.message)); return; }

        let output = "";
        let step = "login";
        let usernameSent = false;
        let passwordSent = false;

        tunnelStream.on("data", (data) => {
          const raw = data.toString();
          output += raw;
          const text = stripIac(data);

          if (step === "login" && /login:|Login:|Username:|user:/i.test(text)) {
            tunnelStream.write(device.telnetUsername + "\r\n");
            step = "password";
          } else if (step === "password" && /[Pp]assword:/i.test(text)) {
            tunnelStream.write((device.telnetPassword || "") + "\r\n");
            step = "command";
          } else if (step === "command" && /[>#$]/i.test(text)) {
            tunnelStream.write(command + "\r\n");
            step = "output";
            setTimeout(() => {
              tunnelStream.write("exit\r\n");
            }, 2000);
          }
        });

        tunnelStream.on("close", () => {
          ssh.end();
          resolve(output);
        });

        tunnelStream.on("error", (err) => {
          ssh.end();
          reject(err);
        });

        setTimeout(() => {
          tunnelStream.end();
        }, 15000);
      });
    });

    ssh.on("error", (err) => {
      reject(new Error("SSH: " + err.message));
    });

    ssh.connect({
      host: mikHost,
      port: 22,
      username: mikUser,
      password: mikPass,
      readyTimeout: 15000,
    });
  });
}

function stripIac(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
  const result = [];
  let i = 0;
  while (i < buf.length) {
    if (buf[i] === 255) {
      i++;
      if (i >= buf.length) break;
      const cmd = buf[i];
      i++;
      if (cmd >= 251 && cmd <= 254) {
        if (i >= buf.length) break;
        i++;
      }
    } else {
      result.push(buf[i]);
      i++;
    }
  }
  return Buffer.from(result).toString("utf8");
}

async function executeDirectTelnet(device, command) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(device.telnetPort || 23, device.ipAddress);
    let output = "";
    let step = "login";
    let buf = Buffer.alloc(0);

    sock.on("connect", () => {
      sock.on("data", (data) => {
        buf = Buffer.concat([buf, data]);
        const text = stripIac(buf);
        output += stripIac(data);

        if (step === "login" && /login:|Login:|Username:|user:/i.test(text)) {
          sock.write(device.telnetUsername + "\r\n");
          step = "password";
          buf = Buffer.alloc(0);
        } else if (step === "password" && /[Pp]assword:/i.test(text)) {
          sock.write((device.telnetPassword || "") + "\r\n");
          step = "post_login_prompt";
          buf = Buffer.alloc(0);
        } else if (step === "post_login_prompt" && /[#$>]/i.test(text)) {
          if (/>/.test(text) && !/#/.test(text)) {
            sock.write("enable\r\n");
            step = "enable_prompt";
          } else if (/#/.test(text) && /\(config\)#/.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
            setTimeout(() => sock.end(), 4000);
          } else if (/#/.test(text)) {
            sock.write("configure\r\n");
            step = "configure";
          }
          buf = Buffer.alloc(0);
        } else if (step === "enable_prompt") {
          if (/[Pp]assword:/i.test(text)) {
            sock.write((device.telnetEnablePassword || "") + "\r\n");
            step = "enable_wait";
          } else if (/\(config\)#/.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
            setTimeout(() => sock.end(), 4000);
          } else if (/[#$]/i.test(text)) {
            sock.write("configure\r\n");
            step = "configure";
          } else if (/[>]/i.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
            setTimeout(() => sock.end(), 4000);
          } else { buf = Buffer.alloc(0); return; }
          buf = Buffer.alloc(0);
        } else if (step === "enable_wait") {
          if (/\(config\)#/.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
          } else if (/[#$]/i.test(text)) {
            sock.write("configure\r\n");
            step = "configure";
          } else if (/[>]/i.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
          } else { buf = Buffer.alloc(0); return; }
          buf = Buffer.alloc(0);
          setTimeout(() => sock.end(), 4000);
        } else if (step === "configure") {
          if (/\(config\)#/.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
          } else if (/[#$>]/i.test(text)) {
            sock.write(command + "\r\n");
            step = "wait_output";
          } else { buf = Buffer.alloc(0); return; }
          buf = Buffer.alloc(0);
          setTimeout(() => sock.end(), 4000);
        }
      });

      sock.on("close", () => {
        const cleaned = output.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").replace(/\x1b[][()]/g, "");
        resolve(cleaned);
      });
    });

    sock.on("error", (err) => reject(err));

    setTimeout(() => {
      sock.destroy();
      reject(new Error("Telnet timeout"));
    }, 30000);
  });
}

async function executeDirectSsh(device, command) {
  return new Promise((resolve, reject) => {
    const conn = new SshClient();
    let output = "";

    conn.on("ready", () => {
      conn.exec(command, (err, stream) => {
        if (err) {
          conn.end();
          reject(err);
          return;
        }
        stream.on("data", (data) => {
          output += data.toString();
        });
        stream.stderr.on("data", (data) => {
          output += data.toString();
        });
        stream.on("close", () => {
          conn.end();
          resolve(output);
        });
      });
    });

    conn.on("error", (err) => {
      reject(err);
    });

    conn.connect({
      host: device.ipAddress,
      port: device.telnetPort || 22,
      username: device.telnetUsername || "admin",
      password: device.telnetPassword,
      readyTimeout: 15000,
    });
  });
}

async function performTelnetSync(device) {
  let executeCmd;

  if (device.connectionType === "ssh" || device.connectionType === "ssh_direct") {
    executeCmd = (cmd) => executeDirectSsh(device, cmd);
  } else if (device.connectionType === "telnet" || device.connectionType === "telnet_direct") {
    executeCmd = (cmd) => executeDirectTelnet(device, cmd);
  } else if (device.connectionType === "ssh_mikrotik" || device.connectionType === "telnet_mikrotik") {
    const mikrotik = await VendorMikrotik.findByPk(device.vendorMikrotikId);
    if (!mikrotik) throw new Error("MikroTik jump host tidak ditemukan");
    const viaMik = (cmd) => executeViaMikrotik(mikrotik, device, cmd);
    executeCmd = viaMik;
  } else {
    executeCmd = (cmd) => executeDirectSsh(device, cmd);
  }

  const vendor = device.vendor || "zte";
  const cmds = COMMANDS[vendor] || COMMANDS.zte;

  const systemPayload = { lastSeenAt: new Date() };

  // 1. Get ONU state
  let onuStateOutput = "";
  try {
    onuStateOutput = await executeCmd(cmds.onuState);
  } catch (e) {
    console.error(`[OLT] Error fetching ONU state:`, e.message);
  }

  const isHsgq = vendor === "hsgq";
  const parsedOnus = isHsgq ? parseHsgqOnuState(onuStateOutput) : parseZteOnuState(onuStateOutput);

  // 2. Get ONU optical info
  let opticalOutput = "";
  try {
    opticalOutput = await executeCmd(cmds.onuOptical);
  } catch (e) {
    console.error(`[OLT] Error fetching optical info:`, e.message);
  }

  const opticalMap = isHsgq ? {} : parseZteOnuOptical(opticalOutput);

  const foundOnuIndexes = [];
  for (const onu of parsedOnus) {
    foundOnuIndexes.push(onu.index);
    const optical = opticalMap[onu.index] || {};

    const isOnline =
      onu.status === "online" ||
      onu.status === "working" ||
      onu.status === "up" ||
      onu.status === "1" ||
      onu.status === "3" ||
      onu.status === "4" ||
      onu.status === "5";

    const payload = {
      deviceId: device.id,
      onuIndex: onu.index,
      onuSn: onu.sn || null,
      onuDescription: `ONU ${onu.index}`,
      onuRegistrationStatus: isOnline ? "online" : "offline",
      onuRxPower: convertPowerToDBM(optical.rxPower)?.toString(),
      onuDistance: convertDistance(optical.distance)?.toString(),
      lastSeenAt: new Date(),
    };

    const existing = await SnmpOnu.findOne({
      where: { deviceId: device.id, onuIndex: onu.index },
    });

    if (existing) {
      await existing.update({
        onuSn: payload.onuSn,
        onuDescription: payload.onuDescription,
        onuRegistrationStatus: payload.onuRegistrationStatus,
        onuRxPower: payload.onuRxPower,
        onuDistance: payload.onuDistance,
        lastSeenAt: payload.lastSeenAt,
      });
    } else {
      await SnmpOnu.create(payload);
    }
  }

  await SnmpOnu.destroy({
    where: {
      deviceId: device.id,
      onuIndex: { [Op.notIn]: foundOnuIndexes },
    },
  });

  // 3. System metrics
  if (isHsgq) {
    try {
      const cpuOutput = await executeCmd(cmds.cpu);
      systemPayload.cpuUsage = parseHsgqCpu(cpuOutput);
    } catch (_) {}
    try {
      const memOutput = await executeCmd(cmds.memory);
      systemPayload.memoryUsage = parseHsgqMemory(memOutput);
    } catch (_) {}
  } else {
    try {
      const cpuOutput = await executeCmd(cmds.cpu);
      systemPayload.cpuUsage = parseZteCpu(cpuOutput);
    } catch (_) {}
    try {
      const memOutput = await executeCmd(cmds.memory);
      systemPayload.memoryUsage = parseZteMemory(memOutput);
    } catch (_) {}
    try {
      const envOutput = await executeCmd(cmds.environment);
      systemPayload.chassisTemp = parseZteTemperature(envOutput);
      systemPayload.fanStatus = envOutput.includes("fan") ? "normal" : "unknown";
    } catch (_) {}
    try {
      const uptimeOutput = await executeCmd(cmds.uptime);
      systemPayload.uptime = parseZteUptime(uptimeOutput);
    } catch (_) {}
  }

  await device.update(systemPayload);

  return {
    onuCount: parsedOnus.length,
  };
}

export const listDevices = async (req, res) => {
  try {
    const { vendor, deviceType } = req.query;

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const whereCondition = { companyInformationId: getCompany.id };
    if (vendor) whereCondition.vendor = vendor;
    if (deviceType) whereCondition.deviceType = deviceType;

    const devices = await SnmpDevice.findAll({
      where: whereCondition,
      include: [
        {
          model: VendorMikrotik,
          attributes: ["id", "name", "host", "ip", "accessType"],
          required: false,
        },
      ],
    });

    const decrypted = devices.map((d) => {
      const plain = d.toJSON();
      if (plain.vendor_mikrotik?.host) {
        plain.vendor_mikrotik.host = "***";
      }
      return plain;
    });

    return res.json({ success: true, data: decrypted });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const createDevice = async (req, res) => {
  try {
    const {
      name,
      ipAddress,
      deviceType,
      vendor,
      connectionType,
      telnetUsername,
      telnetPassword,
      telnetPort,
      telnetEnablePassword,
      vendorMikrotikId,
      location,
    } = req.body;

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const newDevice = await SnmpDevice.create({
      name,
      ipAddress,
      deviceType: deviceType || "olt",
      vendor: vendor || "zte",
      connectionType: connectionType || "ssh",
      telnetUsername,
      telnetPassword,
      telnetPort: telnetPort || 22,
      telnetEnablePassword,
      vendorMikrotikId,
      location,
      isActive: true,
      companyInformationId: getCompany.id,
    });

    let warning = null;
    if (connectionType && connectionType.includes("mikrotik") && vendorMikrotikId) {
      const cek = await checkMikrotikTools(vendorMikrotikId);
      if (!cek.hasTools) warning = cek.message;
    }

    return res.json({
      success: true,
      message: "Perangkat OLT berhasil ditambahkan",
      data: newDevice,
      warning,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateDevice = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      ipAddress,
      deviceType,
      vendor,
      connectionType,
      telnetUsername,
      telnetPassword,
      telnetPort,
      telnetEnablePassword,
      vendorMikrotikId,
      location,
    } = req.body;

    const device = await SnmpDevice.findByPk(id);
    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Perangkat OLT tidak ditemukan",
      });
    }

    await device.update({
      name,
      ipAddress,
      deviceType,
      vendor,
      connectionType,
      telnetUsername,
      telnetPassword,
      telnetPort,
      telnetEnablePassword,
      vendorMikrotikId,
      location,
    });

    let warning = null;
    if (connectionType && connectionType.includes("mikrotik") && vendorMikrotikId) {
      const cek = await checkMikrotikTools(vendorMikrotikId);
      if (!cek.hasTools) warning = cek.message;
    }

    return res.json({
      success: true,
      message: "Perangkat OLT berhasil diperbarui",
      data: device,
      warning,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteDevice = async (req, res) => {
  try {
    const { id } = req.params;
    const device = await SnmpDevice.findByPk(id);
    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Perangkat OLT tidak ditemukan",
      });
    }

    await SnmpInterface.destroy({ where: { deviceId: id } });
    await SnmpOnu.destroy({ where: { deviceId: id } });
    await device.destroy();

    return res.json({
      success: true,
      message: "Perangkat OLT berhasil dihapus",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const getOltData = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const device = await SnmpDevice.findByPk(deviceId, {
      include: [
        {
          model: VendorMikrotik,
          attributes: ["id", "name"],
          required: false,
        },
      ],
    });

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Perangkat OLT tidak ditemukan",
      });
    }

    if (req.query.refresh === "true") {
      try {
        await performTelnetSync(device);
      } catch (syncError) {
        console.error("Auto-sync error:", syncError);
      }
    }

    const allOnusForStats = await SnmpOnu.findAll({
      where: { deviceId: device.id },
      attributes: ["onuRegistrationStatus", "onuRxPower"],
    });

    const interfaces = await SnmpInterface.findAll({
      where: { deviceId: device.id },
    });

    const data = {
      id: device.id,
      name: device.name,
      ipAddress: device.ipAddress,
      lastSeenAt: device.lastSeenAt,
      vendor: device.vendor,
      deviceType: device.deviceType,
      connectionType: device.connectionType,
      cpuUsage: device.cpuUsage,
      memoryUsage: device.memoryUsage,
      chassisTemp: device.chassisTemp,
      fanStatus: device.fanStatus,
      uptime: device.uptime,
      onuStats: { total: 0, online: 0, offline: 0, warning: 0 },
      onus: [],
      interfaces: interfaces,
      vendorMikrotik: device.vendor_mikrotik,
    };

    allOnusForStats.forEach((onu) => {
      const status = onu.onuRegistrationStatus;
      const isOnline =
        status == "1" ||
        status == "3" ||
        status == "4" ||
        status == "5" ||
        status === "working" ||
        status === "online" ||
        status === "up";

      if (isOnline) data.onuStats.online++;
      else data.onuStats.offline++;

      if (onu.onuRxPower && parseInt(onu.onuRxPower) < -2700) {
        data.onuStats.warning++;
      }
    });

    data.onuStats.total = allOnusForStats.length;

    return res.json({ success: true, data });
  } catch (error) {
    console.error("Error fetching OLT data:", error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const syncOltInterfaces = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const device = await SnmpDevice.findByPk(deviceId);
    if (!device) {
      return res
        .status(404)
        .json({ success: false, message: "Device tidak ditemukan" });
    }

    await performTelnetSync(device);

    return res.json({
      success: true,
      message: "Sinkronisasi berhasil diperbarui",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const executeCommands = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { commands } = req.body;

    if (!commands || !Array.isArray(commands) || commands.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Tidak ada perintah yang dikirim",
      });
    }

    const device = await SnmpDevice.findByPk(deviceId);
    if (!device) {
      return res
        .status(404)
        .json({ success: false, message: "Device tidak ditemukan" });
    }

    let executeCmd;
    if (device.connectionType === "ssh" || device.connectionType === "ssh_direct") {
      executeCmd = (cmd) => executeDirectSsh(device, cmd);
    } else if (device.connectionType === "telnet" || device.connectionType === "telnet_direct") {
      executeCmd = (cmd) => executeDirectTelnet(device, cmd);
    } else if (device.connectionType === "ssh_mikrotik" || device.connectionType === "telnet_mikrotik") {
      const mikrotik = await VendorMikrotik.findByPk(device.vendorMikrotikId);
      if (!mikrotik) {
        return res.status(400).json({ success: false, message: "MikroTik jump host tidak ditemukan" });
      }
      const viaMik = (cmd) => executeViaMikrotik(mikrotik, device, cmd);
      executeCmd = viaMik;
    } else {
      executeCmd = (cmd) => executeDirectSsh(device, cmd);
    }

    const results = {};
    for (const cmd of commands) {
      try {
        const output = await executeCmd(cmd);
        results[cmd] = { success: true, output };
      } catch (err) {
        results[cmd] = { success: false, output: err.message };
      }
    }

    return res.json({ success: true, results });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const getOltOnus = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const {
      page = 1,
      limit = 10,
      search = "",
      sortField = "onuIndex",
      sortOrder = "ASC",
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const searchCondition = search
      ? {
          [Op.or]: [
            { onuIndex: { [Op.like]: `%${search}%` } },
            { onuSn: { [Op.like]: `%${search}%` } },
            { onuDescription: { [Op.like]: `%${search}%` } },
            { memberName: { [Op.like]: `%${search}%` } },
            { "$member.username$": { [Op.like]: `%${search}%` } },
          ],
        }
      : {};

    const { count, rows } = await SnmpOnu.findAndCountAll({
      where: {
        deviceId,
        ...searchCondition,
      },
      include: [
        {
          model: Member,
          attributes: ["id", "username", "customerCode"],
          include: [{ model: Users, attributes: ["name"] }],
        },
      ],
      order: [
        [sortField, sortOrder],
        ["id", "ASC"],
      ],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });

    return res.json({
      success: true,
      data: rows,
      total: count,
    });
  } catch (error) {
    console.error("Error fetching paginated ONUs:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const upsertOnus = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { onus } = req.body;

    const device = await SnmpDevice.findByPk(deviceId);
    if (!device) {
      return res.status(404).json({ success: false, message: "Device tidak ditemukan" });
    }

    const company = await CompanyInformation.findOne({ where: { userId: req.userId } });

    const results = [];
    for (const onu of onus) {
      if (!onu.onuIndex) continue;
      const existing = await SnmpOnu.findOne({
        where: { deviceId, onuIndex: onu.onuIndex },
      });

      const payload = {
        deviceId,
        onuIndex: onu.onuIndex,
        onuSn: onu.onuSn || null,
        onuDescription: onu.onuDescription || `ONU ${onu.onuIndex}`,
        rawData: onu.rawData,
        lastSeenAt: new Date(),
      };

      if (existing) {
        await existing.update(payload);
        results.push(existing);
      } else {
        const created = await SnmpOnu.create(payload);
        results.push(created);
      }
    }

    return res.json({ success: true, data: results });
  } catch (error) {
    console.error("Error upserting ONUs:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const mapOnuToMember = async (req, res) => {
  try {
    const { onuId } = req.params;
    const { memberId } = req.body;

    const onu = await SnmpOnu.findByPk(onuId);
    if (!onu)
      return res
        .status(404)
        .json({ success: false, message: "ONU tidak ditemukan" });

    let memberName = null;
    if (memberId) {
      const member = await Member.findByPk(memberId, {
        include: [{ model: Users, attributes: ["name"] }],
      });
      if (member) {
        memberName = member.User?.name || member.user?.name;
      }
    }

    await onu.update({
      memberId: memberId || null,
      memberName: memberName,
    });

    return res.json({
      success: true,
      message: memberId
        ? `Berhasil menghubungkan ke ${memberName || "pelanggan"}`
        : "Berhasil memutuskan hubungan pelanggan",
    });
  } catch (error) {
    console.error("Error mapping ONU:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const searchMembers = async (req, res) => {
  try {
    const { query } = req.query;
    const members = await Member.findAll({
      limit: 10,
      include: [
        {
          model: Users,
          attributes: ["name"],
          where: query ? { name: { [Op.like]: `%${query}%` } } : {},
        },
        {
          model: Vendor,
          required: true,
          where: { userId: req.userId },
        },
      ],
      attributes: ["id", "username", "customerCode"],
    });

    return res.json({
      success: true,
      data: members,
    });
  } catch (error) {
    console.error("Error searching members:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
