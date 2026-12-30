# Guía para Claude y otras IAs — MILLA ABOGADOS

> **Lee esto primero** si eres Claude, Codex, ChatGPT, Gemini o cualquier IA que vaya a trabajar con este repositorio.
> Las instrucciones actuales de Emi prevalecen. Estado al 29-dic-2026.

---

## ¿Qué es esto?

Sitio de **MILLA ABOGADOS**, firma jurídica boutique en Ciudad de México y Estado de México. Hoy se publica
en `millabogados.milla-abogados.workers.dev` (con `noindex`); el dominio de la firma es `millabogados.mx`,
ya dado de alta en Cloudflare y a falta de cambiar los servidores DNS en IONOS. El sitio anterior, en ChatGPT Sites, sigue abierto en
`millabogados.com`, que la firma ya no usa. Lo que falta está en `docs/PENDIENTES.md`.

**La portada es la original de la firma** («Estrategia jurídica con rigor, claridad y visión.» y la escultura). La agenda está
en su propia sección, Asesoría virtual, y es el único formulario.

HTML, CSS y JavaScript propios, sin marco de trabajo, servidos por un Worker de Cloudflare con API, base D1, bandeja
privada y conexión con el Panel de MILLA (`panel-milla`, instancia separada de la de Castorena). La única biblioteca que
llega al navegador es three.js, para la escultura, y se descarga después de que la página ya se puede usar.

**Antes de cambiar cómo se ve, se mueve o se escribe algo, lee `DESIGN.md`** y actualízalo en el mismo commit.

**Titular:** Yohualli Emiliano García Milla (Socio Director) · **Contacto público:** contacto@millabogados.mx · +52 55 6149 0498

---

## Estructura

```
millabogados/
├── public/                    ← SITIO PUBLICADO (Workers Static Assets). Se edita aquí directamente.
│   ├── index.html             ← Inicio. El orden y los títulos están abajo, en «El inicio, de arriba abajo»
│   ├── servicios.html         ← Áreas de atención completas y la guía «si te pasa esto, empieza aquí»
│   ├── diferenciadores.html   ← Qué significa cada diferenciador, cómo lo notas y qué no hacemos
│   ├── servicios/*.html       ← Corporativo, Civil y Familiar, Laboral y Mercantil, Fiscal, Amparo
│   ├── aviso-de-privacidad.html (versión 4.8), terminos-y-condiciones.html (versión 1.7), 404.html
│   ├── bandeja.html           ← Bandeja privada (citas); no se indexa
│   ├── assets/site.css        ← Estilos. Las medidas y los colores están en `:root`, al principio
│   ├── assets/app.js          ← Menú, agenda, Turnstile, áreas, luz del canto, onda al clic y animaciones
│   ├── assets/escultura.js    ← Escultura en 3D compilada. No está en el repositorio: la genera `npm run
│   │                            build:escultura`, que corre solo con dev, check y deploy
│   ├── media/                 ← La escultura en imagen fija (portada y «Así llevamos tu asunto»)
│   ├── assets/bandeja.js, bandeja.css
│   └── fonts/, og-image.jpg, iconos, site.webmanifest, robots.txt, sitemap.xml
├── src/worker.js              ← API pública (/api/config y /api/advisory; /api/contact responde 410), cabeceras,
│                                redirecciones y la regla de la primera fecha (`bookingWindow`)
├── src/constantes.js          ← Versión del Aviso y de la API de Cal.com. El módulo principal sólo puede exportar
│                                funciones u objetos: un texto exportado ahí impide que el Worker arranque
├── src/admin.js               ← Bandeja (/api/admin/*), conservación de 12 meses, bloqueo, supresión y entrega al Panel
├── migrations/0001…0008       ← Esquema D1. Nunca se reescribe una migración aplicada: se agrega otra
├── tests/worker.test.mjs      ← Pruebas del Worker (npm test)
├── tests/sitio.test.mjs       ← Pruebas de las páginas (npm test)
├── wrangler.jsonc             ← Configuración de Cloudflare (sin secretos)
├── docs/CLOUDFLARE.md         ← Arquitectura, secretos, publicación, respaldo, dominio, correo, bandeja, Panel
├── docs/OPERACION.md          ← Cómo se atiende el sitio día a día
├── docs/CALCOM.md             ← Conectar Cal.com paso a paso (lo último, por decisión de Emi)
├── docs/PENDIENTES.md         ← Lo que falta y quién lo hace
├── BACKEND_SPEC.md            ← Qué hace el servidor hoy
├── DESIGN.md                  ← Sistema de diseño: color, letra, vidrio, movimiento, voz y componentes
├── tools/cambiar-dominio.mjs  ← Cambia el dominio en SITE_HOST, public/ y el sitemap. No publica
├── tools/escultura/           ← Fuente de la escultura (three.js). Se compila con `npm run build:escultura`
├── tools/reconstruccion/      ← Cómo se generó public/ el 30-nov. NO volver a correr build_pages.py:
│                                sobrescribe todo lo corregido después
├── version-estatica-anterior/, original-source/, redesign-version/ ← Archivo; no se publican
└── ia/                        ← Reglas y frenos comunes entre IA
```

