// Perbaiki kepemilikan whatsapp_history yang salah karena nomor wiku_official dipakai bersama.
// Baris yang kontaknya BUKAN member dari device-nya akan dipindahkan ke device wiku_official milik
// company pemilik kontak tsb. Kontak yang bukan member mana pun dianggap orphan (opsional dihapus).
//
// Cara pakai:
//   node scripts/fix_whatsapp_history_ownership.mjs            # laporan saja (dry-run)
//   node scripts/fix_whatsapp_history_ownership.mjs --apply    # eksekusi UPDATE pemindahan
//   node scripts/fix_whatsapp_history_ownership.mjs --delete-orphans  # hapus baris orphan (tanpa member)
import { Sequelize } from "sequelize";
import dotenv from "dotenv";
dotenv.config();

const apply = process.argv.includes("--apply");
const deleteOrphans = process.argv.includes("--delete-orphans");

const db = new Sequelize(process.env.DATABASE_NAME, process.env.DATABASE_USERNAME, process.env.DATABASE_PASSWORD, {
  host: process.env.DATABASE_HOST,
  dialect: "mysql",
  port: process.env.DATABASE_PORT ?? "",
  timezone: "+07:00",
  logging: false,
});

const norm = (s) => {
  let c = String(s || "").replace(/\D/g, "");
  if (c.startsWith("0")) c = c.slice(1);
  if (!c.startsWith("62")) c = "62" + c;
  return c;
};

async function getCompanyMembersAndDevices() {
  // Semua wiku_official device beserta company-nya
  const [devices] = await db.query(
    `SELECT w.id, w.userId, w.number, ci.id AS companyId, ci.vendorCode
     FROM whatsapp_module w
     LEFT JOIN company_information ci ON ci.userId = w.userId
     WHERE w.deviceType = 'wiku_official'`
  );

  // Map perusahaan -> kumpulan vendor -> member -> daftar nomor
  const companyData = {};
  for (const d of devices) {
    if (!d.companyId) continue;
    if (companyData[d.companyId]) continue;
    const [vendors] = await db.query(`SELECT id FROM vendor WHERE companyInformationId = ${d.companyId}`);
    const vendorIds = vendors.map(v => v.id);
    const [members] = vendorIds.length
      ? await db.query(
          `SELECT m.id, m.whatsappNo FROM member m WHERE m.vendorId IN (${vendorIds.join(",")})`
        )
      : [[], []];
    companyData[d.companyId] = {
      vendorCode: d.vendorCode,
      userId: d.userId,
      deviceIds: devices.filter(x => x.companyId === d.companyId).map(x => x.id),
      memberPhones: new Set(members.map(m => norm(m.whatsappNo))),
    };
  }
  return { devices, companyData };
}

async function main() {
  await db.authenticate();
  const { devices, companyData } = await getCompanyMembersAndDevices();

  // Peta nomor member -> companyId (untuk reassign)
  const phoneToCompany = {};
  for (const [companyId, cd] of Object.entries(companyData)) {
    for (const p of cd.memberPhones) phoneToCompany[p] = Number(companyId);
  }

  let reassignCount = 0, orphanCount = 0;
  const groups = [];

  for (const dev of devices) {
    const [rows] = await db.query(
      `SELECT id, isIncoming, \`from\` AS f, \`to\` AS t, memberId FROM whatsapp_history WHERE whatsapp_module_id = ${dev.id}`
    );
    if (!rows.length) continue;

    for (const r of rows) {
      const contact = norm(r.isIncoming ? r.f : r.t);
      if (!contact) continue;

      const ownCompany = companyData[dev.companyId];
      // Apakah kontak adalah member dari company device ini?
      const isOwnMember = ownCompany?.memberPhones.has(contact) || false;
      if (isOwnMember) continue; // benar, biarkan

      // Bukan member company ini. Cari company pemilik sebenarnya.
      const targetCompanyId = phoneToCompany[contact];
      if (targetCompanyId && companyData[targetCompanyId]) {
        const targetDeviceId = companyData[targetCompanyId].deviceIds[0]; // device wiku_official company tsb
        groups.push({ id: r.id, fromDevice: dev.id, toDevice: targetDeviceId, contact, kind: "REASSIGN", vendorCode: companyData[targetCompanyId].vendorCode });
        reassignCount++;
      } else {
        groups.push({ id: r.id, fromDevice: dev.id, contact, kind: "ORPHAN", vendorCode: "-" });
        orphanCount++;
      }
    }
  }

  console.log(`\n=== LAPORAN (device wiku_official) ===`);
  console.log(`Kontak bukan member dari device-nya: REASSIGN=${reassignCount} | ORPHAN=${orphanCount}\n`);

  const table = {};
  groups.forEach(g => { table[g.kind] = table[g.kind] || []; table[g.kind].push(g); });

  console.log(`--- REASSIGN (akan dipindah ke device company pemilik kontak) [${reassignCount}] ---`);
  (table.REASSIGN || []).slice(0, 60).forEach(g => console.log(`  #${g.id}  device ${g.fromDevice} -> ${g.toDevice}  ${g.contact}  (${g.vendorCode})`));

  console.log(`\n--- ORPHAN (tidak terdaftar di member mana pun) [${orphanCount}] ---`);
  (table.ORPHAN || []).slice(0, 60).forEach(g => console.log(`  #${g.id}  device ${g.fromDevice}  ${g.contact}`));

  if (apply) {
    const upRows = (table.REASSIGN || []).map(g => g.id);
    if (upRows.length) {
      const placeholders = upRows.map(() => "?").join(",");
      await db.query(
        `UPDATE whatsapp_history SET whatsapp_module_id = ? WHERE id IN (${placeholders})`,
        { replacements: [table.REASSIGN[0].toDevice, ...upRows] }
      );
      console.log(`\n[APPLY] UPDATE ${upRows.length} baris -> device pemilik kontak.`);
    }
    if (deleteOrphans) {
      const delRows = (table.ORPHAN || []).map(g => g.id);
      if (delRows.length) {
        const placeholders = delRows.map(() => "?").join(",");
        await db.query(`DELETE FROM whatsapp_history WHERE id IN (${placeholders})`, { replacements: delRows });
        console.log(`[APPLY] DELETE ${delRows.length} baris orphan.`);
      }
    } else {
      console.log(`[APPLY] Tidak menghapus orphan (kecuali --delete-orphans).`);
    }
  } else {
    console.log(`\n(dry-run — tidak ada perubahan. Jalankan dengan --apply untuk mengeksekusi; --delete-orphans untuk menghapus orphan.)`);
  }

  await db.close();
}

main().then(() => process.exit(0)).catch(e => { console.error("ERR", e.message); process.exit(1); });
