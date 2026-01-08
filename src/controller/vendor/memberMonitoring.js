import { paramsLogins } from "../../helper/HelperAll.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import MemberMonitoringConfig from "../../models/MemberMonitoringConfig.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import dotenv from "dotenv"
import WhatsappModule from "../../models/WhatsappModule.js";
import VendorSmtp from "../../models/VendorSmtp.js";
dotenv.config()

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
                message: 'Company information not found in token'
            });
        }

        if (isWhatsapp && !whatsappModuleId) {
            return res.status(400).json({
                success: false,
                message: 'Whatsapp device wajib di isi'
            });
        }

        if (isEmail && !vendorSmtpId) {
            return res.status(400).json({
                success: false,
                message: 'SMTP wajib di isi'
            });
        }

        // Pastikan company ada
        const company = await CompanyInformation.findOne({
            where: {
                userId: userId
            }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'Company not found'
            });
        }

        // Cek apakah config sudah ada
        let config = await MemberMonitoringConfig.findOne({
            where: { companyInformationId: company.id }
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
            removeSchedulerFromMikrotik()
        }

        const configData = await MemberMonitoringConfig.findOne({
            where: {
                companyInformationId: company.id
            },
            include: [
                {
                    model: WhatsappModule
                },
                {
                    model: VendorSmtp
                }
            ]
        });

        return res.json({
            success: true,
            message: 'Member monitoring config saved successfully',
            data: configData
        });

    } catch (error) {
        console.error('upsertMemberMonitoringConfig error:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
};


export const getMemberMonitoringConfig = async (req, res) => {
    try {
        const userId = req.userId;

        const getCompany = await CompanyInformation.findOne({
            where: { userId }
        })

        const check = await MemberMonitoringConfig.findOne({
            where: {
                companyInformationId: getCompany.id
            }
        })

        if (!check) {
            await MemberMonitoringConfig.create({
                companyInformationId: getCompany.id,
                isActive: false,
                isWhatsapp: false,
                isEmail: false,
                whatsappModuleId: null,
                vendorSmtpId: null,
                scheduleInterval: 15,
            })
        }

        const config = await MemberMonitoringConfig.findOne({
            where: {
                companyInformationId: getCompany.id
            },
            include: [
                {
                    model: WhatsappModule
                },
                {
                    model: VendorSmtp
                }
            ]
        });

        return res.json({
            success: true,
            data: config
        });

    } catch (error) {
        console.error('getMemberMonitoringConfig error:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
};


export const installSchedulerToMikrotik = async (userId) => {
    try {
        // 1. Ambil config monitoring (buat interval)
        const config = await MemberMonitoringConfig.findOne({
            include: {
                model: CompanyInformation,
                where: { userId }
            }
        });

        if (!config || !config.isActive) {
            console.log('Monitoring config not active, skip install scheduler');
            return false;
        }

        const interval = `${config.scheduleInterval}m`;

        // 2. Ambil semua Mikrotik user
        const getVendorMikrotik = await VendorMikrotik.findAll({
            where: { userId },
            include: { model: Vendor }
        });

        for (const item of getVendorMikrotik) {
            const apiToken = item.vendor.sessionToken;

            const scriptSource = generateMonitoringScript(apiToken);

            const client = new RouterOSAPI(paramsLogins(item));

            try {
                await client.connect();

                const scripts = await client.write('/system/script/print', [
                    `?name=script-wiku-${item.vendor.vendorCode}`
                ]);

                if (scripts.length > 0) {
                    // update
                    await client.write('/system/script/set', [
                        '=numbers=' + scripts[0]['.id'],
                        '=source=' + scriptSource
                    ]);
                } else {
                    // create
                    await client.write('/system/script/add', [
                        `=name=script-wiku-${item.vendor.vendorCode}`,
                        '=source=' + scriptSource,
                        '=policy=read,write,policy,test'
                    ]);
                }

                const schedulers = await client.write('/system/scheduler/print', [
                    `?name=monitoring-wiku-${item.vendor.vendorCode}`
                ]);

                if (schedulers.length > 0) {
                    await client.write('/system/scheduler/set', [
                        '=numbers=' + schedulers[0]['.id'],
                        '=interval=' + interval,
                        `=on-event=script-wiku-${item.vendor.vendorCode}`,
                    ]);
                } else {
                    await client.write('/system/scheduler/add', [
                        `=name=monitoring-wiku-${item.vendor.vendorCode}`,
                        '=interval=' + interval,
                        `=on-event=script-wiku-${item.vendor.vendorCode}`,
                        '=start-time=startup'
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
        console.error('installSchedulerToMikrotik global error:', error);
        return false;
    }
};


const generateMonitoringScript = (apiToken) => {
  let baseUrl = process.env.NODE_ENV == 'development'
    ? 'http://203.194.112.96:5050'
    : 'https://api.wiku.my.id';

  const endpoint = `${baseUrl}/monitoring_receive`;

  return `
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]

:local pppJson ""
:local pppSep ""

:local hsJson ""
:local hsSep ""

:local qJson ""
:local qSep ""

# =========================
# PPPoE ACTIVE (RAW)
# =========================
/ppp active
:foreach p in=[print as-value] do={

    :local name ($p->"name")
    :local address ($p->"address")
    :local uptime ($p->"uptime")
    :local service ($p->"service")

    :if ([:len $name] > 0) do={

        :set pppJson ($pppJson . $pppSep . "{\\\"name\\\":\\\"" . $name . "\\\",\\\"address\\\":\\\"" . $address . "\\\",\\\"uptime\\\":\\\"" . $uptime . "\\\",\\\"service\\\":\\\"" . $service . "\\\"}")
        :set pppSep ","
    }
}

# =========================
# HOTSPOT ACTIVE (RAW)
# =========================
/ip hotspot active
:foreach h in=[print as-value] do={

    :local user ($h->"user")
    :local address ($h->"address")
    :local mac ($h->"mac-address")
    :local uptime ($h->"uptime")

    :if ([:len $user] > 0) do={

        :set hsJson ($hsJson . $hsSep . "{\\\"user\\\":\\\"" . $user . "\\\",\\\"address\\\":\\\"" . $address . "\\\",\\\"mac\\\":\\\"" . $mac . "\\\",\\\"uptime\\\":\\\"" . $uptime . "\\\"}")
        :set hsSep ","
    }
}

# =========================
# QUEUE SIMPLE (RAW)
# =========================
/queue simple
:foreach q in=[print stats as-value] do={

    :local name ($q->"name")
    :local target ($q->"target")
    :local maxLimit ($q->"max-limit")
    :local limitAt ($q->"limit-at")
    :local bytes ($q->"bytes")
    :local disabled ($q->"disabled")

    :if ($bytes = "") do={ :set bytes "0/0" }

    :if ([:len $name] > 0) do={

        :set qJson ($qJson . $qSep . "{\\\"name\\\":\\\"" . $name . "\\\",\\\"target\\\":\\\"" . $target . "\\\",\\\"maxLimit\\\":\\\"" . $maxLimit . "\\\",\\\"limitAt\\\":\\\"" . $limitAt . "\\\",\\\"bytes\\\":\\\"" . $bytes . "\\\",\\\"disabled\\\":\\\"" . $disabled . "\\\"}")
        :set qSep ","
    }
}

# =========================
# BUILD FINAL JSON
# =========================
:local data ("{\\\"routerIdentity\\\":\\\"" . $routerId . "\\\",\\\"pppoe\\\":[" . $pppJson . "],\\\"hotspot\\\":[" . $hsJson . "],\\\"queues\\\":[" . $qJson . "]}")

# =========================
# DEBUG (optional)
# =========================
#:log info $data

# =========================
# SEND TO API
# =========================
/tool fetch url=$endpoint \
 http-method=post \
 http-header-field=("Content-Type: application/json","Authorization:" . $token) \
 http-data=$data \
 keep-result=no
`;
};




const removeSchedulerFromMikrotik = () => {
    return true
}