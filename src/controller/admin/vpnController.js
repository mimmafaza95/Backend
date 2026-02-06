import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import os from "os";

const execAsync = promisify(exec);

// Detect OS - untuk development di Mac, gunakan mock data
const IS_LINUX = os.platform() === "linux";
const IS_DEV = process.env.NODE_ENV !== "production";

// Path to PPP secrets file (AlmaLinux default)
const CHAP_SECRETS_PATH = "/etc/ppp/chap-secrets";
const XL2TPD_SERVICE = "xl2tpd";

// Mock data untuk development di Mac
const MOCK_VPN_USERS = [
  { username: "user1", server: "*", password: "password123", ip: "*" },
  { username: "user2", server: "*", password: "securepass", ip: "10.0.0.100" },
  { username: "testuser", server: "*", password: "test123", ip: "*" },
];

const MOCK_VPN_STATUS = {
  xl2tpd: { active: true, enabled: true, status: "active" },
  ipsec: { active: true, enabled: true, status: "active" },
  connections: { active: 2 },
  process: { xl2tpd: 1 },
};

const MOCK_CONNECTIONS = {
  activeConnections: 2,
  interfaces: [],
  sessions: ["pppd call user1", "pppd call user2"],
};

const MOCK_LOGS = [
  "2026-02-06T08:00:00+0700 xl2tpd[1234]: xl2tpd version xl2tpd-1.3.18 started",
  "2026-02-06T08:01:15+0700 xl2tpd[1234]: Connection established to 192.168.1.100",
  "2026-02-06T08:02:30+0700 xl2tpd[1234]: User 'user1' authenticated successfully",
  "2026-02-06T08:05:45+0700 xl2tpd[1234]: PPP session started for user1",
  "2026-02-06T08:10:00+0700 xl2tpd[1234]: Connection established to 192.168.1.105",
  "2026-02-06T08:10:15+0700 xl2tpd[1234]: User 'user2' authenticated successfully",
  "2026-02-06T08:10:30+0700 xl2tpd[1234]: PPP session started for user2",
  "[DEV MODE] This is mock data for development on macOS",
];

// In-memory storage for development
let devMockUsers = [...MOCK_VPN_USERS];

/**
 * Execute shell command with sudo
 */
