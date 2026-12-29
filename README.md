# MILLA ABOGADOS

> Firma jurídica boutique en Ciudad de México y Estado de México. Este sitio se publica hoy en [millabogados.milla-abogados.workers.dev](https://millabogados.milla-abogados.workers.dev) (sin indexar); el anterior sigue en [millabogados.com](https://millabogados.com) hasta conectar el dominio nuevo, **millabogados.mx**.

Repositorio completo del sitio web, preparado para que cualquier IA o persona retome el trabajo. Lee primero [`CLAUDE_GUIDE.md`](CLAUDE_GUIDE.md) y [`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md).

## Arranque rápido

```bash
npm ci
npm run db:migrate:local
npm run dev        # http://127.0.0.1:8787
npm test
```

## Qué hay

**El sitio trata de una cosa: la asesoría virtual sobre un asunto legal.** El inicio va en este orden: portada con la agenda (tres
pasos: de qué trata, cuándo y a dónde te confirmamos), La firma, Áreas de atención, Cómo llevamos tu asunto, Nuestro equipo,
Qué puedes esperar de nosotros y el pie con el contacto (`id="contacto"`). La agenda es el único formulario y «Agendar
asesoría» es el nombre del botón en todo el sitio.

- `DESIGN.md`: el sistema de diseño. Se lee antes de cambiar cualquier pantalla.
- `public/`: el sitio (inicio, áreas de atención, diferenciadores, una página por área, aviso de privacidad y términos).
- `tools/escultura/`: la escultura en 3D (three.js); se compila con `npm run build:escultura`.
- `src/worker.js`: Worker de Cloudflare con la agenda de asesoría virtual, Turnstile y cabeceras de seguridad. `/api/contact`, la ruta del
  formulario de contacto que se retiró, responde 410.
- `src/admin.js` y `public/bandeja.html`: bandeja privada de las citas, conservación, supresión y entrega al Panel de MILLA.
- `migrations/`: base de datos D1.
- `tests/`: pruebas del Worker (`worker.test.mjs`) y de las páginas (`sitio.test.mjs`).
- `docs/CLOUDFLARE.md`: variables, secretos, publicación, respaldo y conexión del dominio.
- `docs/OPERACION.md`, `docs/CALCOM.md`, `docs/PENDIENTES.md`: día a día, Cal.com paso a paso y lo que falta.

## Diseño

| Elemento | Valor |
|---|---|
| Tipografía | Cormorant Garamond (títulos) + Manrope (texto), servidas desde el propio sitio |
| Paleta | Marfil `#f6f2e9`, azul marino `#1f2a37`, dorado `#d4a63a` y dorado oscuro `#8d621d` (texto sobre fondo claro, contraste 4.5:1 o más) |
| Movimiento | Escultura «Equilibrio 01» en 3D, vidrio en el encabezado y en el panel de la agenda, luz en su canto y onda al clic; se desactiva con movimiento reducido |
| Accesibilidad | Enlace «Saltar al contenido», foco visible, teclado, menú con Escape, contraste revisado con axe |

## Seguridad

No incluir en el repositorio claves, tokens, contraseñas ni datos de clientes. La clave pública de Turnstile va en `wrangler.jsonc`. Los secretos se cargan en Cloudflare, nunca aquí: `TURNSTILE_SECRET`, `HASH_SALT` y `MILLA_INTAKE_SECRET` (el mismo valor que en `panel-milla`) ya están; la clave del correo automático y `CAL_API_KEY`, cuando se activen. Ver `docs/CLOUDFLARE.md`.

---

© 2026 MILLA ABOGADOS.
