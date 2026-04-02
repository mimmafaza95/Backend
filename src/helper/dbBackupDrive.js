import fs from "fs";
import path from "path";
import { google } from "googleapis";
import { exec } from "child_process";
import { promisify } from "util";
import dotenv from "dotenv";

const execPromise = promisify(exec);
dotenv.config();

const TOKEN_PATH = path.join(process.cwd(), "token.json");
const CREDENTIALS_PATH = path.join(process.cwd(), "google_drive_auth.json");

/**
 * Load or request or authorization to derive user credentials.
 */
async function authorize() {
  if (!fs.existsSync(TOKEN_PATH)) {
    throw new Error(
      "Token file not found. Please run googleDriveAuth.js first.",
    );
  }
  const content = fs.readFileSync(CREDENTIALS_PATH);
  const credentials = JSON.parse(content);
  const { client_secret, client_id, redirect_uris } =
    credentials.installed || credentials.web;
  const oAuth2Client = new google.auth.OAuth2(
    client_id,
    client_secret,
    redirect_uris[0],
  );

  const token = fs.readFileSync(TOKEN_PATH);
  oAuth2Client.setCredentials(JSON.parse(token));
  return oAuth2Client;
}

/**
 * Backup Database and Upload to Google Drive
 */
export const backupAndUploadToDrive = async () => {
  try {
    const auth = await authorize();
    const drive = google.drive({ version: "v3", auth });

    const dbName = process.env.DATABASE_NAME || "wiku_project";
    const dbUser = process.env.DATABASE_USERNAME || "root";
    const dbHost = process.env.DATABASE_HOST || "localhost";
    const dbPort = process.env.DATABASE_PORT || "3306";
    const dbPass = process.env.DATABASE_PASSWORD
      ? `-p'${process.env.DATABASE_PASSWORD}'`
      : "";
    const mysqldumpPath = process.env.BACKUP_PATH || "mysqldump";

    const folderName = "Backup DB Wiku";
    const fileName = `database_wiku_backup.sql`;
    const filePath = path.join(process.cwd(), fileName);

    const mysqlPath = mysqldumpPath.replace("mysqldump", "mysql");
    const ignoredTables = [
      "member_bandwidth_log",
      "member_bandwidth_log_daily",
      "member_bandwidth_log_monthly",
      "member_bandwidth_usage",
      "log_activity",
      "radius_auth_log"
    ];

    console.log(`[Backup] Fetching table list for ${dbName}...`);
    const getTablesCmd = `"${mysqlPath}" -h ${dbHost} -P ${dbPort} -u ${dbUser} ${dbPass} -N -e "SHOW TABLES FROM ${dbName}"`;
    const { stdout: tablesStdout } = await execPromise(getTablesCmd);
    const tables = tablesStdout
      .split("\n")
      .map((t) => t.trim())
      .filter((t) => t && !ignoredTables.includes(t));

    console.log(`[Backup] Starting backup for ${tables.length} tables...`);

    // Initialize/Clear local backup file
    fs.writeFileSync(
      filePath,
      `-- Wiku Database Backup\n-- Date: ${new Date().toISOString()}\n\nSET FOREIGN_KEY_CHECKS=0;\n\n`,
    );

    // Backup each table one by one with a small delay
    for (const table of tables) {
      console.log(`[Backup] Dumping table: ${table}...`);
      // Added --single-transaction and --quick to prevent locking and reduce memory usage
      const tableDumpCmd = `"${mysqldumpPath}" -h ${dbHost} -P ${dbPort} -u ${dbUser} ${dbPass} --single-transaction --quick --skip-lock-tables ${dbName} ${table} >> "${filePath}"`;
      await execPromise(tableDumpCmd);

      // Jeda 1 detik agar database tidak terbebani secara terus menerus
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    // Add footer to re-enable FK checks
    fs.appendFileSync(filePath, "\nSET FOREIGN_KEY_CHECKS=1;\n");

    console.log(`[Backup] Searching for folder: ${folderName}`);

    // 1. Cari atau buat folder "Backup DB Wiku"
    let folderId;
    const folderList = await drive.files.list({
      q: `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "files(id)",
    });

    if (folderList.data.files.length > 0) {
      folderId = folderList.data.files[0].id;
      console.log(`[Backup] Folder found. ID: ${folderId}`);
    } else {
      console.log(`[Backup] Folder not found. Creating new folder...`);
      const folderMetadata = {
        name: folderName,
        mimeType: "application/vnd.google-apps.folder",
      };
      const folderResponse = await drive.files.create({
        requestBody: folderMetadata,
        fields: "id",
      });
      folderId = folderResponse.data.id;
      console.log(`[Backup] Folder created. ID: ${folderId}`);
    }

    console.log(`[Backup] Checking for existing backup file in folder...`);

    // 2. Cari apakah file dengan nama tersebut sudah ada di DALAM folder tersebut
    const listResponse = await drive.files.list({
      q: `name = '${fileName}' and '${folderId}' in parents and trashed = false`,
      fields: "files(id, name)",
      spaces: "drive",
    });

    const existingFile = listResponse.data.files[0];
    let response;

    const media = {
      mimeType: "application/sql",
      body: fs.createReadStream(filePath),
      resumable: true,
    };

    if (existingFile) {
      // 3. Jika ada, lakukan Update (Menimpa)
      console.log(
        `[Backup] Existing file found (ID: ${existingFile.id}). Overwriting...`,
      );
      response = await drive.files.update({
        fileId: existingFile.id,
        requestBody: {},
        media: media,
        fields: "id",
      });
    } else {
      // 4. Jika tidak ada, buat baru di dalam folder
      console.log(
        `[Backup] No existing file found. Creating new file in folder...`,
      );
      const fileMetadata = {
        name: fileName,
        parents: [folderId],
      };
      response = await drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: "id",
      });
    }

    console.log(
      `[Backup] File synced successfully. File ID: ${response.data.id}`,
    );

    // Hapus file lokal setelah upload
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      console.log(`[Backup] Local file ${fileName} deleted.`);
    }

    return response.data.id;
  } catch (error) {
    if (error.response && error.response.data) {
      console.error("[Backup Error Details]", JSON.stringify(error.response.data, null, 2));
    }
    console.error("[Backup Error]", error.message || error);
    throw error;
  }
};
