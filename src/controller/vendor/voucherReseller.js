import * as Sentry from "@sentry/node";
import { Op, Sequelize } from "sequelize";
import VoucherGenerator from "../../models/VoucherGenerator.js";
import { RouterOSAPI } from 'node-routeros';
import { decryptData, generateRandomNumber, generateVoucherReseller, setExpiresDatePlif , formatUptime} from "../../helper/HelperAll.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import AccountList from "../../models/AccountList.js";
import Users from "../../models/Users.js";
import Hashids from 'hashids';
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import axios from "axios";
import dotenv from "dotenv";
import qs from "qs";
import { DateTime } from "luxon";
import VendorPackage from "../../models/VendorPackage.js";

dotenv.config();

export const voucherGroupList = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
            field = null
        } = req.query

        let whereCondition = {
            where: {},
            include: [{
                model: Users,
                as: 'reseller',
                attributes: ['id', 'name', 'email']
            }, {
                model: Users,
                as: 'user',
                attributes: ['id', 'name', 'email'],
            }, {
                model: Vendor,
                where: {
                    userId: req.userId
                }
            }],
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
        }

        if (search) {
            whereCondition['where'] = {
                [Op.or]: {
                    ticketCode: {
                        [Op.like]: `%${search}%`
                    },
                    '$user.name$': {
                        [Op.like]: `%${search}%`
                    }
                }
            }
        }

        if (field) {
            whereCondition['attributes'] = field.split(',')
        }

        let dataGroup = await VoucherGenerator.findAndCountAll(whereCondition)
        for (let i = 0; i < dataGroup.rows.length; i++) {
            const history = await HistoryPayment.findOne({
                where: {
                    paymentType: 'generate_voucher_reseller',
                    referenceId: dataGroup.rows[i].id
                }
            })
            dataGroup.rows[i]['paymentUrl'] = null
            dataGroup.rows[i].dataValues['adminFee'] = null
            if (history) {
                dataGroup.rows[i].dataValues['paymentUrl'] = history.paymentUrl
                dataGroup.rows[i].dataValues['adminFee'] = history.adminFee
            }
        }
        return res.json({
            success: true,
            data: dataGroup
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const generateVoucher = async (req, res) => {
    const { voucherLength, voucherAmount, profile, combination, price, prefixName, isPassword, userId, useRadius, duration, mikrotikList, voucherDescription, resellerPrice, totalPrice = 0, lockMacAddress, limitUptime } = req.body
    let validateData = []
    try {
        // return res.json(req.body)
        let getUser = null
        if (userId) {
            getUser = await Users.findOne({
                where: {
                    id: userId
                },
                raw: true,
                nest: true
            });
        }
        if (userId) {
            if (totalPrice < 5000) {
                return res.json({
                    success: false,
                    message: "Total Harga reseller tidak bolah kurang dari 5.000"
                })
            }

            if (parseFloat(resellerPrice) >= price) {
                return res.json({
                    success: false,
                    message: "Harga jual tidak boleh lebih dari harga reseller"
                })
            }

        }

        // return res.json(req.body)
        await VoucherGenerator.build({ voucherLength, voucherAmount, profile, combination, isPassword, duration, voucherDescription, mikrotikList: mikrotikList.toString() }).validate()
        const ticketCode = generateRandomNumber()

        const getVendorMikrotik = await VendorMikrotik.findByPk(mikrotikList)

        const getVendor = await Vendor.findOne({
            where: {
                userId: req.userId,
                vendorMikrotikId: getVendorMikrotik ? getVendorMikrotik.id : 0
            }
        })
        const create = await VoucherGenerator.create({
            ticketCode: ticketCode,
            userId: req.userId,
            resellerId: userId == '' || !userId ? null : userId,
            combination,
            voucherAmount,
            profile,
            duration,
            voucherDescription,
            resellerPrice: resellerPrice || 0,
            lockMacAddress,
            status: 'PENDING',
            limitUptime : formatUptime(limitUptime),
            statusGenerate: 0,
            voucherLength,
            price: price,
            totalPrice,
            prefix: prefixName,
            isPassword,
            mikrotikList: mikrotikList.toString(),
            useRadius: useRadius,
            vendorId: getVendor.id
        });

        if (getUser) {
            let adminFee = totalPrice * (6 / 100)
            const invoiceId = `TICKET-${ticketCode}`
            const generatePayment = await HistoryPayment.create({
                invoiceId: invoiceId,
                title: "Voucher Reseller",
                name: getUser.name,
                status: 'PENDING',
                paymentType: 'generate_voucher_reseller',
                paymentMethod: null,
                amount: totalPrice,
                totalAmount: totalPrice,
                adminFee: adminFee,
                referenceId: create.id,
                userId: getUser ? getUser.id : req.userId,
                vendorId: getVendor.id
            })
            await generatePaymentFlip(generatePayment, getUser)
        }

        res.json({
            success: true,
            message: "Data berhasil di buat"
        })


        for (let i = 0; i < voucherAmount; i++) {
            try {
                await new Promise((resolve) => setTimeout(resolve, 200))
                let accountData = {
                    username: generateVoucherReseller(voucherLength, Number(combination), prefixName),
                    profile: profile,
                    voucherGeneratorId: create.id,
                    durationView: '',
                    status: 0,
                    accountType: 'voucher',
                    vendorId: getVendor.id.toString(),
                }
                await new Promise((resolve) => setTimeout(resolve, 100))
                if (isPassword) {
                    accountData['password'] = generateVoucherReseller(voucherLength, Number(combination), prefixName)
                }else{
                    accountData['password'] = accountData['username']
                }
                await AccountList.create(accountData);
            } catch (error) {

            }
        }

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            validateData = validateData.concat(error.errors.map(item => {
                return {
                    message: item.message,
                    path: item.path
                }
            }))
        }
        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: error['name'] ?? '',
                error: validateData
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }

}


export const voucherListData = async (req, res) => {
    const hashids = new Hashids('wikuHash', 6)
    const generatorId = hashids.decode(req.params.id)
    const {
        page = null,
        pageSize = null,
        search = null,
        status = null
    } = req.query

    try {
        // return res.json(generatorId[0])
        if (generatorId) {
            const getGroup = await VoucherGenerator.findOne({
                where: {
                    id: generatorId[0]
                }
            })
            let list = []
            let whereCondition = {
                where: {
                    voucherGeneratorId: generatorId[0]
                }
            }

            if (search) {
                whereCondition.where = {
                    voucherGeneratorId: generatorId[0],
                    [Op.or]: {
                        username: {
                            [Op.like]: `%${search}%`
                        },
                        password: {
                            [Op.like]: `%${search}%`
                        },
                    }
                }
            }

            if (status != null && status != '') {
                whereCondition.where['status'] = status
            }

            if (page != null) {
                whereCondition['limit'] = Number(pageSize)
                whereCondition['offset'] = (Number(page) - 1) * Number(pageSize)
            }

            list = await AccountList.findAndCountAll(whereCondition)

            return res.json({
                success: true,
                data: list,
                group: getGroup
            })
        } else {
            return res.json({
                success: false,
                message: "Data tidak di temukan"
            })
        }

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const deleteVoucher = async (req, res) => {
    const voucerdId = req.params.id
    try {
        const getVoucher = await AccountList.findOne({
            where: {
                id: voucerdId
            }
        })

        const getVendor = await Vendor.findOne({
            where: {
                id: Number(getVoucher.vendorId)
            }
        })

        const getMikrotikConfig = await VendorMikrotik.findOne({
            where: {
                id: getVendor.vendorMikrotikId ?? 0
            },
            raw: true,
            nest: true
        })

        // return res.json(getMikrotikConfig)
        let response = null


        if (getVoucher) {
            const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotikConfig.host),
                port: decryptData(getMikrotikConfig.port),
                user: decryptData(getMikrotikConfig.username),
                password: decryptData(getMikrotikConfig.password),
                logging: true
            });
            await clientMikrotik.connect()
            response = await clientMikrotik.write('/ip/hotspot/user/print', [
                `?name=${getVoucher.username}`
            ])

            if (response.length > 0) {
                await clientMikrotik.write('/ip/hotspot/user/remove', [
                    `=numbers=${response[0]?.['.id']}`
                ])
            }
            await AccountList.destroy({
                where: {
                    id: voucerdId
                }
            })

            const countVoucher = await AccountList.count({
                where: {
                    voucherGeneratorId: getVoucher.voucherGeneratorId
                }
            })
            await VoucherGenerator.update({
                voucherAmount: countVoucher ?? 0
            }, {
                where: {
                    id: getVoucher.voucherGeneratorId
                }
            })
            await clientMikrotik.close()

            return res.json({
                success: true,
                message: 'Voucher berhasil di hapus',
                response: response
            })
        } else {
            return res.json({
                success: false,
                message: 'Voucher tidak di temukan'
            })
        }


    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const saveToMikrotik = async (req, res) => {
    const groupId = req.params.id
    let iseRess = true
    const { fromType = 'html' } = req.query
    try {
        const voucherGroup = await VoucherGenerator.findByPk(groupId)
        // return res.json(voucherGroup)
        if (voucherGroup) {
            const getMikrotikConfig = await VendorMikrotik.findAll({
                where: {
                    id: {
                        [Op.in]: voucherGroup.mikrotikList.split(',').map(item => Number(item))
                    }
                },
                raw: true,
                nest: true
            })

            let resellers
            if (voucherGroup.resellerId) {
                resellers = await Users.findOne({
                    where: {
                        id: voucherGroup.resellerId
                    }
                })
            }

            const getUsersList = await AccountList.findAll({
                where: {
                    voucherGeneratorId: groupId
                },
                raw: true,
                nest: true
            })

            await VoucherGenerator.update({
                statusGenerate: 1
            }, {
                where: {
                    id: groupId
                }
            })

            if (fromType == 'html') {
                res.json({
                    success: true,
                    message: "Voucher sedang di proses"
                })

                iseRess = false
            }

            for (let i = 0; i < getMikrotikConfig.length; i++) {
                await new Promise(resolve => setTimeout(resolve, 1000))
                const clientMikrotik = new RouterOSAPI({
                    host: decryptData(getMikrotikConfig[i].host),
                    port: decryptData(getMikrotikConfig[i].port),
                    user: decryptData(getMikrotikConfig[i].username),
                    password: decryptData(getMikrotikConfig[i].password),
                    logging: true
                });
                try {
                    await clientMikrotik.connect();
                    for (let v = 0; v < getUsersList.length; v++) {
                        await new Promise(resolve => setTimeout(resolve, 600))
                        let dataCreate = [
                            `=name=${getUsersList[v].username}`,
                            `=profile=${getUsersList[v].profile}`,
                        ]

                        if(voucherGroup?.limitUptime){
                            dataCreate.push(`=limit-uptime=${voucherGroup?.limitUptime}`);
                        }

                        if (voucherGroup.isPassword) {
                            dataCreate = dataCreate.concat([`=password=${getUsersList[v].password}`])
                        } else {
                            dataCreate = dataCreate.concat([`=password=${getUsersList[v].username}`])
                        }
                        await clientMikrotik.write('/ip/hotspot/user/add', dataCreate);
                    }
                } catch (error) {
                    console.log(error)
                } finally {
                    await clientMikrotik.close();
                    await VoucherGenerator.update({
                        statusGenerate: 2
                    }, {
                        where: {
                            id: groupId
                        }
                    })
                }
            }
        }

        if (fromType != 'html') {
            return {
                success: true
            }
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (iseRess && fromType == 'html') {
            return res.json({
                success: false,
                message: error.toString()
            })
        }
    }
}


export const deleteVoucherGroup = async (req, res) => {
    const voucherId = req.params.id
    try {
        await VoucherGenerator.destroy({
            where: {
                id: voucherId,
                userId: req.userId
            }
        })

        return res.json({
            success: true,
            message: "Data berhasil di hapus"
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const resellerTransactionsList = async (req, res) => {
    try {
        const {
            search = '',
            page = null,
            pageSize = 10,
            status = null,
            date = null,
            mikrotikId = null
        } = req.query

        const getReseller = await Users.findAll({
            where: {
                role: 'reseller',
                userId: req.userId
            },
            raw: true,
            nest: true
        })

        let whereVendor = {
            userId: req.userId
        }

        if (mikrotikId) {
            whereVendor['vendorMikrotikId'] = mikrotikId
        }

        const getVendor = await Vendor.findAll({
            where: whereVendor,
            attributes: ['id']
        })

        // return res.json(getReseller)
        let resellerIds = getReseller?.length ? getReseller.map(item => item.id) : [];
        resellerIds = resellerIds.concat([Number(req.userId)])
        let whereCondition = {
            vendorId: {
                [Op.in]: getVendor.map(item => item.id)
            },
            paymentType: {
                [Op.in]: ['generate_voucher_reseller', 'purchase_voucher_generator']
            },
            userId: {
                [Op.in]: resellerIds
            }
        }

        if (search) {
            whereCondition = {
                paymentType: {
                    [Op.in]: ['generate_voucher_reseller', 'purchase_voucher_generator']
                },
                userId: {
                    [Op.in]: resellerIds
                },
                [Op.or]: {
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    },
                    title: {
                        [Op.like]: `%${search}%`
                    },
                    paymentMethod: {
                        [Op.like]: `%${search}%`
                    },
                    amount: {
                        [Op.like]: `%${search}%`
                    },
                    payload: {
                        [Op.like]: `%${search}%`
                    },
                    '$user.name$': {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        if (status) {
            whereCondition['status'] = status
        }

        const history = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            include: {
                model: Users,
                attributes: ['id', 'name', 'email', 'imageProfile'],
                required: false
            },
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize)
        });

        return res.json({
            success: true,
            data: history
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const detailInvoice = async (req, res) => {
    const { invoiceId } = req.params
    try {
        let allWhere = {
            where: {
                invoiceId: invoiceId
            },
            include: {
                model: Users,
                attributes: ['id', 'name', 'email', 'imageProfile'],
                required: false
            },
        }

        let detailTrans = await HistoryPayment.findOne(allWhere)
        return res.json({
            success: true,
            data: detailTrans
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const getBalanceVoucher = async (req, res) => {
    try {
        const { type, startDate, endDate } = req.query;
        const now = DateTime.now();
        const currentYear = now.year;
        const currentMonth = now.month;

        const getReseller = await Users.findAll({
            where: {
                role: 'reseller',
                userId: req.userId
            },
            raw: true,
            nest: true
        });

        const getVendor = await Vendor.findAll({
            where: {
                userId: req.userId,
            },
            attributes: ['id']
        })

        // Ambil daftar reseller ID
        let resellerIds = getReseller?.length ? getReseller.map(item => item.id) : [];
        resellerIds = resellerIds.concat([Number(req.userId)]);

        // Inisialisasi kondisi default
        let whereCondition = {
            status: 'SUCCESS',
            paymentType: {
                [Op.in]: ['generate_voucher_reseller', 'purchase_voucher_generator']
            },
            userId: {
                [Op.in]: resellerIds
            },
        };

        // Tambahkan kondisi waktu berdasarkan type
        if (type === 'daily') {
            whereCondition[Op.and] = [
                Sequelize.where(Sequelize.fn('YEAR', Sequelize.col('createdAt')), currentYear),
                Sequelize.where(Sequelize.fn('MONTH', Sequelize.col('createdAt')), currentMonth),
                Sequelize.where(Sequelize.fn('DAY', Sequelize.col('createdAt')), now.day),
            ];
        } else if (type === 'weekly') {
            const startOfWeek = now.startOf('week').toISO(); // Awal minggu
            const endOfWeek = now.endOf('week').toISO(); // Akhir minggu
            whereCondition.createdAt = {
                [Op.between]: [startOfWeek, endOfWeek],
            };
        } else if (type === 'monthly') {
            whereCondition[Op.and] = [
                Sequelize.where(Sequelize.fn('YEAR', Sequelize.col('createdAt')), currentYear),
                Sequelize.where(Sequelize.fn('MONTH', Sequelize.col('createdAt')), currentMonth),
            ];
        } else if (type === 'select_month' && startDate && endDate) {
            const start = DateTime.fromISO(startDate).toISO();
            const end = DateTime.fromISO(endDate).toISO();
            whereCondition.createdAt = {
                [Op.between]: [start, end],
            };
        } else {
            return res.status(400).json({
                success: false,
                message: 'Invalid type or missing parameters'
            });
        }


        let income = await HistoryPayment.sum('amount', {
            where: whereCondition,

        });

        return res.json({
            success: true,
            income: income ?? 0
        });

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const getIncomeReseller = async (req, res) => {
    try {
        const { type, startDate, endDate, selectedResellerId } = req.query;
        const now = DateTime.now();
        const currentYear = now.year;
        const currentMonth = now.month;

        const getReseller = await Users.findAll({
            where: {
                role: 'reseller',
                userId: req.userId
            },
            raw: true,
            nest: true
        });

        // Ambil daftar reseller ID
        let resellerIds = getReseller?.length ? getReseller.map(item => item.id) : [];

        // Inisialisasi kondisi default
        let whereCondition = {
            status: 'SUCCESS',
            paymentType: {
                [Op.in]: ['purchase_voucher_generator']
            },
            vendorId: req.vendorId,
            userId: {
                [Op.in]: selectedResellerId ? [selectedResellerId] : resellerIds
            }
        };

        let whereUser = {
            resellerId: {
                [Op.in]: selectedResellerId ? [selectedResellerId] : resellerIds
            },
            status: 'SUCCESS'
        }

        const totalPurchaseVoucher = await VoucherGenerator.count({
            where: whereUser
        })

        let totalVoucher = await AccountList.count({
            include: {
                model: VoucherGenerator,
                required: true,
                where: whereUser
            }
        })

        // Tambahkan kondisi waktu berdasarkan type
        if (type === 'daily') {
            whereCondition[Op.and] = [
                Sequelize.where(Sequelize.fn('YEAR', Sequelize.col('createdAt')), currentYear),
                Sequelize.where(Sequelize.fn('MONTH', Sequelize.col('createdAt')), currentMonth),
                Sequelize.where(Sequelize.fn('DAY', Sequelize.col('createdAt')), now.day),
            ];
        } else if (type === 'weekly') {
            const startOfWeek = now.startOf('week').toISO(); // Awal minggu
            const endOfWeek = now.endOf('week').toISO(); // Akhir minggu
            whereCondition.createdAt = {
                [Op.between]: [startOfWeek, endOfWeek],
            };
        } else if (type === 'monthly') {
            whereCondition[Op.and] = [
                Sequelize.where(Sequelize.fn('YEAR', Sequelize.col('createdAt')), currentYear),
                Sequelize.where(Sequelize.fn('MONTH', Sequelize.col('createdAt')), currentMonth),
            ];
        } else if (type === 'select_month' && startDate && endDate) {
            const start = DateTime.fromISO(startDate).toISO();
            const end = DateTime.fromISO(endDate).toISO();
            whereCondition.createdAt = {
                [Op.between]: [start, end],
            };
        } else {
            return res.status(400).json({
                success: false,
                message: 'Invalid type or missing parameters'
            });
        }

        // Hitung pendapatan
        let income = await HistoryPayment.sum('amount', {
            where: whereCondition,
        });

        return res.json({
            success: true,
            income: income ?? 0,
            totalPurchaseVoucher,
            totalVoucher
        });

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const getVoucherActive = async (req, res) => {

    const getVendor = await Vendor.findOne({
        where: {
            userId: req.userId
        }
    })

    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: Number(getVendor.vendorMikrotikId)
        },
        raw: true,
        nest: true
    })

    if (getMikrotikConfig) {
        // return res.json(decryptData(getMikrotikConfig.host))
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            const getProfile = await VendorPackage.findAll({
                where: {
                    vendorId: req.vendorId,
                    type: 'voucher'
                },
                raw: true,
                nest: true
            })

            // return res.json(getProfile)
            await clientMikrotik.connect()
            let allUser = []
            let listUser = await clientMikrotik.write('/ip/hotspot/active/print', []);
            // return res.json(listUser)
            for (let i = 0; i < getProfile.length; i++) {
                allUser = allUser.concat(listUser)
            }
            return res.json({
                success: true,
                data: allUser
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
            clientMikrotik.close()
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


export const generatePaymentFlip = async (history, getUser) => {
    const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`)
    let baseURrl = process.env.NODE_ENV == 'development' ?
        'https://bigflip.id/big_sandbox_api/v2/pwf/bill' :
        'https://bigflip.id/api/v2/pwf/bill'


    let config = {
        method: 'POST',
        maxBodyLength: Infinity,
        url: baseURrl,
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'application/json',
            'Authorization': 'Basic ' + btoaEncode
        },
        data: qs.stringify({
            title: history.invoiceId,
            type: "SINGLE",
            step: "3",
            redirect_url: "https://wiku.my.id/",
            sender_name: getUser.name,
            sender_email: getUser.email,
            amount: history.amount + history.adminFee,
            expired_date: setExpiresDatePlif(3),
            is_address_required: 0,
            is_phone_number_required: 0,
            sender_bank: "qris",
            sender_bank_type: 'wallet_account'
        })
    }

    let output = {
        success: false,
        paymentUrl: null
    }

    await axios.request(config)
        .then(async (response) => {
            console.log(response, 'ini response nya')
            await HistoryPayment.update({
                paymentId: response.data.link_id,
                paymentUrl: response.data.payment_url,
                payload: JSON.stringify(response.data),
            }, {
                where: {
                    id: history.id
                }
            });
            output['success'] = true
            output['paymentUrl'] = response.data.payment_url
        }).catch(error => {
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            output['message'] = error.response ? error.response.data : error.toString()
        })

    return output
}


