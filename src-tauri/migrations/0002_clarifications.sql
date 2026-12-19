ALTER TABLE specs ADD COLUMN clarifications_json TEXT;

INSERT OR IGNORE INTO schema_migrations (version, applied_at)
VALUES ('0002_clarifications', datetime('now'));
