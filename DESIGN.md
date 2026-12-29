---
version: alpha
name: MILLA ABOGADOS
description: Sistema de diseño del sitio de MILLA ABOGADOS. Marfil, azul marino y dorado; la portada original con la escultura «Equilibrio 01», una rejilla de dos mitades iguales y vidrio en las piezas que flotan.
colors:
  primary: "#1f2a37"
  on-primary: "#fcfaf5"
  secondary: "#d4a63a"
  on-secondary: "#1f2a37"
  tertiary: "#8d621d"
  oro-titulo: "#a5771f"
  oro-claro: "#e7c97a"
  surface: "#f6f2e9"
  surface-alta: "#fcfaf5"
  surface-arena: "#ebe4d8"
  surface-opcion: "#ffffff"
  surface-noche: "#182330"
  surface-panel: "#1b2836"
  surface-pie: "#0f1822"
  on-surface: "#1f2a37"
  on-surface-suave: "#415064"
  on-noche: "#fcfaf5"
  on-noche-suave: "#bfc7cf"
  borde: "#d9d3c7"
  error: "#8a2b1d"
typography:
  headline-display:
    fontFamily: Cormorant Garamond
    fontSize: 92px
    fontWeight: 400
    lineHeight: 0.92
    letterSpacing: -0.038em
  headline-lg:
    fontFamily: Cormorant Garamond
    fontSize: 68px
    fontWeight: 400
    lineHeight: 1
    letterSpacing: -0.03em
  headline-md:
    fontFamily: Cormorant Garamond
    fontSize: 38px
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Cormorant Garamond
    fontSize: 28px
    fontWeight: 500
    lineHeight: 1.16
    letterSpacing: -0.008em
  body-lg:
    fontFamily: Manrope
    fontSize: 19px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: Manrope
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: Manrope
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: Manrope
    fontSize: 15px
    fontWeight: 500
    lineHeight: 1.25
  label-sm:
    fontFamily: Manrope
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0.14em
rounded:
  casilla: 6px
  control: 12px
  panel: 20px
spacing:
  xs: 8px
  sm: 16px
  md: 24px
  lg: 48px
  hueco: 64px
  seccion-telefono: 72px
  seccion-escritorio: 112px
  ancho-maximo: 1248px
  zona-tactil: 44px
motion:
  state-change:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  portada-entra:
    duration: 800ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  paso-de-agenda:
    duration: 380ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.control}"
    padding: 28px
    height: 56px
  button-primary-hover:
    backgroundColor: "#2d3b4c"
    textColor: "{colors.on-primary}"
  button-gold:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.control}"
    padding: 28px
    height: 56px
  button-gold-hover:
    backgroundColor: "#e2b74c"
    textColor: "{colors.on-secondary}"
  etiqueta-sobre-claro:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.tertiary}"
  enlace-sobre-noche:
    backgroundColor: "{colors.surface-noche}"
    textColor: "{colors.oro-claro}"
  texto-secundario:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-suave}"
    typography: "{typography.body-md}"
  opcion:
    backgroundColor: "{colors.surface-opcion}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.control}"
    height: 56px
  opcion-elegida:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  campo:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.control}"
    height: 52px
  campo-error:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.error}"
  casilla:
    backgroundColor: "{colors.surface-alta}"
    rounded: "{rounded.casilla}"
    height: 24px
  panel:
    backgroundColor: "{colors.surface-alta}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.panel}"
    padding: 36px
  panel-noche:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.on-noche}"
    rounded: "{rounded.panel}"
    padding: 48px
  panel-noche-texto:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.on-noche-suave}"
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

Última revisión: 29 de diciembre de 2026. Emi pidió volver a la portada original y a la esencia de la primera página, con
menos texto («me gustaba la portada», «veo mucho texto»). Los doce puntos del 28 de diciembre siguen vigentes en lo demás. Ese
mismo día aprobó el resultado: «Le diste en el punto exacto, realmente me encanta la página, literal tienes todo lo que quería».
Desde entonces se corrige y se cuida, no se rediseña.

