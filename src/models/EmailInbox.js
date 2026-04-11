import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import VendorSmtp from "./VendorSmtp.js";

const EmailInbox = db.define(
  "email_inboxes",
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    smtpId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    uid: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: "IMAP UID of the email",
    },
    fromEmail: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    bankName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    subject: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    body: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    emailDate: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    isRead: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
  },
  {
    freezeTableName: true,
  }
);

EmailInbox.belongsTo(Users, { foreignKey: "userId", onDelete: "CASCADE" });
Users.hasMany(EmailInbox, { foreignKey: "userId" });

EmailInbox.belongsTo(VendorSmtp, { foreignKey: "smtpId", onDelete: "CASCADE" });
VendorSmtp.hasMany(EmailInbox, { foreignKey: "smtpId" });

export default EmailInbox;
