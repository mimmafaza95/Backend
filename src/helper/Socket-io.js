import { Server } from "socket.io";
import dotenv from "dotenv";
dotenv.config()
class SocketManager {
  constructor() {
    this.io = null;
  }

  /**
   * Inisialisasi Socket.IO
   * @param {http.Server} server
   */
  init(server) {
    this.io = new Server(server, {
      cors: {
        origin: process.env.HOST_BACKEND,
      },
    });

    this.io.on("connection", (socket) => {
      console.log(`🔌 User connected: ${socket.id}`);

      // Event listener contoh
      socket.on("chat:send", (data) => {
        console.log("Pesan diterima:", data);
        // Kirim ke semua client
        this.io.emit("chat:receive", data);
      });

      socket.on("disconnect", () => {
        console.log(`❌ User disconnected: ${socket.id}`);
      });
    });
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
