import dotenv from "dotenv";
dotenv.config();

import axios from "axios";
import VendorBilling from "../src/models/VendorBilling.js";
import WikuOfficialTemplateService from "../src/helper/WikuOfficialTemplateService.js";

const BILLING_ID = Number(process.argv[2] || 321);
const WABA_ID = process.env.WABA_ID;
const ACCESS_TOKEN = process.env.ACCESS_TOKEN_WA;
const GRAPH = "https://graph.facebook.com/v22.0";

async function deleteTemplate(name) {
  try {
    const res = await axios.delete(`${GRAPH}/${WABA_ID}/message_templates`, {
      params: { name, access_token: ACCESS_TOKEN },
      timeout: 30000,
    });
    console.log(`[DEL] "${name}" => ${JSON.stringify(res.data)}`);
    return true;
  } catch (e) {
    const err = e.response?.data?.error;
    console.log(`[DEL] "${name}" gagal: ${err?.message || e.message}`);
    return false;
  }
}

async function getTemplate(name) {
  try {
    const res = await axios.get(`${GRAPH}/${WABA_ID}/message_templates`, {
      params: { access_token: ACCESS_TOKEN, limit: 1000, name },
      timeout: 30000,
    });
    return (res.data.data || []).find((t) => t.name === name) || null;
  } catch (e) {
    return null;
  }
}

async function main() {
  const billing = await VendorBilling.findByPk(BILLING_ID);
  if (!billing) throw new Error(`Billing ${BILLING_ID} tidak ditemukan`);

  const oldName = billing.tplBilling;
  const message = billing.messageWhatsapp;
  if (!message) throw new Error("messageWhatsapp kosong");

  const vars = [...new Set((message.match(/\[([^\]]+)\]/g) || []).map((v) => v.toLowerCase()))];
  console.log(`Billing #${billing.id} | template lama: "${oldName}" | variabel (${vars.length}): [${vars.join(", ")}]\n`);

  // 1. Hapus template lama di Meta
  const deleted = await deleteTemplate(oldName);
  await new Promise((r) => setTimeout(r, 5000));

  // 2. Daftarkan ulang dengan nama yang sama
  let finalName = oldName;
  let result = await WikuOfficialTemplateService.createTemplate(ACCESS_TOKEN, WABA_ID, finalName, message);

  if (!result.success) {
    console.log(`Nama "${finalName}" tidak bisa dipakai (${result.message}), coba versi baru...`);
    finalName = `${oldName}_v2`;
    result = await WikuOfficialTemplateService.createTemplate(ACCESS_TOKEN, WABA_ID, finalName, message);
  }

  console.log("\nResult create:", JSON.stringify(result, null, 2));

  if (result.success && !result.alreadyExists) {
    const created = await getTemplate(finalName);
    if (created) {
      console.log(`\nTemplate "${finalName}" status: ${created.status}`);
    }
    if (finalName !== oldName) {
      await billing.update({ tplBilling: finalName });
      console.log(`tplBilling diperbarui: "${oldName}" -> "${finalName}"`);
    }
    console.log("\nTemplate terdaftar ulang. Tunggu status APPROVED di Meta sebelum kirim ulang tagihan.");
  } else if (deleted === false && result.alreadyExists) {
    console.log("\nGagal: template lama tidak terhapus dan nama sudah dipakai. Periksa manual di Meta Business Suite.");
  } else if (!result.success) {
    console.log("\nGagal membuat template baru. Periksa manual di Meta Business Suite.");
  }

  process.exit(0);
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
