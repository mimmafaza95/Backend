import express from "express";
import xlsx from "xlsx";
import path from "path";
import { EXCEL_HEADER_MAPPING } from "../../helper/ExcelHelper.js";

const router = express.Router();

/**
 * Download template Excel untuk upload member
 */
export const downloadExcelTemplate = (req, res) => {
  try {
    // Buat workbook baru
    const workbook = xlsx.utils.book_new();

    // Data dengan header user-friendly dalam bahasa Indonesia
    const templateData = [
      {
        "Nama Lengkap": "John Doe",
        Username: "johndoe",
        Password: "password123",
        Email: "john@example.com",
        "No. WhatsApp": "08123456789",
        "Harga Paket": "100000",
        "Nama Profile / Paket": "10Mbps",
        "Service": "ppoe",
        "Gunakan Radius": "false",
        "Auto Isolir": "true",
        "Tanggal Tagihan": "5",
        Alamat: "Jl. Contoh No. 1",
        "Jatuh Tempo (Hari)": "5",
        "Isolir (Hari)": "0",
        "Tipe Tagihan": "fixed",
      },
      {
        "Nama Lengkap": "Jane Smith",
        Username: "janesmith",
        Password: "pass456",
        Email: "",
        "No. WhatsApp": "08198765432",
        "Harga Paket": "",
        "Nama Profile / Paket": "20Mbps",
        "Service": "hotspot",
        "Gunakan Radius": "false",
        "Auto Isolir": "true",
        "Tanggal Tagihan": "10",
        Alamat: "",
        "Jatuh Tempo (Hari)": "3",
        "Isolir (Hari)": "1",
        "Tipe Tagihan": "rolling",
      },
      {
        "Nama Lengkap": "John Doe 2",
        Username: "192.168.100.1",
        Password: "password123",
        Email: "john2@example.com",
        "No. WhatsApp": "08123456789",
        "Harga Paket": "100000",
        "Nama Profile / Paket": "Nama Paket Master Data Wiku",
        "Service": "static",
        "Gunakan Radius": "false",
        "Auto Isolir": "true",
        "Tanggal Tagihan": "5",
        Alamat: "Jl. Merdeka No. 10",
        "Jatuh Tempo (Hari)": "7",
        "Isolir (Hari)": "2",
        "Tipe Tagihan": "fixed",
      },
    ];

    // Convert data ke worksheet
    const worksheet = xlsx.utils.json_to_sheet(templateData);

    // Set column widths
    worksheet["!cols"] = [
      { wch: 25 }, // Nama Lengkap
      { wch: 18 }, // Username
      { wch: 18 }, // Password
      { wch: 30 }, // Email
      { wch: 18 }, // No. WhatsApp
      { wch: 15 }, // Harga Paket
      { wch: 20 }, // Nama Profile
      { wch: 15 }, // Service
      { wch: 18 }, // Gunakan Radius
      { wch: 15 }, // Auto Isolir
      { wch: 18 }, // Tanggal Tagihan
      { wch: 30 }, // Alamat
      { wch: 18 }, // Jatuh Tempo (Hari)
      { wch: 15 }, // Isolir (Hari)
      { wch: 15 }, // Tipe Tagihan
    ];

    // Tambahkan worksheet data ke workbook
    xlsx.utils.book_append_sheet(workbook, worksheet, "Data Member");

    // Buat worksheet instruksi (Array of Arrays untuk layout yang lebih rapi)
    const instructionsHeader = [["PANDUAN PENGISIAN TEMPLATE UPLOAD MEMBER"]];
    const instructionsBody = [
      [],
      ["Kolom", "Keterangan"],
      ["Nama Lengkap", "Nama lengkap pelanggan (WAJIB DIISI)"],
      ["Username", "Username untuk login, hanya huruf dan angka (WAJIB DIISI)"],
      ["Password", "Password minimal 6 karakter (WAJIB DIISI)"],
      ["Email", "Email pelanggan. Kosongkan untuk auto-generate (OPSIONAL)"],
      ["No. WhatsApp", "Nomor WhatsApp dengan format 08xxx (WAJIB DIISI)"],
      [
        "Harga Paket",
        "Harga custom. Kosongkan untuk pakai harga default dari profile (OPSIONAL)",
      ],
      [
        "Nama Profile",
        "Nama profile/paket yang sudah dibuat di sistem (WAJIB DIISI)",
      ],
      ["Service", "Pilih: ppoe, hotspot, atau static (WAJIB DIISI)"],
      ["Gunakan Radius", "Isi: true atau false (OPSIONAL, default: false)"],
      ["Auto Isolir", "Isi: true atau false (OPSIONAL, default: true)"],
      [
        "Tanggal Tagihan",
        "Tanggal tagihan 1-31 (OPSIONAL, default: dari setting vendor)",
      ],
      ["Alamat", "Alamat lengkap pelanggan (OPSIONAL)"],
      [
        "Jatuh Tempo (Hari)",
        "Interval hari setelah tagihan (WAJIB DIISI, minimal 0)",
      ],
      [
        "Isolir (Hari)",
        "Interval hari setelah jatuh tempo (WAJIB DIISI, minimal 0)",
      ],
      [
        "Tipe Tagihan",
        "fixed atau rolling (OPSIONAL, default: fixed)",
      ],
      [],
      ["CATATAN PENTING:"],
      ["1.", "Kolom dengan label (WAJIB DIISI) harus diisi"],
      ["2.", "Username hanya boleh huruf, angka, underscore, dan dash"],
      ["3.", "Jika Email dikosongkan, sistem akan generate otomatis"],
      ["4.", "Nama Profile / Paket Master Data harus sesuai dengan yang ada di sistem"],
      ["5.", "Service: ppoe (untuk PPPoE), hotspot, atau static"],
      ["6.", "Gunakan Radius dan Auto Isolir: isi 'true' atau 'false'"],
      ["7.", "Hapus baris contoh ini sebelum upload"],
    ];

    const instructionSheet = xlsx.utils.aoa_to_sheet([
      ...instructionsHeader,
      ...instructionsBody,
    ]);

    // Set column widths untuk instruksi
    instructionSheet["!cols"] = [{ wch: 30 }, { wch: 80 }];

    // Tambahkan worksheet instruksi ke workbook (di awal)
    xlsx.utils.book_append_sheet(workbook, instructionSheet, "Instruksi");

    // Generate buffer dengan opsi yang tepat
    const excelBuffer = xlsx.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
      compression: true,
    });

    // Set headers untuk download dengan Content-Length
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=template_upload_member.xlsx"
    );
    res.setHeader("Content-Length", excelBuffer.length);

    // Send file sebagai binary (PENTING: gunakan res.end untuk binary data)
    return res.end(excelBuffer, "binary");
  } catch (error) {
    console.error("Error generating template:", error);
    return res.status(500).json({
      success: false,
      message: "Gagal generate template Excel",
      error: error.message,
    });
  }
};

export default router;
