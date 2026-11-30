# MILLA ABOGADOS

> Firma jurídica boutique en Ciudad de México y Estado de México. Sitio en línea hoy: [millabogados.com](https://millabogados.com). Dominio nuevo previsto: **millabogados.mx**.

Repositorio completo del sitio web, preparado para que cualquier IA o persona retome el trabajo. Lee primero [`CLAUDE_GUIDE.md`](CLAUDE_GUIDE.md) y [`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md).

## Arranque rápido

```bash
npm ci
npm run db:migrate:local
npm run dev        # http://127.0.0.1:8787
npm test
```

## Qué hay

- `public/`: el sitio (inicio, servicios, aviso de privacidad, términos), con el mismo estilo y estructura que la versión en línea.
- `src/worker.js`: Worker de Cloudflare con el Buzón Jurídico, la agenda de asesoría virtual, Turnstile y cabeceras de seguridad.
- `migrations/`: base de datos D1 de consultas y solicitudes de cita.
- `tests/`: pruebas del Worker.
- `docs/CLOUDFLARE.md`: variables, secretos, publicación y conexión del dominio.

## Diseño

| Elemento | Valor |
|---|---|
| Tipografía | Cormorant Garamond (títulos) + Manrope (texto), servidas desde el propio sitio |
| Paleta | Marfil `#f6f2e9`, azul marino `#1f2a37`, dorado `#d4a63a` y dorado oscuro `#8d621d` (texto sobre fondo claro, contraste 4.5:1 o más) |
| Movimiento | Entrada del hero y escultura «Equilibrio 01»; se desactiva con movimiento reducido |
| Accesibilidad | Enlace «Saltar al contenido», foco visible, teclado, menú con Escape, contraste revisado con axe |

## Seguridad

No incluir en el repositorio claves, tokens, contraseñas ni datos de clientes. Las claves públicas (Turnstile) y los secretos (Turnstile, Resend, Cal.com) se configuran en Cloudflare; ver `docs/CLOUDFLARE.md`.

---

© 2026 MILLA ABOGADOS. Contenido informativo. No constituye asesoría jurídica.
