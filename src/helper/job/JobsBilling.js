import Queue from "bull";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startBillingMember } from "../../worker/notifyBillingMember.js";
dotenv.config();

const billingQueues = new Map();

export const getBillingQueue = (companyId) => {
    if (!companyId) {
        throw new Error('companyId wajib diisi');
    }

    if (!billingQueues.has(companyId)) {
        const queue = new Queue(`billingQueue:${companyId}`, {
            redis: {
                host: '127.0.0.1',
                port: 6379,
            },
            limiter: {
                max: 1,
                duration: 120000 // 2 menit PER COMPANY
            }
        });

        billingQueues.set(companyId, queue);
        registerQueue(queue)
    }

    return billingQueues.get(companyId);
};



export const createJobsBilling = (body) => {
    try {
        const { companyId } = body;

        if (!companyId) {
            throw new Error('companyId wajib diisi');
        }

        const billingQueue = getBillingQueue(companyId);

        startBillingMember(companyId);

        const randomDelay = Math.floor(
            Math.random() * (120000 - 60000) + 60000 // 1–3 menit
        );

        billingQueue.add(
            body,
            {
                delay: randomDelay,
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 60000
                }
            }
        );

        return {
            success: true,
            message: 'Job billing berhasil ditambahkan'
        };
    } catch (error) {
        console.error('[createJobsBilling]', error);
        return {
            success: false,
            message: error.message
        };
    }
};

