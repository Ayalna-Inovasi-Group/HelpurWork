-- ---------------------------------------------------------------------------
-- HelpurWork · 002 — Admin dashboard (MySQL 8+)
-- Kolom role/status/ban pada users + tabel user_warnings & ai_usage_logs
-- ---------------------------------------------------------------------------

ALTER TABLE users
  ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  ADD COLUMN status ENUM('active', 'banned') NOT NULL DEFAULT 'active',
  ADD COLUMN ban_reason TEXT NULL,
  ADD COLUMN banned_at DATETIME(3) NULL;

CREATE TABLE IF NOT EXISTS user_warnings (
  id         CHAR(36)   NOT NULL,
  user_id    CHAR(36)   NOT NULL,
  admin_id   CHAR(36)   NULL,
  message    TEXT       NOT NULL,
  is_read    TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_warnings_user (user_id, created_at),
  KEY idx_warnings_unread (user_id, is_read),
  KEY idx_warnings_admin (admin_id),
  CONSTRAINT fk_warnings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_warnings_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id                CHAR(36)     NOT NULL,
  user_id           CHAR(36)     NULL,
  session_id        CHAR(36)     NULL,
  model             VARCHAR(120) NOT NULL DEFAULT 'unknown',
  prompt_tokens     INT UNSIGNED NOT NULL DEFAULT 0,
  completion_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  total_tokens      INT UNSIGNED NOT NULL DEFAULT 0,
  response_time_ms  INT UNSIGNED NOT NULL DEFAULT 0,
  created_at        DATETIME(3)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_usage_created (created_at),
  KEY idx_usage_user (user_id, created_at),
  KEY idx_usage_session (session_id),
  CONSTRAINT fk_usage_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_usage_session FOREIGN KEY (session_id) REFERENCES chat_sessions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
