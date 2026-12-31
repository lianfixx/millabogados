# MILLA ABOGADOS en Cloudflare

Actualizado: 31 de diciembre de 2026. Sustituye el alojamiento en ChatGPT/OpenAI Sites (`millabogados.com`) por un Worker de Cloudflare en la cuenta de Emi. Dominio de la firma: `millabogados.mx`, registrado el 30-dic-2026 en IONOS, con su DNS preparado en Cloudflare.

## Qué corre dónde

| Pieza | Dónde | Qué hace |
|---|---|---|
| Sitio | `public/` (Workers Static Assets) | Inicio con la agenda en la sección Asesoría virtual, `/servicios` y sus 5 áreas, `/diferenciadores`, Aviso de Privacidad, Términos, 404, sitemap y robots. HTML, CSS y JavaScript propios, sin React ni compilador. |
| Comportamiento | `public/assets/app.js` | Menú, la agenda de asesoría virtual en tres pasos (el único formulario del sitio), Turnstile y el borrador en la pestaña (`sessionStorage`). |
| API | `src/worker.js` | `GET /api/config` y `GET/POST /api/advisory`. `/api/contact`, la ruta del formulario que se retiró el 29-dic-2026, responde 410 sin leer lo que le manden. También pone las cabeceras de seguridad; `www` → dominio; `noindex` fuera del dominio final. |
| Base de datos | D1 `millabogados` (`migrations/`) | `advisory_requests` guarda las citas, con folio, hash de IP (no la IP) y estado. `contact_messages` ya no recibe nada: se conserva, con su paso por la bandeja y el Panel, por los mensajes que pudiera tener guardados. No se borra; el 29-dic-2026 tenía 0. |
| Correo | Resend (apagado mientras `MAIL_FROM` esté vacío) | Aviso a la firma y acuse a quien pidió la cita. Sin clave o sin remitente no se envía nada: los registros se guardan igual y la firma los consulta en la bandeja. Ver «Correo automático». |
| Agenda | Cal.com API v2 (opcional) | Si hay clave e ID de evento: horarios libres desde Cal.com y reserva creada allí para confirmar. Sin ellos, o si Cal.com no responde en 8 s: agenda local (L–V sin días inhábiles, 09:00/11:00/13:00/16:00, desde la primera fecha según la hora y hasta 29 días; ver «Qué fechas ofrece la agenda») con confirmación manual. Si fue porque Cal.com no respondió, la cita queda con `cal_status = 'sin_consulta'` y el correo a la firma pide verificar en el calendario que el horario esté libre antes de confirmar. |
| Panel de MILLA | Worker `panel-milla` por Service Binding (`PANEL`) | Cada cita llega al Panel como prospecto, con su reunión. El estado que se marca en la bandeja también llega. Ver «Conexión con el Panel de MILLA». |
| Antispam | Turnstile + campo trampa + 5 envíos por hora por conexión + 2 citas vigentes por correo + 12 citas por hora en todo el sitio | Turnstile se exige siempre que `TURNSTILE_SITE_KEY` esté configurada (lo está en `wrangler.jsonc`): si además falta `TURNSTILE_SECRET`, el servidor rechaza los envíos con 503 y escribe `turnstile_config` en el registro, en lugar de aceptarlos sin verificar. Sólo sin clave pública ni secreto (pruebas) no se exige. Los tres límites se comprueban en la misma sentencia que guarda el folio, así una ráfaga simultánea no se los salta. Si aparece `agenda_saturada` en el registro, alguien está llenando la agenda: revisa los folios antes de subir el tope (`CITAS_POR_HORA` en `src/worker.js`). El acuse al remitente sale como máximo una vez cada 24 h por correo (se reserva en el folio con una sola sentencia antes de enviarlo, así una ráfaga simultánea no manda más de uno) y sólo repite el nombre si parece un nombre. |

## Variables (`wrangler.jsonc`, públicas)

`SITE_HOST`, `HOSTS_ANTERIORES` (dominios que redirigen a `SITE_HOST`, separados por comas), `MAIL_TO`, `MAIL_FROM`, `MAIL_REPLY_TO`, `TURNSTILE_SITE_KEY`, `CAL_EVENT_ERIKA`, `CAL_EVENT_SOCIOS`, `CAL_EVENT_AMBOS`. El plazo de conservación no es una variable: está fijo en el código (ver «Plazos de conservación»).

## Secretos (nunca en git ni en el chat)

Se cargan desde el Box por entrada estándar (`… | npx wrangler secret put NOMBRE`; Wrangler quita el salto de línea final) o con `wrangler deploy --secrets-file <archivo>` (archivo con permisos 600 en `~/.config/matriz/`). `--secrets-file` suma: los secretos que no estén en el archivo se conservan.

| Secreto | Para qué | Cómo se genera o se repone |
|---|---|---|
| `HASH_SALT` | Sal de la huella de conexión (límites por hora). | `openssl rand -hex 32 \| npx wrangler secret put HASH_SALT`. Cambiarlo sólo reinicia los límites de la hora en curso. Si falta, el Worker usa una sal pública y deja `hash_salt_config` en el registro de errores. |
| `TURNSTILE_SECRET` | Verificación de Turnstile en la agenda y en el acceso a `/bandeja`. | Del widget «MILLA ABOGADOS sitio» en Turnstile (ahí se puede rotar); la clave pública va en `TURNSTILE_SITE_KEY`. Sin él, `/api/config` no publica la clave y la bandeja responde 503. |
| `MILLA_INTAKE_SECRET` | Firma HMAC de la entrega al Panel. | `openssl rand -hex 32`, **el mismo valor en `panel-milla` y en `millabogados`** (ver abajo). Mientras sólo uno tenga el nuevo, las entregas quedan en `error:401` y el cron las reintenta cada hora. |
| `RESEND_API_KEY` | Correos. | La crea Emi en Resend (permiso «Sending access», limitada al dominio de envío) y la guarda Emi como secreto en el panel de Cloudflare; no pasa por el chat ni por el Box. Si se pierde o se filtra: borrarla en Resend › API Keys, crear otra y reemplazar el secreto. Ver «Correo automático». |
| `CAL_API_KEY` | Cal.com (opcional). | Del panel de Cal.com, cuando se active. |

Cargar `MILLA_INTAKE_SECRET` en los dos Workers sin que pase por la terminal ni por el historial:

```sh
( umask 077; s=$(mktemp)
  openssl rand -hex 32 > "$s"
  (cd ~/despliegues/millabogados && npx wrangler secret put MILLA_INTAKE_SECRET < "$s")
  (cd <carpeta de panel-milla> && npx wrangler secret put MILLA_INTAKE_SECRET < "$s")
  rm -f "$s" )
```

## Publicar (desde el Box «main»)

Publicar es una acción hacia afuera: la primera publicación de cada cambio la confirma Emi. Se publica desde el Box, desde la Mac de Emi, con Workers Builds (sección siguiente) o desde una sesión de Claude en la nube con `npm run deploy:nube` (ver «Publicar desde una sesión en la nube de Claude»). Desde la nube `npx wrangler deploy` no funciona: la subida de los archivos del sitio responde `401 Unauthorized` en `/workers/assets/upload`, porque el proxy de la sesión pone el token de la cuenta en cada llamada a la API de Cloudflare y reemplaza la llave temporal que esa subida exige (comprobado el 25/12/2026). Desde la nube sí funcionan las operaciones de D1 (Time Travel, exportación y migraciones) y las lecturas de la API. Cambios en una cuenta que ya tiene todo:

```sh
cd ~/despliegues/millabogados && git pull && npm ci && npm test
npx wrangler d1 migrations apply millabogados --remote   # sólo si hay migraciones nuevas
npm run deploy   # compila la escultura y publica
```

Las migraciones van **antes** de publicar el código que las usa. La 0008 (25/12/2026) agrega la tabla `datos_bloqueados`; sin ella, cada supresión y la limpieza de cada hora fallarían. El código anterior no la usa y sigue funcionando con ella. La 0007 (25/12/2026) agrega `panel_estado` y `panel_estado_at` a las dos tablas: el estado que se cambia en la bandeja viaja solo al Panel, y sin esas columnas cada cambio de estado y el resumen de la bandeja responderían 500. Se aplicó en producción el 25/12/2026, antes del código y con la base en 0 mensajes y 0 citas; el código anterior no la usa y siguió funcionando. La 0006 (25/12/2026) agrega `privacy_version` a `contact_messages` y `advisory_requests`: el Worker guarda en cada folio la versión del Aviso de Privacidad que la persona aceptó, y sin la columna cada envío fallaría con 500. Se aplicó en producción el 25/12/2026, antes del código; el código anterior nombra sus columnas en cada `INSERT` y sigue funcionando con ella. El Worker con la 0005 lee `admin_users.must_change`, `panel_supresion`, `supresion_tipo` y `pendiente_manual`, y sin ellas la bandeja respondería 500. Al aplicar la 0005, toda cuenta cuya contraseña nunca cambió (la titular creada desde el Box, entre ellas) tendrá que cambiarla en su siguiente acceso, y los folios suprimidos antes que habían llegado (o pudieron llegar) al Panel quedan con `panel_supresion = 'pendiente'`: el primer cron después de publicar los pide al Panel. Para la supresión automática en el Panel, `panel-milla` debe tener publicada su ruta `/api/intake/suprimir` **antes**; mientras no la tenga, las supresiones quedan en `error:404`, la bandeja lo dice y el cron las reintenta cada hora.

La 0005 se publicó el 24/12/2026 con el «Sí» de Emi a publicar esa versión del sitio, que trae el Aviso de Privacidad 4.3 y los Términos 1.2. La sección 06 del Aviso dice que la supresión por plazo de 12 meses es la del sitio (en el sistema interno deja la tarea de revisar si lo que llegó allá sigue siendo necesario), que la cancelación ARCO sí alcanza lo que el sitio creó en el sistema interno y que, cuando una petición termina en error o en un rechazo de la verificación, el registro técnico puede guardar hasta 7 días la dirección IP (los errores quedan en Workers Issues mientras esté activado en `wrangler.jsonc`, y los rechazos, como advertencias, en los registros del Worker; ver «Avisos de errores»). Si cambia cualquiera de esas reglas en el código, el Aviso cambia en el mismo commit, con versión y fecha nuevas; una observación de Emi a la redacción también se publica como versión nueva.

Reconstruir desde cero (cuenta nueva o tras perderla). El orden importa: el binding `PANEL` exige que el Worker `panel-milla` ya exista; si no, `wrangler deploy` falla (documentación de Cloudflare, Service bindings › Deployment).

1. Publicar primero `panel-milla` con su guía de despliegue (repositorio del Panel).
2. Clonar y crear la base:

```sh
git clone -b claude/gallant-knuth-m2wp1y https://github.com/lianfixx/millabogados ~/despliegues/millabogados && cd ~/despliegues/millabogados
npm ci
npx wrangler d1 create millabogados          # copiar database_id a wrangler.jsonc
npx wrangler d1 migrations apply millabogados --remote
```

3. Turnstile: crear el widget con los dominios del sitio, poner la clave pública en `TURNSTILE_SITE_KEY` y cargar los secretos (la `umask` va dentro del subshell para no cambiar la de la terminal):

