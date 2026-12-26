import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { backendRoot, config } from '../config.js';

/**
 * Lapisan database SQL HelpurWork.
 *
 * Dua driver didukung (dipilih lewat `DB_DRIVER`):
 *  - `mysql`  → MySQL 8+/9 lewat `mysql2/promise` (environment live, default).
 *  - `sqlite` → berkas demo publik `backend/data/demo.sqlite` (better-sqlite3),
 *               terisi data dummy dan 100% terpisah dari MySQL live.
 *
 * Semua fungsi di file ini async dan memakai satu "runner" query (`query()`)
 * sehingga SQL aplikasi tetap sama untuk kedua driver. Waktu disimpan sebagai
 * ISO-8601 UTC agar kontrak API tidak berubah. Tabel:
 *   users · chat_sessions · chat_messages · user_warnings · ai_usage_logs ·
 *   guardrail_logs
 */

export const isSqlite = config.db.driver === 'sqlite';

/** Opsi koneksi keamanan MySQL (TLS atau izin public key caching_sha2_password). */
export const mysqlSecurityOptions = config.db.ssl
  ? { ssl: { rejectUnauthorized: false } }
  : { allowPublicKeyRetrieval: true };

/** Pool MySQL — hanya dibuat saat `DB_DRIVER=mysql`. */
export const pool = isSqlite
  ? null
  : mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    timezone: 'Z',
    charset: 'utf8mb4_0900_ai_ci',
    supportBigNumbers: true,
    bigNumberStrings: false,
    ...mysqlSecurityOptions,
  });

/**
 * Adapter SQLite (demo). Modul better-sqlite3 diimpor dinamis supaya
 * environment MySQL live tidak bergantung pada modul native tersebut.
 */
const sqlite = isSqlite
  ? await import('./dbDrivers/sqlite.js').then((mod) => mod.openSqliteDatabase(config.db.sqlitePath))
  : null;

/**
 * Runner query tunggal: `[rows]` untuk SELECT, `[{ affectedRows, insertId }]`
 * untuk tulis. `pool` mysql2 dan adapter SQLite memakai kontrak yang sama.
 */
async function query(sql, params = []) {
  if (sqlite) return sqlite.query(sql, params);
  return pool.query(sql, params);
}

/** Ekspresi SQL tanggal (YYYY-MM-DD) sesuai driver aktif. */
const dayExpression = (column) => (isSqlite
  ? `strftime('%Y-%m-%d', ${column})`
  : `DATE_FORMAT(${column}, '%Y-%m-%d')`);

/** Label driver untuk log & dashboard admin. */
export function databaseLabel() {
  if (isSqlite) return { engine: 'SQLite', target: config.db.sqlitePath };
  return { engine: 'MySQL', target: `mysql://${config.db.user}@${config.db.host}:${config.db.port}/${config.db.name}` };
}


const nowIso = () => new Date().toISOString();
const toDate = (value = new Date()) => (value instanceof Date ? value : new Date(value));
const iso = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const num = (value) => Number(value) || 0;

/**
 * Jalankan berkas migrasi SQL (backend/migrations/*.sql) yang belum tercatat
 * di tabel `schema_migrations`. DDL MySQL melakukan commit implisit, jadi
 * tiap berkas dijalankan lewat koneksi `multipleStatements` lalu dicatat.
 */
async function runMigrations(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       VARCHAR(191) NOT NULL,
      applied_at DATETIME(3)  NOT NULL,
      PRIMARY KEY (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);

  const dir = path.resolve(backendRoot, 'migrations');
  if (!fs.existsSync(dir)) return;

  const [rows] = await connection.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((row) => row.name));
  // `sqlite_demo_schema.sql` khusus driver SQLite (mode demo) — jangan dijalankan di MySQL.
  const files = fs.readdirSync(dir)
    .filter((file) => file.endsWith('.sql') && !file.startsWith('sqlite_'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    try {
      await connection.query(sql);
      await connection.query('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)', [file, toDate()]);
      console.log(`[db] Migrasi diterapkan: ${file}`);
    } catch (err) {
      throw new Error(`Migrasi ${file} gagal: ${err.message}`);
    }
  }
}

