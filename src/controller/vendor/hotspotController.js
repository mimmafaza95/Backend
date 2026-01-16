import { RouterOSAPI } from 'node-routeros';
import VendorMikrotik from '../../models/VendorMikrotik.js';
import * as Sentry from "@sentry/node";
import { decryptData, paramsLogins, getDaysFromUptime } from '../../helper/HelperAll.js';
import Member from '../../models/Member.js';
import Vendor from '../../models/Vendor.js';
import MappingProfile from '../../models/MappingProfile.js';
import VendorPackage from '../../models/VendorPackage.js';
import CompanyInformation from '../../models/CompanyInformation.js';
import AccountList from '../../models/AccountList.js';
import { Op } from 'sequelize';


export const getListUSer = async (req, res) => {
    if (req.query.mikrotikId) {
        const getMikrotikConfig = await VendorMikrotik.findOne({
            where: {
                id: Number(req.query.mikrotikId)
            },
            raw: true,
            nest: true
        })

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        const getPackage = await VendorPackage.findOne({
            where: {
                packageType: req.query.type,
                companyInformationId: getCompany.id
            }
        })

        let { profile = null, type, vendorPackageId = null } = req.query

        if (getMikrotikConfig && getPackage) {
            const getVendor = await Vendor.findOne({
                where: {
                    vendorMikrotikId: getMikrotikConfig.id
                }
            })
            // return res.json(paramsLogins(getMikrotikConfig))
            const clientMikrotik = new RouterOSAPI(paramsLogins(getMikrotikConfig));
            // return res.json(clientMikrotik)
            if (vendorPackageId) {
                const getMappingProfile = await MappingProfile.findOne({
                    where: {
                        vendorPackageId: vendorPackageId,
                        vendorMikrotikId: getMikrotikConfig.id
                    }
                })

                if (getMappingProfile) {
                    profile = getMappingProfile.profile
                }
            }

            try {
                let filterProfile = []
                if (profile) {
                    filterProfile.push(`?profile=${profile}`)
                }

                let users = []
                await clientMikrotik.connect();

                if (type === 'hotspot') {
                    try {
                        users = await clientMikrotik.write('/ip/hotspot/user/print', filterProfile);
                    } catch (error) {
                        users = []
                    }
                }

                if (type === 'ppoe') {
                    try {
                        users = await clientMikrotik.write('/ppp/secret/print', filterProfile);
                    } catch (error) {
                        users = []
                    }
                }

                if (type === 'static') {
                    try {
                        let getList = await clientMikrotik.write('/ip/arp/print', filterProfile);
                        users = getList.map(item => {
                            return {
                                name: item.address,
                                profile: null,
                                password: '1234',
                                ['.id']: null
                            }
                        })
                    } catch (error) {
                        users = []
                    }
                }
                return res.json({
                    success: true,
                    data: users.map(item => {
                        return { ...item, ...{ vendorId: getVendor.id, vendorMikrotikId: getMikrotikConfig.id } }
                    })
                })
            } catch (error) {
                console.log(error)
                Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
                return res.json({
                    success: false,
                    data: {
                        rows: [],
                        count: 0
                    },
                    message: error.toString()
                })
            } finally {
                if (clientMikrotik) {
                    await clientMikrotik.close();
                }
            }
        } else {
            return res.json({
                success: false,
                data: {
                    rows: [],
                    count: 0
                },
                message: "Konfigurasi router belum di tambahkan"
            })
        }
    } else {
        return res.json({
            success: false,
            data: {
                rows: [],
                count: 0
            },
            message: "Something went wrong"
        })
    }
}

export const getListProfile = async (req, res) => {
    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: Number(req.query.mikrotikId)
        }
    })

    const type = req.query.type
    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            let profile = null
            await clientMikrotik.connect();
            if (type === 'ppoe') {
                profile = await clientMikrotik.write('/ppp/profile/print');
            } else {
                profile = await clientMikrotik.write('/ip/hotspot/user/profile/print');
            }
            await clientMikrotik.close()
            return res.json({
                success: true,
                data: profile
            })
        } catch (error) {
            console.log(error)
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                data: [],
                message: error.toString()
            })
        }
    } else {
        return res.json({
            success: false,
            data: [],
            message: "Konfigurasi router belum di tambahkan"
        })
    }
}



