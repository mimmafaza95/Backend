import Queue from "bull";
import dotenv from "dotenv";

dotenv.config();

export const WhatsappBroadcast = new Queue('WhatsappBroadcast', {
    redis: {
        host: '127.0.0.1',
        port: 6379,
    }
});


export const createJobsWhatsappBroadcast = (body) => {
    try {
        console.log(body, 'masuk ke sini')
        WhatsappBroadcast.add(body,
            {
                delay: 180000,
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 60000
                }
            }
        );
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