/** Cek koneksi + jalankan migrasi; dipanggil sekali saat server start. */
export async function initDatabase() {
  if (sqlite) {
    // Mode demo: terapkan skema SQLite (idempoten) lalu seed data dummy bila kosong.
    sqlite.applySchema();
    if (sqlite.tableCount('users') === 0) {
      const { seedDemoDatabase } = await import('./demoSeed.js');
      const summary = seedDemoDatabase(sqlite.db);
      console.log(`[db] Database demo SQLite kosong — data dummy dibuat (${summary.users} user, ${summary.sessions} dokumen).`);
    }
    return;
  }

  await query('SELECT 1');
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    multipleStatements: true,
    timezone: 'Z',
    ...mysqlSecurityOptions,
  });
  try {
    await runMigrations(connection);
  } finally {
    await connection.end();
  }
}

export async function closeDatabase() {
  if (sqlite) {
    sqlite.close();
    return;
  }
  try {
    await pool.end();
  } catch {
    /* sudah tertutup */
  }
}

/* ------------------------------------------------------------------ *
 * Users
 * ------------------------------------------------------------------ */

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'user',
    status: row.status || 'active',
    ban_reason: row.ban_reason || null,
    banned_at: iso(row.banned_at),
    created_at: iso(row.created_at),
  };
}

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    password_hash: row.password_hash,
    role: row.role || 'user',
    status: row.status || 'active',
    ban_reason: row.ban_reason || null,
    banned_at: iso(row.banned_at),
    created_at: iso(row.created_at),
  };
}

