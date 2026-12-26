---
version: alpha
name: MILLA ABOGADOS
description: Sistema de diseño del sitio de MILLA ABOGADOS. Piedra marfil, azul marino y dorado; letra con carácter, vidrio tallado y una sola escultura en movimiento.
colors:
  primary: "#1f2a37"
  on-primary: "#fcfaf5"
  secondary: "#d4a63a"
  on-secondary: "#1f2a37"
  tertiary: "#8d621d"
  tertiary-sobre-arena: "#7a5418"
  oro-claro: "#e7c97a"
  surface: "#f6f2e9"
  surface-alta: "#fcfaf5"
  surface-arena: "#ebe4d9"
  surface-noche: "#182330"
  surface-panel: "#172331"
  surface-fondo: "#101923"
  surface-pie: "#0b1219"
  on-surface: "#1f2a37"
  on-surface-suave: "#415064"
  on-noche: "#fcfaf5"
  on-noche-suave: "#bfc7cf"
  borde: "#d9d3c7"
  error: "#8a2b1d"
  error-sobre-noche: "#f0b7ae"
typography:
  headline-display:
    fontFamily: Cormorant Garamond
    fontSize: 96px
    fontWeight: 400
    lineHeight: 0.9
    letterSpacing: -0.04em
  headline-lg:
    fontFamily: Cormorant Garamond
    fontSize: 72px
    fontWeight: 400
    lineHeight: 0.95
    letterSpacing: -0.035em
  headline-md:
    fontFamily: Cormorant Garamond
    fontSize: 44px
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: -0.02em
  headline-sm:
    fontFamily: Cormorant Garamond
    fontSize: 28px
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Manrope
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.7
  body-md:
    fontFamily: Manrope
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.65
  body-sm:
    fontFamily: Manrope
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: Manrope
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
  label-sm:
    fontFamily: Manrope
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0.16em
rounded:
  none: 0px
spacing:
  xs: 8px
  sm: 16px
  md: 24px
  lg: 48px
  xl: 72px
  seccion-telefono: 76px
  seccion-escritorio: 104px
  ancho-maximo: 1248px
  zona-tactil: 48px
motion:
  state-change:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  surface-enter:
    duration: 640ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  surface-exit:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
  paso-de-agenda:
    duration: 380ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  escultura-se-arma:
    duration: 2400ms
    delay: 120ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.none}"
    padding: 28px
    height: 54px
  button-primary-hover:
    backgroundColor: "#2d3b4c"
    textColor: "{colors.on-primary}"
  button-gold:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.none}"
    padding: 28px
    height: 54px
  button-gold-hover:
    backgroundColor: "#e2b74c"
    textColor: "{colors.on-secondary}"
  link-sobre-claro:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.tertiary}"
  link-sobre-arena:
    backgroundColor: "{colors.surface-arena}"
    textColor: "{colors.tertiary-sobre-arena}"
  link-sobre-noche:
    backgroundColor: "{colors.surface-noche}"
    textColor: "{colors.secondary}"
  titular-segunda-linea-noche:
    backgroundColor: "{colors.surface-fondo}"
    textColor: "{colors.oro-claro}"
  texto-secundario:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-suave}"
    typography: "{typography.body-md}"
  opcion:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.none}"
    height: 52px
  opcion-elegida:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  opcion-elegida-noche:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.on-surface}"
  campo:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.none}"
    height: 48px
  campo-error:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.error}"
  panel-noche:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.on-noche}"
    rounded: "{rounded.none}"
    padding: 48px
  panel-noche-texto:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.on-noche-suave}"
  panel-noche-error:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.error-sobre-noche}"
  linea:
    backgroundColor: "{colors.borde}"
    height: 1px
  pie:
    backgroundColor: "{colors.surface-pie}"
    textColor: "{colors.on-noche-suave}"
---

# MILLA ABOGADOS · Sistema de diseño

Este archivo manda sobre cómo se ve, se mueve y se escribe el sitio. Lo leen personas y cualquier IA que trabaje
aquí. Usa el formato abierto DESIGN.md: por eso los apartados llevan su nombre en inglés y el contenido va en español.

Si algo aquí choca con una instrucción actual de Emi, gana Emi y se corrige este archivo en el mismo cambio.

## Overview

MILLA ABOGADOS es una firma jurídica boutique. Quien llega al sitio suele traer un problema y poco tiempo. En la primera
pantalla debe sentir tres cosas, en este orden: **aquí hay orden**, **aquí hay personas que responden por su trabajo** y
**sé cuál es el siguiente paso**.

