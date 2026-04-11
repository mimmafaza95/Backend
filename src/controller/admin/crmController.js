import { Op, Sequelize } from "sequelize";
import CrmLead from "../../models/CrmLead.js";
import CrmFollowUp from "../../models/CrmFollowUp.js";
import SalesTarget from "../../models/SalesTarget.js";
import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import Vendor from "../../models/Vendor.js";

// ====== DASHBOARD CRM ======

export const getDashboardCrm = async (req, res) => {
  try {
    console.log("📊 CRM Dashboard - Starting...");
    console.log("👤 User ID from token:", req.userId);

    // Get user ID from token
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    // ADMIN: Menampilkan semua leads (tanpa filter assignedTo)
    const whereCondition = {};
    console.log("👑 Showing ALL leads (ADMIN dashboard)");
    console.log("🔍 Where condition:", JSON.stringify(whereCondition));

    // Stats total leads
    const totalLeads = await CrmLead.count({ where: whereCondition });
    console.log("✅ Total leads:", totalLeads);

    const leadsBaru = await CrmLead.count({ where: { ...whereCondition, stage: "baru" } });
    const leadsDiproses = await CrmLead.count({
      where: { ...whereCondition, stage: { [Op.in]: ["dihubungi", "proposal", "negosiasi"] } }
    });
    const leadsMenang = await CrmLead.count({ where: { ...whereCondition, stage: "menang" } });
    const leadsKalah = await CrmLead.count({ where: { ...whereCondition, stage: "kalah" } });

    // Conversion rate
    const conversionRate = totalLeads > 0
      ? parseFloat(((leadsMenang / totalLeads) * 100).toFixed(2))
      : 0;

    // Leads by source
    const leadsBySource = await CrmLead.findAll({
      where: whereCondition,
      attributes: [
        "source",
        [Sequelize.fn("COUNT", "id"), "count"]
      ],
      group: ["source"],
      raw: true
    });

    // Leads by stage
    const leadsByStage = await CrmLead.findAll({
      where: whereCondition,
      attributes: [
        "stage",
        [Sequelize.fn("COUNT", "id"), "count"]
      ],
      group: ["stage"],
      raw: true
    });

    // Leads by priority
    const leadsByPriority = await CrmLead.findAll({
      where: whereCondition,
      attributes: [
        "priority",
        [Sequelize.fn("COUNT", "id"), "count"]
      ],
      group: ["priority"],
      raw: true
    });

    // Total expected value
    const totalExpectedValue = await CrmLead.sum("expectedValue", {
      where: { ...whereCondition, status: { [Op.in]: ["terbuka", "diproses"] } }
    });

    // Recent leads (last 10)
    const recentLeads = await CrmLead.findAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: 10,
      include: [
        {
          model: Users,
          as: "assignedSales",
          attributes: ["id", "name", "email"]
        }
      ]
    });

    // Follow-up statistics - filter by sales yang login
    const totalFollowUps = await CrmFollowUp.count({
      include: [{
        model: CrmLead,
        as: "lead",
        where: whereCondition
      }]
    });
    
    const followUpsThisWeek = await CrmFollowUp.count({
      where: {
        followUpDate: {
          [Op.gte]: new Date(new Date().setDate(new Date().getDate() - 7))
        }
      },
      include: [{
        model: CrmLead,
        as: "lead",
        where: whereCondition
      }]
    });

    // Overdue follow-ups (nextFollowUpDate already passed but not done)
    const overdueLeads = await CrmLead.count({
      where: {
        ...whereCondition,
        nextFollowUpDate: {
          [Op.lt]: new Date()
        },
        status: { [Op.in]: ["terbuka", "diproses"] }
      }
    });

    console.log("✅ CRM Dashboard - Success");

    res.json({
      success: true,
      data: {
        stats: {
          totalLeads,
          leadsBaru,
          leadsDiproses,
          leadsMenang,
          leadsKalah,
          conversionRate,
          totalExpectedValue: totalExpectedValue || 0,
          totalFollowUps,
          followUpsThisWeek,
          overdueLeads
        },
        leadsBySource,
        leadsByStage,
        leadsByPriority,
        recentLeads
      }
    });
  } catch (error) {
    console.error("❌ Error getDashboardCrm:", error.message);
    console.error("Stack:", error.stack);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil dashboard CRM",
      error: error.message
    });
  }
};

