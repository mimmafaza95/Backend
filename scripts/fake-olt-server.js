/**
 * Fake OLT SSH Server — testing tanpa OLT beneran
 * 
 * Jalankan:
 *   node scripts/fake-olt-server.js
 *
 * Setting di OltDialog:
 *   IP: localhost / 127.0.0.1
 *   Port: 2222
 *   Username: admin
 *   Password: admin123
 *   Tipe: SSH
 *   MikroTik: kosongin (ga perlu)
 */

import pkg from "ssh2";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { execSync } from "child_process";
const { Server } = pkg;

const KEY_PATH = new URL("./fake-olt-host-key", import.meta.url).pathname;

if (!existsSync(KEY_PATH)) {
  execSync(
    `ssh-keygen -t ed25519 -f ${KEY_PATH} -N "" -q`,
    { stdio: "ignore" }
  );
}

const hostPrivateKey = readFileSync(KEY_PATH, "utf8");

const PORT = 2222;
const HOST = "0.0.0.0";

const USERS = {
  admin: { password: "admin123" },
};

const RESPONSES = {
  "show gpon onu state all": `
Index  SN              Status     Distance
1      ZTEGC0C12345    online     1.2km
2      ZTEGC0C67890    online     800m
3      ZTEGC0C11121    offline    0m
4      ZTEGC0C22232    LOS        0m
5      ZTEGC0C33343    online     1.5km
6      ZTEGC0C44454    online     1.1km
7      ZTEGC0C55565    offline    0m
8      ZTEGC0C66676    dying-gasp 900m
9      ZTEGC0C77787    online     2.0km
10     ZTEGC0C88898    online     600m
11     ZTEGC0C99909    online     1.3km
12     ZTEGC0C00010    auth-fail  0m
13     ZTEGC0CAB123    online     1.8km
14     ZTEGC0CDE456    online     700m
15     ZTEGC0CFG789    offline    0m
`,
  "show gpon onu optical-info all": `
Index  SN              RxPower(dBm)  Distance
1      ZTEGC0C12345    -18.50        1.2km
2      ZTEGC0C67890    -21.30        800m
3      ZTEGC0C11121    -35.00        0m
4      ZTEGC0C22232    N/A           0m
5      ZTEGC0C33343    -16.20        1.5km
6      ZTEGC0C44454    -19.80        1.1km
7      ZTEGC0C55565    -28.50        0m
8      ZTEGC0C66676    -31.00        900m
9      ZTEGC0C77787    -15.50        2.0km
10     ZTEGC0C88898    -20.10        600m
11     ZTEGC0C99909    -17.80        1.3km
12     ZTEGC0C00010    -22.00        0m
13     ZTEGC0CAB123    -14.90        1.8km
14     ZTEGC0CDE456    -23.50        700m
15     ZTEGC0CFG789    N/A           0m
`,
  "show cpu": `
CPU usage: 23%
CPU temperature: 45°C
`,
  "show memory": `
Memory status:
Total: 1024 MB
Used:  512 MB
Free:  512 MB
Memory usage: 50%
`,
  "show environment": `
Temperature Sensors:
  Chassis: 42°C
  CPU:     45°C
  MAC:     38°C

Fan Status:
  Fan 1: Normal (3200 RPM)
  Fan 2: Normal (3150 RPM)
  Fan 3: Normal (3250 RPM)

Voltage:
  3.3V: 3.31V
  5V:   5.02V
  12V:  12.10V
`,
  "show system uptime": `
System uptime: 72d 14h 32m
System time: 2026-07-16 10:30:00
Last reboot: 2026-05-04 19:58:00
System contact: admin@isp.id
System location: DC-1
`,
  "show gpon onu uncfg": `
No unconfigured ONUs found.
`,
  "show running-config": `
! Running configuration
!
hostname OLT-PUSAT
!
interface gpon-olt_1/1
  description "GPON 1/1 - Pusat"
  port 1
  service-profile SP_1M
  line-profile LP_1M
!
interface gpon-olt_1/2
  description "GPON 1/2 - Cabang"
  port 2
  service-profile SP_2M
  line-profile LP_2M
!
ntp server 0.id.pool.ntp.org
!
end
`,
  "show log": `
2026-07-16 10:28:00  ONU 1 (ZTEGC0C12345) Link up
2026-07-16 10:27:00  ONU 5 (ZTEGC0C33343) Link up
2026-07-16 10:25:00  User admin login from 10.10.0.1
2026-07-16 10:20:00  Config saved by admin
2026-07-16 10:15:00  ONU 3 (ZTEGC0C11121) Link down (LOS)
2026-07-16 10:10:00  ONU 12 (ZTEGC0C00010) Authentication failed
2026-07-16 09:55:00  CPU threshold warning: 85% (now: 23%)
2026-07-16 09:30:00  OLT sync completed successfully
`,
  "show interface gpon-olt_1/1": `
Interface: gpon-olt_1/1
Description: GPON 1/1 - Pusat
Admin Status: UP
Oper Status: UP
Speed: 2.5Gbps down / 1.25Gbps up
Temperature: 42°C
Voltage: 3.31V
Current: 0.25A
ONU Count: 8
Online: 6
Offline: 2
`,
  "show version": `
System version: ZTE ZXA10 C300 V2.0.0
Hardware version: V2.0
Serial number: 20241234ABCD
`,
  help: `
Available commands:
  show gpon onu state all
  show gpon onu optical-info all
  show cpu
  show memory
  show environment
  show system uptime
  show gpon onu uncfg
  show running-config
  show log
  show interface gpon-olt_1/1
  show version
`,
};