export async function createUser({ name, email, passwordHash, role = 'user' }) {
  const row = {
    id: crypto.randomUUID(),
    name,
    email,
    password_hash: passwordHash,
    role: role === 'admin' ? 'admin' : 'user',
    status: 'active',
    ban_reason: null,
    banned_at: null,
    created_at: nowIso(),
  };
  await query(
    `INSERT INTO users (id, name, email, password_hash, role, status, ban_reason, banned_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.name,
      row.email,
      row.password_hash,
      row.role,
      row.status,
      row.ban_reason,
      null,
      toDate(row.created_at),
    ],
  );
  return row;
}

export async function findUserByEmail(email) {
  const [rows] = await query('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
  return rows.length ? mapUserRow(rows[0]) : null;
}

export async function findUserById(id) {
  const [rows] = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
  return rows.length ? mapUserRow(rows[0]) : null;
}

export async function updateUserRow(id, patch = {}) {
  const fields = [];
  const values = [];

  if (patch.name !== undefined) {
    fields.push('name = ?');
    values.push(String(patch.name));
  }
  if (patch.email !== undefined) {
    fields.push('email = ?');
    values.push(String(patch.email));
  }
  if (patch.role !== undefined) {
    fields.push('role = ?');
    values.push(patch.role === 'admin' ? 'admin' : 'user');
  }
  if (patch.passwordHash !== undefined) {
    fields.push('password_hash = ?');
    values.push(String(patch.passwordHash));
  }
  if (!fields.length) return findUserById(id);

  values.push(id);
  await query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
  return findUserById(id);
}

export async function deleteUser(id) {
  const [result] = await query('DELETE FROM users WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

export async function setUserBan(id, reason) {
  await query(
    `UPDATE users SET status = 'banned', ban_reason = ?, banned_at = ? WHERE id = ?`,
    [reason || null, toDate(), id],
  );
  return findUserById(id);
}

export async function clearUserBan(id) {
  await query(
    `UPDATE users SET status = 'active', ban_reason = NULL, banned_at = NULL WHERE id = ?`,
    [id],
  );
  return findUserById(id);
}

export async function countAdmins() {
  const [[row]] = await query(`SELECT COUNT(*) AS total FROM users WHERE role = 'admin'`);
  return num(row.total);
}

export async function countAdminsExcept(id) {
  const [[row]] = await query(
    `SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND id <> ?`,
    [id],
  );
  return num(row.total);
}

function mapAdminUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'user',
    status: row.status || 'active',
    ban_reason: row.ban_reason || null,
    banned_at: iso(row.banned_at),
    created_at: iso(row.created_at),
    document_count: num(row.document_count),
    total_tokens: num(row.total_tokens),
    warnings_total: num(row.warnings_total),
    active_warnings: num(row.active_warnings),
  };
}

const ADMIN_USER_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.status, u.ban_reason, u.banned_at, u.created_at,
         (SELECT COUNT(*) FROM chat_sessions s WHERE s.user_id = u.id) AS document_count,
         (SELECT COALESCE(SUM(l.total_tokens), 0) FROM ai_usage_logs l WHERE l.user_id = u.id) AS total_tokens,
         (SELECT COUNT(*) FROM user_warnings w WHERE w.user_id = u.id) AS warnings_total,
         (SELECT COUNT(*) FROM user_warnings w WHERE w.user_id = u.id AND w.is_read = 0) AS active_warnings
    FROM users u
`;

/** Daftar user untuk dashboard admin (search + filter role/status + pagination). */
export async function listUsers({ search = '', role = '', status = '', limit = 10, offset = 0 } = {}) {
  const where = [];
  const params = [];

  if (search) {
    where.push('(u.name LIKE ? OR u.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (role === 'admin' || role === 'user') {
    where.push('u.role = ?');
    params.push(role);
  }
  if (status === 'active' || status === 'banned') {
    where.push('u.status = ?');
    params.push(status);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 10));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const [rows] = await query(
    `${ADMIN_USER_SELECT} ${clause} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
    [...params, safeLimit, safeOffset],
  );
  const [[countRow]] = await query(
    `SELECT COUNT(*) AS total FROM users u ${clause}`,
    params,
  );

  return { users: rows.map(mapAdminUser), total: num(countRow.total) };
}

export async function getUserAdminRow(id) {
  const [rows] = await query(`${ADMIN_USER_SELECT} WHERE u.id = ? LIMIT 1`, [id]);
  return rows.length ? mapAdminUser(rows[0]) : null;
}

/* ------------------------------------------------------------------ *
 * User warnings
 * ------------------------------------------------------------------ */

function mapWarning(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    admin_id: row.admin_id,
    admin_name: row.admin_name || null,
    message: row.message,
    is_read: Boolean(row.is_read),
    created_at: iso(row.created_at),
  };
}

const WARNING_SELECT = `
  SELECT w.id, w.user_id, w.admin_id, w.message, w.is_read, w.created_at,
         a.name AS admin_name
    FROM user_warnings w
    LEFT JOIN users a ON a.id = w.admin_id
`;

export async function createWarning({ userId, adminId, message }) {
  const row = {
    id: crypto.randomUUID(),
    user_id: userId,
    admin_id: adminId || null,
    message: String(message),
    is_read: 0,
    created_at: nowIso(),
  };
  await query(
    'INSERT INTO user_warnings (id, user_id, admin_id, message, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [row.id, row.user_id, row.admin_id, row.message, row.is_read, toDate(row.created_at)],
  );
  return row;
}

export async function listWarnings(userId, { unreadOnly = false } = {}) {
  const filter = unreadOnly ? 'AND w.is_read = 0' : '';
  const [rows] = await query(
    `${WARNING_SELECT} WHERE w.user_id = ? ${filter} ORDER BY w.created_at DESC, w.id DESC`,
    [userId],
  );
  return rows.map(mapWarning);
}

export async function getWarningForUser(id, userId) {
  const [rows] = await query(
    `${WARNING_SELECT} WHERE w.id = ? AND w.user_id = ? LIMIT 1`,
    [id, userId],
  );
  return rows.length ? mapWarning(rows[0]) : null;
}

export async function markWarningRead(id, userId) {
  const [result] = await query(
    'UPDATE user_warnings SET is_read = 1 WHERE id = ? AND user_id = ?',
    [id, userId],
  );
  return result.affectedRows > 0;
}

export async function countUnreadWarnings(userId) {
  const [[row]] = await query(
    'SELECT COUNT(*) AS total FROM user_warnings WHERE user_id = ? AND is_read = 0',
    [userId],
  );
  return num(row.total);
}

/* ------------------------------------------------------------------ *
 * AI usage logs
 * ------------------------------------------------------------------ */

export async function addAiUsage({
  userId = null,
  sessionId = null,
  model = 'unknown',
  promptTokens = 0,
  completionTokens = 0,
  totalTokens = 0,
  responseTimeMs = 0,
}) {
  const prompt = Math.max(0, Math.round(Number(promptTokens) || 0));
  const completion = Math.max(0, Math.round(Number(completionTokens) || 0));
  const total = Math.max(0, Math.round(Number(totalTokens) || prompt + completion));
  const row = {
    id: crypto.randomUUID(),
    user_id: userId || null,
    session_id: sessionId || null,
    model: String(model || 'unknown').slice(0, 120),
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: total,
    response_time_ms: Math.max(0, Math.round(Number(responseTimeMs) || 0)),
    created_at: nowIso(),
  };
  await query(
    `INSERT INTO ai_usage_logs
      (id, user_id, session_id, model, prompt_tokens, completion_tokens, total_tokens, response_time_ms, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.user_id,
      row.session_id,
      row.model,
      row.prompt_tokens,
      row.completion_tokens,
      row.total_tokens,
      row.response_time_ms,
      toDate(row.created_at),
    ],
  );
  return row;
}

/* ------------------------------------------------------------------ *
 * Guardrail logs
 * ------------------------------------------------------------------ */

const VIOLATION_SET = new Set(['out_of_topic', 'unsafe_command', 'prompt_injection']);

function mapGuardrailLog(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    user_name: row.user_name || null,
    user_email: row.user_email || null,
    session_id: row.session_id,
    violation_type: row.violation_type,
    user_prompt: row.user_prompt,
    ai_refusal_message: row.ai_refusal_message,
    layer: row.layer || 'prefilter',
    created_at: iso(row.created_at),
  };
}

/** Catat satu pelanggaran guardrail (dipanggil otomatis oleh route chat). */
export async function addGuardrailLog({
  userId = null,
  sessionId = null,
  violationType = 'out_of_topic',
  userPrompt = '',
  aiRefusalMessage = '',
  layer = 'prefilter',
}) {
  const type = VIOLATION_SET.has(violationType) ? violationType : 'out_of_topic';
  const row = {
    id: crypto.randomUUID(),
    user_id: userId || null,
    session_id: sessionId || null,
    violation_type: type,
    user_prompt: String(userPrompt || '').slice(0, 4000),
    ai_refusal_message: String(aiRefusalMessage || '').slice(0, 4000),
    layer: layer === 'llm' ? 'llm' : 'prefilter',
    created_at: nowIso(),
  };
  await query(
    `INSERT INTO guardrail_logs
       (id, user_id, session_id, violation_type, user_prompt, ai_refusal_message, layer, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.user_id,
      row.session_id,
      row.violation_type,
      row.user_prompt,
      row.ai_refusal_message,
      row.layer,
      toDate(row.created_at),
    ],
  );
  return mapGuardrailLog(row);
}

/** Daftar log guardrail untuk dashboard admin (search user/prompt + filter jenis + pagination). */
export async function listGuardrailLogs({ search = '', violationType = '', limit = 10, offset = 0 } = {}) {
  const where = [];
  const params = [];

  if (search) {
    where.push('(u.name LIKE ? OR u.email LIKE ? OR g.user_prompt LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (VIOLATION_SET.has(violationType)) {
    where.push('g.violation_type = ?');
    params.push(violationType);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 10));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const [rows] = await query(
    `SELECT g.id, g.user_id, g.session_id, g.violation_type, g.user_prompt, g.ai_refusal_message,
            g.layer, g.created_at, u.name AS user_name, u.email AS user_email
       FROM guardrail_logs g
       LEFT JOIN users u ON u.id = g.user_id
       ${clause}
      ORDER BY g.created_at DESC, g.id DESC
      LIMIT ? OFFSET ?`,
    [...params, safeLimit, safeOffset],
  );
  const [[countRow]] = await query(
    `SELECT COUNT(*) AS total FROM guardrail_logs g LEFT JOIN users u ON u.id = g.user_id ${clause}`,
    params,
  );

  return { logs: rows.map(mapGuardrailLog), total: num(countRow.total) };
}

/** Ringkasan jumlah pelanggaran per jenis untuk chip filter di dashboard admin. */
export async function guardrailViolationCounts() {
  const [rows] = await query(
    'SELECT violation_type, COUNT(*) AS total FROM guardrail_logs GROUP BY violation_type',
  );
  const counts = { out_of_topic: 0, unsafe_command: 0, prompt_injection: 0, total: 0 };
  for (const row of rows) {
    const total = num(row.total);
    if (row.violation_type in counts) counts[row.violation_type] = total;
    counts.total += total;
  }
  return counts;
}

/* ------------------------------------------------------------------ *
 * Chat sessions
 * ------------------------------------------------------------------ */

function parseJson(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try {
    const value = JSON.parse(raw ?? '');
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

/** Baris DB -> objek sesi lengkap (JSON sudah di-parse, tanggal ISO). */
export function hydrateSession(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    skill_id: row.skill_id,
    title: row.title,
    checklist_json: parseJson(row.checklist_json, []),
    document_json: parseJson(row.document_json, {}),
    progress_percent: num(row.progress_percent),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

export async function createSessionRow({ userId, skillId, title, checklist, document, progressPercent = 0 }) {
  const at = nowIso();
  const row = {
    id: crypto.randomUUID(),
    user_id: userId,
    skill_id: skillId,
    title,
    checklist_json: JSON.stringify(Array.isArray(checklist) ? checklist : []),
    document_json: JSON.stringify(document || {}),
    progress_percent: Math.round(progressPercent),
    created_at: at,
    updated_at: at,
  };
  await query(
    `INSERT INTO chat_sessions
      (id, user_id, skill_id, title, checklist_json, document_json, progress_percent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.user_id,
      row.skill_id,
      row.title,
      row.checklist_json,
      row.document_json,
      row.progress_percent,
      toDate(row.created_at),
      toDate(row.updated_at),
    ],
  );
  return hydrateSession(row);
}

export async function getSessionRow(id) {
  const [rows] = await query('SELECT * FROM chat_sessions WHERE id = ? LIMIT 1', [id]);
  return rows.length ? hydrateSession(rows[0]) : null;
}

export async function getSessionForUser(id, userId) {
  const [rows] = await query(
    'SELECT * FROM chat_sessions WHERE id = ? AND user_id = ? LIMIT 1',
    [id, userId],
  );
  return rows.length ? hydrateSession(rows[0]) : null;
}

export async function listSessionSummaries(userId) {
  const [rows] = await query(
    `SELECT s.id, s.skill_id, s.title, s.progress_percent, s.created_at, s.updated_at,
            (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS message_count
       FROM chat_sessions s
      WHERE s.user_id = ?
      ORDER BY s.updated_at DESC, s.created_at DESC, s.id DESC`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    skill_id: row.skill_id,
    title: row.title,
    progress_percent: num(row.progress_percent),
    message_count: num(row.message_count),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  }));
}

