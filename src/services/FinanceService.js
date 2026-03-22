import JournalVoucher from "../models/JournalVoucher.js";
import JournalVoucherDetail from "../models/JournalVoucherDetail.js";
import ChartOfAccount from "../models/ChartOfAccount.js";
import { Op, Sequelize } from "sequelize";

class FinanceService {
  /**
   * Calculates profit and loss for given vendors and date range.
   * Based on logic in reportController.js
   */
  static async getProfitLossData(startDate, endDate, vendorIds) {
    const listCoa = await ChartOfAccount.findAll({
      where: {
        accountType: {
          [Op.in]: ["Pendapatan", "Beban"],
        },
      },
      attributes: ["id"],
      order: [["createdAt", "DESC"]],
      raw: true,
      nest: true,
    });

    let outputAccount = [];

    const journalVoucher = await JournalVoucher.findAll({
      attributes: ["transDate"],
      where: {
        vendorId: {
          [Op.in]: vendorIds,
        },
        transDate: {
          [Op.between]: [startDate, endDate],
        },
      },
      include: {
        model: JournalVoucherDetail,
        where: {
          chartOfAccountId: {
            [Op.in]: listCoa.map((item) => item.id),
          },
        },
        include: {
          model: ChartOfAccount,
          attributes: ["accountNo", "accountType", "accountName"],
        },
      },
    });

    journalVoucher.forEach((item) => {
      item.journal_voucher_details.forEach((dj) => {
        outputAccount.push({
          accountNo: dj.chart_of_account.accountNo,
          accountName: dj.chart_of_account.accountName,
          accountType: dj.chart_of_account.accountType,
          amountType: dj.amountType,
          amount:
            dj.amountType == "CREDIT"
              ? parseFloat(dj.credit)
              : parseFloat(dj.debit),
        });
      });
    });

    let outputAll = [];
    const grouped = outputAccount.reduce((acc, item) => {
      (acc[item.accountType] = acc[item.accountType] || []).push(item);
      return acc;
    }, {});

    let TotalLaba = 0;
    let totalPendapatan = 0;
    let totalBeban = 0;

    let groupObj = Object.keys(grouped);
    for (let i = 0; i < groupObj.length; i++) {
      outputAll.push({
        accountNo: "",
        accountName: groupObj[i],
        amount: "",
        isTotal: false,
        isBold: true,
        isHeader: true,
      });

      let subTotal = 0;

      const groupedName = grouped[groupObj[i]].reduce((acc, item) => {
        if (!acc[item.accountName]) {
          acc[item.accountName] = {
            accountNo: item.accountNo,
            data: [],
          };
        }
        acc[item.accountName].data.push(item);
        return acc;
      }, {});

      let ObjName = Object.keys(groupedName);
      ObjName.forEach((n) => {
        let listName = {
          accountNo: groupedName[n].accountNo,
          accountName: n,
          amount: 0,
          isTotal: false,
        };
        groupedName[n].data.forEach((am) => {
          let value = parseFloat(am.amount);

          if (am.accountType == "Pendapatan") {
            if (am.amountType == "DEBIT") value = -value;
            TotalLaba += value;
            totalPendapatan += value;
          } else if (am.accountType == "Beban") {
            if (am.amountType == "CREDIT") value = -value;
            TotalLaba -= value;
            totalBeban += value;
          }

          subTotal += value;
          listName.amount += value;
        });
        outputAll.push(listName);
      });

      outputAll.push({
        accountNo: "",
        accountName: `Total ${groupObj[i]}`,
        amount: subTotal,
        isTotal: true,
        isBold: true,
      });
    }

    outputAll.push({
      accountNo: "",
      accountName: `Laba/Rugi Bersih`,
      amount: TotalLaba,
      isTotal: true,
      isBold: true,
    });

    return {
      outputAll,
      summary: {
        totalPendapatan,
        totalBeban,
        labaRugiBersih: TotalLaba,
      },
      hasData: journalVoucher.length > 0,
    };
  }

