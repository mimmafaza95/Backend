import xlsx from "xlsx";
import fs from "fs";
import MappingProfile from "../models/MappingProfile.js";
import VendorPackage from "../models/VendorPackage.js";
import Member from "../models/Member.js";
import Vendor from "../models/Vendor.js";
import Users from "../models/Users.js";
import CompanyInformation from "../models/CompanyInformation.js";
import { Op } from "sequelize";

/**
 * Mapping header Excel (Bahasa Indonesia) ke Key Programmatic
 */
export const EXCEL_HEADER_MAPPING = {
  "Nama Lengkap": "name",
  Username: "username",
  Password: "password",
  Email: "email",
  "No. WhatsApp": "whatsappNo",
  "Harga Paket": "price",
  "Nama Profile": "profile",
  "Nama Profile / Paket": "profile",
  Service: "memberType",
  "Gunakan Radius": "useRadius",
  "Auto Isolir": "autoIsolir",
  "Tanggal Tagihan": "billingDate",
  Alamat: "address",
  "Jatuh Tempo (Hari)": "dueDateInterval",
  "Isolir (Hari)": "isolirInterval",
  "Tipe Tagihan": "billingType",
};

/**
 * Sanitize username - hanya izinkan huruf, angka, underscore, dan dash
 */
export function sanitizeUsername(username) {
  if (!username) return "";

  return username
    .toString()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .toLowerCase()
    .substring(0, 50); // Batasi max length
}

/**
 * Generate email otomatis dari username
 */
export function generateAutoEmail(username) {
  // Sanitize username: hanya ambil huruf dan angka
  const sanitizedUsername = username.replace(/[^a-zA-Z0-9]/g, "");

  // Generate random number (4 digit)
  const randomNum = Math.floor(1000 + Math.random() * 9000);

  // Combine: sanitizedUsername + randomNum + @wiku.app
  return `${sanitizedUsername}${randomNum}@wiku.app`;
}

/**
 * Validasi format email
 */
