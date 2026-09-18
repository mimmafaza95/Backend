import db from "../config/database.js";
import { Op } from "sequelize";
import Users from "../models/Users.js";
import RekeningVendor from "../models/RekeningVendor.js";
import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";

const migrateAffiliateCommission = async () => {
  try {
    await db.authenticate();
    console.log("Database connected.\n");

    // Cari semua user yang punya referral
    const referredUsers = await Users.findAll({
      where: { referredBy: { [Op.ne]: null } },
      attributes: ["id", "referredBy"],
      raw: true,
    });

    // Group by referredBy
    const referralMap = {};
    for (const u of referredUsers) {
      if (!referralMap[u.referredBy]) referralMap[u.referredBy] = [];
      referralMap[u.referredBy].push(u.id);
    }

    const affiliateIds = Object.keys(referralMap);
    console.log(`Ditemukan ${affiliateIds.length} affiliate dengan referral aktif.\n`);

    let totalCredited = 0;

    for (const affiliateId of affiliateIds) {
      const referralUserIds = referralMap[affiliateId];

      const affiliate = await Users.findByPk(affiliateId, {
        attributes: ["id", "name", "email"],
      });

      if (!affiliate) continue;

      // Hitung total komisi dari semua pembayaran referral
      const payments = await BussinessHistoryPayment.findAll({
        where: {
          userId: { [Op.in]: referralUserIds },
          status: "SUCCESS",
          paymentType: "payment_package",
        },
        attributes: ["userId", "amount"],
      });

      if (payments.length === 0) continue;

      let commission = 0;
      for (const p of payments) {
        commission += Math.floor((p.amount || 0) * 0.10);
      }

      if (commission <= 0) continue;

      // Cek atau buat rekening vendor
      let rekening = await RekeningVendor.findOne({
        where: { userId: affiliateId },
      });

      const oldBalance = rekening?.referralBalance || 0;

      if (!rekening) {
        rekening = await RekeningVendor.create({
          userId: affiliateId,
          referralBalance: commission,
        });
        console.log(`✅ [CREATE] ${affiliate.name} (${affiliate.email}) | +Rp ${commission.toLocaleString("id-ID")} | Saldo: Rp ${commission.toLocaleString("id-ID")}`);
      } else {
        await rekening.update({
          referralBalance: Number(oldBalance) + commission,
        });
        console.log(`✅ [UPDATE] ${affiliate.name} (${affiliate.email}) | +Rp ${commission.toLocaleString("id-ID")} | Saldo: Rp ${(oldBalance + commission).toLocaleString("id-ID")}`);
      }

      totalCredited += commission;
    }

    console.log(`\n=== MIGRASI SELESAI ===`);
    console.log(`Total dikreditkan: Rp ${totalCredited.toLocaleString("id-ID")}`);

    process.exit(0);
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
};

migrateAffiliateCommission();
