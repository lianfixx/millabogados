# Registro de cambios

Lo más reciente arriba. Formato y reglas: `ia/PROTOCOLO.md`, sección 3. Cada entrada lleva la línea `Agente:`.

## 2026-12-22 · diseño, anclas, vidrio, agenda con días inhábiles y textos verificables (frontend)

- Agente: Claude Code (sesión en la nube, parte de frontend) (backend: ver entrada siguiente)
- Solicitud: Emi, 22/12/2026: que el sitio se vea increíble sin perder estilo, colores, secciones ni la escultura; natural y sin aire de plantilla; todos los botones funcionando; persuasión que transmita seguridad y confianza, y conexión con el Panel. Decisión tomada: sin patrones oscuros (LFPC art. 32 y ética profesional) y sin three.js.
- Cambios: (1) Anclas: se quitó `content-visibility` de las secciones del inicio y el margen doble (`scroll-padding-top` = altura real del encabezado; `scroll-margin-top: 0`). (2) Encabezado de vidrio con `backdrop-filter` estándar y `-webkit-`, variante azul marino translúcida con logotipo claro sobre secciones oscuras (IntersectionObserver), respaldo opaco con `prefers-reduced-transparency` o sin soporte. (3) Inclinación 3D de «Equilibrio 01» (±6°, requestAnimationFrame, solo puntero fino, apagada con movimiento reducido). (4) Revelado al hacer scroll escalonado 60 ms que solo oculta lo que está fuera de pantalla y nunca sin JS ni con movimiento reducido. (5) Barra fija en móvil (Agendar consulta + WhatsApp) en vidrio marfil, con zona segura, oculta en portada, agenda, contacto, pie y menú. (6) Brillo dorado en botones principales; se retiró el ripple. (7) Acordeón con apertura suave (`::details-content`, `interpolate-size`) y `@view-transition` entre páginas, ambos como mejora progresiva. (8) Legibilidad: textos de 12 px como mínimo (etiquetas 11 px), sin justificado en semblanzas, áreas táctiles de 44 px; 404 con logo y marca hacia «/». (9) Logo en WebP 2x/3x con `<picture>` y respaldo PNG de 25 KB; Turnstile se descarga a 600 px del formulario o al primer foco, sin cambiar los estados de `createTurnstile`. (10) Agenda: lee `closed` de `GET /api/advisory` y deshabilita esos días con etiqueta «inhábil»; sin contadores de horarios. (11) Textos del inicio y de servicios reescritos sin frases de plantilla; confianza por lo verificable (responsable con nombre, cédula, proceso, folio, qué pasa después); la agenda y los acuses ya no prometen correo automático («Te confirmamos la cita y el enlace por correo o WhatsApp»). (12) Aviso de Privacidad 4.2 (22-12-2026): registro en el sistema interno de gestión de asuntos (mismo responsable, Cloudflare, cuenta y contraseña por persona; no es transferencia); con la cancelación, supresión inmediata en el sitio y bloqueo en ese sistema hasta su supresión al terminar el periodo de bloqueo; Meta también cuando la firma escribe por WhatsApp.
- Correcciones tras la revisión adversarial: el Aviso ya no afirma que el sistema interno exige segundo factor (no es obligatorio en todas las cuentas del Panel) ni que ahí se borra de inmediato (el Panel sólo marca como borrado y conserva el historial); `site.css` y `app.js` se cargan con `?v=20261222` en las 9 páginas para que nadie reciba el HTML nuevo con el CSS viejo en caché; la barra móvil es `<nav aria-label="Acciones rápidas">`; si el día guardado en el borrador resulta inhábil, la agenda lo avisa y guarda el borrador; la meta descripción de civil y familiar coincide con su nuevo texto.
- Archivos: `public/index.html`, `public/404.html`, `public/aviso-de-privacidad.html`, `public/terminos-y-condiciones.html`, `public/servicios/*.html`, `public/assets/site.css`, `public/assets/app.js`, `public/milla-logo-{160,240}.webp`, `public/milla-logo-claro-{160,240}.webp`, `public/milla-logo-160.png` y este registro.
- Verificación (Playwright/Chromium sobre `wrangler dev` local, 390 y 1440 px, con y sin movimiento reducido): 32/32 casos de anclas con desfase 0 px entre la sección y el encabezado (antes: hasta 3 773 px abajo en móvil y 594 px arriba en escritorio); menú, barra móvil, acordeón, calendario (25-dic «inhábil»), 404 y sin JS correctos; consola sin errores; axe-core (WCAG 2.2 AA) sin infracciones en inicio, servicio, aviso, términos y 404, ni en el encabezado oscuro y la barra; Turnstile diferido probado con la clave de prueba de Cloudflare. Peso del inicio: 192 KB → 132 KB transferidos (sin contar Turnstile, que en producción ya no se descarga al abrir).
- Pendiente: antes de publicar el Aviso 4.2, que Emi decida cómo se suprime de verdad un folio en el Panel (hoy se puede restaurar y queda en `audit`) y confirme que todas las cuentas de `panel-milla` tienen segundo factor; quién revisa `/bandeja` y con qué frecuencia mientras no haya avisos por correo (los textos dicen que una persona revisa cada mensaje); probar en Safari e iPhone reales (vidrio, `::details-content`, view transitions); universidad de cada título y cédula de Emi (Ley de Profesiones art. 42); tiempo de respuesta que se pueda cumplir antes de publicarlo; mostrar en `/bandeja` los pendientes de supresión en el Panel (pista de frontend del backend). No se publicó.