export async function updateSessionRow(id, patch = {}) {
  const fields = [];
  const values = [];

  if (patch.title !== undefined) {
    fields.push('title = ?');
    values.push(String(patch.title));
  }
  if (patch.checklistJson !== undefined) {
    fields.push('checklist_json = ?');
    values.push(JSON.stringify(patch.checklistJson));
  }
  if (patch.documentJson !== undefined) {
    fields.push('document_json = ?');
    values.push(JSON.stringify(patch.documentJson));
  }
  if (patch.progressPercent !== undefined) {
    fields.push('progress_percent = ?');
    values.push(Math.max(0, Math.min(100, Math.round(Number(patch.progressPercent) || 0))));
  }

  fields.push('updated_at = ?');
  values.push(toDate(patch.updatedAt || new Date()));
  values.push(id);

  await query(`UPDATE chat_sessions SET ${fields.join(', ')} WHERE id = ?`, values);
  return getSessionRow(id);
}

export async function deleteSessionForUser(id, userId) {
  const [result] = await query(
    'DELETE FROM chat_sessions WHERE id = ? AND user_id = ?',
    [id, userId],
  );
  return result.affectedRows > 0;
}

/* ------------------------------------------------------------------ *
 * Chat messages
 * ------------------------------------------------------------------ */

