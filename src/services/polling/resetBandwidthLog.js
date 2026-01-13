import cron from 'node-cron'
import { Op, fn, col, literal } from 'sequelize'
import MemberBandwidthLog from '../../models/MemberBandwidthLog.js'
import MemberBandwidthLogDaily from '../../models/MemberBandwidthLogDaily.js'
import MemberBandwidthLogMonthly from '../../models/MemberBandwidthLogMonthly.js'
import db from '../../config/database.js'

export const startDailyBandwidthScheduler = () => {
    // ==========================================
    // DAILY SCHEDULER: 00:05 (Setiap Hari)
    // ==========================================
    cron.schedule('5 0 * * *', async () => {
        console.log('[CRON] Start Daily Bandwidth Aggregation')

        const transaction = await db.transaction()
        try {
            // Target: Data Kemarin (00:00 - 23:59)
            const start = new Date()
            start.setHours(0, 0, 0, 0) // Hari ini jam 00:00
            start.setDate(start.getDate() - 1) // Mundur ke Kemarin jam 00:00

            const end = new Date()
            end.setHours(0, 0, 0, 0) // Hari ini jam 00:00

            // 1. AGREGASI DAILY
            // Group by member identity & sum metrics
            const rows = await MemberBandwidthLog.findAll({
                attributes: [
                    'memberId',
                    'memberType',
                    'vendorMikrotikId',
                    'routerIdentity',
                    'source',
                    'username',
                    'ipAddress',
                    'macAddress',
                    'lastRxBytes',
                    'lastTxBytes',
                    'lastTotalBytes',
                    [fn('SUM', col('sessionCount')), 'sessionCount'],
                    [fn('SUM', col('uptimeSec')), 'uptimeSec'],
                    [fn('SUM', col('lastRxBytes')), 'rxBytes'],    // Sum Delta
                    [fn('SUM', col('lastTxBytes')), 'txBytes'],    // Sum Delta
                    [fn('SUM', col('lastTotalBytes')), 'totalBytes'], // Sum Delta
                ],
                where: {
                    createdAt: {
                        [Op.gte]: start,
                        [Op.lt]: end
                    }
                },
                group: [
                    'memberId',
                    'memberType',
                    'vendorMikrotikId',
                    'routerIdentity',
                    'source',
                    'username',
                    'ipAddress',
                    'macAddress',
                    'lastRxBytes',
                    'lastTxBytes',
                    'lastTotalBytes',
                ],
                raw: true,
                transaction
            })

            if (rows.length) {
                const payload = rows.map(r => ({
                    ...r,
                    isOnline: false,
                    rawData: null,
                    createdAt: start, // Timestamp tercatat sebagai awal hari kemarin
                    updatedAt: new Date()
                }))

                await MemberBandwidthLogDaily.bulkCreate(payload, { transaction })
                console.log(`[CRON] Daily Aggregation Created: ${rows.length} records`)
            } else {
                console.log('[CRON] No data to aggregate for yesterday')
            }

            // 2. RETENTION POLICY (HAPUS DATA > 7 HARI)
            const retentionDate = new Date()
            retentionDate.setDate(retentionDate.getDate() - 7)

            const deleted = await MemberBandwidthLog.destroy({
                where: {
                    createdAt: {
                        [Op.lt]: retentionDate
                    }
                },
                transaction
            })

            console.log(`[CRON] Retention Policy: Deleted ${deleted} logs older than ${retentionDate.toISOString()}`)

            await transaction.commit()
            console.log('[CRON] Daily Bandwidth Aggregation SUCCESS')

        } catch (err) {
            await transaction.rollback()
            console.error('[CRON] Daily Bandwidth Aggregation ERROR', err)
        }
    })
}

export const startMonthlyBandwidthScheduler = () => {
    // ==========================================
    // MONTHLY SCHEDULER: Tanggal 1 jam 00:10
    // ==========================================
    cron.schedule('10 0 1 * *', async () => {
        console.log('[CRON] Start Monthly Bandwidth Aggregation')

        const transaction = await db.transaction()
        try {
            // Target: Bulan Lalu (Tgl 1 bulan lalu s/d Tgl 1 bulan ini)
            const now = new Date()
            const start = new Date(now.getFullYear(), now.getMonth() - 1, 1) // Tgl 1 Bulan Lalu
            const end = new Date(now.getFullYear(), now.getMonth(), 1)       // Tgl 1 Bulan Ini

            // 1. AGREGASI MONTHLY (DARI TABLE DAILY)
            const rows = await MemberBandwidthLogDaily.findAll({
                attributes: [
                    'memberId',
                    'memberType',
                    'vendorMikrotikId',
                    'routerIdentity',
                    'source',
                    'username',
                    'ipAddress',
                    'macAddress',
                    'lastRxBytes',
                    'lastTxBytes',
                    'lastTotalBytes',
                    [fn('SUM', col('sessionCount')), 'sessionCount'],
                    [fn('SUM', col('uptimeSec')), 'uptimeSec'],
                    [fn('SUM', col('rxBytes')), 'rxBytes'],
                    [fn('SUM', col('txBytes')), 'txBytes'],
                    [fn('SUM', col('totalBytes')), 'totalBytes'],
                ],
                where: {
                    createdAt: {
                        [Op.gte]: start,
                        [Op.lt]: end
                    }
                },
                group: [
                    'memberId',
                    'memberType',
                    'vendorMikrotikId',
                    'routerIdentity',
                    'source',
                    'username',
                    'ipAddress',
                    'macAddress',
                    'lastRxBytes',
                    'lastTxBytes',
                    'lastTotalBytes',
                ],
                raw: true,
                transaction
            })

            if (rows.length) {
                const payload = rows.map(r => ({
                    ...r,
                    isOnline: false,
                    rawData: null,
                    createdAt: start, // Timestamp tercatat sebagai awal bulan lalu
                    updatedAt: new Date()
                }))

                await MemberBandwidthLogMonthly.bulkCreate(payload, { transaction })
                console.log(`[CRON] Monthly Aggregation Created: ${rows.length} records`)
            } else {
                console.log('[CRON] No data to aggregate for last month')
            }

            await transaction.commit()
            console.log('[CRON] Monthly Bandwidth Aggregation SUCCESS')

        } catch (err) {
            await transaction.rollback()
            console.error('[CRON] Monthly Bandwidth Aggregation ERROR', err)
        }
    })
}
