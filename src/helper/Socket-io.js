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
    ];

    this.io = new Server(server, {
      cors: {
        origin: (origin, callback) => {
          console.log(origin, "Socket.IO origin");
          // Allow requests with no origin (Capacitor apps) or from allowed origins
          if (!origin || allowedOrigins.includes(origin) || origin === "null") {
            callback(null, true);
          } else {
            callback(new Error("CORS not allowed for this origin"));
          }
        },
        credentials: true,
      },
    });

    // Middleware Autentikasi JWT
    this.io.use((socket, next) => {
      const token =
        socket.handshake.auth.token ||
        socket.handshake.headers["authorization"];
      if (!token) {
        return next(new Error("Authentication error: No token provided"));
      }
      console.log(token, "ini token");
      const rawToken = token.startsWith("Bearer ")
        ? token.split(" ")[1]
        : token;

      jwt.verify(rawToken, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) return next(new Error("Authentication error: Invalid token"));

        socket.user = {
          id: decoded["userChildId"]
            ? Number(decoded["userChildId"])
            : Number(decoded["userId"]),
          email: decoded.email,
        };
        next();
      });
    });

    this.io.on("connection", (socket) => this.handleConnection(socket));
  }

  async handleConnection(socket) {
    OnlineUsers.addUsers({
      id: socket.user.id,
      socketId: socket.id,
    });

    const onlineList = await OnlineUsers.getListUser();
    OnlineUsers.updateOnline(socket.user.id);
    console.log(socket.user.id, "ini userId");
    this.io.emit("user:online", onlineList);

    socket.on("chat:send", (data) => this.handleChat(data));
    socket.on("disconnect", () => this.handleDisconnect(socket));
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
    if (!this.io) return;
    this.io.emit(event, data);
  }
}

// Singleton pattern supaya bisa dipanggil di mana saja
export default new SocketManager();
