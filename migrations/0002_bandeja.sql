-- MILLA ABOGADOS · Bandeja privada (30-nov-2026): cuentas del equipo, sesiones, notas internas y bitácora.
-- No modificar una vez aplicada en producción.

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'equipo' CHECK (role IN ('titular','equipo')),
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  password_changed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES admin_users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_user ON admin_sessions (user_id);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  email TEXT NOT NULL,
  ok INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_attempts_ip ON admin_login_attempts (ip_hash, at);
CREATE INDEX IF NOT EXISTS idx_admin_attempts_email ON admin_login_attempts (email, at);

CREATE TABLE IF NOT EXISTS admin_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL CHECK (item_type IN ('contact','advisory')),
  reference TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES admin_users(id),
  created_at TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_notes_ref ON admin_notes (item_type, reference);

CREATE TABLE IF NOT EXISTS admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  user_id INTEGER,
  action TEXT NOT NULL,
  item_type TEXT,
  reference TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_ref ON admin_audit (item_type, reference);

-- Momento del último cambio de estado, para ordenar y dar seguimiento.
ALTER TABLE contact_messages ADD COLUMN updated_at TEXT;
ALTER TABLE advisory_requests ADD COLUMN updated_at TEXT;
