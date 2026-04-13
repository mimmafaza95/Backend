import cron from "node-cron";
import { Op } from "sequelize";
import CrmLead from "../../models/CrmLead.js";
import CrmFollowUp from "../../models/CrmFollowUp.js";
import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import WhatsappClient from "../../helper/WhatsapClient.js";

/**
 * Scheduler 1: Auto-generate leads dari company yang expired
 * Jalan setiap hari jam 1 pagi
 */
export const startCrmAutoGenerateLeads = () => {
  cron.schedule("0 1 * * *", async () => {
    console.log("🤖 CRM: Auto-generate leads dari company expired...");
    try {
      // Cari company yang expired dan belum punya lead
      const expiredCompanies = await Users.findAll({
        where: { role: "vendor" },
        include: [
          {
            model: CompanyInformation,
            required: false,
          },
          {
            model: VendorSubscription,
            required: true,
            where: {
              endDate: { [Op.lt]: new Date() },
            },
          },
        ],
      });

      let createdCount = 0;

      // Ambil semua sales yang aktif untuk auto-assign
      const salesList = await Users.findAll({
        where: { role: "sales" },
        order: [['id', 'ASC']]
      });

      for (const company of expiredCompanies) {
        // Cek apakah sudah ada lead
        const existingLead = await CrmLead.findOne({
          where: { companyId: company.id },
        });

        if (!existingLead) {
          // Hitung berapa hari expired
          const expiredDate = company.vendor_subcription?.endDate ? new Date(company.vendor_subcription.endDate) : new Date();
          const daysSinceExpired = Math.floor(
            (new Date() - expiredDate) / (1000 * 60 * 60 * 24)
          );

          // Tentukan priority berdasarkan lama expired
          let priority = "sedang";
          if (daysSinceExpired > 90) {
            priority = "Mendesak";
          } else if (daysSinceExpired > 30) {
            priority = "tinggi";
          }

          // Auto-assign ke sales (round-robin)
          let assignedTo = null;
          if (salesList.length > 0) {
            const salesIndex = createdCount % salesList.length;
            assignedTo = salesList[salesIndex].id;
          }

          await CrmLead.create({
            companyId: company.id,
            companyName:
              company.company_information?.name || company.name,
            contactPerson: company.name,
            whatsappNo: company.company_information?.whatsappNo || "",
            email: company.email,
            source: "expired_customer",
            priority: priority,
            stage: "baru",
            status: "terbuka",
            notes: `Customer expired - ${daysSinceExpired} hari sejak subscription berakhir (${company.vendor_subcription?.endDate || 'Unknown'})`,
            expectedValue: company.vendor_subcription?.price || 0,
            assignedTo: assignedTo,
          });

          createdCount++;
        }
      }

      console.log(
        `✅ CRM: Berhasil membuat ${createdCount} leads dari company expired`
      );
    } catch (error) {
      console.error("❌ CRM Auto-generate Leads Error:", error);
    }
  });
};

/**
 * Scheduler 2: Reminder untuk sales bahwa ada leads yang perlu di-follow-up
 * Jalan setiap hari jam 9 pagi (sebelum jam kerja)
 */
export const startCrmFollowUpReminder = () => {
  cron.schedule("0 9 * * *", async () => {
    console.log("⏰ CRM: Reminder follow-up untuk sales...");
    try {
      // Cari leads yang belum di-follow-up lebih dari 7 hari
      const overdueLeads = await CrmLead.findAll({
        where: {
          status: { [Op.in]: ["terbuka", "diproses"] },
          [Op.or]: [
            {
              nextFollowUpDate: {
                [Op.lt]: new Date(),
              },
            },
            {
              lastFollowUpDate: {
                [Op.lt]: new Date(
                  new Date().setDate(new Date().getDate() - 7)
                ),
              },
            },
          ],
        },
        include: [
          {
            model: Users,
            as: "assignedSales",
            required: true,
          },
        ],
      });

      console.log(
        `🔍 CRM: Ditemukan ${overdueLeads.length} leads yang perlu di-follow-up`
      );

      // Group by assigned sales
      const salesMap = {};
      for (const lead of overdueLeads) {
        const salesId = lead.assignedSales?.id;
        if (!salesMap[salesId]) {
          salesMap[salesId] = {
            sales: lead.assignedSales,
            leads: [],
          };
        }
        salesMap[salesId].leads.push(lead);
      }

      // Kirim reminder ke setiap sales
      for (const [salesId, data] of Object.entries(salesMap)) {
        const sales = data.sales;
        const leads = data.leads;

        if (!sales) continue;

        // Cari nomor WhatsApp sales (dari Users atau CompanyInformation)
        const salesInfo = await Users.findByPk(salesId, {
          include: [
            {
              model: CompanyInformation,
              required: false,
            },
          ],
        });

        const whatsappNo =
          salesInfo?.company_information?.whatsappNo;
        if (!whatsappNo) {
          console.log(
            `⚠️ Sales ${sales.name} tidak memiliki nomor WhatsApp`
          );
          continue;
        }

        // Buat pesan reminder
        const leadsList = leads
          .map(
            (lead, idx) =>
              `${idx + 1}. *${lead.companyName}* - ${lead.stage} (Priority: ${lead.priority})`
          )
          .join("\n");

        const message = `🔔 *Reminder Follow-up CRM*\n\nHalo *${sales.name}*,\n\nAda *${leads.length} leads* yang perlu kamu follow-up hari ini:\n\n${leadsList}\n\nYuk segera lakukan follow-up! 💪\n\n_Semangat closing!_ 🚀`;

        // Kirim via WhatsApp
        await WhatsappClient.sendMessage(
          [{ number: whatsappNo, message: message }],
          process.env.ACCESS_TOKEN_WA
        );

        console.log(
          `✅ CRM: Reminder dikirim ke sales ${sales.name} (${leads.length} leads)`
        );

        // Delay agar tidak spam
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    } catch (error) {
      console.error("❌ CRM Follow-up Reminder Error:", error);
    }
  });
};

/**
 * Scheduler 3: Auto-archive leads yang sudah kalah/kalah lebih dari 90 hari
 * Jalan setiap hari jam 2 pagi
 */
export const startCrmAutoArchive = () => {
  cron.schedule("0 2 * * *", async () => {
    console.log("🗄️ CRM: Auto-archive leads lama...");
    try {
      const ninetyDaysAgo = new Date();
      ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

      const oldLeads = await CrmLead.findAll({
        where: {
          status: { [Op.in]: ["kalah", "diarsipkan"] },
          updatedAt: {
            [Op.lt]: ninetyDaysAgo,
          },
        },
      });

      let archivedCount = 0;
      for (const lead of oldLeads) {
        await lead.update({ status: "diarsipkan" });
        archivedCount++;
      }

      console.log(
        `✅ CRM: Berhasil mengarsipkan ${archivedCount} leads lama`
      );
    } catch (error) {
      console.error("❌ CRM Auto-archive Error:", error);
    }
  });
};

/**
 * Export semua CRM scheduler
 */
export const startCrmSchedulers = () => {
  startCrmAutoGenerateLeads();
  startCrmFollowUpReminder();
  startCrmAutoArchive();
  console.log("✅ CRM Schedulers registered");
};
