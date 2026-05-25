import dotenv from "dotenv";
import axios from "axios";
dotenv.config();

class GenieACSHelper {
    constructor(url = process.env.GENIEACS_URL, jwtToken = process.env.JWT_ACS) {
        this.client = axios.create({
            baseURL: url,
            headers: jwtToken ? {
                Authorization: `Bearer ${jwtToken}`
            } : {}
        });
    }

    async getDevices(query = null) {
        let url = '/devices';
        const params = [];
        if (query) {
            params.push('query=' + encodeURIComponent(query));
        }
        if (params.length > 0) {
            url += '/?' + params.join('&');
        }
        try {
            const res = await this.client.get(url);
            return res.data;
        } catch (err) {
            console.error("Error connecting to ACS:", err.message);
            if (err.response) {
                 console.error("Status:", err.response.status, err.response.data);
            }
            return [];
        }
    }
}

async function test() {
    const acsModule = new GenieACSHelper();
    const mac = "FHTTC2213C0D";
    
    console.log("ACS URL:", process.env.GENIEACS_URL);
    
    let filterDevice = await acsModule.getDevices(JSON.stringify({ "VirtualParameters.PonMac": mac }));
    console.log("VirtualParameters.PonMac length:", filterDevice.length);
    
    filterDevice = await acsModule.getDevices(JSON.stringify({ "VirtualParameters.getSerialNumber": mac }));
    console.log("VirtualParameters.getSerialNumber length:", filterDevice.length);
    
    filterDevice = await acsModule.getDevices(JSON.stringify({ "_deviceId._SerialNumber": mac }));
    console.log("_deviceId._SerialNumber length:", filterDevice.length);
    
    if (filterDevice.length > 0) {
        console.log("Found in _deviceId._SerialNumber");
    } else {
        const all = await acsModule.getDevices();
        console.log("Total devices on server:", all.length);
        const match = all.find(d => JSON.stringify(d).includes(mac));
        if (match) {
            console.log("Found mac by brute force string search in device:", match._deviceId._SerialNumber);
        } else {
            console.log("Not found in any device using brute force string search.");
        }
    }
}
test();