const runCommand = async (command) => {
  try {
    const { stdout, stderr } = await execAsync(command);
    return { success: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (error) {
    // Don't log error stack for expected failures on Mac
    if (!IS_LINUX && !IS_DEV) {
      console.error(`Command failed: ${command}`, error.message);
    }
    return {
      success: false,
      error: error.message,
      stderr: error.stderr?.trim() || "",
    };
  }
};

/**
 * Parse chap-secrets file to get VPN users
 */
export const parseChapSecrets = async () => {
  // Development mode - return mock data
  if (!IS_LINUX) {
    return devMockUsers;
  }

  try {
    const content = await fs.readFile(CHAP_SECRETS_PATH, "utf-8");
    const lines = content.split("\n");
    const users = [];

    for (const line of lines) {
      // Skip comments and empty lines
      const trimmedLine = line.trim();
      if (!trimmedLine || trimmedLine.startsWith("#")) continue;

      // Format: client server secret IP
      // Example: username * password *
      const parts = trimmedLine.split(/\s+/);
      if (parts.length >= 4) {
        users.push({
          username: parts[0].replace(/"/g, ""),
          server: parts[1],
          password: parts[2].replace(/"/g, ""),
          ip: parts[3],
        });
      }
    }

    return users;
  } catch (error) {
    console.error("Error reading chap-secrets:", error);
    throw error;
  }
};

/**
 * Write users back to chap-secrets file
 */
export const writeChapSecrets = async (users) => {
  // Development mode - update in-memory storage
  if (!IS_LINUX) {
    devMockUsers = users;
    return;
  }

  const header = `# Secrets for authentication using CHAP
# client    server    secret    IP addresses
# Managed by Wiku Admin Panel
`;

  const userLines = users.map((user) => {
    const username = user.username.includes(" ")
      ? `"${user.username}"`
      : user.username;
    const password = user.password.includes(" ")
      ? `"${user.password}"`
      : user.password;
    return `${username}\t${user.server || "*"}\t${password}\t${user.ip || "*"}`;
  });

  const content = header + userLines.join("\n") + "\n";

  // Create backup first
  const backupPath = `${CHAP_SECRETS_PATH}.bak.${Date.now()}`;
  await runCommand(`sudo cp ${CHAP_SECRETS_PATH} ${backupPath}`);

  // Write new content using sudo
  const tempPath = `/tmp/chap-secrets-${Date.now()}`;
  await fs.writeFile(tempPath, content);
  await runCommand(`sudo mv ${tempPath} ${CHAP_SECRETS_PATH}`);
  await runCommand(`sudo chmod 600 ${CHAP_SECRETS_PATH}`);
  await runCommand(`sudo chown root:root ${CHAP_SECRETS_PATH}`);
};

// ============================================
// VPN User Management
// ============================================

/**
 * Get list of VPN users
 */
export const getVpnUsers = async (req, res) => {
  try {
    const users = await parseChapSecrets();
    res.json({
      status: "success",
      data: users.map((u) => ({
        ...u,
        password: "********", // Hide password in response
      })),
      total: users.length,
      devMode: !IS_LINUX,
    });
  } catch (error) {
    console.error("Error getting VPN users:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to get VPN users",
      error: error.message,
    });
  }
};

/**
 * Create new VPN user
 */
export const createVpnUser = async (req, res) => {
  try {
    const { username, password, ip } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        status: "error",
        message: "Username and password are required",
      });
    }

    const users = await parseChapSecrets();

    // Check if user already exists
    if (users.some((u) => u.username === username)) {
      return res.status(400).json({
        status: "error",
        message: "Username already exists",
      });
    }

    users.push({
      username,
      server: "*",
      password,
      ip: ip || "*",
    });

    await writeChapSecrets(users);

    res.json({
      status: "success",
      message: "VPN user created successfully",
      devMode: !IS_LINUX,
    });
  } catch (error) {
    console.error("Error creating VPN user:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to create VPN user",
      error: error.message,
    });
  }
};

/**
 * Update VPN user
 */
export const updateVpnUser = async (req, res) => {
  try {
    const { username } = req.params;
    const { newPassword, newIp, newUsername } = req.body;

    const users = await parseChapSecrets();
    const userIndex = users.findIndex((u) => u.username === username);

    if (userIndex === -1) {
      return res.status(404).json({
        status: "error",
        message: "VPN user not found",
      });
    }

    // Update user data
    if (newUsername) users[userIndex].username = newUsername;
    if (newPassword) users[userIndex].password = newPassword;
    if (newIp !== undefined) users[userIndex].ip = newIp || "*";

    await writeChapSecrets(users);

    res.json({
      status: "success",
      message: "VPN user updated successfully",
      devMode: !IS_LINUX,
    });
  } catch (error) {
    console.error("Error updating VPN user:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to update VPN user",
      error: error.message,
    });
  }
};

/**
 * Delete VPN user
 */
export const deleteVpnUser = async (req, res) => {
  try {
    const { username } = req.params;

    const users = await parseChapSecrets();
    const filteredUsers = users.filter((u) => u.username !== username);

    if (users.length === filteredUsers.length) {
      return res.status(404).json({
        status: "error",
        message: "VPN user not found",
      });
    }

    await writeChapSecrets(filteredUsers);

    res.json({
      status: "success",
      message: "VPN user deleted successfully",
      devMode: !IS_LINUX,
    });
  } catch (error) {
    console.error("Error deleting VPN user:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to delete VPN user",
      error: error.message,
    });
  }
};

// ============================================
// VPN Service Control
// ============================================

/**
 * Get VPN service status
 */