// ====== DASHBOARD FOR SALES (Filtered by assignedTo) ======

export const getSalesDashboard = async (req, res) => {
  try {
    console.log("📊 Sales Dashboard - Starting...");
    console.log("👤 User ID from token:", req.userId);

    // Get user ID from token
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    // SALES: Hanya menampilkan leads yang di-assign ke mereka
    const whereCondition = { assignedTo: userId };
    console.log("🔒 Filtering for SALES user only");
    console.log("🔍 Where condition:", JSON.stringify(whereCondition));

    // Stats total leads
    const totalLeads = await CrmLead.count({ where: whereCondition });
    console.log("✅ Total leads:", totalLeads);

    const leadsBaru = await CrmLead.count({ where: { ...whereCondition, stage: "baru" } });
    const leadsDiproses = await CrmLead.count({
      where: { ...whereCondition, stage: { [Op.in]: ["dihubungi", "proposal", "negosiasi"] } }
    });
    const leadsMenang = await CrmLead.count({ where: { ...whereCondition, stage: "menang" } });
    const leadsKalah = await CrmLead.count({ where: { ...whereCondition, stage: "kalah" } });

    // Conversion rate
    const conversionRate = totalLeads > 0
      ? parseFloat(((leadsMenang / totalLeads) * 100).toFixed(2))
      : 0;

    // Leads by source
    const leadsBySource = await CrmLead.findAll({
      where: whereCondition,
      attributes: [
        "source",
        [Sequelize.fn("COUNT", "id"), "count"]
      ],
      group: ["source"],
      raw: true
    });

    // Leads by stage
    const leadsByStage = await CrmLead.findAll({
      where: whereCondition,
      attributes: [
        "stage",
        [Sequelize.fn("COUNT", "id"), "count"]
      ],
      group: ["stage"],
      raw: true
    });

    // Leads by priority
    const leadsByPriority = await CrmLead.findAll({
      where: whereCondition,
      attributes: [
        "priority",
        [Sequelize.fn("COUNT", "id"), "count"]
      ],
      group: ["priority"],
      raw: true
    });

    // Total expected value
    const totalExpectedValue = await CrmLead.sum("expectedValue", {
      where: { ...whereCondition, status: { [Op.in]: ["terbuka", "diproses"] } }
    });

    // Recent leads (last 10)
    const recentLeads = await CrmLead.findAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: 10,
      include: [
        {
          model: Users,
          as: "assignedSales",
          attributes: ["id", "name", "email"]
        }
      ]
    });

    // Follow-up statistics - filter by sales yang login
    const totalFollowUps = await CrmFollowUp.count({
      include: [{
        model: CrmLead,
        as: "lead",
        where: whereCondition
      }]
    });
    
    const followUpsThisWeek = await CrmFollowUp.count({
      where: {
        followUpDate: {
          [Op.gte]: new Date(new Date().setDate(new Date().getDate() - 7))
        }
      },
      include: [{
        model: CrmLead,
        as: "lead",
        where: whereCondition
      }]
    });

    // Overdue follow-ups (nextFollowUpDate already passed but not done)
    const overdueLeads = await CrmLead.count({
      where: {
        ...whereCondition,
        nextFollowUpDate: {
          [Op.lt]: new Date()
        },
        status: { [Op.in]: ["terbuka", "diproses"] }
      }
    });

    console.log("✅ Sales Dashboard - Success");

    res.json({
      success: true,
      data: {
        stats: {
          totalLeads,
          leadsBaru,
          leadsDiproses,
          leadsMenang,
          leadsKalah,
          conversionRate,
          totalExpectedValue: totalExpectedValue || 0,
          totalFollowUps,
          followUpsThisWeek,
          overdueLeads
        },
        leadsBySource,
        leadsByStage,
        leadsByPriority,
        recentLeads
      }
    });
  } catch (error) {
    console.error("❌ Error getSalesDashboard:", error.message);
    console.error("Stack:", error.stack);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil dashboard sales",
      error: error.message
    });
  }
};

// ====== LEADS LIST FOR SALES (My Leads) ======

