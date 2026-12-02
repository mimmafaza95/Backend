import nodemailer from "nodemailer";
import dotenv from "dotenv";
import hbs from "nodemailer-express-handlebars";
import dirName from "./dirname.js";
import path from "path";
import { decryptData } from "../helper/HelperAll.js";
const authPath = path.join(dirName, "../view_mail");

dotenv.config();

export const transporter = (arg1, username, password, port, security) => {
  let config = {};
  if (typeof arg1 === "object" && arg1 !== null) {
    config = arg1;
  } else {
    config = {
      host: arg1,
      username: username,
      password: password,
      port: port,
      security: security,
      authType: "manual",
    };
  }

  const {
    host: rawHost,
    password: rawPassword,
    port: rawPort,
    security: configSecurity,
    authType,
    refreshToken: rawRefreshToken,
    accessToken: rawAccessToken,
    email,
  } = config;

  const host = decryptData(rawHost);
  const configPassword = decryptData(rawPassword);
  const configPort = decryptData(rawPort);
  const configUsername = decryptData(
    config.username || config.email || username,
  );
  const refreshToken = decryptData(rawRefreshToken);
  const accessToken = decryptData(rawAccessToken);

  let auth = {
    user: configUsername,
    pass: configPassword,
  };

  if (authType === "google") {
    const cleanClientId = process.env.APP_GOOGLE_CLIENT_ID?.replace(
      /['"]+/g,
      "",
    );
    const cleanClientSecret = process.env.APP_GOOGLE_CLIENT_SECRET?.replace(
      /['"]+/g,
      "",
    );

    console.log("OAuth2 Debug:", {
      user: email,
      clientIdLength: cleanClientId?.length,
      clientSecretLength: cleanClientSecret?.length,
      refreshTokenLength: refreshToken?.length,
      hasRefreshToken: !!refreshToken,
    });

    auth = {
      type: "OAuth2",
      user: email,
      clientId: cleanClientId,
      clientSecret: cleanClientSecret,
      refreshToken: refreshToken,
    };
  }

  const mailOptions = {
    host: host,
    port: configPort,
    secure: configPort == 465 || configSecurity === "ssl",
    auth: auth,
  };

  if (authType === "google") {
    delete mailOptions.host;
    delete mailOptions.port;
    delete mailOptions.secure;
    mailOptions.service = "gmail";
  }

  const mailers = nodemailer.createTransport(mailOptions);

  mailers.use(
    "compile",
    hbs({
      viewEngine: {
        extName: ".handlebars",
        partialsDir: authPath,
        defaultLayout: false,
      },
      viewPath: authPath,
      extName: ".handlebars",
    }),
  );

  return mailers;
};