## 2026-12-22 · conexión con el Panel de MILLA, días inhábiles y límites de tiempo (backend)

- Agente: Claude Code (sesión en la nube, parte de backend) (frontend: ver entrada del mismo día)
- Ajuste final (integración): un 400 o 413 del Panel queda como `rechazado:<código>` y no se reintenta cada hora (prueba nueva; 55/55). La bandeja muestra en cada folio el estado de la entrega al Panel y los pendientes al cambiar el estado (por ejemplo, cancelar en el Panel una cita ya registrada).
- Solicitud: Emi, 22/12/2026: que todo quede conectado al Panel de despacho (instancia `panel-milla`, aparte de la de Castorena) para operar de verdad, con todos los botones funcionando.
- Cambios: entrega de cada folio del buzón y de la agenda al Panel por Service Binding `PANEL` → `panel-milla` (`POST /api/intake`), firmada con HMAC-SHA256 y el secreto compartido `MILLA_INTAKE_SECRET`, en segundo plano (`ctx.waitUntil`, 8 s) y con patrón «outbox»: `panel_status`/`panel_at` en `migrations/0004_panel.sql`, reintento de hasta 20 pendientes por hora en el cron, filas suprimidas nunca se entregan y lo anterior a la migración queda `omitido:anterior`. Sin binding o secreto no se envía nada y la respuesta no cambia. La supresión ARCO avisa si el folio ya estaba en el Panel. Días de descanso obligatorio del art. 74 LFT calculados por año (fr. VII: 1 de octubre, reforma DOF 30-09-2024, verificada en el texto vigente de la Cámara de Diputados); sin cierres propios de la firma. `GET /api/advisory` devuelve `closed` y `POST` los rechaza con 400. Límite de 8 s en Resend y Cal.com; si Cal.com falla, la agenda sigue en modo local (`calendarUnavailable: true`) y la cita queda para confirmar a mano.
- Archivos: `src/worker.js`, `src/admin.js`, `migrations/0004_panel.sql`, `tests/worker.test.mjs`, `wrangler.jsonc`, `docs/CLOUDFLARE.md` y este registro.
- Correcciones tras la revisión adversarial: las citas canceladas o no confirmadas no se envían al Panel ni las reintenta el cron (si se reactivan, se entregan); la supresión ARCO avisa también cuando el envío no se confirmó pero pudo llegar (tiempo agotado, red, 5xx); cancelar o no confirmar una cita entregada pide cancelarla también en el Panel y lo deja en la bitácora; una supresión o cancelación simultánea a la entrega queda en la bitácora; «entregado» exige el cuerpo del contrato y no se siguen redirecciones; 401, 404, redirecciones y respuestas fuera del contrato detienen la corrida del cron; si Cal.com no respondió, la cita queda `sin_consulta` y el correo a la firma pide verificar el horario en el calendario; la clave HMAC queda fijada como los bytes UTF-8 del secreto.
- Verificación: `node --test tests/worker.test.mjs` → 54/54 (Node 24.22.3), con un Panel simulado que verifica la firma y la ventana de ±300 s; `npx wrangler deploy --dry-run` correcto, con `env.PANEL (panel-milla)`. No se publicó ni se aplicó la migración en D1 remota.
- Pendiente: ruta `/api/intake` en `panel-milla` con `INTAKE_FIRM_ID`, que use como clave HMAC los bytes UTF-8 del secreto y responda el cuerpo del contrato (`creado`/`duplicado`); mostrar en la pantalla de la bandeja los `pendientes` del cambio de estado (pista de frontend); mismo `MILLA_INTAKE_SECRET` en los dos Workers; aplicar `0004_panel.sql` en remoto; prueba de punta a punta con datos ficticios; confirmar que el asistente con modelo está apagado en `panel-milla` y que el Aviso de Privacidad cubre el registro en el sistema interno; decidir con Emi si hay cierres propios (24 y 31 de diciembre).

