import Member from "../models/Member.js";
import Users from "../models/Users.js"
import Vendor from "../models/Vendor.js";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { listPermission } from "../config/listPermission.js";
import Notification from "../models/Notification.js";
import { transporter } from "../config/Mailer.js";
import { generateCodeCustomer, generateCodeOTP, dataPermissionLogin } from "../helper/HelperAll.js";
import VendorSubscription from "../models/VendorSubscription.js";
import Package from "../models/Package.js";
import * as Sentry from "@sentry/node";
import { OAuth2Client } from 'google-auth-library';
import { deleteFileFromFirebase, uploadFileFireBase } from "../config/FireBaseStorage.js";
import RekeningVendor from "../models/RekeningVendor.js";
import UserPermissions from "../models/UserPermissions.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
import VendorPackage from "../models/VendorPackage.js";
import CompanyInformation from "../models/CompanyInformation.js";

dotenv.config();

export const Login = async (req, res) => {
    let { email, password, select_by, credential } = req.body
    try {
        let cekUser = null
        let vendorData = null
        let validateError = []
        console.log(req.body, 'ini req')

        if (select_by && select_by == 'login') {
            if (!email) {
                validateError.push({
                    message: 'ID Pelanggan atau email wajib di isi',
                    path: 'email'
                })
            }
            if (!password) {
                validateError.push({
                    message: 'Password wajib di isi',
                    path: 'password'
                })
            }

        }

        if (select_by && select_by != 'login') {
            const clientGoogle = new OAuth2Client(process.env.APP_GOOGLE_CLIENT_SECRET);
            const ticket = await clientGoogle.verifyIdToken({
                idToken: credential,
                audience: process.env.APP_GOOGLE_CLIENT_ID,
            });
            let payloadUser = ticket.getPayload()
            if (payloadUser) {
                email = payloadUser.email
            }
        }

        if (!select_by && !email) {
            validateError.push({
                message: 'ID Pelanggan atau email wajib di isi',
                path: 'email'
            })
        }

        if (validateError.length > 0) {
            return res.json({
                success: false,
                error: validateError
            })
        }
        cekUser = await Users.findOne({
            where: {
                email: email
            }
        })

        // return res.json(cekUser)
        if (!cekUser) {
            const getMember = await Member.findOne({
                where: {
                    customerCode: email
                }
            })
            if (!getMember) {
                return res.status(404).json({
                    success: false,
                    message: 'SequelizeValidationError',
                    error: [{
                        message: "Akun tidak di temukan",
                        path: "email"
                    }]
                })
            } else {
                cekUser = await Users.findByPk(getMember.userId)
            }
        }

        if (!cekUser.accessToken) {
            const accessToken = jwt.sign({
                userId: cekUser.id,
                name: cekUser.name,
                email: cekUser.email,
                role: cekUser.role,
                vendorId: cekUser.role == 'vendor' ? vendorData.id : null
            }, process.env.ACCESS_TOKEN_SECRET);
            await Users.update({
                accessToken: accessToken
            }, {
                where: {
                    id: cekUser.id
                }
            });
        }

        if (select_by === 'login') {
            const compare = await bcrypt.compare(password, cekUser.password)
            if (!compare) {
                return res.json({
                    success: false,
                    message: "Password salah",
                    error: [{
                        message: "Password salah",
                        path: "password"
                    }]
                })
            }
        }

        let redirect = 'member_dashboard'

        if (cekUser.role == 'vendor') {
            const getPermission = await UserPermissions.findOne({
                where: {
                    userId: cekUser.id
                },
                raw: true,
                nest: true
            })
            redirect = 'vendor_dashboard'
            if (getPermission) {
                let tampungData = []
                let dataPermission = dataPermissionLogin()
                let permission = getPermission?.['name'] ? getPermission.name.split(',') : []
                permission.forEach(item => {
                    if (dataPermission.includes(item)) {
                        tampungData.push(item)
                    }
                })
                if (tampungData.length == 0) {
                    return res.json({
                        success: false,
                        message: "Anda tidak memiliki izin untuk membuka halaman ini"
                    })
                } else {
                    redirect = tampungData[0]
                }
            }

            const getCompany = await CompanyInformation.findOne({
                where: {
                    userId: cekUser.userId || cekUser.id
                }
            })
            if (getCompany) {
                if (!getCompany?.['name']) {
                    redirect = 'register_step_one'
                }
            }
        }

        if (cekUser.role == 'admin') {
            redirect = 'admin_dashboard'
        }

        if (cekUser.role == 'reseller') {
            redirect = 'reseller_dashboard'
        }

        if (!cekUser.verifiedAt) {
            let codeOTP = generateCodeOTP(4)
            const verifyToken = jwt.sign({ otp: codeOTP }, process.env.ACCESS_TOKEN_SECRET, {
                expiresIn: '1m'
            });

            await Users.update({
                verifyToken: verifyToken
            }, {
                where: {
                    id: cekUser.id
                }
            })

            const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT, process.env.SMTP_SECURITY)
            transports.sendMail({
                from: `Wiku ${process.env.SMTP_USERNAME}`,
                to: cekUser.email,
                subject: 'Verifikasi Akun Anda',
                context: {
                    name: cekUser.name || null,
                    otp: codeOTP
                },
                template: 'verify_email',
            });
            redirect = 'bussiness_form_otp'
        }

        let response = {
            success: true,
            redirect: redirect,
            message: "Login berhasil",
            userId: cekUser.id,
            accessToken: cekUser.accessToken,
        }

        if (cekUser.role == 'member') {
            const member = await Member.findOne({
                where: {
                    userId: cekUser.id
                }
            })
            response['serviceType'] = member?.['memberType']
        }


        return res.json(response)
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors
            })
        } else {
            return res.status(400).json({
                success: false,
                message: "Login gagal",
            })
        }
    }
}