export const getVpnStatus = async (req, res) => {
  try {
    // Development mode - return mock data
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        data: MOCK_VPN_STATUS,
        devMode: true,
      });
    }

    // Get xl2tpd status
    const xl2tpdStatus = await runCommand(
      `systemctl is-active ${XL2TPD_SERVICE}`,
    );
    const xl2tpdEnabled = await runCommand(
      `systemctl is-enabled ${XL2TPD_SERVICE}`,
    );

    // Get IPSec status (if using strongswan or openswan)
    const ipsecStatus = await runCommand("systemctl is-active ipsec");
    const ipsecEnabled = await runCommand("systemctl is-enabled ipsec");

    // Get active connections from ppp interfaces
    const pppConnections = await runCommand(
      "ip addr show | grep ppp | wc -l || echo 0",
    );

    // Get process info
    const xl2tpdProcess = await runCommand("pgrep -c xl2tpd || echo 0");

    res.json({
      status: "success",
      data: {
        xl2tpd: {
          active: xl2tpdStatus.stdout === "active",
          enabled: xl2tpdEnabled.stdout === "enabled",
          status: xl2tpdStatus.stdout || "unknown",
        },
        ipsec: {
          active: ipsecStatus.stdout === "active",
          enabled: ipsecEnabled.stdout === "enabled",
          status: ipsecStatus.stdout || "unknown",
        },
        connections: {
          active: parseInt(pppConnections.stdout) || 0,
        },
        process: {
          xl2tpd: parseInt(xl2tpdProcess.stdout) || 0,
        },
      },
    });
  } catch (error) {
    console.error("Error getting VPN status:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to get VPN status",
      error: error.message,
    });
  }
};

/**
 * Control VPN service (start/stop/restart)
 */
export const controlVpnService = async (req, res) => {
  try {
    const { action, service } = req.body;

    const validActions = ["start", "stop", "restart", "enable", "disable"];
    const validServices = ["xl2tpd", "ipsec", "all"];

    if (!validActions.includes(action)) {
      return res.status(400).json({
        status: "error",
        message: `Invalid action. Valid actions: ${validActions.join(", ")}`,
      });
    }

    if (!validServices.includes(service)) {
      return res.status(400).json({
        status: "error",
        message: `Invalid service. Valid services: ${validServices.join(", ")}`,
      });
    }

    // Development mode - return mock success
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        message: `[DEV MODE] Service ${action} simulated for ${service}`,
        devMode: true,
        data: [
          { service: service === "all" ? "xl2tpd" : service, success: true },
          ...(service === "all" ? [{ service: "ipsec", success: true }] : []),
        ],
      });
    }

    const results = [];

    if (service === "all" || service === "xl2tpd") {
      const result = await runCommand(`sudo systemctl ${action} xl2tpd`);
      results.push({ service: "xl2tpd", ...result });
    }

    if (service === "all" || service === "ipsec") {
      const result = await runCommand(`sudo systemctl ${action} ipsec`);
      results.push({ service: "ipsec", ...result });
    }

    const allSuccess = results.every((r) => r.success);

    res.json({
      status: allSuccess ? "success" : "partial",
      message: allSuccess
        ? `Service ${action} completed`
        : "Some operations failed",
      data: results,
    });
  } catch (error) {
    console.error("Error controlling VPN service:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to control VPN service",
      error: error.message,
    });
  }
};

/**
 * Get active VPN connections
 */
export const getActiveConnections = async (req, res) => {
  try {
    // Development mode - return mock data
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        data: MOCK_CONNECTIONS,
        devMode: true,
      });
    }

    // Get PPP interfaces with their peer IPs
    const pppInterfaces = await runCommand(
      "ip -j addr show type ppp 2>/dev/null || echo '[]'",
    );

    // Get connected users from /var/run/pppd2.tdb or similar
    const connectedUsers = await runCommand(
      "ls /var/run/ppp*.pid 2>/dev/null | wc -l || echo 0",
    );

    // Try to get active sessions info
    const sessions = await runCommand(
      "ps aux | grep \"[p]ppd\" | awk '{print $NF}'",
    );

    let interfaces = [];
    try {
      interfaces = JSON.parse(pppInterfaces.stdout);
    } catch {
      interfaces = [];
    }

    res.json({
      status: "success",
      data: {
        activeConnections: parseInt(connectedUsers.stdout) || 0,
        interfaces: interfaces,
        sessions: sessions.stdout
          ? sessions.stdout.split("\n").filter((s) => s)
          : [],
      },
    });
  } catch (error) {
    console.error("Error getting active connections:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to get active connections",
      error: error.message,
    });
  }
};

