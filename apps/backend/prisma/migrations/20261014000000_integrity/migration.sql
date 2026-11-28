ALTER TABLE tickets ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX users_email_casefold_key ON users (lower(email));
CREATE UNIQUE INDEX categories_name_casefold_key ON categories (lower(name));
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
