# Reconstrucción de `public/` (30-nov-2026)

`public/` se generó desde el HTML público renderizado de millabogados.com (versión en ChatGPT Sites),
descargado el 30-nov-2026. Las descargas no se guardan en el repositorio.

1. `build_pages.py <carpeta_descargas> public`: quita React, ajusta dominio (millabogados.mx), metadatos SEO,
   imagen para compartir y JSON-LD; quita el acceso al panel antiguo y la casilla de WhatsApp (no hay integración);
   actualiza en el Aviso de Privacidad el proveedor de alojamiento (Cloudflare en lugar de OpenAI Sites).
2. `purge.mjs public <css_original>`: elimina del CSS original las reglas del panel antiguo que el sitio no usa.
   Después se añade el bloque «Ajustes del sitio en Cloudflare» que está al final de `public/assets/site.css`.

Cambios posteriores se hacen directamente en `public/`; volver a correr estos scripts sobrescribe esos cambios.
