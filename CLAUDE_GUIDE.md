# Guía para Claude y otras IAs — MILLA ABOGADOS

> **Lee esto primero** si eres Claude, Codex, ChatGPT, Gemini o cualquier IA que vaya a trabajar con este repositorio.
> Las instrucciones actuales de Emi prevalecen. Estado al 25-dic-2026.

---

## ¿Qué es esto?

Sitio de **MILLA ABOGADOS**, firma jurídica boutique en Ciudad de México y Estado de México. Hoy se publica
en `millabogados.milla-abogados.workers.dev` (con `noindex`); el dominio previsto es `millabogados.mx`
(Emi lo va a comprar). El sitio anterior, en ChatGPT Sites, sigue en `millabogados.com` hasta el cambio.

HTML, CSS y JavaScript sin dependencias, servidos por un Worker de Cloudflare con API, base D1, bandeja privada
y conexión con el Panel de MILLA (`panel-milla`, instancia separada de la de Castorena).

**Titular:** Yohualli Emiliano García Milla (Socio Director) · **Contacto público:** socios@millabogados.com · +52 55 6149 0498

---

## Estructura

```
millabogados/
├── public/                    ← SITIO PUBLICADO (Workers Static Assets). Se edita aquí directamente.
│   ├── index.html             ← Inicio: portada, Firma, Servicios, Método, Equipo, Diferenciadores,
│   │                            Asesoría virtual (agenda) y Contacto (Buzón Jurídico)
│   ├── servicios/*.html       ← Corporativo, Civil y Familiar, Laboral y Mercantil, Fiscal, Amparo
│   ├── aviso-de-privacidad.html (versión 4.4), terminos-y-condiciones.html (versión 1.3), 404.html
│   ├── bandeja.html           ← Bandeja privada (consultas y citas); no se indexa
│   ├── assets/site.css        ← Estilos. Los bloques comentados del final («Ajustes…», «Correcciones…»,
│   │                            «Auditoría de cumplimiento…») mandan sobre el CSS original
│   ├── assets/app.js          ← Menú, buzón, agenda, Turnstile, onda al clic y animaciones
│   ├── assets/bandeja.js, bandeja.css
│   └── fonts/, og-image.jpg, iconos, site.webmanifest, robots.txt, sitemap.xml
├── src/worker.js              ← API pública (/api/config, /api/contact, /api/advisory), cabeceras, redirecciones
├── src/constantes.js          ← Versión del Aviso y de la API de Cal.com. El módulo principal sólo puede exportar
│                                funciones u objetos: un texto exportado ahí impide que el Worker arranque
├── src/admin.js               ← Bandeja (/api/admin/*), conservación de 12 meses, supresión y entrega al Panel
├── migrations/0001…0007       ← Esquema D1. Nunca se reescribe una migración aplicada: se agrega otra
├── tests/worker.test.mjs      ← Pruebas (npm test)
├── wrangler.jsonc             ← Configuración de Cloudflare (sin secretos)
├── docs/CLOUDFLARE.md         ← Arquitectura, secretos, publicación, respaldo, dominio, correo, bandeja, Panel
├── docs/OPERACION.md          ← Cómo se atiende el sitio día a día
├── docs/CALCOM.md             ← Conectar Cal.com paso a paso (lo último, por decisión de Emi)
├── docs/PENDIENTES.md         ← Lo que falta y quién lo hace
├── BACKEND_SPEC.md            ← Qué hace el servidor hoy
├── tools/reconstruccion/      ← Cómo se generó public/ el 30-nov. NO volver a correr build_pages.py:
│                                sobrescribe todo lo corregido después
├── version-estatica-anterior/, original-source/, redesign-version/ ← Archivo; no se publican
└── ia/                        ← Reglas y frenos comunes entre IA
```

El estilo, el espíritu y la estructura son los de millabogados.com: se reconstruyó su marcado y su CSS, sin React.
La escultura «Equilibrio 01» es el SVG animado original.

---

## Decisiones de Emi que no se cambian sin preguntarle

