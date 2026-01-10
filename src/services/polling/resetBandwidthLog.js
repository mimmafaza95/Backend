import cron from 'node-cron'
import { Op, fn, col, literal } from 'sequelize'
import MemberBandwidthLog from '../../models/MemberBandwidthLog.js'
import MemberAlertLogDaily from '../../models/MemberBandwidthLogDaily.js'
import db from '../config/database.js'

export const startDailyBandwidthScheduler = () => {
    // setiap hari jam 00:05
    cron.schedule('5 0 * * *', async () => {
        console.log('[CRON] Start Daily Bandwidth Aggregation')

        const transaction = await db.transaction()
        try {
            const start = new Date()
            start.setHours(0, 0, 0, 0)
            start.setDate(start.getDate() - 1)

            const end = new Date()
            end.setHours(0, 0, 0, 0)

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
                ],
                raw: true,
                transaction
            })

            if (rows.length) {
                const payload = rows.map(r => ({
                    ...r,
                    isOnline: false,
                    rawData: null,
                    createdAt: start,
                    updatedAt: new Date()
                }))

                await MemberAlertLogDaily.bulkCreate(payload, { transaction })
            }

            // optional: hapus raw kemarin
            await MemberBandwidthLog.destroy({
                where: {
                    createdAt: {
                        [Op.gte]: start,
                        [Op.lt]: end
                    }
                },
                transaction
            })

            await transaction.commit()
            console.log('[CRON] Daily Bandwidth Aggregation SUCCESS')
        } catch (err) {
            await transaction.rollback()
            console.error('[CRON] Daily Bandwidth Aggregation ERROR', err)
        }
    })
}
