import CrmLead from "./CrmLead.js";
import CrmFollowUp from "./CrmFollowUp.js";
import SalesTarget from "./SalesTarget.js";
import Users from "./Users.js";
import CompanyInformation from "./CompanyInformation.js";

const setupCrmAssociations = () => {
  // ====== CRM Lead Associations ======
  
  // Lead belongs to Company (via Users)
  CrmLead.belongsTo(Users, {
    as: "company",
    foreignKey: "companyId",
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  });
  Users.hasMany(CrmLead, {
    as: "crmLeads",
    foreignKey: "companyId",
  });

  // Lead belongs to assigned Sales user
  CrmLead.belongsTo(Users, {
    as: "assignedSales",
    foreignKey: "assignedTo",
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  });
  Users.hasMany(CrmLead, {
    as: "assignedLeads",
    foreignKey: "assignedTo",
  });

  // Lead belongs to creator user
  CrmLead.belongsTo(Users, {
    as: "creator",
    foreignKey: "createdBy",
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  });

  // Lead has many follow-ups
  CrmLead.hasMany(CrmFollowUp, {
    as: "followUps",
    foreignKey: "leadId",
    onDelete: "CASCADE",
  });

  // Lead belongs to CompanyInformation (optional direct link)
  CrmLead.belongsTo(CompanyInformation, {
    as: "companyInfo",
    foreignKey: "companyId",
    constraints: false,
    onDelete: "SET NULL",
  });

  // ====== CRM FollowUp Associations ======

  // FollowUp belongs to Lead
  CrmFollowUp.belongsTo(CrmLead, {
    as: "lead",
    foreignKey: "leadId",
    onDelete: "CASCADE",
  });

  // FollowUp belongs to Sales user
  CrmFollowUp.belongsTo(Users, {
    as: "sales",
    foreignKey: "salesId",
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  });
  Users.hasMany(CrmFollowUp, {
    as: "followUps",
    foreignKey: "salesId",
  });

  // FollowUp belongs to creator user
  CrmFollowUp.belongsTo(Users, {
    as: "creator",
    foreignKey: "createdBy",
    onDelete: "SET NULL",
    onUpdate: "CASCADE",
  });

  // ====== Sales Target Associations ======

  // SalesTarget belongs to Sales user
  SalesTarget.belongsTo(Users, {
    as: "sales",
    foreignKey: "salesId",
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  });
  Users.hasMany(SalesTarget, {
    as: "salesTargets",
    foreignKey: "salesId",
  });

  console.log("✅ CRM Associations setup complete");
};

export default setupCrmAssociations;
