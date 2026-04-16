import CompanyInformation from "./src/models/CompanyInformation.js";
import Vendor from "./src/models/Vendor.js";
import Member from "./src/models/Member.js";
import Users from "./src/models/Users.js";
import { Op } from "sequelize";

async function listAll() {
  try {
    const companyId = "223813303";
    const company = await CompanyInformation.findOne({ where: { vendorCode: companyId } });
    if (!company) return console.log("Company not found");

    const vendors = await Vendor.findAll({ where: { companyInformationId: company.id } });
    const vendorIds = vendors.map(v => v.id);

    const members = await Member.findAll({
      where: { vendorId: { [Op.in]: vendorIds }, status: 1 },
      include: [{ model: Users, attributes: ["name"] }]
    });

    console.log(`\n=== Daftar Member di Company ${company.name} (${companyId}) ===`);
    const data = members.map(m => ({
      username: m.username,
      display_name: m.user?.name,
      isolir: m.isolir
    }));
    
    // Filter YUYU dan DESY
    const filter = data.filter(d => 
      (d.username && d.username.toUpperCase().includes("YUYU")) || 
      (d.display_name && d.display_name.toUpperCase().includes("YUYU")) ||
      (d.username && d.username.toUpperCase().includes("DESY")) || 
      (d.display_name && d.display_name.toUpperCase().includes("DESY"))
    );

    if (filter.length > 0) {
      console.log("✅ Ditemukan target:");
      console.table(filter);
    } else {
      console.log("❌ Tetap tidak ditemukan nama YUYU atau DESY di company ini.");
      console.log("Sampel 30 member pertama:");
      console.table(data.slice(0, 30));
    }
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
listAll();