## Overview

Lo primero que se ve es la firma: su nombre, una frase con peso y la escultura «Equilibrio 01». Transmite seguridad antes
de pedir nada. Quien ya sabe a qué viene tiene el botón «Agendar asesoría» ahí mismo; quien no, baja y encuentra poco texto
y mucho orden, hasta llegar a la asesoría virtual.

- **Asesoría virtual:** es una sección propia, con la agenda. Su tema principal es la consulta de un asunto legal.
- **Espíritu:** sobrio, fresco y claro. El lujo sale de la proporción, el material y el espacio, no del adorno.
- **Una sola acción en todo el sitio:** «Agendar asesoría».
- **Regla de verdad:** nada inventado. Sin cifras, casos, reseñas, precios, sellos ni urgencias que no existan.
- **Regla de plantilla:** si una pieza podría estar igual en la página de cualquier otro negocio, se quita o se cambia.

**Cómo se llegó a esta página.** Sirve para no perderlo en el siguiente cambio. El método, para cualquier otra página de Emi, está en
`docs/ESTANDAR_PAGINAS.md` del repositorio `lianfixx/MATRIZ`, apartado «Cuando la marca ya tiene su esencia».

1. Se volvió a la portada original. Llevar la agenda a la primera pantalla resolvía más cosas y le quitó la esencia.
2. El protagonista salió del logotipo. «Equilibrio 01» es la misma obra de la página original, ahora en 3D y con su silueta.
3. Se quitó cerca de la mitad del texto. El detalle pasó a su página y una prueba no deja que el inicio vuelva a crecer.
4. Cada sección se llama como lo que contiene. Los títulos que buscaban sonar cálidos fueron los que Emi quitó.
5. Las áreas de atención son cinco nombres. En computadora, al señalar uno, su descripción aparece al lado; en teléfono quedan sólo los
   nombres. Cada uno lleva a su página. Es el apartado que más le gustó.
6. El oro quedó en muy pocos lugares y todo lo que se lee arranca en las mismas líneas verticales.

Emi aprobó la versión del commit `9a4204f` el 29-dic-2026. Después sólo cambiaron las dos frases que pidió y las correcciones de la revisión.
En `docs/referencia/` están las capturas del inicio a 1440, 1024 y 390 px: cualquier cambio se compara con ellas.

## Colors

- **Azul marino (`primary`):** tinta. Texto principal, botones y secciones oscuras.
- **Marfil (`surface`) y blanco cálido (`surface-alta`):** los dos fondos claros. Se alternan entre secciones.
- **Blanco (`surface-opcion`):** sólo en lo que se puede tocar dentro de la agenda.
- **Arena (`surface-arena`):** el fondo de la sección Asesoría virtual, como en la página original.
- **Dorado (`secondary`):** va sobre azul marino, nunca como texto sobre fondo claro, porque ahí no se lee.
- **Dorado de título (`oro-titulo`):** sólo en la segunda línea de un título sobre fondo claro, desde 32 px.
- **Dorado oscuro (`tertiary`):** el dorado para texto pequeño sobre fondo claro.
- **Noche (`surface-noche`, `surface-panel`, `surface-pie`):** tres profundidades del mismo azul.

Fuera de la escultura, el dorado ocupa menos del 10 % de cada pantalla.

Contraste mínimo: 4.5:1 en texto, 3:1 en títulos grandes y 3:1 en el borde de los campos y de la casilla. Las opciones de la agenda llevan un
borde más ligero porque su texto ya las identifica.

## Typography

Dos familias, siempre servidas desde el propio sitio (`/fonts/`).

- **Cormorant Garamond** para títulos, nombres de áreas, de personas y de pasos. Peso 400; 500 por debajo de 32 px. Lleva
  cifras alineadas (`lining-nums`).
- **Manrope** para todo lo demás. Pesos 400, 500 y 600.

