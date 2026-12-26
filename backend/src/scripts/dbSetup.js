import mysql from 'mysql2/promise';
import { config } from '../config.js';
import { closeDatabase, initDatabase, mysqlSecurityOptions } from '../lib/db.js';
import { seedDefaultAdmin } from '../lib/seedAdmin.js';

/**
 * `npm run db:setup` — siapkan database MySQL untuk HelpurWork:
 *   1) buat database (butuh DB_ADMIN_USER/DB_ADMIN_PASSWORD, default root tanpa password)
 *   2) jalankan migrasi (backend/migrations/*.sql)
 *   3) seed akun admin default dari ADMIN_EMAIL/ADMIN_PASSWORD
 */

const DB_NAME_RE = /^[A-Za-z0-9_]+$/;
const USER_RE = /^[A-Za-z0-9_.-]+$/;

async function ensureDatabase(connection) {
  if (!DB_NAME_RE.test(config.db.name)) {
    throw new Error(`Nama database tidak valid: "${config.db.name}" (hanya huruf, angka, underscore).`);
  }
  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${config.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  console.log(`[db] Database siap: ${config.db.name} (via ${config.db.adminUser}@${config.db.host}:${config.db.port})`);

  // Beri hak akses ke user aplikasi (kecuali memakai akun admin itu sendiri).
  const appUser = config.db.user;
  if (appUser && appUser !== config.db.adminUser && USER_RE.test(appUser)) {
    for (const host of ['localhost', '127.0.0.1']) {
      await connection.query(
        `CREATE USER IF NOT EXISTS '${appUser}'@'${host}' IDENTIFIED BY ?`,
        [config.db.password],
      );
      await connection.query(
        `GRANT ALL PRIVILEGES ON \`${config.db.name}\`.* TO '${appUser}'@'${host}'`,
      );
    }
    await connection.query('FLUSH PRIVILEGES');
    console.log(`[db] Hak akses ${appUser}@localhost / ${appUser}@127.0.0.1 → ${config.db.name}`);
  }
}

try {
  if (config.db.driver === 'sqlite') {
    console.log('[db] DB_DRIVER=sqlite — tidak ada MySQL yang perlu disiapkan.');
    console.log('[db] Database demo SQLite dibuat/di-reset dengan: npm run db:seed:demo');
    process.exit(0);
  }

  console.log(`[db] Menyiapkan MySQL ${config.db.host}:${config.db.port} (db: ${config.db.name})`);
  try {
    const adminConnection = await mysql.createConnection({
      host: config.db.host,
      port: config.db.port,
      user: config.db.adminUser,
      password: config.db.adminPassword,
      ...mysqlSecurityOptions,
    });
    try {
      await ensureDatabase(adminConnection);
    } finally {
      await adminConnection.end();
    }
  } catch (err) {
    console.warn(`[db] Tidak bisa menyiapkan database lewat admin '${config.db.adminUser}': ${err.message}`);
    console.warn('[db] Lanjut ke database yang sudah ada — buat manual bila belum ada:');
    console.warn(`[db]   CREATE DATABASE ${config.db.name} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`);
    console.warn(`[db]   GRANT ALL PRIVILEGES ON \`${config.db.name}\`.* TO '${config.db.user}'@'127.0.0.1';`);
  }

  await initDatabase();
  const seed = await seedDefaultAdmin();
  if (seed.seeded) console.log(`[db] Admin default dibuat: ${config.admin.email}`);
  else console.log(`[db] Seed admin: ${seed.reason || 'tidak ada perubahan'}`);
  console.log('[db] Selesai.');
} catch (err) {
  console.error(`[db] Gagal: ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
