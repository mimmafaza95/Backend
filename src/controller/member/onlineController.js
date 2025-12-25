import { RouterOSAPI } from 'node-routeros';
import Vendor from '../../models/Vendor.js';
import Member from '../../models/Member.js';
import VendorMikrotik from '../../models/VendorMikrotik.js';
import { decryptData, getDaysFromUptime } from '../../helper/HelperAll.js';
import * as Sentry from "@sentry/node";

export const getUserOnline = async (req, res) => {
    const getMikrotikConfig = await VendorMikrotik.findOne({
        include: {
            model: Vendor,
            where: {
                id: req.vendorId,
                status: 1
            },
            attributes: ['id'],
            required: true
        },
        raw: true,
        nest: true
    })
    // return res.json(decryptData(getMikrotikConfig.username))
    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            const getMember = await Member.findOne({
                where: {
                    id: req.memberId
                },
                raw: true,
                nest: true
            })
            // return res.json(getMember.hotspotId)
            if (getMember) {
                await clientMikrotik.connect();
                if (getMember.memberType === 'hotspot') {
                    let getOnline = []
                    try {
                        getOnline = await clientMikrotik.write('/ip/hotspot/active/print',
                            ['?user=' + getMember.username]
                        );
                    } catch (error) {
                        console.log(error)
                    }

                    for (let i = 0; i < getOnline.length; i++) {
                        const getLeases = await clientMikrotik.write('/ip/dhcp-server/lease/print', ['?mac-address=' + getOnline[i]['mac-address']])
                        getOnline[i]['device'] = getLeases.length > 0 ? getLeases[0] : null
                    }
                    // return res.json(getLeases)
                    return res.json({
                        success: true,
                        total: getOnline.length,
                        data: getOnline.map(item => {
                            return {
                                id: item['.id'],
                                upTime: item['uptime'],
                                upTimeView: getDaysFromUptime(item['uptime']),
                                bytesIn: item['bytes-in'],
                                bytesOut: item['bytes-out'],
                                deviceName: item.device?.['host-name'] || '',
                                address: item.address,
                                macAddress: item['mac-address']
                            }
                        }),
                        getMember: getMember.memberType
                    })
                }

                if (getMember.memberType === 'ppoe') {
                    let getOnline = []

                    try {
                        getOnline = await clientMikrotik.write('/ppp/active/print',
                        ['?name=' + getMember.username]);
                    } catch (error) {
                        console.log(error)
                    }

                    return res.json({
                        success: true,
                        total: getOnline.length,
                        data: getOnline,
                        getMember: getMember.memberType
                    })
                }

                if (getMember.memberType === 'static') {
                    let getOnline = []

                    try {
                      getOnline = await clientMikrotik.write('/ip/arp/print',
                        ['?address=' + getMember.username]);
                    } catch (error) {
                        console.log(error)
                    }

                    return res.json({
                        success: true,
                        total: getOnline.length,
                        data: getOnline,
                        getMember: getMember.memberType
                    })
                }
            } else {
                return res.json({
                    success: false,
                    message: "Akun tidak di temukan"
                })
            }
        } catch (error) {
            console.log(error)
            await clientMikrotik.close()
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                message: error.toString()
            })
        } finally {
            await clientMikrotik.close()
        }
    } else {
        return res.json({
            success: false,
            message: "Server tidak di temukan"
        })
    }
}


export const deletUserOnline = async (req, res) => {
    const getMikrotikConfig = await VendorMikrotik.findOne({
        include: {
            model: Vendor,
            where: {
                id: req.vendorId,
                status: 1
            },
            attributes: ['id'],
            required: true
        },
        raw: true,
        nest: true
    });

    if (getMikrotikConfig) {
        const { hotspotId } = req.query
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            await clientMikrotik.connect();
            try {
                await clientMikrotik.write('/ip/hotspot/active/remove', [`=.id=${hotspotId}`]);
            } catch (error) {
                console.log(error)
            }
            return res.json({
                success: true,
                message: "Akun berhasil di hapus",
            })
        } catch (error) {
            console.log(error)
            await clientMikrotik.close()
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                message: "Server bermasalah"
            })
        } finally {
            await clientMikrotik.close()
        }
    } else {
        return res.json({
            success: false,
            message: "Server tidak di temukan"
        })
    }
}