- **Mismo estilo, espíritu y estructura** del sitio original (30-nov).
- **Los adornos se quedan** («Déjalos»): vidrio, brillo que sigue al cursor, onda al hacer clic, parallax, flechas «↗»,
  numeración 01–07 y animaciones de entrada. **La escultura «Equilibrio 01» se queda** («Déjalo»).
- **Una sola acción principal:** «Agendar consulta», que lleva a la agenda (`/#agenda`) y enfoca el primer día libre.
- **Sin domicilio** hasta que Emi lo dé. **Precio, garantía y casos reales, al final** (punto E).
- **Cal.com se conecta al final**, con la guía paso a paso de `docs/CALCOM.md`.
- **Nada de patrones engañosos** (urgencia falsa, escasez inventada, casillas premarcadas, testimonios inventados).
  Además de minar la confianza que se busca, la Ley Federal de Protección de Datos Personales en Posesión de los
  Particulares sanciona recabar datos «en forma engañosa y fraudulenta» (art. 58, fracción XV), y el art. 42 de la
  Ley Reglamentaria del Artículo 5o Constitucional (Ley de Profesiones) sujeta la publicidad del profesionista a la
  ética de su colegio y le obliga a decir la institución donde obtuvo su título. La Ley Federal de Protección al
  Consumidor no es la base: su art. 5 excluye los servicios profesionales que no son de carácter mercantil.
- **No inventar datos de la firma** (cédulas, universidades, años, casos, clientes, reseñas). Lo que falta está en
  `docs/PENDIENTES.md`.

## Skills y herramientas con las que se trabaja este sitio

- **`paginas-de-venta`:** el método de Emi para páginas que venden un servicio (una promesa, una sola acción, objeciones
  resueltas, prueba real). De ahí salen la acción única «Agendar consulta» y la lista de lo que falta: precio, garantía
  y casos. El orden de las secciones no sale de la skill: es el del sitio original, por decisión de Emi.
- **`panel-firma`:** pantallas y reglas del Panel de Castorena. El de MILLA (`panel-milla`) es otra instancia, con su
  propia base: ver `docs/CLOUDFLARE.md` › «Conexión con el Panel de MILLA».
- **Comprobación:** Playwright con teléfono y escritorio, axe (WCAG 2.2 AA) y `tools/arranque.mjs` en el motor real.
- **Documentación vigente:** la de Cloudflare, Resend y Cal.com, y las leyes citadas en su texto del DOF. No se escribe
  de memoria.
- **Pendiente de Emi:** la propuesta de mejoras se hizo por escrito y numerada (30-nov-2026), no como archivo de Claude
  Design; si la quiere también ahí, se hace sobre la versión publicada.

## Confianza sin manipulación (criterios con fuente)

- Mostrar que hay personas y una organización real detrás, facilitar el contacto y respaldar lo que se afirma
  (Stanford Web Credibility Project, «Guidelines», puntos 1 a 5: credibility.stanford.edu/guidelines).
- Los patrones engañosos suben conversiones a costa del usuario y dañan la confianza (Nielsen Norman Group,
  «Deceptive Patterns in UX»: nngroup.com/articles/deceptive-patterns).
- Aplicado aquí: quién lleva el asunto, qué incluye la primera revisión, avisos claros antes de cada casilla y lenguaje
  sin tecnicismos. El sitio no promete un plazo de respuesta porque Emi no lo ha fijado.

---

## Paleta (valores reales de `public/assets/site.css`)

```css
--ivory: #f6f2e9;       /* Fondo claro principal */
--warm-white: #fcfaf5;  /* Fondo de tarjetas y agenda */
--navy: #1f2a37;        /* Texto principal, botones, secciones oscuras */
--navy-soft: #415064;   /* Texto secundario */
--gold: #d4a63a;        /* Dorado institucional (sobre fondos oscuros) */
--gold-dark: #8d621d;   /* Dorado para texto sobre fondos claros (#7a5418 en la agenda, por contraste) */
--border: #d9d3c7;
```

Contraste mínimo 4.5:1 para texto (WCAG 2.2 AA). El dorado claro sólo va sobre azul marino.

## Tipografía

- **Títulos:** Cormorant Garamond (serif), peso 400.
- **Cuerpo y etiquetas:** Manrope. Etiquetas en mayúsculas con espaciado amplio.
- Las fuentes se sirven desde `public/fonts/`.

