# Servidor de MILLA ABOGADOS — qué hace hoy

> Estado al 25-dic-2026. Antes este archivo describía el sistema de ChatGPT Sites como plan de reconstrucción; ya
> está reconstruido y aquí se describe el código vigente. La operación (secretos, publicación, respaldo, bandeja,
> conservación, conexión con el Panel) está en `docs/CLOUDFLARE.md`; el día a día, en `docs/OPERACION.md`.

## Piezas

| Pieza | Qué es |
|---|---|
| Worker `millabogados` | `src/worker.js` (API pública, cabeceras, redirecciones), `src/constantes.js` (versión del Aviso y de la API de Cal.com) y `src/admin.js` (bandeja, conservación, supresión, Panel). Sirve `public/` como archivos estáticos con `run_worker_first`. |
| D1 `millabogados` | Folios del buzón y de la agenda, cuentas de la bandeja, notas y bitácora. Esquema en `migrations/0001…0008`. |
| Cron `7 * * * *` | Cada hora: limpieza (huellas de conexión, intentos de acceso, sesiones vencidas, conservación de 12 meses, fin del bloqueo), reintentos de entrega, de supresión y de estado en el Panel. |
| `PANEL` (Service Binding) | Llama a `panel-milla` sin salir a internet; cada envío va firmado con `MILLA_INTAKE_SECRET`. |
| Turnstile | Verificación de Cloudflare en los dos formularios; si falta el secreto con la clave pública configurada, el servidor rechaza con 503. |
| Resend (pendiente) | Avisos a la firma y acuse al remitente, en cuanto haya dominio de envío verificado y `RESEND_API_KEY` + `MAIL_FROM`. |
| Cal.com (al final) | Horarios libres y reserva real con `CAL_API_KEY` y `CAL_EVENT_*`; sin ellos, agenda local. Ver `docs/CALCOM.md`. |

## API pública

Todas las respuestas son JSON con `cache-control: no-store` salvo `/api/config`. Los `POST` exigen
`content-type: application/json` y un cuerpo de 32 KB (32 768 bytes) como máximo, y rechazan con 403 un `Origin` distinto
del sitio (sin esa cabecera se aceptan). `HEAD` se responde como `GET`, sin cuerpo.

### `GET /api/config`
`{ turnstileSiteKey }`: la clave pública de Turnstile, o vacía si el secreto no está cargado.

### `POST /api/contact` — Buzón Jurídico
- **Campos:** `category` (Consulta inicial · Sugerencia para la firma · Seguimiento de atención · Alianza o asunto
  corporativo), `matter` (sólo en consulta: Corporativo · Civil y Familiar · Laboral y Mercantil · Fiscal · Amparo ·
  Otra / Por identificar), `name`, `email`, `phone` (opcional), `message`, `relatedParties` (opcional),
  `thirdPartyDataDeclared` (obligatoria en consulta), `privacyAccepted: true`, `source` (lista fija), `turnstileToken`.
- **Reglas:** relato de 80 caracteres o más en consulta inicial y 20 en lo demás; campo trampa; 5 envíos por hora por
  conexión, comprobados en la misma sentencia que guarda el folio.
- **Guarda:** folio `FOLIO-AAAAMMDD-XXXX`, la versión del Aviso aceptada (`privacy_version`) y una huella
  seudonimizada de la conexión que se borra a las 24 horas.
- **Responde:** `201 { ok, reference, delivery }`. Después entrega el folio al Panel y, con Resend, avisa a la firma
  y manda el acuse (como máximo uno cada 24 horas por correo).

### `GET /api/advisory?recipient=&start=&end=` — disponibilidad
`recipient`: `erika` (Abogada Titular), `socios` (Socio Director) o `ambos`. Entre `start` y `end` caben 31 días como
máximo (32 fechas contando las dos).
Devuelve los horarios libres por día, la fuente (`local` o `calendar`) y los días de descanso obligatorio del rango.

### `POST /api/advisory` — solicitud de videollamada
- **Campos:** los comunes del buzón más `recipient`, `topic` (lista por agenda), `context` (20 caracteres o más),
  `requestedDate`, `requestedTime`.