  /**
   * Calculates cash flow for given vendors and date range.
   * Based on logic in reportController.js
   */
  static async getCashFlowData(startDate, endDate, vendorIds) {
    // 1. Get Cash & Bank Accounts
    const cashAccounts = await ChartOfAccount.findAll({
      where: {
        accountType: "Aset",
        [Op.and]: [
          { accountName: { [Op.notLike]: "%Piutang%" } },
          { accountName: { [Op.notLike]: "%PPN%" } },
          { accountName: { [Op.notLike]: "%Persediaan%" } },
          { accountName: { [Op.notLike]: "%Stok%" } },
        ],
      },
      attributes: ["id"],
      raw: true,
    });

    const cashIds = cashAccounts.map((a) => a.id);
    if (cashIds.length === 0) return { hasData: false };

    // 2. Initial Balance
    const beginning = await JournalVoucherDetail.findOne({
      attributes: [
        [
          Sequelize.literal("SUM(IFNULL(debit,0) - IFNULL(credit,0))"),
          "amount",
        ],
      ],
      include: {
        model: JournalVoucher,
        attributes: [],
        where: {
          transDate: { [Op.lt]: startDate },
          vendorId: { [Op.in]: vendorIds },
        },
      },
      where: {
        chartOfAccountId: { [Op.in]: cashIds },
      },
      raw: true,
    });

    const saldoAwal = parseFloat(beginning?.amount || 0);

    // 3. Get Vouchers in Period
    const vouchers = await JournalVoucher.findAll({
      where: {
        transDate: { [Op.between]: [startDate, endDate] },
        vendorId: { [Op.in]: vendorIds },
      },
      include: [
        {
          model: JournalVoucherDetail,
          include: [
            {
              model: ChartOfAccount,
              attributes: ["id", "accountName", "accountType", "accountNo"],
            },
          ],
        },
      ],
    });

    const operasiMasukMap = {};
    const operasiKeluarMap = {};
    const investasiMap = {};
    const pendanaanMap = {};

    let operasiNet = 0;
    let investasiNet = 0;
    let pendanaanNet = 0;

    const investasiKeywords = [
      "Peralatan",
      "Perlengkapan",
      "Kendaraan",
      "Gedung",
      "Tanah",
      "Mesin",
      "Inventaris",
      "Aset Tetap",
      "Investasi",
      "Pembelian Barang",
      "Kabel",
      "Router",
      "OLT",
      "Mikrotik",
      "Switching",
      "Pole",
      "Tiang",
    ];

    for (const v of vouchers) {
      const details = v.journal_voucher_details || [];
      if (!details.length) continue;

      const hasCash = details.some((d) => cashIds.includes(d.chartOfAccountId));
      if (!hasCash) continue;

      const contraLines = details.filter(
        (d) => !cashIds.includes(d.chartOfAccountId),
      );

      for (const line of contraLines) {
        const acc = line.chart_of_account;
        if (!acc) continue;

        const accName = acc.accountName;
        const accNo = acc.accountNo;
        const accType = acc.accountType;

        const cashImpact =
          parseFloat(line.credit || 0) - parseFloat(line.debit || 0);
        if (cashImpact === 0) continue;

        const isInvestasiKeyword = investasiKeywords.some((kw) =>
          accName.toLowerCase().includes(kw.toLowerCase()),
        );

        if (accType === "Pendapatan") {
          if (!operasiMasukMap[accName])
            operasiMasukMap[accName] = { amount: 0, accountNo: accNo };
          operasiMasukMap[accName].amount += cashImpact;
          operasiNet += cashImpact;
        } else if (accType === "Beban") {
          if (isInvestasiKeyword) {
            if (!investasiMap[accName])
              investasiMap[accName] = { amount: 0, accountNo: accNo };
            investasiMap[accName].amount += cashImpact;
            investasiNet += cashImpact;
          } else {
            if (!operasiKeluarMap[accName])
              operasiKeluarMap[accName] = { amount: 0, accountNo: accNo };
            operasiKeluarMap[accName].amount += cashImpact;
            operasiNet += cashImpact;
          }
        } else if (accType === "Aset") {
          if (isInvestasiKeyword) {
            if (!investasiMap[accName])
              investasiMap[accName] = { amount: 0, accountNo: accNo };
            investasiMap[accName].amount += cashImpact;
            investasiNet += cashImpact;
          } else {
            if (cashImpact > 0) {
              if (!operasiMasukMap[accName])
                operasiMasukMap[accName] = { amount: 0, accountNo: accNo };
              operasiMasukMap[accName].amount += cashImpact;
            } else {
              if (!operasiKeluarMap[accName])
                operasiKeluarMap[accName] = { amount: 0, accountNo: accNo };
              operasiKeluarMap[accName].amount += cashImpact;
            }
            operasiNet += cashImpact;
          }
        } else if (["Ekuitas", "Kewajiban"].includes(accType)) {
          if (!pendanaanMap[accName])
            pendanaanMap[accName] = { amount: 0, accountNo: accNo };
          pendanaanMap[accName].amount += cashImpact;
          pendanaanNet += cashImpact;
        }
      }
    }

    const saldoAkhir = saldoAwal + operasiNet + investasiNet + pendanaanNet;

    return {
      hasData: vouchers.length > 0,
      summary: {
        saldoAwal,
        operasiNet,
        investasiNet,
        pendanaanNet,
        saldoAkhir,
        arusKasBersih: operasiNet + investasiNet + pendanaanNet,
      },
      detail: {
        operasiMasuk: Object.entries(operasiMasukMap).map(([accountName, data]) => ({
          accountName,
          amount: data.amount,
        })),
        operasiKeluar: Object.entries(operasiKeluarMap).map(([accountName, data]) => ({
          accountName,
          amount: data.amount,
        })),
        investasi: Object.entries(investasiMap).map(([accountName, data]) => ({
          accountName,
          amount: data.amount,
        })),
        pendanaan: Object.entries(pendanaanMap).map(([accountName, data]) => ({
          accountName,
          amount: data.amount,
        })),
      },
    };
  }