---

## Qué editar para cambios comunes

| Cambio | Archivo |
|---|---|
| Textos de una página | `public/<página>.html` (y su JSON-LD si cambia un servicio o un dato de contacto) |
| Colores y detalles visuales | `public/assets/site.css`, en un bloque comentado al final |
| Buzón, agenda o animaciones | `public/assets/app.js` |
| Validación, folios, correos, Cal.com | `src/worker.js` (+ prueba en `tests/worker.test.mjs`) |
| Bandeja, conservación, supresión, Panel | `src/admin.js` (+ prueba) |
| Aviso de Privacidad | `public/aviso-de-privacidad.html` y `AVISO_VERSION` en `src/constantes.js` (una prueba exige que coincidan) |
| Esquema de datos | nueva migración `migrations/000N_….sql` |

Un cambio en lo que el sistema hace con los datos cambia el Aviso en el mismo commit, con versión y fecha nuevas.

## Cómo desarrollar

```bash
npm ci
npm run db:migrate:local
npm run dev        # http://127.0.0.1:8787 (Worker + D1 local)
npm test
npm run check      # sintaxis, wrangler deploy --dry-run y arranque en el motor real (tools/arranque.mjs)
```

Como `TURNSTILE_SITE_KEY` está en `wrangler.jsonc`, sin `TURNSTILE_SECRET` el Worker rechaza los envíos con 503
(falla cerrado a propósito). Para probar en local, crea `.dev.vars` (ignorado por git) con `TURNSTILE_TEST_MODE`
en `1` y, como `TURNSTILE_SECRET` y `TURNSTILE_SITE_KEY`, las claves de prueba «siempre aprueba» de la
documentación de Turnstile (son las que reconoce `TEST_SECRETS` en `src/worker.js`).

## Cómo publicar

Publicar requiere autorización de Emi (`ia/REGLAS.md`) y, siempre, marcador de D1 y migraciones **antes** del código.
Lo publicado sale de la rama `claude/gallant-knuth-m2wp1y`; `main` no se ha actualizado.

- **Vía recomendada, sin costo:** Cloudflare compila desde GitHub (`docs/CLOUDFLARE.md` › «Publicar con cada push»). La
  conecta Emi una sola vez. **Desde que esté conectada, cada push a esa rama publica el sitio:** antes de subir, confirma
  que Emi autorizó ese cambio y que las migraciones ya están aplicadas. Para guardar trabajo sin publicar, usa otra rama.
- **Alternativa con costo:** el Box «main», hoy sin saldo.
- Desde una sesión de Claude en la nube no se puede publicar directamente: la subida de los archivos responde 401.

Al 25-dic-2026 la conexión todavía no existe y sigue en línea la versión del 24-dic (Aviso 4.3); la del 25-dic (Aviso
4.4) está en GitHub.

## Qué funciona y qué falta

| Componente | Estado |
|---|---|
| Buzón Jurídico | Funciona en pruebas; falta el primer envío real de Emi. Valida en navegador y servidor, Turnstile, folio, D1 y entrega al Panel. Correo con Resend en cuanto Emi dé de alta el dominio de envío. |
| Agenda | Funciona en pruebas y en modo local; falta la primera cita real de Emi: días hábiles sin días de descanso obligatorio, horario provisional y confirmación manual. Cal.com al final. |
| Turnstile | Activo en producción. Falta la prueba de Emi en un navegador real. |
| Bandeja privada | Funciona en `/bandeja`: consultas, citas, estados, notas, exportación, supresión ARCO y bitácora. |
| Panel de MILLA | Conectado: cada folio llega a `panel-milla` firmado y la supresión ARCO se propaga. El estado (confirmada, cancelada, respondido…) también, en cuanto se publiquen las dos partes. |
| Dominio | `millabogados.mx` pendiente de compra; mientras, `*.workers.dev` con `noindex`. |
| Datos de la firma | Faltan domicilio, universidad de cada título, cédulas, colegio, precio y fotos (`docs/PENDIENTES.md`). |

---

© 2026 MILLA ABOGADOS.
