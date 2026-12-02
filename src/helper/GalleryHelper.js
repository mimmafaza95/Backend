import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

// Direktori penyimpanan file yang diupload (lokal backend).
export const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(process.cwd(), 'uploads');

const PUBLIC_BASE_URL =
  process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 5001}`;

function ensureDir() {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function resolveExtension(originalName, mimetype) {
  let ext = path.extname(originalName || '').toLowerCase();
  if (!ext && mimetype) {
    const sub = (mimetype.split('/')[1] || '').split(';')[0].trim();
    if (/^[a-z0-9]+$/.test(sub)) ext = '.' + (sub === 'jpeg' ? 'jpg' : sub);
  }
  if (!ext || ext.length > 6) return '';
  return ext;
}

/**
 * Simpan file upload ke penyimpanan lokal backend.
 * @param {string} filePath - Path file sementara (tempFilePath dari express-fileupload)
 * @param {string} originalName - Nama file asli
 * @param {string|null} mimetype
 * @returns {Promise<{success: boolean, url?: string, message: string}>}
 */
export const uploadToGallery = async (filePath, originalName, mimetype = null) => {
  try {
    ensureDir();
    const ext = resolveExtension(originalName, mimetype);
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const dest = path.join(UPLOAD_DIR, filename);
    await fsp.copyFile(filePath, dest);

    return {
      success: true,
      url: `${PUBLIC_BASE_URL}/uploads/${filename}`,
      message: 'File uploaded successfully',
    };
  } catch (error) {
    console.error('Local Upload Helper Error:', error.message);
    return {
      success: false,
      message: error.message,
    };
  }
};

/**
 * Hapus file dari penyimpanan lokal backend.
 * @param {string} fileUrl - URL publik file (…/uploads/<nama>)
 */
export const deleteFromGallery = async (fileUrl) => {
  try {
    if (!fileUrl) return { success: false, message: 'No URL provided' };

    // Ambil nama file dari URL (dukung subfolder & query string)
    const withoutQuery = fileUrl.split('?')[0];
    const filePathPart = withoutQuery.includes('/uploads/')
      ? withoutQuery.split('/uploads/')[1]
      : withoutQuery.split('/').pop();

    if (!filePathPart) throw new Error('Could not extract filename from URL');

    const dest = path.join(UPLOAD_DIR, decodeURIComponent(filePathPart));
    if (fs.existsSync(dest)) await fsp.unlink(dest);

    return { success: true };
  } catch (error) {
    console.error('Local Delete Helper Error:', error.message);
    return {
      success: false,
      message: error.message,
    };
  }
};
