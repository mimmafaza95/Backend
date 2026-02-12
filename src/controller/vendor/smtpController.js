import { google } from "googleapis";
import { cekPackagesVendors } from "../../helper/HelperAll.js";
import VendorBilling from "../../models/VendorBilling.js";
import VendorSmtp from "../../models/VendorSmtp.js";
import * as Sentry from "@sentry/node";

const hostBackend = process.env.HOST_BACKEND
  ? process.env.HOST_BACKEND.replace(/['"]+/g, "").replace(/\/$/, "")
  : "";
const redirectUri = process.env.GOOGLE_REDIRECT_URI
  ? process.env.GOOGLE_REDIRECT_URI.replace(/['"]+/g, "")
  : `${hostBackend}/vendor/smtp/google/callback`;

const oauth2Client = new google.auth.OAuth2(
  process.env.APP_GOOGLE_CLIENT_ID,
  process.env.APP_GOOGLE_CLIENT_SECRET,
  redirectUri,
);

export const getGoogleAuthUrl = async (req, res) => {
  try {
    const scopes = [
      "https://www.googleapis.com/auth/userinfo.email",
      "https://www.googleapis.com/auth/gmail.send",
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
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
    const userinfo = await oauth2.userinfo.get();

    const email = userinfo.data.email;

    // Save to DB
    const cekSmtp = await VendorSmtp.findOne({
      where: {
        userId: userId,
        email: email,
        authType: "google",
      },
    });

    if (cekSmtp) {
      await cekSmtp.update({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || cekSmtp.refreshToken,
        expiryDate: tokens.expiry_date,
      });
    } else {
      await VendorSmtp.create({
        userId: userId,
        name: `Google - ${email}`,
        email: email,
        username: email,
        authType: "google",
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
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
    console.error(error);
    return res.send(`
            <script>
                window.opener.postMessage({ type: 'GOOGLE_SMTP_FAILED', message: '${error.toString()}' }, '*');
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
    return res.json({
      success: true,
      data: smtp,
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
  const { name, host, email, password, port, security, isDefault } = req.body;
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
      host: host,
      port: port,
      email: email,
      security: security,
      password: password,
      isDefault: isDefault,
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
  const { name, host, email, password, port, security, isDefault } = req.body;
  const smtpId = req.params.id;
  try {
    await VendorSmtp.build({ name, port, host, email, password }).validate();

    await VendorSmtp.update(
      {
        name: name,
        port: port,
        host: host,
        security: security,
        email: email,
        password: password,
        isDefault: false,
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
