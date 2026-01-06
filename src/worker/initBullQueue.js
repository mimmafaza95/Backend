import Redis from 'ioredis';

import { startBillingMember } from './notifyBillingMember.js';
import { startSuspendMember } from './notifySuspendMember.js';
import { startWhatsappQueue } from './whatsappBroadcast.js';

import { getBillingQueue } from '../helper/job/JobsBilling.js';
import { getSuspendMemberQueue } from '../helper/job/JobsSuspendMember.js';
import { getWhatsappQueue } from '../helper/job/jobWhatsappBot.js';

const redis = new Redis({
    host: '127.0.0.1',
    port: 6379
});

redis.on('error', (error) => {
    console.error('Redis error', error);
});

// ---------- SCAN HELPER ----------
const scanKeys = async (pattern) => {
    let cursor = '0';
    let keys = [];

    do {
        const [nextCursor, result] = await redis.scan(
            cursor,
            'MATCH',
            pattern,
            'COUNT',
            100
        );
        cursor = nextCursor;
        keys.push(...result);
    } while (cursor !== '0');

    return keys;
};

// ---------- EXTRACT HELPER ----------
const extractQueueInfo = (key) => {
    // bull:billingQueue:223892545:delayed
    const parts = key.split(':');

    if (parts.length < 4) return null;

    return {
        queueType: parts[1],   // billingQueue | SuspendMember | whatsappListQueue
        companyId: parts[2]    // 223892545
    };
};

// ---------- MAIN INIT ----------
export const initActiveQueuesFromRedis = async () => {
    const patterns = [
        'bull:billingQueue:*:wait',
        'bull:billingQueue:*:active',
        'bull:billingQueue:*:delayed',

        'bull:SuspendMember:*:wait',
        'bull:SuspendMember:*:active',
        'bull:SuspendMember:*:delayed',

        'bull:whatsappListQueue:*:wait',
        'bull:whatsappListQueue:*:active',
        'bull:whatsappListQueue:*:delayed'
    ];

    const handled = new Set();

    for (const pattern of patterns) {
        const keys = await scanKeys(pattern);

        for (const key of keys) {
            const info = extractQueueInfo(key);
            if (!info) continue;

            const { queueType, companyId } = info;
            const uniqueKey = `${queueType}:${companyId}`;

            // cegah double init
            if (handled.has(uniqueKey)) continue;
            handled.add(uniqueKey);

            console.log(`🔥 Restore worker → ${queueType} | companyId: ${companyId}`);

            switch (queueType) {
                case 'billingQueue':
                    getBillingQueue(companyId);
                    startBillingMember(companyId);
                    break;

                case 'SuspendMember':
                    getSuspendMemberQueue(companyId);
                    startSuspendMember(companyId);
                    break;

                case 'whatsappListQueue':
                    getWhatsappQueue(companyId);
                    startWhatsappQueue(companyId);
                    break;

                default:
                    console.warn('⚠️ Unknown queue type:', queueType);
                    break;
            }
        }
    }

    console.log('✅ All active queues restored from Redis');
};
