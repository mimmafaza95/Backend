import nodemailer from "nodemailer"
import dotenv from "dotenv";
import hbs from "nodemailer-express-handlebars";
import dirName from "./dirname.js";
import path from "path"
const authPath = path.join(dirName, '../view_mail');

dotenv.config();

export const transporter = (host , username, password , port , security) => {
  const mailers = nodemailer.createTransport({
    host: host,
    port: port,
    secure: security === 'tls', // true for port 465, false for other ports
    auth: {
      user: username,
      pass: password,
    },
  }); 

  mailers.use('compile', hbs({
    viewEngine: {
      extName: '.handlebars',
      partialsDir: authPath,
      defaultLayout: false
    },
    viewPath: authPath,
    extName: ".handlebars"
  }));

  return mailers
}
