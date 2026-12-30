# Servidor de MILLA ABOGADOS — qué hace hoy

> Estado al 29-dic-2026. Antes este archivo describía el sistema de ChatGPT Sites como plan de reconstrucción; ya
> está reconstruido y aquí se describe el código vigente. La operación (secretos, publicación, respaldo, bandeja,
> conservación, conexión con el Panel) está en `docs/CLOUDFLARE.md`; el día a día, en `docs/OPERACION.md`.

## Piezas

| Pieza | Qué es |
|---|---|
| Worker `millabogados` | `src/worker.js` (API pública, cabeceras, redirecciones), `src/constantes.js` (versión del Aviso y de la API de Cal.com) y `src/admin.js` (bandeja, conservación, supresión, Panel). Sirve `public/` como archivos estáticos con `run_worker_first`. |
| D1 `millabogados` | Folios de la agenda, mensajes que quedaron guardados del buzón retirado, cuentas de la bandeja, notas y bitácora. Esquema en `migrations/0001…0008`. |
| Cron `7 * * * *` | Cada hora: limpieza (huellas de conexión, intentos de acceso, sesiones vencidas, conservación de 12 meses, fin del bloqueo), reintentos de entrega, de supresión y de estado en el Panel. |
| `PANEL` (Service Binding) | Llama a `panel-milla` sin salir a internet; cada envío va firmado con `MILLA_INTAKE_SECRET`. |
| Turnstile | Verificación de Cloudflare en la agenda y en el acceso a la bandeja; si falta el secreto con la clave pública configurada, el servidor rechaza con 503. |
| Resend (pendiente) | Avisos a la firma y acuse a la persona, en cuanto haya dominio de envío verificado y `RESEND_API_KEY` + `MAIL_FROM`. |
| Cal.com (al final) | Horarios libres y reserva real con `CAL_API_KEY` y `CAL_EVENT_*`; sin ellos, agenda local. Ver `docs/CALCOM.md`. |

## API pública

Todas las respuestas son JSON con `cache-control: no-store` salvo `/api/config`. Los `POST` exigen
`content-type: application/json` y un cuerpo de 32 KB (32 768 bytes) como máximo, y rechazan con 403 un `Origin` distinto
del sitio (sin esa cabecera se aceptan). `HEAD` se responde como `GET`, sin cuerpo.

Los errores llevan `{ ok: false, message }`, con el texto listo para mostrarse. Dos llevan además `code`, y los dos
significan «vuelve al paso de la fecha»: `slot_taken` (409, el horario se ocupó) y `slot_invalid` (400, la fecha o la hora
no es válida, es día de descanso o quedó fuera de la ventana). La página decide por `code`, nunca por el texto.

### `GET /api/config`
`{ turnstileSiteKey }`: la clave pública de Turnstile, o vacía si el secreto no está cargado.

### `/api/contact` — retirada
El Buzón Jurídico ya no existe. La ruta responde `410 { ok: false, message }` a cualquier método, sin leer el cuerpo ni
llamar a Turnstile o a D1. El mensaje manda a la agenda, a WhatsApp o a contacto@millabogados.mx. Los mensajes que ya
estaban guardados siguen en `contact_messages` y conservan todo su ciclo: bandeja, plazos, supresión, bloqueo y Panel.

### `GET /api/advisory?recipient=&start=&end=` — disponibilidad
`recipient`: `erika` (Abogada Titular) o `socios` (Socio Director). Desde el 29-dic-2026 el sitio ya no acepta `ambos`, que apartaba
las dos agendas a la vez; las citas guardadas con ese valor siguen ocupando las dos. Entre `start` y `end` caben 31 días como
máximo (32 fechas contando las dos).
Devuelve los horarios libres por día (`availability`), la fuente (`source`: `local` o `calendar`) y los días de descanso
obligatorio del rango (`closed`). La primera fecha sale de la misma regla que usa el registro.

### `POST /api/advisory` — solicitud de videollamada
- **Campos:** `recipient`, `topic` (lista por agenda), `context` (20 caracteres o más), `requestedDate`, `requestedTime`,
  `name`, `email`, `phone` (opcional), `relatedParties` (opcional), `thirdPartyDataDeclared: true`,
  `privacyAccepted: true`, `source` (lista fija) y `turnstileToken`.
