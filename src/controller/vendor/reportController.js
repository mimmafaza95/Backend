import * as Sentry from "@sentry/node";
import { DateTime } from "luxon";
import JournalVoucher from "../../models/JournalVoucher.js";
import { Op, Sequelize } from "sequelize";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import FinanceService from "../../services/FinanceService.js";
import * as Collector from "./collectorController.js";

export const getProfitLoss = async (req, res) => {
  const { startDate, endDate, vendorId, resellerId } = req.body;
  try {
    const start = DateTime.fromISO(startDate).toISODate();
    const end = DateTime.fromISO(endDate).toISODate();

    // return res.json({start,end})
    const { outputAll, hasData } = await FinanceService.getProfitLossData(
      start,
      end,
      vendorId,
    );

    if (hasData) {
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
    const start = DateTime.fromISO(startDate).toISODate();
    const end = DateTime.fromISO(endDate).toISODate();

    const { hasData, summary, detail } = await FinanceService.getCashFlowData(
      start,
      end,
      vendorId,
    );

    if (!hasData) {
      return res.json({
        success: false,
        message: "Tidak ada transaksi dalam periode ini",
        data: [],
      });
    }

    const { saldoAwal, operasiNet, investasiNet, pendanaanNet, saldoAkhir } =
      summary;

    const operasiMasuk = detail.operasiMasuk.map((d) => ({
      ...d,
      accountName: d.name,
    }));
    const operasiKeluar = detail.operasiKeluar.map((d) => ({
      ...d,
      accountName: d.name,
    }));
    const investasi = detail.investasi.map((d) => ({
      ...d,
      accountName: d.name,
    }));
    const pendanaan = detail.pendanaan.map((d) => ({
      ...d,
      accountName: d.name,
    }));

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
    const start = DateTime.fromISO(startDate).toISODate();
    const end = DateTime.fromISO(endDate).toISODate();

    const { hasData, assets, liabilities, equity, summary } =
      await FinanceService.getBalanceSheetData(start, end, vendorId);

    const {
      totalAsset,
      totalLiability,
      totalEquity: finalTotalEquity,
      totalRetained,
      totalCurrent,
    } = summary;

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

    if (hasData) {
      return res.json({
        success: true,
        data: result,
      });
    } else {
      return res.json({
        success: false,
        data: [],
        message: "Laporan tidak di temukan",
      });
    }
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
    const start = DateTime.fromISO(startDate).toISODate();
    const end = DateTime.fromISO(endDate).toISODate();

    const whereVendor = vendorId ? { vendorId: { [Op.in]: vendorId } } : {};

    const { hasData, details, summary } = await FinanceService.getMutationData(
      start,
      end,
      vendorId,
    );

    const { totalSaldoAwal, totalMasuk, totalKeluar, totalSaldoAkhir } =
      summary;

    const data = details.map((d) => ({
      accountNo: d.accountNo,
      accountName: d.accountName,
      saldoAwal: d.saldoAwal,
      masuk: d.masuk,
      keluar: d.keluar,
      saldoAkhir: d.saldoAkhir,
    }));

    // Tambahkan baris Total
    if (hasData) {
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

      return res.json({
        success: true,
        data,
      });
    } else {
      return res.json({
        success: false,
        message: "Tidak ada akun Kas/Bank yang ditemukan",
        data: [],
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getCollectorRecap = async (req, res) => {
  req.query = { ...req.query, ...req.body }; // Map body to query for collector controller
  return Collector.getVendorCollectorSummary(req, res);
};
