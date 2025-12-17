import * as Sentry from "@sentry/node"
import { DateTime } from "luxon";
import JournalVoucher from "../../models/JournalVoucher.js";
import { Op, Sequelize } from "sequelize";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import HistoryPayment from "../../models/HistoryPayment.js";


export const getProfitLoss = async (req, res) => {
    const { startDate, endDate, vendorId, resellerId } = req.body
    try {
        const start = DateTime.fromISO(startDate).startOf('month').toFormat('yyyy-MM-dd');
        const end = DateTime.fromISO(endDate).endOf('month').toFormat('yyyy-MM-dd');

        // return res.json({start,end})
        const listCoa = await ChartOfAccount.findAll({
            where: {
                accountType: {
                    [Op.in]: ['Pendapatan', 'Beban']
                }
            },
            attributes: ['id'],
            order: [['createdAt', 'DESC']],
            raw: true,
            nest: true
        })

        if (resellerId) {
            whereCondition = {
                userId: resellerId,
                transDate: {
                    [Op.between]: [start, end]
                }
            }
        }

        let outputAccount = []

        const journalVoucher = await JournalVoucher.findAll({
            attributes: ['transDate'],
            where: {
                vendorId: {
                    [Op.in]: vendorId
                },
                transDate: {
                    [Op.between]: [start, end]
                },
            },
            include: {
                model: JournalVoucherDetail,
                where: {
                    chartOfAccountId: {
                        [Op.in]: listCoa.map(item => item.id)
                    }
                },
                include: {
                    model: ChartOfAccount,
                    attributes: ['accountNo', 'accountType', 'accountName']
                }
            }
        })

        journalVoucher.forEach(item => {
            item.journal_voucher_details.forEach(dj => {
                outputAccount.push({
                    accountNo: dj.chart_of_account.accountNo,
                    accountName: dj.chart_of_account.accountName,
                    accountType: dj.chart_of_account.accountType,
                    amount: dj.amountType == 'CREDIT' ? parseFloat(dj.credit) : parseFloat(dj.debit)
                })
            })
        })

        let outputAll = []
        const grouped = outputAccount.reduce((acc, item) => {
            (acc[item.accountType] = acc[item.accountType] || []).push(item);
            return acc;
        }, {});
        let TotalLaba = 0
        let groupObj = Object.keys(grouped)
        for (let i = 0; i < groupObj.length; i++) {
            outputAll.push({
                accountNo: '',
                accountName: groupObj[i],
                amount: '',
                isTotal: false
            })

            let total = 0

            const groupedName = grouped[groupObj[i]].reduce((acc, item) => {
                if (!acc[item.accountName]) {
                    acc[item.accountName] = {
                        accountNo: item.accountNo,
                        data: []
                    };
                }
                acc[item.accountName].data.push(item);
                return acc;
            }, {});

            let ObjName = Object.keys(groupedName)
            ObjName.forEach(n => {
                let listName = {
                    accountNo: groupedName[n].accountNo,
                    accountName: n,
                    amount: 0,
                    isTotal: false
                }
                groupedName[n].data.forEach(am => {
                    total += parseFloat(am.amount)
                    if (am.accountType == 'Beban') {
                        TotalLaba -= parseFloat(am.amount)
                    } else {
                        TotalLaba += parseFloat(am.amount)
                    }
                    listName.amount += parseFloat(am.amount)
                })
                outputAll.push(listName)
            })

            outputAll.push({
                accountNo: '',
                accountName: `Total ${groupObj[i]}`,
                amount: total,
                isTotal: true
            })
        }

        outputAll.push({
            accountNo: '',
            accountName: `Laba/Rugi Bersih`,
            amount: TotalLaba,
            isTotal: true
        })

        if (journalVoucher.length > 0) {
            return res.json({
                success: true,
                data: outputAll,
            })
        } else {
            return res.json({
                success: false,
                data: [],
                message: 'Laporan tidak di temukan'
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(500).json({
            success: false,
            message: error.toString()
        })
    }
}


export const getCashFlow = async (req, res) => {
  const { startDate, endDate, vendorId } = req.body;

  try {
    const start = DateTime.fromISO(startDate)
      .startOf('month')
      .toFormat('yyyy-MM-dd');

    const end = DateTime.fromISO(endDate)
      .endOf('month')
      .toFormat('yyyy-MM-dd');

    /* =====================================================
     * 1. LABA / RUGI BERSIH
     * ===================================================== */
    const incomeExpense = await JournalVoucherDetail.findAll({
      attributes: [
        [Sequelize.col('chart_of_account.accountType'), 'accountType'],
        [Sequelize.fn('SUM', Sequelize.col('debit')), 'totalDebit'],
        [Sequelize.fn('SUM', Sequelize.col('credit')), 'totalCredit']
      ],
      include: [
        {
          model: ChartOfAccount,
          attributes: [],
          required: true
        },
        {
          model: JournalVoucher,
          attributes: [],
          required: true,
          where: {
            ...(vendorId ? { vendorId: { [Op.in]: vendorId } } : {}),
            transDate: { [Op.between]: [start, end] }
          }
        }
      ],
      where: {
        '$chart_of_account.accountType$': {
          [Op.in]: ['Pendapatan', 'Beban']
        }
      },
      group: ['chart_of_account.accountType'],
      raw: true
    });

    let netIncome = 0;
    for (const row of incomeExpense) {
      if (row.accountType === 'Pendapatan') {
        netIncome += Number(row.totalCredit || 0);
      }
      if (row.accountType === 'Beban') {
        netIncome -= Number(row.totalDebit || 0);
      }
    }

    /* =====================================================
     * 2. ASET & KEWAJIBAN (KAS SAJA)
     * ===================================================== */
    const assetLiability = await JournalVoucherDetail.findAll({
      attributes: [
        [Sequelize.col('chart_of_account.accountName'), 'accountName'],
        [Sequelize.col('chart_of_account.accountType'), 'accountType'],
        [Sequelize.fn('SUM', Sequelize.col('debit')), 'totalDebit'],
        [Sequelize.fn('SUM', Sequelize.col('credit')), 'totalCredit']
      ],
      include: [
        {
          model: ChartOfAccount,
          attributes: [],
          required: true
        },
        {
          model: JournalVoucher,
          attributes: [],
          required: true,
          where: {
            ...(vendorId ? { vendorId: { [Op.in]: vendorId } } : {}),
            transDate: { [Op.between]: [start, end] }
          }
        }
      ],
      where: {
        '$chart_of_account.accountType$': {
          [Op.in]: ['Aset', 'Kewajiban']
        }
      },
      group: [
        'chart_of_account.accountName',
        'chart_of_account.accountType'
      ],
      raw: true
    });

    let assets = [];
    let liabilities = [];
    let totalAsset = 0;
    let totalLiability = 0;

    for (const row of assetLiability) {
      const debit = Number(row.totalDebit || 0);
      const credit = Number(row.totalCredit || 0);

      if (row.accountType === 'Aset') {
        const amount = debit - credit;

        assets.push({
          accountName: row.accountName,
          amount,
          accountType: 'Aset',
          isTotal: false,
          isBold: false
        });

        totalAsset += amount;
      }

      if (row.accountType === 'Kewajiban') {
        const amount = credit - debit;

        liabilities.push({
          accountName: row.accountName,
          amount,
          accountType: 'Kewajiban',
          isTotal: false,
          isBold: false
        });

        totalLiability += amount;
      }
    }

    /* =====================================================
     * 3. SUSUN OUTPUT SESUAI FORMAT
     * ===================================================== */
    const result = [];

    // Laba Rugi Bersih
    result.push({
      accountName: 'Laba/Rugi Bersih',
      amount: netIncome,
      isBold: true,
      isTotal: true
    });

    // ASET
    result.push({
      accountName: 'Aset',
      amount: '',
      accountType: 'Aset',
      isTotal: false,
      isBold: true
    });

    result.push(...assets);

    result.push({
      accountName: 'Total Aset',
      amount: totalAsset,
      isBold: true,
      isTotal: true
    });

    // KEWAJIBAN
    result.push({
      accountName: 'Kewajiban',
      amount: '',
      accountType: 'Kewajiban',
      isTotal: false,
      isBold: true
    });

    result.push(...liabilities);

    result.push({
      accountName: 'Total Kewajiban',
      amount: totalLiability,
      isBold: true,
      isTotal: true
    });

    // SALDO AKHIR KAS
    result.push({
      accountName: 'Saldo Akhir Kas',
      amount: totalAsset,
      isBold: true,
      isTotal: true
    });

    return res.json({
      success: true,
      data: result
    });

  } catch (err) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: err.message
    });
  }
};




