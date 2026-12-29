---
version: alpha
name: MILLA ABOGADOS
description: Sistema de diseño del sitio de MILLA ABOGADOS. Marfil, azul marino y dorado; una rejilla de dos mitades iguales, vidrio en las piezas que flotan y una sola escultura en movimiento.
colors:
  primary: "#1f2a37"
  on-primary: "#fcfaf5"
  secondary: "#d4a63a"
  on-secondary: "#1f2a37"
  tertiary: "#8d621d"
  oro-claro: "#e7c97a"
  surface: "#f6f2e9"
  surface-alta: "#fcfaf5"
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
    fontSize: 68px
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: -0.025em
  headline-lg:
    fontFamily: Cormorant Garamond
    fontSize: 52px
    fontWeight: 400
    lineHeight: 1.06
    letterSpacing: -0.02em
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
    duration: 700ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  paso-de-agenda:
    duration: 380ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
  escultura-se-arma:
    duration: 2200ms
    delay: 180ms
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

Última revisión: 29 de diciembre de 2026, con los doce puntos que pidió Emi el 28 de diciembre.

## Overview

Quien llega al sitio trae un problema legal y poco tiempo. Lo primero que ve es la asesoría virtual y puede empezar a
pedirla ahí mismo, sin bajar ni leer nada más. Todo lo demás (la firma, las áreas, el equipo) está debajo, para quien
quiera saber con quién va a hablar.

- **Tema principal:** la asesoría virtual de un asunto legal. La agenda vive en la portada.
- **Espíritu:** sobrio, fresco y claro. El lujo sale de la proporción, el material y el espacio, no del adorno.
- **Una sola acción en todo el sitio:** «Agendar asesoría».
- **Regla de verdad:** nada inventado. Sin cifras, casos, reseñas, precios, sellos ni urgencias que no existan.
- **Regla de plantilla:** si una pieza podría estar igual en la página de cualquier otro negocio, se quita o se cambia.

## Colors

- **Azul marino (`primary`):** tinta. Texto principal, botones y secciones oscuras.
- **Marfil (`surface`) y blanco cálido (`surface-alta`):** los dos fondos claros. Se alternan entre secciones.
- **Blanco (`surface-opcion`):** sólo en lo que se puede tocar dentro de la agenda.
- **Dorado (`secondary`):** va sobre azul marino, nunca como texto sobre fondo claro, porque ahí no se lee.
- **Dorado oscuro (`tertiary`):** el dorado para texto pequeño sobre fondo claro.
- **Noche (`surface-noche`, `surface-panel`, `surface-pie`):** tres profundidades del mismo azul.

El dorado ocupa menos del 10 % de cada pantalla. Los títulos llevan un solo color.

Contraste mínimo: 4.5:1 en texto y 3:1 en el borde de los campos y de la casilla. Las opciones de la agenda llevan un
borde más ligero porque su texto ya las identifica.

## Typography

Dos familias, siempre servidas desde el propio sitio (`/fonts/`).

- **Cormorant Garamond** para títulos, nombres de áreas, de personas y de pasos. Peso 400; 500 por debajo de 32 px. Lleva
  cifras alineadas (`lining-nums`).
- **Manrope** para todo lo demás. Pesos 400, 500 y 600.

| Uso | Teléfono | Computadora |
|---|---|---|
| Título de la página | 36 px | 65 a 68 px |
| Título de sección | 32 px | 48 a 52 px |
| Nombre de persona, paso o servicio | 24 px | 28 px |
| Párrafo de entrada | 17 px | 19 px |
| Texto | 15 a 16 px | 15 a 16 px |
| Nota o ayuda | 13 a 14 px | 13 a 14 px |

Nada baja de 12 px. Las medidas van en `rem`, para que respeten el tamaño de letra que la persona eligió. Las mayúsculas
espaciadas sólo se usan en el panel de Áreas de atención. Sin cursivas en los títulos y sin texto con degradado.

## Layout

- **Una sola rejilla.** Dos mitades iguales con 64 px entre ellas. El título va en la mitad izquierda y el contenido en la
  derecha, en todas las secciones y páginas. En una pantalla de 1440 px los ejes son 96, 688, 752 y 1344.
- **Debajo de 960 px, una columna** con el mismo margen en toda la página.
- Título y párrafo de una misma fila comparten la línea base. Las listas empiezan a la altura del título.
- Ancho máximo de contenido: 1248 px. Aire vertical por sección: 112 px en computadora y 72 px en teléfono.
- Las tres personas del equipo y los servicios de cada área usan tres columnas iguales con el mismo hueco.
- Las listas se separan con líneas de 1 px, no con cajas ni tarjetas.
- El encabezado sobresale 16 px por lado para que el logotipo y el botón queden sobre los ejes de la rejilla.

**Orden del inicio:** asesoría virtual con la agenda, La firma, Áreas de atención, Cómo llevamos tu asunto, Nuestro
equipo, Qué puedes esperar de nosotros y Contacto, que es el pie.