function mapMessage(row) {
  return {
    id: row.id,
    session_id: row.session_id,
    role: row.role,
    content: row.content,
    created_at: iso(row.created_at),
  };
}

export async function addMessage(sessionId, role, content, createdAt = nowIso()) {
  const row = {
    id: crypto.randomUUID(),
    session_id: sessionId,
    role: role === 'assistant' ? 'assistant' : 'user',
    content: String(content ?? ''),
    created_at: createdAt,
  };
  await query(
    'INSERT INTO chat_messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
    [row.id, row.session_id, row.role, row.content, toDate(row.created_at)],
  );
  return row;
}

export async function listMessages(sessionId) {
  const [rows] = await query(
    `SELECT id, session_id, role, content, created_at
       FROM chat_messages
      WHERE session_id = ?
      ORDER BY seq ASC`,
    [sessionId],
  );
  return rows.map(mapMessage);
}

export async function deleteMessage(id) {
  await query('DELETE FROM chat_messages WHERE id = ?', [id]);
}

/** Dipakai saat "Coba lagi" — buang balasan asisten terakhir sebelum diulang. */
export async function deleteLastAssistantMessage(sessionId) {
  const [rows] = await query(
    `SELECT id FROM chat_messages
      WHERE session_id = ? AND role = 'assistant'
      ORDER BY seq DESC
      LIMIT 1`,
    [sessionId],
  );
  if (!rows.length) return null;
  await deleteMessage(rows[0].id);
  return rows[0].id;
}