| Uso | Teléfono | Computadora |
|---|---|---|
| Título de la portada | 48 a 58 px | 81 a 92 px |
| Título de una página interior | 42 px | 71 a 76 px |
| Título de sección | 38 px | 60 a 68 px |
| Título de cada compromiso en `/diferenciadores` | 32 px | 45 a 48 px |
| Nombre de persona o de paso | 26 a 28 px | 34 a 40 px |
| Nombre de servicio | 24 px | 28 px |
| Párrafo de entrada | 17 px | 19 px |
| Texto | 15 a 16 px | 15 a 16 px |
| Nota o ayuda | 13 a 14 px | 13 a 14 px |

Nada baja de 12 px. Las medidas van en `rem`, para que respeten el tamaño de letra que la persona eligió. Las mayúsculas
espaciadas sólo se usan en la portada (rótulo, lugar, «Equilibrio 01» y «Explorar»). Sin cursivas en los títulos y sin texto con degradado.

## Layout

- **Una sola rejilla.** Dos mitades iguales con 64 px entre ellas. El título va en la mitad izquierda y el contenido en la
  derecha, en todas las secciones y páginas. En una pantalla de 1440 px los ejes son 96, 688, 752 y 1344. Los
  cortes por ancho van en `em`: con la letra del navegador más grande, la página pasa antes al diseño de una columna.
- **Debajo de 960 px, una columna** con el mismo margen en toda la página.
- Título y párrafo de una misma fila comparten la línea base. Las listas empiezan a la altura del título.
- Ancho máximo de contenido: 1248 px. Aire vertical por sección: 112 px en computadora y 72 px en teléfono.
- Los servicios de cada área usan tres columnas iguales con el mismo hueco.
- Las listas se separan con líneas de 1 px, no con cajas ni tarjetas.
- El encabezado va de lado a lado, con una línea dorada debajo. El logotipo y el botón quedan sobre los ejes de la rejilla.

**Orden del inicio:** portada, la firma, áreas de atención, el método, el equipo, los compromisos, asesoría virtual
con la agenda y el contacto, que es el pie. Es el orden de la página original.

**La portada es la original y no se cambia sin que Emi lo pida.** A la izquierda, el rótulo «Firma jurídica boutique», el
título «Estrategia jurídica con rigor, claridad y visión.» en tres líneas, una frase, dos botones y el lugar. A la derecha,
la escultura grande con dos órbitas finas detrás. Ocupa la primera pantalla completa en computadora. La agenda no va aquí.

**El inicio se mira más de lo que se lee.** Cada sección lleva su título y, si acaso, una frase. El detalle vive en su
página. Sin contar la agenda ni las fichas de áreas que no están a la vista, el inicio no pasa de unas 300 palabras. Con las cinco
fichas, menos de 420, y `tests/sitio.test.mjs` lo comprueba. Si entra una frase, sale otra. El tope no se mueve.

| Tema | En el inicio | En su página |
|---|---|---|
| Áreas de atención | Índice de las cinco áreas; al señalar una, el panel muestra su enfoque y sus temas | `/servicios`: cada área completa y «Encuentra tu asunto» |
| Diferenciadores | Cuatro compromisos, dos y dos | `/diferenciadores`: qué significa cada uno y qué hace cada persona |
| Un área concreta | Su nombre y su enlace | `/servicios/<área>`, con la agenda ya en ese tema |

Al llegar a la agenda, las seis opciones de la primera pregunta deben caber en la pantalla de cualquier teléfono desde
320 × 568.

## Elevation & Depth

Tono, línea de 1 px y vidrio, en ese orden. La sombra sólo aparece bajo lo que flota (barra del teléfono y agenda) y
bajo la escultura.

**Vidrio.** Reúne lo que se conoce como *glassmorphism* y *liquid glass*: desenfoque de 12 px, tinte del color de la
sección y un canto de luz de 1 px que sigue al puntero. Se usa en tres lugares, el encabezado, la barra del teléfono y el
panel de la agenda. El encabezado y la barra cambian a azul marino al pasar sobre una sección oscura.