### El inicio, de arriba abajo

1. **Portada.** La original: rótulo, título, una frase, «Agendar asesoría», «Conocer la firma» y la escultura grande.
2. **La firma.** «Te decimos las cosas como son».
3. **Áreas de atención**, resumidas. El detalle vive en `/servicios`.
4. **El método.** «Así llevamos tu asunto», en cuatro pasos, con la escultura.
5. **El equipo.** «Nuestro equipo». Qué hace cada persona está en `/diferenciadores#personas`.
6. **Diferenciadores.** «A qué nos comprometemos». El detalle vive en `/diferenciadores`.
7. **Asesoría virtual** (`id="asesoria-virtual"`). A un lado, quién te atiende, qué días y el enlace a la cita con el Socio
   Director (`/?con=socios#agenda`, también en `/servicios/corporativo`); al otro, la agenda (`id="agenda"`) en tres pasos:
   1. De qué trata tu asunto. Seis opciones con palabras de la persona; el valor que recibe el servidor es el de siempre
      (`TOPICS` en `src/worker.js`).
   2. Cuándo te queda bien. Ocho días y las horas libres de cada uno.
   3. Cómo te confirmamos la cita. Nombre, correo, tu asunto y la casilla del Aviso; el teléfono es opcional. El botón dice «Pedir la
      cita», porque la firma todavía tiene que confirmarla.
8. **Pie con el contacto** (`id="contacto"`): teléfono, WhatsApp, correo y zona de atención. No hay formulario de contacto.

El menú dice Firma, Áreas de atención, Equipo, Diferenciadores y Contacto. Una página de área puede abrir la agenda con su tema
ya elegido (`/?tema=…#agenda`, con una lista cerrada de temas).

**Primera fecha.** Quien pide la cita en día hábil antes de las 16:00 de la Ciudad de México puede elegir desde el siguiente día
hábil; después de esa hora, en fin de semana o en día de descanso, desde el segundo. Va junto con la revisión de la bandeja dos
veces por día hábil (`docs/OPERACION.md`): si cambia una, cambia la otra.

El estilo y el espíritu son los de millabogados.com, sin React. La escultura «Equilibrio 01» es la misma obra, ahora en 3D:
con la misma silueta del dibujo, en equilibrio en la portada y armándose por pasos en el método. Sólo aparece en esos dos lugares. Con movimiento
reducido, ahorro de datos o sin tarjeta gráfica se ve su imagen fija.

La imagen fija (`public/media/equilibrio-01-640` y `-1280`, en AVIF y WebP) es una foto del mismo modelo en reposo, con
`foto(true)` de `tools/escultura/escultura.js`. Si cambia el modelo se toma otra vez, para que el relevo no se note.

---

## Decisiones de Emi que no se cambian sin preguntarle

