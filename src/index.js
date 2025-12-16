import express from "express";
import db from "./config/database.js";
import router from "./routes/index.js";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import fileupload from "express-fileupload";
import compression from "compression";
import { createServer } from "http";
import * as Sentry from "@sentry/node"
import rateLimit from "express-rate-limit";
import { startRadiusServer, startAccounting } from "./helper/ServerRadius.js";
import OnlineUsers from "./helper/UserOnline.js";
import SocketManager from "./helper/Socket-io.js"

import './worker/notifyBillingMember.js';
import './worker/notifySuspendMember.js';
import './worker/whatsappBroadcast.js';

import { createBullBoard } from '@bull-board/api';
import { ExpressAdapter } from '@bull-board/express';
import { billingQueue } from "./helper/job/JobsBilling.js";
import { SuspendMember } from "./helper/job/JobsSuspendMember.js";
import { WhatsappBroadcast } from "./helper/job/jobWhatsappBot.js";
import { BullAdapter } from '@bull-board/api/bullAdapter.js';
import basicAuthMiddleware from "./middleware/Queue.js";

dotenv.config();

const app = express();
app.set('trust proxy', 1);

const limiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 5 menit
  max: 500,
  message: 'Terlalu banyak permintaan dari IP ini, coba lagi nanti.',
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(limiter);
const server = createServer(app)

SocketManager.init(server);

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

createBullBoard({
  queues: [new BullAdapter(billingQueue), new BullAdapter(SuspendMember) , new BullAdapter(WhatsappBroadcast)],
  serverAdapter,
});

app.use('/admin/queues', basicAuthMiddleware, serverAdapter.getRouter());

Sentry.init({
  dsn: process.env.DSN_SENTRY,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0,
});


app.use(Sentry.Handlers.requestHandler());
app.use(Sentry.Handlers.tracingHandler());
app.use(express.urlencoded({ limit: '50mb', extended: true }));

try {
  db.authenticate();
} catch (error) {
  console.error(error);
}

startRadiusServer();
// startAccounting();

app.use(compression());

const allowedOrigins = [
  process.env.HOST_FRONTEND,
  process.env.HOST_BACKEND_WHATSAPP,
  'capacitor://localhost',
  'http://localhost:5173',
  'http://100.125.9.103:5173',
  "http://localhost",
  "ionic://localhost",
  "chrome-extension://dmhljjnonlhapikmelaefohecogokhio"
];

app.use(
  cors({
    origin: (origin, callback) => {
      console.log(origin, 'ini origin')
      if (!origin || allowedOrigins.includes(origin) || origin === 'null') {
        callback(null, true);
      } else {
        callback(new Error("CORS not allowed for this origin"));
      }
    },
    credentials: true,
  })
);

OnlineUsers.checkInactiveUsers();
setInterval(() => {
  OnlineUsers.checkInactiveUsers();
}, 60 * 1000);


app.use(cookieParser());
app.use(express.json({ limit: '50mb' }));

app.use(
  fileupload({
    useTempFiles: true,
    tempFileDir: "/tmp/",
    createParentPath: true,
  })
);

app.use(router);

server.listen(5000, () => {
  console.log("Server berjalan di http://localhost:5000");
});