/* ------------------------------------------------------------------ *
 * Statistik & kesehatan database
 * ------------------------------------------------------------------ */

/** Ringkasan pemakaian AI untuk tab "Usage AI Statistic" di dashboard admin. */
export async function aiUsageSummary({ days = 7 } = {}) {
  const safeDays = Number(days) === 30 ? 30 : 7;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startMs = todayUtc - (safeDays - 1) * 86400000;
  const since = new Date(startMs);

  const [[totals]] = await query(
    `SELECT COUNT(*) AS requests,
            COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
            COALESCE(SUM(total_tokens), 0) AS total_tokens,
            COALESCE(AVG(response_time_ms), 0) AS avg_ms,
            COUNT(DISTINCT user_id) AS users
       FROM ai_usage_logs
      WHERE created_at >= ?`,
    [since],
  );

  const [dailyRows] = await query(
    `SELECT ${dayExpression('created_at')} AS day,
            COUNT(*) AS requests,
            COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
            COALESCE(SUM(total_tokens), 0) AS total_tokens,
            COALESCE(AVG(response_time_ms), 0) AS avg_ms
       FROM ai_usage_logs
      WHERE created_at >= ?
      GROUP BY day
      ORDER BY day ASC`,
    [since],
  );
  const byDay = new Map(dailyRows.map((row) => [row.day, row]));

  const daily = [];
  for (let index = 0; index < safeDays; index += 1) {
    const date = new Date(startMs + index * 86400000).toISOString().slice(0, 10);
    const hit = byDay.get(date);
    daily.push({
      date,
      requests: num(hit?.requests),
      promptTokens: num(hit?.prompt_tokens),
      completionTokens: num(hit?.completion_tokens),
      tokens: num(hit?.total_tokens),
      avgResponseMs: Math.round(num(hit?.avg_ms)),
    });
  }

  const [topUserRows] = await query(
    `SELECT u.id, u.name, u.email,
            COUNT(*) AS requests,
            COALESCE(SUM(l.total_tokens), 0) AS tokens
       FROM ai_usage_logs l
       JOIN users u ON u.id = l.user_id
      WHERE l.created_at >= ?
      GROUP BY u.id, u.name, u.email
      ORDER BY tokens DESC, requests DESC
      LIMIT 5`,
    [since],
  );

  const [modelRows] = await query(
    `SELECT model,
            COUNT(*) AS requests,
            COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
            COALESCE(SUM(total_tokens), 0) AS total_tokens,
            COALESCE(AVG(response_time_ms), 0) AS avg_ms
       FROM ai_usage_logs
      WHERE created_at >= ?
      GROUP BY model
      ORDER BY total_tokens DESC, requests DESC`,
    [since],
  );

  return {
    range: { days: safeDays, from: daily[0]?.date || null, to: daily[daily.length - 1]?.date || null },
    summary: {
      totalRequests: num(totals.requests),
      promptTokens: num(totals.prompt_tokens),
      completionTokens: num(totals.completion_tokens),
      totalTokens: num(totals.total_tokens),
      avgResponseMs: Math.round(num(totals.avg_ms)),
      uniqueUsers: num(totals.users),
      totalDocuments: await countSessions(),
    },
    daily,
    topUsers: topUserRows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      requests: num(row.requests),
      tokens: num(row.tokens),
    })),
    models: modelRows.map((row) => ({
      model: row.model,
      requests: num(row.requests),
      promptTokens: num(row.prompt_tokens),
      completionTokens: num(row.completion_tokens),
      tokens: num(row.total_tokens),
      avgResponseMs: Math.round(num(row.avg_ms)),
    })),
  };
}