export const listMyLeads = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 20,
      search = "",
      stage = "",
      priority = "",
      status = "",
      sortBy = "createdAt",
      sortOrder = "DESC"
    } = req.query;

    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    const whereCondition = {
      assignedTo: userId
    };

    if (search) {
      whereCondition[Op.or] = [
        { companyName: { [Op.like]: `%${search}%` } },
        { contactPerson: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } }
      ];
    }

    if (stage) {
      whereCondition.stage = stage;
    }

    if (priority) {
      whereCondition.priority = priority;
    }

    if (status) {
      whereCondition.status = status;
    }

    const offset = (parseInt(page) - 1) * parseInt(pageSize);

    const { count, rows } = await CrmLead.findAndCountAll({
      where: whereCondition,
      order: [[sortBy, sortOrder]],
      limit: parseInt(pageSize),
      offset: offset,
      include: [
        {
          model: Users,
          as: "assignedSales",
          attributes: ["id", "name", "email", "imageProfile"]
        },
        {
          model: Users,
          as: "company",
          attributes: ["id", "name", "email"],
          include: [
            {
              model: CompanyInformation,
              attributes: ["id", "name", "whatsappNo", "vendorLogo"]
            },
            {
              model: VendorSubscription,
              as: "vendor_subcription",
              attributes: ["id", "price", "startDate", "endDate", "status"],
              include: [
                {
                  model: Package,
                  as: "package",
                  attributes: ["id", "name", "slug"]
                }
              ]
            }
          ]
        },
        {
          model: CrmFollowUp,
          as: "followUps",
          include: [
            {
              model: Users,
              as: "sales",
              attributes: ["id", "name"]
            }
          ]
        }
      ],
      distinct: true
    });

    res.json({
      success: true,
      data: {
        rows,
        count,
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        totalPages: Math.ceil(count / parseInt(pageSize))
      }
    });
  } catch (error) {
    console.error("Error listMyLeads:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat memuat data leads"
    });
  }
};

// ====== LEADS LIST ======

export const listLeads = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 20,
      search = "",
      stage = "",
      priority = "",
      status = "",
      source = "",
      assignedTo = "",
      sortBy = "createdAt",
      sortOrder = "DESC"
    } = req.query;

    const whereCondition = {};

    // Search by company name, contact person, whatsapp
    if (search) {
      whereCondition[Op.or] = [
        { companyName: { [Op.like]: `%${search}%` } },
        { contactPerson: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } }
      ];
    }

    // Filter by stage
    if (stage) {
      whereCondition.stage = stage;
    }

    // Filter by priority
    if (priority) {
      whereCondition.priority = priority;
    }

    // Filter by status
    if (status) {
      whereCondition.status = status;
    }

    // Filter by source
    if (source) {
      whereCondition.source = source;
    }

    // Filter by assigned sales
    if (assignedTo) {
      whereCondition.assignedTo = assignedTo;
    }

    const offset = (parseInt(page) - 1) * parseInt(pageSize);

    const { count, rows } = await CrmLead.findAndCountAll({
      where: whereCondition,
      order: [[sortBy, sortOrder]],
      limit: parseInt(pageSize),
      offset: offset,
      include: [
        {
          model: Users,
          as: "assignedSales",
          attributes: ["id", "name", "email", "imageProfile"]
        },
        {
          model: Users,
          as: "company",
          attributes: ["id", "name", "email"],
          include: [
            {
              model: CompanyInformation,
              attributes: ["id", "name", "whatsappNo", "vendorLogo"]
            },
            {
              model: VendorSubscription,
              as: "vendor_subcription",
              attributes: ["id", "price", "startDate", "endDate", "status"],
              include: [
                {
                  model: Package,
                  as: "package",
                  attributes: ["id", "name", "slug"]
                }
              ]
            }
          ]
        },
        {
          model: CrmFollowUp,
          as: "followUps",
          include: [
            {
              model: Users,
              as: "sales",
              attributes: ["id", "name"]
            }
          ]
        }
      ],
      distinct: true
    });

    res.json({
      success: true,
      data: {
        rows,
        count,
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        totalPages: Math.ceil(count / parseInt(pageSize))
      }
    });
  } catch (error) {
    console.error("Error listLeads:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil data leads"
    });
  }
};

// ====== GET LEAD DETAIL ======