- El texto nunca depende del vidrio para leerse: el tinte tapa entre 86 % y 88 % de lo que hay detrás.
- Con «Reducir transparencia», más contraste o sin soporte, el panel es sólido.
- El panel de Áreas de atención es sólido y liso, sin imagen detrás.

## Shapes

- **12 px** en botones, opciones, días, horas y campos. **20 px** en paneles y barra. **6 px** en la casilla.
- Sin píldoras ni círculos.
- El radio de dentro acompaña al de fuera: un botón de 12 px dentro de una barra de 20 px con 8 px de margen.

## Iconography

**No hay iconos.** Ni flechas, signos «+», pines, sobres, teléfonos, sellos, iniciales en círculos ni emojis. Lo que un
icono diría se escribe con una palabra: «Menú», «Cerrar», «Volver», «Ver más fechas», «WhatsApp», «Llamada», «Correo».

Sólo se conservan el logotipo, el icono de la pestaña del navegador y la palomita de la casilla.

La numeración 01, 02, 03 se queda donde ubica u ordena: el índice de áreas, los pasos del método y las secciones de los
documentos legales.

## Motion & Micro-interaction

El movimiento explica o confirma. Si no hace ninguna de las dos cosas, se quita.

**La escultura «Equilibrio 01»**, hecha en 3D con three.js, es la única protagonista:

- En la portada está en equilibrio, con la misma silueta del dibujo original, y gira apenas con el puntero.
- En «Así llevamos tu asunto» sus piezas se arman con los cuatro pasos, al desplazarse o al señalar uno.
- Es un solo lienzo que se muda. Dibuja sólo cuando se ve y cuando algo cambia.
- Con «Reducir movimiento», ahorro de datos o sin tarjeta gráfica queda la imagen fija de la misma escultura. three.js se
  descarga cuando la página ya se puede leer y usar.
- La imagen fija y el 3D son iguales en reposo, así que el relevo es de golpe, sin fundido.

**Lo demás acompaña:** la portada entra una vez, los pasos de la agenda se deslizan en la dirección en que se avanza, el
panel de áreas se cruza al cambiar, el botón hace una onda al tocarlo y entre páginas el encabezado se queda quieto.

**Se quitaron** el resplandor que seguía al cursor, la refracción del vidrio, los títulos que subían y la entrada de cada
sección. Las órbitas volvieron con la portada original: son dos líneas quietas, en la portada y en Asesoría virtual.

Nada en bucle y nada que secuestre el desplazamiento. Sólo se animan `transform`, `opacity` y color.

## Voice & Content Strategy

1. El título de una sección dice qué hay en ella con las palabras que cualquiera usaría, ocho o menos. «Nuestro equipo», no «Las
   personas que te atienden». Tampoco una pregunta que se contesta con un enlace, como «¿Quieres proponernos una alianza?». Sin punto
   final, sin dos puntos y sin rótulo encima. La segunda línea va en oro en tres títulos como máximo (la firma, la asesoría y
   el contacto). Lo único que lleva rótulo y punto es la portada.
2. Sin dos puntos en ningún texto del sitio. Una lista se convierte en una frase con «y», «porque» o «para». Las horas se
   escriben «11 a. m.».
3. Sin frases de lema. Quedan fuera los pares opuestos («no X, sino Y»), las tres palabras abstractas seguidas y el remate
   poético.
4. Verbos con sujeto: «Revisamos tus documentos» en vez de «Diagnóstico».
5. Se tutea. Las frases tienen largo variado y se unen con comas y conjunciones.
6. Primero lo que le pasa a la persona y después el término legal.
7. Siempre se dice quién atiende, con nombre y cargo.
8. Un nombre para cada cosa: «asesoría» es el servicio, «videollamada» el medio, «cita» el día y la hora, «asunto» lo que
   trae la persona y «áreas de atención» las materias. No se usan «consulta», «caso», «canales» ni «Buzón».
