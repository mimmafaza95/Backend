import jwt from "jsonwebtoken";
import OnlineUsers from "./UserOnline.js";
import { Server } from "socket.io";
import Users from "../models/Users.js";

// Deteksi platform dari User-Agent (fallback bila client tidak mengirim platform)
const detectPlatformFromUA = (ua = "") => {
  const s = String(ua).toLowerCase();
  if (s.includes("capacitor") || s.includes("; wv)") || s.includes("mybridge.co.id")) return "android";
  if (s.includes("android")) return "android";
  if (s.includes("iphone") || s.includes("ipad")) return "ios";
  return "web";
};

class SocketManager {
  constructor() {
    this.io = null;
  }

  /**
   * Inisialisasi Socket.IO
   * @param {http.Server} server
   */
  init(server) {
    const allowedOrigins = [
      process.env.HOST_FRONTEND,
      "http://localhost:5173",
      "capacitor://localhost",
      "http://localhost",
      "ionic://localhost",
      "http://localhost:8080",
    ];
    this.io = new Server(server, {
      cors: {
        origin: true, // Allow all origins for debugging
        credentials: true,
      },
    });

    // Middleware Autentikasi JWT
    this.io.use((socket, next) => {
      console.log("🔐 Socket.IO auth middleware triggered");
      
      const token =
        socket.handshake.auth.token ||
        socket.handshake.headers["authorization"];

      if (!token) {
        console.log("👤 Guest connection (no token provided)");
        socket.user = { id: 0, email: 'guest' };
        return next();
      }

      console.log("✅ Token received:", token.substring(0, 20) + "...");

      const rawToken = token.startsWith("Bearer ")
        ? token.split(" ")[1]
        : token;

      jwt.verify(rawToken, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
          console.error("❌ Token verification failed:", err.message);
          // Allow connection even with invalid token as guest
          socket.user = { id: 0, email: 'guest' };
          return next();
        }

        socket.user = {
          id: decoded["userChildId"]
            ? Number(decoded["userChildId"])
            : Number(decoded["userId"]),
          email: decoded.email,
          rootVendorId: Number(decoded["userId"]),
          vendorCode: decoded["vendorCode"] || null,
          platform:
            socket.handshake.auth.platform ||
            detectPlatformFromUA(socket.handshake.headers["user-agent"]),
        };

        console.log("✅ Auth successful, user ID:", socket.user.id, "Root Vendor ID:", socket.user.rootVendorId);
        next();
      });
    });

    this.io.on("connection", (socket) => {
      console.log(
        `🔌 New socket connection: ${socket.id} for user ${socket.user.id}`,
      );
      this.handleConnection(socket);
    });
  }

  async handleConnection(socket) {
    if (socket.user.id > 0) {
      OnlineUsers.addUsers({
        id: socket.user.id,
        socketId: socket.id,
        platform: socket.user.platform,
      });

      console.log(`📡 Socket ${socket.id} connected for user ${socket.user.id}`);
      
      // Join company room for scoped broadcasting
      // Menggunakan rootVendorId sebagai identifier room utama agar kompatibel dengan token lama
      const roomIdentifier = `company_${socket.user.rootVendorId}`;
      socket.join(roomIdentifier);
      console.log(`🏠 User ${socket.user.id} joined room ${roomIdentifier}`);

      OnlineUsers.updateOnline(socket.user.id);
      const onlineList = await OnlineUsers.getListUser(socket.user.rootVendorId);
      this.io.to(roomIdentifier).emit("user:online", onlineList);

      // Emit global online count for admin dashboard
      const globalOnlineList = await OnlineUsers.getListUser();
      this.io.emit("user:online:global", globalOnlineList);
    } else {
      console.log(`📡 Socket ${socket.id} connected as Guest`);
    }

    socket.on("chat:send", (data) => this.handleChat(data));
    socket.on("traffic:join", () => {
      socket.join("traffic-monitoring");
      console.log(`📡 Socket ${socket.id} joined traffic-monitoring`);
    });
    socket.on("traffic:leave", () => {
      socket.leave("traffic-monitoring");
      console.log(`📡 Socket ${socket.id} left traffic-monitoring`);
    });
    
    socket.on("typing", (data) => this.handleTyping(socket, data));
    socket.on("location:send", (data) => this.handleLocationUpdate(socket, data));
    socket.on("disconnect", () => this.handleDisconnect(socket));
  }

  handleTyping(socket, data) {
    const { taskId, taskManagementId, userId, typing } = data;
    const targetId = taskId || taskManagementId;
    if (targetId) {
      console.log(`📝 Typing event: ${targetId}, user: ${userId}, typing: ${typing}`);
      this.io.emit(`typing_${targetId}`, { userId, typing });
    }
  }

  async handleLocationUpdate(socket, data) {
    if (!socket.user || socket.user.id === 0) return;

    const { latitude, longitude } = data;
    const userId = socket.user.id;

    // Cache info user di memory agar tidak query DB setiap 5 detik
    if (!this.userInfoCache) this.userInfoCache = {};
    
    if (!this.userInfoCache[userId]) {
        try {
            const user = await Users.findByPk(userId, {
                attributes: ['id', 'name', 'roleName', 'userId']
            });
            if (user) {
                this.userInfoCache[userId] = {
                    name: user.name,
                    roleName: user.roleName,
                    vendorId: user.userId
                };
            }
        } catch (e) {
            console.error("Failed to fetch user info for cache:", e);
        }
    }

    const cached = this.userInfoCache[userId] || {};

    // 1. Broadcast ke room company saja (agar tidak bocor ke vendor lain)
    const roomIdentifier = `company_${socket.user.rootVendorId}`;
    this.io.to(roomIdentifier).emit("location:update", {
        id: userId,
        vendorId: socket.user.rootVendorId,
        vendorCode: socket.user.vendorCode,
        name: cached.name || `User #${userId}`,
        roleName: cached.roleName || 'Staff',
        latitude,
        longitude,
        lastOnline: new Date()
    });

    // 2. Simpan ke database dengan throttling (hanya jika sudah > 1 menit dari update terakhir)
    if (!this.lastDbUpdate) this.lastDbUpdate = {};
    
    const now = Date.now();
    if (!this.lastDbUpdate[userId] || (now - this.lastDbUpdate[userId] > 60000)) {
        try {
            await Users.update(
                { latitude, longitude, lastOnline: new Date() },
                { where: { id: userId } }
            );
            this.lastDbUpdate[userId] = now;
        } catch (error) {
            console.error("Failed to sync location to DB:", error);
        }
    }
  }

  handleChat(data) {
    console.log(data, "ini pesan");
    this.io.emit("chat:receive", data);
  }

  async handleDisconnect(socket) {
      if (socket.user && socket.user.id > 0) {
        // Hapus socket ini dulu, baru cek apakah user masih punya socket lain
        OnlineUsers.removeUser(socket.id);

        // Jangan set offline jika user masih online di device/tab lain
        if (!OnlineUsers.hasActiveSocket(socket.user.id)) {
          await OnlineUsers.updateOffline(socket.user.id);
        }

        const roomIdentifier = `company_${socket.user.rootVendorId}`;
        const onlineList = await OnlineUsers.getListUser(socket.user.rootVendorId);
        this.io.to(roomIdentifier).emit("user:online", onlineList);

        // Emit global online count for admin dashboard
        const globalOnlineList = await OnlineUsers.getListUser();
        this.io.emit("user:online:global", globalOnlineList);
      }
    console.log(`🔌 Socket ${socket.id} disconnected`);
  }

  /**
   * Mendapatkan instance io
   */
  getIO() {
    if (!this.io) {
      throw new Error("Socket.IO belum diinisialisasi!");
    }
    return this.io;
  }

  /**
   * Emit event ke semua client
   */
  emit(event, data) {
    if (!this.io) {
      console.error("❌ Socket.IO not initialized, cannot emit event:", event);
      return;
    }
    console.log(`📤 Emitting event: ${event} to all clients`);
    this.io.emit(event, data);
  }

  /**
   * Emit event ke user tertentu
   * @param {number|string} userId
   * @param {string} event
   * @param {any} data
   */
  sendToUser(userId, event, data) {
    if (!this.io) {
      console.error(
        "❌ Socket.IO not initialized, cannot send to user:",
        userId,
      );
      return;
    }
    const targetUserId = Number(userId);
    console.log(`� Sending event ${event} to user ${targetUserId}`);

    // Loop through all connected sockets to find matching user ID
    let count = 0;
    this.io.sockets.sockets.forEach((socket) => {
      if (socket.user && Number(socket.user.id) === targetUserId) {
        socket.emit(event, data);
        count++;
      }
    });
    console.log(`👥 Sent to ${count} socket(s) for user ${targetUserId}`);
  }
}

// Singleton pattern supaya bisa dipanggil di mana saja
export default new SocketManager();
