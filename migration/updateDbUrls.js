import db from '../src/config/database.js';
import { Sequelize, QueryTypes } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

const OLD_BASE_URL = 'https://storage.googleapis.com/wiku-a85ab.appspot.com/';
const NEW_BASE_URL = 'http://localhost:5001/uploads/';

const tablesToUpdate = [
  { table: 'users', columns: ['imageProfile'] },
  { table: 'member', columns: ['imageHome'] },
  { table: 'member_attachment', columns: ['imagePath'] },
  { table: 'vendor_odp', columns: ['imageOdp'] },
  { table: 'company_information', columns: ['vendorLogo', 'appLogo'] },
  { table: 'vendor', columns: ['bannerImage', 'vendorLogo'] },
  { table: 'task_attachments', columns: ['fileUrl', 'previewUrl'] },
  { table: 'vendor_app_setting', columns: ['appLogo'] },
];

const updateUrls = async () => {
  try {
    console.log('--- Database URL Migration Start ---');
    console.log(`Replacing: ${OLD_BASE_URL}`);
    console.log(`With:      ${NEW_BASE_URL}`);
    console.log('------------------------------------\n');

    for (const item of tablesToUpdate) {
      console.log(`Updating table: ${item.table}...`);
      
      for (const column of item.columns) {
        // Use REPLACE in SQL for efficient mass update
        const query = `
          UPDATE ${item.table} 
          SET ${column} = REPLACE(${column}, :oldBase, :newBase)
          WHERE ${column} LIKE :pattern
        `;

        try {
          const [result] = await db.query(query, {
            replacements: {
              oldBase: OLD_BASE_URL,
              newBase: NEW_BASE_URL,
              pattern: `${OLD_BASE_URL}%`
            },
            type: QueryTypes.UPDATE
          });

          console.log(`  - ${column}: Updated rows.`);
        } catch (colError) {
          console.warn(`  - ${column}: Could not update (maybe column doesn't exist in this env).`);
        }
      }
    }

    console.log('\n--- Database URL Migration Completed Successfully! ---');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Database Migration Failed:', error);
    process.exit(1);
  }
};

updateUrls();
