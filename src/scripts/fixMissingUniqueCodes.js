import db from '../config/database.js';
import HistoryPayment from '../models/HistoryPayment.js';
import VendorBilling from '../models/VendorBilling.js';
import Vendor from '../models/Vendor.js';
import { Op } from 'sequelize';

const fixMissingUniqueCodes = async () => {
  try {
    await db.authenticate();
    console.log('Database connected.');

    const billings = await VendorBilling.findAll({
      where: { isUniqueCode: true },
      attributes: ['userId'],
    });

    console.log(`Found ${billings.length} vendors with unique code enabled.`);

    let totalFixed = 0;

    for (const billing of billings) {
      const { userId } = billing;

      const vendor = await Vendor.findOne({
        where: { userId },
        attributes: ['id'],
      });

      if (!vendor) continue;

      // Invoices yang belum punya unique code
      const invoices = await HistoryPayment.findAll({
        where: {
          vendorId: vendor.id,
          status: 'PENDING',
          [Op.or]: [
            { uniqueCode: 0 },
            { uniqueCode: null },
          ],
        },
        attributes: ['id', 'totalAmount', 'adminFee'],
      });

      if (invoices.length === 0) continue;

      // Kumpulan uniqueCode yang sudah dipakai untuk vendor ini (PENDING)
      const usedCodesRaw = await HistoryPayment.findAll({
        where: {
          vendorId: vendor.id,
          status: 'PENDING',
          uniqueCode: { [Op.gt]: 0 },
        },
        attributes: ['uniqueCode'],
      });
      const usedCodes = new Set(usedCodesRaw.map(r => r.uniqueCode));

      for (const inv of invoices) {
        let code = 0;
        for (let attempt = 0; attempt < 50; attempt++) {
          const candidate = Math.floor(Math.random() * 999) + 1;
          if (!usedCodes.has(candidate)) {
            // Verifikasi langsung ke DB cegah race condition minimal
            const collision = await HistoryPayment.findOne({
              where: {
                vendorId: vendor.id,
                status: 'PENDING',
                [Op.and]: [
                  db.where(
                    db.literal('totalAmount + adminFee + uniqueCode'),
                    parseFloat(inv.totalAmount) + parseFloat(inv.adminFee || 0) + candidate
                  ),
                ],
                id: { [Op.ne]: inv.id },
              },
              attributes: ['id'],
            });
            if (!collision) {
              code = candidate;
              usedCodes.add(candidate);
              break;
            }
          }
        }

        if (code > 0) {
          await HistoryPayment.update(
            { uniqueCode: code },
            { where: { id: inv.id } },
          );
          totalFixed++;
          console.log(`  Invoice #${inv.id}: assigned uniqueCode=${code}`);
        } else {
          console.log(`  Invoice #${inv.id}: SKIP (no free code found after 50 attempts)`);
        }
      }
    }

    console.log(`\nDone! Total invoices fixed: ${totalFixed}`);
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
};

fixMissingUniqueCodes();
