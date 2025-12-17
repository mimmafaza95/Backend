import { Op } from "sequelize"
import VoucherGenerator from "../../models/VoucherGenerator.js"
import Users from "../../models/Users.js"
import HistoryPayment from "../../models/HistoryPayment.js"
import * as Sentry from "@sentry/node";
import axios from "axios";
import dotenv from "dotenv"
import { generateRandomNumber, generateVoucherReseller, setExpiresDatePlif } from "../../helper/HelperAll.js";
import UserPermissions from "../../models/UserPermissions.js";
import Vendor from "../../models/Vendor.js";
import AccountList from "../../models/AccountList.js";
import qs from "qs";

dotenv.config()


export const voucherGroupList = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
            field = null
        } = req.query

        let whereCondition = {
            where: {
                resellerId: req.userId,
            },
            include: [{
                model: Users,
                as: 'reseller',
                attributes: ['id', 'name', 'email']
            }, {
                model: Users,
                as: 'user',
                attributes: ['id', 'name', 'email'],
            }],
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
        }

        if (search) {
            whereCondition['where'] = {
                resellerId: req.userId,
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


export const voucherListData = async (req, res) => {
    const generatorId = req.params.id

    const {
        page = null,
        pageSize = null,
        search = null,
        status = null
    } = req.query

    try {
        if (generatorId) {
            const getGroup = await VoucherGenerator.findOne({
                where: {
                    id: generatorId
                }
            })

            // return res.json(getGroup)
            let list = []
            let whereCondition = {
                where: {
                    voucherGeneratorId: generatorId
                }
            }

            if (search) {
                whereCondition.where = {
                    voucherGeneratorId: generatorId,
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


export const generateVoucher = async (req, res) => {
    let { voucherLength, voucherAmount, profile, combination, price, prefixName, isPassword, useRadius, duration, mikrotikList, voucherDescription, resellerPrice, totalPrice, lockMacAddress } = req.body
    let validateData = []
    try {
        // return res.json(req.body)
        const getUser = await Users.findOne({
            where: {
                id: req.userId
            },
            include: {
                model: UserPermissions
            },
            raw: true,
            nest: true
        });

        // return res.json(getUser)
        if (!getUser.user_permission) {
            return res.json({
                success: false,
                message: "Anda tidak ada hak akses untuk ini."
            })
        }

        mikrotikList = [Number(getUser.user_permission.mikrotikAccessList)]

        await VoucherGenerator.build({ voucherLength, voucherAmount, profile, combination, isPassword, duration, voucherDescription, mikrotikList: mikrotikList.toString() }).validate()

        if (!resellerPrice) {
            return res.status(400).json({
                success: false,
                error: [
                    {
                        path: 'resellerPrice',
                        message: 'Harga jual wajib di isi'
                    }
                ]
            })
        }

        // return res.json(mikrotikList)
        const ticketCode = generateRandomNumber()
        const create = await VoucherGenerator.create({
            ticketCode: ticketCode,
            userId: getUser.userId,
            resellerId: req.userId,
            combination,
            voucherAmount,
            profile,
            duration,
            voucherDescription,
            resellerPrice,
            lockMacAddress,
            status: 'PENDING',
            statusGenerate: 0,
            voucherLength,
            price: price,
            totalPrice,
            prefix: prefixName,
            isPassword,
            mikrotikList: mikrotikList.toString(),
            useRadius: useRadius,
            vendorId: req.vendorId
        });

        if (getUser) {
            let adminFee = totalPrice * (6 / 100)
            const invoiceId = `TICKET-${ticketCode}`
            const generatePayment = await HistoryPayment.create({
                invoiceId: invoiceId,
                title: "Generate Voucher",
                name: getUser.name,
                status: 'PENDING',
                paymentType: 'generate_voucher_reseller',
                paymentMethod: null,
                amount: totalPrice,
                totalAmount: totalPrice,
                adminFee: adminFee,
                referenceId: create.id,
                userId: getUser ? getUser.id : req.userId,
                vendorId: req.vendorId
            })
            await generatePaymentFlip(generatePayment, getUser)
        }

        res.json({
            success: true,
            message: "Data berhasil di buat"
        })

        const getVendorData = await Vendor.findAll({
            where: {
                vendorMikrotikId: {
                    [Op.in]: mikrotikList.map(item => Number(item))
                }
            },
            attributes: ['id'],
            raw: true,
            nest: true
        })

        let listIdVendor = getVendorData.map(item => item.id)
        // Generate all voucher data first
        let accounts = [];
        for (let i = 0; i < voucherAmount; i++) {
            let accountData = {
                username: generateVoucherReseller(voucherLength, Number(combination), prefixName),
                profile: profile,
                voucherGeneratorId: create.id,
                durationView: '',
                status: 0,
                accountType: 'voucher',
                vendorId: listIdVendor.toString()
            };
            if (isPassword) {
                accountData['password'] = generateVoucherReseller(voucherLength, Number(combination), prefixName);
            }
            accounts.push(accountData);
        }
        // Bulk insert for better performance
        if (accounts.length > 0) {
            await AccountList.bulkCreate(accounts);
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

export const createPayment = async (req, res) => {
    const { ticketCode } = req.body
    try {
        const getUser = await Users.findByPk(req.userId);
        const getHistoryPayment = await HistoryPayment.findOne({
            where : {
                invoiceId : `TICKET-${ticketCode}`
            }
        })
        const generate = await generatePaymentFlip(getHistoryPayment,getUser);
        if(generate?.['success']){
            await HistoryPayment.update({
                status : 'PENDING'
            },{
                where : {
                    id : getHistoryPayment.id
                }
            })

            await VoucherGenerator.update({
                status : 'PENDING'
            },{
                where : {
                    ticketCode
                }
            })
        }
        return res.json(generate)
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.toString(),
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


export const deleteVoucherGroup = async (req, res) => {
    try {
        await VoucherGenerator.destroy({
            where: {
                id: req.params.id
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


export const VoucherTransaction = async (req, res) => {
    try {
        const {
            search = '',
            page = null,
            pageSize = 10,
            status = null,
        } = req.query

        const getReseller = await Users.findAll({
            where: {
                id: req.userId
            },
            raw: true,
            nest: true
        })

        let resellerIds = getReseller?.length ? getReseller.map(item => item.id) : [];
        resellerIds = resellerIds.concat([Number(req.userId)])
        let whereCondition = {
            vendorId: req.vendorId,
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
                vendorId: req.vendorId,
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
        // return res.json(invoiceId)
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