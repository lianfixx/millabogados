-- MILLA ABOGADOS · Entrega de buzón y citas al Panel de MILLA (22-dic-2026).
-- Patrón «outbox»: D1 del sitio sigue siendo la fuente; el Worker envía cada folio al Panel y anota el resultado.
-- No modificar una vez aplicada en producción.

-- panel_status: NULL = pendiente de entregar; 'entregado' = el Panel respondió 201 o 200 (duplicado);
-- 'error:<código>' = el último intento falló y el cron lo reintenta; 'omitido:anterior' = registro previo a esta
-- migración, que no se envía solo (para reenviarlo: UPDATE … SET panel_status = NULL WHERE reference = '…').
-- panel_at: momento del último intento.
ALTER TABLE contact_messages ADD COLUMN panel_status TEXT;
ALTER TABLE contact_messages ADD COLUMN panel_at TEXT;
ALTER TABLE advisory_requests ADD COLUMN panel_status TEXT;
ALTER TABLE advisory_requests ADD COLUMN panel_at TEXT;

-- Lo recibido antes de existir la conexión no entra al Panel por sí solo: se decide a mano, folio por folio.
UPDATE contact_messages SET panel_status = 'omitido:anterior';
UPDATE advisory_requests SET panel_status = 'omitido:anterior';

-- Pendientes y fallidos que el cron debe reintentar (las filas suprimidas nunca se entregan).
CREATE INDEX IF NOT EXISTS idx_contact_panel_pendiente ON contact_messages (panel_at, created_at)
  WHERE (panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:') AND suppressed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_advisory_panel_pendiente ON advisory_requests (panel_at, created_at)
  WHERE (panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:') AND suppressed_at IS NULL;