## 2026-12-22 · pruebas de la bandeja y excepciones del control de secretos

- Agente: Claude Code (sesión en la nube, con permiso expreso de Emi para este cambio)
- Solicitud: Emi, 01/12/2026 («1.- Si» a ajustar los falsos positivos) y 22/12/2026 («autorizo absolutamente todo»); aprobó en la sesión el comando exacto.
- Cambios: `ia/guard.py` e `ia/test_guard.py` igualados con los de PANEL-FIRMA- (`main`), que admiten excepciones del control de secretos por archivo y huella SHA-256 de la línea, cada una con su motivo; `ia/politica.json` con 5 excepciones de `tests/worker.test.mjs` (4 contraseñas ficticias de prueba y la clave secreta pública de prueba de Turnstile). Una línea cambiada deja de coincidir y vuelve a marcarse. `ia/REGLAS.md` regenerado. Se suben las 36 pruebas que habían quedado fuera de `734b072`; con ellas, esa advertencia de «no publicar» queda resuelta.
- Archivos: `ia/guard.py`, `ia/test_guard.py`, `ia/politica.json`, `ia/REGLAS.md`, `tests/worker.test.mjs` y este registro.
- Verificación: `python3 ia/test_guard.py` → 34 pruebas correctas; `npm test` → 36/36.

## 2026-12-22 · bandeja privada, auditoría adversarial y Turnstile verificado de punta a punta

- Agente: Claude Code (sesión en la nube del 21 y 22/12/2026, con revisión adversarial por subagentes)
- Solicitud: Emi, 1/12/2026: aplicar Turnstile «de manera perfecta», verificar sí o sí lo pendiente, revisar que el sitio sea natural y sirva legalmente, y resolver «de manera perfecta» la lectura de consultas y citas; «Sí» a ajustar los falsos positivos del control de secretos.
- Cambios: bandeja privada `/bandeja` (`src/admin.js`, `public/bandeja.html`, `public/assets/bandeja.{js,css}`, migraciones `0002_bandeja.sql` y `0003_supresion_y_estados.sql`). Una revisión adversarial (8 agentes) confirmó 24 defectos y una segunda verificación 16 más; todos corregidos: bloqueo de acceso dirigido por correo, límite de intentos saltable con ráfagas, estados heredados del prototipo, choque de horarios «erika»/«ambos» (reserva atómica), carreras entre supresión, estado y notas (escrituras condicionadas), envío antes de que cargara Turnstile, Turnstile sin reintento, códigos de siteverify, claves de prueba aceptadas en producción, IPv6 por /64, campo trampa autocompletable, foco y regiones vivas, contraste. Aviso de Privacidad 4.1: finalidades que requieren consentimiento y las que no (art. 9), canal de origen fijo, huella seudonimizada hasta 24 h, supresión real (incluye Cal.com y correos), registros del Worker sin IP (`invocation_logs: false`), cookie de la bandeja; avisos simplificados completos (art. 16-II). Turnstile en el acceso a la bandeja; limpieza cada hora (cron).
- Archivos: `src/`, `public/`, `migrations/`, `wrangler.jsonc`, `docs/CLOUDFLARE.md` y este registro. **`tests/worker.test.mjs` queda fuera de este commit**: el control de secretos marca 5 líneas que son falsos positivos (4 contraseñas ficticias de prueba y la clave pública de prueba de Turnstile). Falta la decisión de Emi sobre la excepción; mientras tanto, las pruebas del repositorio no cubren la bandeja y la prueba vieja de Turnstile falla con este código. No publicar desde este commit.
- Verificación: `npm test` → 36/36 (Node 24.22.3); `wrangler deploy --dry-run` correcto; prueba de punta a punta en Chromium con las claves de prueba de Turnstile: buzón y agenda con folio, acceso a la bandeja, cambio de estado y supresión; axe sin hallazgos reales en inicio, aviso y bandeja (dos falsos positivos conocidos por fondo degradado). En producción, Chrome real carga el widget y Cloudflare rechaza al navegador automatizado con 600010 (esperado).
- Pendiente: domicilio del responsable (art. 15-I, decisión de Emi); dominio millabogados.mx (por comprar); Resend y Cal.com.

