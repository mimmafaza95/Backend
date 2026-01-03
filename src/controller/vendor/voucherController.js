import * as Sentry from "@sentry/node";
import VendorVoucher from "../../models/VendorVoucher.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import { Op, Sequelize } from "sequelize";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from "node-routeros";
import { decryptData, formatUptime } from "../../helper/HelperAll.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import { transporter } from "../../config/Mailer.js";
import { deleteFileFromFirebase, uploadFileFireBase } from "../../config/FireBaseStorage.js";
import VendorVoucherComment from "../../models/VendorVoucherComment.js"
import CompanyInformation from "../../models/CompanyInformation.js";

export const voucherList = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
            isolir = 'false',
            field = null,
            mikrotikId = null
        } = req.query

        let whereVendor = {
            model: Vendor,
            include: {
                model: VendorMikrotik,
                attributes: ['id', 'name', 'model']
            },
            where: {
                userId: req.userId
            }
        }

        if (mikrotikId) {
            whereVendor['where']['vendorMikrotikId'] = mikrotikId
        }

        let whereCondition = {
            where: {},
            include: whereVendor,
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
        }

        if (field) {
            whereCondition['attributes'] = field.split(',')
        }

        if (search) {
            whereCondition['where'] = {
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    duration: {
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

        const data = await VendorVoucher.findAndCountAll(whereCondition)

        return res.json({
            success: true,
            data: data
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


export const voucherCreate = async (req, res) => {
    const { name, isUsername, isPassword, price, profile, description, prefix, voucherLength, combination, serverProfile, mikrotikId, limitUptime } = req.body
    let validate = []
    try {
        // return res.json(serverProfile)
        if (!isUsername && !isPassword) {
            validate.push({
                path: 'isUsername',
                message: "Mohon di pilih salah satu"
            })
        }

        if (!mikrotikId) {
            validate.push({
                path: 'vendorMikrotik',
                message: "Pemilihan server wajib di isi"
            })
        }

        await VendorVoucher.build({ name, isUsername, isPassword, price, profile: profile.name, description, combination }).validate()
        const getVendor = await Vendor.findOne({
            where: {
                vendorMikrotikId: mikrotikId
            }
        })

        if (validate.length > 0) {
            return res.json({
                success: false,
                message: 'SequelizeValidationError',
                error: validate
            })
        }

        let bodyForm = {
            name,
            isUsername,
            isPassword,
            price,
            prefix,
            voucherLength: Number(voucherLength),
            serverProfile: serverProfile == 'All' ? null : serverProfile,
            combination,
            status: 0,
            profile: profile['name'] ?? '',
            description,
            limitUptime,
            duration: convertTimeString(profile['session-timeout'] ?? ''),
            vendorId: getVendor.id
        }

        await VendorVoucher.create(bodyForm)
        return res.json({
            success: true,
            message: 'Voucher berhasil di buat'
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: [...error.errors.map(item => {
                    return {
                        message: item.message,
                        path: item.path
                    }
                }), ...validate]
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}


export const voucherUpdate = async (req, res) => {
    const { name, isUsername, isPassword, price, profile, description, prefix, voucherLength, combination, serverProfile, limitUptime } = req.body
    const voucherId = req.params.id
    let validate = []
    try {
        if (!isUsername && !isPassword) {
            validate.push({
                path: 'isUsername',
                message: "Mohon di pilih salah satu"
            })
        }
        await VendorVoucher.build({ name, isUsername, isPassword, price, profile: profile.name, description }).validate()

        if (validate.length > 0) {
            return res.json({
                success: false,
                message: 'SequelizeValidationError',
                error: validate
            })
        }
        let bodyForm = {
            name,
            isUsername,
            isPassword,
            price,
            status: 0,
            combination,
            serverProfile: serverProfile == 'All' ? null : serverProfile,
            prefix,
            voucherLength,
            profile: profile['name'] ?? '',
            description,
            limitUptime,
            duration: convertTimeString(profile['session-timeout'] ?? ''),
            vendorId: req.vendorId
        }
        await VendorVoucher.update(bodyForm, {
            where: {
                id: voucherId
            }
        })
        return res.json({
            success: true,
            message: 'Voucher berhasil di ubah'
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: [...error.errors.map(item => {
                    return {
                        message: item.message,
                        path: item.path
                    }
                }), ...validate]
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}


export const voucherDelete = async (req, res) => {
    const voucherId = req.params.id
    try {
        await VendorVoucher.destroy({
            where: {
                id: voucherId
            }
        })
        return res.json({
            success: true,
            message: "Voucher berhasil di hapus"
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

function convertTimeString(input) {
    // Ambil bagian angka dan huruf
    const number = parseInt(input, 10);
    const unit = input.replace(/[0-9]/g, '');

    // Tentukan konversi berdasarkan huruf satuan
    let result = '';
    switch (unit) {
        case 'd':
            result = `${number} hari`;
            break;
        case 'h':
            result = `${number} jam`;
            break;
        case 'm':
            result = `${number} menit`;
            break;
        default:
            result = input; // Jika format tidak dikenali, kembalikan input asli
    }

    return result;
}

export const historyTransaction = async (req, res) => {
    const {
        search = '',
        page = 1,
        pageSize = 10,
        sortKey = 'createdAt',
        sortOrder = 'DESC',
        status = '',
        paymentType = null
    } = req.query
    try {
        let whereCondition = {
            paymentType: 'purchase_voucher'
        }

        if (search) {
            whereCondition = {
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
                }
            }
        }

        if (status && status != 'Semua') {
            whereCondition['status'] = status
        }

        if (paymentType) {
            whereCondition['paymentType'] = paymentType
        }

        let whereVendor = {
            userId: req.userId
        }

        if (req.query.mikrotikId) {
            whereVendor['vendorMikrotikId'] = req.query.mikrotikId
        }
        let history = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            include: {
                model: Vendor,
                where: whereVendor,
                attributes: []
            },
            order: [[sortKey, sortOrder]],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize)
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
        }

        let detailTrans = await HistoryPayment.findOne(allWhere)
        const datVoucher = JSON.parse(detailTrans.payload);
        const getVoucher = await VendorVoucher.findOne({
            where: {
                id: datVoucher.voucherId
            },
            raw: true,
            nest: true
        })
        detailTrans.dataValues['voucher'] = getVoucher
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


export const sendVoucher = async (req, res) => {
    try {
        const invoiceId = req.params.id
        const getPaymentList = await HistoryPayment.findByPk(invoiceId)
        // return res.json(getPaymentList)
        if (getPaymentList.vendorId) {
            const vendor = await Vendor.findByPk(getPaymentList.vendorId)
            if (vendor.vendorMikrotikId) {
                const getMikrotikConfig = await VendorMikrotik.findOne({
                    where: {
                        id: vendor.vendorMikrotikId
                    },
                    raw: true,
                    nest: true
                })

                let dataUsers = JSON.parse(getPaymentList.payload)
                // return res.json(dataUsers)
                const voucher = await VendorVoucher.findOne({
                    where: {
                        id: dataUsers.voucherId
                    }
                })

                const getSubs = await VendorSubscription.findOne({
                    where: {
                        userId: vendor.userId
                    },
                    include: {
                        model: Package
                    },
                    raw: true,
                    nest: true
                })



                if (getMikrotikConfig && voucher) {
                    const username = generateVoucherReseller(voucher.voucherLength, voucher.combination, voucher.prefix);
                    const password = generateVoucherReseller(voucher.voucherLength, voucher.combination, voucher.prefix);

                    const clientMikrotik = new RouterOSAPI({
                        host: decryptData(getMikrotikConfig.host),
                        port: decryptData(getMikrotikConfig.port),
                        user: decryptData(getMikrotikConfig.username),
                        password: decryptData(getMikrotikConfig.password),
                        logging: true
                    });

                    await clientMikrotik.connect()
                    let parameterMkt = [
                        `=profile=${voucher.profile}`
                    ]

                    if (voucher.isUsername) {
                        dataUsers['username'] = username
                        parameterMkt.push(`=name=${username}`)
                    }

                    if (voucher.isPassword) {
                        dataUsers['password'] = password
                        parameterMkt.push(`=password=${password}`)
                    } else {
                        parameterMkt.push(`=password=${username}`)
                    }

                    if (voucher.limitUptime) {
                        const uptimeFormatted = formatUptime(voucher.limitUptime);
                        parameterMkt.push(`=limit-uptime=${uptimeFormatted}`);
                    }

                    // return res.json(dataUsers)

                    await clientMikrotik.write('/ip/hotspot/user/add', parameterMkt);
                    await clientMikrotik.close()

                    let messageWa = `Halo ${dataUsers?.['name'] ?? ''},

Terima kasih telah membeli voucher WiFi di *${vendor?.['name'] ?? ''}*. Berikut detail transaksi Anda:

ID Pesanan: ${getPaymentList.invoiceId}
Harga: ${new Intl.NumberFormat('id-ID', {
                        style: 'currency',
                        currency: 'IDR',
                        maximumFractionDigits: 0
                    }).format(getPaymentList.amount)}
Tanggal : ${new Intl.DateTimeFormat('id-ID', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                    }).format(getPaymentList.updatedAt)}
Voucher: ${voucher.name}

${voucher.isUsername && voucher.isPassword ? 'Username :  ' + "*" + username + "*" : 'Kode Voucher :  ' + "*" + username + "*"}
${voucher.isPassword ? 'Password :  ' + "*" + password + "*" : ''}

Selamat menggunakan internet! 😊`

                    if (getSubs?.['package']) {
                        if (getSubs?.['package']?.['slug'] == 'free') {
                            const watermark = "\n\n_Sent via wiku.my.id_";
                            messageWa = messageWa + watermark
                        }
                    }
                    let target = [
                        {
                            number: dataUsers.whatsappNo,
                            message: messageWa
                        }
                    ]
                    await WhatsappClient.sendMessage(target, 'wiku_admin_devices')

                    const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT)
                    transports.sendMail({
                        from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
                        to: dataUsers.email,
                        subject: 'Pembelian voucher',
                        context: {
                            title: "Pembayaran Berhasil",
                            name: dataUsers.name,
                            vendorName: vendor.name,
                            invoice_id: getPaymentList.invoiceId,
                            payment_type: getPaymentList?.['paymentMethod'] ?? 'QRIS',
                            harga: new Intl.NumberFormat('id-ID', {
                                style: 'currency',
                                currency: 'IDR',
                                maximumFractionDigits: 0
                            }).format(getPaymentList.amount),
                            tanggal: new Intl.DateTimeFormat('id-ID', {
                                day: 'numeric',
                                month: 'long',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                            }).format(getPaymentList.updatedAt),
                            username: voucher.isUsername ? username : null,
                            password: voucher.isPassword ? password : null,
                            status: 'Berhasil',
                        },
                        template: 'notif_order', // html body
                    });

                    await HistoryPayment.update({
                        payload: JSON.stringify(dataUsers)
                    }, {
                        where: {
                            id: getPaymentList.id
                        }
                    })
                }
            }
        }

        return res.json({
            success: true,
            message: "Voucher berhasil di kirim"
        })

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: "Voucher gagal di buat"
        })
    }
}

function generateVoucherReseller(length, combination = '3', prefix) {
    const upperCaseLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lowerCaseLetters = 'abcdefghijklmnopqrstuvwxyz';
    const numbers = '0123456789';

    let characters = '';

    // Set character set based on combination
    switch (combination) {
        case '1':
            characters = upperCaseLetters + numbers;
            break;
        case '2':
            characters = lowerCaseLetters + numbers;
            break;
        case '3':
            characters = lowerCaseLetters;
            break;
        case '4':
            characters = upperCaseLetters;
            break;
        case '5':
            characters = numbers;
            break;
        default:
            throw new Error('Invalid combination. Please choose between 1 and 5.');
    }

    let voucher = '';
    if (prefix) {
        voucher += prefix
    }
    // Generate the voucher with the given length
    for (let i = 0; i < length; i++) {
        const randomIndex = Math.floor(Math.random() * characters.length);
        voucher += characters[randomIndex];
    }

    return voucher;
}


export const shopUpdate = async (req, res) => {
    try {
        const getVendor = await Vendor.findOne({
            where: {
                vendorMikrotikId: req.body.mikrotikId
            }
        })
        // return res.json(getVendor)
        const imageFile = req.files?.['file']
        const vendorLogoFile = req.files?.['vendorLogoFile']

        if (getVendor.bannerImage && getVendor.bannerImage.includes('storage.googleapis.com') && imageFile) {
            let files = getVendor.bannerImage.split('/')[5]
            await deleteFileFromFirebase(`banner/${files.split('?')[0]}`)
        }

        let dataUpdate = {
            name: req.body.name,
            shopDescription: req.body.shopDescription,
            whatsappModuleId: req.body.whatsappModuleId ? Number(req.body.whatsappModuleId) : null
        }

        if (vendorLogoFile) {
            if (getVendor.vendorLogo && getVendor.vendorLogo.includes('storage.googleapis.com')) {
                let files = getVendor.vendorLogo.split('/')[5]
                console.log(files)
                await deleteFileFromFirebase(`vendor/${files.split('?')[0]}`)
            }
            let mimesLogo = vendorLogoFile.mimetype.split('/')[1]
            const timesLogo = new Date().getTime();
            const uploadsLogo = await uploadFileFireBase(vendorLogoFile.tempFilePath, `vendor/${timesLogo}.${mimesLogo}`)
            if (uploadsLogo.success) {
                dataUpdate['vendorLogo'] = uploadsLogo.url
            }
        }

        if (imageFile) {
            let mimes = imageFile.mimetype.split('/')[1]
            const times = new Date().getTime();
            const uploads = await uploadFileFireBase(imageFile.tempFilePath, `banner/${times}.${mimes}`)
            if (uploads.success) {
                dataUpdate['bannerImage'] = uploads.url
            }
        } else {
            if (getVendor.bannerImage && getVendor.bannerImage.includes('storage.googleapis.com') && req.body.bannerImage == "") {
                dataUpdate['bannerImage'] = null
                let files = getVendor.bannerImage.split('/')[5]
                await deleteFileFromFirebase(`banner/${files.split('?')[0]}`)
            }
        }

        // return res.json(dataUpdate)

        await Vendor.update(dataUpdate, {
            where: {
                id: getVendor.id
            }
        })
        const getVendors = await Vendor.findByPk(getVendor.id)
        return res.json({
            success: true,
            message: "Toko berhasil di perbarui",
            data: getVendors
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: "Toko gagal di perbarui"
        })
    }
}


export const getListVoucherComment = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
            field = null
        } = req.query
        const vendorId = req.params.id

        let whereCondition = {
            where: {
                vendorId: vendorId,
            },
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
        }

        if (field) {
            whereCondition['attributes'] = field.split(',')
        }

        const data = await VendorVoucherComment.findAndCountAll(whereCondition)

        return res.json({
            success: true,
            data: data
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: "Toko gagal di perbarui"
        })
    }
}

export const getCommentVoucher = async (req, res) => {
    try {
        const { id } = req.params

        const getComment = await VendorVoucherComment.findOne({
            where: {
                historyPaymentId: id
            }
        })

        return res.json({
            success: true,
            data: getComment
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: "Toko gagal di perbarui"
        })
    }
}


export const sendVoucherComment = async (req, res) => {
    try {

        const { message, historyPaymentId, vendorVoucherId, rating, vendorId, name } = req.body

        const createComment = await VendorVoucherComment.create({ message, historyPaymentId, vendorVoucherId, rating, vendorId, name })

        return res.json({
            success: true,
            data: createComment,
            message: "Penilaian berhasil di kirim"
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: "Sepertinya ada yang salah"
        })
    }
}