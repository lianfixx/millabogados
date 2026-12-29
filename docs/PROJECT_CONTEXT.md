# Contexto de recuperación

> Documento histórico. Describe la página que se recuperó el 30-nov-2026 y con la que empezó este repositorio, no el sitio de hoy.
> Para trabajar, lee `CLAUDE_GUIDE.md` y `docs/CLOUDFLARE.md`. En el sitio vigente la agenda es el único formulario; el de contacto
> que traía aquella página se retiró el 29-dic-2026.

## Fuente suministrada

Archivo HTML guardado desde la página pública de MILLA ABOGADOS. El documento contiene:

- HTML renderizado de la página principal;
- metadatos SEO y Open Graph;
- datos estructurados Schema.org;
- contenido de Firma, Servicios, Método, Equipo, Diferenciadores, Asesoría virtual y Contacto;
- referencias a CSS, JavaScript, fuentes, logo, favicons y módulos compilados;
- payloads de React Server Components/Vinext;
- referencias a un formulario de contacto y al calendario.

## Tecnologías inferidas del snapshot

- salida compilada con Vite/Vinext y React Server Components;
- CSS y JavaScript con nombres hash;
- Cloudflare y Turnstile;
- fuentes Manrope y Cormorant Garamond;
- contenido en español de México;
- páginas internas de servicios, aviso de privacidad y acceso administrativo.

## Advertencia

La presencia de referencias a endpoints o claves públicas no significa que el backend haya sido recuperado. Una clave pública de Turnstile puede aparecer en el cliente; el secreto de validación debe permanecer en el servidor y no forma parte de este paquete.
