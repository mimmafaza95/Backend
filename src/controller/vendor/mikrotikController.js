import VendorMikrotik from "../../models/VendorMikrotik.js"
import { cekPackagesVendors, decryptData, generateRandomString, encryptData, encryptSession, generateCodeCustomer } from "../../helper/HelperAll.js"
import * as Sentry from "@sentry/node";
import Vendor from "../../models/Vendor.js";
import VendorBilling from "../../models/VendorBilling.js";
import { RouterOSAPI } from 'node-routeros';
import UserPermissions from "../../models/UserPermissions.js";
import { Op, where } from "sequelize";
import dotenv from "dotenv"
import fs from "fs"
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import { createUserSecret, deleteUserSecret, getListUserSecret } from "../../helper/userSecret.js";
import VendorRadius from "../../models/VendorRadius.js"
import CompanyInformation from "../../models/CompanyInformation.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorPackage from "../../models/VendorPackage.js";

dotenv.config();

export const getMikrotikConfig = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
        } = req.query

        const permissions = await UserPermissions.findOne({
            where: {
                userId: req.userChildId ?? req.userId
            }
        })

        let whereCondition = {
            userId: req.userId,
        }

        if (permissions.mikrotikAccessList) {
            whereCondition['id'] = {
                [Op.in]: permissions.mikrotikAccessList.split(',').map(item => Number(item))
            }
        }

        let mikrotikData = await VendorMikrotik.findAll({
            where: whereCondition,
            include: {
                model: Vendor,
                required: true,
                attributes: ['name', 'address', 'id', 'bannerImage', 'vendorLogo', 'shopDescription', 'whatsappModuleId', 'vendorMikrotikId', 'vendorCode', 'balance']
            },
            order: [['createdAt', 'DESC']],
            raw: true,
            nest: true
        })

        for (let i = 0; i < mikrotikData.length; i++) {
            mikrotikData[i]['host'] = decryptData(mikrotikData[i]['host'])
            mikrotikData[i]['username'] = decryptData(mikrotikData[i]['username'])
            mikrotikData[i]['password'] = decryptData(mikrotikData[i]['password'])
            mikrotikData[i]['usernameVpn'] = decryptData(mikrotikData[i]['usernameVpn'])
            mikrotikData[i]['passwordVpn'] = decryptData(mikrotikData[i]['passwordVpn'])
            mikrotikData[i]['port'] = decryptData(mikrotikData[i]['port'])
        }

        return res.json({
            success: true,
            data: mikrotikData
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}



export const mikrotikCreate = async (req, res) => {
    let { name, host, username, password, port = null, accessType } = req.body
    let params = {
        host: host,
        user: username,
        password: password,
        logging: true
    }

    if (port != null) {
        params['port'] = port
    }

    const getPackage = await VendorSubscription.findOne({
        where: {
            userId: req.userId,
        },
        attributes: ['id'],
        include: {
            model: Package,
            attributes: ['name', 'slug'],
        }
    })

    const clientMikrotik = new RouterOSAPI(params);
    try {
        if (getPackage && getPackage?.['package']?.['slug'] != 'free') {
            if (!port) {
                return res.status(400).json({
                    success: false,
                    message: 'Port API Mikrotik wajib di isi',
                    error: [
                        {
                            path: 'port',
                            message: 'Port API Mikrotik wajib di isi'
                        }
                    ]
                })
            }
            await VendorMikrotik.build({ port, username, password }).validate();
        }


        const cekPermission = await cekPackagesVendors({
            userId: req.userId,
            name: 'router'
        })

        if (!cekPermission.success) {
            return res.json({
                success: cekPermission.success,
                message: cekPermission.message
            })
        }

        let identity = [
            {
                name: null
            }
        ]

        let usernameVpn = null
        let passwordVpn = null

        if (accessType == 'public') {
            await clientMikrotik.connect();
            identity = await clientMikrotik.write('/system/identity/print');
            await clientMikrotik.close()
        } else {
            usernameVpn = generateRandomString(6)
            passwordVpn = generateRandomString(6)

            const createUSer = await createUserSecret({
                username: usernameVpn,
                password: passwordVpn,
            })

            if (createUSer.success) {
                host = createUSer.data.host
            }
        }

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })


        await VendorMikrotik.build({ name: identity[0]?.['name'], host, username, password }).validate();

        const createMikrotiks = await VendorMikrotik.create({
            name: identity[0]?.['name'],
            host: encryptData(host),
            username: encryptData(username),
            userId: req.userId,
            password: encryptData(password),
            port: encryptData(port),
            usernameVpn: usernameVpn ? encryptData(usernameVpn) : null,
            passwordVpn: passwordVpn ? encryptData(passwordVpn) : null,
            isActive: true,
            userId: req.userId,
            accessType: accessType,
        })

        await Vendor.create({
            userId: req.userId,
            name: createMikrotiks.name,
            email: null,
            vendorCode: generateCodeCustomer(5),
            whatsappNo: null,
            timeZone: getCompany.timeZone,
            status: 1,
            vendorMikrotikId: createMikrotiks.id,
            companyInformationId: getCompany.id
        });

        let mikrotikList = [createMikrotiks.id]

        const getPermission = await UserPermissions.findOne({
            where: {
                userId: req.userId
            }
        })

        if (getPermission.mikrotikAccessList) {
            let listId = getPermission.mikrotikAccessList.split(',').map(item => Number(item))
            mikrotikList = mikrotikList.concat(listId)
        }

        await UserPermissions.update({
            mikrotikAccessList: mikrotikList.toString()
        }, {
            where: {
                id: getPermission.id
            }
        })

        return res.status(201).json({
            success: true,
            message: 'Mikrotik berhasil di tambahkan',
            sessionToken: null
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors.map(item => {
                    return {
                        message: item.message,
                        path: item.path
                    }
                })
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    } finally {
        if (getPackage && getPackage?.['package']?.['slug'] === 'free') {
            await clientMikrotik.close()
        }
    }

}

export const requestNewVpn = async (req, res) => {
    const { port, username, password } = req.body
    try {
        if (!port) {
            return res.status(400).json({
                success: false,
                error: [
                    {
                        path: 'port',
                        message: "Port Wajib di isi"
                    }
                ]
            })
        }

        let newIpAddress = ''
        await VendorMikrotik.build({ port, username, password }).validate();
        let usernameVpn = generateRandomString(6);
        let passwordVpn = generateRandomString(6);

        const getVendor = await Vendor.findOne({
            where: {
                vendorMikrotikId: req.params.id,
                userId: req.userId
            }
        })

        const createUSer = await createUserSecret({
            username: usernameVpn,
            password: passwordVpn,
        })

        if (createUSer.success) {
            newIpAddress = createUSer.data.host
        } else {
            return res.status(400).json({
                success: false,
                message: createUSer.message,
            })
        }

        await VendorRadius.update({
            mikrotikIp: newIpAddress
        }, {
            where: {
                vendorId: getVendor.id
            }
        })

        await VendorMikrotik.update({
            host: encryptData(newIpAddress),
            usernameVpn: encryptData(usernameVpn),
            passwordVpn: encryptData(passwordVpn),
            username: encryptData(username),
            password: encryptData(password),
            ip: "10.100.0.1",
            port: encryptData(port),
            accessType: 'privat'
        }, {
            where: {
                id: getVendor.vendorMikrotikId
            }
        })
        // return 
        return res.json({
            success: true,
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors.map(item => {
                    return {
                        message: item.message,
                        path: item.path
                    }
                })
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}

export const mikrotikConfigUpdate = async (req, res) => {
    let { host, username, password, port = null, isActive, accessType } = req.body
    const mikrotikId = req.params.id
    try {
        let validate = []
        if (!host) {
            validate.push({
                path: 'host',
                message: 'Host / IP wajib di isi'
            })
        }

        if (validate.length > 0) {
            return res.json({
                success: false,
                message: 'Validasi gagal',
                error: validate
            })
        }

        const getPackage = await VendorSubscription.findOne({
            where: {
                userId: req.userId,
            },
            attributes: ['id'],
            include: {
                model: Package,
                attributes: ['name', 'slug'],
            }
        })

        let identity = [
            {
                name: null
            }
        ]

        const getMikrotik = await VendorMikrotik.findByPk(mikrotikId)

        if (accessType == 'public') {
            if (!username || !password) {
                username = decryptData(getMikrotik.username)
                password = decryptData(getMikrotik.password)
            }
            const clientMikrotik = new RouterOSAPI({ host, port, user: username, password });
            await clientMikrotik.connect()
            identity = await clientMikrotik.write('/system/identity/print');
            await clientMikrotik.close()
        }

        let payload = {
            name: identity[0]?.['name'],
            host: encryptData(host),
            port: encryptData(port),
            accessType
        }

        if (accessType == 'privat') {
            const getListSecret = await getListUserSecret();
            let findUsername = getListSecret.find(val => val.username == decryptData(getMikrotik.usernameVpn))
            if (!findUsername) {
                let usernameVpn = generateRandomString(6);
                let passwordVpn = generateRandomString(6);

                const createUSer = await createUserSecret({
                    username: usernameVpn,
                    password: passwordVpn,
                })
                payload['host'] = createUSer.data.host
                payload['usernameVpn'] = encryptData(usernameVpn)
                payload['passwordVpn'] = encryptData(passwordVpn)
            } else {
                payload['host'] = encryptData(findUsername.ip)
                payload['usernameVpn'] = encryptData(findUsername.username)
                payload['passwordVpn'] = encryptData(findUsername.password)
            }
        }

        if (username) {
            payload['username'] = encryptData(username)
        }

        if (password) {
            payload['password'] = encryptData(password)
        }

        // await Vendor.update({
        //     name: payload.name
        // }, {
        //     where: {
        //         vendorMikrotikId: Number(mikrotikId)
        //     }
        // })

        await VendorMikrotik.update(payload, {
            where: {
                id: mikrotikId
            }
        })

        return res.status(201).json({
            success: true,
            message: 'Konfigurasi berhasil di ubah',
        })

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors.map(item => {
                    return {
                        message: item.message,
                        path: item.path
                    }
                })
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}

export const deleteMikrotik = async (req, res) => {
    const id = req.params.id
    try {
        const getMikrotiks = await VendorMikrotik.findOne({
            where: {
                id: id
            }
        })

        await Vendor.destroy({
            where: {
                vendorMikrotikId: getMikrotiks.id
            }
        })

        deleteUserSecret(getMikrotiks.host)

        const getPermission = await UserPermissions.findOne({
            where: {
                userId: req.userId
            }
        })

        if (getPermission.mikrotikAccessList) {
            let listId = getPermission.mikrotikAccessList.split(',').map(item => Number(item))
            listId = listId.filter(val => val != id)

            await UserPermissions.update({
                mikrotikAccessList: listId.length > 0 ? listId.toString() : null
            }, {
                where: {
                    id: getPermission.id
                }
            })
        }

        await VendorMikrotik.destroy({
            where: {
                id: id
            }
        })

        return res.json({
            success: true,
            message: "Config berhasil di hapus"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}

export const testConnectionMikrotik = async (req, res) => {
    const mikrpotikId = req.params.id
    try {
        const getMikrotiks = await VendorMikrotik.findOne({
            where: {
                id: mikrpotikId
            },
            raw: true,
            nest: true
        })

        if (!getMikrotiks) {
            return res.status(404).json({
                success: false,
                message: 'Mikrotik tidak di temukan'
            })
        }
        const getVendor = await Vendor.findOne({
            where : {
                vendorMikrotikId : getMikrotiks.id
            }
        })
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotiks.host),
            port: decryptData(getMikrotiks.port),
            user: decryptData(getMikrotiks.username),
            password: decryptData(getMikrotiks.password),
            logging: true
        });

        await clientMikrotik.connect()
        const identity = await clientMikrotik.write('/system/identity/print');
        const getRouterBoar = await clientMikrotik.write('/system/resource/print')
        const getMapping = await MappingProfile.findAll({
            include: {
                model: VendorPackage,
                where: {
                    type: 'voucher',
                },
                attributes : [],
                required: true
            },
            where: {
                vendorMikrotikId: getMikrotiks.id
            }
        })
        for (let i = 0; i < getMapping.length; i++) {
            const element = getMapping[i];
            if (element && element.profile) {
                try {
                    // await clientMikrotik.connect()
                    const getProfile = await clientMikrotik.write('/ip/hotspot/user/profile/print', [
                        `?name=${element.profile}`
                    ])
                    if (getProfile.length > 0) {
                        let currentOnLogin = getProfile[0]['on-login'] || ""
                        console.log(currentOnLogin,'ini script nya')
                        // 2. Script baru yang ingin ditambahkan
                        const newScript = `/tool fetch url="https://api.wiku.my.id/activate_user/?vendorCode=${getVendor.vendorCode}&username=\$user" http-method=get output=none;`
                        if (!currentOnLogin.includes("https://api.wiku.my.id/activate_user")) {
                            let updatedScript = currentOnLogin.trim()
    
                            if (updatedScript !== "" && !updatedScript.endsWith(";")) {
                                updatedScript += ";"
                            }
    
                            updatedScript += newScript
                            await clientMikrotik.write('/ip/hotspot/user/profile/set', [
                                `=numbers=${getProfile[0]['.id']}`,
                                `=on-login=${updatedScript}`
                            ])
    
                            console.log("Berhasil update script on-login")
                        } else {
                            console.log("Script sudah ada, tidak ditambahkan")
                        }
                    }
                } catch (error) {
                    console.log(error)
                }
            }
            
        }

        await clientMikrotik.close()
        if (identity.length > 0) {
            await VendorMikrotik.update({
                name: identity[0]['name'],
                model: getRouterBoar[0]['board-name']
            }, {
                where: {
                    id: mikrpotikId
                }
            })

            // await Vendor.update({
            //     name: identity[0]['name']
            // }, {
            //     where: {
            //         vendorMikrotikId: Number(mikrpotikId)
            //     }
            // })
            return res.json({
                success: true,
                message: `Koneksi berhasil ke ${identity[0]['name']}`,
                data: {
                    name: identity[0]['name'],
                }
            })
        } else {
            return res.status(400).json({
                success: false,
                message: 'Koneksi gagal, silahkan periksa kembali konfigurasi anda'
            })
        }

    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}


export const chageActive = async (req, res) => {
    const mikrotikId = req.params.id
    try {
        const cekMikrotik = await VendorMikrotik.findOne({
            where: {
                id: mikrotikId
            },
            raw: true,
            nest: true
        })

        const vendors = await Vendor.findOne({
            where: {
                vendorMikrotikId: mikrotikId
            },
            raw: true,
            nest: true
        })


        return res.json({
            success: true,
            message: `${cekMikrotik.name} di aktifkan`,
            sessionToken: vendors.sessionToken,
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const updateHostRemote = async (req, res) => {
    try {
        const id = req.params.id
        let { host, dstPort, remoteAddress = null } = req.body
        if (dstPort == '') {
            dstPort = '6767'
        }

        if (!host.startsWith('http://') && !host.startsWith('https://')) {
            host = `http://${host}`;
        }

        await VendorMikrotik.update({
            host_remote_router: host,
            dstPort: dstPort
        }, {
            where: { id }
        })

        const getMikrotikConfig = await VendorMikrotik.findOne({
            where: { id }
        })

        if (getMikrotikConfig) {
            const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotikConfig.host),
                port: decryptData(getMikrotikConfig.port),
                user: decryptData(getMikrotikConfig.username),
                password: decryptData(getMikrotikConfig.password),
                logging: true
            });
            await clientMikrotik.connect()
            await ensureNatExists(clientMikrotik, dstPort, remoteAddress)
            await clientMikrotik.close()
            // return res.json(getList)
        }

        return res.json({
            success: true,
            message: "Data berhasil di perbarui.",
            remoteUrl: host
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}



const ensureNatExists = async (clientMikrotik, dstPort, address) => {
    try {
        const existing = await clientMikrotik.write('/ip/firewall/nat/print', [
            `?dst-port=${dstPort}`,
            '?chain=dstnat',
        ])

        if (existing.length > 0) {
            console.log('NAT sudah ada.')
            console.log(existing)
            return existing[0]
        }

        await clientMikrotik.write('/ip/firewall/nat/add', [
            '=chain=dstnat',
            `=action=dst-nat`,
            `=protocol=tcp`,
            `=dst-port=${dstPort}`,
            `=to-addresses=${address}`,
            `=to-ports=80`,
        ])

        return true
    } catch (err) {
        console.error('Gagal memastikan NAT:', err)
        return err
    }
}