```sh
( umask 077; printf 'HASH_SALT=%s\n' "$(openssl rand -hex 32)" > ~/.config/matriz/millabogados.env )
npm run build:escultura && npx wrangler deploy --secrets-file ~/.config/matriz/millabogados.env
npx wrangler secret put TURNSTILE_SECRET     # pega el secreto del widget cuando lo pida
```

4. `MILLA_INTAKE_SECRET` en los dos Workers (receta de arriba), la primera cuenta de `/bandeja` («Crear la primera cuenta o restablecer una contraseña») y, si hay respaldo, restaurarlo («Respaldo y recuperación»).

Antes de publicar, `npm run check`: además de la sintaxis y el ensayo de Wrangler, `tools/arranque.mjs` levanta el Worker en el motor real (workerd) con una base temporal y pide la portada, el Aviso, la configuración y una ruta que no existe. `wrangler deploy --dry-run` no lo ejecuta: el 25/12/2026 dio por bueno un Worker que no arrancaba (el módulo principal exportaba textos, y workerd sólo admite funciones u objetos; por eso las constantes viven en `src/constantes.js`).

Comprobar después: `/`, `/servicios/fiscal`, `/aviso-de-privacidad`, `/api/config`, `/api/advisory?recipient=erika&start=…&end=…`, `/api/contact` (debe responder 410) y una cita de prueba con datos ficticios (y borrarla de D1 después). Turnstile rechaza los navegadores automatizados, también el Chrome del Box, así que esa cita la pide una persona desde su navegador; un agente sólo puede probar la entrega y la supresión en el Panel con un folio ficticio insertado en D1 con el formato real (`CITA-AAAAMMDD-XXXX`; XXXX con letras A-Z sin I ni O y dígitos 2-9), y lo borra de las dos bases al terminar.

**URL de versión.** `wrangler.jsonc` lleva `"preview_urls": false`: cada versión subida tiene su propia URL `<prefijo>-millabogados.<subdominio>.workers.dev` que, encendida, sirve el código de esa versión y escribe en la misma D1 (versiones viejas sin Turnstile incluidas). Wrangler sólo cambia ese ajuste cuando está declarado, y apagarlo apaga todas las URL de versión a la vez (no se borran una por una). Tras publicar, comprobar con `npx wrangler versions list` que las URL de las versiones anteriores ya no sirven el sitio. No anotar los prefijos de versión en este repositorio: es público. También se puede apagar sin publicar en Workers & Pages › millabogados › Settings › Domains & Routes › Version URLs. `millabogados.mx` ya es la dirección pública; para apagar la de `workers.dev`, `"workers_dev": false` con el «sí» de Emi.

## Publicar con cada push: Cloudflare compila desde GitHub (Workers Builds, opcional)

Es la función oficial de Cloudflare para publicar un Worker desde su repositorio (Workers › CI/CD › Builds, consultada el 25-dic-2026). Se conecta una vez, desde el navegador, y no necesita el Box, una terminal ni copiar claves. Incluye 3 000 minutos de compilación al mes en Workers Free y 6 000 en Workers Paid; una publicación de estos proyectos tarda pocos minutos. Los comandos se ensayaron el 25/12/2026 en copias limpias, con `--dry-run` en lugar de publicar. Cloudflare instala con npm 10.9.2, que el sitio acepta y el Panel no: por eso `package.json` del Panel fija `packageManager`. Lo que no se puede ensayar sin conectar la cuenta es la publicación misma.

**Qué cambia:** desde que se conecta, cada push a la rama indicada publica solo si pasan las pruebas. Si algo falla, sigue en línea la versión anterior. Los secretos ya cargados se conservan. Las migraciones de D1 no van incluidas: se aplican antes del push (desde la nube se puede). Como subir a esa rama equivale a publicar, cada push pide la autorización de Emi, igual que una publicación.

La conexión la hace Emi, porque autoriza a Cloudflare a leer los repositorios:

1. **Primero el Panel.** Workers & Pages › `panel-milla` (nunca `panel-firma`) › Settings › Builds › Connect › GitHub. Al instalar la app de Cloudflare, elegir «Only select repositories» y marcar `PANEL-FIRMA-` y `millabogados`.
   - Repositorio `PANEL-FIRMA-`, rama de producción `claude/intake-sitio-milla`.
   - Build command: `npm run build:milla` (corre las pruebas, compila y prepara). Deploy command: `npm run deploy:milla`, que se detiene si el Worker conectado no es `panel-milla`. No hay variables que capturar.
2. **Después el sitio.** Workers & Pages › `millabogados` › Settings › Builds › Connect.
   - Repositorio `millabogados`, rama de producción `claude/gallant-knuth-m2wp1y`.
   - Build command: `npm test && npm run check`. Deploy command: `npx wrangler deploy`.
3. En los dos, en Settings › Build › Branch control, dejar sin marcar «Enable Preview Builds»: los proyectos no tienen configuración de prueba (bloque `previews`), así que las compilaciones de otras ramas fallarían.
4. Avisar a Claude, que hace el push que dispara la publicación y comprueba el resultado en línea.

## Publicar desde una sesión en la nube de Claude

Desde ahí `npx wrangler deploy` no puede: Cloudflare pide una credencial temporal para subir los archivos de `public/` y la conexión de la sesión la sustituye por la suya (error 401 en `/workers/assets/upload`). El código del Worker sí se puede subir, así que los archivos viajan dentro de él:

```sh
npm test && npm run check
npm run deploy:nube -- --dry-run   # compara y arma, sin publicar
npm run deploy:nube                # compara y publica
```

- `tools/nube/empaquetar.mjs` arma la publicación en `.wrangler/nube/` con el mismo `src/worker.js` y la misma configuración. No cambia nada del proyecto.
- `tools/nube/comparar.mjs` levanta las dos formas en local y compara estado, encabezados y contenido de cada archivo y de direcciones poco comunes. Si algo difiere, no se publica.
- Lo publicado así responde igual y los secretos, la base y el cron se conservan. Una publicación normal (`npm run deploy` o Workers Builds) lo reemplaza sin hacer nada más.
- Volver a la versión anterior: Workers & Pages › `millabogados` › Deployments, o `npx wrangler rollback`.
- El Panel tiene lo mismo: `npm run deploy:milla:nube` (`docs/DESPLIEGUE-CLOUDFLARE.md` de su repositorio).

## Respaldo y recuperación

- **Time Travel (siempre activo, sin costo).** D1 permite volver a cualquier minuto de los últimos 7 días (plan Workers Free) o 30 días (Workers Paid). `npx wrangler d1 time-travel info millabogados` da el marcador actual; `--timestamp=<RFC3339>` da el de un momento anterior. Restaurar (`npx wrangler d1 time-travel restore millabogados --timestamp=…` o `--bookmark=…`) **sobrescribe toda la base**, cancela las consultas en curso y borra lo recibido después de ese momento: requiere el «sí» de Emi, y antes hay que guardar `bloqueos.json` («Bloqueo antes de borrar»; después ya no se sabe qué se suprimió) y conviene exportar el estado actual. La respuesta trae el marcador para deshacerlo.
- **Copia fuera de Cloudflare: sólo cifrada.** Hoy no se hace ninguna y no hace falta mientras la base no tenga citas reales y Time Travel esté activo. Sirve para lo que Time Travel no cubre: perder la cuenta o borrar la base. El Aviso (sección 06) dice que una copia así va cifrada y que su llave se guarda en otro lugar, así que la receta anterior (un `.sql` legible en `~/respaldos` del Box) ya no se usa: Simular conserva una copia semanal del Box completo mientras el Box exista y no permite borrar copias sueltas (su política de privacidad, consultada el 25-dic-2026), de modo que borrar el archivo no borra los datos.

  Una vez, en la Mac de Emi: `age-keygen -o llave-respaldo-milla.txt`. La llave privada se queda con Emi, fuera del Box y de GitHub; sólo se comparte la pública (`age1…`), que no es secreta. Después, en horas de poco uso (la exportación bloquea las demás consultas):

```sh
( umask 077; f=/dev/shm/millabogados.sql; mkdir -p ~/respaldos/millabogados
  npx wrangler d1 export millabogados --remote --output "$f" &&
  age -r <llave pública de Emi> -o ~/respaldos/millabogados/millabogados-$(date -u +%Y%m%d).sql.age "$f"; rm -f "$f" )
```

  Una llave por periodo (por ejemplo, un trimestre): al vencer el plazo que Emi fije se borran los archivos y se destruye la llave, y con eso quedan ilegibles también las copias del Box. Para usarla, Emi la descifra con `age -d -i llave-respaldo-milla.txt`. La copia conserva lo que después se suprimió en la bandeja: antes de restaurarla hay que guardar `bloqueos.json` («Bloqueo antes de borrar»), que dice qué se suprimió después de su fecha, y al terminar volver a suprimir esos folios. Lo mismo vale para la base del Panel.
- **Simulacro de restauración (sin tocar la base remota).** Comprueba que el respaldo se lee completo:

```sh
node --input-type=module -e '
  import { DatabaseSync } from "node:sqlite"; import { readFileSync } from "node:fs";
  const db = new DatabaseSync(":memory:"); db.exec(readFileSync(process.argv[1], "utf8"));
  for (const t of ["contact_messages", "advisory_requests", "admin_users", "admin_audit"])
    console.log(t, db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n);
' /dev/shm/millabogados.sql   # el archivo ya descifrado; bórralo al terminar
```

- **Restaurar en una base nueva** (cuenta nueva o base borrada): crear la base vacía y, sin aplicar antes las migraciones (el respaldo trae el esquema), `npx wrangler d1 execute millabogados --remote --file <respaldo.sql>`; después, `npx wrangler d1 migrations list millabogados --remote` no debe mostrar migraciones pendientes. Una base borrada por error se recupera con `undelete` sólo dentro de los 7 días siguientes.

## El dominio `millabogados.mx`

Emi lo registró el 30-dic-2026 en una cuenta nueva de IONOS, con el correo «Mail Basic». El registro y el correo se quedan en IONOS; el DNS se
sirve desde Cloudflare, porque un Worker sólo puede tener dominio propio si la zona está en la misma cuenta.

**Hecho el 30-dic-2026, por API:**

- Zona `millabogados.mx`, `type: full`, plan Free. Servidores asignados: `alfred.ns.cloudflare.com` y `zelda.ns.cloudflare.com`.
- Ocho registros de correo, en «DNS only». Siete son iguales a los que IONOS creó: MX `mx00.ionos.mx` y `mx01.ionos.mx`, SPF, los DKIM `s1-ionos` y
  `s2-ionos`, `_dmarc` y `autodiscover`. El octavo es el DKIM `s42582890`, que la ayuda de IONOS pide cuando el DNS está en otro proveedor. No se copió la página de estacionamiento de IONOS ni `_domainconnect`.
- Dominios personalizados del Worker `millabogados`: la raíz y `www`. Se pueden dar de alta con la zona en «pending». No llevan `routes` en
  `wrangler.jsonc`.
- Ajustes, para que Cloudflare no cambie la página ni el `robots.txt`: Email Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Speed Brain, Web
  Analytics, Bot Fight Mode y el `robots.txt` administrado, apagados. Caché del navegador, la que manda el Worker. `Always Use HTTPS` encendido y TLS 1.2 como mínimo.
- Turnstile ya aceptaba `millabogados.mx` y sus subdominios.
- Sin DNSSEC, Email Routing ni Email Sending. Los dos últimos cambian los MX y el SPF.