function findResponse(cmd) {
  const trimmed = cmd.trim();
  if (!trimmed) return null;

  for (const [key, val] of Object.entries(RESPONSES)) {
    if (trimmed === key || trimmed.startsWith(key) || key.startsWith(trimmed)) {
      return val;
    }
  }
  return null;
}

const server = new Server(
  {
    hostKeys: [hostPrivateKey],
  },
  (client) => {
    console.log(`[+] SSH client connected`);

    client.on("authentication", (ctx) => {
      if (ctx.method === "none") {
        return ctx.reject(["password"]);
      }
      const user = USERS[ctx.username];
      if (user && ctx.method === "password" && ctx.password === user.password) {
        console.log(`[+] User ${ctx.username} authenticated`);
        return ctx.accept();
      }
      ctx.reject(["password"]);
    });

    client.on("ready", () => {
      console.log("[+] Client ready");

      client.on("session", (accept) => {
        const session = accept();

        session.on("exec", (accept, reject, info) => {
          const command = info.command;
          console.log(`[+] Exec: ${command}`);

          const stream = accept();

          const response = findResponse(command);

          if (response) {
            stream.write(response.trim() + "\n");
          } else if (command.trim().toLowerCase() === "help") {
            stream.write(RESPONSES.help.trim() + "\n");
          } else {
            stream.write(`% Unknown command: ${command}\n`);
          }

          stream.exit(0);
          stream.end();
        });
      });
    });

    client.on("end", () => {
      console.log("[-] Client disconnected");
    });
  }
);

server.listen(PORT, HOST, () => {
  console.log(`
╔══════════════════════════════════════════════╗
║       🖥  Fake OLT SSH Server Started!       ║
╠══════════════════════════════════════════════╣
║  Host : ${HOST}:${PORT}                              
║  User : admin                                  
║  Pass : admin123                               
║  Vendor : ZTE                                 
║                                               
║  Setting di OltDialog:                        
║    IP: 127.0.0.1                              
║    Port: ${PORT}                                   
║    Username: admin                            
║    Password: admin123                         
║    Tipe: SSH                                  
║    MikroTik: (kosongkan)                      
║                                               
║  Test: ssh admin@localhost -p ${PORT} "show cpu"  
╚══════════════════════════════════════════════╝
  `);
});
