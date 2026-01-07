import OnlineUsers from "../../helper/UserOnline.js";
import pLimit from 'p-limit'
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op, Sequelize } from "sequelize";
import Vendor from "../../models/Vendor.js";
import { RouterOSAPI } from 'node-routeros';
import { decryptData } from "../../helper/HelperAll.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import Member from "../../models/Member.js";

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
            }
        })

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
        const memberTypes = await Member.findAll({
            attributes: [
                [Sequelize.fn('DISTINCT', Sequelize.col('memberType')), 'memberType']
            ],
            where: {
                vendorId,
            },
            raw: true
        })

        const getMemberAll = await Member.findAll({
            where: {
                vendorId,
                memberType: 'static'
            },
            attributes: ['username'],
            raw: true
        })


        const activeTypes = memberTypes.map(m => m.memberType)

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
                console.log(hsActive,'ini data aktif')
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
            let pppActive = []
            try {
                const ppp = await client.write('/ppp/active/print')

                pppActive = cleanResponse(ppp)

                updateDataMember({
                    listUsername: pppActive.map(item => item['name']),
                    vendorId,
                    mikrotikId,
                    memberType: 'ppoe',
                })
            } catch (error) {
                console.log(error)
            }
        }

        if (activeTypes.includes('static')) {
            const limitStatic = pLimit(5) // maksimal 5 ping bersamaan
            let onlineStatic = []
            const getQueues = await client.write('/queue/simple/print', [
                '=stats=yes',
                '?dynamic=false',
            ])
            console.log(getQueues,'hasil getQueues')
            try {
                const results = await Promise.all(
                    getMemberAll.map(member =>
                        limitStatic(async () => {
                            try {
                                if (!member.username) return null
                                let findAddress = getQueues.find(val => val.target.includes(member.username))
                                console.log(findAddress, 'ini find address')
                                if (findAddress) {
                                    const { rx, tx } = parseQueueBytes(findAddress.bytes)
                                    console.log(rx, tx ,'ini rx tx')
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

