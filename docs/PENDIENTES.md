# Pendientes del sitio de MILLA

Estado al 30-dic-2026. Aquí sólo está lo que falta y quién lo hace. Se actualiza en cada cambio.

Los nombres entre «comillas» son los botones, tal como los da la ayuda oficial de cada servicio (consultada el 29-dic-2026) o
la pantalla del propio sistema. Los de Cloudflare y ChatGPT están en inglés; si tu pantalla está en español, busca el que diga
lo mismo.

## Emi, antes de recibir a la primera persona

### 1. Dile a Claude un domicilio donde recibas notificaciones

No tiene que ser una oficina abierta al público. La ley pide que el Aviso de Privacidad diga quién es el responsable de los datos y
dónde está (art. 15, fracción I, de la LFPDPPP). Omitirlo es infracción (art. 58, fracción V), con multa de 100 a 160,000 UMA (art. 59,
fracción II). Es el dato que le falta al Aviso, y sin eso no conviene recibir datos de personas reales.

Con el domicilio, Claude cambia tres lugares en el mismo commit: el Aviso (sección 01, con versión nueva), el aviso simplificado de la
agenda (`public/assets/app.js`) y los Términos (sección 06).

### 2. millabogados.com abre la página nueva (autorizado el 30-dic-2026, en curso)

El sitio viejo sigue en línea, Google lo puede mostrar y tus perfiles de Instagram y LinkedIn mandan ahí. Tiene el formulario que pediste
quitar, y lo que alguien escriba en él no llega a tu bandeja nueva. ChatGPT sólo deja esconderlo con un plan de pago, así que se mueve el
DNS a Cloudflare. El dominio y el correo `socios@millabogados.com` se quedan en IONOS, y el correo se copia igual que está.

**Lo que falta de ti:**

1. Un «sí» para que Claude haga una llave de Cloudflare sólo para esto. La que usa hoy no puede dar de alta dominios.
2. La lista de registros de IONOS. Entra a `my.ionos.mx` › «Menú» › «Dominios & SSL», toca los tres puntos junto a `millabogados.com` y
   elige «DNS». Manda capturas de toda la lista. No toques nada ahí. Desde fuera se encontraron los registros del correo y de la página,
   pero la lista completa sólo se ve en tu cuenta.
3. Cuando Claude te dé dos nombres, en ese mismo menú de tres puntos elige «Servidores DNS» › «Usar servidores DNS personalizados», pégalos
   en los dos primeros campos, deja vacíos los otros y toca «Guardar». Puede tardar hasta 48 horas. Se regresa con «Restablecer la
   configuración».

**Lo que puede pasar con la página.** El sitio de ChatGPT también corre sobre Cloudflare y tiene registrado `millabogados.com`, sin `www`.
Mientras ChatGPT no lo suelte, esa dirección puede seguir abriendo el sitio viejo aunque el cambio esté bien hecho. `www.millabogados.com` no
está registrado allá, así que lo más probable es que abra la página nueva desde el principio. Si la dirección sin `www` no se libera, Claude
deja `www.millabogados.com` como la principal y te da el mensaje para pedirle a ChatGPT que suelte el dominio.

**No uses «Delete site» en ChatGPT:** no se puede deshacer y ahí pueden estar los mensajes de su formulario.

### 3. Compra millabogados.mx en Cloudflare

Al comprarlo ahí ya queda en tu cuenta y no hay que mover nada entre servicios.

1. Entra a `dash.cloudflare.com` y abre la página «Register domains».
2. Escribe `millabogados.mx` y toca «Search». Si no aparece en la lista, no está disponible: avísale a Claude antes de elegir otro.
3. Toca «Purchase». En «Payment option» elige cuántos años. El precio sale ahí, antes de pagar.
4. Escribe tus datos de contacto **sin acentos y sin ñ**, porque el formulario no los acepta. Usa un correo que revises. El
   registro puede mostrar esos datos al público; Cloudflare los oculta sólo cuando el registro del `.mx` lo permite.
5. Revisa que la renovación automática te convenga. Viene encendida.
6. Elige con qué pagas y toca «Complete purchase». El pago no se devuelve.
7. Abre el correo de verificación que te llega y confirma. Si no lo haces, suspenden el dominio.

### 4. Conecta el dominio al sitio

1. En Cloudflare abre «Workers & Pages» y elige `millabogados`.
2. Entra a «Settings» › «Domains & Routes» › «Add» › «Custom Domain».
3. Escribe `millabogados.mx` y toca «Add Custom Domain».
4. Repite los pasos 2 y 3 con `www.millabogados.mx`.
5. Avísale a Claude. Él comprueba el sitio y revisa que Google ya pueda encontrarlo.
6. Cambia el enlace de tu perfil de Instagram y de la página de LinkedIn a `https://millabogados.mx`.

### 5. Pide una cita de prueba desde tu teléfono

Cloudflare comprueba que quien pide la cita es una persona, y un agente no puede pasar esa comprobación. Esta versión ya
está publicada, así que puedes hacerlo hoy; no necesitas el dominio.