export const createUser = async (req, res) => {
    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: Number(req.mikrotikId)
        }
    })
    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            const reqeustData = req.body
            await clientMikrotik.connect();

            for (let i = 0; i < reqeustData.length; i++) {
                const { username, password, profile } = reqeustData[i]
                await new Promise(resolve => setTimeout(resolve, 300))
                await clientMikrotik.write('/ip/hotspot/user/add', [
                    `=name=${username}`,
                    `=password=${password}`,
                    `=profile=${profile}`
                ]);
            }

            return res.json({
                success: true,
                message: 'Successfully to add data',
            })
        } catch (error) {
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            await clientMikrotik.close();
            return res.json({
                success: false,
                data: {
                    rows: [],
                    count: 0
                },
                message: error.toString()
            })
        } finally {
            await clientMikrotik.close();
        }
    } else {
        return res.json({
            success: false,
            data: {
                rows: [],
                count: 0
            },
            message: "Konfigurasi router belum di tambahkan"
        })
    }
}


export const updateUser = async (req, res) => {
    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: Number(req.mikrotikId)
        }
    })
    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            const { id } = req.query
            const { username, password, profile = null } = req.body
            await clientMikrotik.connect();
            let dataUpdate = [
                `=numbers=${id}`,
                `=name=${username}`,
                `=password=${password}`
            ]
            if (profile) {
                dataUpdate.push(`=profile=${profile}`)
            }
            // return res.json(dataUpdate)
            await clientMikrotik.write('/ip/hotspot/user/set', dataUpdate);

            return res.json({
                success: true,
                message: 'Successfully up to date',
            })
        } catch (error) {
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            await clientMikrotik.close();
            return res.json({
                success: false,
                data: {
                    rows: [],
                    count: 0
                },
                message: error.toString()
            })
        } finally {
            await clientMikrotik.close();
        }
    } else {
        return res.json({
            success: false,
            data: {
                rows: [],
                count: 0
            },
            message: "Konfigurasi router belum di tambahkan"
        })
    }
}

export const deleteUser = async (req, res) => {
    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: Number(req.mikrotikId)
        }
    })

    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            const { id } = req.params
            await clientMikrotik.connect();
            let dataUpdate = [
                `=numbers=${id}`,
            ]

            await clientMikrotik.write('/ip/hotspot/user/remove', dataUpdate);

            return res.json({
                success: true,
                message: 'User berhasil di hapus',
            })
        } catch (error) {
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            await clientMikrotik.close();
            return res.json({
                success: false,
                data: {
                    rows: [],
                    count: 0
                },
                message: error.toString()
            })
        } finally {
            await clientMikrotik.close();
        }
    } else {
        return res.json({
            success: false,
            data: {
                rows: [],
                count: 0
            },
            message: "Konfigurasi router belum di tambahkan"
        })
    }
}

