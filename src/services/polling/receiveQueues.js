import { decryptSession } from "../../helper/HelperAll.js";
import Member from "../../models/Member.js";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberSession from "../../models/MemberSession.js";

export const receiveDataQueues = async (req, res) => {
    const authHeader = req.headers['authorization'];
    try {
        if (!authHeader) {
            return res.status(401).json({
                success: false,
                message: 'Authorization header missing'
            });
        }

        const { queues } = req.body
        console.log(queues,'ini dapat queues nya')
        if (!queues || !Array.isArray(queues)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid payload format'
            });
        }

        let dataVendor = JSON.parse(decryptSession(authHeader))
      
        const logs = [];

        for (const q of queues) {
            const target = q.target;
            const bytes = q.bytes;

            if (!target || !bytes) continue;

            const ipAddress = target.split('/')[0]; // 170.0.0.250

            const [rx, tx] = bytes.split('/').map(v => parseInt(v || 0));

            if (isNaN(rx) || isNaN(tx)) continue;

            const total = rx + tx;

            const member = await MemberSession.findOne({
                where: { ipAddress }
            });

            if (!member) continue;

            logs.push({
                memberId: member.memberId,
                memberType: member.memberType,
                vendorMikrotikId: dataVendor.mikrotikId,
                rxBytes: rx,
                txBytes: tx,
                totalBytes: total
            });
        }
        console.log(logs)
        if (logs.length > 0) {
            await MemberBandwidthLog.bulkCreate(logs);
        }

        return res.json({
            success: true,
            inserted: logs.length
        });
    } catch (error) {
        console.log(error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}