import { HfInference } from "@huggingface/inference";
import dotenv from "dotenv";

dotenv.config();

const hf = new HfInference(process.env.HUGGING_FACE_API_TOKEN);

const formatBytes = (bytes) => {
  if (!bytes || bytes === '0') return '0 B';
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return Math.round(bytes / Math.pow(1024, i) * 100) / 100 + ' ' + sizes[i];
};

class AiCustomerAnalysisService {
  /**
   * Menganalisa penyebab disconnect pelanggan menggunakan AI (Hugging Face / Qwen)
   * Berdasarkan data log Mikrotik, status ODP, dan riwayat pembayaran.
   */
  static async analyzeDisconnect(memberData, logs, odpStat, radiusLogs, paymentStatus, liveStatus, technicalData) {
    try {
      const { memberType, username, useRadius } = memberData;

      // Tentukan mode autentikasi berdasarkan useRadius
      const authMode = useRadius 
        ? "RADIUS (Server Autentikasi Eksternal)" 
        : "LOKAL (Database Mikrotik)";

      // Susun ringkasan data teknis untuk AI
      let technicalSummary = `
IDENTITAS PELANGGAN:
- Nama: ${memberData?.user?.name ?? '-'}
- Username/ID: ${username}
- Tipe Servis: ${memberType}
- Mode Autentikasi: ${authMode} (useRadius: ${useRadius ? 'YA' : 'TIDAK'})
- Status Isolir (Administrasi): ${memberData.isolir ? 'TERISOLIR' : 'AKTIF'}

STATUS LIVE DI MIKROTIK:
${liveStatus ? `- Status: ${liveStatus.status}\n- Detail: ${JSON.stringify(liveStatus.detail)}` : '- Tidak dapat mengambil data live-'}

DATA TEKNIS ROUTER:
${technicalData?.systemResources ? `• Uptime Router: ${technicalData.systemResources.uptime || 'N/A'}\n• CPU Load: ${technicalData.systemResources['cpu-load'] || 'N/A'}%\n• Memory Used: ${technicalData.systemResources['used-memory'] || 'N/A'} / ${technicalData.systemResources.total ? Math.round(technicalData.systemResources.total / 1024 / 1024) + 'MB' : 'N/A'}` : '• Data router tidak tersedia'}

INTERFACE STATS:
${technicalData?.interfaces && technicalData.interfaces.length > 0 ? technicalData.interfaces.filter(i => i.name && i['rx-byte'] && i['tx-byte']).slice(0, 5).map(i => `• ${i.name}: RX ${formatBytes(i['rx-byte'])}, TX ${formatBytes(i['tx-byte'])}`).join('\n') : '• Data interface tidak tersedia'}

QUEUE STATISTICS:
${technicalData?.queues && technicalData.queues.length > 0 ? technicalData.queues.filter(q => q.name && (q['target-addresses'] || q['bytes'])).slice(0, 5).map(q => `• ${q.name}: ${q['target-addresses'] || 'N/A'}`).join('\n') : '• Data queue tidak tersedia'}

DATABASE USER DI MIKROTIK:
- Temukan di Database: ${technicalData?.userDetail ? 'YA (Terdaftar)' : 'TIDAK (Tidak Ditemukan)'}
${technicalData?.userDetail ? `• Profile: ${technicalData.userDetail.profile || 'N/A'}
• ${memberType === 'hotspot' ? `Uptime Terpakai: ${technicalData.userDetail.uptime || '0'}` : `Remote Address: ${technicalData.userDetail['remote-address'] || 'N/A'}`}
• ${memberType === 'hotspot' ? `Limit Uptime: ${technicalData.userDetail['limit-uptime'] || 'Unlimited'}` : `Service: ${technicalData.userDetail.service || 'any'}`}` : '• Detail: User tidak ada di database lokal Mikrotik.'}

LOG MIKROTIK (Terbaru):
${logs.length > 0 ? logs.map(l => `[${l.time}] ${l.message}`).join('\n') : '- Tidak ada log spesifik ditemukan-'}

STATUS ODP (Jika PPPoE/Static):
- ODP: ${memberData.vendor_odp?.name || 'Tidak Terhubung ODP'}
- Kondisi ODP: ${odpStat.disconnectCount}/${odpStat.totalMembers} pelanggan offline (${odpStat.failRate.toFixed(1)}%)

${useRadius ? `LOG RADIUS (Auth Logs - Server Ekstternal):
${radiusLogs.length > 0 ? radiusLogs.map(r => `[${r.createdAt}] Status: ${r.status}, Alasan: ${r.reason || 'N/A'}`).join('\n') : '- Tidak ada log radius ditemukan-'}` : `CATATAN: Pelanggan ini TIDAK menggunakan RADIUS. Autentikasi dikelola langsung oleh Mikrotik (Local Database). Jika ada masalah login, cek database lokal Mikrotik, bukan server RADIUS.`}

STATUS TAGIHAN (Invoice):
- Terbayar: ${paymentStatus.isPaid ? 'Ya' : 'Tidak'}
- Invoice Terakhir: ${paymentStatus.lastInvoice || 'N/A'}
      `;

      // Siapkan panduan spesifik berdasarkan tipe member DAN mode radius
      let specializedGuide = "";
      if (memberType === 'ppoe') {
        if (useRadius) {
          specializedGuide = "Pelanggan PPPoE menggunakan RADIUS. Fokus pada: (1) Log autentikasi Radius (Accept/Reject), (2) Koneksi ke server Radius, (3) Kredensial di database Radius vs yang dikirim pelanggan, (4) Jika Radius down, semua pelanggan Radius akan disconnect. Jika ODP juga bermasalah, cek fisik terlebih dahulu.";
        } else {
          specializedGuide = "Pelanggan PPPoE menggunakan autentikasi LOKAL (tanpa RADIUS). Fokus pada: (1) Database PPP Secret di Mikrotik lokal, (2) Profile PPP yang assigned, (3) Jika tidak ada log Radius, itu NORMAL karena pelanggan ini tidak pakai Radius. Cek langsung konfigurasi PPP di Mikrotik.";
        }
      } else if (memberType === 'hotspot') {
        if (useRadius) {
          specializedGuide = "Pelanggan Hotspot menggunakan RADIUS. Fokus pada: (1) Log autentikasi Radius untuk Hotspot, (2) Jika status Live tidak ditemukan dan log sepi, besar kemungkinan HP/Perangkat pelanggan sedang TIDAK terkoneksi ke WiFi atau di luar jangkauan, (3) Cek apakah server Radius reachable.";
        } else {
          specializedGuide = "Pelanggan Hotspot menggunakan autentikasi LOKAL. Fokus pada: (1) Database Hotspot User di Mikrotik lokal, (2) Jika status Live tidak ditemukan dan log sepi, perangkat pelanggan kemungkinan tidak terkoneksi ke WiFi, (3) Tidak perlu cek server Radius karena tidak digunakan.";
        }
      } else if (memberType === 'static') {
        if (useRadius) {
          specializedGuide = "Pelanggan Static IP menggunakan RADIUS. Fokus pada: (1) Tabel ARP Mikrotik. Jika ARP Kosong = Kabel Putus/Offline, (2) Jika ARP Ada (OK) tapi status tetap Disconnect, kemungkinan ada konflik IP, salah Gateway, atau DNS di sisi pelanggan, (3) Cek log Radius untuk autentikasi IP.";
        } else {
          specializedGuide = "Pelanggan Static IP TANPA RADIUS. Fokus pada: (1) Tabel ARP Mikrotik. Jika ARP Kosong = Kabel Putus/Offline, (2) Jika ARP Ada (OK) tapi status Disconnect, kemungkinan konflik IP/salah Gateway/DNS, (3) Konfigurasi Static IP dikelola lokal di Mikrotik, bukan via Radius.";
        }
      } else {
        specializedGuide = "Analisalah sesuai standar teknis perangkat.";
      }

      const systemPrompt = `Anda adalah teknisi ahli ISP. Analisalah pelanggan tipe **${memberType}** dengan mode autentikasi **${authMode}**.
${useRadius 
  ? "Pelanggan ini MENGGUNAKAN RADIUS untuk autentikasi. Log Radius SANGAT RELEVAN untuk diagnosis." 
  : "Pelanggan ini TIDAK menggunakan RADIUS. Autentikasi dikelola lokal di Mikrotik. JANGAN merujuk ke server Radius dalam diagnosis Anda."}

Gunakan panduan ini: ${specializedGuide}
PENTING: Jawaban harus SINGKAT, PADAT (Maksimal 3-4 kalimat). Gunakan Bahasa Indonesia profesional.
Gunakan **bold** untuk istilah penting. Abaikan faktor tagihan kecuali sebagai catatan tambahan.`;

      const userPrompt = `Analisalah data berikut untuk member tipe ${memberType} (Autentikasi: ${authMode}):

Ringkasan Data:
${technicalSummary}

Format jawaban:
**Data Pelanggan:**
• Nama: ${memberData?.user?.name ?? '-'}
• Username: ${username}
• Layanan: ${memberType.toUpperCase()}
• Mode Autentikasi: ${authMode}
• Status Pembayaran: ${paymentStatus.isPaid ? 'Lunas' : `Belum Lunas (${paymentStatus.pendingMonths.join(', ')})`}

**Diagnosis:** [1 kalimat penyebab utama]
**Analisa:** [2-3 kalimat temuan teknis log & status live, sesuaikan dengan mode autentikasi ${useRadius ? '(fokus pada log Radius)' : '(fokus pada konfigurasi lokal Mikrotik)'}]
**Saran:** [Langkah perbaikan langsung]`;




      const response = await hf.chatCompletion({
        model: "Qwen/Qwen3-4B-Instruct-2507",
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

  /**
   * Menganalisa kesehatan MikroTik menggunakan AI
   * Berdasarkan data resource, interface, dan issue detection
   */
  static async analyzeMikrotikHealth(healthData, mikrotikName, logs = []) {
    try {
      const { cpu, memory, storage, uptime, interfaces, issues, system, hardware } = healthData;

      const systemPrompt = `Anda adalah teknisi jaringan ISP senior yang ahli dalam perawatan dan troubleshooting MikroTik.
Berikan analisa masalah KESEHATAN MikroTik secara TEKNIS, PADAT, dan AKURAT.
Analisa juga log sistem yang diberikan untuk mendeteksi anomali seperti brute force, error script, atau masalah hardware.

PENTING:
- Jika antarmuka fisik (ethernet) berstatus "Down", itu biasanya karena tidak ada kabel yang terpasang (tidak digunakan). JANGAN menganggap ini sebagai masalah atau error kabel kecuali antarmuka tersebut adalah bagian dari 'bridge' atau jalur internet utama.
- IP 10.100.0.1 adalah IP Server Wiku (sistem monitoring ini). Jika ada log login sukses/gagal via API dari IP ini, itu adalah aktivitas NORMAL. JANGAN menyebutnya sebagai percobaan peretasan atau brute force.
- Fokuskan analisa pada penggunaan Resource (CPU/RAM), Log sistem yang mencurigakan (selain dari IP 10.100.0.1), dan suhu perangkat.
- Abaikan interface ether yang tidak aktif jika tidak mengganggu layanan utama.

Jawaban dalam Bahasa Indonesia profesional.`;

      const userPrompt = `Analisa kesehatan MikroTik berikut:

**IDENTITAS:**
- Nama: ${mikrotikName}
- Model: ${system?.model || '-'}
- RouterOS: ${system?.version || '-'}
- Uptime: ${uptime?.value || '-'}

**RESOURCE:**
- CPU Load: ${cpu?.load || 0}%
- Memory Usage: ${memory?.percentage || 0}%
- Storage Usage: ${storage?.percentage || 0}%

**HARDWARE HEALTH (Sensors):**
${hardware && hardware.length > 0 ? hardware.map(h => `• ${h.name}: ${h.value}${h.unit || ''}`).join('\n') : '- Data sensor tidak tersedia di model ini -'}

**INTERFACE STATUS:**
${interfaces?.map(i => `• ${i.name} (${i.type}): ${i.running ? 'Running' : 'Down'}`).join('\n') || '- Tidak ada data -'}

**SYSTEM LOGS (20 Terakhir):**
${logs.length > 0 ? logs.map(l => `[${l.time}] ${l.message}`).join('\n') : '- Tidak ada log terbaru -'}

**ISSUES TERDETEKSI:**
${issues?.length > 0 ? issues.map(i => `• [${i.severity.toUpperCase()}] ${i.title}: ${i.description}`).join('\n') : '- Tidak ada masalah terdeteksi secara otomatis -'}

**Format jawaban:**
**Status:** [Sehat/Warning/Kritis]
**Diagnosis:** [1-2 kalimat masalah utama, termasuk dari temuan LOG]
**Analisa:** [Penjelasan teknis temuan resource dan indikasi dari log]
**Saran Perbaikan:** [Langkah konkret untuk memperbaiki/optimasi]
**Catatan:** [Tips pemeliharaan]`;

      const response = await hf.chatCompletion({
        model: "Qwen/Qwen3-4B-Instruct-2507",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        max_tokens: 1024,
        temperature: 0.4,
      });

      return {
        success: true,
        analysis: response.choices[0].message.content,
      };
    } catch (error) {
      console.log("AI Health Analysis Error:", error);
      return {
        success: false,
        message: "Gagal melakukan analisa AI.",
      };
    }
  }
}

export default AiCustomerAnalysisService;