| Tema | En el inicio | En su página |
|---|---|---|
| Áreas de atención | Índice de las cinco áreas; al señalar una, el panel muestra su enfoque y sus temas | `/servicios`: cada área completa y «Encuentra tu asunto» |
| Diferenciadores | Cuatro líneas | `/diferenciadores`: qué significa cada uno y qué no hacemos |
| Un área concreta | Su nombre y su enlace | `/servicios/<área>`, con la agenda ya en ese tema |

Las seis opciones de la primera pregunta deben caber en la primera pantalla de cualquier teléfono desde 320 × 568.

## Elevation & Depth

Tono, línea de 1 px y vidrio, en ese orden. La sombra sólo aparece bajo lo que flota (encabezado, barra del teléfono y
agenda) y bajo la escultura.

**Vidrio.** Reúne lo que se conoce como *glassmorphism* y *liquid glass*: desenfoque de 12 px, tinte del color de la
sección y un canto de luz de 1 px que sigue al puntero. Se usa en tres lugares, el encabezado, la barra del teléfono y el
panel de la agenda. El encabezado y la barra cambian a azul marino al pasar sobre una sección oscura.

- El texto nunca depende del vidrio para leerse: el tinte tapa entre 86 % y 88 % de lo que hay detrás.
- Con «Reducir transparencia», más contraste o sin soporte, el panel es sólido.
- El panel de Áreas de atención es sólido y liso, sin imagen detrás.

## Shapes

- **12 px** en botones, opciones, días, horas y campos. **20 px** en paneles, encabezado y barra. **6 px** en la casilla.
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

- En la portada llega dispersa y se ordena una vez. Con cada respuesta de la agenda sus piezas se acercan, y se tocan
  cuando la cita queda pedida.
- En «Cómo llevamos tu asunto» avanza con los cuatro pasos, al desplazarse o al señalar uno.
- Es un solo lienzo que se muda. Dibuja sólo cuando se ve y cuando algo cambia.
- Con «Reducir movimiento», ahorro de datos o sin tarjeta gráfica queda la imagen fija de la misma escultura. three.js se
  descarga cuando la página ya se puede leer y usar.

**Lo demás acompaña:** la portada entra una vez, los pasos de la agenda se deslizan en la dirección en que se avanza, el
panel de áreas se cruza al cambiar, el botón hace una onda al tocarlo y entre páginas el encabezado se queda quieto.

**Se quitaron** el resplandor que seguía al cursor, las órbitas, la refracción del vidrio, los títulos que subían y la
entrada de cada sección. Juntos hacían lento el sitio y son lo que más se repite en las páginas hechas con plantilla.

Nada en bucle y nada que secuestre el desplazamiento. Sólo se animan `transform`, `opacity` y color.

## Voice & Content Strategy

1. El título dice qué hay en la sección, en seis palabras o menos. Sin punto final, sin dos puntos y sin rótulo encima.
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
3. «¿A dónde te confirmamos?» Nombre, correo, teléfono si quiere y unas líneas del asunto.

Lo elegido queda arriba con «Cambiar». «Volver» y el botón Atrás del navegador regresan un paso. Al final, la persona ve su
día, quién la atiende, su folio, lo que sigue y un botón para mandarlo por WhatsApp. Si recarga la página, el folio sigue ahí. Al pie del panel siempre está qué hacer si hay prisa.
La asesoría con el Socio Director se abre desde Equipo y desde Corporativo.

**Índice de áreas.** Cinco nombres grandes con número, cada uno enlace a su página. En computadora, el panel muestra una
frase y sus temas; en teléfono, la frase va bajo el nombre.

**Pasos del método.** Cada uno dice qué hacemos y qué te toca a ti.

**Campos.** Etiqueta siempre visible, caja cerrada de 52 px, 16 px de letra para que el iPhone no acerque la pantalla y el
error debajo, en palabras.

**Contacto.** Es el pie de todas las páginas: WhatsApp, llamada y correo como líneas de texto. No hay formulario de mensaje.

**Barra del teléfono.** «Agendar asesoría» y «WhatsApp». Aparece cuando la agenda ya no se ve y se oculta en el contacto.

## Do's and Don'ts

- Do: abrir este archivo antes de cambiar cualquier pantalla y actualizarlo en el mismo commit.
- Do: probar de 320 a 2560 px, en teléfono acostado, con teclado, con la letra al 200 % y con movimiento reducido.
- Do: mantener el título en la mitad izquierda y el contenido en la derecha.
- Don't: usar iconos, emojis, flechas ni signos decorativos.
- Don't: poner rótulos encima de los títulos ni títulos de dos colores.
- Don't: usar otros radios, píldoras, vidrio sobre vidrio ni sombras de colores.
- Don't: poner la escultura o el logotipo como fondo de una sección.
- Don't: agregar una segunda animación protagonista.
- Don't: usar fotos de catálogo, balanzas, mazos, columnas griegas ni imágenes generadas de personas.
- Don't: inventar datos de la firma ni prometer resultados.