1. Abre `https://millabogados.milla-abogados.workers.dev` en tu iPhone.
2. Toca «Agendar asesoría».
3. Elige un tema, un día y una hora.
4. Escribe tu nombre y tu correo real. En lo que cuentas del asunto, empieza con la palabra «PRUEBA».
5. Marca la casilla, espera la verificación y toca «Pedir la cita».
6. Pásale a Claude el folio que aparece y dile si algo se vio mal o se atoró.
7. Entra a `/bandeja`. Si te pide cambiar la contraseña, es el paso 6. Abre ese folio y luego «Suprimir los datos de este
   folio», escribe «Prueba» como motivo y toca «Suprimir datos personales». El horario queda libre.

### 6. Cambia las contraseñas

- **Bandeja del sitio.** Entra a `/bandeja` › «Mi cuenta» › «Cambiar contraseña», escribe la nueva y toca «Guardar
  contraseña».
- **Panel de MILLA.** Entra a «Ajustes» › «Seguridad de la cuenta». Escribe la actual y la nueva y toca «Cambiar contraseña».
  Después escribe otra vez la contraseña actual, toca «Preparar segundo factor», agrega la clave a tu app de códigos, guarda
  los códigos de respaldo fuera del Panel, escribe el primer código y toca «Confirmar activación».
- Borra los correos donde te llegaron las contraseñas iniciales.

### 7. Enciende los avisos de citas en cada teléfono

El Panel de MILLA avisa en cuanto alguien pide una cita, a cada usuario activo que lo encienda en su dispositivo. El aviso no dice nombres
ni asuntos.

1. En el iPhone abre `https://panel-milla.milla-abogados.workers.dev` con Safari, toca «Compartir» y luego «Agregar a
   Inicio». Si no aparece, está en «Editar acciones». Deja encendido «Abrir como app web» y toca «Agregar».
2. Ábrelo desde ese icono e inicia sesión. Tiene que ser desde el icono, porque desde Safari normal Apple no permite avisos.
3. Entra a «Ajustes» › «Avisos de citas nuevas», toca «Activar avisos» y acepta el permiso.
4. Toca «Mandar una prueba». Si no llega, revisa las notificaciones del teléfono.
5. En la Mac es igual, sin agregarlo a Inicio.
6. Para que también le llegue a Erika y a Hannia, invítalas desde «Equipo». En «Dentro de sus secciones ve» elige «Todo lo de sus
   secciones» y marca «Agenda y tareas». Cada quien repite estos pasos.

De respaldo sigue la revisión automática de lunes a viernes a las 7:13 y a las 16:13, por la app de Claude. También avisa si el sitio o
la agenda no abren. Aunque no llegue nada, la
bandeja se revisa dos veces por día hábil (`docs/OPERACION.md`).

### 8. Pon el código civil en tu contrato de servicios

El Aviso (4.7) y los Términos (1.6) ya dicen que los contratos de la firma se rigen por el Código Civil del Estado de México, como
decidiste. Lo que obliga a tu cliente es el contrato, así que debe decirlo. Propuesta para que la revises:

> Este contrato y las acciones que deriven de él, incluida su prescripción, se rigen por el Código Civil del Estado de México. Las partes
> eligen esta ley porque [el despacho tiene su domicilio / el contrato se firma / los honorarios se pagan / el asunto se tramita] en el
> Estado de México.

- Deja sólo la conexión que sea cierta. La Primera Sala admite elegir la ley de una entidad cuando hay una conexión real (tesis 1a.
  LXXVII/2017, registro 2014692; es aislada). Si nada del asunto toca el Estado de México, no te confíes de la cláusula.
- El juez competente va en otra cláusula.
- Para cobrar honorarios tienes dos años desde que dejas de prestar el servicio, no cinco (art. 7.475, fracción I).
- Los 72 meses del artículo 10 de la LFPDPPP quedan como regla interna y no van en el Aviso, porque sólo tocan los datos sobre un
  incumplimiento de contrato y la ley no pide informarlos (`docs/CLOUDFLARE.md` › «Bloqueo antes de borrar»).

## Emi, cuando puedas

- **Cédula y universidades.** Dijiste que por ahora no hacen falta (29-dic-2026). Quedan anotadas porque las leyes de profesiones las piden
  cuando un abogado se anuncia: la institución en la Ciudad de México (art. 42 de la Ley Reglamentaria del Artículo 5o. Constitucional), y
  la institución y el número de cédula en el Estado de México (art. 3.36 del Código Administrativo). La cédula de Erika ya está en el sitio.
- **Lo laboral.** Di si la firma atiende también a trabajadores. Hoy el sitio le habla a la empresa, y en la agenda el tema se
  llama «Trabajo, contratos o negocios».
- **Figura de la firma.** El sitio dice «Socio Director» y el correo es `socios@`. Si no hay una sociedad constituida, conviene
  decir quién responde ante el cliente; el Aviso y los Términos ya dicen que es Yohualli Emiliano García Milla.
