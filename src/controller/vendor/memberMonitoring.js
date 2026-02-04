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

      const scriptSource = generateMonitoringScript(
        apiToken,
        memberTypes.map((item) => item.memberType),
      );

      const client = new RouterOSAPI(paramsLogins(item));

      try {
        await client.connect();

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

        console.log(`Scheduler installed on Mikrotik: ${item.host}`);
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

export const generateMonitoringScript = (apiToken, memberTypes = []) => {
  const baseUrl =
    process.env.NODE_ENV === "development"
      ? "http://171.0.89.42:5000"
      : "https://api.wiku.my.id";

  const endpoint = `${baseUrl}/monitoring_receive`;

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
:local queueType "simple"

# === AUTO DETECT QUEUE TYPE ===
# Hitung jumlah Simple Queue
:local simpleCount 0
/queue simple
:foreach qId in=[find] do={
    :set simpleCount (\$simpleCount + 1)
}

# Hitung jumlah Queue Tree (exclude parent queues, hanya leaf queues dengan target)
:local treeCount 0
/queue tree
:foreach qId in=[find where parent!="global" and parent!="global-in" and parent!="global-out" and parent!="global-total"] do={
    :set treeCount (\$treeCount + 1)
}

# Tentukan queue type berdasarkan mana yang memiliki lebih banyak entry
# Jika keduanya 0, default ke simple
:if (\$treeCount > \$simpleCount) do={
    :set queueType "tree"
}

:log info ("Monitoring: Using " . \$queueType . " queue (simple=" . \$simpleCount . ", tree=" . \$treeCount . ")")

# === PROCESS QUEUE BERDASARKAN TYPE ===
:if (\$queueType = "simple") do={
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
            :set qJson (\$qJson . \$qSep . "{\\"name\\":\\"" . \$name . "\\",\\"target\\":\\"" . \$target . "\\",\\"maxLimit\\":\\"" . \$maxLimit . "\\",\\"disabled\\":" . \$disabled . ",\\"bytes\\":\\"" . \$bytes . "\\",\\"rate\\":\\"" . \$rate . "\\",\\"queueType\\":\\"simple\\"}")
            :set qSep ","
        }
    }
} else={
    # Queue Tree
    /queue tree
    :foreach qId in=[find] do={
        :local name [get \$qId name]
        :local parent [get \$qId parent]
        :local limitAt [get \$qId limit-at]
        :local maxLimit [get \$qId max-limit]
        :local disabled [get \$qId disabled]
        :local bytes [get \$qId bytes]
        :local rate [get \$qId rate]
        :local packetMark [get \$qId packet-mark]

        # Handle nilai nil/null
        :if ([:typeof \$bytes] = "nil") do={ :set bytes "0/0" }
        :if ([:typeof \$rate] = "nil") do={ :set rate "0/0" }
        :if ([:typeof \$name] = "nil") do={ :set name "" }
        :if ([:typeof \$parent] = "nil") do={ :set parent "" }
        :if ([:typeof \$limitAt] = "nil") do={ :set limitAt "" }
        :if ([:typeof \$maxLimit] = "nil") do={ :set maxLimit "" }
        :if ([:typeof \$packetMark] = "nil") do={ :set packetMark "" }

        # Escape semua nilai
        :set name [\$escapeJson \$name]
        :set parent [\$escapeJson \$parent]
        :set limitAt [\$escapeJson \$limitAt]
        :set maxLimit [\$escapeJson \$maxLimit]
        :set bytes [\$escapeJson \$bytes]
        :set rate [\$escapeJson \$rate]
        :set packetMark [\$escapeJson \$packetMark]

        :if ([:len \$name] > 0) do={
            :set qJson (\$qJson . \$qSep . "{\\"name\\":\\"" . \$name . "\\",\\"parent\\":\\"" . \$parent . "\\",\\"limitAt\\":\\"" . \$limitAt . "\\",\\"maxLimit\\":\\"" . \$maxLimit . "\\",\\"disabled\\":" . \$disabled . ",\\"bytes\\":\\"" . \$bytes . "\\",\\"rate\\":\\"" . \$rate . "\\",\\"packetMark\\":\\"" . \$packetMark . "\\",\\"queueType\\":\\"tree\\"}")
            :set qSep ","
        }
    }
}

# Build JSON dengan info queueType
:local data ("{\\"routerIdentity\\":\\"" . [\$escapeJson \$routerId] . "\\",\\"detectedQueueType\\":\\"" . \$queueType . "\\",\\"queues\\":[" . \$qJson . "]}")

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
