import si from "systeminformation";

export const getSystemStats = async (req, res) => {
  try {
    const [cpu, mem, disk, os, currentLoad] = await Promise.all([
      si.cpu(),
      si.mem(),
      si.fsSize(),
      si.osInfo(),
      si.currentLoad(),
    ]);

    const uptime = si.time().uptime;

    res.json({
      status: "success",
      data: {
        cpu: {
          manufacturer: cpu.manufacturer,
          brand: cpu.brand,
          speed: cpu.speed,
          cores: cpu.cores,
          physicalCores: cpu.physicalCores,
          load: currentLoad.currentLoad,
        },
        memory: {
          total: mem.total,
          free: mem.free,
          used: mem.used,
          active: mem.active,
          available: mem.available,
          swaptotal: mem.swaptotal,
          swapused: mem.swapused,
          swapfree: mem.swapfree,
        },
        disk: disk.map((d) => ({
          fs: d.fs,
          type: d.type,
          size: d.size,
          used: d.used,
          available: d.available,
          use: d.use,
          mount: d.mount,
        })),
        os: {
          platform: os.platform,
          distro: os.distro,
          release: os.release,
          codename: os.codename,
          kernel: os.kernel,
          arch: os.arch,
          hostname: os.hostname,
        },
        uptime: uptime,
      },
    });
  } catch (error) {
    console.error("Error fetching system stats:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to fetch system statistics",
    });
  }
};
