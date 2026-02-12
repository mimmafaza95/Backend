import nodemailer from "nodemailer";
import dotenv from "dotenv";
import hbs from "nodemailer-express-handlebars";
import dirName from "./dirname.js";
import path from "path";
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
    host,
    password: configPassword,
    port: configPort,
    security: configSecurity,
    authType,
    refreshToken,
    email,
  } = config;
  const configUsername = config.username || config.email || username;

  let auth = {
    user: configUsername,
    pass: configPassword,
  };

  if (authType === "google") {
    auth = {
      type: "OAuth2",
      user: email,
      clientId: process.env.APP_GOOGLE_CLIENT_ID,
      clientSecret: process.env.APP_GOOGLE_CLIENT_SECRET,
      refreshToken: refreshToken,
    };
  }

  const mailOptions = {
    host: host,
    port: configPort,
    secure:
      configSecurity === "ssl" || configSecurity === "tls" || configPort == 465,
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
