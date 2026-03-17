import cron from "node-cron";
import Users from "../../models/Users.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import CompanyInformation from "../../models/CompanyInformation.js";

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

        const message = `Halo Kak *${user.name}*,\n\nKami dari *Wiku ID* ingin mengingatkan bahwa tagihan Anda untuk *${payment.title} (${payment.invoiceId})* sebesar *Rp ${payment.amount?.toLocaleString()}* masih berstatus *PENDING*.\n\nSilakan segera lakukan pembayaran melalui link berikut:\n\n🔗 ${payment.paymentUrl}\n\nAbaikan pesan ini jika sudah melakukan pembayaran. Terima kasih! 🙏`;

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
};