La imagen que guía todo es la escultura «Equilibrio 01»: piezas pesadas de piedra marfil y metal dorado que se
sostienen entre sí. De ella salen el color, los ángulos, la luz y el movimiento.

- **Espíritu:** sobrio, preciso, cálido. Lujo por proporción, material y silencio, no por adorno.
- **Objetivo:** que la persona pida una consulta. Hay una sola acción principal en todo el sitio, «Agendar consulta».
- **Regla de extensión:** en el inicio, cada tema cabe en una pantalla de computadora. Lo que necesite más vive en su
  propia página, con un enlace claro.
- **Regla de verdad:** nada inventado. Sin cifras, casos, reseñas, sellos ni urgencias que no existan.

## Colors

La paleta es piedra, tinta y metal.

- **Azul marino (`primary`):** tinta. Texto principal, botones y secciones oscuras.
- **Marfil (`surface`) y blanco cálido (`surface-alta`):** piedra. Son el fondo de casi todo.
- **Arena (`surface-arena`):** sólo para la asesoría virtual, para que se reconozca como el lugar donde se actúa.
- **Dorado (`secondary`):** metal. Va sobre azul marino, nunca como texto sobre fondo claro: ahí no se lee.
- **Dorado oscuro (`tertiary`):** el mismo metal en sombra. Es el dorado para texto sobre fondo claro; en la arena se usa
  `tertiary-sobre-arena`.
- **Noche (`surface-noche`, `surface-panel`, `surface-fondo`, `surface-pie`):** cuatro profundidades del mismo azul para
  Áreas de atención, paneles, Contacto y pie.

El dorado ocupa menos del 10 % de cada pantalla. Si dos cosas doradas compiten, una sobra. En los titulares, el dorado
marca sólo la segunda línea.

Contraste mínimo: 4.5:1 en texto y 3:1 en bordes de controles y texto grande. En vidrio se mide contra el fondo menos
favorable que pueda pasar por detrás.

## Typography

Dos familias, siempre servidas desde el propio sitio (`/fonts/`).

- **Cormorant Garamond** habla: titulares, nombres de áreas, nombres de personas y pasos. Peso 400; 500 sólo por debajo
  de 32 px, para que no se adelgace.
- **Manrope** explica: textos, botones, campos y etiquetas. Pesos 400, 500 y 600.

Escala real en pantalla:

| Uso | Teléfono | Computadora |
|---|---|---|
| Titular de portada | 44 a 68 px | 64 a 96 px |
| Titular de sección | 40 a 48 px | 56 a 72 px |
| Nombre de área, persona o paso | 26 a 32 px | 28 a 44 px |
| Texto | 15 a 16 px | 15 a 17 px |
| Nota o ayuda | 13 px | 13 px |
| Etiqueta en mayúsculas | 12 px | 12 px |

Nada baja de 12 px. Los renglones van de 45 a 75 caracteres. Las mayúsculas espaciadas son sólo para etiquetas cortas; una
frase completa nunca va en mayúsculas. Sin cursivas dentro de los titulares y sin texto con degradado.

## Layout

- Ancho máximo de contenido: 1248 px. Margen lateral fluido: `clamp(24px, 6vw, 96px)`.
- Aire vertical por sección: 104 px en computadora y 76 px en teléfono.
- La composición es asimétrica: titular a un lado, contenido al otro. Se evita la fila de tarjetas iguales.
- Las listas se separan con líneas de 1 px, no con cajas.
- Orden del inicio: Inicio, Firma, Áreas de atención, Método de trabajo, Equipo, Diferenciadores, Asesoría virtual y
  Buzón Jurídico. Es el orden original del sitio y no se cambia.

**Qué va en el inicio y qué va en su página**

| Tema | En el inicio | En su página |
|---|---|---|
| Áreas de atención | Índice de las cinco áreas; al señalar una, el vidrio muestra su enfoque y sus temas | `/servicios`: cada área completa y una guía de «si te pasa esto, empieza aquí» |
| Diferenciadores | Cuatro líneas | `/diferenciadores`: qué significa cada uno, cómo lo notas y qué no hacemos |
| Un área concreta | Su nombre y su enlace | `/servicios/<área>` |

Alturas de referencia: ninguna sección del inicio pasa de 960 px en computadora (1440 px de ancho), con dos excepciones:
el Buzón y la tercera pregunta de la asesoría llevan el aviso de privacidad que pide la ley y pueden llegar a 1,150 px. En
teléfono, ningún formulario pasa de dos pantallas.

