import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const ChartOfAccount = db.define(
  "chart_of_account",
  {
    accountNo: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: {
        notEmpty: {
          msg: "Number wajib di isi",
        },
      },
      unique: {
        args: true,
        msg: "Nomor akun sudah terdaftar!",
      },
    },
    accountName: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Nama akun wajib di isi",
        },
      },
    },
    accountType: {
      type: DataTypes.ENUM(
        "Aset",
        "Kewajiban",
        "Ekuitas",
        "Pendapatan",
        "Beban",
      ),
      validate: {
        notEmpty: {
          msg: "Tipe akun wajib di isi",
        },
      },
    },
    description: {
      type: DataTypes.TEXT("long"),
    },
  },
  {
    freezeTableName: true,
  },
);

ChartOfAccount.belongsTo(ChartOfAccount, { onDelete: "CASCADE" });
ChartOfAccount.belongsTo(Users, { onDelete: "CASCADE" });
Users.hasOne(ChartOfAccount, {
  foreignKey: "userId",
});
export default ChartOfAccount;
