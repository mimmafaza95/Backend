import si from "systeminformation";
import SocketIo from "../../helper/Socket-io.js";

let trafficInterval = null;

// Helper to filter out ppp and other non-essential interfaces for performance
const isInterfaceAllowed = (iface) => {
  const name = iface.toLowerCase();
  // Exclude ppp interfaces (usually hundreds on this server)
  if (name.startsWith("ppp")) return false;
  // Exclude loopback
  if (name === "lo") return false;
  return true;
};

/**
 * Get current network traffic stats
 * Returns bytes per second for each interface
 */
export const getTrafficStats = async (req, res) => {
  try {
    const stats = await si.networkStats();

    const trafficData = stats
      .filter((iface) => isInterfaceAllowed(iface.iface))
      .map((iface) => ({
        iface: iface.iface,
        operstate: iface.operstate,
        rx_sec: iface.rx_sec || 0,
        tx_sec: iface.tx_sec || 0,
        rx_bytes: iface.rx_bytes,
        tx_bytes: iface.tx_bytes,
      }))
      .filter((iface) => iface.rx_bytes > 0 || iface.tx_bytes > 0);

    res.json({
      status: "success",
      data: trafficData,
    });
  } catch (error) {
    console.error("Error fetching traffic stats:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to fetch traffic statistics",
    });
  }
};

/**
 * Get network interfaces information
 */
export const getNetworkInterfaces = async (req, res) => {
  try {
    const interfaces = await si.networkInterfaces();
    const filteredInterfaces = interfaces.filter((iface) =>
      isInterfaceAllowed(iface.iface),
    );

    res.json({
      status: "success",
      data: filteredInterfaces,
    });
  } catch (error) {
    console.error("Error fetching network interfaces:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to fetch network interfaces",
    });
  }
};

/**
 * Start broadcasting traffic stats via Socket.IO
 */
export const startTrafficBroadcasting = () => {
  if (trafficInterval) return;

  trafficInterval = setInterval(async () => {
    try {
      const io = SocketIo.getIO();
      const room = io.sockets.adapter.rooms.get("traffic-monitoring");
      const numClients = room ? room.size : 0;

      if (numClients > 0) {
        // Collect stats only for allowed interfaces to save CPU/Time
        // si.networkStats can take an interface name or "*"
        // To be even more efficient, we could pass the list of allowed interfaces
        const stats = await si.networkStats();

        const trafficData = stats
          .filter((iface) => isInterfaceAllowed(iface.iface))
          .map((iface) => ({
            iface: iface.iface,
            operstate: iface.operstate,
            rx_sec: iface.rx_sec || 0,
            tx_sec: iface.tx_sec || 0,
            rx_bytes: iface.rx_bytes,
            tx_bytes: iface.tx_bytes,
          }))
          .filter((iface) => iface.rx_bytes > 0 || iface.tx_bytes > 0);

        io.to("traffic-monitoring").emit("server:traffic", trafficData);
      }
    } catch (error) {
      console.error("Traffic broadcast error:", error);
    }
  }, 2000); // Broadcast every 2 seconds
};

/**
 * Stop broadcasting traffic stats
 */
export const stopTrafficBroadcasting = () => {
  if (trafficInterval) {
    clearInterval(trafficInterval);
    trafficInterval = null;
  }
};
