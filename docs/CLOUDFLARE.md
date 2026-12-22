# MILLA ABOGADOS en Cloudflare

Actualizado: 30 de noviembre de 2026. Sustituye el alojamiento en ChatGPT/OpenAI Sites (`millabogados.com`) por un Worker de Cloudflare en la cuenta de Emi. Dominio final previsto: `millabogados.mx` (pendiente de conectar).

## Qué corre dónde

| Pieza | Dónde | Qué hace |
|---|---|---|
| Sitio | `public/` (Workers Static Assets) | Inicio, 5 páginas de servicios, Aviso de Privacidad, Términos, 404, sitemap y robots. Mismo marcado y estilos que la versión en línea, sin React. |
| Comportamiento | `public/assets/app.js` | Menú, navegación activa, Buzón Jurídico, calendario de asesoría virtual, Turnstile y borradores en la pestaña (`sessionStorage`). |
| API | `src/worker.js` | `GET /api/config`, `POST /api/contact`, `GET/POST /api/advisory`; cabeceras de seguridad; `www` → dominio; `noindex` fuera del dominio final. |
| Base de datos | D1 `millabogados` (`migrations/`) | `contact_messages` y `advisory_requests`, con folio, hash de IP (no la IP) y estado. |
| Correo | Resend (opcional) | Aviso a la firma y acuse al remitente. Sin clave: los registros se guardan igual y la firma los consulta en D1. |
| Agenda | Cal.com API v2 (opcional) | Si hay clave e ID de evento: horarios libres desde Cal.com y reserva creada allí para confirmar. Sin ellos, o si Cal.com no responde en 8 s: agenda local (L–V sin días inhábiles, 09:00/11:00/13:00/16:00, de mañana a 29 días) con confirmación manual. Si fue porque Cal.com no respondió, la cita queda con `cal_status = 'sin_consulta'` y el correo a la firma pide verificar en el calendario que el horario esté libre antes de confirmar. |
| Panel de MILLA | Worker `panel-milla` por Service Binding (`PANEL`) | Cada folio del buzón y de la agenda llega al Panel como prospecto. Ver «Conexión con el Panel de MILLA». |
| Antispam | Turnstile + campo trampa + 5 envíos por hora por conexión | Turnstile solo se exige cuando existe el secreto `TURNSTILE_SECRET`. |

## Variables (`wrangler.jsonc`, públicas)

`SITE_HOST`, `MAIL_TO`, `MAIL_FROM`, `TURNSTILE_SITE_KEY`, `CAL_EVENT_ERIKA`, `CAL_EVENT_SOCIOS`, `CAL_EVENT_AMBOS`.

## Secretos (nunca en git ni en el chat)

`TURNSTILE_SECRET`, `RESEND_API_KEY`, `CAL_API_KEY`, `HASH_SALT`, `MILLA_INTAKE_SECRET`. Se cargan desde el Box con `wrangler secret put NOMBRE` por entrada estándar o con `wrangler deploy --secrets-file <archivo>` (archivo con permisos 600 en `~/.config/matriz/`).

## Publicar (desde el Box «main»)

```sh
git clone -b claude/gallant-knuth-m2wp1y https://github.com/lianfixx/millabogados ~/millabogados && cd ~/millabogados
npm ci
npx wrangler d1 create millabogados          # copiar database_id a wrangler.jsonc
npx wrangler d1 migrations apply millabogados --remote
umask 077; printf 'HASH_SALT=%s\n' "$(openssl rand -hex 32)" > ~/.config/matriz/millabogados.env
npx wrangler deploy --secrets-file ~/.config/matriz/millabogados.env
```

Comprobar después: `/`, `/servicios/fiscal`, `/aviso-de-privacidad`, `/api/config`, `/api/advisory?recipient=erika&start=…&end=…`, un envío de prueba del buzón y otro de la agenda con datos ficticios (y borrarlos de D1 después).

## Conectar el dominio `millabogados.mx` (cuando Emi lo decida)

1. Agregar la zona a la cuenta de Cloudflare (o cambiar los servidores de nombres en el registrador). Cambiar DNS requiere el «sí» de Emi.
2. En el Worker, dominios personalizados: `millabogados.mx` **y** `www.millabogados.mx` (los dos antes de quitar registros viejos; ver bitácora de APJ en `lianfixx/cloudfare`).
3. Turnstile: añadir el dominio al widget.
4. Resend: verificar el dominio de envío (registros DKIM/SPF que Emi agrega) y poner `MAIL_FROM`, p. ej. `MILLA ABOGADOS <avisos@millabogados.mx>`.
5. Search Console: verificar por TXT y enviar `https://millabogados.mx/sitemap.xml`.
6. Probar la vista previa en developers.facebook.com/tools/debug, linkedin.com/post-inspector y WhatsApp.

## Pruebas