## Elevation & Depth

La profundidad sale de tres recursos, siempre en este orden: cambio de tono, línea de 1 px y vidrio. La sombra sólo
aparece bajo la escultura y bajo el panel principal de una sección.

### Vidrio tallado

Nuestro vidrio no es una burbuja: es una placa cortada, como la escultura. Reúne lo que se conoce como *glassmorphism*
(desenfoque y transparencia) y *liquid glass* (luz en el canto y refracción del borde), con cantos rectos.

1. **Cuerpo:** `backdrop-filter: blur(18px) saturate(150%)` y un tinte del color de la sección.
2. **Canto:** borde de 1 px con luz arriba a la izquierda y sombra abajo a la derecha. Con ratón, la luz sigue al puntero.
3. **Refracción:** el borde desvía un poco lo que hay detrás. Sólo funciona en navegadores con motor Chromium; Safari y
   Firefox muestran los puntos 1 y 2, que ya son el diseño completo.

Se usa en cinco lugares: encabezado, menú del teléfono, panel de Áreas de atención, panel de la asesoría y panel del
Buzón. Reglas:

- Sólo donde hay algo detrás que valga la pena ver: luz, la escultura o contenido que pasa.
- Un panel de vidrio por sección, nunca vidrio sobre vidrio.
- El texto nunca depende del vidrio para leerse. Con «Reducir transparencia» o sin soporte, el panel es sólido.

## Shapes

- Cantos rectos en todo: botones, campos, paneles y fotografías. `rounded.none` es la única medida.
- Los ángulos inclinados salen de la escultura y sólo se usan en ella y en las luces de fondo.
- Los círculos quedan fuera, salvo las órbitas finas de la portada.

## Iconography

**No hay iconos.** Ni flechas, ni signos «+», ni pines, sobres, teléfonos, sellos, iniciales en círculos, emojis o
dibujos. Lo que un icono diría se escribe con una palabra.

| En lugar de | Se escribe |
|---|---|
| Flecha junto a un botón | Sólo el verbo: «Agendar consulta» |
| Flechas del calendario | «Más fechas», «Volver» |
| Tres líneas del menú | «Menú» y «Cerrar» |
| Pin de ubicación | «Ciudad de México · Estado de México» |
| Logos de WhatsApp, correo o teléfono | «WhatsApp», «Correo», «Llamada» |

Un enlace se reconoce por su línea: fina en reposo y completa al señalarlo. Sólo se conservan el logotipo de la firma, el
icono de la pestaña del navegador y las marcas propias de los controles del sistema (la palomita de una casilla).

La numeración 01, 02, 03 se queda cuando dice un orden o ubica en un índice.

## Motion & Micro-interaction

El movimiento explica o confirma. Si no hace ninguna de las dos cosas, se quita.

**El momento principal es la escultura**, hecha en 3D con three.js:

- En la portada, sus cinco piezas llegan separadas y encuentran su equilibrio una sola vez. Después sólo responden al
  puntero, con giros de unos cuantos grados.
- En Método de trabajo cuenta la historia: dispersa (Escuchamos), alineada (Diagnosticamos), con estructura (Diseñamos) y
  en equilibrio (Acompañamos). Avanza con el desplazamiento o al elegir un paso. En el teléfono se queda bajo el
  encabezado y cambia con el paso que se está leyendo.
- Es la misma escultura en los dos lugares: un solo lienzo que se muda. Dibuja únicamente cuando se ve y cuando algo
  cambia.

**Lo demás acompaña:**

- Los titulares suben desde su propia línea, una vez, al entrar en pantalla.
- El hilo dorado marca el avance en Método y en la asesoría.
- Entre páginas, el encabezado se queda quieto y el contenido se cruza.
- Botones: cambio de tono en 220 ms y la onda al hacer clic.

**Límites:** nada en bucle, nada que secuestre el desplazamiento, ninguna sección alargada para animar. Sólo se animan
`transform` y `opacity`. Con «Reducir movimiento», ahorro de datos o sin tarjeta gráfica se ve una imagen fija de
la misma escultura, completa. three.js se descarga después de que la página ya se puede leer y usar.

## Voice & Content Strategy

- **Tono:** claro, cercano y firme. Se tutea en todo el sitio. Se escribe como se explica en persona, sin
  jerga y sin promesas.
