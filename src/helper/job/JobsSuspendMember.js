import Queue from "bull";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startSuspendMember } from "../../worker/notifySuspendMember.js";
dotenv.config();

const suspendMemberQueues = new Map();

export const getSuspendMemberQueue = (companyId) => {
    if (!companyId) {
        throw new Error('companyId wajib diisi');
    }

    if (!suspendMemberQueues.has(companyId)) {
        const queue = new Queue(`SuspendMember:${companyId}`, {
            redis: {
                host: '127.0.0.1',
                port: 6379,
            },
            limiter: {
                max: 1,
                duration: 120000 // 2 menit PER COMPANY
            }
        });

        suspendMemberQueues.set(companyId, queue);
        registerQueue(queue)
    }

    return suspendMemberQueues.get(companyId);
};

export const createJobsSuspendMember = (body) => {
    try {
        const { companyId } = body;

        if (!companyId) {
            throw new Error('companyId tidak boleh kosong');
        }

        const suspendQueue = getSuspendMemberQueue(companyId);

        startSuspendMember(companyId);

        const randomDelay = Math.floor(
            Math.random() * (120000 - 60000) + 60000 // 1–2 menit
        );
        
        suspendQueue.add(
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
            message: 'Job suspend member berhasil ditambahkan'
        }
    } catch (error) {
        console.log(error);
        return {
            success: false,
            message: error.toString()
        }
    }
};