- **La portada original no se toca** (29-dic: «Odio el inicio, me gustaba la portada… Pierde demasiado la esencia de la página
  original, además veo mucho texto»). La agenda no va en la portada y el inicio lleva poco texto.
- **En la sección Asesoría virtual, el tema principal es un asunto legal** y lo demás (alianzas, Socio Director) queda de fondo
  (28-dic).
- **Dos frases que no se vuelven a usar** (29-dic: «no suena profesional, claro, humano, natural, fluido»): «Las personas que te
  atienden» y «¿Quieres proponernos una alianza?». Tampoco otras del mismo molde (rodeos para decir «equipo», pregunta y enlace).
- **Días de atención** (29-dic: «Cerramos días festivos marcados por la ley o una estrategia de asesorías sería que estamos los 365
  días del año»). La cita se pide cualquier día; las videollamadas son en días hábiles. Las dos cosas se dicen juntas: «365 días»
  suelto haría creer que también hay videollamadas en domingo.
- **Los contratos de la firma se rigen por el Código Civil del Estado de México** (29-dic). Lo dicen el Aviso (06) y los Términos (06).
- **El Buzón Jurídico ya no existe** (28-dic: «elimina esa sección»). No se vuelve a poner un formulario de contacto. La ruta
  `/api/contact` responde 410 y la tabla `contact_messages` se conserva por si tuviera mensajes guardados.
- **Sin el párrafo legal en el pie** (28-dic). Lo que decía está en los Términos, secciones 01 y 02. No se repite en otro lado del
  sitio.
- **Redacción natural y sin dos puntos** en los textos visibles; títulos que suenan a una persona, sin rótulo encima
  y sin lema (28-dic). La segunda línea puede ir en oro, como en la página original (29-dic).
- **Simétrico, limpio y con alineaciones regulares**, con botones de bordes redondeados (28-dic). Las medidas están en
  `DESIGN.md`.
- **Mismo estilo, espíritu y orden** del sitio original (30-nov y 29-dic).
- **Sin iconos** (25-dic: «Quítame los iconos, se ven cero profesionales»): ni flechas, ni signos, ni dibujos. Se dice con
  palabras. Esto reemplaza lo del 30-nov sobre las flechas «↗».
- **Adornos.** El 30-nov Emi pidió dejarlos («Déjalos») y el 28-dic pidió una versión limpia. Se quedan el vidrio (encabezado,
  menú, barra y panel de la agenda), la luz en el canto del panel, la onda al hacer clic, el movimiento de la escultura, la
  numeración de Áreas y de los pasos, y una sola entrada en la portada. Se quitaron el halo que seguía al cursor, las entradas de
  cada sección y la refracción. Las órbitas volvieron con la portada original. **La escultura «Equilibrio 01» se queda** («Déjalo»), pero no detrás de «Áreas de
  atención» («el logo de fondo, no me gusta»).
- **Secciones cortas en el inicio** (25-dic): Áreas de atención y Diferenciadores van resumidas y su detalle vive en su
  página. La agenda son tres pasos.
