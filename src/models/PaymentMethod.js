import db from "../config/database.js";
import { DataTypes } from "sequelize";

const PaymentMethod = db.define('payment_method',{
    name: {
        type: DataTypes.STRING,
        allowNull: true
      },
      paymentMethod: {
        type: DataTypes.STRING,
        allowNull: true
      },
      logo: {
        type: DataTypes.STRING,
        allowNull: true
      },
      description: {
        type: DataTypes.TEXT('long'),
        allowNull: true
      },
      tooltip: {
        type: DataTypes.STRING,
        allowNull: true
      },
      labelKey1: {
        type: DataTypes.STRING,
        allowNull: true
      },
      labelKey2: {
        type: DataTypes.STRING,
        allowNull: true
      },
      isActive : {
        type : DataTypes.BOOLEAN,
        allowNull: false
      },
},{
    freezeTableName: true
})

export default PaymentMethod;