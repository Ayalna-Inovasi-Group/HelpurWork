import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

/**
 * Penyimpanan JSON lokal (berkas tunggal) yang berperan sebagai database ringan:
 * sesi chat + counter statistik. Cukup untuk pemakaian lokal tanpa dependensi eksternal.
 */
export class JsonStore {
  constructor(filePath) {
    this.file = filePath;
    this.data = { sessions: {}, counters: {}, meta: { createdAt: new Date().toISOString() } };
    this.timer = null;
    this.lastSaveAt = 0;
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.data = {
          sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
          counters: parsed.counters && typeof parsed.counters === 'object' ? parsed.counters : {},
          meta: parsed.meta || this.data.meta,
        };
      }
    } catch {
      this.data = { sessions: {}, counters: {}, meta: { createdAt: new Date().toISOString() } };
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    this.lastSaveAt = Date.now();
  }

  scheduleSave(delay = 200) {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.save();
      } catch (err) {
        console.warn(`[store] Gagal menyimpan: ${err.message}`);
      }
    }, delay);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      this.save();
    } catch (err) {
      console.warn(`[store] Gagal menyimpan: ${err.message}`);
    }
  }

  getSession(id) {
    return this.data.sessions[id] || null;
  }

  putSession(session) {
    this.data.sessions[session.id] = session;
    this.pruneSessions();
    this.scheduleSave();
    return session;
  }

  listSessions() {
    return Object.values(this.data.sessions);
  }

  pruneSessions(max = 60) {
    const sessions = Object.values(this.data.sessions);
    if (sessions.length <= max) return;
    sessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const keep = new Set(sessions.slice(0, max).map((s) => s.id));
    for (const session of sessions) {
      if (!keep.has(session.id)) delete this.data.sessions[session.id];
    }
  }

  activeSessionCount(minutes = config.limits.sessionsActiveMinutes) {
    const threshold = Date.now() - minutes * 60 * 1000;
    return this.listSessions().filter((s) => (s.updatedAt || 0) >= threshold).length;
  }

  getCounters() {
    return this.data.counters;
  }

  setCounters(counters) {
    this.data.counters = counters;
    this.scheduleSave(800);
  }

  /** Uji tulis/baca cepat untuk status layanan "Database". */
  probe() {
    const started = performance.now();
    try {
      fs.mkdirSync(config.dataDir, { recursive: true });
      const ping = path.join(config.dataDir, '.ping');
      fs.writeFileSync(ping, String(Date.now()));
      fs.readFileSync(ping, 'utf8');
      const latencyMs = Math.round((performance.now() - started) * 100) / 100;
      return {
        ok: latencyMs < 400,
        latencyMs,
        sessions: Object.keys(this.data.sessions).length,
        file: path.basename(this.file),
        writable: true,
      };
    } catch (err) {
      return { ok: false, latencyMs: 0, sessions: Object.keys(this.data.sessions).length, error: err.message, writable: false };
    }
  }
}

export const store = new JsonStore(path.join(config.dataDir, 'store.json'));
