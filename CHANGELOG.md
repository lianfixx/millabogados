# Registro de cambios

Lo más reciente arriba. Formato y reglas: `ia/PROTOCOLO.md`, sección 3. Cada entrada lleva la línea `Agente:`.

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

