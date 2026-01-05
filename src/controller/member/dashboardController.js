
import Member from "../../models/Member.js";
import MemberSession from "../../models/MemberSession.js";

export const getUserList = async (req, res) => {
    try {
        const member = await Member.findOne({
            where: { userId: req.userId },
            raw: true
        })

        if (!member) {
            return res.json({
                success: false,
                message: 'Member not found'
            })
        }

        // ambil semua session (hotspot bisa >1)
        const sessions = await MemberSession.findAll({
            where: { memberId: member.id },
            raw: true
        })

        let totalRx = 0
        let totalTx = 0
        let totalUptimeSec = 0

        for (const s of sessions) {
            totalRx += Number(s.rxBytes || 0)
            totalTx += Number(s.txBytes || 0)
            totalUptimeSec += uptimeToSeconds(s.uptime)
        }

        // output menyerupai mikrotik
        const output = {
            '.id': '*local',
            name: member.username,
            password: member.password || '',
            profile: member.profile || '',
            uptime: secondsToUptime(totalUptimeSec),
            'bytes-in': String(totalRx),
            'bytes-out': String(totalTx),
            'packets-in': '0',
            'packets-out': '0',
            dynamic: 'false',
            disabled: member.isActive === false ? 'true' : 'false'
        }

        return res.json({
            success: true,
            data: [output],
            sessions,
            memberType: member.memberType
        })

    } catch (error) {
        console.error('[GET USER LIST]', error)
        return res.json({
            success: false,
            message: error.message
        })
    }
}


const uptimeToSeconds = (uptime = '') => {
    let total = 0
    const regex = /(\d+)(w|d|h|m|s)/g
    let match

    while ((match = regex.exec(uptime)) !== null) {
        const val = parseInt(match[1])
        const unit = match[2]

        if (unit === 'w') total += val * 604800
        if (unit === 'd') total += val * 86400
        if (unit === 'h') total += val * 3600
        if (unit === 'm') total += val * 60
        if (unit === 's') total += val
    }
    return total
}

const secondsToUptime = (seconds = 0) => {
    const w = Math.floor(seconds / 604800); seconds %= 604800
    const d = Math.floor(seconds / 86400); seconds %= 86400
    const h = Math.floor(seconds / 3600); seconds %= 3600
    const m = Math.floor(seconds / 60)
    const s = seconds % 60

    return `${w}w${d}d${h}h${m}m${s}s`
}

