import axios from "axios";
import * as Sentry from "@sentry/node"
import { decryptData, generateInvoiceIDCustomer, setExpiresDatePlif } from "./HelperAll.js";
import HistoryPayment from "../models/HistoryPayment.js";
import LogActivity from "../models/LogActivity.js";
import { DateTime, Duration } from "luxon";
import crypto from "crypto"
import qs from "qs";

export const getBalanceFlip = async (vendor) => {
    let baseURrl = process.env.NODE_ENV == 'development' ?
        'https://bigflip.id/big_sandbox_api/v2/general/balance' :
        'https://bigflip.id/api/v2/general/balance'

    const btoaEncode = btoa(`${decryptData(vendor.key1)}:`)
    const config = {
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Basic ' + btoaEncode
        }
    };
    try {
        const getBalances = await axios.get(baseURrl, config)
        return {
            success: true,
            data: getBalances.data['balance']
        }
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}


export const getBalanceMidtrans = async (vendor) => {
    let baseURrl = 'https://app.midtrans.com/v1/balance'

    const btoaEncode = btoa(`Mid-server-REDACTED:`)
    try {
        const getBalances = await axios.get(baseURrl, {
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Authorization": `Basic ${btoaEncode}`
            }
        })
        return {
            success: true,
            data: getBalances.data
        }
    } catch (error) {
        console.log(error)
        // Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}

export const getBalanceXendit = async (vendor) => {
    let baseURrl = 'https://api.xendit.co/balance'
    const btoaEncode = btoa(`${decryptData(vendor.key1)}:`)
    try {
        const getBalances = await axios.get(baseURrl, {
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Authorization": `Basic ${btoaEncode}`
            }
        })
        return {
            success: true,
            data: getBalances.data['balance']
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

export const setPaymentDefault = async (req) => {
    try {
        const { members, akhirBulan, amount, history } = req

        const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`)
        let baseURrl = process.env.NODE_ENV == 'development' ?
            'https://bigflip.id/big_sandbox_api/v2/pwf/bill' :
            'https://bigflip.id/api/v2/pwf/bill'

       
        let isSame = false
        if (akhirBulan == 0) {
            isSame = true
        }

        let newDate = DateTime.now().setZone('Asia/Jakarta').plus({ month : 1 }).toFormat('yyyy-MM-dd HH:mm')
       
        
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
                type: "MULTIPLE",
                step: "2",
                redirect_url: "https://wiku.my.id/member_payment?code=" + history.invoiceId,
                sender_name: members.user.name,
                sender_email: members.user.email,
                amount: amount,
                expired_date: isSame ? newDate : setExpiresDatePlif(akhirBulan),
                is_address_required: 0,
                is_phone_number_required: 0,
            })
        }

        let output = {
            success: false,
            paymentUrl: null
        }

        await axios.request(config)
            .then(async (response) => {
                await HistoryPayment.update({
                    paymentId: response.data.link_id,
                    paymentUrl: "https://" + response.data.link_url,
                    payload: JSON.stringify(response.data),
                }, {
                    where: {
                        id: history.id
                    }
                });
                output['success'] = true
                output['paymentUrl'] = "https://" + response.data.link_url
            }).catch(error => {
                output['message'] = error.response ? error.response.data : error.toString()
            })

        return output
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}


export const setPaymentFlip = async (req) => {
    try {
        const { vendor, members, amount, akhirBulan, history } = req
        const apiKey = decryptData(vendor.key1)
        const btoaEncode = btoa(`${apiKey}:`)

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
                type: 'SINGLE',
                step: "2",
                sender_name: members.user.name,
                sender_email: members.user.email,
                amount: amount,
                expired_date: setExpiresDatePlif(akhirBulan),
                is_address_required: 0,
                is_phone_number_required: 0,
            })
        }

        let output = {
            success: false
        }

        await axios.post(baseURrl, parameter, config)
            .then(async (response) => {
                await HistoryPayment.update({
                    paymentId: response.data.link_id,
                    paymentUrl: "https://" + response.data.link_url,
                    payload: JSON.stringify(response.data),
                }, {
                    where: {
                        id: history.id
                    }
                });
                output['success'] = true
                output['paymentUrl'] = "https://" + response.data.link_url
            }).catch(async (error) => {
                Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
                console.log(error.response.data, 'error flip')
                await LogActivity.create({
                    title: `Membuat Transaksi gagal`,
                    method: 'POST',
                    payload: JSON.stringify({
                        historyPaymentId: history.id,
                        vendorId: vendor.id
                    }),
                    action: 'member_payment_flip',
                    userId: vendor.userId
                })
                output['message'] = error.response ? error.response.data : error.toString()
            })

        return output
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}

export const setPaymentMidtrans = async (req) => {
    try {
        const { vendor, members, amount, akhirBulan, history } = req
        let baseURrl = process.env.NODE_ENV == 'development' ?
            'https://app.sandbox.midtrans.com/snap/v1/transactions' :
            'https://app.midtrans.com/snap/v1/transactions'

        const dateTime = DateTime.now().setZone('Asia/Jakarta');

        const parameter = {
            "transaction_details": {
                "order_id": history.invoiceId,
                "gross_amount": amount
            },
            "expiry": {
                "start_time": dateTime.toFormat("yyyy-MM-dd HH:mm:ss ZZZ"),
                "unit": "day",
                "duration": Number(akhirBulan)
            },
        }

        let output = {
            success: false
        }

        const serverKey = decryptData(vendor.key2)
        const btoaEncode = btoa(`${serverKey}:`)
        await axios.post(baseURrl, parameter, {
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Authorization": `Basic ${btoaEncode}`
            }
        }).then(async (response) => {
            await HistoryPayment.update({
                paymentId: response.data.token,
                paymentUrl: response.data.redirect_url,
                payload: JSON.stringify(response.data),
            }, {
                where: {
                    id: history.id
                }
            });
            if (response.data?.['redirect_url']) {
                output['success'] = true
                output['paymentUrl'] = response.data.redirect_url
            }
        }).catch(error => {
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            console.log(error.response.data, 'error midtrans')
            output['message'] = error.response ? error.response.data : error.toString()
        })
        return output
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}


export const setPaymentXendit = async (req) => {
    try {
        const { vendor, members, amount, akhirBulan, history } = req

        let baseURrl = 'https://api.xendit.co/v2/invoices'
        const tanggalSekarang = Duration.fromObject({ days: akhirBulan });
        const btoaEncode = btoa(`${decryptData(vendor.key1)}:`)
        const parameter = {
            "external_id": history.invoiceId,
            "amount": amount,
            "description": `Pembayaran bulan ${DateTime.now().setZone('Asia/Jakarta').toLocaleString({ month: 'long', year: 'numeric' })}`,
            "invoice_duration": tanggalSekarang.as('seconds'),
            "customer": {
                "given_names": members.user.name,
                "surname": members.username,
                "email": members.user.email,
                "mobile_number": members.whatsappNo,
                "currency": "IDR",
            },
            "success_redirect_url": "https://wiku.my.id/member_payment?=code" + history.invoiceId,
        }

        let output = {
            success: false
        }

        await axios.post(baseURrl, parameter, {
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Authorization": `Basic ${btoaEncode}`
            }
        }).then(async (response) => {
            await HistoryPayment.update({
                paymentId: response.data.id,
                paymentUrl: response.data.invoice_url,
                payload: JSON.stringify({
                    id: response.data.id,
                    external_id: response.data.external_id,
                    amount: response.data.amount,
                    invoice_url: response.data.invoice_url
                }),
            }, {
                where: {
                    id: history.id
                }
            });
            if (response.data?.['invoice_url']) {
                output['paymentUrl'] = response.data.invoice_url
                output['success'] = true
            }
        }).catch(error => {
            console.log(error)
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            output['message'] = error.response ? error.response.data : error.toString()
        })
        return output
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}


export const setPaymentTripay = async (req) => {
    try {
        const { vendor, members, amount, akhirBulan, history, paymentMethod } = req

        let baseURrl = process.env.NODE_ENV != 'development' ?
            'https://tripay.co.id/api-sandbox/transaction/create' :
            'https://tripay.co.id/api/transaction/create';

        let privateKey = `${decryptData(vendor.key2)}`;
        let merchantCode = 'T34661';
        let merchantRef = history.invoiceId;

        var signature = crypto.createHmac('sha256', privateKey)
            .update(merchantCode + merchantRef + amount)
            .digest('hex');

        let exipres = 1582855837
        const parameter = {
            "method": paymentMethod,
            "merchant_ref": merchantRef,
            "amount": amount,
            "customer_name": members.user.name,
            "customer_email": members.user.email,
            "customer_phone": members.whatsappNo,
            "order_items": [
                {
                    "name": "Langganan Internet",
                    "price": amount,
                    "quantity": 1
                }
            ],
            "expired_time": exipres,
            "signature": signature,
        }

        let output = {
            success: false
        }

        await axios.post(baseURrl, parameter, {
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Authorization": `Bearer ${decryptData(vendor.key1)}`
            }
        }).then(async (response) => {
            if (response.data.success) {
                await HistoryPayment.update({
                    paymentId: response.data.data.reference,
                    paymentUrl: response.data.data.checkout_url,
                    payload: JSON.stringify(response.data.data),
                }, {
                    where: {
                        id: history.id
                    }
                });
                output['success'] = true
                output['paymentUrl'] = response.data.data.checkout_url
            }
        }).catch(error => {
            // Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            output['message'] = error.response ? error.response.data.message : error.toString()
        })
        return output
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return {
            success: false,
            message: error.toString()
        }
    }
}