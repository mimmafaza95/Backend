import db from "./src/config/database.js";
import HistoryPayment from "./src/models/HistoryPayment.js";

async function check() {
    try {
        const p = await HistoryPayment.findOne({
            order: [['createdAt', 'DESC']],
            attributes: ['id', 'invoiceId', 'memberId', 'referencePayment', 'status', 'amount']
        });
        console.log("Most recent payment:", p ? p.toJSON() : "none");
        
        const withRef = await HistoryPayment.findOne({
            where: {
                referencePayment: {
                    [db.Sequelize.Op.not]: null
                }
            },
            order: [['createdAt', 'DESC']],
            attributes: ['id', 'invoiceId', 'memberId', 'referencePayment', 'status', 'amount']
        });
        console.log("Most recent with ref:", withRef ? withRef.toJSON() : "none");
    } catch (e) {
        console.error(e);
    }
    process.exit();
}
check();
