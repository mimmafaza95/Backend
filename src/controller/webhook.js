import * as Sentry from "@sentry/node"
import AccountList from "../models/AccountList.js"
import { Op } from "sequelize"
import HistoryPayment from "../models/HistoryPayment.js"
import VoucherGenerator from "../models/VoucherGenerator.js"
import { createJournalData, decryptData, generateRandomNumber } from "../helper/HelperAll.js"
import Vendor from "../models/Vendor.js"
import VendorMikrotik from "../models/VendorMikrotik.js"
import { RouterOSAPI } from 'node-routeros';
import { DateTime } from "luxon"
import WhatsappModule from "../models/WhatsappModule.js"
import { sendNotifUser } from "../helper/WebPush.js"
import VendorPackage from "../models/VendorPackage.js"
import MappingProfile from "../models/MappingProfile.js"
import CompanyInformation from "../models/CompanyInformation.js"

export const activateUsers = async (req, res) => {
    const { vendorCode, username, mac = null } = req.query
    try {
        if (vendorCode) {
            const getVendor = await Vendor.findOne({
                where: {
                    vendorCode: vendorCode,
                    status: 1
                },
                attributes: ['id', 'name', 'vendorMikrotikId','userId'],
                raw: true,
                nest: true
            })
            if (getVendor) {
                const getUsers = await AccountList.findOne({
                    where: {
                        username: username,
                        vendorId: {
                            [Op.like]: `%${getVendor.id}%`
                        },
                        memberId: null,
                        status: 0
                    },
                    include: {
                        model: VoucherGenerator,
                        required: true
                    },
                    raw: true,
                    nest: true
                })
                const getHistory = await HistoryPayment.findOne({
                    where: {
                        paymentType: 'purchase_voucher_generator',
                        name: username,
                        vendorId: getVendor.id
                    }
                })
                if (getUsers) {
                    await AccountList.update({
                        status: 1
                    }, {
                        where: {
                            id: getUsers.id
                        }
                    })

                    if (!getHistory) {
                        const invoiceId = `TICKET-${generateRandomNumber()}`
                        let bodyCreate = {
                            invoiceId: invoiceId,
                            title: "Pembelian Voucher",
                            name: username,
                            status: 'SUCCESS',
                            paymentType: 'purchase_voucher_generator',
                            paymentMethod: 'Cash',
                            referenceId: getUsers?.['id'] || null,
                            payload: JSON.stringify({ accountId: getUsers?.['id'] || username }),
                            amount: getUsers.voucher_generator?.['resellerId'] ? getUsers.voucher_generator.resellerPrice : getUsers.voucher_generator.price,
                            totalAmount: getUsers.voucher_generator?.['resellerId'] ? getUsers.voucher_generator.resellerPrice : getUsers.voucher_generator.price,
                            adminFee: 0,
                            vendorId: getVendor.id,
                            userId: getUsers.voucher_generator?.['resellerId'] ? getUsers.voucher_generator.resellerId : getUsers.voucher_generator.userId
                        }

                        const createHistory = await HistoryPayment.create(bodyCreate)
                        if (!getUsers.voucher_generator?.['resellerId']) {
                            await createJournalData(createHistory, getVendor.id, 'VG', '101', '303', 'in')
                        }
                    }
                } else {
                    // return res.json(getVendor)
                    if (getVendor.vendorMikrotikId) {
                        const getMikrotik = await VendorMikrotik.findByPk(getVendor.vendorMikrotikId)
                        if (getMikrotik) {
                            const clientMikrotik = new RouterOSAPI({
                                host: decryptData(getMikrotik.host),
                                port: decryptData(getMikrotik.port),
                                user: decryptData(getMikrotik.username),
                                password: decryptData(getMikrotik.password),
                                logging: true
                            });
                            
                            await clientMikrotik.connect()

                            let getUserList = await clientMikrotik.write('/ip/hotspot/user/print', [
                                `?name=${username}`
                            ])
                            
                            const getCompany = await CompanyInformation.findOne({
                                where : {
                                    userId : getVendor.userId
                                }
                            })

                            if (getUserList.length > 0) {
                                let userInfo = getUserList[0]

                                const getPackage = await VendorPackage.findOne({
                                    where : {
                                        companyInformationId : getCompany.id
                                    },
                                    include: [
                                        {
                                            model: MappingProfile,
                                            where: {
                                                profile: userInfo?.['profile'],
                                                vendorMikrotikId: getVendor.vendorMikrotikId
                                            },
                                            required : true
                                        }
                                    ],
                                })
                                // return res.json(getPackage)

                                if (getPackage && !getHistory) {
                                    const invoiceId = `TICKET-${generateRandomNumber()}`
                                    let bodyCreate = {
                                        invoiceId: invoiceId,
                                        title: "Pembelian Voucher",
                                        name: username,
                                        status: 'SUCCESS',
                                        paymentType: 'purchase_voucher_generator',
                                        paymentMethod: 'Cash',
                                        referenceId: null,
                                        payload: JSON.stringify({ accountId: username }),
                                        amount: getPackage.price,
                                        totalAmount: getPackage.price,
                                        adminFee: 0,
                                        vendorId: getVendor.id,
                                        userId: getVendor.userId
                                    }
                                    const createHistorys = await HistoryPayment.create(bodyCreate)
                                    await createJournalData(createHistorys, getVendor.id, 'VG', '101', '303', 'in')
                                }
                            }

                            await clientMikrotik.close()
                        }
                    }
                }
            }
        }

        return res.json({
            success: true,
            data: "success"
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



const setToLockMacAddress = async (req) => {
    const { vendorMikrotikId, user, mac } = req
    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: vendorMikrotikId
        }
    })
    try {
        if (getMikrotikConfig) {
            const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotikConfig.host),
                port: decryptData(getMikrotikConfig.port),
                user: decryptData(getMikrotikConfig.username),
                password: decryptData(getMikrotikConfig.password),
                logging: true
            });
            if (!mac) {
                await clientMikrotik.connect()

                let users = await clientMikrotik.write('/ip/hotspot/active/print', [
                    `?user=${user.username}`
                ]);

                let getUserList = await clientMikrotik.write('/ip/hotspot/user/print', [
                    `?name=${user.username}`
                ])

                if (users.length > 0 && getUserList.length > 0) {
                    const getProfile = await clientMikrotik.write('/ip/hotspot/user/profile/print', [
                        `?name=${user.profile}`
                    ])
                    console.log(getProfile, 'profile nya dapet')
                    // session-timeout
                    let macAddress = users[0]['mac-address']
                    console.log(macAddress, 'mac nya dapet')
                    if (macAddress && getProfile.length > 0) {
                        await clientMikrotik.write('/ip/hotspot/user/add', [
                            `=name=${macAddress}`,
                            `=password=${macAddress}`,
                            `=mac-address=${macAddress}`,
                            `=profile=${user.profile}`,
                        ])

                        const script = `
                            :if ([/ip hotspot user find name=${macAddress}] != "") do={
                            /ip hotspot user remove [find name=${macAddress}];
                            /ip hotspot active remove [find user=${macAddress}];
                            /system scheduler remove [find name=remove_user_${macAddress}];
                            }
                        `;

                        let sekarang = DateTime.now().toFormat('HH:mm:ss')
                        await clientMikrotik.write("/system/scheduler/add", [
                            `=name=remove_user_${macAddress}`,
                            `=start-time=${sekarang}`,
                            `=interval=${getProfile[0]['name']}`,
                            `=on-event=${script}`,
                            `=policy=read,write`,
                        ]);
                        await clientMikrotik.write('/ip/hotspot/user/remove', [
                            `=numbers=${getUserList[0]['.id']}`,
                        ])
                        console.log(sekarang, 'sekarang nya dapet')

                    }
                }
                await clientMikrotik.close()
            }

        } else {
            return {
                success: false
            }
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}


