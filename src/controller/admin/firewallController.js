import { exec } from "child_process";
import { promisify } from "util";
import os from "os";

const execAsync = promisify(exec);

// Detect OS - untuk development di Mac, gunakan mock data
const IS_LINUX = os.platform() === "linux";

// Mock data untuk development
const MOCK_FIREWALL_RULES = [
  {
    id: 1,
    target: "DROP",
    prot: "all",
    opt: "--",
    source: "192.168.1.50",
    destination: "0.0.0.0/0",
    comment: "Malicious IP",
  },
  {
    id: 2,
    target: "ACCEPT",
    prot: "tcp",
    opt: "--",
    source: "0.0.0.0/0",
    destination: "0.0.0.0/0",
    dpt: "22",
    comment: "Allow SSH",
  },
  {
    id: 3,
    target: "ACCEPT",
    prot: "udp",
    opt: "--",
    source: "0.0.0.0/0",
    destination: "0.0.0.0/0",
    dpt: "1701",
    comment: "Allow L2TP",
  },
];

/**
 * Execute shell command with sudo
 */
const runCommand = async (command) => {
  try {
    const { stdout, stderr } = await execAsync(command);
    return { success: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      stderr: error.stderr?.trim() || "",
    };
  }
};

/**
 * Get Firewall Rules (iptables -L)
 */
export const getFirewallRules = async (req, res) => {
  try {
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        data: MOCK_FIREWALL_RULES,
        devMode: true,
      });
    }

    // Command to list iptables rules in INPUT chain with numbers
    const result = await runCommand("sudo iptables -L INPUT -n --line-numbers");

    if (!result.success) {
      throw new Error(result.error);
    }

    // Basic parsing logic (could be more robust)
    const lines = result.stdout.split("\n").slice(2); // Skip header
    const rules = lines.map((line) => {
      const parts = line.trim().split(/\s+/);
      return {
        num: parts[0],
        target: parts[1],
        prot: parts[2],
        opt: parts[3],
        source: parts[4],
        destination: parts[5],
        extra: parts.slice(6).join(" "),
      };
    });

    res.json({
      status: "success",
      data: rules,
    });
  } catch (error) {
    console.error("Error getting firewall rules:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to get firewall rules",
      error: error.message,
    });
  }
};

/**
 * Block IP Address
 */
export const blockIp = async (req, res) => {
  try {
    const { ip, comment = "Blocked via Admin" } = req.body;

    if (!ip) {
      return res
        .status(400)
        .json({ status: "error", message: "IP Address is required" });
    }

    if (!IS_LINUX) {
      return res.json({
        status: "success",
        message: `[DEV MODE] IP ${ip} blocked successfully`,
        devMode: true,
      });
    }

    const command = `sudo iptables -A INPUT -s ${ip} -j DROP -m comment --comment "${comment}"`;
    const result = await runCommand(command);

    if (!result.success) {
      throw new Error(result.error);
    }

    res.json({
      status: "success",
      message: "IP blocked successfully",
    });
  } catch (error) {
    console.error("Error blocking IP:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to block IP",
      error: error.message,
    });
  }
};

/**
 * Unblock IP Address (Remove by Rule Number or IP)
 */
export const unblockIp = async (req, res) => {
  try {
    const { ip, ruleNum } = req.body;

    if (!IS_LINUX) {
      return res.json({
        status: "success",
        message: `[DEV MODE] IP ${ip || "rule #" + ruleNum} unblocked successfully`,
        devMode: true,
      });
    }

    let command = "";
    if (ruleNum) {
      command = `sudo iptables -D INPUT ${ruleNum}`;
    } else if (ip) {
      command = `sudo iptables -D INPUT -s ${ip} -j DROP`;
    } else {
      return res
        .status(400)
        .json({ status: "error", message: "IP or Rule Number is required" });
    }

    const result = await runCommand(command);

    if (!result.success) {
      throw new Error(result.error);
    }

    res.json({
      status: "success",
      message: "IP unblocked successfully",
    });
  } catch (error) {
    console.error("Error unblocking IP:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to unblock IP",
      error: error.message,
    });
  }
};

/**
 * Save current iptables rules (to make persistent)
 */
export const saveFirewall = async (req, res) => {
  try {
    if (!IS_LINUX) {
      return res.json({
        status: "success",
        message: "[DEV MODE] Firewall rules saved simulated",
        devMode: true,
      });
    }

    // AlmaLinux uses iptables-services usually
    const result = await runCommand("sudo service iptables save");

    if (!result.success) {
      // Fallback for some systems
      await runCommand("sudo iptables-save | sudo tee /etc/sysconfig/iptables");
    }

    res.json({
      status: "success",
      message: "Firewall rules saved and made persistent",
    });
  } catch (error) {
    console.error("Error saving firewall:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to save firewall rules",
      error: error.message,
    });
  }
};
