import db from "./src/config/database.js";
import HistoryPayment from "./src/models/HistoryPayment.js";

async function check() {
    try {
        const p = await HistoryPayment.findAll({
            where: { memberId: 14558 }, // the most recent payment memberId
            limit: 5,
            order: [['createdAt', 'DESC']],
            attributes: ['id', 'monthYear', 'status', 'amount']
        });
        console.table(p.map(x => x.toJSON()));
    } catch(e) { console.error(e) }
    process.exit();
}
check();