**Hecho el 31-dic-2026 (UTC), por encargo de Emi:**

- Buzón `contacto@millabogados.mx` en IONOS, sin extras de pago. Un correo entró desde Gmail y la respuesta llegó a la bandeja principal, no a spam.
- Servidores DNS cambiados en IONOS. La zona quedó «Active» a las 00:49 UTC. Los registros de correo de IONOS se compararon antes del cambio
  y se consultaron después en el DNS público. Son los mismos.
- Sitio publicado y abierto en `https://millabogados.mx`. Las diez páginas del sitemap dan 200, se pueden indexar y su canónica es la del dominio.
  `http` y `www` llegan con un 301, conservan la ruta y la consulta. El certificado se renueva solo.
- **Web Analytics.** Al activarse una zona Free, Cloudflare la enciende por su cuenta y mete `beacon.min.js` en las páginas, aunque el ajuste
  diga «off» sin haberse guardado nunca. La CSP lo bloqueaba, pero salía un error en la consola. Se apagó con `PATCH /zones/{id}/settings/rum`,
  `{"value":"off"}`, y se comprobó que ya no aparece. Así se cumple lo que dice el Aviso, que no hay herramientas de analítica.
- Search Console: propiedad de dominio verificada con un TXT en Cloudflare (no borrarlo), sitemap leído con 10 páginas y revisión de la
  portada solicitada.
- La tarea programada «Bandeja de MILLA» revisa `https://millabogados.mx`.

**Falta:** ver en unos días qué páginas indexó Google y probar las vistas previas en developers.facebook.com/tools/debug,
linkedin.com/post-inspector y WhatsApp.

Para volver atrás, IONOS › «Servidores DNS» › «Restablecer la configuración».

**Llave.** Se hizo con una llave temporal autorizada por Emi. Sólo alcanza la
zona `millabogados.mx`, con permisos de zona, DNS, ajustes, bots y lectura de certificados. Vence el 29-ene-2027.

**Si el dominio vuelve a cambiar:** `node tools/cambiar-dominio.mjs <dominio>`, con el anterior en `HOSTS_ANTERIORES`. El Worker manda cada
dirección anterior a la misma ruta del dominio nuevo con un solo 301.

### `millabogados.com`, el dominio anterior

La firma ya no lo usa y su DNS no se administra desde aquí, así que no hay redirección. Su página sigue en ChatGPT Sites. El correo
`socios@millabogados.com` deja de ser de la firma, y una prueba impide que vuelva a las páginas.

- **Google.** El 30-dic-2026 se envió, desde la propiedad verificada de Emi, la retirada temporal de todo el prefijo
  `https://millabogados.com/`. Dura unos seis meses y se puede cancelar. Sólo funciona mientras el sitio responda: con un 404 la solicitud
  termina, y las páginas salen solas del índice.
- **El sitio de ChatGPT.** Sites no está en los planes Free ni Go. La ayuda de OpenAI (artículo 20001339) dice que quien bajó de plan y perdió la
  configuración puede pedir a Soporte la eliminación permanente. Lo que tenía dentro ya se guardó en privado, fuera del repositorio. Con el
  «sí» de Emi se piden por separado borrar el sitio y soltar el dominio.
- **Si el dominio vuelve a la firma,** su DNS pasa a Cloudflare y va en `HOSTS_ANTERIORES`.

## Correo automático

**Estado al 31-dic-2026: ninguno está activo.** `MAIL_FROM` está vacío, así que ni la firma ni la persona reciben correo del sitio. El dominio ya está listo; se activa un solo proveedor. Hay dos caminos:

- **Cloudflare Email Service.** Su documentación lo marca como beta, pide que el dominio de envío esté en Cloudflare y sólo permite escribir a cualquier destinatario con el plan Workers de pago. Necesita código nuevo: hoy `sendEmail` en `src/worker.js` sólo habla con Resend. Evitaría dar de alta otro proveedor.
- **Resend.** Es lo que ya está programado y probado con respuestas simuladas; queda de respaldo. Los pasos de abajo valen para este camino.

El que se elija se nombra en el Aviso de Privacidad en el mismo commit. Mientras no haya ninguno, el Aviso dice que Resend se usará «cuando se active».

### Resend

Los correos salen de un subdominio propio, `avisos.millabogados.mx`, con el remitente `MILLA ABOGADOS <citas@avisos.millabogados.mx>`. Resend recomienda enviar desde un subdominio, y así el correo de la firma (`contacto@millabogados.mx`, en IONOS) queda aparte: sus registros MX y SPF no se tocan, y un rebote de un acuse no afecta su reputación.

Qué se envía: por cada cita, un aviso a la firma (`MAIL_TO`, con Reply-To al correo de la persona) y un acuse a la persona (como máximo uno cada 24 h por correo), los dos en texto simple y sin seguimiento de aperturas ni de clics. El acuse invita a responder: como la dirección de envío no tiene buzón, lleva Reply-To a `MAIL_REPLY_TO` (`contacto@millabogados.mx`; si faltara o no fuera válida, a `MAIL_TO`). La bandeja guarda el resultado por folio como `firma:<estado>;acuse:<estado>` (`sent`, `failed`, `not_configured` u `omitido`). El tope de un acuse cada 24 h es atómico: antes de enviarlo, una sola sentencia deja el folio en `acuse:reservado` sólo si ningún otro folio de ese correo de las últimas 24 h lo envió o lo tiene reservado; el resultado final reemplaza la reserva, y un envío fallido la libera. Si la invocación se corta después de la reserva y antes de anotar el resultado, el folio se queda con `acuse:reservado` y no se sabe si el acuse salió: pudo cortarse antes o después de que Resend lo aceptara (se revisa en Resend). En los dos casos ese correo no recibe otro acuse en 24 h, porque la reserva cuenta como enviado; la bandeja lo dice así («no se confirmó el envío y pudo salir o no»), sin afirmar que no se mandó. Un acuse `omitido` no se envió porque en las últimas 24 h otro folio de ese correo ya lo envió o lo tenía reservado. Mientras el acuse está reservado todavía no hay resultado del aviso a la firma (se anotan juntos): si sigue así, la bandeja pide revisar si el aviso llegó al buzón de la firma.

Orden para activarlo (publicar `MAIL_FROM` antes de que Resend verifique el dominio haría que cada envío falle con 403 y los folios queden en `failed`):

1. **Emi verifica el dominio en Resend.** Cuenta en Resend con `contacto@millabogados.mx` y segundo factor; en Domains › Add Domain, `avisos.millabogados.mx`, región North Virginia (`us-east-1`), sin seguimiento ni recepción. En el DNS de Cloudflare se agregan, en «DNS only» y sin tocar los MX ni el SPF de `@`: MX y TXT (SPF) en `send.avisos`, el TXT de DKIM en `resend._domainkey.avisos` (los valores exactos los da Resend; si Resend muestra dos CNAME en `send.avisos` y `rsend.avisos`, van esos en lugar del MX y el TXT de `send.avisos`). `_dmarc` ya existe. Espera a que Resend diga «Verified»: suele tardar menos de 15 minutos y puede tardar hasta 72 horas.
2. **Emi crea la clave y la pone como secreto.** Resend › API Keys › Create API Key con «Sending access» limitada a `avisos.millabogados.mx`; en Cloudflare, Workers & Pages › `millabogados` › Settings › Variables and Secrets › Add › tipo Secret, nombre `RESEND_API_KEY`, y Deploy. La clave sólo se ve una vez en Resend y no se copia a ningún otro lado. Publicar después con `wrangler deploy` (también con `--secrets-file`) no la borra: los secretos se conservan entre publicaciones. Comprobar con `npx wrangler secret list`, que sólo muestra nombres.
3. **Claude pone el remitente y publica.** `MAIL_FROM` = `MILLA ABOGADOS <citas@avisos.millabogados.mx>` en `wrangler.jsonc` (no en el panel: las variables del panel se sobrescriben al publicar) y publica con el «sí» de Emi. El Aviso de Privacidad ya dice que Resend guarda en Estados Unidos una copia de cada correo durante 30 días y que los correos no llevan seguimiento de aperturas ni de clics.
4. **Prueba.** Emi pide desde su celular una cita con un correo suyo real (no inventado: los rebotes cuentan contra la cuenta) y un texto que empiece con «PRUEBA». Deben llegar el acuse «Tu solicitud de asesoría · CITA-…» a su correo y el aviso «Asesoría por videollamada · … · CITA-…» a `contacto@millabogados.mx` (revisar también spam); al responder el acuse, la respuesta debe llegar a `contacto@millabogados.mx`. En la bandeja, el folio dice `firma:sent;acuse:sent` y en Resend › Emails los dos aparecen como «Delivered». Después, Emi le pasa el folio a Claude para limpiarlo en la bandeja y en el Panel, y borra los dos correos de su buzón.

**Si un envío falla.** El folio queda con `failed` y no se reintenta (a diferencia de la entrega al Panel). Workers Issues muestra `correo_fallido` con el código HTTP y el nombre del error de Resend, sin destinatarios ni contenido: `403 validation_error` (dominio sin verificar, o remitente de otro dominio), `429 daily_quota_exceeded` (cuota diaria agotada), `tiempo` si Resend no respondió en 8 s o `red` si no hubo conexión. El detalle de cada envío está en Resend › Emails y Logs.

**Límites del plan gratuito.** 100 correos al día (el contador se reinicia a medianoche UTC, las 18:00 en Ciudad de México) y 3 000 al mes. Cada destinatario cuenta: con un solo correo en `MAIL_TO`, cada folio usa 2 (alcanza para unas 50 solicitudes al día). Resend puede pausar la cuenta si los rebotes pasan del 4 % o las quejas por spam del 0.08 %; Turnstile, el campo trampa, el límite de 5 envíos por hora y el acuse único cada 24 h lo mitigan.

**Lo que guarda Resend.** Conserva 30 días el contenido, los metadatos y los registros de cada correo, en Estados Unidos sea cual sea la región de envío, y su API no permite borrar un correo enviado. Una cancelación ARCO no lo alcanza por la API: esa copia se borra sola a los 30 días, y el Aviso lo dice. Si una autoridad o la propia persona exige borrarla antes, se pide por escrito al soporte de Resend con el identificador del correo (Resend › Emails) y se anota en el folio; no hay un plazo prometido por Resend.

## Pruebas

`npm test` (Node 24, como el Panel; basta 22.13+; con D1 simulada en `node:sqlite` (con `batch()` en una transacción y fallos inyectados), una variante con latencia para las ráfagas simultáneas, otra con el tope de consultas por invocación, reloj simulado para la conservación, Resend simulado (Reply-To y errores) y un Panel simulado que verifica la firma y responde según el contrato de entrega, de supresión y de estado, con y sin registros conservados; las funciones de texto de la bandeja se prueban sin navegador, cortadas por nombre de `public/assets/bandeja.js`), `npm run check` (sintaxis, `wrangler deploy --dry-run` y arranque en el motor real con `tools/arranque.mjs`), `npx wrangler dev` para probar en local (`npm run db:migrate:local` antes). Como `TURNSTILE_SITE_KEY` está en `wrangler.jsonc`, en local hace falta `.dev.vars` (ignorado por git) con `TURNSTILE_TEST_MODE` en `1` y, como `TURNSTILE_SECRET` y `TURNSTILE_SITE_KEY`, las claves de prueba «siempre aprueba» de la documentación de Turnstile; si no, los envíos responden 503.

