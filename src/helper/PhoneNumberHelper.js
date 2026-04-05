/**
 * Phone Number Normalization Helper
 * 
 * Menormalisasi berbagai format nomor telepon ke format standar database (62xxx)
 * Format yang didukung:
 * - 081234567890 → 6281234567890
 * - +62 812-3456-7890 → 6281234567890
 * - 6281234567890 → 6281234567890 (sudah format benar)
 * - +6281234567890 → 6281234567890
 * - 62 812-3456-7890 → 6281234567890
 */

/**
 * Normalisasi nomor telepon ke format standar (62xxx tanpa karakter non-digit)
 * @param {string} phoneNumber - Nomor telepon dalam berbagai format
 * @returns {string} - Nomor dalam format 62xxx
 */
export const normalizePhoneNumber = (phoneNumber) => {
  if (!phoneNumber) return null;

  // Hapus semua karakter non-digit kecuali '+'
  let cleaned = phoneNumber.replace(/[^\d+]/g, '');

  // Hapus '+' di awal jika ada
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }

  // Konversi ke format 62
  if (cleaned.startsWith('0')) {
    // Format: 081234567890 → 6281234567890
    cleaned = '62' + cleaned.substring(1);
  } else if (cleaned.startsWith('62')) {
    // Sudah format 62, biarkan
    cleaned = cleaned;
  } else if (cleaned.startsWith('8')) {
    // Format: 81234567890 → 6281234567890
    cleaned = '62' + cleaned;
  }

  return cleaned;
};

/**
 * Normalisasi nomor telepon untuk matching dengan database member
 * Database bisa menyimpan dalam berbagai format, jadi kita coba match
 * @param {string} phoneNumber - Nomor telepon dari WhatsApp/webhook
 * @returns {object} - Object dengan berbagai variasi untuk matching
 */
export const getPhoneNumberVariations = (phoneNumber) => {
  const normalized = normalizePhoneNumber(phoneNumber);
  if (!normalized) return [];

  const variations = [normalized];

  // Tambahkan variasi dengan leading 0 (format lokal)
  if (normalized.startsWith('62')) {
    variations.push('0' + normalized.substring(2));
  }

  // Tambahkan variasi tanpa leading 62 (hanya 8xxx)
  if (normalized.startsWith('62')) {
    variations.push(normalized.substring(2));
  }

  return variations;
};

/**
 * Cari member berdasarkan nomor telepon dengan berbagai variasi format
 * @param {string} phoneNumber - Nomor telepon dari WhatsApp
 * @param {object} Member - Sequelize Member model
 * @returns {Promise<object|null>} - Member yang ditemukan atau null
 */
export const findMemberByPhone = async (phoneNumber, Member) => {
  const { Op } = await import('sequelize');
  const variations = getPhoneNumberVariations(phoneNumber);

  if (variations.length === 0) return null;

  // Cari member dengan berbagai variasi nomor
  const member = await Member.findOne({
    where: {
      whatsappNo: {
        [Op.in]: variations
      }
    },
    include: [
      {
        model: (await import('../../models/Users.js')).default,
        attributes: ['id', 'name', 'email']
      }
    ]
  });

  return member;
};

/**
 * Format nomor telepon untuk display (UI friendly)
 * @param {string} phoneNumber - Nomor dalam format 62xxx
 * @returns {string} - Nomor dalam format +62 xxx-xxxx-xxxx
 */
export const formatPhoneNumberForDisplay = (phoneNumber) => {
  if (!phoneNumber) return '-';

  const normalized = normalizePhoneNumber(phoneNumber);
  if (!normalized) return phoneNumber;

  // Format: +62 xxx-xxxx-xxxx
  if (normalized.length === 12) {
    return `+${normalized.substring(0, 2)} ${normalized.substring(2, 5)}-${normalized.substring(5, 9)}-${normalized.substring(9)}`;
  }

  // Format default
  return `+${normalized.substring(0, 2)} ${normalized.substring(2)}`;
};

export default {
  normalizePhoneNumber,
  getPhoneNumberVariations,
  findMemberByPhone,
  formatPhoneNumberForDisplay
};