`npm test` (Node 22.13+; 54 pruebas con D1 simulada en `node:sqlite` y un Panel simulado que verifica la firma), `npm run check` (sintaxis y `wrangler deploy --dry-run`), `npx wrangler dev` para probar en local (`npm run db:migrate:local` antes).

## Bandeja privada (`/bandeja`)

Lectura y seguimiento de mensajes y citas para el equipo: lista con filtros y búsqueda, detalle, cambio de estado, notas internas, historial de cambios y descarga en CSV para Excel. Acceso con correo y contraseña (PBKDF2-SHA256, 100 000 iteraciones), cookie `HttpOnly`, `Secure`, `SameSite=Strict` de 12 horas, bloqueo de 15 minutos tras 8 intentos fallidos y bitácora en `admin_audit`. El titular agrega o desactiva cuentas desde «Mi cuenta». Cancelar o rechazar una cita libera su horario. La primera cuenta se crea desde el Box (no hay registro público).

## Conexión con el Panel de MILLA

Cada mensaje del Buzón Jurídico y cada solicitud de asesoría se envía al Panel de despacho de MILLA (Worker `panel-milla`, instancia propia de MILLA; la de Castorena no se toca).

- **Transporte.** Service Binding `PANEL` → `panel-milla` en `wrangler.jsonc` (`services`). La petición va de Worker a Worker sin pasar por internet: `POST https://panel-milla.internal/api/intake`. Un `fetch` normal entre Workers `*.workers.dev` de la misma cuenta no sirve (error 1042), por eso el binding.
- **Firma.** Secreto compartido `MILLA_INTAKE_SECRET` (al menos 32 bytes aleatorios, p. ej. `openssl rand -hex 32`), **el mismo valor en los dos Workers**, cargado como secreto (`wrangler secret put MILLA_INTAKE_SECRET` por entrada estándar o `--secrets-file`; nunca en la línea de comandos ni en git). Cabeceras: `x-fecha` (segundos desde 1970) y `x-firma` = HMAC-SHA256 en hexadecimal de `x-fecha + "." + cuerpo`. El Panel rechaza firmas malas o con más de 300 s de diferencia (401). **La clave HMAC son los bytes UTF-8 del valor tal como se guardó**, sin decodificarlo de hexadecimal ni de base64; el Panel debe usar la misma regla o todas las firmas darán 401.
- **Cuerpo.** `folio`, `tipo` (`buzon` o `cita`), `recibido`, `nombre`, `correo`, `telefono`, `categoria`, `materia`, `mensaje`, `personas_relacionadas`, `origen` y `cita` (`null` en el buzón; en la agenda `{fecha, hora, agenda: erika|socios|ambos, tema}`). Sin dato, cadena vacía; nada se completa por inferencia. La huella de conexión (`ip_hash`) no se envía.
- **Qué llega a cada apartado del Panel.** Buzón (`FOLIO-…`): un cliente como prospecto (nombre, correo, teléfono, personas relacionadas y una nota con categoría, materia, canal de origen y folio) y una tarea «Responder» con el mensaje. Agenda (`CITA-…`): el cliente y un evento de Agenda con fecha y hora de Ciudad de México, agenda (Abogada Titular, Socio Director o ambos), tema y síntesis, pendiente de confirmar. El Panel no fusiona por nombre; el detalle lo define su ruta `/api/intake`.
- **Entrega y reintentos («outbox»).** D1 del sitio sigue siendo la fuente. Tras guardar el folio, el Worker lo envía en segundo plano (`ctx.waitUntil`, límite de 8 s) y anota el resultado en `panel_status`/`panel_at` (`migrations/0004_panel.sql`): vacío = pendiente, `entregado` (201 con `{"status":"creado"}` o 200 con `{"status":"duplicado"}`: cuentan el código y el cuerpo), `error:<código>` (`error:401`, `error:404`, `error:503`, `error:302`, `error:red`, `error:tiempo`, `error:respuesta` si el cuerpo no es el del contrato…). Las redirecciones no se siguen (`redirect: 'manual'`), así una página de acceso que responda 200 no cuenta como entrega. El cron de cada hora reintenta hasta 20 pendientes o con error, primero los nunca intentados; si el Panel está apagado (503), rechaza la firma (401), no tiene la ruta (404), redirige, contesta fuera del contrato o no responde, se detiene hasta la siguiente hora. Un 400 o un 500 se tratan como problema del folio y la corrida sigue. Reenviar es seguro: el Panel responde «duplicado» si el folio ya existía.
- **Apagado por omisión.** Sin el binding o sin `MILLA_INTAKE_SECRET` no se envía nada, la respuesta al visitante no cambia y los folios quedan pendientes. Del lado del Panel, `/api/intake` responde 503 mientras falten `MILLA_INTAKE_SECRET` o `INTAKE_FIRM_ID`.
- **Registros anteriores.** La migración 0004 marca lo recibido antes como `omitido:anterior`: no se envía solo. Para mandar uno: `UPDATE contact_messages SET panel_status = NULL WHERE reference = 'FOLIO-…' AND suppressed_at IS NULL;` (o `advisory_requests` para una cita).
- **Citas canceladas o no confirmadas.** Una cita en estado «Cancelada» o «No confirmada» no se envía ni la reintenta el cron (crearía un evento pendiente en un horario ya liberado). Su `panel_status` no cambia: si se reactiva, el cron la entrega.
- **Supresión (ARCO).** Una fila suprimida nunca se entrega ni se reintenta. Al suprimir, la bandeja pide borrar también en el Panel el cliente y la tarea o el evento cuando el folio se entregó, y pide buscarlo por el folio cuando el envío no se confirmó pero pudo llegar (tiempo agotado, error de red, 5xx o respuesta fuera del contrato). Un 400, 401, 404 o 503 del Panel es un rechazo antes de escribir y no pide nada.
- **Cambios en la bandeja después de la entrega.** El contrato no prevé actualizaciones: si una cita entregada (o que pudo llegar) se cancela o no se confirma en la bandeja, la respuesta trae en `pendientes` «Cancela también en el Panel de MILLA el evento…» y el aviso queda en la bitácora del folio. Si la supresión o la cancelación ocurre mientras el folio se está enviando, el Worker anota el resultado y deja el aviso en la bitácora del folio como «Panel de MILLA».
- **Consultar el estado.** `npx wrangler d1 execute millabogados --remote --command "SELECT panel_status, COUNT(*) FROM contact_messages GROUP BY 1"` (y lo mismo con `advisory_requests`). Los errores del Worker aparecen como `panel_entrega` con el tipo y el código, sin datos personales.
- **Para activarlo.** 1) Aplicar `0004_panel.sql` (`npm run db:migrate:remote`). 2) Desplegar el Panel con su ruta `/api/intake`, `INTAKE_FIRM_ID` y el secreto. 3) Cargar el mismo secreto en este Worker y desplegar. 4) Enviar un folio de prueba con datos ficticios, comprobar que aparece en el Panel y que `panel_status` dice `entregado`, y borrar la prueba en los dos lados. Antes de recibir datos reales: confirmar que el asistente con modelo esté apagado en `panel-milla` y que el Aviso de Privacidad cubra el registro en el sistema interno del despacho.

