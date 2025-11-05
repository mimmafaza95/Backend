
import snmp from "net-snmp";
import * as Sentry from "@sentry/node";

export const getOltData = async (req, res) => {
    try {
        const session = snmp.createSession("127.0.0.1", "public");

        const oids = ["1.3.6.1.2.1.1.1.0"]; // OID untuk deskripsi perangkat

        session.get(oids, (error, varbinds) => {
            if (error) console.error(error);
            else console.log(varbinds[0].oid + " = " + varbinds[0].value.toString());

            session.close();
        });

        return res.json({
            success: true
        })

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


// Fungsi untuk simulasi data OLT
export const getOltSimulatorData = async (req, res) => {
    try {
        // Simulasi data OLT
        const simulatedData = {
            deviceInfo: {
                name: "OLT Simulator",
                model: "OLT-SIM-1000",
                uptime: "10 days",
                temperature: "45°C"
            },
            ports: [
                {
                    portId: 1,
                    status: "active",
                    signalStrength: "-20dBm",
                    connectedOnus: 8
                },
                {
                    portId: 2, 
                    status: "active",
                    signalStrength: "-22dBm",
                    connectedOnus: 6
                }
            ],
            onus: [
                {
                    onuId: "ZTEG-1234",
                    status: "online",
                    distance: "1.2km",
                    rxPower: "-18dBm",
                    txPower: "-12dBm"
                }
            ]
        };

        return res.json({
            success: true,
            data: simulatedData
        });

    } catch (error) {
        console.log(error);
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error);
        return res.json({
            success: false,
            message: error.toString()
        });
    }
}

// Fungsi untuk mengambil data dari OLT asli
export const getRealOltData = async (req, res) => {
    try {
        const { ipAddress, community, port = 161 } = req.body;

        // Buat session SNMP
        const session = snmp.createSession(ipAddress, community, {
            port: port,
            timeout: 5000,
            retries: 1,
            transport: "udp4"
        });

        // OID yang umum digunakan untuk OLT
        const oids = [
            "1.3.6.1.2.1.1.1.0",     // System Description
            "1.3.6.1.2.1.1.3.0",     // System Uptime
            "1.3.6.1.2.1.1.5.0",     // System Name
            "1.3.6.1.2.1.2.2.1.2",   // Interface Description
            "1.3.6.1.2.1.2.2.1.8",   // Interface Operational Status
            "1.3.6.1.4.1.3902.1012.3.28.1.1", // ONU Serial Number (contoh OID untuk ZTE OLT)
        ];

        session.get(oids, (error, varbinds) => {
            if (error) {
                console.error(error);
                return res.json({
                    success: false,
                    message: "Gagal mengambil data OLT: " + error.toString()
                });
            }

            const oltData = {
                systemInfo: {},
                interfaces: [],
                onus: []
            };

            varbinds.forEach((varbind) => {
                if (snmp.isVarbindError(varbind)) {
                    console.error(`Error pada OID ${varbind.oid}: ${snmp.varbindError(varbind)}`);
                } else {
                    // Parse data sesuai OID
                    if (varbind.oid === "1.3.6.1.2.1.1.1.0") {
                        oltData.systemInfo.description = varbind.value.toString();
                    } else if (varbind.oid === "1.3.6.1.2.1.1.3.0") {
                        oltData.systemInfo.uptime = varbind.value.toString();
                    }
                    // Tambahkan parsing untuk OID lainnya
                }
            });

            session.close();

            return res.json({
                success: true,
                data: oltData
            });
        });

    } catch (error) {
        console.log(error);
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error);
        return res.json({
            success: false,
            message: error.toString()
        });
    }
}


