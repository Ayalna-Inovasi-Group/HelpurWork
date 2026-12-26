#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { openSqliteDatabase } from '../lib/dbDrivers/sqlite.js';
import { seedDemoDatabase } from '../lib/demoSeed.js';

/**
 * `npm run db:seed:demo` — buat ulang **database demo** SQLite
 * (`backend/data/demo.sqlite`) berisi data dummy yang rapi.
 *
 * Keamanan:
 *  - Skrip ini HANYA menulis ke berkas `SQLITE_PATH` (default `data/demo.sqlite`).
 *  - Database MySQL live tidak pernah dibuka/diubah — tidak ada koneksi MySQL di sini.
 *  - Berkas lama dihapus lebih dulu supaya hasil seed selalu bersih.
 */

const target = config.db.sqlitePath;
const dataDir = path.join(path.resolve(import.meta.dirname, '..', '..'), 'data');

if (!target.endsWith('.sqlite')) {
  console.error(`✗ SQLITE_PATH must end with .sqlite (currently: ${target}). Aborted for safety.`);
  process.exit(1);
}
if (!path.dirname(target).startsWith(dataDir)) {
  console.warn(`! Target is outside the backend data folder: ${target}`);
}

if (fs.existsSync(target)) {
  fs.rmSync(target);
  console.log(`• Old demo file removed: ${path.relative(process.cwd(), target)}`);
}

const driver = openSqliteDatabase(target);
try {
  driver.applySchema();
  const summary = seedDemoDatabase(driver.db);

  console.log('');
  console.log('  SQLite demo database is ready');
  console.log(`  ➜  File     : ${target} (${(fs.statSync(target).size / 1024).toFixed(1)} KB)`);
  console.log(`  ➜  Users    : ${summary.users} (1 admin, 2 active users, 1 banned)`);
  console.log(`  ➜  Documents: ${summary.sessions} sessions · ${summary.messages} messages`);
  summary.documents.forEach((doc) => {
    console.log(`       – [${doc.docType.toUpperCase()}] ${doc.title} (${doc.progress}%)`);
  });
  console.log(`  ➜  AI usage : ${summary.usageLogs} rows (last 7 days)`);
  console.log(`  ➜  Guardrail: ${summary.guardrailLogs} logs · ${summary.warnings} warnings`);
  console.log('');
  console.log('  Demo accounts:');
  console.log(`    Admin : ${summary.accounts.admin.email} / ${summary.accounts.admin.password}`);
  console.log(`    User  : ${summary.accounts.user.email} / ${summary.accounts.user.password}`);
  console.log('');
} catch (err) {
  console.error(`✗ Failed to build the demo database: ${err.message}`);
  process.exitCode = 1;
} finally {
  driver.close();
}
