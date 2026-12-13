import pkg from "googleapis";
const { google } = pkg;
import { transporter } from "../../config/Mailer.js";
import {
  cekPackagesVendors,
  encryptData,
  decryptData,
} from "../../helper/HelperAll.js";
import VendorBilling from "../../models/VendorBilling.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import * as Sentry from "@sentry/node";

const hostBackend = process.env.HOST_BACKEND
  ? process.env.HOST_BACKEND.replace(/['"]+/g, "").replace(/\/$/, "")
  : "";
const redirectUri = process.env.GOOGLE_REDIRECT_URI
  ? process.env.GOOGLE_REDIRECT_URI.replace(/['"]+/g, "")
  : `${hostBackend}/isp/smtp/google/callback`;

const oauth2Client = new google.auth.OAuth2(
  process.env.APP_GOOGLE_CLIENT_ID,
  process.env.APP_GOOGLE_CLIENT_SECRET,
  redirectUri,
);

export const getGoogleAuthUrl = async (req, res) => {
  try {
    const scopes = [
      "https://www.googleapis.com/auth/userinfo.email",
      "https://mail.google.com/",
    ];

    const url = oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: scopes,
      include_granted_scopes: true,
      prompt: "consent",
      state: req.userId.toString(),
    });

    console.log("Generated Google Auth URL:", url);

    return res.json({
      success: true,
      url: url,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const googleCallback = async (req, res) => {
  const { code, state } = req.query;
  const userId = state;

  try {
    if (!code) {
      console.error("Google SMTP callback: code kosong", req.query);
      return res.send(`
            <script>
                window.opener.postMessage({ type: 'GOOGLE_SMTP_FAILED', message: 'Kode otorisasi tidak ditemukan. Coba login ulang.' }, '*');
                window.close();
            </script>
        `);
    }

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
    const userinfo = await oauth2.userinfo.get();

    const email = userinfo.data.email;
    console.log("Google SMTP callback OK:", { userId, email });

    // Save to DB
    const cekSmtp = await VendorSmtp.findOne({
      where: {
        userId: userId,
        email: email,
        authType: "google",
      },
    });

    const encryptedAccessToken = tokens.access_token
      ? encryptData(tokens.access_token)
      : null;
    const encryptedRefreshToken = tokens.refresh_token
      ? encryptData(tokens.refresh_token)
      : null;

    if (cekSmtp) {
      await cekSmtp.update({
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken || cekSmtp.refreshToken,
        expiryDate: tokens.expiry_date,
      });
    } else {
      await VendorSmtp.create({
        userId: Number(userId),
        name: `Google - ${email}`,
        email: email,
        username: encryptData(email),
        password: encryptData("google-oauth"),
        host: encryptData("smtp.gmail.com"),
        port: encryptData("587"),
        security: "tls",
        authType: "google",
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken,
        expiryDate: tokens.expiry_date,
        isDefault: false,
      });
    }

    // Redirect back to frontend
    return res.send(`
            <script>
                window.opener.postMessage({ type: 'GOOGLE_SMTP_SUCCESS' }, '*');
                window.close();
            </script>
        `);
  } catch (error) {
    console.error("Google SMTP callback error:", error?.response?.data || error);
    const msg = String(error?.response?.data?.error_description || error?.message || error).replace(/['"\\]/g, "");
    return res.send(`
            <script>
                window.opener.postMessage({ type: 'GOOGLE_SMTP_FAILED', message: '${msg}' }, '*');
                window.close();
            </script>
        `);
  }
};

export const getSmtpConfig = async (req, res) => {
  try {
    const { field } = req.query;
    let whereCondition = {
      where: {
        userId: req.userId,
      },
      order: [["createdAt", "DESC"]],
    };

    if (field) {
      whereCondition["attributes"] = field.split(",");
    }

    const smtp = await VendorSmtp.findAll(whereCondition);

    const decryptedSmtp = smtp.map((item) => {
      const data = item.toJSON();
      data.host = decryptData(data.host);
      data.port = decryptData(data.port);
      data.username = decryptData(data.username);
      data.password = decryptData(data.password);
      data.imapHost = data.imapHost ? decryptData(data.imapHost) : '';
      data.imapPort = data.imapPort ? decryptData(data.imapPort) : '';
      data.imapSecurity = data.imapSecurity || '';
      data.isMutationActive = data.isMutationActive ? true : false;
      return data;
    });

    return res.json({
      success: true,
      data: decryptedSmtp,
      message: "Success get data",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      succes: false,
      message: error.toString(),
    });
  }
};

export const createSmtp = async (req, res) => {
  const { name, host, email, password, port, security, isDefault, isMutationActive, imapHost, imapPort, imapSecurity } = req.body;
  try {
    const cekPermission = await cekPackagesVendors({
      userId: req.userId,
      name: "smtp_cerate",
    });

    if (!cekPermission.success) {
      return res.json({
        success: cekPermission.success,
        message: cekPermission.message,
      });
    }
    const createSmtp = await VendorSmtp.create({
      name: name,
      host: encryptData(host),
      port: encryptData(port),
      email: email,
      username: email,
      security: security,
      password: encryptData(password),
      isDefault: isDefault,
      isMutationActive: isMutationActive,
      imapHost: imapHost ? encryptData(imapHost) : null,
      imapPort: imapPort ? encryptData(imapPort) : null,
      imapSecurity: imapSecurity || null,
      userId: req.userId,
    });

    if (isDefault) {
      await VendorBilling.update(
        {
          vendorSmtpId: createSmtp.id,
        },
        {
          where: {
            userId: req.userId,
          },
        },
      );
    }

    return res.status(201).json({
      success: true,
      message: "Successfully created",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const updateSmtp = async (req, res) => {
  const { name, host, email, password, port, security, isDefault, isMutationActive, imapHost, imapPort, imapSecurity } = req.body;
  const smtpId = req.params.id;
  try {
    await VendorSmtp.build({ name, port, host, email, password }).validate();

    await VendorSmtp.update(
      {
        name: name,
        port: encryptData(port),
        host: encryptData(host),
        security: security,
        email: email,
        password: encryptData(password),
        isDefault: isDefault || false,
        isMutationActive: isMutationActive || false,
        imapHost: imapHost ? encryptData(imapHost) : null,
        imapPort: imapPort ? encryptData(imapPort) : null,
        imapSecurity: imapSecurity || null,
      },
      {
        where: {
          id: smtpId,
        },
      },
    );

    return res.status(201).json({
      success: true,
      message: "SMTP berhasil di ubah",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const deleteSmtp = async (req, res) => {
  try {
    const idSmtp = req.params.id;
    await VendorSmtp.destroy({
      where: {
        id: Number(idSmtp),
      },
    });

    return res.json({
      success: true,
      message: "Data berhasil di hapus",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const testSendEmail = async (req, res) => {
  const { id } = req.params;
  const { targetEmail } = req.body;

  try {
    const smtp = await VendorSmtp.findOne({
      where: {
        id: id,
        userId: req.userId,
      },
    });

    if (!smtp) {
      return res.status(404).json({
        success: false,
        message: "SMTP Configuration not found",
      });
    }

    const mailer = transporter({
      host: smtp.host,
      port: smtp.port,
      username: smtp.username,
      password: smtp.password,
      security: smtp.security,
      authType: smtp.authType,
      accessToken: smtp.accessToken,
      refreshToken: smtp.refreshToken,
      email: smtp.email,
    });

    const mailOptions = {
      from: `ISP Test <${smtp.email || process.env.FROM_MAIL}>`,
      to: targetEmail || smtp.email,
      subject: "Test Koneksi SMTP",
      html: `
        <div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
          <h2 style="color: #4CAF50;">Koneksi SMTP Berhasil!</h2>
          <p>Halo,</p>
          <p>Ini adalah email percobaan untuk memastikan konfigurasi SMTP Anda di <b>aplikasi ini</b> sudah berjalan dengan baik.</p>
          <hr style="border: none; border-top: 1px solid #eee;">
          <p style="font-size: 12px; color: #888;">Email ini dikirim secara otomatis oleh sistem.</p>
        </div>
      `,
    };

    console.log("SMTP Test sendMail:", {
      smtpId: id,
      from: smtp.email,
      to: targetEmail || smtp.email,
      host: smtp.host ? "encrypted" : null,
      authType: smtp.authType,
    });

    const info = await mailer.sendMail(mailOptions);
    console.log("SMTP Test result:", {
      messageId: info.messageId,
      response: info.response,
      accepted: info.accepted,
      rejected: info.rejected,
    });

    return res.json({
      success: true,
      message: "Email percobaan berhasil dikirim!",
      detail: info.response || info.messageId,
    });
  } catch (error) {
    console.error("SMTP Test Error:", error);
    return res.status(400).json({
      success: false,
      message: `Gagal mengirim email: ${error.message || error.toString()}`,
    });
  }
};
