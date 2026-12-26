import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { aiRouter } from './routes/ai.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { meRouter } from './routes/me.js';
import { sessionsRouter } from './routes/sessions.js';
import { exportRouter } from './routes/export.js';
import { chatRouter } from './routes/chat.js';
import { statsRouter } from './routes/stats.js';
import { store } from './lib/store.js';
import { closeDatabase, databaseLabel, initDatabase } from './lib/db.js';
import { seedDefaultAdmin } from './lib/seedAdmin.js';
import { DEMO_ACCOUNTS } from './lib/demoSeed.js';
import { providerInfo } from './lib/aiProvider.js';
import {
  incr,
  log,
  setCounters,
  getCounters,
  startSampling,
  uptimeSeconds,
} from './lib/telemetry.js';

const app = express();
app.disable('x-powered-by');

const corsOrigin = config.corsOrigin === '*'
  ? true
  : config.corsOrigin.split(',').map((value) => value.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '4mb' }));

// Hitung request API dan catat hanya yang berstatus error (agar log /stats tetap bermakna).
app.use('/api', (req, res, next) => {
  const started = Date.now();
  const isProbe = ['/stats', '/health', '/ai/ping'].includes(req.path);
  if (!isProbe) incr('requests');
  res.on('finish', () => {
    if (isProbe || res.statusCode < 400) return;
    const level = res.statusCode >= 500 ? 'error' : 'warn';
    log(level, `${req.method} /api${req.path} → ${res.statusCode} (${Date.now() - started} ms)`);
  });
  next();
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    mode: providerInfo().mode,
    model: providerInfo().model,
    agent: 'AI Document Agent',
    database: config.db.driver,
    guardrails: ['docx', 'pptx', 'xlsx'],
    uptime: uptimeSeconds(),
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRouter);
app.use('/api/me', meRouter);
app.use('/api/admin', adminRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/chat', chatRouter);
app.use('/api/ai', aiRouter);
app.use('/api/export', exportRouter);
app.use('/api/stats', statsRouter);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.', path: `/api${req.path}` });
});

// Sajikan hasil build frontend (jika sudah ada) agar bisa diakses dari satu port.
if (fs.existsSync(config.frontendDist)) {
  app.use(express.static(config.frontendDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    return res.sendFile(path.join(config.frontendDist, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  log('error', `Unhandled error: ${err.message}`);
  if (res.headersSent) return next(err);
  return res.status(err.status || 500).json({
    error: 'An internal server error occurred.',
    detail: err.message,
  });
});

setCounters(store.getCounters());
startSampling(2000);

const persistTimer = setInterval(() => {
  store.setCounters(getCounters());
}, 15000);
if (typeof persistTimer.unref === 'function') persistTimer.unref();

const adminSeed = await (async () => {
  try {
    await initDatabase();
  } catch (err) {
    if (config.db.driver === 'sqlite') {
      console.error(`\n  ✗ Failed to open the SQLite demo database (${config.db.sqlitePath}).`);
      console.error(`    ${err.message}`);
      console.error('    Rebuild the demo database with: `npm run db:seed:demo` (inside the backend folder).\n');
      process.exit(1);
    }
    console.error(`\n  ✗ Failed to connect to MySQL (${config.db.host}:${config.db.port}/${config.db.name}).`);
    console.error(`    ${err.code || ''} ${err.message}`.trim());
    console.error('    Make sure MySQL is running (e.g. `brew services start mysql`) and the DB_* credentials in backend/.env are correct.');
    console.error('    To create the database + user automatically: `npm run db:setup` in the backend folder.');
    console.error('    Want to try without MySQL? Set DB_DRIVER=sqlite + SQLITE_PATH=./data/demo.sqlite in backend/.env,');
    console.error('    then run `npm run db:seed:demo`.\n');
    process.exit(1);
  }
  // Database demo sudah punya akun admin sendiri (admin@demo.helpurwork.local),
  // jadi seed admin dari env tidak perlu dijalankan ulang.
  if (config.db.driver === 'sqlite') {
    return { seeded: false, reason: 'database demo SQLite' };
  }
  return seedDefaultAdmin();
})();

const dbLabel = databaseLabel();

const server = app.listen(config.port, config.host, () => {
  const provider = providerInfo();
  log('info', `HelpurWork server is live at http://localhost:${config.port} (AI mode: ${provider.mode}).`);
  console.log(`\n  HelpurWork backend is ready`);
  console.log(`  ➜  API      : http://localhost:${config.port}/api`);
  console.log('  ➜  Agent    : AI Document Agent (DOCX · PPTX · XLSX) — guardrails aktif');
  console.log(`  ➜  Mode AI  : ${provider.mode}${provider.mode === 'simulate' ? ' (local document simulator)' : ` (${provider.model})`}`);
  console.log(`  ➜  Database : ${dbLabel.engine} — ${dbLabel.target}`);
  console.log(`  ➜  Data     : ${path.join(config.dataDir, 'store.json')}`);
  if (config.db.driver === 'sqlite') {
    console.log(`  ➜  Demo acct: ${DEMO_ACCOUNTS.admin.email} / ${DEMO_ACCOUNTS.admin.password} (admin)`);
  } else if (adminSeed.seeded) {
    console.log(`  ➜  Admin    : ${config.admin.email} (created from ADMIN_EMAIL/ADMIN_PASSWORD)`);
  } else if (config.admin.email) {
    console.log(`  ➜  Admin    : ${config.admin.email} (${adminSeed.reason})`);
  } else {
    console.log('  ➜  Admin    : ADMIN_EMAIL/ADMIN_PASSWORD are not set in backend/.env');
  }
  console.log('');
  if (!config.auth.hasCustomSecret) {
    log('warn', 'JWT_SECRET is not set in backend/.env — using the dev secret. Set it before public use.');
  }
});

async function shutdown(signal) {
  log('info', `Received ${signal}, shutting down the server...`);
  store.flush();
  server.close(() => {});
  await closeDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export { app, server };