- **¿La atención es sólo digital?** El sitio no lo afirma. Si es así, se dice.
- **Fotos del equipo** y el colegio o la barra a la que pertenecen, si los hay.
- **El correo público.** Decide si `contacto@millabogados.mx` reemplaza a `socios@millabogados.com`. Necesita el dominio y una
  cuenta de correo contratada, con sus registros en «DNS only». Claude lo cambia en las páginas (enlaces y datos
  estructurados), el Aviso (versión nueva), los Términos, `public/assets/app.js`, `src/worker.js` y `MAIL_TO` y
  `MAIL_REPLY_TO` de `wrangler.jsonc`, todo en el mismo commit. El correo viejo se conserva, porque está en avisos ya
  aceptados.
- **El Box se borra el 24-ene-2027** si sigue dormido. Ahí están los respaldos de las bases, de cuando no había citas reales, y
  las copias locales de los secretos, que en Cloudflare siguen cargados. El sitio y el Panel de MILLA no lo necesitan. Revisa
  si guardas ahí algo de otros proyectos.
- **Copia de respaldo fuera de Cloudflare.** Es opcional mientras no haya citas reales. Necesita una llave tuya y un plazo para
  destruirla (`docs/CLOUDFLARE.md` › «Respaldo y recuperación»). La propuesta es una copia semanal y una llave por trimestre.
- **Avisos de errores.** Crear la automatización de Workers Issues con un destino tuyo (`docs/CLOUDFLARE.md` › «Avisos de
  errores»). Mientras tanto se revisa Issues a diario.
- **Rama del Panel.** La entrada del sitio vive en la rama `claude/intake-sitio-milla` del Panel, no en `main`. Decide si se
  integra. Mientras no, publicar `panel-milla` desde `main` cortaría la conexión con el sitio.
- **Figma (opcional).** El diseño no pasó por Figma, porque crear la cuenta pide comprobar que eres una persona. Todo está en
  `DESIGN.md`. Si lo quieres ahí, crea la cuenta y dile a Claude.
- **Propuesta en Claude Design.** Las mejoras se propusieron por escrito y numeradas. Decide si basta.
- **Cloudflare.** Revisa el aviso de facturación de la cuenta.

## Al final, por decisión de Emi

- **Cal.com**, con la guía paso a paso de `docs/CALCOM.md`.
- **Precio, garantía y casos reales (punto E).** Antes de publicarlos, una advertencia: el Código de Ética de la
  Barra Mexicana, Colegio de Abogados, prohíbe a sus integrantes referirse a tarifas o formas de pago de los
  honorarios (art. 31.10), ofrecer facilidades de pago (art. 33.6), asegurar resultados favorables (art. 31.3) e
  informar la identidad de sus clientes sin su autorización (art. 33.8), además de revelar lo cubierto por el secreto
  profesional (art. 31.1). Obliga a quienes integran el Colegio o aceptan su Junta de Honor (art. 34). Aunque nadie
  de la firma lo integre, el art. 42 de la Ley de Profesiones sujeta la publicidad a la ética del colegio respectivo.
  Por eso la propuesta es que el costo de la asesoría se diga por escrito antes de confirmar la cita, no en la página;
  que no haya garantía de resultado, y que los casos vayan anonimizados y con autorización escrita del cliente.

## Claude, cuando se pueda

- **Al publicar:** marcador de Time Travel, migraciones si falta alguna, `panel-milla` si cambió y después el sitio, con los
  comandos para la nube (`docs/CLOUDFLARE.md`). Antes, contar otra vez los mensajes guardados en la base; el 29-dic-2026 eran 0.
  **No publicar los commits b8ee94e ni 5fd78e4: no arrancan.**
- **`millabogados.com`:** con el «sí» de Emi, seguir «2» de arriba y `docs/CLOUDFLARE.md` › «millabogados.com».
- **Dominio:** cuando `millabogados.mx` esté conectado, comprobar el sitio y seguir los pasos de `docs/CLOUDFLARE.md`. Antes de
  apagar la dirección de `workers.dev`, cambiar la dirección que revisa la tarea programada «Bandeja de MILLA».
- **Correo automático:** cuando exista el dominio, activar un solo proveedor. Hay dos caminos: Cloudflare Email Service, que
  está en beta y pide el dominio en Cloudflare y el plan Workers de pago, o Resend (`docs/CLOUDFLARE.md` › «Correo automático»). En el
  mismo cambio va el Aviso con el proveedor que quede. Si es Resend, la supresión de un folio con correos enviados debe
  recordar que Resend borra su copia a los 30 días (`correosPendientes`, `src/admin.js`), con su prueba.
- **Cal.com:** poner `CAL_EVENT_ERIKA` y `CAL_EVENT_SOCIOS` en cuanto Emi termine los pasos de `docs/CALCOM.md`.
- **Prueba de Workers Issues:** provocar un error con datos ficticios y anotar qué guarda la ocurrencia, en especial si guarda
  la IP (`docs/CLOUDFLARE.md` › «Privacidad de Issues y de los registros»).
- **Conservación en el Panel:** la columna `panel_conservados` necesita una migración nueva.
- **Fuera del sitio:** si se vuelve a usar el Box, decidir si recibe una llave nueva de solo lectura para GitHub. Hoy el sitio
  se trae por HTTPS porque el repositorio es público.