- **Una sola acción principal:** «Agendar asesoría», con el mismo nombre en todo el sitio. Lleva a la agenda (`/#agenda`).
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
  resueltas, prueba real). De ahí salen la acción única «Agendar asesoría» y la lista de lo que falta: precio, garantía
  y casos.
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
--marfil: #f6f2e9;       /* Fondo claro principal */
--marfil-alto: #fcfaf5;  /* Fondo de las secciones alternas */
--tinta: #1f2a37;        /* Texto principal y botones */
--tinta-suave: #415064;  /* Texto secundario */
--oro: #d4a63a;          /* Dorado institucional (sobre fondos oscuros) */
--oro-oscuro: #8d621d;   /* Dorado para texto sobre fondos claros */
--noche: #182330;        /* Secciones oscuras */
--linea: #d9d3c7;
```

Contraste mínimo 4.5:1 para texto (WCAG 2.2 AA). El dorado claro sólo va sobre azul marino.
Si esta lista y `site.css` no coinciden, manda `site.css`.

## Tipografía

- **Títulos:** Cormorant Garamond (serif), peso 400.
- **Cuerpo y controles:** Manrope. Rótulo en mayúsculas sólo en la portada.
- Las fuentes se sirven desde `public/fonts/`.

---

## Qué editar para cambios comunes

| Cambio | Archivo |
|---|---|
| Textos de una página | `public/<página>.html` (y su JSON-LD si cambia un servicio o un dato de contacto) |
| Colores y detalles visuales | `DESIGN.md` y `public/assets/site.css` |
| La escultura | `tools/escultura/escultura.js` y `npm run build:escultura` |
| Agenda, menú o animaciones | `public/assets/app.js` |
| Validación, fechas que se ofrecen, folios, correos, Cal.com | `src/worker.js` (+ prueba en `tests/worker.test.mjs`) |
| Bandeja, conservación, supresión, Panel | `src/admin.js` (+ prueba) |
| Aviso de Privacidad | `public/aviso-de-privacidad.html` y `AVISO_VERSION` en `src/constantes.js` (una prueba exige que coincidan) |
| Esquema de datos | nueva migración `migrations/000N_….sql` |

Un cambio en lo que el sistema hace con los datos cambia el Aviso en el mismo commit, con versión y fecha nuevas.

Al cambiar `site.css`, `app.js` o `escultura.js`, cambia también la versión `?v=` en todas las páginas: los archivos se
guardan en caché.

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

- **Desde una sesión de Claude en la nube:** `npm run deploy:nube` (`docs/CLOUDFLARE.md` › «Publicar desde una sesión en la
  nube de Claude»). Es la vía en uso desde el 25-dic-2026 y no necesita nada de Emi ni tiene costo.
- **Con cada push (opcional):** Cloudflare compila desde GitHub (`docs/CLOUDFLARE.md` › «Publicar con cada push»). La conecta
  Emi una sola vez. **Si algún día se conecta, cada push a esa rama publica el sitio:** antes de subir, confirma que Emi
  autorizó ese cambio y que las migraciones ya están aplicadas.
- **Desde el Box «main»:** hoy sin saldo; tiene costo.

## Qué funciona y qué falta

| Componente | Estado |
|---|---|
| Agenda | Es el único formulario. Funciona en pruebas y en modo local; falta la primera cita desde el teléfono de Emi. Días hábiles sin días de descanso obligatorio, primera fecha según la hora, horario provisional y confirmación a mano. Cal.com al final. |
| Contacto | Teléfono, WhatsApp y correo en el pie. El formulario de contacto se retiró el 29-dic-2026. |
| Correo automático | Apagado. Ni la firma ni la persona reciben correo del sitio. Se activa un solo proveedor cuando exista el dominio (`docs/CLOUDFLARE.md` › «Correo automático»). |
| Turnstile | Activo en producción. Falta la prueba de Emi en un navegador real. |
| Bandeja privada | Funciona en `/bandeja`: citas, estados, notas, exportación, supresión ARCO y bitácora. La pestaña «Mensajes» sólo aparece si hay mensajes guardados del formulario anterior. Se revisa dos veces por día hábil. |
| Panel de MILLA | Conectado: cada folio llega a `panel-milla` firmado y la supresión ARCO se propaga. El estado (confirmada, cancelada…) también. Avisa de cada cita nueva a los usuarios activos que pueden verla y que encendieron los avisos en su dispositivo. |
| Dominio | Hoy, `*.workers.dev` con `noindex`. `millabogados.mx` está en Cloudflare con el Worker conectado; falta que Emi cambie los servidores DNS en IONOS (`docs/PENDIENTES.md`, paso 3). |
| Datos de la firma | Falta el domicilio. Cédula de Emi y universidades, sin prisa por decisión suya (29-dic-2026). Colegio, precio y fotos, opcionales (`docs/PENDIENTES.md`). |

---

© 2026 MILLA ABOGADOS.
