import * as Sentry from "@sentry/node"
import Vendor from "../../models/Vendor.js"
import VendorVoucher from "../../models/VendorVoucher.js"
import { Op, Sequelize } from "sequelize"
import Hashids from 'hashids';
const hashids = new Hashids('wikuHash', 6)
import HistoryPayment from "../../models/HistoryPayment.js"

export const voucherShopList = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
        } = req.query



        let whereAll = {
            include: [
                {
                    model: VendorVoucher,
                    attributes: [],
                    required: true
                }
            ],
            attributes: [
                'id',
                'vendorCode',
                'name',
                'email',
                'whatsappNo',
                'address',
                'vendorLogo',
                [Sequelize.fn('COUNT', Sequelize.col('vendor_vouchers.id')), 'total_product'] // Gunakan alias model, bukan nama tabel
            ],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
            order: [['createdAt', 'DESC']],
            group: ['vendor.id'],
            subQuery: false
        }
        if (search) {
            whereAll['where'] = {
                [Op.or]: {
                    vendorCode: {
                        [Op.like]: `%${search}%`
                    },
                    name: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        const vendorList = await Vendor.findAndCountAll(whereAll);

        return res.json({
            success: true,
            data: {
                count : vendorList.count.length,
                rows : vendorList.rows
            }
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


export const historyPaymentVoucher = async (req, res) => {
    const vendorId = hashids.decode(req.params.id)
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
        } = req.query

        const getVendor = await Vendor.findByPk(Number(vendorId))

        let whereCondition = {
            vendorId: vendorId,
            paymentType: 'purchase_voucher'
        }

        if (search) {
            whereCondition = {
                vendorId: vendorId,
                paymentType: 'purchase_voucher',
                [Op.or]: {
                    title: {
                        [Op.like]: `%${search}%`
                    },
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    },
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    title: {
                        [Op.like]: `%${search}%`
                    }
                }
            }
        }

        const history = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
            order: [['createdAt', 'DESC']]
        })

        for (let i = 0; i < history.rows.length; i++) {
            const datVoucher = JSON.parse(history.rows[i].dataValues.payload);
            const getVoucher = await VendorVoucher.findOne({
                where: {
                    id: datVoucher.voucherId
                },
                raw: true,
                nest: true
            })
            history.rows[i].dataValues['voucher'] = getVoucher
        }

        return res.json({
            success: true,
            data: history,
            vendor: getVendor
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
