import { Op } from "sequelize"
import JournalVoucher from "../../models/JournalVoucher.js"
import * as Sentry from "@sentry/node"
import ChartOfAccount from "../../models/ChartOfAccount.js"
import { generateJournalNumber } from "../../helper/HelperAll.js"
import Vendor from "../../models/Vendor.js"
import { DateTime } from "luxon"
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js"
import HistoryPayment from "../../models/HistoryPayment.js"
import CompanyInformation from "../../models/CompanyInformation.js"

export const listCoa = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
            orderBy = 'createdAt',
            shortBy = 'DESC',
            date = null
        } = req.query

        let whereCondition = {}

        if (search) {
            whereCondition = {
                [Op.or]: {
                    accountNo: {
                        [Op.like]: `%${search}%`
                    },
                    accountName: {
                        [Op.like]: `%${search}%`
                    },
                    accountType: {
                        [Op.like]: `%${search}%`
                    },
                    description: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        let whereAll = {
            where: whereCondition,
            order: [[orderBy, shortBy]],
        }

        if (page != null) {
            whereAll['limit'] = Number(pageSize),
                whereAll['offset'] = (Number(page) - 1) * Number(pageSize)
        }

        const coaLists = await ChartOfAccount.findAndCountAll(whereAll)

        return res.json({
            success: true,
            data: coaLists,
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


export const getJournal = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
            date = null,
            sortOrder = 'DESC',
            sortKey = 'createdAt',
            chartOfAccountId = null,
            mikrotikId = null,
        } = req.query

        let whereVendor = {
            userId: req.userId
        }

        if (mikrotikId && mikrotikId != 'Semua') {
            whereVendor['vendorMikrotikId'] = Number(mikrotikId)
        }

        const getVendor = await Vendor.findAll({
            where: whereVendor
        })

        // return res.json(getVendor)

        let whereCondition = {
            vendorId: {
                [Op.in]: getVendor.map(item => item.id)
            }
        }

        if (search) {
            whereCondition = {
                vendorId: {
                    [Op.in]: getVendor.map(item => item.id)
                },
                [Op.or]: {
                    number: { [Op.like]: `%${search}%` },
                    invoiceId: { [Op.like]: `%${search}%` },
                    description: { [Op.like]: `%${search}%` },
                }
            };
        }

        if (date) {
            let dataDate = [
                DateTime.fromISO(date[0]).toFormat('yyyy-MM-dd'), // Tanggal awal
            ]
            if (date[1]) {
                dataDate = dataDate.concat(DateTime.fromISO(date[1]).toFormat('yyyy-MM-dd'))
            } else {
                dataDate = dataDate.concat(DateTime.fromISO(date[0]).toFormat('yyyy-MM-dd'))
            }
            whereCondition['transDate'] = {
                [Op.between]: dataDate
            }
        }

        let whereCoa = {}

        let countJournal = await JournalVoucher.count({
            where: whereCondition,
            include: [{
                model: HistoryPayment,
                attributes: ['id', 'invoiceId'],
                required: false
            }, {
                model: Vendor,
                required: false
            }]
        })

        let listJv = await JournalVoucher.findAll({
            where: whereCondition,
            include: [
                {
                    model: JournalVoucherDetail,
                    where: whereCoa,
                    required: true,
                    include: {
                        model: ChartOfAccount,

                    },
                },
                {
                    model: HistoryPayment,
                    attributes: ['id', 'invoiceId','totalAmount'],
                    required: false
                },
                {
                    model: Vendor,
                    required: false,
                    attributes : ['id','name','vendorMikrotikId']
                }
            ],
            order: [[sortKey, sortOrder]],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize)
        })

        for (let i = 0; i < listJv.length; i++) {
            let getHistory = listJv[i].history_payment
            if(getHistory){
                listJv[i].dataValues['cashAmount'] = getHistory.totalAmount
            }
        }

        return res.json({
            success: true,
            data: {
                rows: listJv,
                count: countJournal,
            },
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


export const createJournal = async (req, res) => {
    const { number, transDate, description, journal_voucher_details, credit, debit, usedFor, mikrotikId , journalVersion } = req.body
    let validateData = []
    try {
        // return res.json(req.body)
        if (!mikrotikId) {
            validateData.push({
                path: 'mikrotikId',
                message: 'Server wajib di pilih'
            })
        }

        const getVendor = await Vendor.findOne({
            where: {
                vendorMikrotikId: Number(mikrotikId)
            }
        })
        // const getVendor = await Vendor.findO

        await JournalVoucher.build({ transDate }).validate();
        if (credit != debit) {
            return res.json({
                success: false,
                message: "Total Debit dan Kredit harus sama"
            })
        }

        if ((parseFloat(credit) == 0 || parseFloat(credit) == 0) || (credit == '' || credit == '')) {
            return res.json({
                success: false,
                message: "Jumlah tidak boleh kosong"
            })
        }

        journal_voucher_details.forEach(item => {
            if (!item.chartOfAccountId) {
                if (!validateData.find(val => val.path == 'chartOfAccountId')) {
                    validateData.push({
                        path: 'chartOfAccountId',
                        message: 'Belum ada akun yang di isi'
                    })
                }
            }
        });

        if (number) {
            const cekJournal = await JournalVoucher.findOne({
                where: {
                    number: number,
                    vendorId: getVendor.id
                }
            })
            if (cekJournal) {
                validateData.push({
                    path: 'number',
                    message: `Kode ${cekJournal.number} sudah ada sebelumnya.`
                })
            }
        }

        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'SequelizeValidationError',
                error: validateData
            })
        }

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })



        // return res.json(DateTime.fromISO(transDate).setZone(getVendor.timeZone).toFormat('yyyy-MM-dd'))
        const buatJournal = await JournalVoucher.create({
            number: number ? number : `JV-${generateJournalNumber()}`,
            transactionType: 'JV',
            transactionTypeName: 'Journal',
            usedFor,
            transDate: DateTime.fromISO(transDate, 'yyyy-MM-dd').setZone(getCompany.timeZone).toFormat('yyyy-MM-dd'),
            description: description,
            totalDebit: debit,
            totalCredit: credit,
            vendorId: getVendor.id,
            journalVersion
        })

        journal_voucher_details.forEach(item => {
            item['journalVoucherId'] = buatJournal.id
            if (item.amountType == 'CREDIT') {
                item['credit'] = item.amount
            } else {
                item['debit'] = item.amount
            }
        })

        await JournalVoucherDetail.bulkCreate(journal_voucher_details)
        return res.json({
            success: true,
            message: "Journal berhasil di buat"
        })
    } catch (error) {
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


export const updateJournal = async (req, res) => {
    const { number, transDate, description, journal_voucher_details, credit, debit, usedFor , journalVersion } = req.body
    const journalId = req.params.id
    let validateData = []
    try {
        const getJournal = await JournalVoucher.findByPk(journalId)
        const getVendor = await Vendor.findByPk(getJournal.vendorId)
        await JournalVoucher.build({ transDate }).validate();
        if (credit != debit) {
            return res.json({
                success: false,
                message: "Total Debit dan Kredit harus sama"
            })
        }

        if ((parseFloat(credit) == 0 || parseFloat(credit) == 0) || (credit == '' || credit == '')) {
            return res.json({
                success: false,
                message: "Jumlah tidak boleh kosong"
            })
        }

        journal_voucher_details.forEach(item => {
            if (!item.chartOfAccountId) {
                if (!validateData.find(val => val.path == 'chartOfAccountId')) {
                    validateData.push({
                        path: 'chartOfAccountId',
                        message: 'Belum ada akun yang di isi'
                    })
                }
            }
        });

        if (number) {
            const cekJournal = await JournalVoucher.findOne({
                where: {
                    number: number,
                    vendorId: getJournal.vendorId,
                    id: {
                        [Op.not]: journalId
                    }
                }
            })
            if (cekJournal) {
                validateData.push({
                    path: 'number',
                    message: `Kode ${cekJournal.number} sudah ada sebelumnya.`
                })
            }
        }

        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'SequelizeValidationError',
                error: validateData
            })
        }

        // return res.json(number)
        // return res.json(DateTime.fromISO(transDate).setZone(getVendor.timeZone).toFormat('yyyy-MM-dd'))
        await JournalVoucher.update({
            transDate: DateTime.fromISO(transDate, 'yyyy-MM-dd').setZone(getVendor.timeZone).toFormat('yyyy-MM-dd'),
            description: description,
            totalDebit: debit,
            usedFor,
            journalVersion,
            totalCredit: credit,
        }, {
            where: {
                id: journalId
            }
        })

        const getDetail = await JournalVoucherDetail.findAll({
            where: {
                journalVoucherId: journalId
            },
            raw: true,
            nest: true
        })

        for (let i = 0; i < getDetail.length; i++) {
            let searchId = journal_voucher_details.filter(val => val.id == getDetail[i].id)
            if (!searchId) {
                await JournalVoucherDetail.destroy({
                    where: {
                        id: getDetail[i].id
                    }
                })
            }
        }

        for (let i = 0; i < journal_voucher_details.length; i++) {
            const item = journal_voucher_details[i];
            if (item.id) {
                let dataUpdate = {
                    chartOfAccountId: item.chartOfAccountId,
                    amountType: item.amountType,
                    description: item.description,
                }
                if (item.amountType == 'DEBIT') {
                    dataUpdate['debit'] = item.amount
                } else {
                    dataUpdate['credit'] = item.amount
                }
                await JournalVoucherDetail.update(dataUpdate, {
                    where: {
                        id: item.id
                    }
                })
            } else {
                let dataCreate = {
                    chartOfAccountId: item.chartOfAccountId,
                    amountType: item.amountType,
                    description: item.description,
                    journalVoucherId: journalId
                }
                if (item.amountType == 'DEBIT') {
                    dataCreate['debit'] = item.amount
                } else {
                    dataCreate['credit'] = item.amount
                }
                await JournalVoucherDetail.create(dataCreate)
            }
        }

        return res.json({
            success: true,
            message: "Journal berhasil di ubah"
        })
    } catch (error) {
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


export const deleteJournal = async (req, res) => {
    const journalId = req.params.id
    try {
        await JournalVoucher.destroy({
            where: {
                id: journalId
            }
        })
        return res.json({
            success: true,
            message: 'Journal berhasil di hapus'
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