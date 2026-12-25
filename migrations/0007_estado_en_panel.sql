-- MILLA ABOGADOS · Estado del folio también en el Panel de MILLA (25-dic-2026).
-- No modificar una vez aplicada en producción. Aplicarla ANTES de publicar el Worker que la usa.

-- panel_estado: si el último cambio de estado hecho en la bandeja (cita confirmada o cancelada, mensaje respondido…) ya
-- se ve en el Panel. NULL = no aplica (el folio no ha llegado allá o no ha cambiado); 'pendiente' = falta avisarle;
-- 'hecho' = el Panel lo aplicó; 'sin_registros' = allá ya no hay un registro vigente de ese folio; 'error:<código>' = el
-- último intento falló y el cron lo reintenta; 'rechazado:<código>' = el Panel no lo acepta y no se reintenta.
-- panel_estado_at: momento del último cambio de panel_estado.
ALTER TABLE contact_messages ADD COLUMN panel_estado TEXT;
ALTER TABLE contact_messages ADD COLUMN panel_estado_at TEXT;
ALTER TABLE advisory_requests ADD COLUMN panel_estado TEXT;
ALTER TABLE advisory_requests ADD COLUMN panel_estado_at TEXT;

-- Avisos de estado que el cron debe intentar o reintentar.
CREATE INDEX IF NOT EXISTS idx_contact_panel_estado ON contact_messages (panel_estado_at)
  WHERE suppressed_at IS NULL AND (panel_estado = 'pendiente' OR substr(panel_estado, 1, 6) = 'error:');
CREATE INDEX IF NOT EXISTS idx_advisory_panel_estado ON advisory_requests (panel_estado_at)
  WHERE suppressed_at IS NULL AND (panel_estado = 'pendiente' OR substr(panel_estado, 1, 6) = 'error:');