## Bandeja privada (`/bandeja`)

Lectura y seguimiento de las citas para el equipo (la pestaña «Mensajes» sólo aparece si hay mensajes guardados del formulario anterior): lista con filtros y búsqueda, detalle, cambio de estado, notas internas, historial de cambios y descarga en CSV para Excel. Acceso con correo y contraseña (PBKDF2-SHA256, 100 000 iteraciones), cookie `__Host-milla_bandeja` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, sin `Domain`) de 12 horas, bloqueo de 15 minutos tras 8 intentos fallidos y bitácora en `admin_audit`. El titular agrega o desactiva cuentas del equipo desde «Mi cuenta» (las de titular sólo desde el Box). Cancelar o rechazar una cita libera su horario. La primera cuenta se crea desde el Box (no hay registro público).

- **Contraseña inicial obligatoria.** Una cuenta dada de alta desde «Mi cuenta» o desde el Box, o restablecida desde el Box, entra con `admin_users.must_change = 1`: el acceso y `/api/admin/session` responden `mustChange: true`, y mientras tanto el servidor sólo admite `/api/admin/session`, `/api/admin/password` y `/api/admin/logout`; todo lo demás responde 403 `{"error":"Cambia tu contraseña para continuar.","mustChange":true}` sin datos. El cambio exige una contraseña distinta de la actual y deja `must_change = 0`. «Mi cuenta» (`/api/admin/users`) muestra `must_change` de cada cuenta. La migración 0005 marcó así las cuentas cuya contraseña nunca había cambiado.
- **Cambio de contraseña.** Cada intento se registra en `admin_login_attempts` antes de comprobar la contraseña actual (con la marca `CLAVE:<id>`, que el acceso no puede escribir porque guarda el correo en minúsculas); con más de 8 fallos en 15 minutos responde 429, cierra esa sesión y queda «cambio de contraseña bloqueado» en la bitácora. Cada fallo queda como «cambio de contraseña fallido». Esos fallos también cuentan para el límite de acceso desde esa conexión.
- **Lista.** Muestra hasta 500 folios por consulta; la respuesta trae `total` y `truncated` para avisar cuando hay más (usar filtros o búsqueda). Cada fila trae `panel_status` y `panel_supresion`.
- **Resumen.** `/api/admin/summary` trae `panel`: por tipo (citas y mensajes guardados del formulario anterior), los folios vigentes que esperan entrega (`pendientes`: nunca intentados; `errores`: el cron los reintenta) y los vigentes que el Panel rechazó para siempre (`rechazados`, a registrar a mano); el último intento (`ultimo.estado`, `ultimo.at`), y `panel.supresion` con las supresiones que el Panel todavía no confirma (`pendientes`, `errores`). «Vigente» vale igual en los tres conteos: sin suprimir, y ni mensajes «No deseado» o «Archivado» ni citas «Cancelada» o «No confirmada», que ya no hay que entregar ni registrar (si se reabren, vuelven a contar). También `manuales`: cuántos folios suprimidos tienen algo que falta hacer a mano, y `revision`: cuántos folios abiertos que llegaron, pudieron llegar o se pidió registrar a mano en el Panel llevan más de 12 meses sin actividad (ver «Folios abiertos en el Panel» en la conservación).
- **Pendientes manuales de las supresiones.** Cada supresión (ARCO o por plazo) guarda en `pendiente_manual`, una tarea por línea y sin datos personales, lo que el sistema no puede hacer solo: borrar del buzón de la firma los correos del folio; borrar en Cal.com la reserva del folio (en ARCO se cancela sola, pero la API de Cal.com sólo cancela y la reserva cancelada conserva nombre y correo; si la cancelación falló, cancelarla y borrarla a mano; en el plazo, la reserva ya pasó); en ARCO, revisar en el Panel lo que el equipo registró aparte con los datos de la persona (la supresión automática sólo alcanza lo que el sitio creó desde el folio) y, si no hay motivo para conservarlo, bloquearlo en su papelera; en el plazo, si el folio llegó, pudo llegar o se pidió registrarlo a mano en el Panel, revisar si lo de allá sigue siendo necesario y, si no, bloquearlo en su papelera; si el Panel conservó registros del folio porque ya estaban ligados a otros, decidir si alguna causa del art. 25 LFPDPPP justifica conservarlos (ver «Registros ligados» en la conexión con el Panel), o, si el Panel había rechazado el folio y se pidió registrarlo a mano, bloquearlo allá. En el Panel de MILLA son dos pasos: «Borrar» con el motivo «Bloqueo FOLIO-…» lo bloquea 5 años en Ajustes › Papelera, donde sólo lo ven «Titular» y «Administrador», y desde la fecha que marca ahí se vacía con «Suprimir datos». Editar los campos deja los datos anteriores en su bitácora. Los dos pasos actúan sobre registros completos: un documento o un dato dentro de un registro que se conserva no se puede quitar desde la pantalla del Panel, y la tarea pide pedírselo a quien le da mantenimiento. «Suprimir datos» lo ven las cuentas «Titular» y «Administrador» (`owner`) del Panel, y sólo mientras el Panel tenga `INTAKE_FIRM_ID` (no depende de `MILLA_INTAKE_SECRET`); la sección Papelera aparece a quien tenga el permiso de archivo. El botón aparece aunque otro registro fuera de la papelera dependa del registro: en ese caso el Panel responde que tiene N registros ligados y no suprime nada (comprobado en `lib/suprimir-registro.ts` y `workspace-panels.tsx` del Panel). `GET /api/admin/manual` los lista (`items`: `type`, `reference`, `suppressed_at`, `supresion_tipo`, `pendiente_manual`); `POST /api/admin/item/manual` con `{type, ref}` (sólo el titular) los da por atendidos y deja «pendientes atendidos» en la bitácora con el texto atendido (409 si cambiaron mientras tanto). El detalle del folio trae `supresion_tipo` y `pendiente_manual`, y la bandeja los muestra en el folio y en la lista de pendientes.
- **Motivo de la supresión.** Lo escribe el titular y queda en la entrada «supresión de datos», que sobrevive a la supresión y cualquier cuenta ve en el historial del folio. Antes de guardarlo, el servidor cambia por «[dato omitido]» los correos, el teléfono del folio (con cualquier separador, con o sin lada), el nombre completo y sus tramos de dos o más palabras, y cada persona o empresa relacionada (mismo criterio que `cleanMotivo` del Panel). Lo escrito de otra forma (un apodo, sólo el apellido) no se detecta: la pantalla sigue pidiendo un motivo sin nombres ni correos.
- **Supresión atómica.** Los datos bloqueados, la fila, sus notas y su entrada en la bitácora se escriben en un solo lote de D1 (`env.DB.batch`, una transacción): si algo falla, no queda nada a medias y el reintento la hace completa. La limpieza de cada hora vacía además las notas que la versión anterior haya dejado con texto en folios ya suprimidos.
- **CSV.** Todas las celdas van entre comillas; un `=`, `+`, `-` o `@` al inicio, o después de `;` o tabulador, lleva un apóstrofo delante para que Excel o LibreOffice no lo lean como fórmula (también con `;` como separador de lista).
- La publicación del 24/12/2026 cambió el nombre de la cookie: las sesiones abiertas se cerraron una vez y hay que volver a entrar.

### Crear la primera cuenta o restablecer una contraseña

Desde el Box, en `~/despliegues/millabogados` (con `npm ci` hecho y la migración 0005 aplicada). La contraseña se escribe sin mostrarse y no pasa por la línea de comandos ni por el historial; el archivo temporal (que lleva el hash, no la contraseña) se borra al final. Si el correo ya existe, sólo cambia la contraseña, reactiva la cuenta y cierra sus sesiones; el rol no cambia. En los dos casos la cuenta queda con `must_change = 1`: quien la reciba tendrá que cambiar esa contraseña al entrar, así la que se compartió deja de servir. Las cuentas del equipo se crean desde «Mi cuenta».

```sh
( umask 077; f=$(mktemp)
  printf 'Correo: '; read -r CORREO
  printf 'Nombre: '; read -r NOMBRE
  printf 'Contraseña (no se muestra): '; read -rs CLAVE; echo
  printf '%s' "$CLAVE" | node --input-type=module -e '
    import { hashPassword, passwordProblem } from "./src/admin.js";
    let clave = ""; for await (const c of process.stdin) clave += c;
    const problema = passwordProblem(clave);
    if (problema) { console.error(problema); process.exit(1); }
    const [correo, nombre] = process.argv.slice(1).map((s) => s.trim());
    const q = (s) => "\x27" + String(s).replace(/\x27/g, "\x27\x27") + "\x27";
    const ahora = new Date().toISOString();
    process.stdout.write(`INSERT INTO admin_users (email, name, role, password_hash, active, created_at, password_changed_at, must_change)
  VALUES (${q(correo.toLowerCase())}, ${q(nombre)}, \x27titular\x27, ${q(await hashPassword(clave))}, 1, ${q(ahora)}, ${q(ahora)}, 1)
  ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, password_changed_at = excluded.password_changed_at, active = 1, must_change = 1;
  DELETE FROM admin_sessions WHERE user_id = (SELECT id FROM admin_users WHERE email = ${q(correo.toLowerCase())});
  `);
  ' "$CORREO" "$NOMBRE" > "$f" && npx wrangler d1 execute millabogados --remote --file "$f"
  unset CLAVE; rm -f "$f" )
```

Después, registrar el cambio en la bitácora sin copiar datos: `npx wrangler d1 execute millabogados --remote --command "INSERT INTO admin_audit (at, user_id, action, detail) VALUES (strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'cuenta desde el Box', 'alta o restablecimiento de contraseña')"`.

### Rectificación de datos (derecho ARCO)

La bandeja no edita los datos de un folio: así no se cambian por error ni sin rastro. Cuando una persona pide corregir su nombre, correo o teléfono (y se verificó su identidad), se hace desde el Box sin que el dato nuevo pase por la línea de comandos ni quede en la bitácora:

```sh
( umask 077; f=$(mktemp)
  printf 'Folio (FOLIO-… o CITA-…): '; read -r FOLIO
  printf 'Campo (name, email o phone): '; read -r CAMPO
  printf 'Valor corregido: '; read -r VALOR
  node --input-type=module -e '
    const [folio, campo, valor] = process.argv.slice(1).map((s) => s.trim());
    if (!/^(FOLIO|CITA)-\d{8}-[A-Z0-9]{4,}$/.test(folio) || !["name", "email", "phone"].includes(campo)) { console.error("Folio o campo inválido"); process.exit(1); }
    const tabla = folio.startsWith("FOLIO") ? "contact_messages" : "advisory_requests";
    const tipo = folio.startsWith("FOLIO") ? "contact" : "advisory";
    const q = (s) => "\x27" + String(s).replace(/\x27/g, "\x27\x27") + "\x27";
    const v = campo === "email" ? valor.toLowerCase() : valor;
    process.stdout.write(`UPDATE ${tabla} SET ${campo} = ${q(v)}, updated_at = strftime(\x27%Y-%m-%dT%H:%M:%fZ\x27, \x27now\x27) WHERE reference = ${q(folio)} AND suppressed_at IS NULL;
  INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail) VALUES (strftime(\x27%Y-%m-%dT%H:%M:%fZ\x27, \x27now\x27), NULL, \x27rectificación (ARCO)\x27, ${q(tipo)}, ${q(folio)}, ${q("Campo corregido: " + campo)});
  `);
  ' "$FOLIO" "$CAMPO" "$VALOR" > "$f" && npx wrangler d1 execute millabogados --remote --file "$f"
  rm -f "$f" )
```

