import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";
import UserPermissions from "../../models/UserPermissions.js";

export const globalSearch = async (req, res) => {
  const { query } = req.query;
  const userId = req.userId;
  const userChildId = req.userChildId;

  const getPermission = await UserPermissions.findOne({
    where: {
      userId: userChildId || userId,
    },
    raw: true,
    nest: true,
  });

  if (!query || query.length < 2) {
    return res.json({
      success: true,
      data: [],
    });
  }

  const vendorList = await Vendor.findAll({
    where: {
      vendorMikrotikId: {
        [Op.in]: getPermission.mikrotikAccessList.split(",").map(Number),
      },
    },
    raw: true,
    nest: true,
  });

  try {
    const results = [];

    // 1. Quick Actions (Hardcoded common tasks)
    const actions = [
      {
        title: "Broadcast WhatsApp",
        subtitle: "Kirim pesan masal ke pelanggan",
        route: "/vendor/whatsapp_bot",
        icon: "bi bi-whatsapp",
        keywords: ["wa", "broadcast", "kirim", "pesan", "siaran"],
      },
      {
        title: "Laporan Keuangan",
        subtitle: "Cek laba rugi dan kas",
        route: "/vendor/finance",
        icon: "pi pi-chart-line",
        keywords: [
          "laporan",
          "keuangan",
          "duit",
          "laba",
          "rugi",
          "kas",
          "money",
        ],
      },
      {
        title: "Tambah Pelanggan",
        subtitle: "Input data pelanggan baru",
        route: "/vendor/customer",
        icon: "pi pi-user-plus",
        keywords: ["tambah", "pelanggan", "baru", "input", "regis"],
      },
      {
        title: "Manajemen Voucher",
        subtitle: "Generate dan kelola voucher",
        route: "/vendor/voucher",
        icon: "bi bi-ticket",
        keywords: ["voucher", "generate", "tiket"],
      },
      {
        title: "Pengaturan Mikrotik",
        subtitle: "Konfigurasi router mikrotik",
        route: "/vendor/router/config",
        icon: "bi bi-router",
        keywords: ["mikrotik", "router", "config", "winbox"],
      },
      {
        title: "Ganti Password",
        subtitle: "Update keamanan akun",
        route: "/vendor/settings/security",
        icon: "bi bi-shield-lock",
        keywords: ["password", "sandi", "keamanan", "security", "ubah"],
      },
    ];

    actions.forEach((a) => {
      const isMatch =
        a.title.toLowerCase().includes(query.toLowerCase()) ||
        a.keywords.some((k) => k.includes(query.toLowerCase()));
      if (isMatch) {
        results.push({
          category: "Aksi Cepat",
          title: a.title,
          subtitle: a.subtitle,
          route: a.route,
          icon: a.icon,
        });
      }
    });

    // 2. Search Customers (Members)
    const members = await Member.findAll({
      limit: 5,
      attributes: ["id", "customerCode", "username", "whatsappNo"],
      where: {
        vendorId: {
          [Op.in]: vendorList.map((item) => item.id),
        },
      },
      include: [
        {
          model: Users,
          as: "user",
          attributes: ["name", "email"],
          where: {
            [Op.or]: [
              { name: { [Op.like]: `%${query}%` } },
              { email: { [Op.like]: `%${query}%` } },
            ],
          },
        },
        {
          model: Vendor,
          required: true,
          attributes: [],
        },
      ],
      order: [["createdAt", "DESC"]],
    });


    members.forEach((m) => {
      results.push({
        category: "Pelanggan",
        title: m.user.name,
        subtitle: `${m.customerCode} • ${m.username} • ${m.whatsappNo || ""}`,
        route: `/vendor/customer/detail/${m.customerCode}`,
        icon: "pi pi-user",
      });
    });

    // 3. Search Transactions (HistoryPayment)
    const transactions = await HistoryPayment.findAll({
      limit: 5,
      attributes: ["invoiceId", "name", "totalAmount", "status","paymentType"],
      where: {
        vendorId: {
          [Op.in]: vendorList.map((item) => item.id),
        },
        [Op.or]: [
          { invoiceId: { [Op.like]: `%${query}%` } },
          { name: { [Op.like]: `%${query}%` } },
        ],
      },
      order: [["createdAt", "DESC"]],
    });

    transactions.forEach((t) => {
      let route = `/vendor/history_payment/${t.invoiceId}`

      if (t.paymentType === 'purchase_voucher') {
        route = `/vendor/voucher/transaction/${t.invoiceId}`
      }
      if (t.paymentType === 'generate_voucher_reseller' || t.paymentType === 'purchase_voucher_generate') {
        route = `/vendor/voucher_reseller/transaction/${t.invoiceId}`
      }
      if (t.paymentType === 'withdraw') {
        route = `/vendor/withdraw/${t.invoiceId}`
      }
      results.push({
        category: "Transaksi",
        title: t.invoiceId,
        subtitle: `${t.name} • Rp ${t.totalAmount.toLocaleString()} • ${t.status}`,
        route: route,
        icon: "pi pi-file",
      });
    });

    // 4. Search Routers (VendorMikrotik)
    const routers = await VendorMikrotik.findAll({
      limit: 3,
      attributes: ["id", "name", "ip", "host"],
      where: {
        id: {
          [Op.in]: vendorList.map((item) => item.vendorMikrotikId),
        },
        [Op.or]: [
          { name: { [Op.like]: `%${query}%` } },
          { ip: { [Op.like]: `%${query}%` } },
        ],
      },
      order: [["createdAt", "DESC"]],
    });

    routers.forEach((r) => {
      results.push({
        category: "Router",
        title: r.name,
        subtitle: r.ip || r.host,
        route: `/vendor/router/config`,
        icon: "bi bi-router",
      });
    });

    return res.json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};
