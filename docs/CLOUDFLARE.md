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
| Agenda | Cal.com API v2 (opcional) | Si hay clave e ID de evento: horarios libres desde Cal.com y reserva creada allí para confirmar. Sin ellos: agenda local (L–V, 09:00/11:00/13:00/16:00, de mañana a 29 días) con confirmación manual. |
| Antispam | Turnstile + campo trampa + 5 envíos por hora por conexión | Turnstile solo se exige cuando existe el secreto `TURNSTILE_SECRET`. |

## Variables (`wrangler.jsonc`, públicas)

`SITE_HOST`, `MAIL_TO`, `MAIL_FROM`, `TURNSTILE_SITE_KEY`, `CAL_EVENT_ERIKA`, `CAL_EVENT_SOCIOS`, `CAL_EVENT_AMBOS`.

## Secretos (nunca en git ni en el chat)

`TURNSTILE_SECRET`, `RESEND_API_KEY`, `CAL_API_KEY`, `HASH_SALT`. Se cargan desde el Box con `wrangler secret put NOMBRE` por entrada estándar o con `wrangler deploy --secrets-file <archivo>` (archivo con permisos 600 en `~/.config/matriz/`).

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

`npm test` (Node 22.13+; 13 pruebas con D1 simulada en `node:sqlite`), `npm run check` (sintaxis y `wrangler deploy --dry-run`), `npx wrangler dev` para probar en local (`npm run db:migrate:local` antes).

## Bandeja privada (`/bandeja`)

Lectura y seguimiento de mensajes y citas para el equipo: lista con filtros y búsqueda, detalle, cambio de estado, notas internas, historial de cambios y descarga en CSV para Excel. Acceso con correo y contraseña (PBKDF2-SHA256, 100 000 iteraciones), cookie `HttpOnly`, `Secure`, `SameSite=Strict` de 12 horas, bloqueo de 15 minutos tras 8 intentos fallidos y bitácora en `admin_audit`. El titular agrega o desactiva cuentas desde «Mi cuenta». Cancelar o rechazar una cita libera su horario. La primera cuenta se crea desde el Box (no hay registro público).

## Límites conocidos

- No hay enlace de autogestión de citas (reprogramar o cancelar); se pide por correo citando el folio.
- No hay recuperación de contraseña por correo hasta configurar Resend; el titular puede crear otra cuenta o restablecerla desde el Box.
- No se envían acuses por WhatsApp: se quitó la casilla porque no existe integración con Meta.
- La conversión de husos asume Ciudad de México en UTC-6 todo el año (sin horario de verano desde 2022).
