import ChartOfAccount from "../../models/ChartOfAccount.js";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import Users from "../../models/Users.js";

// READ - List Chart of Accounts
export const listCoa = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
            orderBy = 'createdAt',
            shortBy = 'DESC',
            accountType = null
        } = req.query;

        let whereCondition = {};

        const getUsers = await Users.findAll({
            where: {
                userId: req.userId
            }
        })

        if (search) {
            whereCondition = {
                [Op.and]: [
                    {
                        [Op.or]: [
                            { accountNo: { [Op.like]: `%${search}%` } },
                            { accountName: { [Op.like]: `%${search}%` } },
                            { accountType: { [Op.like]: `%${search}%` } },
                            { description: { [Op.like]: `%${search}%` } },
                        ]
                    },
                    {
                        [Op.or]: [
                            { userId: null },
                            {
                                userId: {
                                    [Op.in]: [req.userId, ...getUsers.map(item => item.id)]
                                }
                            }
                        ]
                    }
                ]
            };
        } else {
            whereCondition = {
                [Op.or]: [
                    { userId: null },
                    {
                        userId: {
                            [Op.in]: [req.userId, ...getUsers.map(item => item.id)]
                        }
                    }
                ]
            };
        }

        const whereAll = {
            where: whereCondition,
            order: [[orderBy, shortBy]],
        };

        if (accountType) {
            whereAll.where['accountType'] = accountType
        }

        if (page !== null) {
            whereAll.limit = Number(pageSize);
            whereAll.offset = (Number(page) - 1) * Number(pageSize);
        }

        const coaLists = await ChartOfAccount.findAndCountAll(whereAll);

        return res.json({
            success: true,
            data: coaLists,
        });
    } catch (error) {
        console.log(error);
        Sentry.captureException(error?.response ? JSON.stringify(error.response.data) : error);
        return res.json({
            success: false,
            message: error.toString(),
        });
    }
};

// CREATE - Create Chart of Account
export const createCoa = async (req, res) => {
    const { accountNo, accountName, description, accountType } = req.body;
    let validateData = [];
    try {
        const checkCoa = await ChartOfAccount.findOne({
            where: {
                accountNo,
                [Op.or]: [
                    { userId: req.userId },
                    { userId: null },
                ]
            }
        })
        // return res.json(checkCoa)
        if (checkCoa) {
            return res.status(400).json({
                success: false,
                message: "Data rekening sudah ada",
            });
        }

        await ChartOfAccount.build({ accountNo, accountName, accountType }).validate();

        const createCoas = await ChartOfAccount.create({
            accountNo,
            accountName,
            accountType,
            description,
            userId: req.userId,
        });

        return res.json({
            success: true,
            message: "Data berhasil ditambahkan",
            data: createCoas,
        });
    } catch (error) {
        Sentry.captureException(error?.response ? JSON.stringify(error.response.data) : error);
        if (error.name === 'SequelizeValidationError') {
            validateData = error.errors.map(item => ({
                message: item.message,
                path: item.path,
            }));
        }

        return res.status(400).json({
            success: false,
            message: error.name ?? '',
            error: validateData.length > 0 ? validateData : error.toString(),
        });
    }
};

// READ - Detail Chart of Account
export const getCoaDetail = async (req, res) => {
    try {
        const coa = await ChartOfAccount.findOne({
            where: {
                id: req.params.id,
                [Op.or]: [{ userId: null }, { userId: req.userId }]
            }
        });

        if (!coa) {
            return res.status(404).json({
                success: false,
                message: "Data tidak ditemukan",
            });
        }

        return res.json({
            success: true,
            data: coa,
        });
    } catch (error) {
        Sentry.captureException(error);
        return res.status(500).json({
            success: false,
            message: error.toString(),
        });
    }
};

// UPDATE - Update Chart of Account
export const updateCoa = async (req, res) => {
    const { accountNo, accountName, description, accountType } = req.body;
    let validateData = [];

    try {
        const coa = await ChartOfAccount.findOne({
            where: {
                id: req.params.id,
                [Op.or]: [{ userId: null }, { userId: req.userId }]
            }
        });

        if (!coa) {
            return res.status(400).json({
                success: false,
                message: "Data tidak ditemukan",
            });
        }

        const getCoaMore = await ChartOfAccount.findOne({
            where: {
                accountNo: accountNo,
                id: {
                    [Op.not]: req.params.id
                }
            }
        })

        if (getCoaMore) {
            return res.status(400).json({
                success: false,
                message: 'Data rekening sudah terdaftar sebelumnya.'
            })
        }

        await ChartOfAccount.build({ accountNo, accountName, accountType }).validate();

        await coa.update({
            accountNo,
            accountName,
            accountType,
            description,
        });

        return res.json({
            success: true,
            message: "Data berhasil diperbarui",
            data: coa,
        });
    } catch (error) {
        Sentry.captureException(error);
        if (error.name === 'SequelizeValidationError') {
            validateData = error.errors.map(item => ({
                message: item.message,
                path: item.path,
            }));
        }

        return res.status(400).json({
            success: false,
            message: error.name ?? '',
            error: validateData.length > 0 ? validateData : error.toString(),
        });
    }
};

// DELETE - Delete Chart of Account
export const deleteCoa = async (req, res) => {
    try {
        const coa = await ChartOfAccount.findOne({
            where: {
                id: req.params.id,
                [Op.or]: [{ userId: null }, { userId: req.userId }]
            }
        });

        if (!coa) {
            return res.status(404).json({
                success: false,
                message: "Data tidak ditemukan",
            });
        }

        const getJournal = await JournalVoucherDetail.findOne({
            where: {
                chartOfAccountId: coa.id
            }
        })

        if (getJournal) {
            return res.status(404).json({
                success: false,
                message: "Tidak dapat di hapus karna sudah terhubung dengan transaksi",
            });
        }

        await coa.destroy();

        return res.json({
            success: true,
            message: "Data berhasil dihapus",
        });
    } catch (error) {
        Sentry.captureException(error);
        return res.status(500).json({
            success: false,
            message: error.toString(),
        });
    }
};