## Días inhábiles

La agenda no ofrece ni acepta los días de descanso obligatorio del artículo 74 de la Ley Federal del Trabajo, calculados por año en `src/worker.js` (`diasInhabiles`): 1 de enero; primer lunes de febrero; tercer lunes de marzo; 1 de mayo; 16 de septiembre; tercer lunes de noviembre; 1 de octubre cada seis años cuando hay transmisión del Poder Ejecutivo Federal (2024, 2030…; fracción VII reformada en el DOF del 30-09-2024), y 25 de diciembre. La fracción IX (jornada electoral) cae en domingo, que la agenda ya excluye. No incluye cierres propios de la firma (por ejemplo, 24 o 31 de diciembre): si Emi decide alguno, se agrega aparte y se documenta como decisión de la firma, no como ley.

- `GET /api/advisory` devuelve `closed`: las fechas inhábiles dentro del rango pedido, para que el calendario las deshabilite.
- `POST /api/advisory` con una de esas fechas responde 400: «Ese día es de descanso obligatorio por ley (artículo 74 de la Ley Federal del Trabajo)…».
- Pruebas: 2026 (1-ene, 2-feb, 16-mar, 1-may, 16-sep, 16-nov, 25-dic) y 2027 (1-ene, 1-feb, 15-mar, 1-may, 16-sep, 15-nov, 25-dic).

## Límites conocidos

- El Panel de MILLA no recibe cambios posteriores del sitio (cancelaciones, reactivaciones, supresiones): se hacen a mano en el Panel siguiendo el aviso de la bandeja. La pantalla de la bandeja muestra hoy los avisos de la supresión; los del cambio de estado se ven en la bitácora del folio (la respuesta ya los trae en `pendientes`, falta mostrarlos en la pantalla).
- Queda un margen de milisegundos sin aviso: si la bandeja lee el folio, el Panel confirma la entrega y la bandeja escribe el cambio, todo en ese orden, ningún lado deja el aviso.

- No hay enlace de autogestión de citas (reprogramar o cancelar); se pide por correo citando el folio.
- No hay recuperación de contraseña por correo hasta configurar Resend; el titular puede crear otra cuenta o restablecerla desde el Box.
- No se envían acuses por WhatsApp: se quitó la casilla porque no existe integración con Meta.
- La conversión de husos asume Ciudad de México en UTC-6 todo el año (sin horario de verano desde 2022).
