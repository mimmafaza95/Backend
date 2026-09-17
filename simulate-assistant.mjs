import dotenv from "dotenv";
import MikrotikAssistantService from "./src/services/MikrotikAssistantService.js";
import OpencodeAiService from "./src/services/OpencodeAiService.js";

dotenv.config();

const deviceName = "Router Simulasi (Cabang A)";

// Konteks tiruan menyerupai hasil gatherContext() dari RouterOS.
const mockContext = {
  identity: [{ name: "RB-CabangA" }],
  resource: [
    {
      uptime: "12d4h31m",
      "cpu-load": "88",
      cpu: "MIPS 24Kc V7.4",
      "board-name": "hEX S",
      version: "6.48.6 (long-term)",
      "free-memory": String(12 * 1024 * 1024),
      "total-memory": String(128 * 1024 * 1024),
      "free-hdd-space": String(4 * 1024 * 1024),
      "total-hdd-space": String(16 * 1024 * 1024),
    },
  ],
  clock: [{ time: "14:22:10", date: "2026-09-18", "time-zone-name": "Asia/Jakarta" }],
  ntpClient: [{ enabled: "false", server: "pool.ntp.org" }],
  health: [{ "cpu-temperature": "71", "board-temperature1": "48" }],
  logs: [
    { time: "14:20:01", topics: "system,info", message: "login failure for user admin from 103.55.12.9 via ssh" },
    { time: "14:19:40", topics: "system,info", message: "login failure for user admin from 103.55.12.9 via ssh" },
    { time: "14:18:12", topics: "dhcp,info", message: "dhcp-client on ether1 got address 103.x.x.x" },
    { time: "14:10:03", topics: "interface,info", message: "ether2 link down" },
    { time: "13:55:00", topics: "script,error", message: "script netwatch-host failed: timeout" },
  ],
  interfaces: [
    { name: "ether1", type: "ether", running: "true", disabled: "false" },
    { name: "ether2", type: "ether", running: "false", disabled: "false" },
    { name: "ether3", type: "ether", running: "true", disabled: "false" },
    { name: "bridge-lan", type: "bridge", running: "true", disabled: "false" },
    { name: "wlan1", type: "wlan", running: "true", disabled: "false" },
  ],
  ethernet: [
    { name: "ether1", "poe-out": "auto-on" },
    { name: "ether2", "poe-out": "auto-on" },
  ],
  wirelessRegistration: [
    { interface: "wlan1", "mac-address": "AA:BB:CC:11:22:33", "signal-strength": "-64dBm" },
  ],
  ipAddresses: [
    { address: "192.168.88.1/24", interface: "bridge-lan", disabled: "false" },
    { address: "10.10.10.1/24", interface: "ether3", disabled: "false" },
  ],
  routes: [
    { "dst-address": "0.0.0.0/0", gateway: "103.x.x.1", distance: "1", active: "true" },
    { "dst-address": "192.168.88.0/24", gateway: "bridge-lan", active: "true" },
  ],
  dns: [{ servers: "8.8.8.8,1.1.1.1", "allow-remote-requests": "true" }],
  dhcpServers: [{ name: "dhcp-lan", interface: "bridge-lan", disabled: "false", "lease-time": "1d" }],
  ipPools: [{ name: "pool-lan", ranges: "192.168.88.10-192.168.88.254" }],
  firewallFilter: [
    { chain: "input", action: "accept", comment: "default" },
    { chain: "forward", action: "accept", comment: "all forward" },
  ],
  firewallNat: [{ chain: "srcnat", action: "masquerade", "out-interface": "ether1" }],
  queues: [{ name: "q-pelanggan1", "target-addresses": "192.168.88.10/32", "max-limit": "10M/10M" }],
  pppProfiles: [{ name: "default", "local-address": "10.10.10.1", "remote-address": "pppoe-pool" }],
  pppSecrets: [{ name: "budi", service: "pppoe", profile: "default", disabled: "false" }],
  hotspotUsers: [{ name: "voucher-001", profile: "1jam", disabled: "false" }],
};

async function run() {
  console.log("=== SIMULASI BACKEND MIKROTIK ASSISTANT ===\n");
  console.log("Config AI:", OpencodeAiService.getConfig(), "\n");

  const contextText = MikrotikAssistantService.buildContextText(mockContext, deviceName);
  const systemPrompt = MikrotikAssistantService.buildChatSystemPrompt(contextText, deviceName);

  const history = [];
  const prompts = [
    "Tolong analisa kondisi router ini, apakah ada masalah?",
    "Kalau ada yang perlu diperbaiki, berikan perintahnya.",
  ];

  for (const message of prompts) {
    console.log("----------------------------------------");
    console.log("USER:", message);
    const start = Date.now();
    try {
      const { data } = await OpencodeAiService.chatJson(
        [
          { role: "system", content: systemPrompt },
          ...history,
          { role: "user", content: message },
        ],
        {
          maxTokens: 8000,
          temperature: 0.3,
          timeout: 120000,
        }
      );

      const recommendations = MikrotikAssistantService.normalizeRecommendations(data?.recommendations);
      console.log("\nASSISTANT REPLY:\n" + (data?.reply || "(kosong)"));
      console.log("\nREKOMENDASI (" + recommendations.length + "):");
      recommendations.forEach((r, i) => {
        console.log(`  ${i + 1}. [${r.risk}] ${r.title} — allowed=${r.allowed}${r.allowed ? "" : " (" + r.blockedReason + ")"}`);
        if (r.command) console.log(`     cmd: ${r.command}`);
      });
      console.log(`\n(${Date.now() - start} ms)`);

      history.push({ role: "user", content: message });
      history.push({ role: "assistant", content: data?.reply || "" });
    } catch (e) {
      console.log("ERROR:", e.response?.status, JSON.stringify(e.response?.data)?.slice(0, 400) || e.message);
    }
  }

  console.log("\n=== SELESAI ===");
}

run();
