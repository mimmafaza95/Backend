import * as Sentry from "@sentry/node";
import { DateTime } from "luxon";
import JournalVoucher from "../../models/JournalVoucher.js";
import { Op, Sequelize } from "sequelize";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import HistoryPayment from "../../models/HistoryPayment.js";

export const getProfitLoss = async (req, res) => {
  const { startDate, endDate, vendorId, resellerId } = req.body;
  try {
    const start = DateTime.fromISO(startDate)
      .startOf("month")
      .toFormat("yyyy-MM-dd");
    const end = DateTime.fromISO(endDate).endOf("month").toFormat("yyyy-MM-dd");

    // return res.json({start,end})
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

    if (resellerId) {
      whereCondition = {
        userId: resellerId,
        transDate: {
          [Op.between]: [start, end],
        },
      };
    }

    let outputAccount = [];

    const journalVoucher = await JournalVoucher.findAll({
      attributes: ["transDate"],
      where: {
        vendorId: {
          [Op.in]: vendorId,
        },
        transDate: {
          [Op.between]: [start, end],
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
    let groupObj = Object.keys(grouped);
    for (let i = 0; i < groupObj.length; i++) {
      outputAll.push({
        accountNo: "",
        accountName: groupObj[i],
        amount: "",
        isTotal: false,
      });

      let total = 0;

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
            // Pendapatan: Kredit (+) , Debit (-)
            if (am.amountType == "DEBIT") value = -value;
            TotalLaba += value;
          } else if (am.accountType == "Beban") {
            // Beban: Debit (+) , Kredit (-) -> Tapi di Laba Rugi, Beban mengurangi Laba
            if (am.amountType == "CREDIT") value = -value;
            TotalLaba -= value;
          }

          total += value;
          listName.amount += value;
        });
        outputAll.push(listName);
      });

      outputAll.push({
        accountNo: "",
        accountName: `Total ${groupObj[i]}`,
        amount: total,
        isTotal: true,
      });
    }

    outputAll.push({
      accountNo: "",
      accountName: `Laba/Rugi Bersih`,
      amount: TotalLaba,
      isTotal: true,
    });

    if (journalVoucher.length > 0) {
      return res.json({
        success: true,
        data: outputAll,
      });
    } else {
      return res.json({
        success: false,
        data: [],
        message: "Laporan tidak di temukan",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getCashFlow = async (req, res) => {
  const { startDate, endDate, vendorId } = req.body;

  try {
    const start = DateTime.fromISO(startDate).startOf("month").toISODate();
    const end = DateTime.fromISO(endDate).endOf("month").toISODate();

    /**
     * 1️⃣ Ambil akun KAS & BANK (exclude Piutang & PPN)
     */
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

    if (cashIds.length === 0) {
      return res.json({
        success: false,
        message: "Tidak ada akun Kas/Bank yang ditemukan",
        data: [],
      });
    }

    /**
     * 2️⃣ SALDO AWAL KAS (sebelum periode)
     */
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
          transDate: { [Op.lt]: start },
          ...(vendorId ? { vendorId: { [Op.in]: vendorId } } : {}),
        },
      },
      where: {
        chartOfAccountId: { [Op.in]: cashIds },
      },
      raw: true,
    });

    const saldoAwal = parseFloat(beginning?.amount || 0);

    /**
     * 3️⃣ Ambil SEMUA voucher dalam periode
     */
    const vouchers = await JournalVoucher.findAll({
      where: {
        transDate: { [Op.between]: [start, end] },
        ...(vendorId ? { vendorId: { [Op.in]: vendorId } } : {}),
      },
      include: [
        {
          model: JournalVoucherDetail,
          // Tidak pakai alias, gunakan default "journal_voucher_details"
          include: [
            {
              model: ChartOfAccount,
              attributes: ["id", "accountName", "accountType", "accountNo"],
            },
          ],
        },
      ],
    });

    /**
     * 4️⃣ Olah arus kas dengan aggregation per akun
     */
    const operasiMasukMap = {}; // { accountName: { amount, accountNo } }
    const operasiKeluarMap = {}; // { accountName: { amount, accountNo } }
    const investasiMap = {}; // { accountName: { amount, accountNo } }
    const pendanaanMap = {}; // { accountName: { amount, accountNo } }

    let operasiNet = 0;
    let investasiNet = 0;
    let pendanaanNet = 0;

    // Kata kunci untuk identifikasi akun Aset Tetap / Investasi (khusus ISP)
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

      const kasLine = details.find((d) => cashIds.includes(d.chartOfAccountId));
      if (!kasLine) continue;

      const isKasMasuk = parseFloat(kasLine.debit || 0) > 0;
      const cashAmount = isKasMasuk
        ? parseFloat(kasLine.debit || 0)
        : parseFloat(kasLine.credit || 0);

      const contraLines = details.filter(
        (d) => !cashIds.includes(d.chartOfAccountId),
      );

      for (const line of contraLines) {
        const acc = line.chart_of_account;
        if (!acc) continue;

        const accName = acc.accountName;
        const accNo = acc.accountNo;
        const accType = acc.accountType;

        // Dampak Kas: Kredit - Debit
        // Untuk akun lawan (contra line):
        // - Jika dikredit (biasanya Pendapatan/Kewajiban bertambah), berarti kas bertambah (Debit Kas).
        // - Jika didebit (biasanya Beban/Aset bertambah), berarti kas berkurang (Kredit Kas).
        const cashImpact =
          parseFloat(line.credit || 0) - parseFloat(line.debit || 0);

        if (cashImpact === 0) continue;

        const isInvestasiKeyword = investasiKeywords.some((kw) =>
          accName.toLowerCase().includes(kw.toLowerCase()),
        );

        if (accType === "Pendapatan") {
          // Pendapatan biasanya masuk (positif), tapi jika refund jadi negatif
          if (!operasiMasukMap[accName])
            operasiMasukMap[accName] = { amount: 0, accountNo: accNo };
          operasiMasukMap[accName].amount += cashImpact;
          operasiNet += cashImpact;
        } else if (accType === "Beban") {
          if (isInvestasiKeyword) {
            // Jika ada beban yang masuk kategori investasi (misal pembelian alat kecil masuk beban)
            if (!investasiMap[accName])
              investasiMap[accName] = { amount: 0, accountNo: accNo };
            investasiMap[accName].amount += cashImpact;
            investasiNet += cashImpact;
          } else {
            // Operasi Keluar (Biasanya negatif)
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
            // Aset lancar lainnya (Piutang dsb) masuk ke Operasi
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

    // Konversi map ke array & pembulatan
    const operasiMasuk = Object.entries(operasiMasukMap)
      .filter(([_, data]) => data.amount !== 0)
      .map(([name, data]) => ({
        accountNo: data.accountNo,
        accountName: name,
        amount: parseFloat(data.amount.toFixed(2)),
      }));

    const operasiKeluar = Object.entries(operasiKeluarMap)
      .filter(([_, data]) => data.amount !== 0)
      .map(([name, data]) => ({
        accountNo: data.accountNo,
        accountName: name,
        amount: parseFloat(data.amount.toFixed(2)), // Sekarang langsung menggunakan nilai asli (negatif)
      }));

    const investasi = Object.entries(investasiMap)
      .filter(([_, data]) => data.amount !== 0)
      .map(([name, data]) => ({
        accountNo: data.accountNo,
        accountName: name,
        amount: parseFloat(data.amount.toFixed(2)),
      }));

    const pendanaan = Object.entries(pendanaanMap)
      .filter(([_, data]) => data.amount !== 0)
      .map(([name, data]) => ({
        accountNo: data.accountNo,
        accountName: name,
        amount: parseFloat(data.amount.toFixed(2)),
      }));

    const saldoAkhir = parseFloat(
      (saldoAwal + operasiNet + investasiNet + pendanaanNet).toFixed(2),
    );

    /**
     * 5️⃣ OUTPUT FINAL
     */
    return res.json({
      success: true,
      data: [
        {
          accountName: "SALDO AWAL KAS & BANK",
          amount: parseFloat(saldoAwal.toFixed(2)),
          isBold: true,
        },

        {
          accountName: "ARUS KAS DARI AKTIVITAS OPERASI",
          isBold: true,
          isHeader: true,
        },
        ...operasiMasuk,
        ...operasiKeluar,
        {
          accountName: "KAS BERSIH DARI OPERASI",
          amount: parseFloat(operasiNet.toFixed(2)),
          isBold: true,
          isTotal: true,
        },

        {
          accountName: "ARUS KAS DARI AKTIVITAS INVESTASI",
          isBold: true,
          isHeader: true,
        },
        ...investasi,
        {
          accountName: "KAS BERSIH DARI INVESTASI",
          amount: parseFloat(investasiNet.toFixed(2)),
          isBold: true,
          isTotal: true,
        },

        {
          accountName: "ARUS KAS DARI AKTIVITAS PENDANAAN",
          isBold: true,
          isHeader: true,
        },
        ...pendanaan,
        {
          accountName: "KAS BERSIH DARI PENDANAAN",
          amount: parseFloat(pendanaanNet.toFixed(2)),
          isBold: true,
          isTotal: true,
        },

        {
          accountName: "SALDO AKHIR KAS & BANK",
          amount: saldoAkhir,
          isBold: true,
          isTotal: true,
        },
      ],
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

export const getBalanceSheet = async (req, res) => {
  const { startDate, endDate, vendorId } = req.body;

  try {
    const start = DateTime.fromISO(startDate)
      .startOf("month")
      .toFormat("yyyy-MM-dd");
    const end = DateTime.fromISO(endDate).endOf("month").toFormat("yyyy-MM-dd");

    const whereBase = {
      ...(vendorId ? { vendorId: { [Op.in]: vendorId } } : {}),
    };

    /* =====================================================
     * 1. Ambil Saldo Gabungan (SQL Aggregation)
     * ===================================================== */
    const accountBalances = await JournalVoucherDetail.findAll({
      attributes: [
        [Sequelize.col("chart_of_account.accountName"), "accountName"],
        [Sequelize.col("chart_of_account.accountType"), "accountType"],
        [Sequelize.col("chart_of_account.accountNo"), "accountNo"],
        // Saldo Kumulatif s/d End Date
        [Sequelize.fn("SUM", Sequelize.literal("debit")), "totalDebit"],
        [Sequelize.fn("SUM", Sequelize.literal("credit")), "totalCredit"],
        // Pembagian Laba untuk Ekuitas (MySQL Syntax)
        [
          Sequelize.literal(
            `SUM(CASE WHEN journal_voucher.transDate < '${start}' THEN (IFNULL(credit, 0) - IFNULL(debit, 0)) ELSE 0 END)`,
          ),
          "retainedEarnings",
        ],
        [
          Sequelize.literal(
            `SUM(CASE WHEN journal_voucher.transDate >= '${start}' THEN (IFNULL(credit, 0) - IFNULL(debit, 0)) ELSE 0 END)`,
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
            transDate: { [Op.lte]: end },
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
          // Akumulasi dari SQL literal
          totalRetained += parseFloat(row.retainedEarnings || 0);
          totalCurrent += parseFloat(row.currentEarnings || 0);
          break;
      }
    }

    const result = [];
    // ASET
    result.push({ groupHeader: "ASET", isTotal: false, isBold: true });
    result.push(...assets);
    result.push({
      accountName: "TOTAL ASET",
      amount: totalAsset,
      isTotal: true,
      isBold: true,
    });

    // KEWAJIBAN
    result.push({ groupHeader: "KEWAJIBAN", isTotal: false, isBold: true });
    result.push(...liabilities);
    result.push({
      accountName: "TOTAL KEWAJIBAN",
      amount: totalLiability,
      isTotal: true,
      isBold: true,
    });

    // EKUITAS
    result.push({ groupHeader: "EKUITAS", isTotal: false, isBold: true });
    result.push(...equity);
    result.push({
      accountName: "Laba Ditahan Sebelumnya",
      amount: parseFloat(totalRetained.toFixed(2)),
      isTotal: false,
      isBold: false,
    });
    result.push({
      accountName: "Laba Periode Berjalan",
      amount: parseFloat(totalCurrent.toFixed(2)),
      isTotal: false,
      isBold: false,
    });

    const finalTotalEquity = parseFloat(
      (totalEquity + totalRetained + totalCurrent).toFixed(2),
    );
    result.push({
      accountName: "TOTAL EKUITAS",
      amount: finalTotalEquity,
      isTotal: true,
      isBold: true,
    });

    // TOTAL PASIVA
    const totalPasiva = parseFloat(
      (totalLiability + finalTotalEquity).toFixed(2),
    );
    result.push({
      accountName: "TOTAL KEWAJIBAN & EKUITAS",
      amount: totalPasiva,
      isTotal: true,
      isBold: true,
      isBalanceVerify: true,
    });

    return res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

export const getCashBankMutation = async (req, res) => {
  const { startDate, endDate, vendorId } = req.body;

  try {
    // Mengikuti pola fungsi lain: force ke awal & akhir bulan dari tanggal yang dikirim
    const start = DateTime.fromISO(startDate).startOf("month").toISODate();
    const end = DateTime.fromISO(endDate).endOf("month").toISODate();

    const whereVendor = vendorId ? { vendorId: { [Op.in]: vendorId } } : {};

    // 1️⃣ Cari Akun Kas & Bank (Tipe Aset, exclude Piutang/PPN)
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

    if (cashIds.length === 0) {
      return res.json({
        success: false,
        message: "Tidak ada akun Kas/Bank yang ditemukan",
        data: [],
      });
    }

    // 2️⃣ Hitung Saldo Awal (Sebelum tanggal start)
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
          transDate: { [Op.lt]: start },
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

    // 3️⃣ Hitung Mutasi (Masuk & Keluar) selama periode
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
          transDate: { [Op.between]: [start, end] },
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

    // 4️⃣ Susun Data Akhir
    let totalSaldoAwal = 0;
    let totalMasuk = 0;
    let totalKeluar = 0;
    let totalSaldoAkhir = 0;

    const data = cashAccounts
      .map((acc) => {
        const saldoAwal = beginningMap[acc.id] || 0;
        const mutasi = mutationMap[acc.id] || { debit: 0, credit: 0 };
        const saldoAkhir = saldoAwal + mutasi.debit - mutasi.credit;

        // Hanya tampilkan jika ada saldo atau pergerakan
        if (saldoAwal === 0 && mutasi.debit === 0 && mutasi.credit === 0) {
          return null;
        }

        totalSaldoAwal += saldoAwal;
        totalMasuk += mutasi.debit;
        totalKeluar += mutasi.credit;
        totalSaldoAkhir += saldoAkhir;

        return {
          accountNo: acc.accountNo,
          accountName: acc.accountName,
          saldoAwal: saldoAwal,
          masuk: mutasi.debit, // "Ke BCA ada berapa" (Masuk)
          keluar: mutasi.credit,
          saldoAkhir: saldoAkhir,
        };
      })
      .filter((item) => item !== null);

    // Tambahkan baris Total
    if (data.length > 0) {
      data.push({
        accountNo: "",
        accountName: "TOTAL",
        saldoAwal: totalSaldoAwal,
        masuk: totalMasuk,
        keluar: totalKeluar,
        saldoAkhir: totalSaldoAkhir,
        isTotal: true,
        isBold: true,
      });
    }

    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};
