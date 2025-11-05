import midtransClient from "midtrans-client"
import dotenv from "dotenv";
dotenv.config();

// Create Snap API instance
export const Payment = new midtransClient.Snap({
        isProduction : process.env.NODE_ENV == 'production' ? true : false,
        serverKey : process.env.SERVER_KEY_MIDTRANS,
        clientKey : process.env.CLIENT_KEY_MIDTRANS
});