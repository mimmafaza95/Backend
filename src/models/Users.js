import db from "../config/database.js";
import { DataTypes } from "sequelize";
const Users = db.define(
  "users",
  {
    name: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Nama wajib di isi",
        },
      },
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: {
        args: true,
        msg: "Email sudah terdaftar!",
      },
      validate: {
        notEmpty: {
          msg: "Email wajib di isi",
        },
        notNull: {
          msg: "Email wajib di isi",
        },
      },
    },
    password: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Password wajib di isi",
        },
      },
    },
    verifiedAt: {
      type: DataTypes.DATE,
    },
    verifyToken: {
      type: DataTypes.TEXT("long"),
    },
    accessToken: {
      type: DataTypes.TEXT("long"),
    },
    resetToken: {
      type: DataTypes.STRING,
    },
    imageProfile: {
      type: DataTypes.TEXT("long"),
    },
    roleName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    role: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Role wajib di atur",
        },
      },
    },
    isOnline: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    lastOnline: {
      type: DataTypes.DATE,
      defaultValue: new Date(),
    },
    preferences: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: {},
    },
    latitude: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    longitude: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    referralCode: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },
    referredBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

Users.belongsTo(Users, { as: "referrer", foreignKey: "referredBy", onDelete: "SET NULL", onUpdate: "CASCADE" });

export default Users;