## 2026-12-01 · aviso de privacidad 4.0, redacción y Turnstile reforzado

- Agente: Claude Code (sesión en la nube)
- Solicitud: Emi, 30/11/2026 y 1/12/2026: borrar los registros de prueba, revisar que el sitio se lea natural y sirva legalmente, y aplicar Turnstile «de manera perfecta».
- Cambios: Aviso de Privacidad 4.0 revisado contra el texto vigente de la LFPDPPP (DOF 20-03-2025, última reforma 14-11-2025): artículos 7, 8, 15, 16, 28, 30, 31, 35, 36 y 40 (datos sensibles, sin finalidades secundarias, cláusula de transferencias, plazos ARCO de 20 y 15 días, Secretaría Anticorrupción y Buen Gobierno, cookies y almacenamiento del navegador); aviso simplificado junto a cada formulario (art. 16, fr. II); Términos 1.1; frases genéricas reescritas en inicio y servicios sin cambiar estructura. Turnstile: acción por formulario (`contacto`, `cita`) y dominio verificados en el servidor, clave de idempotencia, límite de 8 s con respuesta 503 si el servicio no contesta, renovación automática del token vencido, manejo de navegador no compatible y estado `data-verificacion` en el formulario. Registros de prueba de producción borrados con autorización de Emi.
- Archivos: `public/` (aviso, términos, inicio, servicios, `assets/app.js`), `src/worker.js`, `tests/worker.test.mjs` y este registro.
- Verificación: `npm test` → 14/14 aprobadas (Node 24.22.3).
- Pendiente: bandeja privada (lista en la copia local; el control de secretos marca como falsos positivos los nombres de variables de contraseña y espera decisión de Emi); domicilio del responsable (art. 15, fr. I); dominio millabogados.mx (por comprar); Resend y Cal.com.

## 2026-11-30 · publicación de prueba en workers.dev

- Agente: Claude Code (sesión en la nube, publicando desde el Box «main»)
- Solicitud: Emi, 30/11/2026: «Si» a publicar una prueba en workers.dev sin tocar el dominio actual.
- Cambios: D1 `millabogados` creada y migrada (`0001_inicial.sql`); Worker publicado en https://millabogados.milla-abogados.workers.dev con `HASH_SALT` como secreto; widget de Turnstile «MILLA ABOGADOS sitio» (dominios: el de workers.dev y millabogados.mx), secreto cargado con `wrangler secret put` por entrada estándar y clave pública en `wrangler.jsonc`. millabogados.com sigue intacto en su alojamiento actual.
- Archivos: `wrangler.jsonc` y este registro.
- Verificación: rutas públicas 200, `/no-existe` 404, cabeceras de seguridad y `x-robots-tag: noindex` en workers.dev; agenda y buzón probados en producción con Playwright: folios `CITA-20261130-GL2U` (luego marcada `cancelled` para liberar el horario) y `FOLIO-20261130-QL3Q`, ambos con nombre «PRUEBA Claude (borrar)».
- Pendiente: borrar esos dos registros de prueba cuando Emi lo autorice; Resend y Cal.com; dominio millabogados.mx.

