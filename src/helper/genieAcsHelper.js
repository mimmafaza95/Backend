import axios from "axios";
import Vendor from "../models/Vendor.js";
import dotenv from "dotenv"
dotenv.config()
class GenieACSHelper {
    constructor(url = process.env.GENIEACS_URL, jwtToken = process.env.JWT_ACS) {
        this.client = axios.create({
            baseURL: url,
            headers: jwtToken ? {
                Authorization: `Bearer ${jwtToken}`
            } : {}
        });
    }

    // Static async factory method to handle async vendor lookup
    static async create(vendorId, jwtToken = null) {
        const vendor = await Vendor.findByPk(vendorId);
        return new GenieACSHelper(vendor, jwtToken);
    }

    // Get all devices
    async getDevices(query = null, fields = null) {
        let url = '/devices';
        const params = [];
        if (query) {
            params.push('query=' + encodeURIComponent(query));
        }
        if (fields) {
            params.push('fields=' + encodeURIComponent(fields));
        }
        if (params.length > 0) {
            url += '/?' + params.join('&');
        }
        const res = await this.client.get(url);
        return res.data;
    }

    // Get single device by ID
    async getDevice(id) {
        const query = JSON.stringify({ _id: id });
        const res = await this.client.get(`/devices?query=${encodeURIComponent(query)}`);
        const devices = res.data;
        return Array.isArray(devices) && devices.length > 0 ? devices[0] : null;
    }

    // Set parameters to device
    async setParameterValues(id, parameters = []) {
        const res = await this.client.post(`/devices/${encodeURIComponent(id)}/tasks`, {
            name: 'setParameterValues',
            parameterValues: parameters
        });
        return res.data;
    }

    // Reboot device
    async rebootDevice(id) {
        const res = await this.client.post(`/devices/${encodeURIComponent(id)}/tasks`, {
            name: 'reboot'
        });
        return res.data;
    }

    // Factory reset device
    async factoryResetDevice(id) {
        const res = await this.client.post(`/devices/${encodeURIComponent(id)}/tasks`, {
            name: 'factoryReset'
        });
        return res.data;
    }

    // Add object instance to device
    async addObject(id, parameterKey) {
        const res = await this.client.post(`/devices/${encodeURIComponent(id)}/tasks`, {
            name: 'addObject',
            parameterKey: parameterKey
        });
        return res.data;
    }

    // Delete object instance from device
    async deleteObject(id, parameterKey) {
        const res = await this.client.post(`/devices/${encodeURIComponent(id)}/tasks`, {
            name: 'deleteObject',
            parameterKey: parameterKey
        });
        return res.data;
    }

    // Delete device
    async deleteDevice(id) {
        const res = await this.client.delete(`/devices/${encodeURIComponent(id)}`);
        return res.data;
    }
}


export default GenieACSHelper;