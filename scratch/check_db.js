
import HistoryPayment from '../src/models/HistoryPayment.js';
import db from '../src/config/database.js';

async function check() {
  try {
    const invoiceId = 'INV-64689830652'; // From screenshot
    const history = await HistoryPayment.findOne({ where: { invoiceId } });
    if (history) {
      console.log('Invoice found:');
      console.log('adminFee:', history.adminFee);
      console.log('uniqueCode:', history.uniqueCode);
      console.log('totalAmount:', history.totalAmount);
      console.log('paymentMethod:', history.paymentMethod);
    } else {
      console.log('Invoice not found');
    }
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await db.close();
  }
}

check();
