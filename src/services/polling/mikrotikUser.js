import OnlineUsers from "../../helper/UserOnline.js";
import pLimit from 'p-limit'
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op, Sequelize } from "sequelize";
import Vendor from "../../models/Vendor.js";
import { RouterOSAPI } from 'node-routeros';
import { decryptData } from "../../helper/HelperAll.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import Member from "../../models/Member.js";
import MemberSession from "../../models/MemberSession.js";
import * as Sentry from "@sentry/node";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberMonitoringConfig from "../../models/MemberMonitoringConfig.js";

const POLL_INTERVAL = 30 * 60 * 1000
let isPolling = false
const limit = pLimit(20)

export const startPollingMikrotik = async () => {
    if (isPolling) return
    isPolling = true

    const startedAt = Date.now()
    console.log('[POLL] started')

    try {
        const list = OnlineUsers.getListUser()

        const getCompany = await CompanyInformation.findAll({
            where: {
                userId: {
                    [Op.in]: list.map(item => item.id)
                }
            },
            include: {
                model: MemberMonitoringConfig,
                where: {
                    isActive: false
                },
                required: false
            }
        })
        console.log(getCompany,'ini dapat getCompany')
        const getListVendor = await Vendor.findAll({
            where: {
                companyInformationId: {
                    [Op.in]: getCompany.map(item => item.id)
                }
            }
        })

        const jobs = getListVendor.map(vendor =>
            limit(() => updateResourceMikrotik({
                mikrotikId: vendor.vendorMikrotikId,
                vendorId: vendor.id
            }))
        )

        await Promise.allSettled(jobs)
        // console.log(getListVendor)
    } catch (e) {
        console.error('[POLL] error', e)
    } finally {
        isPolling = false
    }

    const duration = Date.now() - startedAt
    console.log(`[POLL] completed in ${duration}ms`)
    console.log(POLL_INTERVAL - duration, 'ini dia')
    setTimeout(startPollingMikrotik, Math.max(0, POLL_INTERVAL - duration))
}

const cleanResponse = (data) => {
    if (!Array.isArray(data)) return []

    return data.filter(item =>
        item &&
        item['!re'] !== '!empty' &&
        item['!done'] !== true
    )
}