export const getLeadDetail = async (req, res) => {
  try {
    const { id } = req.params;

    const lead = await CrmLead.findByPk(id, {
      include: [
        {
          model: Users,
          as: "assignedSales",
          attributes: ["id", "name", "email", "imageProfile"]
        },
        {
          model: Users,
          as: "company",
          attributes: ["id", "name", "email"],
          include: [
            {
              model: CompanyInformation,
              attributes: ["id", "name", "whatsappNo", "vendorLogo", "address"]
            }
          ]
        },
        {
          model: Users,
          as: "creator",
          attributes: ["id", "name", "email"]
        },
        {
          model: CrmFollowUp,
          as: "followUps",
          order: [["followUpDate", "DESC"]],
          include: [
            {
              model: Users,
              as: "sales",
              attributes: ["id", "name", "email"]
            },
            {
              model: Users,
              as: "creator",
              attributes: ["id", "name"]
            }
          ]
        }
      ]
    });

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead tidak ditemukan"
      });
    }

    res.json({
      success: true,
      data: lead
    });
  } catch (error) {
    console.error("Error getLeadDetail:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil detail lead"
    });
  }
};

// ====== CREATE LEAD ======

export const createLead = async (req, res) => {
  try {
    const {
      companyId,
      assignedTo,
      companyName,
      contactPerson,
      whatsappNo,
      email,
      source,
      priority,
      notes,
      expectedValue,
      nextFollowUpDate
    } = req.body;

    if (!companyName) {
      return res.status(400).json({
        success: false,
        message: "Nama company wajib diisi"
      });
    }

    const lead = await CrmLead.create({
      companyId,
      assignedTo,
      companyName,
      contactPerson,
      whatsappNo,
      email,
      source: source || "website",
      priority: priority || "sedang",
      notes,
      expectedValue,
      nextFollowUpDate,
      createdBy: req.userId || null
    });

    res.status(201).json({
      success: true,
      message: "Lead berhasil dibuat",
      data: lead
    });
  } catch (error) {
    console.error("Error createLead:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat membuat lead"
    });
  }
};

// ====== UPDATE LEAD ======

export const updateLead = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const lead = await CrmLead.findByPk(id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead tidak ditemukan"
      });
    }

    // Jika stage diubah jadi "menang", update status dan convertedAt
    if (updateData.stage === "menang" && lead.stage !== "menang") {
      updateData.status = "konversi";
      updateData.convertedAt = new Date();
    }

    // Jika stage diubah jadi "kalah", update status
    if (updateData.stage === "kalah" && lead.stage !== "kalah") {
      updateData.status = "kalah";
    }

    await lead.update(updateData);

    res.json({
      success: true,
      message: "Lead berhasil diupdate",
      data: lead
    });
  } catch (error) {
    console.error("Error updateLead:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengupdate lead"
    });
  }
};

// ====== DELETE LEAD ======

export const deleteLead = async (req, res) => {
  try {
    const { id } = req.params;

    const lead = await CrmLead.findByPk(id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead tidak ditemukan"
      });
    }

    await lead.destroy();

    res.json({
      success: true,
      message: "Lead berhasil dihapus"
    });
  } catch (error) {
    console.error("Error deleteLead:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat menghapus lead"
    });
  }
};

// ====== ASSIGN LEAD TO SALES ======

export const assignLead = async (req, res) => {
  try {
    const { id } = req.params;
    const { assignedTo } = req.body;

    if (!assignedTo) {
      return res.status(400).json({
        success: false,
        message: "ID Sales wajib diisi"
      });
    }

    const lead = await CrmLead.findByPk(id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead tidak ditemukan"
      });
    }

    await lead.update({ assignedTo });

    // Get sales info for response
    const sales = await Users.findByPk(assignedTo, {
      attributes: ["id", "name", "email"]
    });

    res.json({
      success: true,
      message: `Lead berhasil di-assign ke ${sales?.name}`,
      data: lead
    });
  } catch (error) {
    console.error("Error assignLead:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat meng-assign lead"
    });
  }
};

// ====== CONVERT LEAD TO CUSTOMER ======

export const convertLead = async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const lead = await CrmLead.findByPk(id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead tidak ditemukan"
      });
    }

    await lead.update({
      stage: "menang",
      status: "konversi",
      convertedAt: new Date(),
      notes: notes ? `${lead.notes}\n\nKonversi: ${notes}` : lead.notes
    });

    res.json({
      success: true,
      message: "Lead berhasil dikonversi menjadi customer",
      data: lead
    });
  } catch (error) {
    console.error("Error convertLead:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengkonversi lead"
    });
  }
};

// ====== FOLLOW-UP LOG ======

