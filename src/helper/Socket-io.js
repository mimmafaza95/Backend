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
    console.log(this.io ,'ini masuk init')

    // Middleware Autentikasi JWT
    this.io.use((socket, next) => {
      console.log("🔐 Socket.IO auth middleware triggered");
      console.log("📍 Origin:", socket.handshake.headers.origin);
      console.log("🎫 Auth token:", socket.handshake.auth.token);
      console.log(
        "📋 Authorization header:",
        socket.handshake.headers["authorization"],
      );

      const token =
        socket.handshake.auth.token ||
        socket.handshake.headers["authorization"];

      if (!token) {
        console.error("❌ No token provided");
        return next(new Error("Authentication error: No token provided"));
      }

      console.log("✅ Token received:", token.substring(0, 20) + "...");

      const rawToken = token.startsWith("Bearer ")
        ? token.split(" ")[1]
        : token;

      jwt.verify(rawToken, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
          console.error("❌ Token verification failed:", err.message);
          return next(new Error("Authentication error: Invalid token"));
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
    OnlineUsers.addUsers({
      id: socket.user.id,
      socketId: socket.id,
    });

    console.log(`📡 Socket ${socket.id} connected`);

    const onlineList = await OnlineUsers.getListUser();
    OnlineUsers.updateOnline(socket.user.id);
    console.log(socket.user.id, "ini userId");
    this.io.emit("user:online", onlineList);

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
    OnlineUsers.removeUser(socket.id);
    const onlineList = await OnlineUsers.getListUser();
    OnlineUsers.updateOffline(socket.user.id);
    this.io.emit("user:offline", onlineList);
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