- **Agenda local:** lunes a viernes, de mañana a 29 días, 09:00 · 11:00 · 13:00 · 16:00 (Ciudad de México), sin los
  días de descanso obligatorio. Un índice único impide que dos personas aparten el mismo horario. Máximo dos citas
  vigentes por correo.
- **Guarda:** folio `CITA-AAAAMMDD-XXXX` con estado «Por confirmar» y la versión del Aviso aceptada.
- **Con Cal.com:** crea la reserva allá; si Cal.com no responde en 8 segundos, la cita queda local y el aviso a la
  firma pide revisar el calendario antes de confirmar.

## Bandeja privada (`/bandeja`, `/api/admin/*`)

- **Cuentas:** `titular` y `equipo`. Contraseña con PBKDF2-SHA256, cambio obligatorio de la contraseña inicial,
  Turnstile en el acceso, 8 intentos fallidos por conexión cada 15 minutos y sesión en cookie `HttpOnly`.
  Sólo el titular administra cuentas y suprime datos.
- **Rutas:** `login`, `logout`, `session`, `password`, `summary`, `items`, `item`, `item/status`, `item/note`,
  `item/suppress`, `item/panel-supresion`, `manual`, `revision`, `item/manual`, `export`, `users`, `users/active`.
- **Estados del buzón:** Nuevo · En revisión · Respondido · Archivado · No deseado.
- **Estados de las citas:** Por confirmar · Confirmada · No confirmada · Cancelada · Realizada · No asistió.
- **Bitácora:** cada acceso, cambio de estado, nota, exportación, supresión y su respuesta en el Panel queda en `admin_audit`.
  La entrega de un folio no va ahí: su resultado está en `panel_status` y `panel_at` del folio.
- **Estado en el Panel:** cada cambio de estado se avisa solo al Panel de MILLA y, si no lo toma, se reintenta cada hora.

## Datos (D1)

| Tabla | Contenido |
|---|---|
| `contact_messages` | Folios del buzón: datos de contacto, relato, personas relacionadas, origen, estado, correos, entrega, estado y supresión en el Panel, supresión local y versión del Aviso aceptada. |
| `advisory_requests` | Folios de citas: los mismos datos más agenda, tema, fecha, hora y estado de Cal.com. |
| `admin_users`, `admin_sessions`, `admin_login_attempts` | Cuentas, sesiones e intentos de acceso de la bandeja. |
| `admin_notes`, `admin_audit` | Notas internas por folio y bitácora. |
| `datos_bloqueados` | Lo retirado de cada folio suprimido, durante 5 años. Ninguna ruta lo devuelve. |

## Datos personales

- Conservación: un folio cerrado se suprime en el sitio 12 meses después de su última actividad; los abiertos nunca.
  Se conservan el folio, las fechas, el tipo de mensaje y la materia (o la agenda, el tema y el horario) y la bitácora,
  que dice el estado que tenía; un mensaje del buzón queda «Archivado» y una cita conserva su estado. El Panel no se toca y
  queda la tarea de revisarlo allá.
- Bloqueo: al suprimir, por plazo o por ARCO, los datos salen del folio y quedan 5 años en `datos_bloqueados`, sin uso ni
  consulta; después el cron los borra. La ficha sólo dice hasta cuándo. En el Panel, lo que el equipo editó queda
  bloqueado en su papelera el mismo tiempo.
- Supresión ARCO desde la bandeja, propagada al Panel, que conserva para revisión lo ligado y lo que tiene documentos; lo que no se puede hacer solo queda como pendiente manual.
- El Aviso de Privacidad (versión 4.5) describe exactamente este tratamiento. Si el código cambia lo que hace con los
  datos, el Aviso cambia en el mismo commit y `AVISO_VERSION` sube con él.

## Lo que no se reconstruyó del sistema anterior, y por qué

- **Asistente con modelo de IA en el sitio:** mandaría relatos jurídicos a un proveedor de IA que el Aviso no prevé.
  Si Emi lo pide, primero cambia el Aviso y se decide el proveedor.
- **Editor de contenido en línea:** el contenido se cambia en este repositorio, con registro y revisión.
- **Firmas electrónicas y expedientes:** viven en el Panel de MILLA, no en el sitio.