export function isValidEmail(email) {
  if (!email) return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validasi nomor whatsapp
 */
export function isValidPhoneNumber(phone) {
  if (!phone) return false;
  // Normalize dulu sebelum validasi
  const normalized = normalizePhoneNumber(phone);
  // Hanya angka, bisa dimulai dengan +, minimal 10 digit
  const phoneRegex = /^\+?[0-9]{10,15}$/;
  return phoneRegex.test(normalized.toString().replace(/\s/g, ""));
}

/**
 * Normalize nomor telepon Indonesia
 * - +62xxx → 0xxx
 * - 62xxx  → 0xxx
 * - 8xxx   → 08xxx
 * - 08xxx  → 08xxx (tetap)
 */
export function normalizePhoneNumber(phone) {
  if (!phone) return "";
  let cleaned = phone.toString().replace(/[\s\-]/g, "");

  // +62 di depan → ganti jadi 0
  if (cleaned.startsWith("+62")) {
    cleaned = "0" + cleaned.slice(3);
  }
  // 62 di depan (tanpa +), pastikan diikuti 8 agar tidak salah deteksi
  else if (cleaned.startsWith("62") && cleaned.length >= 11 && cleaned[2] === "8") {
    cleaned = "0" + cleaned.slice(2);
  }
  // Dimulai 8 tanpa 0 di depan
  else if (/^8[0-9]{8,13}$/.test(cleaned)) {
    cleaned = "0" + cleaned;
  }

  return cleaned;
}

/**
 * Parse Excel file dan convert ke array of objects
 */
export function parseExcelFile(input) {
  try {
    let fileBuffer;

    if (Buffer.isBuffer(input)) {
      fileBuffer = input;
    } else if (
      input &&
      input.data &&
      Buffer.isBuffer(input.data) &&
      input.data.length > 0
    ) {
      fileBuffer = input.data;
    } else if (input && input.tempFilePath) {
      fileBuffer = fs.readFileSync(input.tempFilePath);
    } else {
      return {
        success: false,
        message: "Data file tidak valid atau kosong",
      };
    }

    console.log("--- parseExcelFile Debug ---");
    console.log("Buffer length:", fileBuffer.length);
    console.log("Magic numbers (hex):", fileBuffer.slice(0, 8).toString("hex"));

    const workbook = xlsx.read(fileBuffer, { type: "buffer" });

    console.log("Workbook Sheets:", workbook.SheetNames);

    // Cari sheet "Data Member", jika tidak ada ambil sheet pertama
    let sheetName =
      workbook.SheetNames.find((name) => name.includes("Data Member")) ||
      workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    console.log(`Using sheet: "${sheetName}"`);
    if (worksheet) {
      console.log("Worksheet !ref:", worksheet["!ref"]);
      console.log(
        "Worksheet cells count:",
        Object.keys(worksheet).filter((k) => !k.startsWith("!")).length,
      );
    } else {
      console.log("Worksheet NOT FOUND");
    }

    // Convert to JSON
    const data = xlsx.utils.sheet_to_json(worksheet, {
      raw: false, // Convert numbers to strings
      defval: "", // Default value for empty cells
    });

    console.log("Parsed data rows:", data.length);

    return {
      success: true,
      data: data,
      sheetUsed: sheetName,
    };
  } catch (error) {
    console.error("parseExcelFile Error:", error);
    return {
      success: false,
      message:
        "Gagal membaca file Excel. Pastikan file tidak corrupt dan format sesuai.",
      error: error.message,
    };
  }
}

/**
 * Transform data Excel dari label Bahasa Indonesia ke key programmatic
 */
export function transformExcelData(data) {
  return data.map((row) => {
    const transformedRow = {};
    Object.keys(row).forEach((label) => {
      // Trim label untuk menghindari spasi di awal/akhir
      const trimmedLabel = label.trim();
      const key = EXCEL_HEADER_MAPPING[trimmedLabel];
      if (key) {
        transformedRow[key] = row[label];
      } else {
        // Jika tidak ada di mapping, simpan label aslinya
        transformedRow[trimmedLabel] = row[label];
      }
    });

    // Normalize nomor WhatsApp (fix leading zero hilang dari Excel)
    if (transformedRow.whatsappNo) {
      transformedRow.whatsappNo = normalizePhoneNumber(transformedRow.whatsappNo);
    }

    return transformedRow;
  });
}

/**
 * Validasi header columns Excel
 */
export function validateExcelHeaders(data) {
  if (!data || data.length === 0) {
    return {
      success: false,
      message: "File Excel kosong atau tidak ada data",
    };
  }

  const requiredLabels = [
    "Nama Lengkap",
    "Username",
    "Password",
    "Service",
    "No. WhatsApp",
    "Nama Profile",
    "Jatuh Tempo (Hari)",
    "Isolir (Hari)",
  ];

  const firstRow = data[0];
  const existingLabels = Object.keys(firstRow);

  // Map alias: jika "Nama Profile" tidak ada tapi "Nama Profile / Paket" ada, anggap valid
  const aliasMap = { "Nama Profile": "Nama Profile / Paket" };

  const missingLabels = requiredLabels.filter((label) => {
    if (existingLabels.includes(label)) return false;
    if (aliasMap[label] && existingLabels.includes(aliasMap[label])) return false;
    return true;
  });

  if (missingLabels.length > 0) {
    return {
      success: false,
      message: `Kolom berikut wajib ada: ${missingLabels.join(", ")}`,
      missingLabels,
    };
  }

  return {
    success: true,
  };
}

/**
 * Validasi row data
 */
export async function validateExcelRow(row, rowIndex, options = {}) {
  const {
    userId,
    mikrotikId,
    existingUsernames = [],
    existingEmails = [],
  } = options;
  const errors = [];

  // 1. Validasi name
  if (!row.name || row.name.toString().trim() === "") {
    errors.push({
      field: "name",
      message: "Nama wajib diisi",
    });
  }

  // 2. Validasi username
  if (!row.username || row.username.toString().trim() === "") {
    errors.push({
      field: "username",
      message: "Username wajib diisi",
    });
  } else {
    const sanitized = sanitizeUsername(row.username);
    if (sanitized === "") {
      errors.push({
        field: "username",
        message:
          "Username tidak valid setelah di-sanitize. Gunakan huruf dan angka saja.",
      });
    }

    // Check duplicate dalam file yang sama
    if (existingUsernames.includes(sanitized)) {
      errors.push({
        field: "username",
        message: "Username duplikat dalam file Excel",
      });
    }
  }

  // 3. Validasi password
  if (!row.password || row.password.toString().trim() === "") {
    errors.push({
      field: "password",
      message: "Password wajib diisi",
    });
  } else if (row.password.toString().length < 6) {
    errors.push({
      field: "password",
      message: "Password minimal 6 karakter",
    });
  }

  // 4. Validasi email (jika diisi)
  if (row.email && row.email.toString().trim() !== "") {
    if (!isValidEmail(row.email)) {
      errors.push({
        field: "email",
        message: "Format email tidak valid",
      });
    } else if (existingEmails.includes(row.email.toLowerCase())) {
      errors.push({
        field: "email",
        message: "Email duplikat dalam file Excel",
      });
    }
  }

  // 5. Validasi whatsappNo
  if (!row.whatsappNo || row.whatsappNo.toString().trim() === "") {
    errors.push({
      field: "whatsappNo",
      message: "Nomor WhatsApp wajib diisi",
    });
  } else if (!isValidPhoneNumber(row.whatsappNo)) {
    errors.push({
      field: "whatsappNo",
      message: "Format nomor WhatsApp tidak valid",
    });
  }

  // 6. Validasi memberType
  const validMemberTypes = ["ppoe", "hotspot", "static"];
  if (!row.memberType || row.memberType.toString().trim() === "") {
    errors.push({
      field: "memberType",
      message: "Service wajib diisi",
    });
  } else if (!validMemberTypes.includes(row.memberType.toLowerCase())) {
    errors.push({
      field: "memberType",
      message: `Service harus salah satu dari: ${validMemberTypes.join(", ")}`,
    });
  }

  // 7. Validasi profile
  if(row.memberType != 'static'){
    if (!row.profile || row.profile.toString().trim() === "") {
      errors.push({
        field: "profile",
        message: "Profile wajib diisi",
      });
    }
  }

  // 8. Validasi price (jika diisi)
  if (row.price && row.price !== "") {
    const price = parseFloat(row.price);
    if (isNaN(price) || price < 0) {
      errors.push({
        field: "price",
        message: "Harga harus berupa angka positif",
      });
    }
  }

  // 9. Validasi billingDate (jika diisi)
  if (row.billingDate && row.billingDate !== "") {
    const billingDate = parseInt(row.billingDate);
    if (isNaN(billingDate) || billingDate < 1 || billingDate > 31) {
      errors.push({
        field: "billingDate",
        message: "Tanggal billing harus antara 1-31",
      });
    }
  }

  // 10. Validasi useRadius (jika diisi)
  if (row.useRadius && row.useRadius !== "") {
    const validBooleans = ["true", "false", "1", "0", "yes", "no"];
    if (!validBooleans.includes(row.useRadius.toString().toLowerCase())) {
      errors.push({
        field: "useRadius",
        message: "Use Radius harus true/false atau 1/0",
      });
    }
  }

  // 11. Validasi autoIsolir (jika diisi)
  if (row.autoIsolir && row.autoIsolir !== "") {
    const validBooleans = ["true", "false", "1", "0", "yes", "no"];
    if (!validBooleans.includes(row.autoIsolir.toString().toLowerCase())) {
      errors.push({
        field: "autoIsolir",
        message: "Auto Isolir harus true/false atau 1/0",
      });
    }
  }

  // 12. Validasi dueDateInterval (wajib, minimal 0)
  if (!row.dueDateInterval || row.dueDateInterval === "") {
    errors.push({
      field: "dueDateInterval",
      message: "Jatuh Tempo wajib diisi (minimal 0)",
    });
  } else {
    const val = parseInt(row.dueDateInterval);
    if (isNaN(val) || val < 0) {
      errors.push({
        field: "dueDateInterval",
        message: "Jatuh Tempo harus berupa angka positif (minimal 0)",
      });
    }
  }

  // 13. Validasi isolirInterval (wajib, minimal 0)
  if (!row.isolirInterval || row.isolirInterval === "") {
    errors.push({
      field: "isolirInterval",
      message: "Isolir wajib diisi (minimal 0)",
    });
  } else {
    const val = parseInt(row.isolirInterval);
    if (isNaN(val) || val < 0) {
      errors.push({
        field: "isolirInterval",
        message: "Isolir harus berupa angka positif (minimal 0)",
      });
    }
  }

  // 14. Validasi billingType (jika diisi)
  if (row.billingType && row.billingType !== "") {
    const validTypes = ["fixed", "rolling"];
    if (!validTypes.includes(row.billingType.toString().toLowerCase())) {
      errors.push({
        field: "billingType",
        message: "Tipe Tagihan harus 'fixed' atau 'rolling'",
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Get VendorPackageId dari profile name
 */
export async function getVendorPackageIdByProfile(
  profileName,
  userId,
  mikrotikId,
  memberType,
) {
  try {
    // 1. Dapatkan vendor dan company information
    const vendor = await Vendor.findOne({
      where: {
        userId,
        vendorMikrotikId: mikrotikId,
      },
      include: {
        model: CompanyInformation,
        required: false,
      },
    });

    if (!vendor) {
      return {
        success: false,
        message: "Vendor tidak ditemukan",
      };
    }

    const companyInformationId = vendor.companyInformationId;

    // 2. Cari mapping profile berdasarkan nama profile
    let mappingProfile = await MappingProfile.findOne({
      where: {
        profile: profileName,
        vendorMikrotikId: mikrotikId,
      },
      include: [
        {
          model: VendorPackage,
          required: true,
          where: companyInformationId
            ? {
                companyInformationId,
                packageType: memberType,
              }
            : {},
        },
      ],
    });

    if (memberType == 'static') {
      mappingProfile.vendor_package = await VendorPackage.findOne({
        where: {
          packageType: 'static',
          companyInformationId,
          name : profileName
        },
      });
    }

    if (!mappingProfile && memberType != 'static') {
      return {
        success: false,
        message: `Profile "${profileName}" tidak ditemukan untuk server ini`,
      };
    }

    if (!mappingProfile.vendor_package) {
      return {
        success: false,
        message: `Paket tidak ditemukan untuk profile "${profileName}"`,
      };
    }

    return {
      success: true,
      vendorPackageId: mappingProfile.vendor_package.id,
      packagePrice: mappingProfile.vendor_package.price,
      profileId: mappingProfile.profileId,
      profileName: mappingProfile.profile,
    };
  } catch (error) {
    return {
      success: false,
      message: `Error saat mencari profile: ${error.message}`,
    };
  }
}

/**
 * Check duplicate username di database
 */
export async function checkDuplicateUsername(username, mikrotikId) {
  const existingMember = await Member.findOne({
    where: {
      username: username,
    },
    include: {
      model: Vendor,
      required: true,
      where: {
        vendorMikrotikId: parseInt(mikrotikId),
      },
    },
  });

  return existingMember !== null;
}

/**
 * Check duplicate email di database
 */
export async function checkDuplicateEmail(email) {
  const existingUser = await Users.findOne({
    where: {
      email: email.toLowerCase(),
    },
  });

  return existingUser !== null;
}

/**
 * Convert boolean string to actual boolean
 */
export function parseBoolean(value) {
  if (value === "" || value === null || value === undefined) {
    return false;
  }

  const strValue = value.toString().toLowerCase();
  return strValue === "true" || strValue === "1" || strValue === "yes";
}