Después: si el folio ya se entregó al Panel de MILLA (`panel_status = 'entregado'`), corregir el mismo dato en el cliente del Panel, y responder a la persona por el medio con el que lo pidió (plazo del art. 31 de la LFPDPPP vigente, que en la ley de 2010 era el 32: 20 días desde que se recibió la solicitud, ampliables una vez por otro tanto si se justifica). Un folio suprimido no se rectifica: ya no tiene datos.

## Plazos de conservación

Decisión del 22-dic-2026 (regla de Emi: decidir y explicar; Emi puede cambiar la cifra): **un folio cerrado se suprime en el sitio 12 meses después de su última actividad**. Lo hace el cron de cada hora (`cleanup` en `src/admin.js`) con la misma supresión que la bandeja, sin tocar el Panel.

- **Cerrados.** Citas: «Cancelada» (`cancelled`), «No confirmada» (`rejected`), «Realizada» (`completed`) y «No asistió» (`no_show`). Mensajes guardados del formulario anterior: «Respondido» (`respondido`), «Archivado» (`archivado`) y «No deseado» (`spam`). **Nunca** se tocan los abiertos: «Nuevo», «En revisión», «Por confirmar» y «Confirmada», por viejos que sean.
- **Cómo se cuenta.** Desde la última actividad: el último cambio de estado (`updated_at`; si falta, `created_at`) o la última nota interna (`admin_notes.created_at`), lo más reciente, en meses de calendario (`limiteConservacion`; el 22-dic-2027 vence lo que no tiene actividad desde antes del 22-dic-2026). Reabrir un folio o agregarle una nota reinicia el plazo, y si ocurre mientras el cron trabaja no se suprime (la condición se repite al escribir). Abrir o buscar un folio no cuenta como actividad.
- **Qué se suprime.** Nombre, correo, teléfono, relato, personas relacionadas, origen, huella de conexión, estado de correos y, en citas, la reserva de Cal.com; las notas pasan a «[nota suprimida]». Todo eso, menos la huella de conexión y el estado de correos, queda bloqueado (ver «Bloqueo antes de borrar»). Se conservan el folio, las fechas, el estado (un mensaje queda «Archivado») y la bitácora. No se borra la fila. Queda `supresion_tipo = 'plazo'`.
- **Panel de MILLA: no se toca.** El cliente que el Panel creó desde el folio conserva el origen del folio para siempre y puede seguir en atención (con RFC, notas o asuntos ligados): si el plazo se propagara, `/api/intake/suprimir` podría vaciarlo sin que nadie lo confirmara. Por eso la supresión por plazo no marca `panel_supresion` ni llama al Panel. En cambio, si el folio llegó, pudo llegar o se pidió registrarlo a mano allá, deja en `pendiente_manual` la tarea de revisar si lo de allá sigue siendo necesario (por ejemplo, si la persona ya es cliente) y, si no, borrarlo con el motivo «Bloqueo FOLIO-…», que lo bloquea 5 años en su papelera antes de «Suprimir datos» (art. 10 LFPDPPP: los datos que dejan de ser necesarios se suprimen, previo bloqueo). Esa línea no empieza con «Panel de MILLA: », para no confundirse con la tarea de los registros conservados. Si una entrega al Panel termina justo cuando el plazo suprime el folio, lo que llegó se queda allá y se agrega a lo pendiente a mano la misma tarea de revisión, una sola vez: si el plazo ya la había dejado (el folio tenía un intento que pudo llegar), no se repite. Si Emi quisiera propagar el plazo, tendría que ser sólo para estados sin relación con el despacho (por ejemplo «No deseado») o con un cambio de contrato para que el Panel omita lo que el equipo ya trabajó.
- **Bitácora.** Cada supresión queda en `admin_audit` como «supresión por plazo», en el mismo lote que la supresión (sin usuario; actor: sistema), con el estado, si el folio había llegado al Panel («Lo que llegó al Panel de MILLA no se toca») y lo que falta hacer a mano. Sin datos personales.
- **Lo que queda a mano no se pierde.** Borrar del buzón de la firma los correos con ese folio y, si la cita tenía reserva en Cal.com, borrarla allá (Cal.com no se cancela sola: la reserva ya pasó). Queda en `pendiente_manual` del folio, se cuenta en el resumen de la bandeja (`manuales`), se lista en `GET /api/admin/manual` y el titular lo da por atendido (ver «Bandeja privada»). Cada corrida que suprime algo escribe además `console.error('conservacion_pendiente_manual', n)`, sin folios, para que Workers Issues lo muestre.
- **Cancelación ARCO después del plazo.** La supresión por plazo no toca el Panel, pero si la persona pide después la cancelación de sus datos, el Aviso promete atenderla sin esperar ningún plazo. En un folio suprimido por plazo, el titular la registra en el folio con «Registrar cancelación ARCO» (el mismo `POST /api/admin/item/suppress`, con motivo): aquí ya no hay nada que borrar, así que el folio pasa a `supresion_tipo = 'arco'`, la bitácora guarda «cancelación ARCO» con el motivo (sin correos) y, si el folio llegó o pudo llegar al Panel, la supresión se pide allá como cualquier cancelación ARCO (después, «Pedir otra vez al Panel» también sirve). La tarea de revisión del plazo se cambia por la de una cancelación (lo registrado aparte en el Panel o, si el Panel rechazó el folio, lo registrado a mano); las demás tareas siguen. Repetirla no hace nada. «Pedir otra vez al Panel» en un folio suprimido por plazo responde 409 y remite a ese botón.
- **Folios abiertos en el Panel.** El plazo nunca suprime un folio abierto, y el Panel no tiene plazo propio. Un folio que el equipo atendió o descartó en el Panel pero se quedó «Nuevo» aquí no tendría quién pidiera revisarlo. Por eso el resumen de la bandeja cuenta (`revision`) los folios abiertos que llegaron, pudieron llegar o se pidió registrar a mano en el Panel y llevan más de 12 meses sin actividad, y `GET /api/admin/revision` los lista (`items`: `type`, `reference`, `status`, `ultima`; sin datos personales; cualquier cuenta). La bandeja muestra el aviso con «Ver cuáles». No se suprimen ni cambian solos: alguien revisa si siguen en atención y, si no, los cierra aquí (el plazo los suprimirá 12 meses después) y revisa en el Panel si lo de allá sigue siendo necesario.
- **Ritmo.** Hasta 10 folios por tipo en cada corrida (`PLAZO_LOTE`), 240 al día por tipo. El cron hace todo en una invocación, y D1 admite 1,000 consultas por invocación en Workers Free y 10,000 en Workers Paid (página de límites de D1, consultada el 29-dic-2026; un `batch()` cuenta como una): la limpieza usa a lo más 24 (dos lotes fijos, dos consultas de folios vencidos y un lote por folio) y deja el resto a los reintentos del Panel. Si aun así se pasa del tope, el lote en curso se deshace completo y el folio se suprime en la siguiente corrida.
- **Por qué 12 meses y sólo cerrados.** Un año desde la última actividad deja tiempo para dar seguimiento a un prospecto que vuelve, contestar una aclaración o una solicitud ARCO sobre ese folio y revisar quejas, sin conservar indefinidamente datos de personas que no llegaron a ser clientes (art. 10 LFPDPPP: suprimir cuando dejan de ser necesarios). Lo abierto sigue en atención, así que nunca se suprime por antigüedad. Los expedientes de clientes no viven aquí sino en el Panel; cuando el plazo suprime un folio que llegó allá, queda la tarea de revisar si lo de allá sigue siendo necesario.
- **Aviso y Términos.** El Aviso (sección 06) y los Términos dicen que a los 12 meses los datos se retiran del sitio, quedan bloqueados y después se borran, y que ese plazo no se aplica al sistema interno; si cambia la cifra o la regla, cambian en el mismo commit. Para cambiar la cifra: `PLAZO_CONSERVACION_MESES` en `src/admin.js`, con su prueba.
- Las exportaciones de respaldo conservan lo suprimido después: se rigen por su propia retención («Respaldo y recuperación»).

### Bloqueo antes de borrar

Decisión del 25-dic-2026. La LFPDPPP pide que la cancelación empiece por un bloqueo: los datos se conservan sólo para responder por su tratamiento, nadie los trata y, al vencer el plazo de prescripción, se borran (artículos 2, fracción III, 10 y 24; artículos 107 y 108 de su Reglamento). Antes el sitio borraba de inmediato.

- **Cuánto: 5 años** (`BLOQUEO_MESES = 60` en `src/admin.js`). Es el plazo en que prescribe la facultad de la autoridad para sancionar (artículo 79 de la Ley Federal de Procedimiento Administrativo, supletoria según el artículo 4 de la LFPDPPP).
- **Si hubo un contrato, la fecha es el mínimo.** El bloqueo dura hasta que prescriban las acciones de esa relación (artículo 107 del Reglamento), contadas desde que la obligación pudo exigirse. Un contrato de servicios entre particulares se rige por el código civil local, no por el federal: diez años por regla general con el Código Civil para el Distrito Federal, aplicable en la Ciudad de México (artículo 1159), y cinco con el Código Civil del Estado de México (artículo 7.474). Los contratos de la firma se rigen por el del Estado de México (decisión de Emi, 29-dic-2026) y cada contrato debe decirlo, con la conexión real que lo justifica; si no lo dice, se cuentan diez años. La copia del sitio siempre se borra en la fecha que marca la ficha: si el plazo del contrato termina después, antes se alarga su `vence_at` (el `UPDATE` de abajo, con el «sí» de Emi) y a la persona se le dice la fecha nueva. En el Panel, no usar «Suprimir datos» antes de esa fecha.
- **Incumplimiento de contrato.** El último párrafo del artículo 10 de la LFPDPPP manda eliminar los datos sobre el incumplimiento de obligaciones contractuales a los setenta y dos meses de ocurrido. El sitio no guarda esos datos por diseño, pero un caso así lo revisa Emi antes de alargar la fecha.
- Si cambia la cifra o la regla, cambia también el Aviso (sección 06) en el mismo commit.
- **Qué se guarda.** En `datos_bloqueados` (migración 0008), por folio: nombre, contacto, relato, personas relacionadas, origen, reserva de Cal.com y notas internas. La escribe el mismo lote que vacía el folio, tanto en la cancelación ARCO como en el plazo de 12 meses. Es una fila por folio. Si la cancelación ARCO llega después del plazo y el folio estuvo en el Panel, allá los datos siguieron en uso hasta ese día: el bloqueo cuenta desde entonces y se alarga el de la copia de aquí. Si esa copia ya se había borrado, la fila va sin datos (`'{}'`), sólo con la fecha, y el Panel bloquea en lugar de vaciar. Lo mismo hace «Pedir otra vez al Panel», porque lo que allá se conservó siguió en uso.
- **Quién lo ve.** Nadie desde la bandeja: ninguna ruta devuelve esos datos ni salen en búsquedas, listas o CSV. La ficha sólo muestra la fecha en que termina el bloqueo, porque hay que decírsela a la persona (artículo 107, fracción I, del Reglamento).
- **Cómo termina.** El cron de cada hora borra lo vencido, anota «fin del bloqueo» en la bitácora del folio y, si el folio estuvo en el Panel, deja la tarea de vaciar allá lo borrado con el motivo «Bloqueo FOLIO-…».
- **En el Panel.** Lo borrado con el motivo «Bloqueo FOLIO-…» sólo lo ven y lo restauran «Titular» y «Administrador»; la papelera dice hasta cuándo está bloqueado, cinco años después de haberlo borrado, y avisa si alguien quiere suprimirlo antes (`blockedUntil` en `lib/suprimir-registro.ts`). Lo que creó el sitio y nadie editó se vacía de inmediato, porque su copia bloqueada es la de aquí. Lo que el equipo editó, o todo si aquí ya no hay copia, no se vacía: el Panel lo bloquea solo en su papelera. Lo que ya estaba bloqueado no se toca.
- **Correos.** Lo que haga falta de los correos del folio para responder por el tratamiento se copia como nota del folio al cerrarlo o antes de suprimirlo (un folio suprimido ya no admite notas); la nota se bloquea con lo demás y los correos se borran del buzón. La solicitud ARCO y la respuesta se guardan aparte hasta la fecha del bloqueo (`docs/OPERACION.md`).
- **Al restaurar un respaldo** se vuelven a aplicar las supresiones posteriores a la copia, y las fechas del bloqueo son las originales. Antes de restaurar, guardar (sólo lectura, sin datos personales) y, después de repetir las supresiones, regresar cada fecha con el «sí» de Emi:

