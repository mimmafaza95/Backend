import { decryptData, paramsLogins } from "../../helper/HelperAll.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import MemberMonitoringConfig from "../../models/MemberMonitoringConfig.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import dotenv from "dotenv";
import WhatsappModule from "../../models/WhatsappModule.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import { Sequelize, Op } from "sequelize";
import Member from "../../models/Member.js";
import SocketManager from "../../helper/Socket-io.js";
dotenv.config();

export const upsertMemberMonitoringConfig = async (req, res) => {
  try {
    const userId = req.userId; // asumsi dari auth middleware
    const scope = req.body.scope || req.query.scope || "customer";

    const {
      isActive,
      isWhatsapp,
      whatsappModuleId,
      vendorSmtpId,
      isEmail,
      scheduleInterval,
      isToastDown,
      isToastUp,
    } = req.body;

    // Validasi basic
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "Company information not found in token",
      });
    }

    if (isWhatsapp && !whatsappModuleId) {
      return res.status(400).json({
        success: false,
        message: "Whatsapp device wajib di isi",
      });
    }

    if (isEmail && !vendorSmtpId) {
      return res.status(400).json({
        success: false,
        message: "SMTP wajib di isi",
      });
    }

    // Pastikan company ada
    const company = await CompanyInformation.findOne({
      where: {
        userId: userId,
      },
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    // Cek apakah config sudah ada
    let config = await MemberMonitoringConfig.findOne({
      where: { companyInformationId: company.id, scope },
    });

    if (config) {
      // Update
      await config.update({
        isActive,
        isWhatsapp,
        isEmail,
        whatsappModuleId,
        vendorSmtpId,
        scheduleInterval,
        isToastDown: isToastDown ?? config.isToastDown,
        isToastUp: isToastUp ?? config.isToastUp,
      });
    } else {
      // Create
      config = await MemberMonitoringConfig.create({
        companyInformationId: company.id,
        scope,
        isActive,
        isWhatsapp,
        isEmail,
        whatsappModuleId,
        vendorSmtpId,
        scheduleInterval,
        isToastDown: isToastDown ?? false,
        isToastUp: isToastUp ?? false,
      });
    }

    if (isActive) {
      const installed = await installSchedulerToMikrotik(req.userId, scope);
      await config.update({ isScriptInstalled: installed });
    }

    if (!isActive) {
      const activeOtherScope = await MemberMonitoringConfig.count({
        where: { companyInformationId: company.id, isActive: true },
      });
      if (activeOtherScope === 0) {
        await removeSchedulerFromMikrotik(req.userId);
        await config.update({ isScriptInstalled: false });
      } else {
        await config.update({ isScriptInstalled: true });
      }
    }

    const configData = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: company.id,
        scope,
      },
      include: [
        {
          model: WhatsappModule,
        },
        {
          model: VendorSmtp,
        },
      ],
    });

    return res.json({
      success: true,
      message: "Member monitoring config saved successfully",
      data: configData,
    });
  } catch (error) {
    console.error("upsertMemberMonitoringConfig error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getMemberMonitoringConfig = async (req, res) => {
  try {
    const userId = req.userId;
    const scope = req.query.scope || "customer";

    const getCompany = await CompanyInformation.findOne({
      where: { userId },
    });

    const check = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: getCompany.id,
        scope,
      },
    });

    if (!check) {
      await MemberMonitoringConfig.create({
        companyInformationId: getCompany.id,
        scope,
        isActive: false,
        isWhatsapp: false,
        isEmail: false,
        whatsappModuleId: null,
        vendorSmtpId: null,
        scheduleInterval: 15,
        isToastDown: false,
        isToastUp: false,
      });
    }

    const config = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: getCompany.id,
        scope,
      },
      include: [
        {
          model: WhatsappModule,
        },
        {
          model: VendorSmtp,
        },
      ],
    });

    return res.json({
      success: true,
      data: config,
    });
  } catch (error) {
    console.error("getMemberMonitoringConfig error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

/**
 * POST /isp/monitoring/test_session_toast
 * Kirim event contoh (down/up) lewat jalur socket yang SAMA dengan webhook
 * asli — menguji seluruh rantai: socket → agregasi → toast.
 * Body: { down?: boolean, up?: boolean } — keduanya false → kirim down saja.
 */
export const testSessionToast = async (req, res) => {
  try {
    const { down = false, up = false } = req.body || {};
    const sendDown = !!down || (!down && !up);
    const sendUp = !!up;

    let io;
    try {
      io = SocketManager.getIO();
    } catch (_) {
      io = null;
    }
    if (!io) {
      return res.status(500).json({
        success: false,
        message: "Socket.IO belum siap, coba lagi beberapa saat",
      });
    }

    const events = [];
    if (sendDown) events.push({ event: "down", durationSec: 3725 });
    if (sendUp) events.push({ event: "up", durationSec: null });

    // Dikirim dalam satu tick → masuk window agregasi 5 detik yang sama di frontend,
    // sehingga keduanya muncul sebagai SATU toast gabungan.
    events.forEach((e) => {
      io.to(`company_${req.userId}`).emit("member:status:update", {
        mikrotikId: null,
        sessionEvent: e.event,
        member: {
          id: null,
          customerCode: "TEST",
          username: "test",
          name: "Test Notifikasi",
        },
        durationSec: e.durationSec,
        routerIdentity: "Test Router",
        isTest: true,
      });
    });

    return res.json({
      success: true,
      message: `Toast test terkirim: ${events.map((e) => e.event).join(" + ")}`,
    });
  } catch (error) {
    console.error("testSessionToast error:", error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const installSchedulerToMikrotik = async (userId, scope = "customer") => {
  try {
    // 1. Ambil config monitoring (buat interval)
    const config = await MemberMonitoringConfig.findOne({
      where: { scope },
      include: {
        model: CompanyInformation,
        where: { userId },
      },
    });

    if (!config || !config.isActive) {
      console.log("Monitoring config not active, skip install scheduler");
      return false;
    }

    const interval = `${config.scheduleInterval}m`;

    // 2. Ambil semua Mikrotik user (kecuali clone milik ISP — script hanya ditanam ISP)
    // Vendor di-scope pemilik yang sama agar token script = vendor milik user ini
    const getVendorMikrotik = await VendorMikrotik.findAll({
      where: { userId, sourceMikrotikId: null },
      include: { model: Vendor, where: { userId }, required: false },
    });

    for (const item of getVendorMikrotik) {
      if (!item.vendor) continue;
      const apiToken = item.vendor.sessionToken;

      // Deteksi tipe member dari SEMUA vendor pemakai router ini (vendor
      // pemilik + clone mitra) — queue di router berisi semua pelanggan,
      // jadi deteksi hotspot/pppoe harus mencakup pelanggan mitra juga.
      const cloneRows = await VendorMikrotik.findAll({
        where: { sourceMikrotikId: item.id },
        attributes: ["id"],
        raw: true,
      });
      const routerRowIds = [item.id, ...cloneRows.map((r) => r.id)];
      const sharedVendors = await Vendor.findAll({
        where: { vendorMikrotikId: { [Op.in]: routerRowIds } },
        attributes: ["id"],
        raw: true,
      });
      const sharedVendorIds = sharedVendors.length
        ? sharedVendors.map((v) => v.id)
        : [item.vendor.id];

      const memberTypes = await Member.findAll({
        attributes: [
          [Sequelize.fn("DISTINCT", Sequelize.col("memberType")), "memberType"],
        ],
        where: {
          vendorId: { [Op.in]: sharedVendorIds },
        },
        raw: true,
      });

      const client = new RouterOSAPI(paramsLogins(item));

      try {
        await client.connect();

        // === AUTO DETECT QUEUE TYPE VIA API ===
        const simpleQueues = await client.write("/queue/simple/print");

        // Ambil SEMUA queue tree (termasuk yang parent=global)
        const allTreeQueues = await client.write("/queue/tree/print");

        // Hitung queue tree yang memiliki packet-mark (biasanya queue pelanggan atau PCQ)
        const customerTreeQueues = allTreeQueues.filter(
          (q) => q["packet-mark"],
        );
        const simpleCount = simpleQueues.length;
        const treeCount = customerTreeQueues.length;

        // Tentukan queue type awal
        let queueType = treeCount > simpleCount ? "tree" : "simple";

        // JIKA TIDAK ADA SIMPLE QUEUE & ADA MEMBER PPPOE
        const hasPppoeMember = memberTypes.some(
          (m) => m.memberType && m.memberType.toLowerCase().includes("ppoe"),
        );

        // Jika simple queue nol, dan tree queue sedikit (asumsi PCQ Profile/Parent saja),
        // maka paksa gunakan mode ppp agar monitoring tetap per-user.
        if (simpleCount === 0 && hasPppoeMember && treeCount < 15) {
          queueType = "ppp";
        }

        console.log(
          `Detected monitoring type for ${decryptData(item.host)}: ${queueType} (simple=${simpleCount}, tree=${treeCount}, pppoe_member=${hasPppoeMember})`,
        );

        // Generate script berdasarkan queue type yang terdeteksi
        const scriptSource = generateMonitoringScript(apiToken, queueType);
        const scripts = await client.write("/system/script/print", [
          `?name=script-baileys-${item.vendor.vendorCode}`,
        ]);

        if (scripts.length > 0) {
          // update
          await client.write("/system/script/set", [
            "=numbers=" + scripts[0][".id"],
            "=source=" + scriptSource,
          ]);
          for (const duplicate of scripts.slice(1)) {
            await client.write("/system/script/remove", [
              "=numbers=" + duplicate[".id"],
            ]);
          }
        } else {
          // create
          await client.write("/system/script/add", [
            `=name=script-baileys-${item.vendor.vendorCode}`,
            "=source=" + scriptSource,
            "=policy=read,write,policy,test",
          ]);
        }

        // Generate random start time agar tidak barengan hit API
        const randomMin = Math.floor(Math.random() * 60)
          .toString()
          .padStart(2, "0");
        const randomSec = Math.floor(Math.random() * 60)
          .toString()
          .padStart(2, "0");
        const startTime = `00:${randomMin}:${randomSec}`;

        const schedulers = await client.write("/system/scheduler/print", [
          `?name=monitoring-baileys-${item.vendor.vendorCode}`,
        ]);

        if (schedulers.length > 0) {
          // UPDATE + FORCE ENABLE
          await client.write("/system/scheduler/set", [
            "=numbers=" + schedulers[0][".id"],
            "=interval=" + interval,
            "=start-time=" + startTime,
            `=on-event=script-baileys-${item.vendor.vendorCode}`,
            "=disabled=no",
          ]);
          for (const duplicate of schedulers.slice(1)) {
            await client.write("/system/scheduler/remove", [
              "=numbers=" + duplicate[".id"],
            ]);
          }
        } else {
          // CREATE + FORCE ENABLE
          await client.write("/system/scheduler/add", [
            `=name=monitoring-baileys-${item.vendor.vendorCode}`,
            "=interval=" + interval,
            "=start-time=" + startTime,
            `=on-event=script-baileys-${item.vendor.vendorCode}`,
            "=disabled=no",
          ]);
        }

        console.log(
          `Scheduler installed on Mikrotik: ${item.host} (${queueType} queue, start-time: ${startTime})`,
        );
      } catch (error) {
        console.error(`Failed install scheduler on ${item.host}`, error);
      } finally {
        client.close();
      }
    }

    return true;
  } catch (error) {
    console.error("installSchedulerToMikrotik global error:", error);
    return false;
  }
};

export const generateMonitoringScript = (apiToken, queueType = "simple") => {
  const baseUrl =
    process.env.NODE_ENV === "development"
      ? "http://171.0.81.252:5000"
      : "https://api.mybridge.co.id";

  const endpoint = `${baseUrl}/monitoring_receive`;

  // Script header (common untuk simple dan tree)
  let script = `
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]

# Fungsi escape untuk JSON
:local escapeJson do={
    :local input [:tostr \$1]
    :local output ""
    :local i 0
    :while (\$i < [:len \$input]) do={
        :local char [:pick \$input \$i]
        :if (\$char = "\\\\") do={ :set char "\\\\\\\\" }
        :if (\$char = "\\\"") do={ :set char "\\\\\\\"" }
        :if (\$char = "/") do={ :set char "\\\\/" }
        :set output (\$output . \$char)
        :set i (\$i + 1)
    }
    :return \$output
}

:local qJson ""
:local qSep ""
:local count 0
:local batchLimit 30

:local sendBatch do={
    :if ([:len \$1] > 0) do={
        :local data ("{\\"routerIdentity\\":\\"" . [\$escapeJson \$2] . "\\",\\"is_partial\\":true,\\"queues\\":[" . \$1 . "]}")
        :do {
            /tool fetch url=\$3 http-method=post http-header-field=("Content-Type: application/json","Authorization: " . \$4) http-data=\$data keep-result=no check-certificate=no
        } on-error={
            :log error ("Failed to send monitoring batch (" . [:len \$data] . " bytes)")
        }
    }
}
`;

  // Script body berdasarkan queue type
  if (queueType === "tree") {
    // Queue Tree script
    script += `
/queue tree
:foreach qId in=[find] do={
    :local name [\$escapeJson [get \$qId name]]
    :local target [\$escapeJson [get \$qId packet-mark]]
    :local bytes [:tostr [get \$qId bytes]]
    :local rate [:tostr [get \$qId rate]]

    :if ([:len \$name] > 0) do={
        :set qJson (\$qJson . \$qSep . "{\\"n\\":\\"" . \$name . "\\",\\"t\\":\\"" . \$target . "\\",\\"b\\":\\"" . \$bytes . "\\",\\"r\\":\\"" . \$rate . "\\"}")
        :set qSep ","
        :set count (\$count + 1)
        :if (\$count >= \$batchLimit) do={
            [\$sendBatch \$qJson \$routerId \$endpoint \$token]
            :set qJson ""
            :set qSep ""
            :set count 0
        }
    }
}
`;
  } else if (queueType === "ppp") {
    // PPP / Interface script
    script += `
/ppp active
:foreach i in=[find] do={
    :do {
        :local pUser [get \$i name]
        :local ifName ("<pppoe-" . \$pUser . ">")
        :local iId [/interface find where name=\$ifName]
        :if ([:len \$iId] = 0) do={ :set iId [/interface find where name=\$pUser] }
        
        :if ([:len \$iId] > 0) do={
            :local id [:pick \$iId 0]
            :local rx [:tostr [/interface get \$id rx-byte]]
            :local tx [:tostr [/interface get \$id tx-byte]]
            :local bytes (\$rx . "/" . \$tx)
            
            :local escUser [\$escapeJson \$pUser]
            :local escName [\$escapeJson \$ifName]
            
            :set qJson (\$qJson . \$qSep . "{\\"n\\":\\"" . \$escName . "\\",\\"t\\":\\"" . \$escUser . "\\",\\"b\\":\\"" . \$bytes . "\\",\\"r\\":\\"0/0\\"}")
            :set qSep ","
            :set count (\$count + 1)
            :if (\$count >= \$batchLimit) do={
                [\$sendBatch \$qJson \$routerId \$endpoint \$token]
                :set qJson ""
                :set qSep ""
                :set count 0
            }
        }
    } on-error={}
}
`;
  } else {
    // Queue Simple script (default)
    script += `
/queue simple
:foreach qId in=[find] do={
    :local name [\$escapeJson [get \$qId name]]
    :local target [\$escapeJson [get \$qId target]]
    :local bytes [:tostr [get \$qId bytes]]
    :local rate [:tostr [get \$qId rate]]

    :if ([:len \$name] > 0) do={
        :set qJson (\$qJson . \$qSep . "{\\"n\\":\\"" . \$name . "\\",\\"t\\":\\"" . \$target . "\\",\\"b\\":\\"" . \$bytes . "\\",\\"r\\":\\"" . \$rate . "\\"}")
        :set qSep ","
        :set count (\$count + 1)
        :if (\$count >= \$batchLimit) do={
            [\$sendBatch \$qJson \$routerId \$endpoint \$token]
            :set qJson ""
            :set qSep ""
            :set count 0
        }
    }
}
`;
  }

  // Script footer
  script += `
# Send remaining data
[\$sendBatch \$qJson \$routerId \$endpoint \$token]
`;

  return script;
};

export const removeSchedulerFromMikrotik = async (userId) => {
  try {
    // Ambil semua Mikrotik milik user ini (kecuali clone — script hanya ditanam ISP)
    const getVendorMikrotik = await VendorMikrotik.findAll({
      where: { userId, sourceMikrotikId: null },
      include: { model: Vendor, where: { userId }, required: false },
    });

    for (const item of getVendorMikrotik) {
      if (!item.vendor) continue;
      const client = new RouterOSAPI(paramsLogins(item));

      try {
        await client.connect();

        const scriptName = `script-baileys-${item.vendor.vendorCode}`;
        const schedulerName = `monitoring-baileys-${item.vendor.vendorCode}`;

        // ===== HAPUS SCHEDULER =====
        const schedulers = await client.write("/system/scheduler/print", [
          `?name=${schedulerName}`,
        ]);

        for (const scheduler of schedulers) {
          await client.write("/system/scheduler/remove", [
            `=numbers=${scheduler[".id"]}`,
          ]);
        }
        if (schedulers.length > 0) {
          console.log(`Scheduler removed on Mikrotik: ${item.host}`);
        }

        // ===== HAPUS SCRIPT =====
        const scripts = await client.write("/system/script/print", [
          `?name=${scriptName}`,
        ]);

        for (const script of scripts) {
          await client.write("/system/script/remove", [
            `=numbers=${script[".id"]}`,
          ]);
        }
        if (scripts.length > 0) {
          console.log(`Script removed on Mikrotik: ${item.host}`);
        }
      } catch (error) {
        console.error(`Failed remove scheduler/script on ${item.host}`, error);
      } finally {
        client.close();
      }
    }

    return true;
  } catch (error) {
    console.error("removeSchedulerFromMikrotik global error:", error);
    return false;
  }
};
