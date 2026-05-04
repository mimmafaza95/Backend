import jwt from "jsonwebtoken";
import OnlineUsers from "./UserOnline.js";
import { Server } from "socket.io";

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
        };

        console.log("✅ Auth successful, user ID:", socket.user.id);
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
      });

      console.log(`📡 Socket ${socket.id} connected for user ${socket.user.id}`);
      OnlineUsers.updateOnline(socket.user.id);
      const onlineList = await OnlineUsers.getListUser();
      this.io.emit("user:online", onlineList);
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

  handleChat(data) {
    console.log(data, "ini pesan");
    this.io.emit("chat:receive", data);
  }

  async handleDisconnect(socket) {
    if (socket.user.id > 0) {
      OnlineUsers.removeUser(socket.id);
      const onlineList = await OnlineUsers.getListUser();
      OnlineUsers.updateOffline(socket.user.id);
      this.io.emit("user:offline", onlineList);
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
