import { paramsLogins } from "../../helper/HelperAll.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import MemberMonitoringConfig from "../../models/MemberMonitoringConfig.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import dotenv from "dotenv";
import WhatsappModule from "../../models/WhatsappModule.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import { Sequelize } from "sequelize";
import Member from "../../models/Member.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorPackage from "../../models/VendorPackage.js";
import { generateSchedulerCommands } from "../../helper/generateScriptMonitoring.js";
dotenv.config();

export const upsertMemberMonitoringConfig = async (req, res) => {
  try {
    const userId = req.userId; // asumsi dari auth middleware

    const {
      isActive,
      isWhatsapp,
      whatsappModuleId,
      vendorSmtpId,
      isEmail,
      scheduleInterval,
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
      where: { companyInformationId: company.id },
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
      });
    } else {
      // Create
      config = await MemberMonitoringConfig.create({
        companyInformationId: company.id,
        isActive,
        isWhatsapp,
        isEmail,
        whatsappModuleId,
        vendorSmtpId,
        scheduleInterval,
      });
    }

    if (isActive) {
      await installSchedulerToMikrotik(req.userId);
      await config.update({ isScriptInstalled: true });
    }

    if (!isActive) {
      await config.update({ isScriptInstalled: false });
      removeSchedulerFromMikrotik(req.userId);
    }

    const configData = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: company.id,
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

    const getCompany = await CompanyInformation.findOne({
      where: { userId },
    });

    const check = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    if (!check) {
      await MemberMonitoringConfig.create({
        companyInformationId: getCompany.id,
        isActive: false,
        isWhatsapp: false,
        isEmail: false,
        whatsappModuleId: null,
        vendorSmtpId: null,
        scheduleInterval: 15,
      });
    }

    const config = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: getCompany.id,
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