## 2026-11-30 · sitio reconstruido para Cloudflare: buzón, agenda, legales, SEO y accesibilidad

- Agente: Claude Code (sesión en la nube)
- Solicitud: Emi, 30/11/2026: hacer que la página funcione realmente, «bajo el mismo estilo, espíritu y estructura», conservar adornos y escultura, conectar buzón, agenda (se queda Cal.com), páginas legales, SEO y accesibilidad, meter Cloudflare y publicar una prueba en workers.dev; nuevo dominio previsto millabogados.mx.
- Cambios: `public/` reconstruido desde el HTML público de millabogados.com (inicio, 5 servicios, aviso, términos, 404) sin React y con su CSS sin las reglas del panel antiguo; `public/assets/app.js` (menú, buzón, calendario, Turnstile, borradores); `src/worker.js` (API `/api/config`, `/api/contact`, `/api/advisory`, Cal.com v2 opcional, Resend opcional, límite de 5 envíos por hora, cabeceras de seguridad, `www` → dominio, `noindex` fuera de millabogados.mx); D1 `migrations/0001_inicial.sql`; `wrangler.jsonc` (Wrangler 4.162.0); metadatos SEO por página (títulos 51–58, descripciones 145–160), imagen para compartir 1200×630, sitemap y robots con millabogados.mx; contraste corregido (dorado oscuro `#8d621d` en texto sobre claro, pie y avisos) y calendario con rol `group`. Aviso de Privacidad 3.1: Cloudflare sustituye a OpenAI Sites como proveedor de alojamiento. Se quitaron la casilla de WhatsApp (no hay integración) y el enlace «Acceso firma» (el panel antiguo no se migra). La copia estática anterior pasa a `version-estatica-anterior/`.
- Archivos: `public/`, `src/worker.js`, `migrations/`, `tests/worker.test.mjs`, `wrangler.jsonc`, `package.json`, `package-lock.json`, `server.mjs`, `.gitignore`, `docs/CLOUDFLARE.md`, `tools/reconstruccion/`, `CLAUDE_GUIDE.md`, `README.md`, `version-estatica-anterior/` y este registro.
- Verificación: `npm test` → 13/13 aprobadas (Node 24.22.3); `npm run check` → dry-run correcto; `wrangler dev` con D1 local y Playwright → buzón y agenda registran folio, páginas 200 y 404 correcto, móvil 390 px sin desplazamiento horizontal, menú con Escape; axe (WCAG 2.1 AA) sin hallazgos salvo un falso positivo de contraste en campos del buzón (fondo real `#172331`).
- Pendiente: publicación en workers.dev (autorizada por Emi el 30/11/2026); claves de Turnstile, Resend y Cal.com; dominio millabogados.mx y su correo (¿contacto@millabogados.mx?); domicilio del responsable en el Aviso de Privacidad; revisión de Emi del texto legal 3.1; panel para leer consultas (destino: PANEL FIRMA).

## 2026-11-04 · corrección: puentes de skill con YAML válido

- Agente: Claude Code (sesión en la nube)
- Solicitud: autocorrección de Claude Code al revisar la skill matriz-castorena (4/11/2026).
- Cambios: los puentes `.claude/skills/` y `.agents/skills/` copiaban la descripción sin comillas; si contenía «: » el YAML quedaba inválido (afectaba a tareas-maestria y meta-ads-client-onboarding). Ahora va entre comillas, `ia/check_skill.py` rechaza valores que rompan el YAML y el control previo al commit revisa también los puentes.
- Archivos: `ia/check_skill.py`, `ia/politica.json`, `ia/REGLAS.md`, puentes de skill (si existen) y este registro.
- Verificación: `python3 ia/test_guard.py` → aprobado; `python3 ia/verificar.py inicio` → aprobado.
- Pendiente: ninguno.

## 2026-11-04 · corrección: flag de push mal formado

