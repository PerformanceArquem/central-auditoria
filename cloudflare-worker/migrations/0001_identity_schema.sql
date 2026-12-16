-- D1 migration: identity foundation for the Central de Auditoria Worker.
-- Apply only to a local/homologation D1 database after schema review.
-- Existing Supabase data is not copied by this migration.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS audit_users (
  user_id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS identity_links (
  id TEXT PRIMARY KEY,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  audit_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'revoked')),
  linked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  linked_by TEXT,
  status_changed_at TEXT,
  status_changed_by TEXT,
  status_reason TEXT,
  UNIQUE (issuer, subject),
  FOREIGN KEY (audit_user_id) REFERENCES audit_users(user_id)
);

-- One active Access identity per internal account; historical links remain.
CREATE UNIQUE INDEX IF NOT EXISTS ux_identity_links_active_user
  ON identity_links(audit_user_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS ix_identity_links_user_history
  ON identity_links(audit_user_id, linked_at DESC);

CREATE TABLE IF NOT EXISTS identity_audit_events (
  event_id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  target_user_id TEXT,
  identity_link_id TEXT,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('linked', 'suspended', 'reactivated', 'replaced', 'revoked')
  ),
  reason TEXT,
  previous_state TEXT CHECK (previous_state IS NULL OR json_valid(previous_state)),
  new_state TEXT CHECK (new_state IS NULL OR json_valid(new_state)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS ix_identity_audit_events_target
  ON identity_audit_events(target_user_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS identity_audit_events_no_update
BEFORE UPDATE ON identity_audit_events
BEGIN
  SELECT RAISE(ABORT, 'identity_audit_events is append-only');
END;

CREATE TRIGGER IF NOT EXISTS identity_audit_events_no_delete
BEFORE DELETE ON identity_audit_events
BEGIN
  SELECT RAISE(ABORT, 'identity_audit_events is append-only');
END;
