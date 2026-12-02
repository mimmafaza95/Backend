import express from "express";
import db from "./config/database.js";
import router from "./routes/index.js";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import fileupload from "express-fileupload";
import compression from "compression";
import { createServer } from "http";
import * as Sentry from "@sentry/node";
import { UPLOAD_DIR } from "./helper/GalleryHelper.js";
import axios from "axios";
axios.defaults.headers.common["Accept-Encoding"] = "gzip, deflate";
axios.defaults.headers.common["Accept"] = "application/json";
import rateLimit from "express-rate-limit";
// Server RADIUS kini berjalan terpisah di folder radius_server/ (port UDP 1812)
// import { startRadiusServer } from "./helper/ServerRadius.js";
import SocketIo from "./helper/Socket-io.js";
import { startPollingMikrotik } from "./services/polling/mikrotikUser.js";
import { initActiveQueuesFromRedis } from "./worker/initBullQueue.js";
import { setQueues, serverAdapter } from "./helper/job/bullBoard.js";
import { setBullBoardSetter } from "./helper/job/registerQueue.js";
import {
  startDailyBandwidthScheduler,
  startMonthlyBandwidthScheduler,
} from "./services/polling/resetBandwidthLog.js";
import { startFollowUpScheduler } from "./services/polling/followUpScheduler.js";
import { startCrmSchedulers } from "./services/polling/crmFollowUpScheduler.js";
import { startDbBackupScheduler } from "./services/polling/dbBackupScheduler.js";
import { startCleanupScheduler } from "./services/polling/cleanupScheduler.js";
import { startSettlePaymentScheduler } from "./services/polling/settlePaymentScheduler.js";
import { startBillingScheduler } from "./services/polling/billingScheduler.js";
import { startAutoWithdrawScheduler } from "./services/polling/autoWithdrawScheduler.js";
import { syncOfficialWhatsapp } from "./helper/WhatsappSync.js";
import setupCrmAssociations from "./models/CrmAssociations.js";

import basicAuthMiddleware from "./middleware/Queue.js";

dotenv.config();

// Global Error Handlers to prevent process crash
process.on("uncaughtException", (error) => {
  console.error("[CRITICAL] Uncaught Exception:", error);
  Sentry.captureException(error);
  // Optional: monitor if process should exit
});

process.on("unhandledRejection", (reason, promise) => {
  console.error(
    "[CRITICAL] Unhandled Rejection at:",
    promise,
    "reason:",
    reason,
  );
  Sentry.captureException(reason);
});

const app = express();
app.set("trust proxy", 1);

const limiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 5 menit
  max: 500,
  message: "Terlalu banyak permintaan dari IP ini, coba lagi nanti.",
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(limiter);
const server = createServer(app);

SocketIo.init(server);

if (process.env.NODE_ENV === "production") {
  setBullBoardSetter(setQueues);
  startPollingMikrotik();
  startDailyBandwidthScheduler();
  startMonthlyBandwidthScheduler();
  startDbBackupScheduler();
  startCleanupScheduler();
  startSettlePaymentScheduler();
  startBillingScheduler();
  // startAutoWithdrawScheduler();
}

app.use("/admin/queues", basicAuthMiddleware, serverAdapter.getRouter());
initActiveQueuesFromRedis();

Sentry.init({
  dsn: process.env.DSN_SENTRY,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0,
});

app.use(Sentry.Handlers.requestHandler());
app.use(Sentry.Handlers.tracingHandler());

try {
  db.authenticate();
} catch (error) {
  console.error(error);
}

// Setup CRM associations
setupCrmAssociations();

// Server RADIUS kini berjalan terpisah di folder radius_server/ (port UDP 1812)
// startRadiusServer();
syncOfficialWhatsapp();
// startAccountingRadius();

app.use(compression());

const allowedOrigins = [
  process.env.HOST_FRONTEND,
  process.env.HOST_BACKEND_WHATSAPP,
  "http://localhost",
  "http://localhost:8000",
  "https://pmw404ww-8000.asse.devtunnels.ms",
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || origin === "null") {
        callback(null, true);
      } else {
        callback(new Error("CORS not allowed for this origin"));
      }
    },
    credentials: true,
  }),
);

// OnlineUsers.checkInactiveUsers() logic removed in favor of Socket.io presence

app.use(cookieParser());

app.use(
  fileupload({
    useTempFiles: true,
    tempFileDir: "/tmp/",
    createParentPath: true,
  }),
);

// Sajikan file upload secara statis
app.use("/uploads", express.static(UPLOAD_DIR));

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Handle JSON Syntax Errors
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    console.error("Bad JSON format detected:", err.message);
    return res.status(400).send({
      success: false,
      message: "Invalid JSON payload",
    });
  }
  next();
});

app.use(router);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});
