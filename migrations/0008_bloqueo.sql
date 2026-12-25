-- MILLA ABOGADOS · Bloqueo de los datos cancelados antes de borrarlos (25-dic-2026).
-- No modificar una vez aplicada en producción. Aplicarla ANTES de publicar el Worker que la usa.

-- La LFPDPPP (arts. 2, fracción III, 10 y 24) y su Reglamento (arts. 107 y 108) piden que la cancelación empiece por un
-- bloqueo: los datos se conservan sólo para responder por su tratamiento, nadie los usa ni los consulta y, al terminar el
-- plazo de prescripción, se borran. Una fila por folio suprimido; la escribe el mismo lote que vacía el folio y la borra
-- el cron cuando vence (src/admin.js: suprimirFila y borrarBloqueados). Si la cancelación llega después del plazo de 12
-- meses y el folio estuvo en el Panel, el bloqueo vuelve a contar desde ese día; `datos` queda en '{}' si aquí ya se habían
-- borrado. Ninguna ruta de la API devuelve `datos`.
CREATE TABLE IF NOT EXISTS datos_bloqueados (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL CHECK (item_type IN ('contact','advisory')),
  reference TEXT NOT NULL,
  motivo TEXT NOT NULL CHECK (motivo IN ('arco','plazo')),
  bloqueado_at TEXT NOT NULL,
  vence_at TEXT NOT NULL,
  datos TEXT NOT NULL,
  UNIQUE (item_type, reference)
);
CREATE INDEX IF NOT EXISTS idx_bloqueados_vence ON datos_bloqueados (vence_at);
