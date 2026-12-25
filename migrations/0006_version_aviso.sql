-- MILLA ABOGADOS · Versión del Aviso de Privacidad aceptada con cada folio (25-dic-2026).
-- No modificar una vez aplicada en producción. Aplicarla ANTES de publicar el Worker que la usa.

-- privacy_version: versión del Aviso publicada cuando la persona marcó la casilla (AVISO_VERSION en src/worker.js).
-- No es un dato personal: la supresión la conserva junto con privacy_accepted, como constancia de la aceptación.
-- NULL = folio registrado antes de esta migración (se aceptó la versión vigente en su fecha de registro).
ALTER TABLE contact_messages ADD COLUMN privacy_version TEXT;
ALTER TABLE advisory_requests ADD COLUMN privacy_version TEXT;