```sh
mkdir -p ~/despliegues
npx wrangler d1 execute millabogados --remote --json --command "SELECT item_type, reference, motivo, bloqueado_at, vence_at FROM datos_bloqueados" > ~/despliegues/bloqueos.json
npx wrangler d1 execute millabogados --remote --command "UPDATE datos_bloqueados SET motivo = '…', bloqueado_at = '…', vence_at = '…' WHERE item_type = '…' AND reference = 'FOLIO-…'"
```

- **Si una autoridad los pide,** o hacen falta para defender a la firma: sólo con el «sí» de Emi, por escrito, y sólo ese folio. Se registra en el mismo comando, porque la consulta directa a la base no pasa por la bitácora:

```bash
npx wrangler d1 execute millabogados --remote --command "INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail) SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'consulta de datos bloqueados', item_type, reference, 'Autorizada por el titular. Motivo: …' FROM datos_bloqueados WHERE reference = 'FOLIO-…'; SELECT datos FROM datos_bloqueados WHERE reference = 'FOLIO-…'"
```

## Conexión con el Panel de MILLA

Cada solicitud de asesoría se envía al Panel de despacho de MILLA (Worker `panel-milla`, instancia propia de MILLA; la de Castorena no se toca). El contrato con el Panel no cambió al retirar el formulario de contacto: el tipo `buzon` y los folios `FOLIO-…` siguen existiendo para los mensajes que ya estuvieran guardados, y lo que sigue los describe por eso.

- **Transporte.** Service Binding `PANEL` → `panel-milla` en `wrangler.jsonc` (`services`). La petición va de Worker a Worker sin pasar por internet: `POST https://panel-milla.internal/api/intake`. Un `fetch` normal entre Workers `*.workers.dev` de la misma cuenta no sirve (error 1042), por eso el binding.
- **Firma.** Secreto compartido `MILLA_INTAKE_SECRET` (al menos 32 bytes aleatorios, p. ej. `openssl rand -hex 32`), **el mismo valor en los dos Workers**, cargado como secreto (`wrangler secret put MILLA_INTAKE_SECRET` por entrada estándar o `--secrets-file`; nunca en la línea de comandos ni en git). Cabeceras: `x-fecha` (segundos desde 1970) y `x-firma` = HMAC-SHA256 en hexadecimal de `x-fecha + "." + cuerpo`. El Panel rechaza firmas malas o con más de 300 s de diferencia (401). **La clave HMAC son los bytes UTF-8 del valor tal como se guardó**, sin decodificarlo de hexadecimal ni de base64; el Panel debe usar la misma regla o todas las firmas darán 401.
- **Cuerpo.** `folio`, `tipo` (`buzon` o `cita`), `recibido`, `nombre`, `correo`, `telefono`, `categoria`, `materia`, `mensaje`, `personas_relacionadas`, `origen` y `cita` (`null` en un mensaje; en una cita `{fecha, hora, agenda: erika|socios|ambos, tema}`). Sin dato, cadena vacía; nada se completa por inferencia. La huella de conexión (`ip_hash`) no se envía.
- **Qué llega a cada apartado del Panel.** Cita (`CITA-…`): un cliente como prospecto (nombre, correo, teléfono, personas relacionadas y una nota con el origen y el folio) y un evento de Agenda con fecha y hora de Ciudad de México, agenda (Abogada Titular, Socio Director o ambos), tema y síntesis, pendiente de confirmar. Mensaje guardado (`FOLIO-…`), si lo hubiera: con la categoría «Consulta inicial» o «Alianza o asunto corporativo», un prospecto y una tarea «Responder»; con «Sugerencia para la firma» o «Seguimiento de atención», sólo la tarea (`PROSPECT_CATEGORIES` en `lib/intake.ts` del Panel). El Panel no fusiona por nombre; el detalle lo define su ruta `/api/intake`.
- **Entrega y reintentos («outbox»).** D1 del sitio sigue siendo la fuente. Tras guardar el folio, el Worker lo envía en segundo plano (`ctx.waitUntil`, límite de 8 s) y anota el resultado en `panel_status`/`panel_at` (`migrations/0004_panel.sql`): vacío = pendiente, `entregado` (201 con `{"status":"creado"}` o 200 con `{"status":"duplicado"}`: cuentan el código y el cuerpo), `error:<código>` (`error:401`, `error:404`, `error:503`, `error:302`, `error:red`, `error:tiempo`, `error:respuesta` si el cuerpo no es el del contrato…). Las redirecciones no se siguen (`redirect: 'manual'`), así una página de acceso que responda 200 no cuenta como entrega. El cron de cada hora reintenta hasta 20 pendientes o con error, primero los nunca intentados; si el Panel está apagado (503), rechaza la firma (401), no tiene la ruta (404), redirige, contesta fuera del contrato o no responde, se detiene hasta la siguiente hora. Un 400 o un 500 se tratan como problema del folio y la corrida sigue. Reenviar es seguro: el Panel responde «duplicado» si el folio ya existía.
- **Apagado por omisión.** Sin el binding o sin `MILLA_INTAKE_SECRET` no se envía nada, la respuesta al visitante no cambia y los folios quedan pendientes. Del lado del Panel, `/api/intake` responde 503 mientras falten `MILLA_INTAKE_SECRET` o `INTAKE_FIRM_ID`.
- **Registros anteriores.** La migración 0004 marca lo recibido antes como `omitido:anterior`: no se envía solo. Para mandar uno: `UPDATE contact_messages SET panel_status = NULL WHERE reference = 'FOLIO-…' AND suppressed_at IS NULL;` (o `advisory_requests` para una cita).
- **Citas canceladas o no confirmadas y mensajes descartados.** Una cita en estado «Cancelada» o «No confirmada» no se envía ni la reintenta el cron (crearía un evento pendiente en un horario ya liberado), ni un mensaje guardado marcado «No deseado» o «Archivado» (crearía un prospecto y una tarea «Responder»). Su `panel_status` no cambia: si se reactiva, el cron lo entrega. Las citas «Realizada» y «No asistió» sí se envían: el registro del despacho las necesita.
- **Cancelación ARCO también en el Panel.** Una fila suprimida (ARCO o plazo) nunca se entrega ni se reintenta. Sólo la cancelación ARCO se propaga (la supresión por plazo no: ver «Plazos de conservación»). Si el folio llegó al Panel (`entregado`) o pudo llegar (tiempo agotado, red, 5xx, redirección o respuesta fuera del contrato), la misma sentencia que lo suprime aquí deja `panel_supresion = 'pendiente'` (migración 0005; se evalúa con el `panel_status` del momento de la escritura, así una entrega que termina justo antes no se escapa), y el Worker pide la supresión al Panel:
  - **Contrato.** `POST https://panel-milla.internal/api/intake/suprimir` por el mismo binding, con las mismas cabeceras `x-fecha` y `x-firma` (HMAC-SHA256 de `x-fecha + "." + cuerpo`), el mismo límite de tamaño y la firma comprobada antes de leer el JSON. Cuerpo `{"folio":"FOLIO-…|CITA-…","motivo":"…"}` (5 a 300 caracteres) y, si el sitio ya no guarda su copia bloqueada, `"bloquear":true`. Respuestas: 200 `{"status":"suprimido","registros":n,"conservados":k}`, con `"bloqueados":b` si hay alguno, si hay registros de ese folio (también al repetir una supresión ya hecha: es idempotente), con n = suprimidos, incluidos los que ya lo estaban, b = cuántos de esos n quedaron bloqueados en la papelera del Panel en lugar de vaciarse, y k = los que no se tocaron por estar ligados o tener documentos; 200 `{"status":"sin_registros"}` sólo si no hay ninguno; 400 cuerpo inválido; 401 firma o fecha; 503 `{"status":"apagado"}` sin configuración. Una respuesta sin `conservados` (versión anterior del Panel) cuenta como k = 0; un `conservados` o un `bloqueados` que no sea un entero ≥ 0 es `error:respuesta`.
  - **Qué hace el Panel.** En cada registro del despacho que el sitio creó desde el folio (`data._source.folio`), también en la papelera, salvo los ligados y los que tienen documentos (ver abajo), los que ya estaban bloqueados (no se tocan) y los que el equipo editó (pasan a la papelera con el motivo «Bloqueo <folio>», con sus datos, 5 años): título «Datos suprimidos (<folio>)», vacía los datos personales y el texto libre de `data` (conserva `_source`, `_batch` y estado, tipo y fechas no personales), vacía `before`/`after` en la bitácora de esos registros (conserva quién, cuándo y la acción) y agrega el evento `intake.suppress` con folio, motivo, número de registros y, si los hay, cuántos y cuáles (por su id) se conservaron, sin datos personales. Todo en un lote atómico de D1.
  - **Motivo.** Texto fijo: «Supresión de datos personales registrada en la bandeja del sitio.» El motivo que se escribe en la bandeja no viaja al Panel, porque queda en su bitácora después de la supresión y podría repetir datos de la persona.
  - **Orden.** Primero la supresión aquí y su entrada «supresión de datos» en la bitácora (con el motivo, Cal.com y lo que falta a mano); después la llamada al Panel, y su resultado en una entrada aparte «Panel de MILLA» sin usuario. Así, si quien suprime cierra la página mientras el Panel responde (Cloudflare puede cancelar el trabajo pendiente de esa petición), la supresión ya quedó registrada y el cron hace la llamada.
  - **Resultado.** `suprimido` o `sin_registros` → `panel_supresion = 'hecho'`, también con k > 0 (el Panel hizo lo que le toca; lo demás es decisión del despacho). Cualquier otra cosa → `error:<código>` (`error:503`, `error:401`, `error:404`, `error:400`, `error:302`, `error:tiempo`, `error:red`, `error:respuesta`, `error:sin_configurar`). La supresión manual llama en el acto (límite de 8 s); si no se confirma, `pendientes` dice que el Panel todavía no la confirma, por qué en palabras (por ejemplo, «el Panel todavía no tiene publicada esa función» o «el Panel rechazó la firma: revisa que el secreto compartido sea el mismo en los dos Workers»), que el sistema la reintenta cada hora y que antes de responder a la persona hay que confirmar en el folio que diga «Borrado también en el Panel». No promete plazo: un 401, un 404 o una conexión sin configurar no se arreglan solos. El cron de cada hora reintenta hasta 20, el de intento más antiguo primero, y se detiene con 401, 404, 503, redirección, red, tiempo o respuesta fuera del contrato; cada confirmación queda en la bitácora del folio como «Panel de MILLA». Si la entrega termina después de la supresión, el Worker vuelve a marcarla y la pide de nuevo.
  - **Registros ligados (decisión del 22-dic-2026).** El Panel no vacía por su cuenta un registro creado desde el folio si otro registro del despacho que no salió de ese folio ya lo referencia, con el mismo criterio con el que el Panel impide borrar un cliente con registros ligados (`linkedWhere`: otro registro que lo tiene como asunto, sección o cliente). En la práctica, al cliente sólo lo liga un asunto o un expediente del archivo físico que lo tiene en «Cliente»: las tareas y las reuniones del Panel no se ligan a un cliente, y las notas que el equipo escriba en su ficha tampoco la ligan (por ellas el registro se bloquea en la papelera, no se vacía). Desde el 25-dic-2026 también se conserva el registro que tiene documentos, porque de ellos no hay copia bloqueada: después de revisarlo, se borra allá con el motivo «Bloqueo FOLIO-…», queda bloqueado 5 años en la papelera y desde la fecha que marca ahí el titular lo vacía con «Suprimir datos». Ese registro ligado no se toca: ni título, ni datos, ni documentos, ni su bitácora. Si la persona ya es cliente, vaciarlo dejaría su asunto ligado a un cliente sin datos y borraría documentos, contratos incluidos, que no se recuperan; y la ley no obliga a cancelar en todos los casos: el art. 25 de la LFPDPPP (DOF 20-03-2025, texto vigente con la reforma del 14-11-2025; antes art. 26 de la ley de 2010) enumera cuándo el responsable no está obligado a cancelar, entre ellos cuando los datos son necesarios para cumplir un contrato con la persona o deben tratarse por disposición legal. Decidirlo es del despacho, no del sistema. Con k > 0, el sitio deja en `pendientes` (respuesta de la supresión) y en `pendiente_manual` la tarea «Panel de MILLA: k registro(s) del folio … no se suprimieron porque ya están ligados a otros registros (por ejemplo, un asunto) o tienen documentos. Revisa si alguna causa del artículo 25 de la LFPDPPP justifica conservarlos, como un contrato vigente con la persona o una obligación legal: si la hay, dile en la respuesta qué datos se conservan y por qué; si no, quita allá el vínculo (por ejemplo, el cliente en el asunto) y, antes de responderle, que el titular de la bandeja pida otra vez la supresión con «Pedir otra vez al Panel» en este folio. Si tiene documentos, bórralo allá con el motivo «Bloqueo FOLIO-…»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos».» (cualquier cuenta ve la tarea; el botón, sólo el titular; una sola vez aunque la llamada se repita; si el Panel responde otra cifra, la tarea se actualiza, y si ya no conserva ninguno, se quita), la bitácora del folio dice cuántos se conservaron y los registros del Worker (Workers Logs) guardan la advertencia `panel_supresion_conservados` con el tipo y k, sin folio. Es `console.warn`, no `console.error`: no es una falla y la petición responde 200, y una ocurrencia de Workers Issues guardaría 7 días los datos de la petición (pueden incluir la IP); según la documentación de Workers Issues (consultada el 22-dic-2026), Issues detecta excepciones, respuestas 5xx y registros de nivel error o con un objeto Error o una traza, así que un `console.warn` con texto y números no abre ocurrencia. La tarea se cuenta en el resumen de la bandeja (`manuales`). La respuesta a la persona va en el plazo del art. 31 de la LFPDPPP (20 días desde que se recibió la solicitud, ampliables una vez por otro tanto si se justifica).
  - **Volver a pedirla.** Si el equipo quita allá el vínculo (por ejemplo, el cliente en el asunto) y no hay causa para conservarlos, el titular vuelve a pedir la supresión del folio con «Pedir otra vez al Panel» (aparece en el folio cancelado por ARCO mientras el Panel conserve registros ligados). Así el resultado queda en la bitácora del folio y la tarea se quita o se actualiza sola. También se pueden bloquear allá, uno por uno, borrándolos con el motivo «Bloqueo FOLIO-…», pero entonces la tarea de la bandeja se da por atendida a mano. Antes de pedirla, la bandeja confirma que lo que esté en la papelera del Panel ya no cuenta como vínculo (si el asunto que ligaba al cliente está en la papelera, el cliente se suprime) y que lo que tenga documentos se conserva; si la revisión de los conservados ya se marcó como atendida (por ejemplo, para conservarlos por una causa del art. 25), lo advierte antes. El botón llama a `POST /api/admin/item/panel-supresion` con `{type, ref}` (sólo el titular; sólo un folio suprimido por ARCO cuya supresión en el Panel ya está `hecho`), la marca `pendiente`, deja «Supresión pedida otra vez al Panel desde la bandeja.» en la bitácora con el usuario, llama al Panel en el acto y responde como la supresión (`pendientes`, `panel`); si el Panel no la confirma, la bandeja dice sólo «Supresión pedida.» y el motivo (y si el sistema la reintenta) viene en `pendientes`. Responde 409 con un mensaje según el caso: otra petición la está pidiendo en este momento (menos de un minuto: «vuelve a abrir el folio en unos segundos»); otra acaba de terminar; la anterior no se confirma (con el mismo aviso de la supresión, que con la conexión sin configurar no promete reintentos cada hora); el Panel rechazó el folio (si se registró a mano, se bloquea allá en la papelera); el folio no llegó al Panel; el folio se suprimió por plazo (usar «Registrar cancelación ARCO»), o no es una cancelación ARCO. Tras un 409 la bandeja vuelve a abrir el folio con el mensaje junto al botón (o arriba, si el botón ya no aplica). Mientras la supresión pedida otra vez está `pendiente` o con error, el botón no aparece y el folio dice «Ya se pidió otra vez la supresión al Panel: el resultado aparecerá en «Supresión en el Panel» cuando el Panel responda.». Desde el Box, con el SQL de abajo: el cron la hace en la siguiente hora. Ni «Supresión pedida otra vez…» ni «Supresión pedida de nuevo…» cuentan como resultado del Panel en la bandeja: sólo cuenta lo que responde el Panel. En los dos casos el resultado queda en la bitácora del folio; si ya no hay registros ligados, la tarea de los conservados se quita sola, y si todavía los hay, vuelve con la cifra nueva aunque el titular ya la hubiera dado por atendida.