export const updateResourceMikrotik = async ({ mikrotikId, vendorId }) => {
    let client

    try {
        const mikrotik = await VendorMikrotik.findByPk(mikrotikId, { raw: true })

        if (!mikrotik) {
            console.warn(`[POLL] Mikrotik ${mikrotikId} not found`)
            return { mikrotikId, success: false }
        }

        client = new RouterOSAPI({
            host: decryptData(mikrotik.host),
            port: Number(decryptData(mikrotik.port)) || 8728,
            user: decryptData(mikrotik.username),
            password: decryptData(mikrotik.password),
            timeout: 3000,
            keepalive: false
        })

        await client.connect()

        const getMemberAll = await Member.findAll({
            where: {
                vendorId,
            },
            attributes: ['id', 'username', 'memberType'],
            raw: true
        })

        const activeTypes = [...new Set(getMemberAll.map(m => m.memberType))]

        if (activeTypes.includes('hotspot')) {
            let hsActive = []
            try {
                await client.write('/ip/hotspot/print')
                const hs = await client.write('/ip/hotspot/active/print')

                hsActive = [
                    ...new Set(
                        cleanResponse(hs)
                            .map(item => item['user'])
                            .filter(Boolean)
                    )
                ]

                const activeMacs = []
                for (const item of hs) {
                    activeMacs.push(item['mac-address'])
                    const member = getMemberAll.filter(val => val.memberType == 'hotspot').find(val => val.username == item.user)
                    if (!member) continue
                    await upsertMemberSession({
                        member,
                        memberType: 'hotspot',
                        sessionKey: `mac:${item['mac-address']}`,
                        sessionId: item['.id'],           // unik
                        ipAddress: item.address,
                        macAddress: item['mac-address'],
                        uptime: item?.uptime ?? null,
                        rxBytes: Number(item['bytes-in'] || 0),
                        txBytes: Number(item['bytes-out'] || 0),
                    })
                }

                for (const item of ppp) {
                    const member = getMemberAll.filter(val => val.memberType == 'ppoe').find(val => val.username == item.name)
                    if (!member) continue
                    cleanupHotspotSessions({
                        memberId: member.id,
                        activeMacs
                    })
                }

                updateDataMember({
                    listUsername: hsActive,
                    vendorId,
                    mikrotikId,
                    memberType: 'hotspot',
                })
            } catch (error) {
                console.log(error)
            }
        }

        if (activeTypes.includes('ppoe')) {
            try {
                // 1. PPP active (session info)
                const pppActive = cleanResponse(
                    await client.write('/ppp/active/print')
                )

                // 2. PPPoE interfaces (traffic stats)
                const pppInterfaces = cleanResponse(
                    await client.write('/interface/print', [
                        '?type=pppoe-in',
                        '=stats=yes'
                    ])
                )

                const activeUsernames = []

                for (const ppp of pppActive) {
                    const member = getMemberAll.find(
                        m => m.memberType === 'ppoe' && m.username === ppp.name
                    )
                    if (!member) continue

                    activeUsernames.push(member.username)

                    const iface = pppInterfaces.find(i => i.name.includes(ppp.name))

                    await upsertMemberSession({
                        member,
                        memberType: 'ppoe',
                        sessionKey: `pppoe:${member.username}`, // 🔑 STABIL
                        sessionId: ppp['.id'],
                        ipAddress: ppp.address,
                        macAddress: ppp['caller-id'],
                        uptime: ppp.uptime,
                        rxBytes: Number(iface?.['rx-byte'] || 0),
                        txBytes: Number(iface?.['tx-byte'] || 0),
                    })
                }

                await updateDataMember({
                    listUsername: activeUsernames,
                    vendorId,
                    mikrotikId,
                    memberType: 'ppoe'
                })

            } catch (error) {
                console.error('[PPPOE POLLING ERROR]', error)
            }
        }

        if (activeTypes.includes('static')) {
            const limitStatic = pLimit(5) // maksimal 5 ping bersamaan
            let onlineStatic = []
            const getQueues = await client.write('/queue/simple/print', [
                '=stats=yes',
                '?dynamic=false',
            ])
            console.log(getQueues, 'hasil getQueues')
            try {
                const results = await Promise.all(
                    getMemberAll.map(member =>
                        limitStatic(async () => {
                            try {
                                if (!member.username) return null
                                let findAddress = getQueues.find(val => val.target.includes(member.username))
                                if (findAddress) {
                                    const { rx, tx } = parseQueueBytes(findAddress.bytes)

                                    const existingSession = await MemberSession.findOne({
                                        where: {
                                            memberId: member.id,
                                            memberType: 'static'
                                        },
                                        attributes : ['createdAt','id']
                                    });

                                    let uptimeSec = 0;

                                    if (existingSession && existingSession.createdAt) {
                                        uptimeSec = Math.floor((Date.now() - new Date(existingSession.createdAt).getTime()) / 1000);
                                    }

                                    await upsertMemberSession({
                                        member,
                                        memberType: 'static',
                                        sessionKey: `static:${member.username}`,
                                        sessionId: `static:${member.username}`,
                                        ipAddress: member.username,
                                        rxBytes: rx,
                                        txBytes: tx,
                                        uptime: uptimeSec
                                    })

                                    if ((rx + tx) > 0) {
                                        return member.username
                                    } else {
                                        return false
                                    }
                                }
                            } catch (error) {
                                console.log(error)
                                return null
                            }
                        })
                    )
                )

                onlineStatic = results.filter(Boolean)

                await updateDataMember({
                    listUsername: onlineStatic,
                    mikrotikId,
                    vendorId,
                    memberType: 'static',
                })

                console.log(
                    `[STATIC] DONE → ONLINE ${onlineStatic.length}/${getMemberAll.length}`
                )

            } catch (error) {
                console.log('[STATIC POLLING ERROR]', error)
            }
        }


        return {
            mikrotikId,
            success: true,
        }

    } catch (e) {
        console.error(`[POLL] Mikrotik ${mikrotikId} fatal`, e)
        return { mikrotikId, success: false }

    } finally {
        if (client) {
            try { await client.close() } catch { }
        }
    }
}



const updateDataMember = async (req) => {
    const { listUsername, vendorId, memberType } = req

    await Member.update({
        isConnected: true
    }, {
        where: {
            memberType,
            vendorId,
            username: {
                [Op.in]: listUsername
            },
        }
    })

    await Member.update({
        isConnected: false
    }, {
        where: {
            memberType,
            vendorId,
            username: {
                [Op.notIn]: listUsername
            },
        }
    })
}


const parseQueueBytes = (bytes = '') => {
    if (!bytes.includes('/')) return { rx: 0, tx: 0 }

    const [rx, tx] = bytes.split('/').map(v => Number(v) || 0)
    return { rx, tx }
}

const upsertMemberSession = async ({
    member,
    memberType,
    sessionKey,
    sessionId,
    ipAddress,
    macAddress,
    uptime,
    rxBytes = 0,
    txBytes = 0,
}) => {
    try {
        if (!member || !sessionId) return
        await MemberSession.upsert({
            memberId: member.id,
            memberType,
            sessionKey,
            sessionId,              // 🔑 KUNCI
            username: member.username,
            ipAddress,
            uptime,
            macAddress,
            rxBytes,
            txBytes,
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error)
    }
}


export const cleanupHotspotSessions = async ({
    memberId,
    activeMacs = []
}) => {
    await MemberSession.destroy({
        where: {
            memberId,
            memberType: 'hotspot',
            macAddress: {
                [Op.notIn]: activeMacs
            }
        }
    })
}