export const MemberLogin = async (req, res) => {
    let { email, password, select_by, credential } = req.body
    try {
        let cekUser = null
        let validateError = []
        console.log(req.body, 'ini req')

        if (select_by && select_by == 'login') {
            if (!email) {
                validateError.push({
                    message: 'ID Pelanggan atau email wajib di isi',
                    path: 'email'
                })
            }
            if (!password) {
                validateError.push({
                    message: 'Password wajib di isi',
                    path: 'password'
                })
            }

        }

        if (select_by && select_by != 'login') {
            const clientGoogle = new OAuth2Client(process.env.APP_GOOGLE_CLIENT_SECRET);
            const ticket = await clientGoogle.verifyIdToken({
                idToken: credential,
                audience: process.env.APP_GOOGLE_CLIENT_ID,
            });
            let payloadUser = ticket.getPayload()
            if (payloadUser) {
                email = payloadUser.email
            }
        }

        if (!select_by && !email) {
            validateError.push({
                message: 'ID Pelanggan atau email wajib di isi',
                path: 'email'
            })
        }

        if (validateError.length > 0) {
            return res.json({
                success: false,
                error: validateError
            })
        }
        cekUser = await Users.findOne({
            where: {
                email: email
            }
        })

        // return res.json(cekUser)
        if (!cekUser) {
            const getMember = await Member.findOne({
                where: {
                    customerCode: email
                }
            })
            if (!getMember) {
                return res.status(404).json({
                    success: false,
                    message: 'SequelizeValidationError',
                    error: [{
                        message: "Akun tidak di temukan",
                        path: "email"
                    }]
                })
            } else {
                cekUser = await Users.findByPk(getMember.userId)
            }
        }

        if (!cekUser.accessToken) {
            const accessToken = jwt.sign({
                userId: cekUser.id,
                name: cekUser.name,
                email: cekUser.email,
                role: cekUser.role,
                vendorId: cekUser.role == 'vendor' ? vendorData.id : null
            }, process.env.ACCESS_TOKEN_SECRET);
            await Users.update({
                accessToken: accessToken
            }, {
                where: {
                    id: cekUser.id
                }
            });
        }

        if (select_by === 'login') {
            const compare = await bcrypt.compare(password, cekUser.password)
            if (!compare) {
                return res.json({
                    success: false,
                    message: "Password salah",
                    error: [{
                        message: "Password salah",
                        path: "password"
                    }]
                })
            }
        }

        let redirect = 'member_dashboard'

        if (cekUser.role != 'member') {
            return res.json({
                success: false,
                message: "Akun tidak di temukan"
            })
        }

        if (!cekUser.verifiedAt) {
            let codeOTP = generateCodeOTP(4)
            const verifyToken = jwt.sign({ otp: codeOTP }, process.env.ACCESS_TOKEN_SECRET, {
                expiresIn: '1m'
            });

            await Users.update({
                verifyToken: verifyToken
            }, {
                where: {
                    id: cekUser.id
                }
            })

            const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT, process.env.SMTP_SECURITY)
            transports.sendMail({
                from: `Wiku ${process.env.SMTP_USERNAME}`,
                to: cekUser.email,
                subject: 'Verifikasi Akun Anda',
                context: {
                    name: cekUser.name || null,
                    otp: codeOTP
                },
                template: 'verify_email',
            });
            redirect = 'bussiness_form_otp'
        }

        let response = {
            success: true,
            redirect: redirect,
            message: "Login berhasil",
            userId: cekUser.id,
            accessToken: cekUser.accessToken,
        }

        const member = await Member.findOne({
            where: {
                userId: cekUser.id
            }
        })
        response['serviceType'] = member?.['memberType']

        return res.json(response)
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors
            })
        } else {
            return res.status(400).json({
                success: false,
                message: "Login gagal",
            })
        }
    }
}


