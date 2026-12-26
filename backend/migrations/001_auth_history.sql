-- ---------------------------------------------------------------------------
-- HelpurWork · 001 — Autentikasi & riwayat dokumen (MySQL 8+)
-- Tabel: users, chat_sessions, chat_messages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id            CHAR(36)     NOT NULL,
  name          VARCHAR(80)  NOT NULL,
  email         VARCHAR(160) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  created_at    DATETIME(3)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS chat_sessions (
  id               CHAR(36)         NOT NULL,
  user_id          CHAR(36)         NOT NULL,
  skill_id         VARCHAR(80)      NOT NULL,
  title            VARCHAR(160)     NOT NULL,
  checklist_json   JSON             NOT NULL,
  document_json    JSON             NOT NULL,
  progress_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at       DATETIME(3)      NOT NULL,
  updated_at       DATETIME(3)      NOT NULL,
  PRIMARY KEY (id),
  KEY idx_sessions_user_updated (user_id, updated_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- `seq` (auto increment) memberi urutan pesan yang stabil, menggantikan rowid SQLite.
CREATE TABLE IF NOT EXISTS chat_messages (
  id         CHAR(36)                NOT NULL,
  seq        BIGINT UNSIGNED         NOT NULL AUTO_INCREMENT,
  session_id CHAR(36)                NOT NULL,
  role       ENUM('user', 'assistant') NOT NULL,
  content    MEDIUMTEXT              NOT NULL,
  created_at DATETIME(3)             NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_messages_seq (seq),
  KEY idx_messages_session (session_id, seq),
  CONSTRAINT fk_messages_session FOREIGN KEY (session_id) REFERENCES chat_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
