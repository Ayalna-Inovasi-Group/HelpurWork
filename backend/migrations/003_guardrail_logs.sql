-- ---------------------------------------------------------------------------
-- HelpurWork · 003 — Guardrail logs (MySQL 8+)
-- Mencatat setiap permintaan yang ditolak oleh guardrail AI Document Agent
-- (di luar topik, perintah berbahaya, atau upaya prompt injection).
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS guardrail_logs (
  id                  CHAR(36)     NOT NULL,
  user_id             CHAR(36)     NULL,
  session_id          CHAR(36)     NULL,
  violation_type      ENUM('out_of_topic', 'unsafe_command', 'prompt_injection') NOT NULL,
  user_prompt         TEXT         NOT NULL,
  ai_refusal_message  TEXT         NOT NULL,
  layer               ENUM('prefilter', 'llm') NOT NULL DEFAULT 'prefilter',
  created_at          DATETIME(3)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_guardrail_created (created_at),
  KEY idx_guardrail_user (user_id, created_at),
  KEY idx_guardrail_type (violation_type, created_at),
  KEY idx_guardrail_session (session_id),
  CONSTRAINT fk_guardrail_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_guardrail_session FOREIGN KEY (session_id) REFERENCES chat_sessions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
