import { Sequelize, DataTypes } from 'sequelize';

const db = new Sequelize('wiku_project', 'wikuid', 'Karung$44@*/2%', {
  host: '100.65.65.45',
  dialect: 'mysql',
  port: 3306,
  logging: false,
  dialectOptions: { charset: 'utf8mb4', connectTimeout: 10000 }
});

try {
  await db.authenticate();
  console.log('✅ DB Connected');

  // Get columns first
  const [cols] = await db.query("DESCRIBE whatsapp_module");
  console.log('\n📋 Columns:');
  cols.forEach(c => console.log(`  ${c.Field} | ${c.Type} | ${c.Null === 'YES' ? 'NULL' : 'NOT NULL'}`));

  // Search for device
  const [devices] = await db.query(
    "SELECT * FROM whatsapp_module WHERE LOWER(name) LIKE '%taffnet%'"
  );

  if (devices.length === 0) {
    console.log('\n❌ Tidak ada device dengan nama "taffnet"');
    console.log('\n📋 Semua device:');
    const [allDevices] = await db.query("SELECT id, name, number, deviceType, status, isActive, userId FROM whatsapp_module ORDER BY name");
    allDevices.forEach(d => {
      console.log(`  - [${d.id}] ${d.name} | ${d.number || '-'} | ${d.deviceType} | status:${d.status} | active:${d.isActive}`);
    });
  } else {
    console.log(`\n✅ Ditemukan ${devices.length} device "CS taffnet":`);
    devices.forEach(d => {
      console.log(JSON.stringify(d, null, 2));
    });
  }

  await db.close();
} catch (err) {
  console.error('❌ Error:', err.message);
  await db.close();
}
