import cron from "node-cron";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import { Op } from "sequelize";

export const startFollowUpScheduler = () => {
  // Jalankan setiap jam 10 pagi: 0 10 * * *
  // Untuk testing, kita bisa jalankan setiap menit (opsional)
  cron.schedule("0 10 * * *", async () => {
    console.log("⏰ Running Automatic Follow-up Scheduler...");
    try {
      // 1. Cari Pembayaran Pending
      const pendingPayments = await HistoryPayment.findAll({
        where: {
          status: {
            [Op.in]: ["pending", "unpaid", "SETTLEMENT_PENDING"], // Sesuaikan dengan status payment gateway Kakak
          },
        },
        include: [
          {
            model: Member,
            required: true,
          },
        ],
      });

      console.log(
        `🔍 Found ${pendingPayments.length} pending payments to follow up.`,
      );

      for (const payment of pendingPayments) {
        const member = payment.member;
        if (!member || !member.whatsappNo) continue;

        const message = `Halo Kak *${member.username}*,\n\nKami dari *Wiku Internet* ingin mengingatkan bahwa tagihan Anda untuk periode *${payment.monthYear}* sebesar *Rp ${payment.totalAmount?.toLocaleString()}* masih berstatus *PENDING*.\n\nSilakan segera lakukan pembayaran melalui link berikut:\n\n🔗 ${payment.paymentUrl}\n\nAbaikan pesan ini jika sudah melakukan pembayaran. Terima kasih! 🙏`;

        // Kirim via WhatsappClient
        // 'wiku_admin_devices' adalah token default yang saya lihat di whatsappController
        await WhatsappClient.sendMessage(
          [{ number: member.whatsappNo, message: message }],
          "wiku_admin_devices",
        );

        console.log(
          `✅ Follow-up sent to ${member.whatsappNo} (${member.username})`,
        );

        // Beri delay sedikit agar tidak spam
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }

      // 2. Cari Member yang akan JATUH TEMPO (Billing Date)
      // Logic ini bisa ditambahkan jika member.billingDate adalah tanggal (1-31)
      const today = new Date().getDate();
      const membersComingDue = await Member.findAll({
        where: {
          billingDate: (today + 1).toString(), // H-1 Jatuh Tempo
          status: 1,
        },
      });

      for (const member of membersComingDue) {
        if (!member.whatsappNo) continue;

        const message = `Halo Kak *${member.username}*,\n\nIni adalah pengingat bahwa layanan internet *Wiku* Anda akan jatuh tempo BESOK. Pastikan saldo tercukupi atau segera hubungi admin untuk perpanjangan ya!\n\nTerima kasih! ✨`;

        await WhatsappClient.sendMessage(
          [{ number: member.whatsappNo, message: message }],
          "wiku_admin_devices",
        );
      }
    } catch (error) {
      console.error("❌ Follow-up Scheduler Error:", error);
    }
  });
};
