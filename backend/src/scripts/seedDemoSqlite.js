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
  console.error(`✗ SQLITE_PATH harus berakhiran .sqlite (sekarang: ${target}). Dibatalkan demi keamanan.`);
  process.exit(1);
}
if (!path.dirname(target).startsWith(dataDir)) {
  console.warn(`! Target berada di luar folder data backend: ${target}`);
}

if (fs.existsSync(target)) {
  fs.rmSync(target);
  console.log(`• Berkas demo lama dihapus: ${path.relative(process.cwd(), target)}`);
}

const driver = openSqliteDatabase(target);
try {
  driver.applySchema();
  const summary = seedDemoDatabase(driver.db);

  console.log('');
  console.log('  Database demo SQLite siap dipakai');
  console.log(`  ➜  Berkas   : ${target} (${(fs.statSync(target).size / 1024).toFixed(1)} KB)`);
  console.log(`  ➜  Users    : ${summary.users} (1 admin, 2 user aktif, 1 banned)`);
  console.log(`  ➜  Dokumen  : ${summary.sessions} sesi · ${summary.messages} pesan`);
  summary.documents.forEach((doc) => {
    console.log(`       – [${doc.docType.toUpperCase()}] ${doc.title} (${doc.progress}%)`);
  });
  console.log(`  ➜  Usage AI : ${summary.usageLogs} baris (7 hari terakhir)`);
  console.log(`  ➜  Guardrail: ${summary.guardrailLogs} log · ${summary.warnings} warning`);
  console.log('');
  console.log('  Akun demo:');
  console.log(`    Admin : ${summary.accounts.admin.email} / ${summary.accounts.admin.password}`);
  console.log(`    User  : ${summary.accounts.user.email} / ${summary.accounts.user.password}`);
  console.log('');
} catch (err) {
  console.error(`✗ Gagal membuat database demo: ${err.message}`);
  process.exitCode = 1;
} finally {
  driver.close();
}