/**
 * Get VPN service logs
 */
export const getVpnLogs = async (req, res) => {
  try {
    const { lines = 100, service = "xl2tpd" } = req.query;

    // Development mode - return mock logs
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        data: {
          service,
          logs: MOCK_LOGS,
          total: MOCK_LOGS.length,
        },
        devMode: true,
      });
    }

    const result = await runCommand(
      `sudo journalctl -u ${service} -n ${lines} --no-pager --output=short-iso`,
    );

    if (!result.success) {
      return res.status(500).json({
        status: "error",
        message: "Failed to get logs",
        error: result.error,
      });
    }

    const logLines = result.stdout.split("\n").filter((l) => l.trim());

    res.json({
      status: "success",
      data: {
        service,
        logs: logLines,
        total: logLines.length,
      },
    });
  } catch (error) {
    console.error("Error getting VPN logs:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to get VPN logs",
      error: error.message,
    });
  }
};

/**
 * Disconnect a specific VPN user
 */
export const disconnectVpnUser = async (req, res) => {
  try {
    const { username } = req.params;

    // Development mode - return mock success
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        message: `[DEV MODE] Disconnected user: ${username}`,
        devMode: true,
        data: { disconnectedPids: ["12345"] },
      });
    }

    // Find the ppp process for this user and kill it
    const findProcess = await runCommand(
      `ps aux | grep "[p]ppd.*${username}" | awk '{print $2}'`,
    );

    if (!findProcess.stdout) {
      return res.status(404).json({
        status: "error",
        message: "No active connection found for this user",
      });
    }

    const pids = findProcess.stdout.split("\n").filter((p) => p);

    for (const pid of pids) {
      await runCommand(`sudo kill ${pid}`);
    }

    res.json({
      status: "success",
      message: `Disconnected user: ${username}`,
      data: { disconnectedPids: pids },
    });
  } catch (error) {
    console.error("Error disconnecting VPN user:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to disconnect VPN user",
      error: error.message,
    });
  }
};

/**
 * Get VPN configuration info
 */
export const getVpnConfig = async (req, res) => {
  try {
    // Development mode - return mock config
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        data: {
          xl2tpd: `[global]
listen-addr = 0.0.0.0
port = 1701

[lns default]
ip range = 10.0.0.100-10.0.0.200
local ip = 10.0.0.1
require chap = yes
refuse pap = yes
require authentication = yes
pppoptfile = /etc/ppp/options.xl2tpd
length bit = yes

[DEV MODE - Mock Config]`,
          pppOptions: `require-mschap-v2
ms-dns 8.8.8.8
ms-dns 8.8.4.4
asyncmap 0
auth
crtscts
lock
hide-password
modem
debug
name l2tpd
proxyarp
lcp-echo-interval 30
lcp-echo-failure 4

[DEV MODE - Mock Config]`,
          ipsec: `config setup
    plutodebug=none
    uniqueids=yes

conn L2TP-PSK
    authby=secret
    pfs=no
    type=transport
    left=%defaultroute
    leftprotoport=17/1701
    right=%any
    rightprotoport=17/%any
    
[DEV MODE - Mock Config]`,
        },
        devMode: true,
      });
    }

    // Read xl2tpd.conf (without sensitive data)
    const xl2tpdConf = await runCommand(
      "sudo cat /etc/xl2tpd/xl2tpd.conf 2>/dev/null || echo 'File not found'",
    );

    // Read options file
    const pppOptions = await runCommand(
      "sudo cat /etc/ppp/options.xl2tpd 2>/dev/null || echo 'File not found'",
    );

    // Get IPSec config (basic info only)
    const ipsecConf = await runCommand(
      "sudo cat /etc/ipsec.conf 2>/dev/null | head -50 || echo 'File not found'",
    );

    res.json({
      status: "success",
      data: {
        xl2tpd: xl2tpdConf.stdout,
        pppOptions: pppOptions.stdout,
        ipsec: ipsecConf.stdout,
      },
    });
  } catch (error) {
    console.error("Error getting VPN config:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to get VPN configuration",
      error: error.message,
    });
  }
};
