import { paramsLogins } from "../../helper/HelperAll.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import MemberMonitoringConfig from "../../models/MemberMonitoringConfig.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import dotenv from "dotenv"
import WhatsappModule from "../../models/WhatsappModule.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import { Sequelize } from "sequelize";
import Member from "../../models/Member.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorPackage from "../../models/VendorPackage.js";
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
            removeSchedulerFromMikrotik(req.userId)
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
            const memberTypes = await Member.findAll({
                attributes: [
                    [Sequelize.fn('DISTINCT', Sequelize.col('memberType')), 'memberType']
                ],
                where: {
                    vendorId: item.vendor.id
                },
                raw: true
            })

            const getMappingProfile = await MappingProfile.findAll({
                where: {
                    vendorMikrotikId: item.id,
                },
                include: {
                    model: VendorPackage,
                    attributes: ['packageType'],
                    where: {
                        type: 'monthly'
                    }
                }
            })

            let profileHotspot = getMappingProfile.filter(val => val.vendor_package.packageType == 'hotspot')
            let pppProfile = getMappingProfile.filter(val => val.vendor_package.packageType == 'ppoe')

            console.log(profileHotspot.map(item => item.profile).filter(Boolean), 'profile hotspot')
            console.log(pppProfile.map(item => item.profile).filter(Boolean), 'profile pppoe')

            const scriptSource = generateMonitoringScript(
                apiToken,
                memberTypes.map(item => item.memberType),
                profileHotspot.map(item => item.profile).filter(Boolean),
                pppProfile.map(item => item.profile).filter(Boolean)
            );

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
                    // UPDATE + FORCE ENABLE
                    await client.write('/system/scheduler/set', [
                        '=numbers=' + schedulers[0]['.id'],
                        '=interval=' + interval,
                        `=on-event=script-wiku-${item.vendor.vendorCode}`,
                        '=disabled=no'
                    ]);
                } else {
                    // CREATE + FORCE ENABLE
                    await client.write('/system/scheduler/add', [
                        `=name=monitoring-wiku-${item.vendor.vendorCode}`,
                        '=interval=' + interval,
                        `=on-event=script-wiku-${item.vendor.vendorCode}`,
                        '=start-time=startup',
                        '=disabled=no'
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


const generateMonitoringScript = (
    apiToken,
    memberTypes = [],
    profileHotspot = [],
    profilePppoe = []
) => {

    const baseUrl = process.env.NODE_ENV === 'development'
        ? 'http://171.0.89.239:5000'
        : 'https://api.wiku.my.id';

    const endpoint = `${baseUrl}/monitoring_receive`;

    // Pastikan tidak ada spasi di profile
    const hsProfileStr = profileHotspot.length > 0 
        ? `,${profileHotspot.map(p => p.trim()).join(',')},` 
        : '';
    const pppProfileStr = profilePppoe.length > 0 
        ? `,${profilePppoe.map(p => p.trim()).join(',')},` 
        : '';

    let script = `
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local routerId [/system identity get name]

:local hsProfileString "${hsProfileStr}"
:local pppProfileString "${pppProfileStr}"

:local hsActiveJson ""
:local hsActiveSep ""

:local hsUserJson ""
:local hsUserSep ""

:local pppActiveJson ""
:local pppActiveSep ""

:local pppUserJson ""
:local pppUserSep ""

:local qJson ""
:local qSep ""
`;

    // ================= HOTSPOT ACTIVE =================
    if (memberTypes.includes('hotspot') && profileHotspot.length > 0) {
        script += `
/ip hotspot active
:foreach h in=[find] do={

    :local user [get $h user]
    :local address [get $h address]
    :local uptime [get $h uptime]
    
    :if ([:len $user] > 0) do={
        
        :local profile ""
        :local userId [/ip hotspot user find where name=$user]
        
        :if ([:len $userId] > 0) do={
            :set profile [/ip hotspot user get [:pick $userId 0] profile]
            
            :if ([:len $profile] > 0) do={
                :local needle ("," . $profile . ",")
                
                :if ([:find $hsProfileString $needle] >= 0) do={
                    :set hsActiveJson ($hsActiveJson . $hsActiveSep . "{\\"user\\":\\"" . $user . "\\",\\"address\\":\\"" . $address . "\\",\\"uptime\\":\\"" . $uptime . "\\",\\"profile\\":\\"" . $profile . "\\"}")
                    :set hsActiveSep ","
                }
            }
        }
    }
}
`;
    }

    // ================= HOTSPOT USER =================
    if (memberTypes.includes('hotspot') && profileHotspot.length > 0) {
        script += `
/ip hotspot user
:foreach u in=[find] do={

    :local name [get $u name]
    :local profile [get $u profile]
    :local bytesIn [get $u bytes-in]
    :local bytesOut [get $u bytes-out]

    :if ([:len $name] > 0 && [:len $profile] > 0) do={

        :local needle ("," . $profile . ",")

        :if ([:find $hsProfileString $needle] >= 0) do={

            :set hsUserJson ($hsUserJson . $hsUserSep . "{\\"name\\":\\"" . $name . "\\",\\"profile\\":\\"" . $profile . "\\",\\"bytesIn\\":\\"" . $bytesIn . "\\",\\"bytesOut\\":\\"" . $bytesOut . "\\"}")
            :set hsUserSep ","
        }
    }
}
`;
    }

    // ================= PPP ACTIVE =================
    if (memberTypes.includes('pppoe') && profilePppoe.length > 0) {
        script += `
/ppp active
:foreach p in=[find] do={

    :local name [get $p name]
    :local address [get $p address]
    :local uptime [get $p uptime]

    :if ([:len $name] > 0) do={

        :local profile ""
        :local secretId [/ppp secret find where name=$name]
        
        :if ([:len $secretId] > 0) do={
            :set profile [/ppp secret get [:pick $secretId 0] profile]

            :if ([:len $profile] > 0) do={

                :local needle ("," . $profile . ",")

                :if ([:find $pppProfileString $needle] >= 0) do={

                    :set pppActiveJson ($pppActiveJson . $pppActiveSep . "{\\"name\\":\\"" . $name . "\\",\\"address\\":\\"" . $address . "\\",\\"uptime\\":\\"" . $uptime . "\\",\\"profile\\":\\"" . $profile . "\\"}")
                    :set pppActiveSep ","
                }
            }
        }
    }
}
`;
    }

    // ================= PPP USER =================
    if (memberTypes.includes('pppoe') && profilePppoe.length > 0) {
        script += `
/ppp secret
:foreach s in=[find] do={

    :local name [get $s name]
    :local profile [get $s profile]
    :local bytesIn [get $s bytes-in]
    :local bytesOut [get $s bytes-out]

    :if ([:len $name] > 0 && [:len $profile] > 0) do={

        :local needle ("," . $profile . ",")

        :if ([:find $pppProfileString $needle] >= 0) do={

            :set pppUserJson ($pppUserJson . $pppUserSep . "{\\"name\\":\\"" . $name . "\\",\\"profile\\":\\"" . $profile . "\\",\\"bytesIn\\":\\"" . $bytesIn . "\\",\\"bytesOut\\":\\"" . $bytesOut . "\\"}")
            :set pppUserSep ","
        }
    }
}
`;
    }

    // ================= QUEUE SIMPLE =================
    script += `
/queue simple
:foreach qId in=[find] do={

    :local name [get $qId name]
    :local target [get $qId target]
    :local maxLimit [get $qId max-limit]
    :local limitAt [get $qId limit-at]
    :local disabled [get $qId disabled]
    :local bytes [get $qId bytes]

    :if ([:typeof $bytes] = "nil") do={ :set bytes "0/0" }

    :if ([:len $name] > 0) do={

        :set qJson ($qJson . $qSep . "{\\"name\\":\\"" . $name . "\\",\\"target\\":\\"" . $target . "\\",\\"maxLimit\\":\\"" . $maxLimit . "\\",\\"limitAt\\":\\"" . $limitAt . "\\",\\"bytes\\":\\"" . $bytes . "\\",\\"disabled\\":\\"" . $disabled . "\\"}")
        :set qSep ","
    }
}
`;

    // ================= BUILD JSON =================
    script += `
:local data ("{\
\\"routerIdentity\\":\\"" . $routerId . "\\",\
\\"hotspotActive\\":[" . $hsActiveJson . "],\
\\"hotspotUsers\\":[" . $hsUserJson . "],\
\\"pppoeActive\\":[" . $pppActiveJson . "],\
\\"pppoeUsers\\":[" . $pppUserJson . "],\
\\"queues\\":[" . $qJson . "]\
}")

/tool fetch url=$endpoint http-method=post http-header-field=("Content-Type: application/json","Authorization: " . $token) http-data=$data keep-result=no
`;

    return script;
};




export const removeSchedulerFromMikrotik = async (userId) => {
    try {
        // Ambil semua Mikrotik user milik user ini
        const getVendorMikrotik = await VendorMikrotik.findAll({
            where: { userId },
            include: { model: Vendor }
        });

        for (const item of getVendorMikrotik) {
            const client = new RouterOSAPI(paramsLogins(item));

            try {
                await client.connect();

                const scriptName = `script-wiku-${item.vendor.vendorCode}`;
                const schedulerName = `monitoring-wiku-${item.vendor.vendorCode}`;

                // ===== HAPUS SCHEDULER =====
                const schedulers = await client.write('/system/scheduler/print', [
                    `?name=${schedulerName}`
                ]);

                if (schedulers.length > 0) {
                    await client.write('/system/scheduler/remove', [
                        `=numbers=${schedulers[0]['.id']}`
                    ]);
                    console.log(`Scheduler removed on Mikrotik: ${item.host}`);
                }

                // ===== HAPUS SCRIPT =====
                const scripts = await client.write('/system/script/print', [
                    `?name=${scriptName}`
                ]);

                if (scripts.length > 0) {
                    await client.write('/system/script/remove', [
                        `=numbers=${scripts[0]['.id']}`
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
        console.error('removeSchedulerFromMikrotik global error:', error);
        return false;
    }
};
