-- MILLA ABOGADOS · Buzón Jurídico y solicitudes de asesoría virtual.
-- Migración inicial (30-nov-2026). No modificar una vez aplicada en producción: crear 0002_… para cambios.

CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  category TEXT NOT NULL,
  matter TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  related_parties TEXT NOT NULL DEFAULT '',
  third_party_declared INTEGER NOT NULL DEFAULT 0,
  privacy_accepted INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'Directo',
  ip_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'nuevo',
  email_status TEXT
);
CREATE INDEX IF NOT EXISTS idx_contact_created ON contact_messages (created_at);
CREATE INDEX IF NOT EXISTS idx_contact_ip ON contact_messages (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS advisory_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  recipient TEXT NOT NULL CHECK (recipient IN ('erika','socios','ambos')),
  topic TEXT NOT NULL,
  requested_date TEXT NOT NULL,
  requested_time TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  context TEXT NOT NULL,
  related_parties TEXT NOT NULL DEFAULT '',
  third_party_declared INTEGER NOT NULL DEFAULT 0,
  privacy_accepted INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'Directo',
  ip_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected','cancelled','completed','no_show')),
  cal_status TEXT,
  cal_booking_uid TEXT,
  email_status TEXT
);
CREATE INDEX IF NOT EXISTS idx_advisory_date ON advisory_requests (requested_date, requested_time);
CREATE INDEX IF NOT EXISTS idx_advisory_ip ON advisory_requests (ip_hash, created_at);
-- Evita que dos solicitudes vigentes tomen el mismo horario de la misma agenda (carrera entre envíos).
CREATE UNIQUE INDEX IF NOT EXISTS uniq_advisory_slot ON advisory_requests (recipient, requested_date, requested_time)
  WHERE status IN ('pending','confirmed');
