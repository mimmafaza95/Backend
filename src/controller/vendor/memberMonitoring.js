import { encryptSession, paramsLogins } from "../../helper/HelperAll.js";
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


        return res.json({
            success: true,
            message: 'Member monitoring config saved successfully',
            data: config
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

        const config = await MemberMonitoringConfig.findOne({
            where: {
                companyInformationId: getCompany.id
            },
            include : [
                {
                    model : WhatsappModule
                },
                {
                    model : VendorSmtp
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
        ? 'http://171.0.90.153:5000'
        : 'https://api.wiku.my.id';

    const endpoint = `${baseUrl}/monitoring_receive`;

    return `
:local endpoint "${endpoint}"
:local token "${apiToken}"
:local json ""
:local sep ""

/queue simple
:foreach q in=[print stats as-value] do={

    :local name ($q->"name")
    :local target ($q->"target")
    :local maxLimit ($q->"max-limit")
    :local limitAt ($q->"limit-at")
    :local bytes ($q->"bytes")
    :local disabled ($q->"disabled")

    :set json ($json . $sep . "{\\\"name\\\":\\\"" . $name . "\\\",\\\"target\\\":\\\"" . $target . "\\\",\\\"maxLimit\\\":\\\"" . $maxLimit . "\\\",\\\"limitAt\\\":\\\"" . $limitAt . "\\\",\\\"bytes\\\":\\\"" . $bytes . "\\\",\\\"disabled\\\":\\\"" . $disabled . "\\\"}")
    :set sep ","
}

:local data ("{\\\"queues\\\":[" . $json . "]}")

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