- **Frases:** una idea por frase. Si se puede quitar una palabra sin perder sentido, se quita.
- **Titulares:** mayúscula sólo al inicio y punto final. Dicen algo concreto.
- **Botones:** verbo y resultado. «Agendar consulta», «Pedir la videollamada», «Enviar mensaje». Nunca «Aceptar» ni
  «Haz clic aquí».
- **Palabras de la casa:** «asunto» (no «caso de éxito»), «Buzón Jurídico», «Asesoría virtual», «Abogada Titular»,
  «Socio Director», «folio». «Consulta» es lo que se agenda; «videollamada», el medio.
- **Fechas y horas:** «martes 29 de diciembre, 11:00», siempre con «hora de la Ciudad de México» una vez por pantalla
  («hora de CDMX» donde el renglón es corto).
- **Errores:** qué pasó y qué hacer. Los datos escritos nunca se pierden.
- **Estados:** cargando, vacío, error y listo se escriben antes de programar la pantalla.
- **Lo legal se dice completo, una vez y en su lugar:** aviso simplificado junto a la casilla y enlace al integral.
- **Prohibido:** plazos de respuesta no confirmados, «los mejores», «garantizamos», cuentas regresivas, lugares
  limitados, casillas premarcadas y cualquier mención de que el sitio lo hizo una IA.

## Components

**Botón principal.** Uno por pantalla. Azul marino sobre claro, dorado sobre oscuro, 54 px de alto y sólo texto.

**Enlace con línea.** Texto con línea inferior de 1 px. Al señalarlo, la línea se recorre completa.

**Índice de áreas.** Cinco nombres grandes con número. Cada nombre es un enlace real a su página. Al señalarlo o
enfocarlo, el panel de vidrio muestra una frase y sus temas. En teléfono, la frase va bajo el nombre y no hay panel.

**Escultura y pasos del método.** La escultura a un lado y los cuatro pasos al otro. Cada paso dice qué hacemos nosotros y
qué te toca a ti. El paso activo va en tinta completa y los demás cambian a un tono más claro que todavía se lee
(4.5:1); nunca se bajan con transparencia.

**Asesoría virtual.** Un panel, tres preguntas, una a la vez:

1. ¿Qué necesitas? La respuesta decide quién atiende; la persona no tiene que saberlo.
2. ¿Cuándo te queda bien? Sólo se muestran días y horas que se pueden pedir: ocho días al principio y «Más fechas».
3. ¿A dónde te confirmamos? Nombre, correo y unas líneas de contexto.

Arriba queda lo ya elegido, con «Cambiar». Se puede volver sin perder nada. Quien no conoce su materia, o trae una que no
está en la lista, elige «Otra o no lo sé».

**Buzón Jurídico.** Un solo bloque de contacto: a la izquierda, WhatsApp, llamada y correo como líneas de texto; a la
derecha, el mensaje escrito. Los campos que casi nadie usa aparecen sólo cuando hacen falta.

**Opciones.** Botones de texto de 48 px o más. La elegida se llena de azul marino; sobre fondo oscuro, de marfil con
texto azul. Se anuncian como elegidas a los lectores de pantalla.

**Campos.** Etiqueta visible siempre, línea inferior, 16 px en teléfono para que iPhone no acerque la pantalla. El error
va debajo, en palabras.

**Folio y errores de envío.** Quedan a media pantalla y reciben el foco. Mientras se registra una cita no se puede cambiar
lo elegido: se confirma exactamente lo que se envió.

**Barra del teléfono.** «Agendar consulta» y «WhatsApp», en texto. Se oculta donde ya hay un formulario.

## Do's and Don'ts

- Do: abrir este archivo antes de cambiar cualquier pantalla y actualizarlo en el mismo commit.
- Do: probar en 390 px y 1440 px, con teclado, con lector de pantalla y con movimiento reducido.
- Do: mantener una sola acción principal por pantalla.
- Do: llevar a otra página lo que no quepa en una pantalla del inicio.
- Don't: usar iconos, emojis, flechas ni signos decorativos.
- Don't: redondear esquinas, poner vidrio sobre vidrio ni usar sombras de colores.
- Don't: agregar una segunda animación protagonista ni alargar una sección para animar.
- Don't: usar dorado claro como texto sobre fondo claro.
- Don't: usar fotos de catálogo, balanzas, mazos, columnas griegas ni imágenes generadas de personas.
- Don't: inventar datos de la firma ni prometer resultados.