9. Los botones llevan el verbo y lo que pasa: «Agendar asesoría», «Pedir la cita», «Enviar mi folio por WhatsApp».
10. Los errores dicen qué pasó y qué hacer. Lo escrito nunca se pierde.
11. Lo legal obligatorio se dice completo, una vez y en su lugar: aviso simplificado junto a la casilla y enlace al
    integral. Las advertencias sobre la relación profesional viven en los Términos, no en el pie.
12. No se inventan datos, plazos de respuesta, precios, duración ni resultados. Tampoco se dice que el sitio lo hizo una IA.

Las reglas 1, 2 y 8 se comprueban solas en `tests/sitio.test.mjs`.

## Components

**Botón.** 56 px de alto, 12 px de radio y sólo texto. Azul marino sobre claro y dorado sobre oscuro. En el encabezado mide
44 px y en la barra del teléfono 48 px.

**Enlace con línea.** Texto con una línea fina debajo. Aunque el renglón sea bajo, el área que responde al dedo mide 44 px.

**Agenda.** Un panel de vidrio con tres preguntas, una a la vez:

1. «¿De qué trata tu asunto?» Seis opciones con las palabras de la gente, en una lista en computadora y en
   dos columnas en el teléfono. Tocar una avanza.
2. «¿Cuándo te queda bien?» Ocho días a la vista, el primero ya abierto con sus horas, y «Ver más fechas». Sólo aparece lo
   que se puede pedir.
3. «¿Cómo te confirmamos la cita?» Nombre, correo, teléfono si quiere y unas líneas del asunto.

Lo elegido queda arriba con «Cambiar». «Volver» y el botón Atrás del navegador regresan un paso. Al final, la persona ve su
día, quién la atiende, su folio, lo que sigue y un botón para mandarlo por WhatsApp. Si recarga la página, el folio sigue ahí. Al pie del panel está qué hacer si hay una audiencia
o un plazo cerca. Antes de pedir la cita se dice que, si hay costo, se avisa por escrito.
El tema principal es un asunto legal. La cita con el Socio Director queda en segundo plano, como un enlace al lado de la
agenda (debajo, en una columna) y en Corporativo. «Agendar asesoría» siempre abre el asunto legal.

**Índice de áreas.** Cinco nombres grandes con número, cada uno enlace a su página. En computadora, el panel muestra una
frase y sus temas; en teléfono quedan sólo los nombres.

**Pasos del método.** Cuatro nombres y una línea cada uno.

**Equipo.** Una fila por persona, con el nombre grande a la izquierda y su cargo y formación a la derecha.

**Campos.** Etiqueta siempre visible, caja cerrada de 52 px, 16 px de letra para que el iPhone no acerque la pantalla y el
error debajo, en palabras.

**Contacto.** Es el pie de todas las páginas: WhatsApp, llamada y correo como líneas de texto. No hay formulario de mensaje.

**Barra del teléfono.** «Agendar asesoría» y «WhatsApp». Se oculta en la portada, en la agenda y en el contacto.

## Do's and Don'ts

- Do: abrir este archivo antes de cambiar cualquier pantalla y actualizarlo en el mismo commit.
- Do: probar de 320 a 2560 px, en teléfono acostado, con teclado, con la letra al 200 % y con movimiento reducido.
- Do: mantener el título en la mitad izquierda y el contenido en la derecha, o debajo cuando la lista ocupa todo el ancho.
- Don't: usar iconos, emojis, flechas ni signos decorativos.
- Don't: poner la agenda en la portada ni cambiar su título.
- Don't: poner rótulos encima de los títulos de sección.
- Don't: agregar párrafos al inicio. Si algo necesita explicarse, va en su página.
- Don't: usar otros radios, píldoras, vidrio sobre vidrio ni sombras de colores.
- Don't: poner la escultura o el logotipo como fondo de una sección.
- Don't: agregar una segunda animación protagonista.
- Don't: usar fotos de catálogo, balanzas, mazos, columnas griegas ni imágenes generadas de personas.
- Don't: inventar datos de la firma ni prometer resultados.
