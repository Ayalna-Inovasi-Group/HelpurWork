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

async function startBackend() {
  const userDataDir = app.getPath('userData');
  const dbPath = prepareDemoDatabase(userDataDir);
  const port = await findFreePort(FALLBACK_PORT);
  const serverEntry = path.join(appRoot(), 'backend', 'src', 'server.js');

  const nodeBin = resolveNodeRuntime();
  const env = {
    ...process.env,
    ...(nodeBin ? {} : { ELECTRON_RUN_AS_NODE: '1' }),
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

  backendProcess = spawn(nodeBin || process.execPath, [serverEntry], {
    cwd: path.join(appRoot(), 'backend'),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  backendProcess.stdout.on('data', (chunk) => process.stdout.write(`[api] ${chunk}`));
  backendProcess.stderr.on('data', (chunk) => process.stderr.write(`[api:err] ${chunk}`));
  backendProcess.on('exit', (code, signal) => {
    backendProcess = null;
    if (!quitting && code && code !== 0) {
      console.error(`[api] exited with code ${code} (signal ${signal || 'none'})`);
    }
  });

  await waitForHealth(port);
  backendPort = port;
  return port;
}

/** Locate a Node.js runtime able to load the bundled backend native modules. */
function resolveNodeRuntime() {
  const candidates = [
    process.env.HELPURWORK_NODE,
    'node',
    '/opt/homebrew/bin/node',
    '/usr/local/bin/node',
    '/usr/bin/node',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (candidate === 'node') return 'node';
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* keep looking */
    }
  }
  return null;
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

app.whenReady().then(async () => {
  try {
    const port = await startBackend();
    createWindow(port);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(backendPort || port);
    });
  } catch (err) {
    dialog.showErrorBox(
      'HelpurWork could not start',
      `${err.message}\n\nPlease restart the app. If the problem persists, reinstall the latest .dmg.`,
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

