-- MILLA ABOGADOS · Supresión de datos (derechos ARCO) y estados válidos del buzón (21-dic-2026).
-- No modificar una vez aplicada en producción.

-- Momento en que se suprimieron los datos personales de un registro (cancelación ARCO).
ALTER TABLE contact_messages ADD COLUMN suppressed_at TEXT;
ALTER TABLE advisory_requests ADD COLUMN suppressed_at TEXT;

-- SQLite no permite agregar CHECK a una tabla existente: los estados del buzón se validan con triggers.
CREATE TRIGGER IF NOT EXISTS contact_status_insert BEFORE INSERT ON contact_messages
WHEN NEW.status NOT IN ('nuevo','en_revision','respondido','archivado','spam')
BEGIN SELECT RAISE(ABORT, 'estado inválido'); END;

CREATE TRIGGER IF NOT EXISTS contact_status_update BEFORE UPDATE OF status ON contact_messages
WHEN NEW.status NOT IN ('nuevo','en_revision','respondido','archivado','spam')
BEGIN SELECT RAISE(ABORT, 'estado inválido'); END;

-- Limpieza periódica: índice para borrar intentos de acceso antiguos.
CREATE INDEX IF NOT EXISTS idx_admin_attempts_at ON admin_login_attempts (at);