```sh
# Para una cita (CITA-…): advisory_requests en lugar de contact_messages y 'advisory' en lugar de 'contact'.
npx wrangler d1 execute millabogados --remote --command "UPDATE contact_messages SET panel_supresion = 'pendiente', panel_supresion_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE reference = 'FOLIO-…' AND supresion_tipo = 'arco' AND panel_supresion = 'hecho'; INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail) SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now'), NULL, 'Panel de MILLA', 'contact', reference, 'Supresión pedida de nuevo al Panel desde el Box tras quitar vínculos.' FROM contact_messages WHERE reference = 'FOLIO-…' AND panel_supresion = 'pendiente'"
```

  - **Lo que no alcanza.** El Panel sólo vacía lo que el sitio creó desde el folio y no está ligado; lo que el equipo registró aparte con los datos de la persona (asuntos, tareas, notas o documentos) se revisa a mano. Por eso cada cancelación ARCO de un folio que llegó al Panel deja ese recordatorio en `pendientes` y en `pendiente_manual`.
  - **Suprimidos antes de la 0005.** La migración marca `pendiente` los folios ya suprimidos que llegaron o pudieron llegar al Panel (con la versión anterior, su bitácora pedía borrarlos a mano). Es idempotente: si ya se borraron allá, el Panel responde «sin_registros».
  - Un 400, 401, 404 o 503 de la **entrega** es un rechazo antes de escribir: ese intento no creó nada en el Panel. Si fue el único (o los anteriores también fueron rechazos), el folio no está allá y su supresión no llama a nada. Pero `panel_status` guarda un solo intento: por eso un 401, 404 o 503 no reemplaza un intento anterior que pudo llegar (tiempo agotado, red, 5xx, redirección o respuesta fuera del contrato), que se conserva (`panelStatusTrasIntento` en `src/admin.js`; `panel_at` sí cambia). Así, si el Panel se apaga o se rota el secreto en un solo lado después de un envío dudoso, la cancelación ARCO sigue pidiendo la supresión allá. El cron sigue cortando con el resultado real del intento.
  - **Dónde se ve.** `panel_supresion` en la lista y el detalle de la bandeja, `panel.supresion` en el resumen y la respuesta de la supresión (`panel.supresion`, `panel.registros`, `panel.conservados`). Los registros conservados no tienen un estado propio: `panel_supresion` queda en `hecho` y la tarea queda en `pendiente_manual` hasta que el titular la da por atendida.
- **Estado del folio también en el Panel (25-dic-2026).** Cuando la bandeja cambia el estado de un folio que llegó (o pudo llegar) al Panel, la misma sentencia deja `panel_estado = 'pendiente'` (migración 0007) y el Worker lo avisa en el acto.
  - **Contrato.** `POST https://panel-milla.internal/api/intake/estado` por el mismo binding y con la misma firma. Cuerpo `{"folio","tipo":"cita|buzon","estado","actualizado"}`, sin datos de la persona. Respuestas: 200 `{"status":"actualizado"}` o `{"status":"sin_cambios"}` → `hecho`; 200 `{"status":"sin_registros"}` → `sin_registros` (allá se suprimió o ya no existe; lo que está en la papelera sí se actualiza); 400 o 413 → `rechazado:<código>`, que no se reintenta; cualquier otra cosa → `error:<código>`, y el cron de cada hora la repite (hasta 20, primero el más antiguo).
  - **Qué cambia allá.** En una cita, el estado aparece al inicio del título de la reunión («Cancelada · …», «Confirmada · …») y en una línea de sus notas. En un mensaje guardado, cambia la columna de la tarea: «En revisión» la pasa a «En curso», y «Respondido», «Archivado» o «No deseado», a «Por revisar». El Panel nunca la da por terminada: eso lo decide el equipo. Lo demás del registro no se toca.
  - **Orden.** El Panel ignora un aviso más viejo que el último que aplicó, y el sitio sólo anota el resultado si nadie cambió el estado mientras tanto. Un folio que cambia antes de llegar al Panel avisa su estado en cuanto se entrega: el aviso queda pendiente en la misma sentencia que anota la entrega.
  - **Folios que cambiaron de estado con el código anterior.** La migración 0007 los deja sin aviso (`panel_estado` vacío). Después de publicar el Worker, una sola vez: contar con `SELECT COUNT(*)` y la condición de abajo y, si hay alguno, marcarlo (escribe en la base de producción: va con el «sí» de Emi). El 25-dic-2026 las dos tablas estaban vacías, así que no hacía falta.

