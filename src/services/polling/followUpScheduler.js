import cron from "node-cron";
import Users from "../../models/Users.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import Vendor from "../../models/Vendor.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op, Sequelize } from "sequelize";

export const startFollowUpScheduler = () => {
  // Jalankan setiap jam 10 pagi: 0 10 * * *
  cron.schedule("0 10 * * *", async () => {
    console.log("⏰ Running Automatic Follow-up Scheduler (Business)...");
    try {
      const thirtyDaysAgo = new Date();
      const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split("T")[0];

      // 1. Cari Pembayaran Pending dari Bisnis (Vendor) yang masa aktifnya habis tepat 30 hari yang lalu
      const pendingPayments = await BussinessHistoryPayment.findAll({
        where: {
          status: "PENDING",
        },
        include: [
          {
            model: VendorSubscription,
            required: true,
            where: {
              endDate: thirtyDaysAgoStr,
            },
          },
          {
            model: Users,
            required: true,
            include: [
              {
                model: CompanyInformation,
              },
            ],
          },
        ],
      });

      console.log(
        `🔍 Found ${pendingPayments.length} pending business payments to follow up.`,
      );

      for (const payment of pendingPayments) {
        const user = payment.user;
        const companyInformation = user?.company_information; // Ambil vendor pertama yang terkait

        if (!companyInformation || !companyInformation.whatsappNo) continue;

        const message = `Halo Kak *${user.name}*,\n\nKami dari *PT. Industri Quality Internasional* ingin mengingatkan bahwa tagihan Anda untuk *${payment.title} (${payment.invoiceId})* sebesar *Rp ${payment.amount?.toLocaleString()}* masih berstatus *PENDING*.\n\nSilakan segera lakukan pembayaran melalui link berikut:\n\n🔗 ${payment.paymentUrl}\n\nAbaikan pesan ini jika sudah melakukan pembayaran. Terima kasih! 🙏`;

        // Kirim via WhatsappClient menggunakan device admin
        await WhatsappClient.sendMessage(
          [{ number: companyInformation.whatsappNo, message: message }],
          process.env.ACCESS_TOKEN_WA,
        );

        console.log(
          `✅ Follow-up (Pending) sent to ${companyInformation.whatsappNo} (${user.name})`,
        );

        // Beri delay sedikit agar tidak spam
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    } catch (error) {
      console.error("❌ Follow-up Scheduler Error:", error);
    }
  });

  // ===== FOLLOW-UP VENDOR EXPIRED H+1 s/d H+14 =====
  // Jalankan setiap jam 9 pagi: 0 9 * * *
  cron.schedule("0 9 * * *", async () => {
    console.log("⏰ Running Expired Vendor Follow-up Scheduler (H+1 to H+14)...");
    try {
      const now = new Date();
      const todayStr = now.toISOString().split("T")[0];

      // Hitung tanggal 14 hari yang lalu
      const fourteenDaysAgo = new Date(now);
      fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);
      const fourteenDaysAgoStr = fourteenDaysAgo.toISOString().split("T")[0];

      // Hitung tanggal kemarin (H+1 minimum)
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split("T")[0];

      // 1. Cari vendor yang subscriptionnya expired antara 1-14 hari yang lalu
      //    DAN belum bayar di bulan ini
      const expiredSubscriptions = await VendorSubscription.findAll({
        where: {
          endDate: {
            [Op.gte]: fourteenDaysAgoStr,
            [Op.lte]: yesterdayStr,
          },
          status: "active",
        },
        include: [
          {
            model: Package,
            required: true,
            where: {
              slug: { [Op.not]: "free" },
            },
            attributes: ["id", "name", "slug", "price"],
          },
          {
            model: Users,
            required: true,
            attributes: ["id", "name", "email"],
            include: [
              {
                model: CompanyInformation,
                required: true,
                where: { status: 1 },
                attributes: ["name", "whatsappNo", "vendorLogo"],
              },
              {
                model: Vendor,
                attributes: ["id", "name", "whatsappNo"],
              },
            ],
          },
        ],
        attributes: ["id", "userId", "endDate", "price", "status", "paymentStatus"],
      });

      console.log(`🔍 Found ${expiredSubscriptions.length} expired vendor subscriptions (H+1 to H+14).`);

      // 2. Filter: hanya yang belum bayar di bulan ini
      const vendorIds = expiredSubscriptions.map(s => s.userId);
      const paidThisMonth = await BussinessHistoryPayment.findAll({
        where: {
          userId: { [Op.in]: vendorIds },
          status: "SUCCESS",
          paymentType: "payment_package",
          [Op.and]: [
            Sequelize.where(Sequelize.fn("MONTH", Sequelize.col("createdAt")), now.getMonth() + 1),
            Sequelize.where(Sequelize.fn("YEAR", Sequelize.col("createdAt")), now.getFullYear()),
          ],
        },
        attributes: ["userId"],
        raw: true,
      });

      const paidVendorIds = new Set(paidThisMonth.map(p => p.userId));
      const unpaidExpired = expiredSubscriptions.filter(s => !paidVendorIds.has(s.userId));

      console.log(`📤 ${unpaidExpired.length} vendors still unpaid, sending follow-up...`);

      // 3. Kirim WhatsApp follow-up
      for (const sub of unpaidExpired) {
        try {
          const user = sub.user;
          const companyInfo = user?.company_information;
          const vendor = user?.vendor;
          const whatsappNo = companyInfo?.whatsappNo || vendor?.whatsappNo;

          if (!whatsappNo) {
            console.log(`⚠️ No WhatsApp number for ${user.name}, skipping.`);
            continue;
          }

          const endDate = new Date(sub.endDate);
          const diffTime = now - endDate;
          const daysExpired = Math.floor(diffTime / (1000 * 60 * 60 * 24));
          const harga = sub.price || sub.package?.price || 0;
          const hargaFormatted = harga.toLocaleString("id-ID");
          const companyName = companyInfo?.name || user.name;
          const paketName = sub.package?.name || "Unknown";

          // Variasi pesan berdasarkan hari expired
          let message = "";
          if (daysExpired <= 3) {
            // H+1 s/d H+3: Pesan ramah pengingat
            message = `Halo Kak *${user.name}*, 👋\n\nKami dari *PT. Industri Quality Internasional* ingin mengingatkan bahwa paket *${paketName}* untuk *${companyName}* telah berakhir pada *${endDate.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}*.\n\nSudah *${daysExpired} hari* sejak paket berakhir. Silakan segera perpanjang untuk tetap menikmati layanan tanpa gangguan.\n\n💡 *Cara perpanjang:*\n1. Login ke dashboard\n2. Masuk ke menu Paket\n3. Pilih paket & lakukan pembayaran\n\nTerima kasih! 🙏`;
          } else if (daysExpired <= 7) {
            // H+4 s/d H+7: Pesan lebih tegas
            message = `Halo Kak *${user.name}*,\n\nPaket *${paketName}* untuk *${companyName}* sudah berakhir *${daysExpired} hari* yang lalu (*${endDate.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}*).\n\n⚠️ Akun Anda sudah dalam status *non-aktif*. Beberapa fitur mungkin tidak dapat digunakan.\n\nUntuk mengaktifkan kembali, silakan segera perpanjang paket Anda melalui dashboard Wiku.\n\n💰 *Paket ${paketName}: Rp ${hargaFormatted}/bulan*\n\nJangan tunda lagi ya Kak! 🙏`;
          } else {
            // H+8 s/d H+14: Pesan final
            message = `Halo Kak *${user.name}*,\n\nIni pengingat terakhir kami. Paket *${paketName}* untuk *${companyName}* sudah berakhir *${daysExpired} hari* yang lalu.\n\n❌ Akun Anda masih dalam status *non-aktif*.\n\nJika dalam *${14 - daysExpired} hari* ke depan belum ada perpanjangan, kami akan melakukan peninjauan ulang terhadap akun Anda.\n\n💡 Silakan hubungi kami jika ada pertanyaan atau kendala dalam melakukan perpanjangan.\n\nTerima kasih! 🙏`;
          }

          await WhatsappClient.sendMessage(
            [{ number: whatsappNo, message }],
            process.env.ACCESS_TOKEN_WA,
          );

          console.log(`✅ Follow-up (H+${daysExpired}) sent to ${whatsappNo} (${user.name})`);

          // Delay 5 detik antar pesan
          await new Promise((resolve) => setTimeout(resolve, 5000));
        } catch (error) {
          console.error(`❌ Error sending follow-up to ${sub.user?.name}:`, error.message);
        }
      }

      console.log(`✅ Expired Vendor Follow-up completed. Sent to ${unpaidExpired.length} vendors.`);
    } catch (error) {
      console.error("❌ Expired Vendor Follow-up Scheduler Error:", error);
    }
  });
};
