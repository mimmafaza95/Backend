import axios from "axios";
import fs from "fs";
import os from "os";
import path from "path";
import { uploadToGallery } from "./GalleryHelper.js";

// Tentukan token Meta untuk sebuah device, dibedakan per deviceType:
// - waba_official      : kredensial Meta bersama platform (ACCESS_TOKEN_WA), token tersimpan `wo_...`
// - official (admin)   : userId == null, juga pakai kredensial bersama
// - official (company) : memakai token milik company sendiri (EAA...)
// - lainnya            : fallback ke token device
export const resolveWaToken = (device) => {
  if (!device) return process.env.ACCESS_TOKEN_WA;
  if (device.deviceType === "waba_official") return process.env.ACCESS_TOKEN_WA;
  if (device.deviceType === "waba_official" && device.userId == null) return process.env.ACCESS_TOKEN_WA;
  if (device.token) {
    return device.token.startsWith("wo_") ? device.token.slice(3) : device.token;
  }
  return process.env.ACCESS_TOKEN_WA;
};

const extFromMime = (mimeType) => {
  const map = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
  };
  return map[mimeType] || ".bin";
};

export const extractMediaId = (mediaUrl) => {
  const match = String(mediaUrl || "").match(/\/(\d+)$/);
  return match ? match[1] : null;
};

// Unduh media dari Meta lalu simpan permanen ke gallery.
// Meta hanya menyimpan media dalam jendela waktu terbatas, jadi media harus
// disalin saat webhook masuk agar tidak hilang beberapa hari kemudian.
export const downloadAndStoreWaMedia = async ({ mediaUrl, mimeType, token }) => {
  try {
    const mediaId = extractMediaId(mediaUrl);
    if (!mediaId) return { success: false, message: "mediaId tidak ditemukan" };

    const metaResp = await axios.get(`https://graph.facebook.com/v22.0/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 30000,
    });
    const downloadUrl = metaResp.data?.url;
    if (!downloadUrl) return { success: false, message: "Meta tidak mengembalikan download url" };

    const resolvedMime = mimeType || metaResp.data.mime_type || "application/octet-stream";

    const mediaResp = await axios.get(downloadUrl, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: "arraybuffer",
      timeout: 60000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    });

    const ext = extFromMime(resolvedMime);
    const tmpPath = path.join(os.tmpdir(), `wa-media-${mediaId}-${Date.now()}${ext}`);
    fs.writeFileSync(tmpPath, Buffer.from(mediaResp.data));

    let uploaded;
    try {
      uploaded = await uploadToGallery(tmpPath, `wa-${mediaId}${ext}`, resolvedMime);
    } finally {
      try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    }

    if (uploaded?.success && uploaded.url) {
      return { success: true, url: uploaded.url };
    }
    return { success: false, message: uploaded?.message || "Gagal upload ke gallery" };
  } catch (error) {
    console.error("downloadAndStoreWaMedia error:", error.response?.data || error.message);
    return { success: false, message: error.response?.data?.message || error.message };
  }
};
