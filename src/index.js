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
import axios from "axios";
axios.defaults.headers.common["Accept-Encoding"] = "gzip, deflate";
axios.defaults.headers.common["Accept"] = "application/json";
import rateLimit from "express-rate-limit";
import { startRadiusServer } from "./helper/ServerRadius.js";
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
import { startAcsRefreshScheduler } from "./services/polling/acsRefreshScheduler.js";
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
  startFollowUpScheduler();
  startCrmSchedulers();
  startSettlePaymentScheduler();
  startBillingScheduler();
  startAutoWithdrawScheduler();
  startAcsRefreshScheduler();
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

startRadiusServer();
syncOfficialWhatsapp();
// startAccountingRadius();

app.use(compression());

const allowedOrigins = [
  process.env.HOST_FRONTEND,
  process.env.HOST_BACKEND_WHATSAPP,
  "https://wiku.app",
  "https://wiku.my.id",
  "capacitor://localhost",
  "http://localhost:5173",
  "http://100.125.9.103:5173",
  "http://100.125.9.103:8000",
  "http://localhost:5174",
  "http://localhost",
  "ionic://localhost",
  "chrome-extension://dmhljjnonlhapikmelaefohecogokhio",
  "http://localhost:8000",
  "http://localhost:8080",
  "https://bxv5z95w-5173.asse.devtunnels.ms",
];

app.use(
  cors({
    origin: (origin, callback) => {
      console.log(origin, "ini origin");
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

server.listen(5000, () => {
  console.log("Server berjalan di http://localhost:5000");
});
