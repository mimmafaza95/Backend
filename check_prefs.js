import Users from './src/models/Users.js';

async function check() {
  try {
    const users = await Users.findAll({
      limit: 5,
      attributes: ['id', 'name', 'preferences']
    });
    console.log(JSON.stringify(users, null, 2));
    process.exit(0);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

check();
