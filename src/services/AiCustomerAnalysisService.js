import { HfInference } from "@huggingface/inference";
import dotenv from "dotenv";

dotenv.config();

const hf = new HfInference(process.env.HUGGING_FACE_API_TOKEN);

class AiCustomerAnalysisService {
  /**
   * Menganalisa penyebab disconnect pelanggan menggunakan AI (Hugging Face / Qwen)
   * Berdasarkan data log Mikrotik, status ODP, dan riwayat pembayaran.
   */
  static async analyzeDisconnect(memberData, logs, odpStat, radiusLogs, paymentStatus, liveStatus) {
    try {
      const { memberType, username } = memberData;
      console.log(memberData,'ini memberData')
      // Susun ringkasan data teknis untuk AI
      let technicalSummary = `
IDENTITAS PELANGGAN:
- Nama: ${memberData?.user?.name ?? '-'}
- Username/ID: ${username}
- Tipe Servis: ${memberType}
- Status Isolir (Administrasi): ${memberData.isolir ? 'TERISOLIR' : 'AKTIF'}

STATUS LIVE DI MIKROTIK:
${liveStatus ? `- Status: ${liveStatus.status}\n- Detail: ${JSON.stringify(liveStatus.detail)}` : '- Tidak dapat mengambil data live-'}

LOG MIKROTIK (Terbaru):
${logs.length > 0 ? logs.map(l => `[${l.time}] ${l.message}`).join('\n') : '- Tidak ada log spesifik ditemukan-'}

STATUS ODP (Jika PPPoE/Static):
- ODP: ${memberData.vendor_odp?.name || 'Tidak Terhubung ODP'}
- Kondisi ODP: ${odpStat.disconnectCount}/${odpStat.totalMembers} pelanggan offline (${odpStat.failRate.toFixed(1)}%)

LOG RADIUS (Auth Logs):
${radiusLogs.length > 0 ? radiusLogs.map(r => `[${r.createdAt}] Status: ${r.status}, Alasan: ${r.reason || 'N/A'}`).join('\n') : '- Tidak ada log radius-'}

STATUS TAGIHAN (Invoice):
- Terbayar: ${paymentStatus.isPaid ? 'Ya' : 'Tidak'}
- Invoice Terakhir: ${paymentStatus.lastInvoice || 'N/A'}
      `;

      // Siapkan panduan spesifik berdasarkan tipe member
      let specializedGuide = "";
      if (memberType === 'ppoe') {
        specializedGuide = "Fokus pada log PPPoE, kegagalan otentikasi Radius, atau kegagalan fisik (ODP) jika banyak tetangga yang mati.";
      } else if (memberType === 'hotspot') {
        specializedGuide = "Fokus pada log Hotspot. Jika status Live tidak ditemukan dan log sepi, besar kemungkinan HP/Perangkat pelanggan sedang TIDAK terkoneksi ke WiFi atau di luar jangkauan.";
      } else if (memberType === 'static') {
        specializedGuide = "Fokus pada Tabel ARP Mikrotik. Jika ARP Kosong = Kabel Putus/Offline. Jika ARP Ada (OK) tapi status tetap Disconnect, kemungkinan ada konflik IP, salah Gateway, atau DNS di sisi pelanggan.";
      } else {
        specializedGuide = "Analisalah sesuai standar teknis perangkat.";
      }

      const systemPrompt = `Anda adalah teknisi ahli ISP. Analisalah pelanggan tipe **${memberType}**.
Gunakan panduan ini: ${specializedGuide}
PENTING: Jawaban harus SINGKAT, PADAT (Maksimal 3-4 kalimat). Gunakan Bahasa Indonesia profesional.
Gunakan **bold** untuk istilah penting. Abaikan faktor tagihan.`;

      const userPrompt = `Analisalah data berikut untuk member tipe ${memberType}:
      
Ringkasan Data:
${technicalSummary}

Format jawaban:
**Data Pelanggan:**
• Nama: ${memberData?.user?.name ?? '-'}
• Username: ${username}
• Layanan: ${memberType.toUpperCase()}
• Status Pembayaran: ${paymentStatus.isPaid ? 'Lunas' : `Belum Lunas (${paymentStatus.pendingMonths.join(', ')})`}

**Diagnosis:** [1 kalimat penyebab utama]
**Analisa:** [2-3 kalimat temuan teknis log & status live]
**Saran:** [Langkah perbaikan langsung]`;




      const response = await hf.chatCompletion({
        model: "Qwen/Qwen2.5-7B-Instruct",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        max_tokens: 1000,
        temperature: 0.4,
      });

      return {
        success: true,
        analysis: response.choices[0].message.content,
      };
    } catch (error) {
      console.log("AI Analysis Error:", error);
      return {
        success: false,
        message: "Gagal melakukan analisa AI. Pastikan HUGGING_FACE_API_TOKEN dikonfigurasi.",
      };
    }
  }
}

export default AiCustomerAnalysisService;