- **Reglas:** campo trampa (`company` o `sitio`), 5 envíos por hora por conexión, máximo dos citas vigentes por correo y 12 citas por
  hora en todo el sitio. Los tres topes se comprueban en la misma sentencia que guarda el folio. El de todo el sitio responde `503` y
  escribe `agenda_saturada` en el registro. El de citas por correo no dice que ese correo ya tiene citas. Un índice único impide que dos personas aparten
  el mismo horario.
- **Agenda local:** lunes a viernes a las 09:00, 11:00, 13:00 y 16:00 (Ciudad de México), sin los días de descanso
  obligatorio. Quien pide en día hábil antes de las 16:00 puede elegir desde el siguiente día hábil; después de esa hora,
  en fin de semana o en día de descanso, desde el segundo día hábil siguiente. La última fecha es 29 días después de hoy.
- **Guarda:** folio `CITA-AAAAMMDD-XXXX` con estado «Por confirmar», la versión del Aviso aceptada (`privacy_version`) y
  una huella seudonimizada de la conexión que se borra a las 24 horas. La hora se guarda como `HH:MM`.
- **Responde:** `201 { ok, reference, delivery }`. Después entrega el folio al Panel y, con Resend, avisa a la firma y manda
  el acuse (como máximo uno cada 24 horas por correo). En los correos la hora se escribe «11 a. m.» o «1 p. m.».
- **Envío repetido:** si en la última hora ya se guardó la misma solicitud (nombre, correo, teléfono, agenda, día, hora, tema y
  relato idénticos), responde `200` con el folio que ya existe, antes de contar los topes. Quien perdió la respuesta por un corte de red no ve
  «ocupado» ni aparta otro horario.
- **Con Cal.com:** crea la reserva allá; si Cal.com no responde en 8 segundos, la cita queda local y el aviso a la
  firma pide revisar el calendario antes de confirmar.

## Bandeja privada (`/bandeja`, `/api/admin/*`)

- **Cuentas:** `titular` y `equipo`. Contraseña con PBKDF2-SHA256, cambio obligatorio de la contraseña inicial,
  Turnstile en el acceso, 8 intentos fallidos por conexión cada 15 minutos y sesión en cookie `HttpOnly`.
  Sólo el titular administra cuentas y suprime datos. Cambiar la contraseña cierra todas las sesiones de la cuenta y abre una nueva.
- **Búsqueda:** lo que se busca viaja en el cuerpo de `POST /api/admin/items`, porque suele ser un nombre y la dirección queda en los
  registros. `GET` sólo acepta los filtros.
- **Rutas:** `login`, `logout`, `session`, `password`, `summary`, `items`, `item`, `item/status`, `item/note`,
  `item/suppress`, `item/panel-supresion`, `manual`, `revision`, `item/manual`, `export`, `users`, `users/active`.
- **Pantalla:** abre en «Citas». «Mensajes» sólo aparece si hay mensajes guardados del buzón retirado, o al abrir uno desde
  los pendientes.
- **Estados de los mensajes guardados:** Nuevo · En revisión · Respondido · Archivado · No deseado.
- **Estados de las citas:** Por confirmar · Confirmada · No confirmada · Cancelada · Realizada · No asistió.
- **Bitácora:** cada acceso, cambio de estado, nota, exportación, supresión y su respuesta en el Panel queda en `admin_audit`.
  La entrega de un folio no va ahí: su resultado está en `panel_status` y `panel_at` del folio.
- **Estado en el Panel:** cada cambio de estado se avisa solo al Panel de MILLA y, si no lo toma, se reintenta cada hora.

## Datos (D1)

| Tabla | Contenido |
|---|---|
| `contact_messages` | Mensajes del buzón retirado (ya no entra ninguno): datos de contacto, relato, personas relacionadas, origen, estado, correos, entrega, estado y supresión en el Panel, supresión local y versión del Aviso aceptada. |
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
- El Aviso de Privacidad (versión 4.8) describe exactamente este tratamiento. Si el código cambia lo que hace con los
  datos, el Aviso cambia en el mismo commit y `AVISO_VERSION` sube con él.

## Lo que no se reconstruyó del sistema anterior, y por qué

- **Asistente con modelo de IA en el sitio:** mandaría relatos jurídicos a un proveedor de IA que el Aviso no prevé.
  Si Emi lo pide, primero cambia el Aviso y se decide el proveedor.
- **Editor de contenido en línea:** el contenido se cambia en este repositorio, con registro y revisión.
- **Firmas electrónicas y expedientes:** viven en el Panel de MILLA, no en el sitio.