export const createFollowUp = async (req, res) => {
  try {
    const { leadId } = req.params;
    const { type, notes, outcome, nextAction } = req.body;

    if (!notes) {
      return res.status(400).json({
        success: false,
        message: "Catatan follow-up wajib diisi"
      });
    }

    const lead = await CrmLead.findByPk(leadId);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead tidak ditemukan"
      });
    }

    // Create follow-up record
    const followUp = await CrmFollowUp.create({
      leadId,
      salesId: lead.assignedTo || req.userId || null,
      type: type || "whatsapp",
      notes,
      outcome,
      nextAction,
      createdBy: req.userId || null
    });

    // Update lead's follow-up tracking
    await lead.update({
      lastFollowUpDate: new Date(),
      followUpCount: lead.followUpCount + 1
    });

    res.status(201).json({
      success: true,
      message: "Follow-up berhasil dicatat",
      data: followUp
    });
  } catch (error) {
    console.error("Error createFollowUp:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mencatat follow-up"
    });
  }
};

// ====== GET EXPIRED COMPANIES (For Lead Generation) ======

export const getExpiredCompanies = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 20,
      search = "",
      daysExpired = ""
    } = req.query;

    // Find companies with expired or no subscription
    const whereCondition = {
      role: "vendor"
    };

    const includeCondition = [
      {
        model: CompanyInformation,
        required: false
      },
      {
        model: VendorSubscription,
        required: false
      }
    ];

    // Search
    if (search) {
      whereCondition.name = { [Op.like]: `%${search}%` };
    }

    const offset = (parseInt(page) - 1) * parseInt(pageSize);

    const { count, rows } = await Users.findAndCountAll({
      where: whereCondition,
      include: includeCondition,
      order: [["createdAt", "DESC"]],
      limit: parseInt(pageSize),
      offset: offset,
      distinct: true
    });

    // Filter expired companies
    const expiredCompanies = rows.filter(user => {
      const subscription = user.vendor_subscription;
      if (!subscription) return true; // No subscription = expired
      
      if (daysExpired) {
        const expiredDate = new Date(subscription.endDate);
        const daysSinceExpired = Math.floor(
          (new Date() - expiredDate) / (1000 * 60 * 60 * 24)
        );
        return daysSinceExpired >= parseInt(daysExpired);
      }
      
      return new Date(subscription.endDate) < new Date();
    });

    res.json({
      success: true,
      data: {
        rows: expiredCompanies,
        count: expiredCompanies.length,
        page: parseInt(page),
        pageSize: parseInt(pageSize)
      }
    });
  } catch (error) {
    console.error("Error getExpiredCompanies:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil company expired"
    });
  }
};

// ====== AUTO GENERATE LEADS FROM EXPIRED COMPANIES ======

export const autoGenerateLeads = async (req, res) => {
  try {
    console.log("🔍 autoGenerateLeads - Starting...");
    
    // Find all vendors
    const allVendors = await Users.findAll({
      where: { role: "vendor" },
      include: [
        {
          model: CompanyInformation,
          required: false
        },
        {
          model: VendorSubscription,
          required: false
        }
      ]
    });

    console.log(`✅ Found ${allVendors.length} total vendors`);

    // Filter expired manually
    const expiredCompanies = allVendors.filter(v => {
      const sub = v.vendor_subcription; // Note: typo from model tableName
      if (!sub || !sub.endDate) return false;
      return new Date(sub.endDate) < new Date();
    });

    console.log(`✅ Found ${expiredCompanies.length} expired companies`);

    let createdCount = 0;
    let errorCount = 0;

    for (let i = 0; i < expiredCompanies.length; i++) {
      const company = expiredCompanies[i];
      
      try {
        // Debug first company
        if (i === 0) {
          console.log("📋 First company data:", JSON.stringify({
            id: company.id,
            name: company.name,
            email: company.email,
            companyName: company.company_information?.name,
            whatsappNo: company.company_information?.whatsappNo,
            vendorSubcription: company.vendor_subcription ? {
              endDate: company.vendor_subcription.endDate,
              price: company.vendor_subcription.price
            } : null
          }, null, 2));
        }
        
        // Check if already has a lead
        const existingLead = await CrmLead.findOne({
          where: { companyId: company.id }
        });

        if (!existingLead) {
          // Hitung hari expired untuk priority
          const expiredDate = new Date(company.vendor_subcription.endDate);
          const daysSinceExpired = Math.floor((new Date() - expiredDate) / (1000 * 60 * 60 * 24));
          
          let priority = "sedang";
          if (daysSinceExpired > 90) priority = " Mendesak";
          else if (daysSinceExpired > 30) priority = "tinggi";

          await CrmLead.create({
            companyId: company.id,
            companyName: company.company_information?.name || company.name,
            contactPerson: company.name,
            whatsappNo: company.company_information?.whatsappNo || "",
            email: company.email,
            source: "website",
            priority: priority,
            stage: "baru",
            status: "terbuka",
            notes: `Customer expired - ${daysSinceExpired} hari sejak subscription berakhir`,
            expectedValue: company.vendor_subcription?.price || 0,
            createdBy: req.userId || null
          });
          createdCount++;
          
          if (createdCount <= 3) {
            console.log(`✅ Created lead #${createdCount}: ${company.company_information?.name || company.name}`);
          }
        }
      } catch (err) {
        errorCount++;
        if (errorCount <= 5) {
          console.error(`❌ Error #${errorCount} creating lead for company ${company.id}:`, err.message);
        }
      }

      // Log progress setiap 100 company
      if ((i + 1) % 100 === 0) {
        console.log(`⏳ Progress: ${i + 1}/${expiredCompanies.length} companies processed`);
      }
    }

    console.log(`✅ Created ${createdCount} leads (${errorCount} errors)`);

    res.json({
      success: true,
      message: `Berhasil membuat ${createdCount} leads dari company expired`,
      data: { createdCount, errorCount }
    });
  } catch (error) {
    console.error("❌ Error autoGenerateLeads:", error.message);
    console.error("Stack:", error.stack);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat generate leads otomatis",
      error: error.message
    });
  }
};

