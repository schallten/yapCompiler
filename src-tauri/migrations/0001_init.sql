CREATE TABLE IF NOT EXISTS specs (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  ir_json TEXT NOT NULL,
  input_text TEXT NOT NULL,
  mode TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  prompt_version TEXT,
  user_edited INTEGER NOT NULL DEFAULT 0,
  edited_output TEXT,
  edited_target TEXT
);

CREATE INDEX IF NOT EXISTS idx_specs_created_at ON specs (created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

INSERT OR IGNORE INTO schema_migrations (version, applied_at)
VALUES ('0001_init', datetime('now'));
