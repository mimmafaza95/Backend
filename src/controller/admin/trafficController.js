import si from "systeminformation";
import SocketIo from "../../helper/Socket-io.js";

let trafficInterval = null;

/**
 * Get current network traffic stats
 * Returns bytes per second for each interface
 */
export const getTrafficStats = async (req, res) => {
  try {
    // networkStats() returns an array of stats for each interface
    // It calculates the difference between two measurements automatically if called sequentially
    // But since this is a stateless API, we might need to handle the calculation or rely on si's default
    const stats = await si.networkStats();

    // We want to return a cleaner format for the frontend
    const trafficData = stats
      .map((iface) => ({
        iface: iface.iface,
        operstate: iface.operstate,
        rx_sec: iface.rx_sec || 0,
        tx_sec: iface.tx_sec || 0,
        rx_bytes: iface.rx_bytes,
        tx_bytes: iface.tx_bytes,
      }))
      .filter((iface) => iface.rx_bytes > 0 || iface.tx_bytes > 0); // Filter out unused interfaces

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
    res.json({
      status: "success",
      data: interfaces,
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
        console.log(`📊 Collecting traffic for ${numClients} clients...`);
        const stats = await si.networkStats();
        console.log(`✅ Traffic stats ready`);
        const trafficData = stats
          .map((iface) => ({
            iface: iface.iface,
            operstate: iface.operstate,
            rx_sec: iface.rx_sec || 0,
            tx_sec: iface.tx_sec || 0,
            rx_bytes: iface.rx_bytes,
            tx_bytes: iface.tx_bytes,
          }))
          .filter((iface) => iface.rx_bytes > 0 || iface.tx_bytes > 0);

        // Emit only to those in the room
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
