import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { backendRoot } from '../../config.js';

/**
 * Adapter SQLite (better-sqlite3) untuk **database demo publik**.
 *
 * Tujuan: siapa pun yang meng-clone repo bisa langsung mencoba HelpurWork tanpa
 * memasang MySQL. Berkas demo (`backend/data/demo.sqlite`) 100% terpisah dari
 * database MySQL live; adapter ini tidak pernah membuka koneksi MySQL.
 *
 * Kontrak adapter dibuat semirip `mysql2/promise` agar `lib/db.js` cukup
 * mengganti "runner" query-nya:
 *   - `query(sql, params)` → `[rows]` untuk SELECT, `[{ affectedRows, insertId }]`
 *     untuk INSERT/UPDATE/DELETE.
 *   - Parameter `Date` disimpan sebagai ISO-8601 UTC, `boolean` → 0/1.
 */

const SCHEMA_FILE = path.join(backendRoot, 'migrations', 'sqlite_demo_schema.sql');
const READ_STATEMENT = /^\s*(?:select|with|pragma|explain)\b/i;

/** Normalisasi nilai JS → tipe yang diterima better-sqlite3. */
function normalizeParams(params = []) {
  const list = Array.isArray(params) ? params : [params];
  return list.map((value) => {
    if (value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
  });
}

/**
 * Buka (atau buat) berkas SQLite dan kembalikan adapter query.
 * @param {string} filePath lokasi berkas `.sqlite`
 */
export function openSqliteDatabase(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new Database(filePath);
  // Jurnal default (DELETE) agar tidak meninggalkan berkas -wal/-shm di repo.
  db.pragma('journal_mode = DELETE');
  db.pragma('foreign_keys = ON');

  const cache = new Map();
  const prepare = (sql) => {
    const cached = cache.get(sql);
    if (cached) return cached;
    const statement = db.prepare(sql);
    cache.set(sql, statement);
    return statement;
  };

  /** Sama seperti `pool.query()` mysql2: [rows] atau [{ affectedRows, insertId }]. */
  const query = (sql, params = []) => {
    const statement = prepare(sql);
    const values = normalizeParams(params);
    if (READ_STATEMENT.test(sql)) return [statement.all(...values)];
    const info = statement.run(...values);
    return [{ affectedRows: info.changes, insertId: Number(info.lastInsertRowid) }];
  };

  /** Terapkan skema demo (idempoten — semua `CREATE ... IF NOT EXISTS`). */
  const applySchema = () => {
    if (!fs.existsSync(SCHEMA_FILE)) {
      throw new Error(`Skema SQLite tidak ditemukan: ${path.relative(backendRoot, SCHEMA_FILE)}`);
    }
    db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  };

  const tableCount = (table) => {
    const row = db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get();
    return Number(row?.total) || 0;
  };

  const info = () => {
    const version = db.prepare('SELECT sqlite_version() AS version').get()?.version || null;
    return { version, database: path.basename(filePath), file: filePath };
  };

  const close = () => {
    cache.clear();
    try {
      db.close();
    } catch {
      /* sudah tertutup */
    }
  };

  return { db, file: filePath, query, applySchema, tableCount, info, close };
}