export async function dbHealth() {
  const started = performance.now();
  const engine = isSqlite ? 'SQLite' : 'MySQL';
  const sqliteHost = path.basename(path.dirname(config.db.sqlitePath));
  const host = isSqlite ? sqliteHost : `${config.db.host}:${config.db.port}`;
  const database = isSqlite ? path.basename(config.db.sqlitePath) : config.db.name;
  try {
    // MySQL: VERSION()/DATABASE(); SQLite: sqlite_version() + nama berkas.
    const [[info]] = isSqlite
      ? await query("SELECT sqlite_version() AS version, 'demo' AS db")
      : await query('SELECT VERSION() AS version, DATABASE() AS db');
    const [[counts]] = await query(
      `SELECT (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM chat_sessions) AS sessions,
              (SELECT COUNT(*) FROM chat_messages) AS messages`,
    );
    const latencyMs = Math.round((performance.now() - started) * 100) / 100;
    return {
      ok: latencyMs < 400,
      latencyMs,
      engine,
      version: isSqlite ? `SQLite ${info.version}` : info.version,
      database,
      host,
      users: num(counts.users),
      sessions: num(counts.sessions),
      messages: num(counts.messages),
      writable: true,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: 0,
      engine,
      version: null,
      database,
      host,
      users: 0,
      sessions: 0,
      messages: 0,
      writable: false,
      error: err.message,
    };
  }
}

export async function countActiveSessions(minutes = config.limits.sessionsActiveMinutes) {
  const threshold = new Date(Date.now() - minutes * 60 * 1000);
  const [[row]] = await query(
    'SELECT COUNT(*) AS total FROM chat_sessions WHERE updated_at >= ?',
    [threshold],
  );
  return num(row.total);
}

export async function countSessions() {
  const [[row]] = await query('SELECT COUNT(*) AS total FROM chat_sessions');
  return num(row.total);
}




