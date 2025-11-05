import Queue from "bull";
import dotenv from "dotenv";

dotenv.config();

export const billingQueue = new Queue('billingQueue', {
    redis: { 
        host: '127.0.0.1', 
        port: 6379,
    }
});

export const createJobsBilling = (body) => {
    try {
        const { itemMember, billingData, billingDate } = body;
        console.log('Menambahkan job ke queue...');
        billingQueue.add(
            { itemMember, billingData, billingDate },
            { attempts: 3, backoff: 5000 }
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

