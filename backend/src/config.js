import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const here = path.dirname(fileURLToPath(import.meta.url));
export const backendRoot = path.resolve(here, '..');
export const projectRoot = path.resolve(backendRoot, '..');

const apiKey = (process.env.AI_API_KEY || '').trim();
const jwtSecret = (process.env.JWT_SECRET || '').trim();
const primaryModel = (process.env.AI_MODEL || 'gpt-4o-mini').trim();
const fallbackModels = (process.env.AI_MODEL_FALLBACKS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const forcedMode = (process.env.AI_MODE || '').trim().toLowerCase();
const mode = forcedMode === 'simulate' || forcedMode === 'live'
  ? forcedMode
  : (apiKey ? 'live' : 'simulate');
// Driver database: `mysql` (default, dipakai environment live) atau `sqlite`
// (berkas demo yang ikut di-commit agar siapa pun bisa langsung mencoba aplikasi).
const dbDriver = (process.env.DB_DRIVER || 'mysql').trim().toLowerCase() === 'sqlite' ? 'sqlite' : 'mysql';
const sqlitePath = path.resolve(process.env.SQLITE_PATH || path.join(backendRoot, 'data', 'demo.sqlite'));

export const config = {
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '0.0.0.0',
  corsOrigin: process.env.CORS_ORIGIN || process.env.FRONTEND_ORIGIN || '*',
  dataDir: path.resolve(process.env.DATA_DIR || path.join(backendRoot, 'data')),
  frontendDist: path.join(projectRoot, 'frontend', 'dist'),
  // Database SQL: `mysql` (mysql2/promise, environment live) atau `sqlite`
  // (berkas demo terpisah — TIDAK pernah menyentuh MySQL live).
  db: {
    driver: dbDriver,
    sqlitePath,
    host: (process.env.DB_HOST || '127.0.0.1').trim(),
    port: Number(process.env.DB_PORT || 3306),
    user: (process.env.DB_USER || 'helpurwork').trim(),
    password: process.env.DB_PASSWORD ?? 'helpurwork',
    name: (process.env.DB_NAME || 'helpurwork').trim(),
    connectionLimit: Math.max(2, Number(process.env.DB_POOL_SIZE || 10)),
    // MySQL 8+/9 memakai caching_sha2_password. Tanpa TLS, mysql2 perlu izin
    // mengambil public key server (aman untuk localhost); atau aktifkan DB_SSL=true.
    ssl: String(process.env.DB_SSL || '').toLowerCase() === 'true',
    // Dipakai `npm run db:setup` untuk membuat database/user (butuh hak admin MySQL).
    adminUser: (process.env.DB_ADMIN_USER || 'root').trim(),
    adminPassword: process.env.DB_ADMIN_PASSWORD ?? '',
  },
  auth: {
    // Fallback dev secret dipakai bila JWT_SECRET belum diisi di .env.
    jwtSecret: jwtSecret || 'helpurwork-dev-secret-ganti-sebelum-produksi',
    jwtExpiresIn: (process.env.JWT_EXPIRES_IN || '7d').trim(),
    hasCustomSecret: Boolean(jwtSecret),
    passwordRounds: Math.min(14, Math.max(8, Number(process.env.BCRYPT_ROUNDS || 10))),
  },
  // Akun admin default yang di-seed otomatis saat backend start.
  admin: {
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || '',
    name: (process.env.ADMIN_NAME || 'Admin HelpurWork').trim() || 'Admin HelpurWork',
  },
  ai: {
    // Mode live hanya dipakai jika key tersedia; jika tidak, jatuh ke simulator.
    mode: mode === 'live' && apiKey ? 'live' : 'simulate',
    requestedMode: forcedMode || 'auto',
    baseUrl: (process.env.AI_API_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    apiKey,
    model: primaryModel,
    fallbacks: [...new Set(fallbackModels)].filter((model) => model !== primaryModel),
    maxAttempts: Math.max(1, Number(process.env.AI_MAX_ATTEMPTS || 3)),
    retryBaseMs: Math.max(100, Number(process.env.AI_RETRY_BASE_MS || 900)),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 60000),
    // Anggaran token balasan. Fase generate dokumen final (multi-sheet XLSX /
    // multi-slide PPTX) butuh jauh lebih besar agar JSON tidak terpotong.
    maxTokens: Math.max(256, Number(process.env.AI_MAX_TOKENS || 4096)),
    generateMaxTokens: Math.max(1024, Number(process.env.AI_GENERATE_MAX_TOKENS || 8192)),
    generateTimeoutMs: Math.max(30000, Number(process.env.AI_GENERATE_TIMEOUT_MS || 180000)),
  },
  limits: {
    messageChars: 4000,
    sessionsActiveMinutes: 30,
    logRingSize: 60,
  },
};
