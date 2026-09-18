import db from "../config/database.js";
import Users from "../models/Users.js";
import RekeningVendor from "../models/RekeningVendor.js";
import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";

const checkAffiliateCommission = async () => {
  try {
    await db.authenticate();
    console.log("Database connected.\n");

    // 1. Cari affiliate user
    const affiliate = await Users.findOne({
      where: { email: "ramdanokta71@gmail.com" },
      attributes: ["id", "name", "email", "referralCode"],
    });

    if (!affiliate) {
      console.log("Affiliate dengan email ramdanokta71@gmail.com tidak ditemukan!");
      return;
    }

    console.log(`=== Affiliate: ${affiliate.name} (${affiliate.email}) ===`);
    console.log(`ID: ${affiliate.id} | Referral Code: ${affiliate.referralCode}\n`);

    // 2. Cari semua user yang di-referral
    const referrals = await Users.findAll({
      where: { referredBy: affiliate.id },
      attributes: ["id", "name", "email", "createdAt"],
    });

    console.log(`Total Referral: ${referrals.length}\n`);

    if (referrals.length === 0) {
      console.log("Tidak ada referral yang ditemukan.");
      return;
    }

    let totalCommission = 0;

    for (const referral of referrals) {
      // 3. Hitung pembayaran SUCCESS per referral
      const payments = await BussinessHistoryPayment.findAll({
        where: {
          userId: referral.id,
          status: "SUCCESS",
          paymentType: "payment_package",
        },
        attributes: ["id", "invoiceId", "amount", "createdAt"],
        order: [["createdAt", "ASC"]],
      });

      const totalPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
      const commission = Math.floor(totalPaid * 0.10);
      totalCommission += commission;

      console.log(`--- Referral: ${referral.name} (${referral.email}) ---`);
      console.log(`  ID: ${referral.id} | Bergabung: ${new Date(referral.createdAt).toLocaleDateString("id-ID")}`);
      console.log(`  Total Pembayaran: ${payments.length}x = Rp ${totalPaid.toLocaleString("id-ID")}`);
      console.log(`  Komisi (10%): Rp ${commission.toLocaleString("id-ID")}`);
      if (payments.length > 0) {
        console.log(`  Detail Pembayaran:`);
        for (const p of payments) {
          console.log(`    - ${p.invoiceId}: Rp ${p.amount.toLocaleString("id-ID")} (${new Date(p.createdAt).toLocaleDateString("id-ID")})`);
        }
      }
      console.log("");
    }

    // 4. Cek referralBalance saat ini
    const rekening = await RekeningVendor.findOne({
      where: { userId: affiliate.id },
      attributes: ["referralBalance", "balance"],
    });

    const currentBalance = rekening?.referralBalance || 0;

    console.log(`\n=== RINGKASAN ===`);
    console.log(`Total Komisi Seharusnya : Rp ${totalCommission.toLocaleString("id-ID")}`);
    console.log(`Saldo Saat Ini           : Rp ${currentBalance.toLocaleString("id-ID")}`);
    console.log(`Selisih (perlu dikredit) : Rp ${(totalCommission - currentBalance).toLocaleString("id-ID")}`);

    process.exit(0);
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
};

checkAffiliateCommission();
