# Guía para Claude y otras IAs — MILLA ABOGADOS

> **Lee esto primero** si eres Claude, Cursor, Copilot, Codex, o cualquier IA que vaya a trabajar con este repositorio.

---

## ¿Qué es esto?

Sitio web oficial de **MILLA ABOGADOS** (hoy [millabogados.com](https://millabogados.com); dominio nuevo previsto: millabogados.mx), firma jurídica boutique en CDMX y Estado de México. Sitio estático (HTML + CSS + JS sin dependencias) servido por un Worker de Cloudflare con API y base D1.

**Dueño:** Yohualli Emiliano García Milla (Socio Director)
**Contacto:** socios@millabogados.com | +52 55 6149 0498

---

## Estructura: qué hace cada archivo (desde el 30-nov-2026)

```
millabogados/
├── public/                 ← SITIO PUBLICADO (Workers Static Assets)
│   ├── index.html          ← Inicio: Hero, Firma, Servicios, Método, Equipo, Diferenciadores,
│   │                         Asesoría virtual (calendario) y Contacto (Buzón Jurídico)
│   ├── servicios/*.html    ← Corporativo, Civil y Familiar, Laboral y Mercantil, Fiscal, Amparo
│   ├── aviso-de-privacidad.html, terminos-y-condiciones.html, 404.html
│   ├── assets/site.css     ← Estilos de la versión en línea (sin los del panel) + bloque «Ajustes»
│   ├── assets/app.js       ← Menú, buzón, calendario, Turnstile (sin dependencias)
│   ├── fonts/, og-image.jpg, iconos, site.webmanifest, robots.txt, sitemap.xml
├── src/worker.js           ← API (/api/config, /api/contact, /api/advisory) y cabeceras de seguridad
├── migrations/             ← Esquema D1 (no reescribir una migración aplicada)
├── tests/worker.test.mjs   ← Pruebas del Worker (npm test)
├── wrangler.jsonc          ← Configuración de Cloudflare (sin secretos)
├── docs/CLOUDFLARE.md      ← Arquitectura, variables, secretos, publicación y dominio
├── tools/reconstruccion/   ← Cómo se generó public/ desde el HTML público de millabogados.com
├── version-estatica-anterior/ ← Copia estática previa (con escultura Three.js), ya no se publica
├── original-source/        ← HTML extraído del sitio original
└── redesign-version/       ← Prototipo React + Vite (no publicado)
```

El estilo, el espíritu y la estructura son los de millabogados.com (versión en ChatGPT Sites); se
reconstruyó su marcado y su CSS, sin React. La escultura «Equilibrio 01» es el SVG animado original.

---

## Paleta de colores oficial

```css
--navy-950: #111923;  /* Fondos oscuros principales */
--navy-900: #182330;
--navy-800: #1f2a37;  /* Header, footer, secciones */
--ivory-50: #fffdf8;  /* Fondo claro principal */
--ivory-100: #f7f2e9; /* Fondo secciones alternas */
--stone-500: #a9957d; /* Texto secundario */
--gold-300: #e7c66f;  /* Acentos, highlights */
--gold-500: #c59632;  /* Dorado institucional */
--gold-700: #8d621d;  /* Dorado oscuro */
```

## Tipografía

- **Títulos:** Cormorant Garamond (serif) — `font-weight: 400`, `letter-spacing: -0.03em`
- **Cuerpo:** Manrope (sans) — `font-weight: 400`
- **Etiquetas:** Manrope 700, `letter-spacing: 0.18em`, uppercase

---

## Qué editar para cambios comunes

| Cambio | Archivo |
|---|---|
| Textos de una página | `public/<página>.html` |
| Colores y detalles visuales | `public/assets/site.css` (bloque «Ajustes del sitio en Cloudflare» al final) |
| Buzón o calendario (navegador) | `public/assets/app.js` |
| Validación, folios, correos, Cal.com | `src/worker.js` (+ prueba en `tests/worker.test.mjs`) |
| Destinatarios de avisos | `MAIL_TO` en `wrangler.jsonc` |
| Esquema de datos | nueva migración `migrations/000N_….sql` |

## Cómo desarrollar

```bash
npm ci
npm run db:migrate:local
npm run dev        # http://127.0.0.1:8787 (Worker + D1 local)
npm test           # pruebas del Worker
npm run check      # sintaxis y wrangler deploy --dry-run
```

## Cómo desplegar

Cloudflare Workers en la cuenta de Emi, desde su computadora virtual (Box «main»). Pasos, secretos y
dominio en `docs/CLOUDFLARE.md`. Publicar requiere confirmación de Emi (ver `ia/REGLAS.md`).

## Qué funciona y qué falta

| Componente | Estado |
|---|---|
| Buzón Jurídico | Funciona: valida en navegador y servidor, genera folio, guarda en D1. Correo con Resend al configurar `RESEND_API_KEY` y `MAIL_FROM`. |
| Agenda de asesoría virtual | Funciona en modo local (D1, confirmación manual). Con `CAL_API_KEY` y `CAL_EVENT_*` usa Cal.com. |
| Turnstile | Listo; se activa al cargar `TURNSTILE_SECRET` y `TURNSTILE_SITE_KEY`. |
| Dominio | `millabogados.mx` pendiente de conectar; mientras, `*.workers.dev` con `noindex`. |
| Lectura de consultas | En D1 o correo; sin panel propio (destino previsto: PANEL FIRMA). |

---

© 2026 MILLA ABOGADOS. Sitio informativo. No constituye asesoría jurídica.## Paleta de colores oficial

```css
--navy-950: #111923;  /* Fondos oscuros principales */
--navy-900: #182330;
--navy-800: #1f2a37;  /* Header, footer, secciones */
--ivory-50: #fffdf8;  /* Fondo claro principal */
--ivory-100: #f7f2e9; /* Fondo secciones alternas */
--stone-500: #a9957d; /* Texto secundario */
--gold-300: #e7c66f;  /* Acentos, highlights */
--gold-500: #c59632;  /* Dorado institucional */
--gold-700: #8d621d;  /* Dorado oscuro */
```

## Tipografía

- **Títulos:** Cormorant Garamond (serif) — `font-weight: 400`, `letter-spacing: -0.03em`
- **Cuerpo:** Manrope (sans) — `font-weight: 400`
- **Etiquetas:** Manrope 700, `letter-spacing: 0.18em`, uppercase

---

## Qué editar para cambios comunes

| Cambio | Archivo | Dónde |
|---|---|---|
| Texto institucional | `index.html` | Buscar sección por `id` |
| Colores | `styles.css` | Variables en `:root` (línea 1-20) |
| Miembros del equipo | `index.html` | `#equipo` → `.team-card` |
| Servicios | `index.html` | `#servicios` → `.practice-item` |
| Animaciones | `app.js` | Cada `init*()` es independiente |
| Escultura 3D | `sculpture3d.js` | Geometrías en líneas ~70-100 |
| Headers seguridad | `server.mjs` | Objeto `SECURITY_HEADERS` |

---

## Cómo desarrollar

```bash
npm run dev       # http://127.0.0.1:4173
```

Edita `index.html`, `styles.css`, o `app.js` y recarga el navegador. Sin build step.

---

## Cómo desplegar (recomendado: Cloudflare Pages)

1. Conecta este repositorio a Cloudflare Pages
2. Build command: _dejar vacío_
3. Output directory: `/`
4. El sitio se despliega automáticamente en cada push

Alternativas: Vercel, Netlify, GitHub Pages (ver README.md).

---

## Lo que NO funciona todavía (necesita backend)

| Componente | Qué falta |
|---|---|
| **Formulario Buzón Jurídico** | Solo validación client-side. Falta endpoint POST. |
| **Cloudflare Turnstile** | Placeholder. Falta site key + secret key + validación servidor. |
| **Calendario Asesoría Virtual** | Placeholder. Integrar Google Calendar, Calendly o endpoint. |
| **Logo oficial** | SVG es referencia local. Usar PNG/SVG de millabogados.com. |

---

## Si el usuario te pide algo y no sabes

1. **"Conecta el formulario"** → Necesitas un endpoint (Netlify Functions, Cloudflare Workers, Vercel Functions, o backend propio). El HTML ya tiene todos los campos listos.
2. **"Agrega una página nueva"** → Copia la estructura de `index.html`, usa las mismas clases CSS.
3. **"Cambia el diseño"** → Modifica variables en `:root` de `styles.css`.
4. **"¿Dónde están las claves API?"** → No hay. El sitio es estático. Cualquier API key debe configurarse como variable de entorno en la plataforma de hosting.

---

© 2026 MILLA ABOGADOS. Sitio informativo. No constituye asesoría jurídica.
