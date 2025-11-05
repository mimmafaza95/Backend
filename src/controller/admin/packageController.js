
import * as Sentry from "@sentry/node";
import Package from "../../models/Package.js";
import PackageList from "../../models/PackageList.js";

export const getListPackage = async (req, res) => {
    try {
        const packages = await Package.findAll({
            include: {
                model: PackageList
            },
        });

        return res.json({
            success: true,
            data: packages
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


export const createPackage = async (req, res) => {
    const { name, price, slug, maxCustomer, maxRouter, maxSmtp, maxDevice, accessRadius, accessPushNotification, package_lists , autoSuspend , paymentCustom , termine } = req.body
    try {
        const createPackage = await Package.create({
            name,
            price,
            slug,
            maxCustomer,
            maxRouter,
            maxSmtp,
            maxDevice,
            accessRadius,
            autoSuspend,
            termine,
            paymentCustom,
            accessPushNotification
        })

        for (let i = 0; i < package_lists.length; i++) {
            if (package_lists[i].name != '' && package_lists[i].name != null) {
                await PackageList.create({
                    name: package_lists[i].name,
                    show: package_lists[i].show,
                    packageId: createPackage.id
                })
            }
        }

        return res.json({
            success: true,
            message: "Paket berhasil di tambahkan"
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


export const updatePackage = async (req, res) => {
    const packageId = req.params.id
    const { name, price, slug, maxCustomer,autoSuspend, paymentCustom, maxRouter, maxSmtp, maxDevice, accessRadius, accessPushNotification, package_lists , termine } = req.body
    try {
        await Package.update({
            name,
            price,
            slug,
            maxCustomer,
            maxRouter,
            maxSmtp,
            maxDevice,
            accessRadius,
            autoSuspend,
            paymentCustom,
            termine,
            accessPushNotification
        }, {
            where: {
                id: packageId
            }
        })

        const getPackageList = await PackageList.findAll({
            where: {
                packageId: packageId
            },
            raw: true,
            nest: true
        })

        for (let i = 0; i < getPackageList.length; i++) {
            const list = getPackageList[i]
            let searchList = package_lists.find(val => val.id == list.id)
            if (!searchList) {
                await PackageList.destroy({
                    where: {
                        id: list.id
                    }
                })
            }
        }

        for (let i = 0; i < package_lists.length; i++) {
            if (package_lists[i].name != '' && package_lists[i].name != null) {
                if (package_lists[i]?.['id']) {
                    await PackageList.update({
                        name: package_lists[i].name,
                        show: package_lists[i].show
                    }, {
                        where: {
                            id: package_lists[i].id
                        }
                    })
                } else {
                    await PackageList.create({
                        name: package_lists[i].name,
                        show: package_lists[i].show,
                        packageId: packageId
                    })
                }
            }
        }

        return res.json({
            success: true,
            message: "Paket berhasil di ubah"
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