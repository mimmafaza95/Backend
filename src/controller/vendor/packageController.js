import { Op } from "sequelize"
import VendorPackage from "../../models/VendorPackage.js"
import * as Sentry from "@sentry/node";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import AccountList from "../../models/AccountList.js";
import { RouterOSAPI } from 'node-routeros';
import { decryptData } from "../../helper/HelperAll.js";

export const getPackageList = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = '',
            type = null,
            typePackage = null,
            mikrotikId = null
        } = req.query


        let whereCondition = {}

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })


        if (search) {
            whereCondition = {
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    profile: {
                        [Op.like]: `%${search}%`
                    },
                    price: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        whereCondition['companyInformationId'] = getCompany.id

        if (type) {
            whereCondition['packageType'] = {
                [Op.in]: type.split(',')
            }
        }

        if (typePackage) {
            whereCondition['type'] = typePackage
        }

        let allWhere = {
            where: whereCondition,
            order: [['createdAt', 'DESC']],
            include: [
                {
                    model: MappingProfile,
                    required: false,
                }
            ]
        }

        if (page) {
            allWhere['limit'] = Number(pageSize)
            allWhere['offset'] = (Number(page) - 1) * Number(pageSize)
        }
        const count = await VendorPackage.count({
            where: whereCondition
        })
        const paket = await VendorPackage.findAll(allWhere)

        return res.json({
            success: true,
            data: {
                count,
                rows: paket
            },
            companyId: getCompany.id
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(401).json({
            success: false,
            message: error.toString()
        })
    }
}


export const createPackage = async (req, res) => {
    try {
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })
        const { name, packageType, price, type, mappingProfile } = req.body

        const getData = await VendorPackage.findOne({
            where: {
                name: req.body.name,
                packageType,
                companyInformationId: getCompany.id
            }
        })

        if (getData) {
            return res.json({
                success: false,
                message: "profile sudah terdaftar sebelumnya."
            })
        }

        if(mappingProfile.length == 0){
            return res.json({
                success: false,
                message: "mapping profile wajib di isi setidak nya 1 profile."
            })
        }

        const savePackage = await VendorPackage.create({
            name,
            packageType,
            price,
            type,
            companyInformationId: getCompany.id
        })

        await MappingProfile.bulkCreate(mappingProfile.map(item => {
            return {
                vendorPackageId: savePackage.id,
                profile: item.profile,
                profileId: item.profileId,
                vendorMikrotikId: item.vendorMikrotikId
            }
        }))

        return res.status(201).json({
            success: true,
            message: "Paket berhasil di buat"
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

export const updatePackage = async (req, res) => {
    let isRess = false
    try {
        // return res.json(req.body)
        const { name, packageType, price, type, mappingProfile } = req.body
        const getPackage = await VendorPackage.findByPk(req.params.id)
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })
        
        const getOne = await VendorPackage.findOne({
            where: {
                name: req.body.name,
                packageType,
                companyInformationId: getCompany.id,
                id: {
                    [Op.not]: getPackage.id
                }
            }
        })

        if (getOne) {
            return res.json({
                success: false,
                message: "Nama paket sudah terdaftar sebelumnya."
            })
        }

        if(mappingProfile.length == 0){
            return res.json({
                success: false,
                message: "mapping profile wajib di isi setidak nya 1 profile."
            })
        }

        await VendorPackage.update({
            name,
            packageType,
            price,
            type
        }, {
            where: {
                id: req.params.id
            }
        })

        await MappingProfile.destroy({
            where: {
                vendorPackageId: req.params.id
            }
        })

        res.status(201).json({
            success: true,
            message: "Paket berhasil di ubah"
        })
        isRess = true

        if (packageType != 'static') {
            await MappingProfile.bulkCreate(mappingProfile.map(item => {
                return {
                    vendorPackageId: req.params.id,
                    profile: item.profile,
                    profileId: item.profileId,
                    vendorMikrotikId: item.vendorMikrotikId
                }
            }).filter(val => val.profile != ""))

            for (let i = 0; i < mappingProfile.length; i++) {
                const element = mappingProfile[i];
                console.log(element, 'ini element')
                const getMikrotik = await VendorMikrotik.findOne({
                    where: {
                        id: element.vendorMikrotikId
                    }
                })

                if (element.profile) {
                    const clientMikrotik = new RouterOSAPI({
                        host: decryptData(getMikrotik.host),
                        port: decryptData(getMikrotik.port),
                        user: decryptData(getMikrotik.username),
                        password: decryptData(getMikrotik.password),
                        logging: true
                    });

                    const getAllMember = await Member.findAll({
                        where: {
                            vendorPackageId: req.params.id
                        },
                        include: {
                            model: Vendor,
                            required: true,
                            where: {
                                vendorMikrotikId: getMikrotik.id
                            }
                        }
                    })

                    await clientMikrotik.connect()
                    for (let k = 0; k < getAllMember.length; k++) {
                        const item = getAllMember[k];
                        try {
                            if (item.profile != element.profile) {
                                if (item.memberType == 'hotspot') {
                                    await clientMikrotik.write('/ip/hotspot/user/set', [
                                        `=numbers=${item.hotspotId}`,
                                        `=profile=${element.profile}`
                                    ])
                                }
                                if (item.memberType == 'ppoe') {
                                    await clientMikrotik.write('/ppp/secret/set', [
                                        `=numbers=${item.hotspotId}`,
                                        `=profile=${element.profile}`
                                    ])
                                }
                                console.log('ini dia masuk update ', element.profile)
                            }
                        } catch (error) {
                            console.log(error)
                        }
                    }
                    await clientMikrotik.close()
                }
            }
        }

        if (getPackage) {
            const getAllMember = await Member.findAll({
                where: {
                    vendorPackageId: getPackage.id,
                    price: Number(getPackage.price)
                },
                attributes: ['id', 'vendorId', 'price'],
                include: {
                    required: true,
                    model: Vendor,
                    attributes: ['vendorMikrotikId']
                }
            })

            for (let i = 0; i < getAllMember.length; i++) {
                const element = getAllMember[i];
                if (element.vendor?.vendorMikrotikId) {
                    let findProfile = mappingProfile.find(val => val.vendorMikrotikId == element.vendor?.vendorMikrotikId)
                    if (findProfile && Number(getPackage.price) == Number(req.body.price)) {
                        await Member.update({
                            price: req.body.price,
                            profile: findProfile.profile
                        }, {
                            where: {
                                id: element.id
                            }
                        })
                        await AccountList.update({
                            profile: findProfile.profile
                        }, {
                            where: {
                                memberId: element.id
                            }
                        })
                    } else {
                        await Member.update({
                            profile: findProfile?.profile
                        }, {
                            where: {
                                id: element.id
                            }
                        })

                        await AccountList.update({
                            profile: findProfile?.profile
                        }, {
                            where: {
                                memberId: element.id
                            }
                        })
                    }
                }
            }
        }
    } catch (error) {
        console.log(error)
        if (!isRess) {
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
}

export const deletePackage = async (req, res) => {
    try {
        const packageId = req.params.id
        await VendorPackage.destroy({
            where: {
                id: packageId
            }
        })

        return res.json({
            success: true,
            message: 'Data berhasil di hapus'
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}


export const getAllMappingProfile = async (req, res) => {
    try {
        const getMapping = await MappingProfile.findAll({
            include: {
                model: VendorMikrotik,
                where: {
                    userId: req.userId
                },
                attributes: ['id', 'name', 'model']
            }
        })

        return res.json({
            success: true,
            data: getMapping
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}