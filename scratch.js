import { Op } from "sequelize";
import Users from "./src/models/Users.js";

async function check() {
  const users = await Users.findAll({
    where: {
      [Op.or]: [
        { role: { [Op.like]: "%admin%" } },
        { roleName: "Sales" }
      ]
    },
    attributes: ["id", "name", "email", "role", "roleName"]
  });
  console.log(users.map(u => u.toJSON()));
  process.exit();
}

check();