  /**
   * Calculates balance sheet for given vendors and end date.
   * Based on logic in reportController.js
   */
  static async getBalanceSheetData(startDate, endDate, vendorIds) {
    const whereBase = {
      ...(vendorIds ? { vendorId: { [Op.in]: vendorIds } } : {}),
    };

    const accountBalances = await JournalVoucherDetail.findAll({
      attributes: [
        [Sequelize.col("chart_of_account.accountName"), "accountName"],
        [Sequelize.col("chart_of_account.accountType"), "accountType"],
        [Sequelize.col("chart_of_account.accountNo"), "accountNo"],
        [Sequelize.fn("SUM", Sequelize.literal("debit")), "totalDebit"],
        [Sequelize.fn("SUM", Sequelize.literal("credit")), "totalCredit"],
        [
          Sequelize.literal(
            `SUM(CASE WHEN journal_voucher.transDate < '${startDate}' THEN (IFNULL(credit, 0) - IFNULL(debit, 0)) ELSE 0 END)`,
          ),
          "retainedEarnings",
        ],
        [
          Sequelize.literal(
            `SUM(CASE WHEN journal_voucher.transDate >= '${startDate}' THEN (IFNULL(credit, 0) - IFNULL(debit, 0)) ELSE 0 END)`,
          ),
          "currentEarnings",
        ],
      ],
      include: [
        {
          model: ChartOfAccount,
          attributes: [],
          required: true,
        },
        {
          model: JournalVoucher,
          attributes: [],
          required: true,
          where: {
            ...whereBase,
            transDate: { [Op.lte]: endDate },
          },
        },
      ],
      group: [
        "chart_of_account.id",
        "chart_of_account.accountName",
        "chart_of_account.accountType",
        "chart_of_account.accountNo",
      ],
      raw: true,
    });

    let assets = [];
    let liabilities = [];
    let equity = [];

    let totalAsset = 0;
    let totalLiability = 0;
    let totalEquity = 0;
    let totalRetained = 0;
    let totalCurrent = 0;

    for (const row of accountBalances) {
      const debit = parseFloat(row.totalDebit || 0);
      const credit = parseFloat(row.totalCredit || 0);

      switch (row.accountType) {
        case "Aset":
          const assetVal = debit - credit;
          if (assetVal !== 0) {
            assets.push({
              accountNo: row.accountNo,
              accountName: row.accountName,
              amount: assetVal,
            });
            totalAsset += assetVal;
          }
          break;
        case "Kewajiban":
          const liabilityVal = credit - debit;
          if (liabilityVal !== 0) {
            liabilities.push({
              accountNo: row.accountNo,
              accountName: row.accountName,
              amount: liabilityVal,
            });
            totalLiability += liabilityVal;
          }
          break;
        case "Ekuitas":
          const equityVal = credit - debit;
          if (equityVal !== 0) {
            equity.push({
              accountNo: row.accountNo,
              accountName: row.accountName,
              amount: equityVal,
            });
            totalEquity += equityVal;
          }
          break;
        case "Pendapatan":
        case "Beban":
          totalRetained += parseFloat(row.retainedEarnings || 0);
          totalCurrent += parseFloat(row.currentEarnings || 0);
          break;
      }
    }

    const finalTotalEquity = totalEquity + totalRetained + totalCurrent;

    return {
      hasData: accountBalances.length > 0,
      assets,
      liabilities,
      equity,
      summary: {
        totalAsset,
        totalLiability,
        totalEquity: finalTotalEquity,
        totalRetained,
        totalCurrent,
        isBalanced:
          Math.abs(totalAsset - (totalLiability + finalTotalEquity)) < 1,
      },
    };
  }

