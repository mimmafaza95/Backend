import Queue from "bull";
import dotenv from "dotenv";

dotenv.config();

export const SuspendMember = new Queue('SuspendMember', {
    redis: { 
        host: '127.0.0.1', 
        port: 6379,
    }
});


export const createJobsSuspendMember = (body) => {
    try {
        SuspendMember.add(body,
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