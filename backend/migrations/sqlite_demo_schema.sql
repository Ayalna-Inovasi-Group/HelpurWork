-- ---------------------------------------------------------------------------
-- HelpurWork · Skema database DEMO SQLite (public demo / portfolio)
--
-- Berkas ini HANYA dipakai bila `DB_DRIVER=sqlite` (default repo publik).
-- Skema MySQL live ada di `backend/migrations/001..003` dan TIDAK disentuh.
--
-- Semua kolom waktu bertipe TEXT berisi ISO-8601 UTC (mis.
-- `2026-12-21T09:15:00.000Z`) agar kontrak API identik dengan MySQL.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user',
  status        TEXT NOT NULL DEFAULT 'active',
  ban_reason    TEXT,
  banned_at     TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  skill_id         TEXT NOT NULL,
  title            TEXT NOT NULL,
  checklist_json   TEXT NOT NULL,
  document_json    TEXT NOT NULL,
  progress_percent INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_updated ON chat_sessions (user_id, updated_at);

-- `seq` = pengganti AUTO_INCREMENT MySQL; dipakai `ORDER BY seq` di listMessages.
CREATE TABLE IF NOT EXISTS chat_messages (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  id         TEXT NOT NULL UNIQUE,
  session_id TEXT NOT NULL REFERENCES chat_sessions (id) ON DELETE CASCADE,
  role       TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON chat_messages (session_id, seq);

CREATE TABLE IF NOT EXISTS user_warnings (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  admin_id   TEXT REFERENCES users (id) ON DELETE SET NULL,
  message    TEXT NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_warnings_user ON user_warnings (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_warnings_unread ON user_warnings (user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_warnings_admin ON user_warnings (admin_id);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id                TEXT PRIMARY KEY,
  user_id           TEXT REFERENCES users (id) ON DELETE SET NULL,
  session_id        TEXT REFERENCES chat_sessions (id) ON DELETE SET NULL,
  model             TEXT NOT NULL DEFAULT 'unknown',
  prompt_tokens     INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens      INTEGER NOT NULL DEFAULT 0,
  response_time_ms  INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_created ON ai_usage_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_usage_user ON ai_usage_logs (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_session ON ai_usage_logs (session_id);

CREATE TABLE IF NOT EXISTS guardrail_logs (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT REFERENCES users (id) ON DELETE SET NULL,
  session_id         TEXT REFERENCES chat_sessions (id) ON DELETE SET NULL,
  violation_type     TEXT NOT NULL,
  user_prompt        TEXT NOT NULL,
  ai_refusal_message TEXT NOT NULL,
  layer              TEXT NOT NULL DEFAULT 'prefilter',
  created_at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guardrail_created ON guardrail_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_guardrail_user ON guardrail_logs (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_guardrail_type ON guardrail_logs (violation_type, created_at);
CREATE INDEX IF NOT EXISTS idx_guardrail_session ON guardrail_logs (session_id);