- Agente: Claude Code (sesión en la nube)
- Solicitud: autocorrección de Claude Code al revisar su propio comando (4/11/2026).
- Cambios: la regla que prohíbe forzar el push no atrapaba flags cortos mal formados que contienen `f` o `d` (por ejemplo `-f-never`); el patrón ahora es `-(?!-)\S*[fd]\S*`. Se añadió el caso a las pruebas. Ese push concreto (rama de mes.) fue de avance lineal y no borró historial.
- Archivos: `ia/politica.json`, `ia/REGLAS.md`, `ia/INSTRUCCIONES_PROYECTO.md` y este registro.
- Verificación: `python3 ia/test_guard.py` → aprobado; `python3 ia/verificar.py inicio` → aprobado.
- Pendiente: ninguno.

## 2026-11-04 · frenos de git también para Codex, ChatGPT y Gemini

- Agente: Claude Code (sesión en la nube)
- Solicitud: Emi, 4/11/2026: que los frenos de git funcionen también con Codex y ChatGPT, no solo con Claude.
- Cambios: `python3 ia/verificar.py inicio`, que `AGENTS.md` pide ejecutar a cualquier IA al empezar, ahora también activa los hooks de git si faltan (antes solo lo hacía el hook de Claude Code). Así Codex, ChatGPT con terminal y Gemini CLI quedan con los mismos frenos de commit y push. `AGENTS.md` e `ia/INSTRUCCIONES_PROYECTO.md` lo indican.
- Archivos: `ia/verificar.py`, `ia/test_guard.py`, `ia/INSTRUCCIONES_PROYECTO.md`, `AGENTS.md` y este registro.
- Verificación: `python3 ia/test_guard.py` → aprobado; `python3 ia/verificar.py inicio` → aprobado.
- Pendiente: ninguno.

## 2026-11-04 · arranque común entre IA (protocolo 1.1.0)

- Agente: Claude Code (sesión en la nube)
- Solicitud: Emi, 4/11/2026: «haz lo que tengas que hacer para que entiendas» las reglas al trabajar.
- Cambios: `python3 ia/verificar.py inicio` resume al empezar rama, último commit y su IA, reglas, registro vigente y hooks de git; en Claude Code corre solo con un hook `SessionStart` y activa los hooks de git si faltan. `ia/PROTOCOLO.md` pasa a 1.1.0; `AGENTS.md`, `GEMINI.md` e `ia/INSTRUCCIONES_PROYECTO.md` indican el comando a las demás IA.
- Archivos: `.claude/settings.json`, `ia/verificar.py`, `ia/test_guard.py`, `ia/PROTOCOLO.md`, `ia/INSTRUCCIONES_PROYECTO.md`, `AGENTS.md`, `GEMINI.md` y este registro.
- Verificación: `python3 ia/test_guard.py` → aprobado; `python3 ia/verificar.py inicio` → aprobado.
- Pendiente: ninguno.

## 2026-11-04 · registro obligatorio y trabajo entre IA

- Agente: Claude Code (sesión en la nube; modelo según la sesión)
- Solicitud: Emi, 4/11/2026: auditar y documentar las mejoras, hacerlas funcionar igual con ChatGPT, Gemini u otra IA, y documentar siempre todo cambio, use la IA que use, bajo las mismas reglas.
- Cambios: capa común `ia/` (protocolo común 1.0.0 basado en el de Mes, `REGLAS.md` generadas de `politica.json`, frenos para Claude Code, hooks de git para cualquier IA, workflow `registro-ia.yml`, `INSTRUCCIONES_PROYECTO.md` para ChatGPT y Gemini, plantillas de petición y entrega); `GEMINI.md`; sección «Trabajo entre IA» en `AGENTS.md`; `.claude/settings.json` apunta a `ia/guard.py` (se retira `.claude/hooks/`); auditoría en `ia/AUDITORIA_2026-11-04.md`. Sin skill: solo la capa común; el producto no cambia.
- Archivos: ver `ia/AUDITORIA_2026-11-04.md`, sección «Archivos cambiados».
- Verificación: `python3 ia/test_guard.py` → aprobado; `python3 ia/verificar.py reglas --check` → aprobado.
- Revisión independiente: 17 hallazgos sobre el código común; corregidos los reproducidos, con pruebas de regresión (detalle en `ia/AUDITORIA_2026-11-04.md`).
- Pendiente: activar los hooks de git en cada copia (`sh ia/instalar.sh`); opcionalmente exigir el check `registro-ia` con protección de rama en GitHub.

