import dotenv from 'dotenv';
dotenv.config();
import { Sequelize, Op } from 'sequelize';

const db = new Sequelize(process.env.DATABASE_NAME, process.env.DATABASE_USERNAME, process.env.DATABASE_PASSWORD, {
    host: process.env.DATABASE_HOST,
    port: process.env.DATABASE_PORT || 3306,
    dialect: 'mysql',
    logging: false,
    dialectOptions: { connectTimeout: 15000 }
});

try {
    // 1. Device 848 detail
    const [devices] = await db.query(`
        SELECT wm.id, wm.name, wm.number, wm.deviceType, wm.userId, wm.phoneNumberId
        FROM whatsapp_module wm WHERE wm.id = 848
    `);
    console.log("=== DEVICE 848 ===");
    console.log(JSON.stringify(devices[0], null, 2));
    console.log("env.PHONE_NUMBER_ID:", "982818541578729");
    console.log("Match env?", devices[0].phoneNumberId === "982818541578729" ? "YES" : "NO");

    // 2. Cek incoming terakhir di device 848
    const [lastIncoming] = await db.query(`
        SELECT wh.from, wh.to, wh.message, wh.isIncoming, wh.createdAt
        FROM whatsapp_history wh
        WHERE wh.whatsapp_module_id = 848 AND wh.isIncoming = 1
        ORDER BY wh.createdAt DESC LIMIT 5
    `);
    console.log("\n=== LAST INCOMING TO DEVICE 848 ===");
    lastIncoming.forEach(m => {
        console.log(`from=${m.from} msg="${(m.message||'').substring(0, 60)}" date=${m.createdAt}`);
    });

    // 3. Cek SEMUA incoming dari 0895626930305 (last 24h) di SEMUA device
    const [allFromTarget] = await db.query(`
        SELECT wh.whatsapp_module_id, wh.from, wh.to, SUBSTRING(wh.message, 1, 60) as msg, wh.createdAt,
               wm.number as deviceNumber, wm.phoneNumberId
        FROM whatsapp_history wh
        JOIN whatsapp_module wm ON wh.whatsapp_module_id = wm.id
        WHERE wh.isIncoming = 1
          AND wh.from = '62895626930305'
          AND wh.createdAt >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
        ORDER BY wh.createdAt DESC
    `);
    console.log("\n=== ALL INCOMING FROM 62895626930305 (LAST 24H) ===");
    allFromTarget.forEach(m => {
        console.log(`device=${m.deviceNumber}(id=${m.whatsapp_module_id}) phoneId=${m.phoneNumberId} msg="${m.msg}" date=${m.createdAt}`);
    });

    // 4. Cek apakah device lain dengan phoneNumberId 1258010787405265 ada
    const [samePhone] = await db.query(`
        SELECT wm.id, wm.name, wm.number, wm.deviceType, wm.userId, wm.phoneNumberId
        FROM whatsapp_module wm WHERE wm.phoneNumberId = '1258010787405265'
    `);
    console.log("\n=== DEVICES WITH phoneNumberId=1258010787405265 ===");
    console.log(JSON.stringify(samePhone, null, 2));

} catch (e) {
    console.error("ERROR:", e.message);
} finally {
    await db.close();
}
