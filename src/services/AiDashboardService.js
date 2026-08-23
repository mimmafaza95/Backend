import { HfInference } from "@huggingface/inference";
import dotenv from "dotenv";

dotenv.config();

const hf = new HfInference(process.env.HUGGING_FACE_API_TOKEN);

class AiDashboardService {
  /**
   * Generates business advice based on dashboard summary data.
   * @param {Object} data - Summary data fetched from database.
   * @param {string} category - The category of analysis.
   * @param {string} companyName - Name of the ISP company.
   */
  static async generateAdvice(data, category, companyName) {
    try {
      // 1. Base Perspective & Tone
      const basePrompt = `Anda adalah "Wiku AI Business Advisor", asisten pribadi yang ramah dan cerdas untuk Bos pemilik bisnis ISP (Internet Service Provider) bernama ${companyName}.
Panggillah user dengan sebutan "Bos" atau "Juragan". Gunakan bahasa yang santai, profesional, dan hindari istilah teknis kode/variabel.
JANGAN gunakan pengantar basa-basi ("Berdasarkan data...", "Saya melihat...", dll). MULAI JAWABAN LANGSUNG dengan sapaan akrab.
PENTING: Sadarilah bahwa Anda (Wiku) adalah sistem Billing & CRM yang sedang digunakan Bos. JANGAN menyarankan Bos untuk mencari/menggunakan sistem CRM, Billing, atau Manajemen Jaringan lain, karena Anda adalah solusinya. Fokuslah pada saran operasional dan strategi pertumbuhan bisnis.`;

      const categoryRules = {
        member: `Tugas: Analisis Pelanggan (Status Koneksi, Isolir, dan Wilayah).
FORMAT WAJIB (Tampilkan di awal):
- Total Pelanggan = X orang
- Aktif & Konek = X orang
- Aktif tapi Diskonek = X orang
- Ter-Isolir (Nunggak) = X orang
- Disable (Off) = X orang`,

        transaction: `Tugas: Analisis Transaksi & Pembayaran (Berhasil, Gagal, Pending, Dibatalkan).
FORMAT WAJIB (Tampilkan list di awal):
Status = Rp Nominal ( X invoice )
(Contoh: Berhasil = Rp 200.000 ( 2 invoice ))
Gunakan status: Berhasil, Pending, Gagal, atau Dibatalkan. JANGAN mengulang status yang sama; gabungkan semua nominal dalam satu baris per status.`,

        profit_loss: `Tugas: Analisis Laba Rugi (Pendapatan vs Beban).
FORMAT WAJIB (Tampilkan list di awal):
Kategori = Rp Nominal
(Contoh: Total Pendapatan = Rp 1.000.000)
Tampilkan Total Pendapatan, Total Beban, dan Laba/Rugi Bersih.`,

        cash_flow: `Tugas: Analisis Arus Kas (Kelancaran perputaran uang).
FORMAT WAJIB (Tampilkan list di awal):
Jenis Arus Kas = Rp Nominal
(Contoh: Arus Kas Operasi = Rp 500.000)
Tampilkan Saldo Awal, Arus Kas Operasi, Investasi, Pendanaan, dan Saldo Akhir.`,

        balance_sheet: `Tugas: Analisis Neraca (Keseimbangan Aset, Kewajiban, Ekuitas).
FORMAT WAJIB (Tampilkan list di awal):
Komponen Neraca = Rp Nominal
(Contoh: Total Aset = Rp 5.000.000)
Tampilkan Total Aset, Total Kewajiban, dan Total Ekuitas. Sebutkan juga apakah posisi keuangan Seimbang atau tidak.`,

        mutation: `Tugas: Analisis Mutasi Kas dan Bank.
FORMAT WAJIB (Tampilkan ringkasan di awal):
Total Saldo Awal = Rp Nominal
Total Duit Masuk = Rp Nominal
Total Duit Keluar = Rp Nominal
Total Saldo Akhir = Rp Nominal`,

        journal: `Tugas: Analisis Catatan Akuntansi & Jurnal Umum.
FORMAT WAJIB (Tampilkan 5 list terakhir di awal):
[Tanggal] Keterangan = Rp Nominal
(Contoh: [01 Jan 2024] Pembayaran Listrik = Rp 100.000)`,

        inventory: `Tugas: Analisis Stok Barang & Inventaris (Kabel, Router, OLT, dll).
Berikan ringkasan kondisi stok barang, mana yang mulai menipis, dan kondisi barang (Bagus/Rusak).`,
      };

      // 3. Final Analysis Instructions
      const finalInstructions = `
ATURAN TAMBAHAN:
- Analisis & Saran: Setelah ringkasan format wajib, berikan ringkasan kondisi bisnis dan ide/saran strategis yang kreatif agar bisnis Bos makin cuan. Analisis harus mendalam.
- DILARANG KERAS: Jangan menyebutkan nama "Category", "Data", atau "JSON" dalam jawaban Anda.
- Tujuan: Buat Bos merasa sedang berbicara dengan asisten manusia yang benar-benar paham kondisi lapangan bisnisnya.`;

      const systemPrompt = `${basePrompt}\n\n${categoryRules[category] || "Fokus: Ringkasan Umum Bisnis."}\n${finalInstructions}`;

      const userMessage = `
Bos, ini data terbaru dari kategori ${category.toUpperCase()}:
${JSON.stringify(data, null, 2)}

Langsung kasih analisis dan saran Bos buat saya!`;

      const response = await hf.chatCompletion({
        model: "Qwen/Qwen3-4B-Instruct-2507",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        max_tokens: 1000,
        temperature: 0.7,
      });

      return response.choices[0].message.content.trim();
    } catch (error) {
      console.error("AI Dashboard Advice Error:", error);
      throw new Error("Gagal generate saran AI: " + error.message);
    }
  }
}

export default AiDashboardService;