// ====== GET SALES LIST ======

export const getSalesList = async (req, res) => {
  try {
    const salesList = await Users.findAll({
      where: {
        role: "admin",
        roleName: "Sales"
      },
      attributes: ["id", "name", "email", "imageProfile", "roleName"],
      order: [["name", "ASC"]]
    });

    res.json({
      success: true,
      data: salesList
    });
  } catch (error) {
    console.error("Error getSalesList:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil daftar sales"
    });
  }
};

// ====== SALES TARGETS ======

// Get sales targets for current logged-in sales
export const getMyTargets = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    console.log("📊 getMyTargets - User ID:", userId);

    // Get current month and quarter date ranges
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    
    const currentQuarter = Math.floor(now.getMonth() / 3);
    const quarterStart = new Date(now.getFullYear(), currentQuarter * 3, 1);
    const quarterEnd = new Date(now.getFullYear(), currentQuarter * 3 + 3, 0, 23, 59, 59);

    console.log("📊 Period ranges:");
    console.log("  Month:", currentMonthStart.toISOString(), "to", currentMonthEnd.toISOString());
    console.log("  Quarter:", quarterStart.toISOString(), "to", quarterEnd.toISOString());

    // Fetch targets - use date range comparison instead of exact match
    // Filter by salesId OR by users with roleName='Sales'
    const [monthlyTarget, quarterlyTarget] = await Promise.all([
      SalesTarget.findOne({
        where: {
          salesId: userId,
          periodType: "monthly",
          periodStart: { [Op.lte]: currentMonthEnd },
          periodEnd: { [Op.gte]: currentMonthStart }
        },
        include: [{
          model: Users,
          as: "sales",
          attributes: ["id", "name", "email", "roleName"]
        }]
      }),
      SalesTarget.findOne({
        where: {
          salesId: userId,
          periodType: "quarterly",
          periodStart: { [Op.lte]: quarterEnd },
          periodEnd: { [Op.gte]: quarterStart }
        },
        include: [{
          model: Users,
          as: "sales",
          attributes: ["id", "name", "email", "roleName"]
        }]
      })
    ]);

    console.log("🎯 Targets found:");
    console.log("  Monthly:", monthlyTarget ? `Rp ${monthlyTarget.revenueTarget}` : "null");
    console.log("  Quarterly:", quarterlyTarget ? `Rp ${quarterlyTarget.revenueTarget}` : "null");

    // Calculate achieved from converted leads
    const calculateAchieved = async (startDate, endDate) => {
      const [result] = await CrmLead.findAll({
        where: {
          assignedTo: userId,
          stage: "menang",
          convertedAt: { [Op.gte]: startDate, [Op.lte]: endDate }
        },
        attributes: [
          [Sequelize.fn("COUNT", Sequelize.col("id")), "convertedCount"],
          [Sequelize.fn("SUM", Sequelize.col("expectedValue")), "achievedRevenue"]
        ],
        raw: true
      });

      const leadsCount = await CrmLead.count({
        where: {
          assignedTo: userId,
          createdAt: { [Op.gte]: startDate, [Op.lte]: endDate }
        }
      });

      return {
        revenue: parseFloat(result?.achievedRevenue || 0),
        leads: leadsCount,
        converted: parseInt(result?.convertedCount || 0)
      };
    };

    const [monthlyAchieieved, quarterlyAchieieved] = await Promise.all([
      calculateAchieved(currentMonthStart, currentMonthEnd),
      calculateAchieved(quarterStart, quarterEnd)
    ]);

    console.log("📈 Achieved:");
    console.log("  Monthly:", monthlyAchieieved);
    console.log("  Quarterly:", quarterlyAchieieved);

    res.json({
      success: true,
      data: {
        monthly: {
          target: monthlyTarget ? {
            revenue: parseFloat(monthlyTarget.revenueTarget),
            leads: monthlyTarget.leadsTarget,
            converted: monthlyTarget.conversionTarget
          } : null,
          achieved: monthlyAchieieved
        },
        quarterly: {
          target: quarterlyTarget ? {
            revenue: parseFloat(quarterlyTarget.revenueTarget),
            leads: quarterlyTarget.leadsTarget,
            converted: quarterlyTarget.conversionTarget
          } : null,
          achieved: quarterlyAchieieved
        },
        period: {
          month: { start: currentMonthStart, end: currentMonthEnd },
          quarter: { start: quarterStart, end: quarterEnd }
        }
      }
    });
  } catch (error) {
    console.error("Error getMyTargets:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil data target"
    });
  }
};

