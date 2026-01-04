import Queue from "bull";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startWhatsappQueue } from "../../worker/whatsappBroadcast.js";
dotenv.config();

const whatsappListQueues = new Map();
export const getWhatsappQueue = (companyId) => {
    if (!companyId) {
        throw new Error('companyId wajib diisi');
    }

    if (!whatsappListQueues.has(companyId)) {
        const queue = new Queue(`whatsappListQueue:${companyId}`, {
            redis: {
                host: '127.0.0.1',
                port: 6379,
            },
            limiter: {
                max: 1,
                duration: 120000 // 2 menit per company
            }
        });

        whatsappListQueues.set(companyId, queue);
        registerQueue(queue)

    }

    return whatsappListQueues.get(companyId)

}


export const createJobsWhatsappBroadcast = (body) => {
    try {
        const { companyId } = body;

        if (!companyId) {
            throw new Error('companyId tidak boleh kosong');
        }

        const whatsappQueue = getWhatsappQueue(companyId);

        startWhatsappQueue(companyId)

        const randomDelay = Math.floor(
            Math.random() * (120000 - 60000) + 60000 // 1–2 menit
        );

        whatsappQueue.add(body, {
            delay: randomDelay,         
            attempts: 3,
            backoff: {
                type: 'exponential',
                delay: 60000    
            }
        });

        return {
            success: true,
            message: 'Jobs berhasil di tambahkan'
        }
    } catch (error) {
        console.log(error)
        return {
            success: false,
            message: error.toString()
        }
    }
}