export const getServerProfile = async (req, res) => {
    try {
        const getMikrotikConfig = await VendorMikrotik.findOne({
            where: {
                id: Number(req.query.mikrotikId)
            }
        })
        if (getMikrotikConfig) {
            const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotikConfig.host),
                port: decryptData(getMikrotikConfig.port),
                user: decryptData(getMikrotikConfig.username),
                password: decryptData(getMikrotikConfig.password),
                logging: true
            });
            try {
                await clientMikrotik.connect()
                const getServer = await clientMikrotik.write('/ip/hotspot/print')
                await clientMikrotik.close();
                return res.json({
                    success: true,
                    data: getServer
                })
            } catch (error) {
                console.log(error)
                Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
                return res.json({
                    success: false,
                    data: {
                        rows: [],
                        count: 0
                    },
                    message: error.toString()
                })
            }
        } else {
            return res.json({
                success: false,
                data: {
                    rows: [],
                    count: 0
                },
                message: "Konfigurasi router belum di tambahkan"
            })
        }
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const getUserOnline = async (req, res) => {
    const getMember = await Member.findOne({
        where: {
            id: Number(req.params.id)
        },
        raw: true,
        nest: true
    })

    const getMikrotikConfig = await VendorMikrotik.findOne({
        include: {
            model: Vendor,
            where: {
                id: getMember.vendorId,
                status: 1
            },
            attributes: ['id'],
            required: true
        },
        raw: true,
        nest: true
    })
    // return res.json(decryptData(getMikrotikConfig.username))
    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            if (getMember) {
                await clientMikrotik.connect();
                if (getMember.memberType === 'hotspot') {
                    let getOnline = await clientMikrotik.write('/ip/hotspot/active/print', ['?user=' + getMember.username]);
                    for (let i = 0; i < getOnline.length; i++) {
                        const getLeases = await clientMikrotik.write('/ip/dhcp-server/lease/print', ['?mac-address=' + getOnline[i]['mac-address']])
                        getOnline[i]['device'] = getLeases.length > 0 ? getLeases[0] : null
                    }
                    // return res.json(getLeases)
                    return res.json({
                        success: true,
                        total: getOnline.length,
                        data: getOnline.map(item => {
                            return {
                                id: item['.id'],
                                upTime: item['uptime'],
                                upTimeView: getDaysFromUptime(item['uptime']),
                                bytesIn: item['bytes-in'],
                                bytesOut: item['bytes-out'],
                                deviceName: item.device?.['host-name'] ?? null
                            }
                        }),
                    })
                }
            } else {
                return res.json({
                    success: false,
                    message: "Akun tidak di temukan"
                })
            }
        } catch (error) {
            console.log(error)
            await clientMikrotik.close()
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                message: error.toString()
            })
        } finally {
            await clientMikrotik.close()
        }
    } else {
        return res.json({
            success: false,
            message: "Server tidak di temukan"
        })
    }
}


export const getHotspotActiveList = async (req, res) => {
    try {
        const { id } = req.params
        const userId = req.userId
        const getMikrotikConfig = await VendorMikrotik.findOne({
            where: {
                id: Number(id),
                userId: req.userId
            },
            include: {
                model: Vendor
            }
        })

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        const getProfileVoucher = await VendorPackage.findOne({
            where: {
                companyInformationId: getCompany.id,
                packageType: 'hotspot'
            }
        })

        if (getProfileVoucher) {
            const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotikConfig.host),
                port: decryptData(getMikrotikConfig.port),
                user: decryptData(getMikrotikConfig.username),
                password: decryptData(getMikrotikConfig.password),
                logging: true
            });

            await clientMikrotik.connect()
            const getHotspot = await clientMikrotik.write('/ip/hotspot/active/print')
            const getAccountList = await AccountList.findAll({
                where: {
                    vendorId: getMikrotikConfig.vendor.id,
                    username : {
                        [Op.in] : getHotspot.map(item => item.user)
                    }
                }
            })
            
            await clientMikrotik.close();

            return res.json({
                success: true,
                data: getHotspot.map(item => {
                    return { ...item, ...{ vendorId: getMikrotikConfig.vendor.id, vendorMikrotikId: getMikrotikConfig.id } }
                }),
                accountList : getAccountList.map(item => {
                    return {
                        ...item,
                        type : 'radius',
                        vendorId: getMikrotikConfig.vendor.id,
                        vendorMikrotikId: getMikrotikConfig.id
                    }
                }),
            })
        } else {
            return res.json({
                success: false,
                message: 'Anda belum memiliki paket hotspot',
                data: [],
                accountList : []
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
            data: []
        })
    }
}


export const deletUserOnline = async (req, res) => {
    const getMember = await Member.findByPk(req.body.memberId, {
        include: {
            model: Vendor
        }
    })
    const getMikrotikConfig = await VendorMikrotik.findOne({
        include: {
            model: Vendor,
            where: {
                id: getMember.vendor.id,
                status: 1
            },
            attributes: ['id'],
            required: true
        },
        raw: true,
        nest: true
    });
    if (getMikrotikConfig) {
        const hotspotId = req.params.id
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            // return res.json(hotspotId)
            await clientMikrotik.connect();
            await clientMikrotik.write('/ip/hotspot/active/remove', [`=.id=${hotspotId}`]);
            return res.json({
                success: true,
                message: "Akun berhasil di hapus",
            })
        } catch (error) {
            console.log(error)
            await clientMikrotik.close()
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                message: "Server bermasalah"
            })
        } finally {
            await clientMikrotik.close()
        }
    } else {
        return res.json({
            success: false,
            message: "Server tidak di temukan"
        })
    }
}


