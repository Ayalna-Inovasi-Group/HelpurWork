/**
 * HelpurWork — Electron main process.
 *
 * Responsibilities:
 *  1. Launch the bundled Express backend (backend/src/server.js) as a child
 *     process using SQLite demo mode with a WRITABLE database copy inside
 *     `app.getPath('userData')` (the .app bundle itself is read-only).
 *  2. Wait until `http://127.0.0.1:<port>/api/health` responds, then open a
 *     BrowserWindow that loads the SPA served by that same Express process —
 *     so `/api/*` routes and client-side routing work with zero CORS issues.
 *  3. Gracefully shut the backend down when the app quits (no orphan Node).
 *
 * IMPORTANT: the backend is started with Electron's OWN bundled Node.js runtime
 * (`process.execPath` + `ELECTRON_RUN_AS_NODE=1`). macOS GUI apps receive a
 * minimal PATH, so `spawn('node', …)` fails with `ENOENT` on machines where
 * Node.js is not installed (or not on the GUI PATH) — that is a hard crash we
 * must never hit. The bundled `better-sqlite3` N-API build is compatible with
 * Electron's bundled Node (>= 22), so no external Node.js is required.
 *
 * Failures are written to `<userData>/helpurwork.log` and reported through a
 * native dialog — never as an uncaught exception.
 */
const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const APP_NAME = 'HelpurWork';
const DEV_URL = process.env.HELPURWORK_DEV_URL || '';
const FALLBACK_PORT = Number(process.env.PORT || 8787);

app.setName(APP_NAME);

/** Root of the packaged/bundled application files. */
function appRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, 'app') : path.join(__dirname, '..');
}

/** `app.getPath('userData')` without throwing before the app is ready. */
function userDataDirSafe() {
  try {
    return app.getPath('userData');
  } catch {
    return null;
  }
}

/** Absolute path of the diagnostic log file (`<userData>/helpurwork.log`). */
function logFilePath(userDataDir = userDataDirSafe()) {
  return userDataDir ? path.join(userDataDir, 'helpurwork.log') : '';
}

/**
 * Append one line to `<userData>/helpurwork.log`.
 * Logging is strictly best-effort: it must never break the app.
 */
function appendLog(line, userDataDir = userDataDirSafe()) {
  if (!userDataDir) return;
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.appendFileSync(logFilePath(userDataDir), `[${new Date().toISOString()}] ${line}\n`);
  } catch {
    /* ignore logging failures */
  }
}

let backendProcess = null;
let backendPort = null;
let mainWindow = null;
let quitting = false;

/** Resolve a free TCP port starting from `startPort`. */
function findFreePort(startPort) {
  return new Promise((resolve) => {
    let port = startPort;
    const attempt = () => {
      const server = net.createServer();
      server.unref();
      server.on('error', () => {
        port += 1;
        if (port > startPort + 40) resolve(startPort);
        else attempt();
      });
      server.listen(port, '127.0.0.1', () => {
        const { port: found } = server.address();
        server.close(() => resolve(found));
      });
    };
    attempt();
  });
}

/** Poll the backend health endpoint until it responds or the timeout elapses. */
function waitForHealth(port, timeoutMs = 30000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error('The local HelpurWork service did not respond in time.'));
        return;
      }
      setTimeout(ping, 350);
    };
    const ping = () => {
      const request = http.get(
        { host: '127.0.0.1', port, path: '/api/health', timeout: 2000 },
        (response) => {
          response.resume();
          if (response.statusCode && response.statusCode < 500) resolve(true);
          else retry();
        },
      );
      request.on('error', retry);
      request.on('timeout', () => {
        request.destroy();
        retry();
      });
    };
    ping();
  });
}