export const installSchedulerToMikrotik = async (userId) => {
  try {
    // 1. Ambil config monitoring (buat interval)
    const config = await MemberMonitoringConfig.findOne({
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

    // 2. Ambil semua Mikrotik user
    const getVendorMikrotik = await VendorMikrotik.findAll({
      where: { userId },
      include: { model: Vendor },
    });

    for (const item of getVendorMikrotik) {
      const apiToken = item.vendor.sessionToken;
      const memberTypes = await Member.findAll({
        attributes: [
          [Sequelize.fn("DISTINCT", Sequelize.col("memberType")), "memberType"],
        ],
        where: {
          vendorId: item.vendor.id,
        },
        raw: true,
      });

      // Ambil daftar nama member (hotspotId) untuk filter queue
      const memberNames = await Member.findAll({
        attributes: ["hotspotId"],
        where: {
          vendorId: item.vendor.id,
          status: 1, // hanya member aktif
        },
        raw: true,
      });

      const memberNameList = memberNames
        .map((m) => m.hotspotId)
        .filter((name) => name && name.trim() !== "");

      const client = new RouterOSAPI(paramsLogins(item));

      try {
        await client.connect();

        // === AUTO DETECT QUEUE TYPE VIA API ===
        const simpleQueues = await client.write("/queue/simple/print");

        // Ambil SEMUA queue tree (termasuk yang parent=global)
        const allTreeQueues = await client.write("/queue/tree/print");

        // Filter queue tree yang bukan parent queue system
        // Parent queue biasanya punya nama seperti: global, global-in, global-out,
        // atau nama custom yang digunakan sebagai parent oleh queue lain
        const parentNames = new Set(
          allTreeQueues
            .map((q) => q.parent)
            .filter(
              (p) =>
                p &&
                !["global", "global-in", "global-out", "global-total"].includes(
                  p,
                ),
            ),
        );

        // Queue pelanggan = queue yang BUKAN digunakan sebagai parent oleh queue lain
        // dan bukan queue dengan parent null (root parent)
        const customerTreeQueues = allTreeQueues.filter((q) => {
          const isParentQueue = parentNames.has(q.name);
          const isRootParent =
            !q.parent ||
            ["global", "global-in", "global-out", "global-total"].includes(
              q.parent,
            );

          // Jika ini adalah parent queue (digunakan oleh queue lain sebagai parent), skip
          if (isParentQueue && !q["packet-mark"]) return false;

          // Queue pelanggan biasanya punya packet-mark atau target spesifik
          // atau namanya match dengan data member
          if (q["packet-mark"]) return true;
          if (memberNameList.includes(q.name)) return true;

          // Queue dengan parent global tapi punya limit biasanya queue pelanggan
          if (isRootParent && q["max-limit"]) return true;

          return false;
        });

        const simpleCount = simpleQueues.length;
        const treeCount = customerTreeQueues.length;

        // Tentukan queue type berdasarkan mana yang lebih banyak
        let queueType = treeCount > simpleCount ? "tree" : "simple";

        // JIKA TIDAK ADA QUEUE & ADA MEMBER PPPOE -> Gunakan mode PPP/Interface
        const hasPppoeMember = memberTypes.some(
          (m) => m.memberType && m.memberType.toUpperCase().includes("ppoe"),
        );

        if (simpleCount === 0 && treeCount === 0 && hasPppoeMember) {
          queueType = "ppp";
        }

        console.log(
          `Detected monitoring type for ${item.host}: ${queueType} (simple=${simpleCount}, tree=${treeCount}, pppoe_member=${hasPppoeMember})`,
        );

        // Generate script berdasarkan queue type yang terdeteksi
        // Pass memberNameList agar script bisa filter berdasarkan nama member yang dikenal
        const scriptSource = generateMonitoringScript(
          apiToken,
          memberTypes.map((item) => item.memberType),
          queueType,
          memberNameList,
        );

        const scripts = await client.write("/system/script/print", [
          `?name=script-wiku-${item.vendor.vendorCode}`,
        ]);

        if (scripts.length > 0) {
          // update
          await client.write("/system/script/set", [
            "=numbers=" + scripts[0][".id"],
            "=source=" + scriptSource,
          ]);
        } else {
          // create
          await client.write("/system/script/add", [
            `=name=script-wiku-${item.vendor.vendorCode}`,
            "=source=" + scriptSource,
            "=policy=read,write,policy,test",
          ]);
        }

        const schedulers = await client.write("/system/scheduler/print", [
          `?name=monitoring-wiku-${item.vendor.vendorCode}`,
        ]);

        if (schedulers.length > 0) {
          // UPDATE + FORCE ENABLE
          await client.write("/system/scheduler/set", [
            "=numbers=" + schedulers[0][".id"],
            "=interval=" + interval,
            `=on-event=script-wiku-${item.vendor.vendorCode}`,
            "=disabled=no",
          ]);
        } else {
          // CREATE + FORCE ENABLE
          await client.write("/system/scheduler/add", [
            `=name=monitoring-wiku-${item.vendor.vendorCode}`,
            "=interval=" + interval,
            `=on-event=script-wiku-${item.vendor.vendorCode}`,
            "=start-time=startup",
            "=disabled=no",
          ]);
        }

        console.log(
          `Scheduler installed on Mikrotik: ${item.host} (${queueType} queue)`,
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

export const generateMonitoringScript = (
  apiToken,
  memberTypes = [],
  queueType = "simple",
) => {
  const baseUrl =
    process.env.NODE_ENV === "development"
      ? "http://171.0.89.42:5000"
      : "https://api.wiku.my.id";

  const endpoint = `${baseUrl}/monitoring_receive`;

  // Script header (common untuk simple dan tree)
  let script = `
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]

# Fungsi escape untuk JSON
:local escapeJson do={
    :local input \$1
    :local output ""
    :local i 0
    :while (\$i < [:len \$input]) do={
        :local char [:pick \$input \$i]
        :if (\$char = "\\\\") do={ :set char "\\\\\\\\" }
        :if (\$char = "\\"") do={ :set char "\\\\\\"" }
        :if (\$char = "/") do={ :set char "\\\\/" }
        :set output (\$output . \$char)
        :set i (\$i + 1)
    }
    :return \$output
}

:local qJson ""
:local qSep ""
`;

  // Script body berdasarkan queue type
  if (queueType === "tree") {
    // Queue Tree script
    script += `
# Queue Tree
/queue tree
:foreach qId in=[find] do={
    :local name [get \$qId name]
    :local target [get \$qId packet-mark]
    :local maxLimit [get \$qId max-limit]
    :local disabled [get \$qId disabled]
    :local bytes [get \$qId bytes]
    :local rate [get \$qId rate]

    # Handle nilai nil/null
    :if ([:typeof \$bytes] = "nil") do={ :set bytes "0/0" }
    :if ([:typeof \$rate] = "nil") do={ :set rate "0/0" }
    :if ([:typeof \$name] = "nil") do={ :set name "" }
    :if ([:typeof \$target] = "nil") do={ :set target "" }
    :if ([:typeof \$maxLimit] = "nil") do={ :set maxLimit "" }

    # Escape semua nilai
    :set name [\$escapeJson \$name]
    :set target [\$escapeJson \$target]
    :set maxLimit [\$escapeJson \$maxLimit]
    :set bytes [\$escapeJson \$bytes]
    :set rate [\$escapeJson \$rate]

    :if ([:len \$name] > 0) do={
        :set qJson (\$qJson . \$qSep . "{\\"name\\":\\"" . \$name . "\\",\\"target\\":\\"" . \$target . "\\",\\"maxLimit\\":\\"" . \$maxLimit . "\\",\\"disabled\\":" . \$disabled . ",\\"bytes\\":\\"" . \$bytes . "\\",\\"rate\\":\\"" . \$rate . "\\"}")
        :set qSep ","
    }
}
`;
  } else if (queueType === "ppp") {
    // PPP / Interface script
    // Kita iterasi daftar memberNames yang dikirim dari Backend
    const memberArrayStr = memberNames.map((n) => `"${n}"`).join(";");
    script += `
# PPP / Interface Monitoring
:local memberNames {${memberArrayStr}}
/interface
:foreach mName in=\$memberNames do={
    :local iId [find name=\$mName]
    :if ([:len \$iId] > 0) do={
        :local name [get \$iId name]
        :local disabled [get \$iId disabled]
        :local rx [get \$iId rx-byte]
        :local tx [get \$iId tx-byte]
        
        # Monitor traffic untuk dapat rate (bits-per-second)
        :local rate "0/0"
        /interface monitor-traffic \$mName once do={
            :set rate ((\$"rx-bits-per-second" / 1) . "/" . (\$"tx-bits-per-second" / 1))
        }

        :local bytes (\$rx . "/" . \$tx)
        
        # Samakan format name agar kedetect sebagai pppoe oleh server
        # Gunakan format <pppoe-username>
        :local formattedName ("<pppoe-" . \$name . ">")
        
        # Escape & Build
        :set name [\$escapeJson \$name]
        :set formattedName [\$escapeJson \$formattedName]
        :set qJson (\$qJson . \$qSep . "{\\"name\\":\\"" . \$formattedName . "\\",\\"target\\":\\"" . \$name . "\\",\\"maxLimit\\":\\"\\",\\"disabled\\":" . \$disabled . ",\\"bytes\\":\\"" . \$bytes . "\\",\\"rate\\":\\"" . \$rate . "\\"}")
        :set qSep ","
    }
}
`;
  } else {
    // Queue Simple script (default)
    script += `
# Queue Simple
/queue simple
:foreach qId in=[find] do={
    :local name [get \$qId name]
    :local target [get \$qId target]
    :local maxLimit [get \$qId max-limit]
    :local disabled [get \$qId disabled]
    :local bytes [get \$qId bytes]
    :local rate [get \$qId rate]

    # Handle nilai nil/null
    :if ([:typeof \$bytes] = "nil") do={ :set bytes "0/0" }
    :if ([:typeof \$rate] = "nil") do={ :set rate "0/0" }
    :if ([:typeof \$name] = "nil") do={ :set name "" }
    :if ([:typeof \$target] = "nil") do={ :set target "" }
    :if ([:typeof \$maxLimit] = "nil") do={ :set maxLimit "" }

    # Escape semua nilai
    :set name [\$escapeJson \$name]
    :set target [\$escapeJson \$target]
    :set maxLimit [\$escapeJson \$maxLimit]
    :set bytes [\$escapeJson \$bytes]
    :set rate [\$escapeJson \$rate]

    :if ([:len \$name] > 0) do={
        :set qJson (\$qJson . \$qSep . "{\\"name\\":\\"" . \$name . "\\",\\"target\\":\\"" . \$target . "\\",\\"maxLimit\\":\\"" . \$maxLimit . "\\",\\"disabled\\":" . \$disabled . ",\\"bytes\\":\\"" . \$bytes . "\\",\\"rate\\":\\"" . \$rate . "\\"}")
        :set qSep ","
    }
}
`;
  }

  // Script footer (common untuk simple dan tree)
  script += `
# Build JSON
:local data ("{\\"routerIdentity\\":\\"" . [\$escapeJson \$routerId] . "\\",\\"queues\\":[" . \$qJson . "]}")

# Send dengan error handling
:do {
    /tool fetch url=\$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . \$token) http-data=\$data keep-result=no
} on-error={
    :log error "Failed to send monitoring data"
}
`;

  return script;
};

export const removeSchedulerFromMikrotik = async (userId) => {
  try {
    // Ambil semua Mikrotik user milik user ini
    const getVendorMikrotik = await VendorMikrotik.findAll({
      where: { userId },
      include: { model: Vendor },
    });

    for (const item of getVendorMikrotik) {
      const client = new RouterOSAPI(paramsLogins(item));

      try {
        await client.connect();

        const scriptName = `script-wiku-${item.vendor.vendorCode}`;
        const schedulerName = `monitoring-wiku-${item.vendor.vendorCode}`;

        // ===== HAPUS SCHEDULER =====
        const schedulers = await client.write("/system/scheduler/print", [
          `?name=${schedulerName}`,
        ]);

        if (schedulers.length > 0) {
          await client.write("/system/scheduler/remove", [
            `=numbers=${schedulers[0][".id"]}`,
          ]);
          console.log(`Scheduler removed on Mikrotik: ${item.host}`);
        }

        // ===== HAPUS SCRIPT =====
        const scripts = await client.write("/system/script/print", [
          `?name=${scriptName}`,
        ]);

        if (scripts.length > 0) {
          await client.write("/system/script/remove", [
            `=numbers=${scripts[0][".id"]}`,
          ]);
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