export const receiveUpdateDevice = async (req, res) => {
    try {
        const { params } = req.query
        const { type, deviceToken } = req.body
        if (params == '7h3W0rLd1nY0urH4n') {
            console.log(req.body, 'masuk erceive')
            const getDevice = await WhatsappModule.findOne({
                where: {
                    token: deviceToken
                }
            })
            await WhatsappModule.update({
                status: type == 'connected' ? 1 : 0
            }, {
                where: {
                    token: deviceToken
                }
            })

            const message = {
                icon: type == 'connected' ? 'success' : 'error',
                title: type == 'connected' ? 'Berhasil' : 'Whatsapp Disconnect',
                message: type == 'connected' ? `Whatsapp berhasil terhubung` : 'Whatsapp tidak terhubung',
                type: 'notif',
                isState: true,
                role: 'vendor',
                stateSetType: 'set',
                state: {
                    key: 'qrScan',
                    value: type == 'connected' ? 1 : 0
                },
                url: `${process.env.HOST_FRONTEND}/vendor/whatsapp_device`,
                isStore: true,
                store: ['vendor/getWhatsappDevice']
            };
            await sendNotifUser([getDevice.userId], message)

            return res.json({
                success: true,
                message: type == 'connected' ? 'Device berhasil terhubung' : 'Device Tidak Terhubung'
            })
        } else {
            return res.status(400).json({
                success: false,
                message: 'Forbidden'
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}