  /**
   * Calculates Cash & Bank Mutation for given vendors and date range.
   * Based on logic in reportController.js
   */
  static async getMutationData(startDate, endDate, vendorIds) {
    const whereVendor = vendorIds ? { vendorId: { [Op.in]: vendorIds } } : {};

    // 1. Get Cash & Bank Accounts
    const cashAccounts = await ChartOfAccount.findAll({
      where: {
        accountType: "Aset",
        [Op.and]: [
          { accountName: { [Op.notLike]: "%Piutang%" } },
          { accountName: { [Op.notLike]: "%PPN%" } },
          { accountName: { [Op.notLike]: "%Perlengkapan%" } },
          { accountName: { [Op.notLike]: "%Peralatan%" } },
          { accountName: { [Op.notLike]: "%Sewa%" } },
        ],
      },
      attributes: ["id", "accountName", "accountNo"],
      raw: true,
      order: [["accountNo", "ASC"]],
    });

    const cashIds = cashAccounts.map((a) => a.id);
    if (cashIds.length === 0) return { hasData: false };

    // 2. Initial Balance
    const beginningBalances = await JournalVoucherDetail.findAll({
      attributes: [
        "chartOfAccountId",
        [
          Sequelize.literal("SUM(IFNULL(debit, 0) - IFNULL(credit, 0))"),
          "balance",
        ],
      ],
      include: {
        model: JournalVoucher,
        attributes: [],
        where: {
          transDate: { [Op.lt]: startDate },
          ...whereVendor,
        },
      },
      where: {
        chartOfAccountId: { [Op.in]: cashIds },
      },
      group: ["chartOfAccountId"],
      raw: true,
    });

    const beginningMap = {};
    beginningBalances.forEach((b) => {
      beginningMap[b.chartOfAccountId] = parseFloat(b.balance || 0);
    });

    // 3. Mutation in Period
    const mutations = await JournalVoucherDetail.findAll({
      attributes: [
        "chartOfAccountId",
        [Sequelize.literal("SUM(IFNULL(debit, 0))"), "totalDebit"],
        [Sequelize.literal("SUM(IFNULL(credit, 0))"), "totalCredit"],
      ],
      include: {
        model: JournalVoucher,
        attributes: [],
        where: {
          transDate: { [Op.between]: [startDate, endDate] },
          ...whereVendor,
        },
      },
      where: {
        chartOfAccountId: { [Op.in]: cashIds },
      },
      group: ["chartOfAccountId"],
      raw: true,
    });

    const mutationMap = {};
    mutations.forEach((m) => {
      mutationMap[m.chartOfAccountId] = {
        debit: parseFloat(m.totalDebit || 0),
        credit: parseFloat(m.totalCredit || 0),
      };
    });

    // 4. Final Data
    let totalSaldoAwal = 0;
    let totalMasuk = 0;
    let totalKeluar = 0;
    let totalSaldoAkhir = 0;

    const details = cashAccounts
      .map((acc) => {
        const saldoAwal = beginningMap[acc.id] || 0;
        const mutasi = mutationMap[acc.id] || { debit: 0, credit: 0 };
        const saldoAkhir = saldoAwal + mutasi.debit - mutasi.credit;

        if (saldoAwal === 0 && mutasi.debit === 0 && mutasi.credit === 0)
          return null;

        totalSaldoAwal += saldoAwal;
        totalMasuk += mutasi.debit;
        totalKeluar += mutasi.credit;
        totalSaldoAkhir += saldoAkhir;

        return {
          id: acc.id,
          accountNo: acc.accountNo,
          accountName: acc.accountName,
          saldoAwal,
          masuk: mutasi.debit,
          keluar: mutasi.credit,
          saldoAkhir,
        };
      })
      .filter((item) => item !== null);

    return {
      hasData: details.length > 0,
      details,
      summary: {
        totalSaldoAwal,
        totalMasuk,
        totalKeluar,
        totalSaldoAkhir,
      },
    };
  }
}

export default FinanceService;
