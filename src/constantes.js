// Constantes de texto que comparten el Worker y sus pruebas. Viven aquí y no en worker.js porque el motor de Workers
// sólo acepta funciones u objetos como exportaciones del módulo principal: con un texto exportado, el Worker no arranca.

// Versión del Aviso de Privacidad de /aviso-de-privacidad. Se guarda con cada folio (privacy_version) para acreditar qué
// texto aceptó la persona. Si cambia el Aviso, cambiar aquí la versión en el mismo commit.
export const AVISO_VERSION = '4.4';

// Versiones de la API v2 de Cal.com que su documentación exige por ruta (consultada el 25-dic-2026): 2024-09-04 para
// /v2/slots y 2026-02-25 para crear y cancelar reservas. Con otro valor, Cal.com responde con una versión anterior.
export const CAL_BOOKINGS_VERSION = '2026-02-25';
