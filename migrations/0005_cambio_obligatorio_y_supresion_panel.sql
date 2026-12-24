-- MILLA ABOGADOS · Cambio obligatorio de la contraseña inicial, supresión ARCO también en el Panel, tipo de supresión
-- y pendientes manuales (22-dic-2026).
-- No modificar una vez aplicada en producción. Aplicarla ANTES de publicar el Worker que la usa.

-- must_change = 1: la cuenta entra con una contraseña que otra persona conoce (alta desde el Box o desde «Mi cuenta»,
-- o restablecimiento) y sólo puede cambiarla y salir hasta que la cambie. changePassword la pone en 0.
ALTER TABLE admin_users ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0;
-- Las cuentas que nunca han cambiado su contraseña inicial (la fecha de cambio es la de alta) deben cambiarla.
UPDATE admin_users SET must_change = 1 WHERE password_changed_at = created_at;

-- panel_supresion: estado de la supresión en el Panel de MILLA de un folio suprimido aquí por cancelación ARCO que ya
-- había llegado (o pudo llegar) allá. NULL = no aplica; 'pendiente' = falta llamar a /api/intake/suprimir; 'hecho' = el
-- Panel confirmó (si conservó registros ya ligados a otros, la tarea de revisarlos queda en pendiente_manual);
-- 'error:<código>' = el último intento falló y el cron lo reintenta. panel_supresion_at: momento del último cambio.
ALTER TABLE contact_messages ADD COLUMN panel_supresion TEXT;
ALTER TABLE contact_messages ADD COLUMN panel_supresion_at TEXT;
ALTER TABLE advisory_requests ADD COLUMN panel_supresion TEXT;
ALTER TABLE advisory_requests ADD COLUMN panel_supresion_at TEXT;

-- supresion_tipo: 'arco' (la bandeja, a petición de la persona) o 'plazo' (el cron de conservación). La supresión por
-- plazo no se propaga al Panel: el cliente creado desde un folio puede seguir en atención allá, con documentos y
-- asuntos; si el folio llegó, pudo llegar o se pidió registrarlo a mano, queda como tarea a mano revisar si lo de allá
-- sigue siendo necesario y, si no, suprimirlo en Ajustes › Papelera. NULL = no suprimido.
ALTER TABLE contact_messages ADD COLUMN supresion_tipo TEXT;
ALTER TABLE advisory_requests ADD COLUMN supresion_tipo TEXT;
-- pendiente_manual: lo que la supresión no pudo hacer sola y falta hacer a mano (correos, Cal.com, lo que el equipo
-- registró aparte en el Panel), sin datos personales. NULL = nada o ya atendido (lo marca el titular en la bandeja).
ALTER TABLE contact_messages ADD COLUMN pendiente_manual TEXT;
ALTER TABLE advisory_requests ADD COLUMN pendiente_manual TEXT;

-- Folios suprimidos antes de esta migración: sólo existía la supresión ARCO de la bandeja. Si el folio llegó (o pudo
-- llegar) al Panel, su bitácora pedía borrarlo allá a mano; ahora se pide al Panel (es idempotente: si ya se borró,
-- responde «sin_registros»). Misma condición que PANEL_ALCANZADO_SQL en src/admin.js.
UPDATE contact_messages SET supresion_tipo = 'arco' WHERE suppressed_at IS NOT NULL;
UPDATE advisory_requests SET supresion_tipo = 'arco' WHERE suppressed_at IS NOT NULL;
UPDATE contact_messages SET panel_supresion = 'pendiente', panel_supresion_at = suppressed_at
  WHERE suppressed_at IS NOT NULL AND (panel_status = 'entregado' OR (substr(panel_status, 1, 6) = 'error:'
    AND panel_status NOT IN ('error:400', 'error:401', 'error:404', 'error:503')));
UPDATE advisory_requests SET panel_supresion = 'pendiente', panel_supresion_at = suppressed_at
  WHERE suppressed_at IS NOT NULL AND (panel_status = 'entregado' OR (substr(panel_status, 1, 6) = 'error:'
    AND panel_status NOT IN ('error:400', 'error:401', 'error:404', 'error:503')));

-- Supresiones en el Panel que el cron debe intentar o reintentar.
CREATE INDEX IF NOT EXISTS idx_contact_panel_supresion ON contact_messages (panel_supresion_at)
  WHERE suppressed_at IS NOT NULL AND (panel_supresion = 'pendiente' OR substr(panel_supresion, 1, 6) = 'error:');
CREATE INDEX IF NOT EXISTS idx_advisory_panel_supresion ON advisory_requests (panel_supresion_at)
  WHERE suppressed_at IS NOT NULL AND (panel_supresion = 'pendiente' OR substr(panel_supresion, 1, 6) = 'error:');

-- Pendientes manuales de supresiones que la bandeja cuenta y lista.
CREATE INDEX IF NOT EXISTS idx_contact_pendiente_manual ON contact_messages (suppressed_at) WHERE pendiente_manual IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_advisory_pendiente_manual ON advisory_requests (suppressed_at) WHERE pendiente_manual IS NOT NULL;

-- Conservación: el cron busca folios cerrados por fecha de última actualización.
CREATE INDEX IF NOT EXISTS idx_contact_conservacion ON contact_messages (status, updated_at) WHERE suppressed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_advisory_conservacion ON advisory_requests (status, updated_at) WHERE suppressed_at IS NULL;