export const checkVerified = async (req, res) => {
    try {
        const getUser = await Users.findByPk(req.userChildId || req.userId)
        const getPermission = await UserPermissions.findOne({
            where: {
                userId: getUser.id
            },
            raw: true,
            nest: true
        })

        let redirect = 'register_step_one'
        if (getPermission) {
            let tampungData = []
            let dataPermission = dataPermissionLogin()
            let permission = getPermission?.['name'] ? getPermission.name.split(',') : []
            permission.forEach(item => {
                if (dataPermission.includes(item)) {
                    tampungData.push(item)
                }
            })
            if (tampungData.length == 0) {
                return res.json({
                    success: false,
                    message: "Anda tidak memiliki izin untuk membuka halaman ini"
                })
            } else {
                redirect = tampungData[0]
            }
        }

        if (getUser.verifiedAt) {
            return res.json({
                success: true,
                message: 'User verified',
                redirect: redirect
            })
        } else {
            return res.json({
                success: false,
                message: 'User not verified',
                redirect: redirect
            })
        }
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}

export const Register = async (req, res) => {
    const { name, email, password, whatsappNo = null, select_by, credential } = req.body
    let errorsAll = []
    const salt = await bcrypt.genSalt()
    let userId = null
    try {
        if (select_by === 'input') {

            await Users.build({ name, email, password }).validate();

            const userCreate = await Users.create({
                name: name,
                email: email,
                password: await bcrypt.hash(password, salt),
                role: 'vendor',
                roleName: 'Full Admin'
            })
            userId = userCreate.id
            await UserPermissions.create({
                name: listPermission.toString(),
                userId: userCreate.id,
            })

            await RekeningVendor.create({
                balance: 0,
                vendorPaymentType: 'default',
                userId: userCreate.id
            })

            let vendorCode = generateCodeCustomer(5)

            const createCompany = await CompanyInformation.create({
                userId: userCreate.id,
                email: email,
                vendorCode: vendorCode,
                whatsappNo: whatsappNo,
                status: 1,
            });


            let dataSecret = {
                userId: userCreate.id,
                companyId: createCompany.id,
                name, email,
                role: 'vendor',
                password
            }

            let codeOTP = generateCodeOTP(4)
            const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
            const verifyToken = jwt.sign({ otp: codeOTP }, process.env.ACCESS_TOKEN_SECRET, {
                expiresIn: '10m'
            });

            const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT, process.env.SMTP_SECURITY)
            transports.sendMail({
                from: `Wiku ${process.env.SMTP_USERNAME}`,
                to: userCreate.email,
                subject: 'Verifikasi Akun Anda',
                context: {
                    name: userCreate.name || null,
                    otp: codeOTP
                },
                template: 'verify_email',
            });

            await Users.update({
                accessToken: accessToken,
                verifyToken: verifyToken
            }, {
                where: {
                    id: userCreate.id
                }
            })

            return res.status(201).json({
                success: true,
                message: "Successfully created",
                accessToken,
                userId: userCreate.id
            })
        } else {
            const clientGoogle = new OAuth2Client(process.env.APP_GOOGLE_CLIENT_SECRET);
            const ticket = await clientGoogle.verifyIdToken({
                idToken: credential,
                audience: process.env.APP_GOOGLE_CLIENT_ID,
            });
            let payloadUser = ticket.getPayload()
            const userCreate = await Users.create({
                name: payloadUser.name,
                email: payloadUser.email,
                verifiedAt: new Date(),
                imageProfile: payloadUser.picture,
                password: await bcrypt.hash('tYh&)Wm1g#@!Rk3S2K4', salt),
                role: 'vendor',
                roleName: 'Full Admin'
            })

            await UserPermissions.create({
                name: listPermission.toString(),
                userId: userCreate.id,
            })

            await RekeningVendor.create({
                balance: 0,
                vendorPaymentType: 'default',
                userId: userCreate.id
            })

            let dataSecret = {
                userId: userCreate.id,
                name, email,
                role: 'vendor',
            }

            const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);

            await Users.update({
                accessToken: accessToken,
            }, {
                where: {
                    id: userCreate.id
                }
            })

            await CompanyInformation.create({
                userId: userCreate.id,
                email: email,
                vendorCode: vendorCode,
                whatsappNo: whatsappNo,
                status: 1,
            });

            return res.status(201).json({
                success: true,
                message: "Successfully created",
                accessToken,
                userId: userCreate.id
            })
        }
    } catch (error) {
        if (userId) {
            await Users.destroy({
                where: {
                    id: userId
                }
            })
        }
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError' || error['name'] == 'SequelizeUniqueConstraintError') {
            errorsAll = errorsAll.concat(error.errors.map(item => {
                return {
                    message: item.message,
                    path: item.path
                }
            }))

            return res.status(400).json({
                success: false,
                message: error['name'],
                error: errorsAll
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}


export const LogOut = async (req, res) => {
    try {
        const userId = req['userChildId'] ? req['userChildId'] : req['userId']
        if (userId) {
            await UserSubscribtion.destroy({
                where: {
                    userId: Number(userId)
                }
            })
        }
        return res.json({
            success: true
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}


export const updateImageProfile = async (req, res) => {
    try {
        // return res.json(req.files)
        const userId = req.body.userId
        const cekImage = await Users.findOne({
            where: {
                id: Number(userId)
            },
            raw: true,
            nest: true
        })
        // return res.json(cekImage)
        if (cekImage.imageProfile && cekImage.imageProfile.includes('firebasestorage')) {
            let files = cekImage.imageProfile.split('/')[5]
            await deleteFileFromFirebase(`profile/${files.split('?')[0]}`)
        }

        const imageProfile = req.files.imageProfile
        const times = new Date().getTime();
        let mimes = imageProfile.mimetype.split('/')[1]
        const uploads = await uploadFileFireBase(imageProfile.tempFilePath, `profile/${times}.${mimes}`)
        if (uploads.success) {
            await Users.update({
                imageProfile: uploads.url
            }, {
                where: {
                    id: Number(userId)
                }
            })
        }

        return res.json(uploads)
    } catch (error) {
        console.log(error, 'ini error nya')
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}

export const getNotification = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 5
        } = req.query
        const getUser = await Users.findByPk(req['userChildId'] || req.userId)
        const countUnRead = await Notification.count({
            where: {
                userId: req['userChildId'] ? req.userChildId : req.userId,
                readAt: null
            }
        })

        let getNotif = await Notification.findAndCountAll({
            where: {
                userId: req['userChildId'] ? req.userChildId : req.userId
            },
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
            raw: true,
            nest: true,
        })

        getNotif['totalUnRead'] = countUnRead

        return res.json({
            success: true,
            data: getNotif,
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const readNotification = async (req, res) => {
    try {
        const notifId = req.params.id
        await Notification.update({
            readAt: new Date()
        }, {
            where: {
                id: notifId
            }
        })

        return res.json({
            success: true,
            message: "Notifikasi berhasil di baca"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const readALlNotification = async (req, res) => {
    try {
        await Notification.update({
            readAt: new Date()
        }, {
            where: {
                userId: req.userId
            }
        })

        return res.json({
            success: true,
            message: "Notifikasi di tandai sebagai di baca"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const refreshTokenData = async (req, res) => {
    try {
        let dataUser = {}
        const cekUsers = await Users.findOne({
            where: {
                id: req.userChildId || req.userId
            }
        })
        console.log(req.userId, 'lala')
        // return res.json(cekUsers)
        if (!cekUsers) {
            return res.status(401).json({
                success: false,
                message: "User tidak di temukan"
            })
        }

        let redirect = 'member_dashboard'
        if (req.role === 'member') {
            dataUser = await Member.findOne({
                attributes: ['customerCode', 'hotspotId', 'username', 'password', 'isolir', 'status'],
                where: {
                    id: req.memberId
                },
                include: {
                    model: Users,
                    attributes: ['name', 'email', 'role']
                }
            })
        }

        if (req.role == 'vendor') {
            redirect = 'vendor_dashboard'
            // const routerSession = JSON.parse(decryptSession(req.headers['session']));
            dataUser = await CompanyInformation.findOne({
                attributes: ['vendorCode', 'name', 'email', 'whatsappNo', 'vendorLogo', 'userId', 'address', 'status', 'shopDescription', 'bannerImage', 'timeZone'],
                where: {
                    userId: req.userId
                },
                raw: true,
                nest: true
            })

            const getUser = await Users.findOne({
                where: {
                    id: req.userChildId ?? req.userId
                },
                attributes: ['name', 'email', 'role', 'roleName', 'imageProfile', 'id'],
                raw: true,
                nest: true
            })

            // return res.json(dataUser)
            if (dataUser) {
                dataUser['user'] = getUser
                const userPermissions = await UserPermissions.findOne({
                    where: {
                        userId: getUser.id
                    },
                    raw: true,
                    nest: true
                })
                dataUser['permission'] = userPermissions.name.split(',')
                const CekRekening = await RekeningVendor.findOne({
                    where: {
                        userId: req.userId
                    }
                })
                dataUser['vendorPaymentType'] = CekRekening?.['vendorPaymentType']
                let tampungData = []
                let dataPermission = dataPermissionLogin()

                let permission = userPermissions?.['name'] ? userPermissions.name.split(',') : []
                permission.forEach(item => {
                    if (dataPermission.includes(item)) {
                        tampungData.push(item)
                    }
                })

                if (tampungData.length == 0) {
                    return res.json({
                        success: false,
                        message: "Anda tidak memiliki izin untuk membuka halaman ini"
                    })
                } else {
                    redirect = tampungData[0]
                }
            }

            if (!dataUser || !dataUser?.['name']) {
                redirect = 'register_step_one'
            } else {
                let getVendorSubscribe = await VendorSubscription.findOne({
                    where: {
                        userId: req.userId
                    },
                })
                if (getVendorSubscribe) {
                    const getPackages = await Package.findOne({
                        where: {
                            id: getVendorSubscribe.packageId
                        }
                    })

                    if (dataUser) {
                        dataUser['vendorTypePackage'] = getPackages.slug
                        dataUser['packageId'] = getPackages.id
                        dataUser = { ...dataUser, ...getVendorSubscribe.dataValues }
                    }
                }
                if (!getVendorSubscribe) {
                    redirect = 'register_step_two'
                }
            }
        }

        if (req.role == 'admin') {
            redirect = 'admin_dashboard'
            dataUser = await Users.findOne({
                where: {
                    id: req.userId
                },
                attributes: ['id', 'name', 'email', 'role', 'imageProfile']
            })
        }

        if (req.role == 'member') {
            dataUser = await Users.findOne({
                where: {
                    id: req.userId
                },
                attributes: ['id', 'name', 'email', 'role', 'imageProfile']
            })
            const getMember = await Member.findOne({
                where: {
                    userId: dataUser.id
                },
                include: {
                    model: VendorPackage,
                    required: false
                }
            })

            dataUser.dataValues['member'] = getMember

            const getVendor = await Vendor.findByPk(getMember.vendorId, {
                attributes: ['id', 'name', 'bannerImage', 'vendorLogo', 'userId']
            })

            if (getVendor) {
                dataUser.dataValues['vendor'] = await CompanyInformation.findOne({
                    where: {
                        userId: getVendor.userId
                    }
                })
            }
        }

        if (req.role == 'reseller') {
            redirect = 'reseller_dashboard'
            dataUser = await Users.findOne({
                where: {
                    id: req.userId
                },
                attributes: ['id', 'name', 'email', 'role', 'imageProfile', 'userId']
            })

            dataUser.dataValues['permission'] = await UserPermissions.findOne({
                where: {
                    userId: req.userId
                },
                raw: true,
                nest: true
            })

            dataUser.dataValues['vendor'] = await CompanyInformation.findOne({
                where: {
                    userId: dataUser.userId
                },
                attributes: ['id', 'name', 'vendorCode', 'email', 'whatsappNo', 'vendorLogo', 'address'],
            })
        }

        const cekUser = await Users.findOne({
            where: {
                id: req.userChildId ?? req.userId
            }
        })

        if (cekUser) {
            if (!cekUser.verifiedAt) {
                redirect = 'bussiness_form_otp'
            }
        }
        return res.json({
            success: true,
            redirect: redirect,
            role: req.role,
            users: dataUser,
            userId: req.userId
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const verifyOTp = async (req, res) => {
    try {
        const { valueOtp } = req.body
        const getUser = await Users.findOne({
            where: {
                id: req.userChildId ?? req.userId
            }
        })
        // return res.json(getUser)
        const getComopany = await CompanyInformation.findOne({
            where: {
                userId: getUser.userId || getUser.id
            }
        })

        jwt.verify(getUser.verifyToken, process.env.ACCESS_TOKEN_SECRET, async (err, decoded) => {
            if (err) {
                if (err.name === 'TokenExpiredError') {
                    return res.json({
                        success: false,
                        message: "Token has expired"
                    })
                } else {
                    return res.json({
                        success: false,
                        message: "Token is invalid"
                    })
                }
            } else {
                if (decoded.otp === valueOtp) {
                    await Users.update({
                        verifiedAt: new Date(),
                        verifyToken: null
                    }, {
                        where: {
                            id: getUser.id
                        }
                    })

                    let redirect = 'register_step_one'
                    if (req.userChildId) {
                        const getPermission = await UserPermissions.findOne({
                            where: {
                                userId: getUser.id
                            }
                        })
                        redirect = 'vendor_dashboard'
                        let tampungData = []
                        let dataPermission = dataPermissionLogin()
                        let permission = getPermission?.['name'] ? getPermission.name.split(',') : []
                        permission.forEach(item => {
                            if (dataPermission.includes(item)) {
                                tampungData.push(item)
                            }
                        })
                        if (tampungData.length == 0) {
                            return res.json({
                                success: false,
                                message: "Anda tidak memiliki izin untuk membuka halaman ini"
                            })
                        } else {
                            redirect = tampungData[0]
                        }
                    } else {
                        if (getComopany.name && getUser.role == 'vendor') {
                            redirect = 'vendor_dashboard'
                        }
                    }

                    if (getUser.role == 'reseller') {
                        redirect = 'reseller_dashboard'
                    }

                    return res.json({
                        success: true,
                        redirect: redirect,
                        message: "Verifikasi berhasil"
                    })
                } else {
                    return res.json({
                        success: false,
                        message: "Kode OTP salah"
                    })
                }
            }
        });
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const generateCodeOtp = async (req, res) => {
    try {
        let codeOTP = generateCodeOTP(4)
        const verifyToken = jwt.sign({ otp: codeOTP }, process.env.ACCESS_TOKEN_SECRET, {
            expiresIn: '10m'
        });

        const cekUsers = await Users.findOne({
            where: {
                id: req.userChildId ?? req.userId
            },
            raw: true,
            nest: true
        })

        const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT, process.env.SMTP_SECURITY)
        transports.sendMail({
            from: `Wiku ${process.env.SMTP_USERNAME}`,
            to: cekUsers.email,
            subject: 'Verifikasi Akun Anda',
            context: {
                name: cekUsers.name || null,
                otp: codeOTP
            },
            template: 'verify_email',
        });

        await Users.update({
            verifyToken: verifyToken
        }, {
            where: {
                id: cekUsers.id
            }
        })

        return res.json({
            success: true,
            message: "Kode OTP berhasil di kirim ke email anda"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const ForgotPasswords = async (req, res) => {
    try {
        const { email } = req.body
        if (!email) {
            return res.json({
                success: false,
                message: "Email wajib di isi"
            })
        }

        const cekEmail = await Users.findOne({
            where: {
                email: email
            },
            raw: true,
            nest: true
        })

        if (!cekEmail) {
            return res.json({
                success: false,
                message: "Email belum terdaftar"
            })
        }

        const resetToken = jwt.sign({ email: email, userId: cekEmail.id }, process.env.ACCESS_TOKEN_SECRET, {
            expiresIn: '10m'
        });

        await Users.update({
            resetToken: resetToken
        }, {
            where: {
                id: cekEmail.id
            }
        })

        const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT, process.env.SMTP_SECURITY)
        transports.sendMail({
            from: `Wiku ${process.env.SMTP_USERNAME}`,
            to: cekEmail.email,
            subject: 'Ubah Password',
            context: {
                title: "Permintaan Ubah Password",
                text: "Kami menerima permintaan untuk mengatur ulang kata sandi akun Anda. Untuk mengatur ulang kata sandi, silakan klik tombol di bawah ini.",
                name: cekEmail.name,
                verifyUrl: `${process.env.HOST_FRONTEND}/reset_password?resetToken=${resetToken}`,
                textFooter: "Jika Anda tidak meminta pengaturan ulang kata sandi ini, harap segera menghubungi adeabdurahman7@gmail.com"
            },
            template: 'forgot_password',
        });

        return res.json({
            success: true,
            message: "Verifikasi berhasil di kirim ke email anda."
        })

    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}

export const checkResetToken = async (req, res) => {
    try {
        const { resetToken } = req.body
        const cekUsers = await Users.findOne({
            where: {
                resetToken: resetToken
            }
        })

        if (!cekUsers) {
            return res.json({
                success: false,
                message: "Link ubah password sudah kadaluarsa"
            });
        }

        jwt.verify(resetToken, process.env.ACCESS_TOKEN_SECRET, async (err, decode) => {
            if (err) {
                return res.json({
                    success: false,
                    message: "Link ubah password sudah kadaluarsa"
                });
            } else {
                return res.json({
                    success: true,
                    message: "Link active"
                });
            }
        });
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}

export const ResetPasswords = async (req, res) => {
    try {
        let validator = []
        const { newPassword, confirmPassword, resetToken } = req.body

        if (!resetToken) {
            validator.push({
                path: 'newPassword',
                message: 'Token tidak di temukan'
            })
        }

        await jwt.verify(resetToken, process.env.ACCESS_TOKEN_SECRET);

        if (!newPassword) {
            validator.push({
                path: 'newPassword',
                message: 'Password wajib di isi'
            })
        }

        if (!confirmPassword) {
            validator.push({
                path: 'confirmPassword',
                message: 'Konfirmasi password wajib di isi'
            })
        }

        if (newPassword !== confirmPassword) {
            validator.push({
                path: 'confirmPassword',
                message: 'Konfirmasi password tidak sesuai'
            })
        }

        if (validator.length > 0) {
            return res.json({
                success: false,
                message: 'Validasi Gagal',
                error: validator
            })
        }

        const salt = await bcrypt.genSalt()
        const getUsers = await Users.findOne({
            where: {
                resetToken: resetToken
            },
            raw: true,
            nest: true
        })

        await Users.update({
            resetToken: null,
            password: await bcrypt.hash(newPassword, salt)
        }, {
            where: {
                id: getUsers.id
            }
        })

        return res.json({
            success: true,
            message: "Password berhasil di ubah."
        })

    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}
