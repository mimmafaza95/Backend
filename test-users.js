import db from "./src/config/database.js";
import Users from "./src/models/Users.js";

async function run() {
  try {
    await db.authenticate();
    const users = await Users.findAll({
      attributes: ['id', 'name', 'role', 'latitude', 'longitude', 'lastOnline'],
      where: {
        latitude: {
          [db.Sequelize.Op.not]: null
        }
      }
    });
    console.log("Users with coordinates:", JSON.stringify(users, null, 2));
  } catch (error) {
    console.error(error);
  } finally {
    process.exit();
  }
}
run();