// Create or update sales target (admin only)
export const setSalesTarget = async (req, res) => {
  try {
    const { salesId, periodType, periodStart, periodEnd, revenueTarget, leadsTarget, conversionTarget } = req.body;

    if (!salesId || !periodType) {
      return res.status(400).json({
        success: false,
        message: "salesId dan periodType wajib diisi"
      });
    }

    // Validate periodType
    if (!["monthly", "quarterly"].includes(periodType)) {
      return res.status(400).json({
        success: false,
        message: "periodType harus 'monthly' atau 'quarterly'"
      });
    }

    // Parse dates
    const startDate = periodStart ? new Date(periodStart) : new Date();
    const endDate = periodEnd ? new Date(periodEnd) : new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0);

    // Check if target already exists
    const [target, created] = await SalesTarget.findOrCreate({
      where: {
        salesId,
        periodType,
        periodStart: startDate,
        periodEnd: endDate
      },
      defaults: {
        salesId,
        periodType,
        periodStart: startDate,
        periodEnd: endDate,
        revenueTarget: revenueTarget || 0,
        leadsTarget: leadsTarget || 0,
        conversionTarget: conversionTarget || 0,
        createdBy: req.userId
      }
    });

    if (!created) {
      // Update existing target
      await target.update({
        revenueTarget: revenueTarget !== undefined ? revenueTarget : target.revenueTarget,
        leadsTarget: leadsTarget !== undefined ? leadsTarget : target.leadsTarget,
        conversionTarget: conversionTarget !== undefined ? conversionTarget : target.conversionTarget
      });
    }

    res.json({
      success: true,
      message: created ? "Target berhasil dibuat" : "Target berhasil diupdate",
      data: target
    });
  } catch (error) {
    console.error("Error setSalesTarget:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat menyimpan target"
    });
  }
};

// Get all sales targets (admin view)
export const getAllSalesTargets = async (req, res) => {
  try {
    const { salesId, periodType } = req.query;

    const whereCondition = {};
    if (salesId) whereCondition.salesId = salesId;
    if (periodType) whereCondition.periodType = periodType;

    const targets = await SalesTarget.findAll({
      where: whereCondition,
      include: [{
        model: Users,
        as: "sales",
        attributes: ["id", "name", "email"]
      }],
      order: [["periodStart", "DESC"], ["createdAt", "DESC"]]
    });

    res.json({
      success: true,
      data: targets
    });
  } catch (error) {
    console.error("Error getAllSalesTargets:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengambil data target"
    });
  }
};
