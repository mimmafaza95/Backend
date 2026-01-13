import MikroTikMonitor from "../../services/snmp/snmpService.js";


const config = {
    pollInterval: '*/5 * * * *',
    companies: [
        {
            id: '223892545',
            name: 'PT Telkom Indonesia',
            devices: [
                {
                    id: 'dev-001',
                    name: 'Router-Pusat-Jakarta',
                    host: '10.100.0.2',
                    community: 'public',
                    port: 161,
                },
            ],
        },
    ],
};

const monitoring = new MikroTikMonitor(config);


export const startMonitor = async (req, res) => {
    try {
        monitoring.start();
        return res.json({
            success: true,
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const getDevice = async (req, res) => {
    try {
        let device = {
            id: 'dev-001',
            name: 'Router-Pusat-Jakarta',
            host: '10.100.0.2',
            community: 'public',
            port: 161,
        }

        const getMonitor = await monitoring.monitorDevice(device, '223892545');
        return res.json({
            success: true,
            data: getMonitor
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