```sql
UPDATE advisory_requests SET panel_estado = 'pendiente', panel_estado_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE suppressed_at IS NULL AND status <> 'pending' AND panel_estado IS NULL AND (panel_status = 'entregado' OR (substr(panel_status, 1, 6) = 'error:' AND panel_status NOT IN ('error:400', 'error:401', 'error:404', 'error:503')));
UPDATE contact_messages SET panel_estado = 'pendiente', panel_estado_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE suppressed_at IS NULL AND status <> 'nuevo' AND panel_estado IS NULL AND (panel_status = 'entregado' OR (substr(panel_status, 1, 6) = 'error:' AND panel_status NOT IN ('error:400', 'error:401', 'error:404', 'error:503')));
```

  - **Dónde se ve.** «Estado en el Panel» en el detalle del folio y, en el resumen, cuántos cambios todavía no se ven allá (`panel.estados`). Si el Panel no lo aplica en ese momento, la bandeja dice por qué. Mientras `panel-milla` no publique la ruta, el resultado es `error:404` y se reintenta solo.
- **Consultar el estado.** `npx wrangler d1 execute millabogados --remote --command "SELECT panel_status, COUNT(*) FROM contact_messages GROUP BY 1"` (y lo mismo con `advisory_requests`; para las supresiones, `GROUP BY panel_supresion`). Los errores del Worker aparecen como `panel_entrega` o `panel_supresion` con el tipo y el código, y los registros conservados por estar ligados, como advertencia en los registros del Worker (no en Issues), como `panel_supresion_conservados` con el tipo y cuántos, sin folio ni datos personales.
- **Para activarlo.** 1) Aplicar las migraciones (`npm run db:migrate:remote`). 2) Desplegar el Panel con sus rutas `/api/intake`, `/api/intake/suprimir` y `/api/intake/estado`, `INTAKE_FIRM_ID` y el secreto. 3) Cargar el mismo secreto en este Worker y desplegar. 4) Enviar un folio de prueba con datos ficticios, comprobar que aparece en el Panel y que `panel_status` dice `entregado`; suprimirlo en la bandeja y comprobar que la respuesta trae `panel.supresion = 'hecho'`, que en el Panel quedó «Datos suprimidos (<folio>)» y que el folio aparece en `GET /api/admin/manual` hasta darlo por atendido. Antes de recibir datos reales: confirmar que el asistente con modelo esté apagado en `panel-milla` y que el Aviso de Privacidad cubra el registro en el sistema interno del despacho.

## Qué fechas ofrece la agenda

Decisión del 29-dic-2026 (`bookingWindow` y `HORA_DE_CORTE = 16` en `src/worker.js`). La bandeja se revisa dos veces por día hábil, al empezar el día y después de las 16:15 (`docs/OPERACION.md`). Para que siempre haya una revisión entre la solicitud y la cita:

- Pedida en día hábil antes de las 16:00 de la Ciudad de México, la primera fecha es el siguiente día hábil.
- Pedida después de esa hora, en fin de semana o en día de descanso, la primera fecha es el segundo día hábil. Por ejemplo, el jueves 31 de diciembre de 2026 a las 17:00, el martes 5 de enero de 2027.
- La última fecha es 29 días después de hoy. Los horarios son 09:00, 11:00, 13:00 y 16:00.
- Una fecha que ya no se puede pedir responde 400 con `"code":"slot_invalid"`, y un horario que otra persona acaba de tomar, 409 con `"code":"slot_taken"`: con esos códigos la página regresa al paso de la fecha sin borrar lo escrito.

### Días inhábiles

La agenda no ofrece ni acepta los días de descanso obligatorio del artículo 74 de la Ley Federal del Trabajo, calculados por año en `src/worker.js` (`diasInhabiles`): 1 de enero; primer lunes de febrero; tercer lunes de marzo; 1 de mayo; 16 de septiembre; tercer lunes de noviembre; 1 de octubre cada seis años cuando hay transmisión del Poder Ejecutivo Federal (2024, 2030…; fracción VII reformada en el DOF del 30-09-2024), y 25 de diciembre. La fracción IX (jornada electoral) cae en domingo, que la agenda ya excluye. No incluye cierres propios de la firma (por ejemplo, 24, 30 o 31 de diciembre), que hoy se ofrecen como días normales: si Emi decide alguno, se agrega aparte y se documenta como decisión de la firma, no como ley.

- `GET /api/advisory` devuelve `closed`: las fechas inhábiles dentro del rango pedido, para que el calendario las deshabilite.
- `POST /api/advisory` con una de esas fechas responde 400: «Ese día es de descanso obligatorio y no damos citas. Elige otra fecha. Lo que escribiste sigue aquí.».
- Pruebas: 2026 (1-ene, 2-feb, 16-mar, 1-may, 16-sep, 16-nov, 25-dic) y 2027 (1-ene, 1-feb, 15-mar, 1-may, 16-sep, 15-nov, 25-dic).

## Avisos de errores (Workers Issues)

Sin correo configurado, un corte de la conexión con el Panel o un error del cron sólo quedaba en los registros del Worker (7 días). `wrangler.jsonc` activa **Workers Issues** (`"observability": { …, "issues": { "enabled": true } }`, admitido por Wrangler 4.134 o posterior; el repositorio usa 4.177): agrupa las excepciones, los 5xx y los `console.error` del Worker (`panel_entrega`, `panel_rechazo`, `panel_revision`, `panel_supresion`, `panel_reintento`, `panel_supresion_reintento`, `panel_estado`, `panel_estado_reintento`, `correo_fallido`, `cal_horarios`, `limpieza_fallida`, `agenda_saturada`, `conservacion_pendiente_manual`, `api_error`, `hash_salt_config`, `turnstile_config`). Ninguno lleva folio, destinatarios ni contenido. Las advertencias (`console.warn`: `turnstile_rechazo` y `panel_supresion_conservados`) se quedan en los registros del Worker y no abren ocurrencias. Según la documentación de Cloudflare (Workers › Observability › Issues, consultada el 22-dic-2026) es gratuito durante la beta abierta, para todas las cuentas; procesa sólo lo que ocurre después de activarlo. Activo desde la publicación del 24/12/2026. Ojo: si alguna vez se activa desde el panel, también debe seguir en `wrangler.jsonc` o la siguiente publicación lo apaga.

El aviso no sale solo: hay que crear una automatización en el panel de Cloudflare, una vez y por Emi (necesita un destino suyo):

1. Workers & Pages › `millabogados` › **Issues** › **Automations** › **Add automation**.
2. Disparador **Occurrence threshold** con valor `1` (avisa al primer caso de cada problema nuevo; no vuelve a avisar por cada repetición) y, si se quiere, otro de **Recurrence after inactivity** (por ejemplo 24 h) para enterarse cuando un problema resuelto regresa.
3. Destino: un webhook HTTPS, un servicio de chat o una herramienta de incidentes (la documentación no lista el correo como destino de Issues). Guardar la URL y su secreto como credenciales, nunca en el repositorio.
4. **Enabled** › **Create**.

Mientras no haya destino, revisar la pestaña **Issues** del Worker y el resumen de `/bandeja` (pendientes, errores, supresiones sin confirmar y pendientes manuales) al menos una vez al día. `conservacion_pendiente_manual` no es una falla: avisa que la supresión por plazo dejó tareas a mano, que se ven en los pendientes de la bandeja. Las tareas de los registros que el Panel conservó por estar ligados no llegan a Issues (son una advertencia en los registros): se ven en el resumen de la bandeja (`manuales`), igual que los folios abiertos en el Panel sin actividad en 12 meses (`revision`).

**Privacidad de Issues y de los registros.** Según la documentación de Cloudflare (Issues › Investigate issues, consultada el 22-dic-2026), cada ocurrencia muestra «Invocation and request details» y se conserva 7 días. Para Workers Logs, la misma documentación advierte que los encabezados de la petición pueden conservar la IP del cliente (`cf-connecting-ip`); la de Issues no detalla qué encabezados guarda. Si un error ocurre durante el envío de un visitante (por ejemplo, `panel_entrega` con el Panel caído o `correo_fallido`), su IP puede quedar en esa ocurrencia. Por eso el Aviso (sección 06) no dice que el registro técnico nunca guarda la IP: dice que el registro no guarda cada visita, sólo los errores y los rechazos de la verificación, y que en esos casos Cloudflare puede conservar hasta 7 días los datos técnicos de la petición, que pueden incluir la dirección IP. Los rechazos de la verificación (`turnstile_rechazo`) son advertencias: no abren ocurrencias en Issues y quedan en los registros del Worker. Si esa frase sale del Aviso, en el mismo commit se apaga Issues (`"issues": { "enabled": false }`) y se revisa qué guardan los registros de los rechazos. Después de publicar, provocar un error de prueba con datos ficticios y revisar qué guarda la ocurrencia. El aviso de folios nuevos por correo ya está decidido: sale cuando se active el correo (ver «Correo automático»).

## Límites conocidos

- Las cancelaciones ARCO llegan solas al Panel (sólo lo que el sitio creó desde el folio, no está ligado a otros registros ni tiene documentos; lo demás queda como pendiente a mano), también las que se registran después de la supresión por plazo; la supresión por plazo no: deja la tarea de revisarlo allá. Los cambios de estado llegan solos; lo que cambia es el estado, no la fecha ni la hora de la cita.
- Un folio abierto que está en el Panel no se suprime nunca solo, ni aquí ni allá: el resumen de la bandeja lo cuenta para revisarlo después de 12 meses sin actividad (`revision`), pero cerrarlo, y revisar lo de allá, sigue siendo una decisión del equipo.
- El estado va del sitio al Panel, nunca al revés: si en el Panel se mueve o se cancela la reunión, la bandeja no se entera.
- La supresión en el Panel usa la hora de cada Worker para no pisar un intento más nuevo con el resultado de uno viejo; si dos relojes difieren, a lo más el resultado se descarta y el cron vuelve a pedirla (es idempotente).
- Con Workers Paid, el plan actual de la cuenta, el tope es de 10,000 consultas a D1 por invocación. Si volviera a Workers Free (1,000 consultas y 50 peticiones externas por invocación), una corrida del cron con muchos envíos o supresiones del Panel pendientes podría pasar del tope. No deja datos a medias: lo que no alcanzó a escribirse se repite en la siguiente hora (el Panel responde «duplicado» o vuelve a suprimir lo ya suprimido), aunque puede faltar en la bitácora la entrada «Panel de MILLA» de una supresión que sí se confirmó.

- No hay enlace de autogestión de citas (reprogramar o cancelar); se pide por correo citando el folio. Un mismo correo puede tener hasta dos citas vigentes (`MAX_CITAS_VIGENTES` en `src/worker.js`; cifra a confirmar con Emi).
- El CSV neutraliza fórmulas al inicio de la celda y después de `;` o tabulador, no después de un salto de línea (lo haría con cualquier lista con guiones). Abrir el archivo con «Datos › Desde texto» si una celda trae varias líneas.
- La huella de conexión es por IP: un atacante con muchas IP no queda frenado por el límite de 5 por hora; lo frena Turnstile.
- No hay recuperación de contraseña por correo, tampoco cuando se active el correo automático; el titular puede crear otra cuenta o restablecerla desde el Box.
- No se envían acuses por WhatsApp: se quitó la casilla porque no existe integración con Meta.
- La conversión de husos asume Ciudad de México en UTC-6 todo el año (sin horario de verano desde 2022).