/** Stable per-install JWT secret stored in userData (never bundled in the app). */
function localJwtSecret(userDataDir) {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(userDataDir, '.jwt-secret');
  try {
    if (fs.existsSync(file)) {
      const saved = fs.readFileSync(file, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const secret = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

/**
 * Prepare the writable SQLite demo database in userData. The bundled demo
 * database is copied there on first launch so users can save edits and
 * sessions inside the .app without macOS read-only permission errors.
 */
function prepareDemoDatabase(userDataDir) {
  const target = path.join(userDataDir, 'demo.sqlite');
  if (fs.existsSync(target)) return target;
  const bundled = path.join(appRoot(), 'backend', 'data', 'demo.sqlite');
  if (fs.existsSync(bundled)) {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.copyFileSync(bundled, target);
  }
  return target;
}

/**
 * Resolve the runtime used to start the bundled Express backend.
 *
 * The packaged app must NEVER depend on `node` being installed: macOS GUI apps
 * get a minimal PATH, so `spawn('node')` throws `ENOENT` (the original bug).
 * Electron ships its own Node.js runtime, so we re-use `process.execPath` with
 * `ELECTRON_RUN_AS_NODE=1` — this also matches the bundled `better-sqlite3`
 * N-API build (Electron >= 38 bundles Node >= 22 / N-API 10).
 *
 * `HELPURWORK_NODE` is still honoured as an explicit, advanced override.
 */
function resolveBackendRuntime() {
  const override = process.env.HELPURWORK_NODE;
  if (override) {
    try {
      if (fs.existsSync(override)) return { command: override, env: {}, label: `external Node (${override})` };
    } catch {
      /* fall through to the bundled runtime */
    }
  }
  return {
    command: process.execPath,
    env: { ELECTRON_RUN_AS_NODE: '1' },
    label: 'bundled Electron Node runtime',
  };
}

async function startBackend() {
  const userDataDir = app.getPath('userData');
  const dbPath = prepareDemoDatabase(userDataDir);
  const port = await findFreePort(FALLBACK_PORT);
  const serverEntry = path.join(appRoot(), 'backend', 'src', 'server.js');
  const { command, env: runtimeEnv, label } = resolveBackendRuntime();

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`The bundled HelpurWork service is missing: ${serverEntry}`);
  }

  const env = {
    ...process.env,
    ...runtimeEnv,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    DB_DRIVER: 'sqlite',
    SQLITE_PATH: dbPath,
    DATA_DIR: userDataDir,
    AI_MODE: process.env.AI_API_KEY ? (process.env.AI_MODE || 'live') : 'simulate',
    JWT_SECRET: localJwtSecret(userDataDir),
    CORS_ORIGIN: '*',
  };

  appendLog(`Starting backend on port ${port} using ${label}`, userDataDir);
  appendLog(`Command: ${command} ${serverEntry}`, userDataDir);
  appendLog(`SQLite demo database: ${dbPath}`, userDataDir);

  let child;
  try {
    child = spawn(command, [serverEntry], {
      cwd: path.join(appRoot(), 'backend'),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    appendLog(`Failed to spawn backend: ${err.code || ''} ${err.message}`.trim(), userDataDir);
    throw new Error(`Failed to start the local HelpurWork service (${err.code || err.message}).`);
  }
  backendProcess = child;

  child.stdout.on('data', (chunk) => {
    process.stdout.write(`[api] ${chunk}`);
    appendLog(`[api] ${String(chunk).trimEnd()}`, userDataDir);
  });
  child.stderr.on('data', (chunk) => {
    process.stderr.write(`[api:err] ${chunk}`);
    appendLog(`[api:err] ${String(chunk).trimEnd()}`, userDataDir);
  });

  // Reject as soon as the child fails (ENOENT, bad runtime, crash on boot)
  // instead of letting an unhandled 'error' event crash the whole app.
  let settled = false;
  const failure = new Promise((_, reject) => {
    const fail = (reason) => {
      if (settled) return;
      settled = true;
      reject(new Error(reason));
    };
    child.on('error', (err) => {
      appendLog(`Backend spawn error: ${err.code || ''} ${err.message}`.trim(), userDataDir);
      fail(`Failed to start the local HelpurWork service (${err.code || err.message}).`);
    });
    child.on('exit', (code, signal) => {
      backendProcess = null;
      appendLog(`Backend exited with code ${code} (signal ${signal || 'none'}).`, userDataDir);
      if (!quitting) {
        fail(`The local HelpurWork service stopped unexpectedly (exit code ${code ?? 'unknown'}).`);
      }
    });
  });

  try {
    await Promise.race([waitForHealth(port), failure]);
  } catch (err) {
    settled = true;
    stopBackend();
    throw err;
  }
  settled = true;
  backendPort = port;
  appendLog(`Backend is ready on http://127.0.0.1:${port}`, userDataDir);
  return port;
}

function stopBackend() {
  if (!backendProcess) return;
  const child = backendProcess;
  backendProcess = null;
  try {
    child.kill('SIGTERM');
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
    }, 2500);
    if (typeof timer.unref === 'function') timer.unref();
  } catch {
    /* already exited */
  }
}


function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: APP_NAME,
    backgroundColor: '#F7F5F2',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // External links open in the user's default browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(`http://127.0.0.1:${port}`)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  const url = DEV_URL || `http://127.0.0.1:${port}/`;
  mainWindow.loadURL(url);
}

// Never surface an "Uncaught Exception" dialog to end users: log it and show a
// clean, actionable message with the diagnostic log path instead.
process.on('uncaughtException', (err) => {
  const userDataDir = userDataDirSafe();
  appendLog(`Uncaught exception: ${err.stack || err.message}`, userDataDir);
  if (!quitting) {
    dialog.showErrorBox(
      'HelpurWork error',
      `${err.message}\n\nDiagnostic log:\n${logFilePath(userDataDir) || '(unavailable)'}`,
    );
  }
});

process.on('unhandledRejection', (reason) => {
  appendLog(`Unhandled rejection: ${reason && reason.stack ? reason.stack : String(reason)}`);
});

app.whenReady().then(async () => {
  try {
    const port = await startBackend();
    createWindow(port);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(backendPort || port);
    });
  } catch (err) {
    const userDataDir = userDataDirSafe();
    appendLog(`Startup failed: ${err.stack || err.message}`, userDataDir);
    dialog.showErrorBox(
      'HelpurWork could not start',
      [
        err.message,
        '',
        `Diagnostic log: ${logFilePath(userDataDir) || '(unavailable)'}`,
        '',
        'Please restart the app. If the problem persists, reinstall the latest .dmg.',
      ].join('\n'),
    );
    quitting = true;
    stopBackend();
    app.quit();
  }
});

app.on('before-quit', () => {
  quitting = true;
  stopBackend();
});

app.on('window-all-closed', () => {
  quitting = true;
  stopBackend();
  if (process.platform !== 'darwin') app.quit();
});

app.on('quit', () => stopBackend());

