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

### 2. Crea el correo contacto@millabogados.mx

La página nueva ya está preparada para mostrarlo, y no se publica hasta que reciba correo. Si se publicara antes, los mensajes rebotarían.

1. Entra a `my.ionos.mx` con la cuenta nueva y abre «Menú» › «E-mail» › «Crear nueva dirección de e-mail» › «Mail Basic».
2. Escribe `contacto`, elige `millabogados.mx`, pon una contraseña dos veces y toca «Guardar». No marques extras. Si en lugar de crearlo
   aparece «Pedir», detente, porque eso cobra.
3. Entra al Webmail de IONOS con ese correo. Mándale un mensaje desde tu Gmail y contéstalo.

Para tenerlo en el iPhone, «Configuración» › «Apps» › «Mail» › «Cuentas de Mail» › «Agregar cuenta». Escribe el correo, toca «Siguiente» ›
«Agregar otra cuenta» › «Cuentas de Mail» y elige «IMAP». Entrante `imap.ionos.mx`, saliente `smtp.ionos.mx`; en los dos el usuario es el
correo completo y la contraseña, la del buzón.

### 3. Conecta millabogados.mx

En Cloudflare ya están el dominio, los registros del correo y la página. Falta que IONOS mande el dominio para allá, y eso sólo se hace desde
tu cuenta. **Hazlo antes del 27-ene-2027**, porque Cloudflare borra los dominios que pasan 28 días sin conectarse.

1. En IONOS, «Menú» › «Dominios & SSL», toca los tres puntos junto a `millabogados.mx` y elige «Servidores DNS».
2. Elige «Usar servidores DNS personalizados».
3. En «Servidor DNS 1» escribe `alfred.ns.cloudflare.com` y en «Servidor DNS 2», `zelda.ns.cloudflare.com`. Deja vacíos los otros y toca
   «Guardar».
4. Avísale a Claude que ya quedaron el correo y los servidores. Él publica la página con el correo nuevo y comprueba todo.

Suele tardar unas horas y puede llegar a 72. No borres registros en IONOS. Para regresar, ahí mismo, «Restablecer la configuración».

### 4. Cierra el rastro de millabogados.com

Google ya recibió la solicitud de ocultarlo (30-dic-2026). Dura unos seis meses y se cancela en Search Console › «Retirada de URLs». Eso lo
quita del buscador, no de internet. Quien escriba la dirección todavía ve el sitio viejo, con el formulario que pediste quitar.

1. **Un «sí» para borrar el sitio viejo.** Tu plan de ChatGPT ya no deja administrarlo, y para ese caso OpenAI lo borra si el dueño lo pide a
   su Soporte. No se puede deshacer, así que antes Claude guarda en privado lo que tenga dentro. No contrates Plus todavía; OpenAI no asegura
   que con eso regrese el control.
2. **Cambia las cuentas que usen un correo del dominio anterior** y activa en ellas la verificación en dos pasos.
3. **Cuando `millabogados.mx` abra**, cambia el enlace de Instagram («Editar perfil» › «Enlaces», desde el celular) y el de la página de
   LinkedIn («Editar página») a `https://millabogados.mx`.
4. **Lo demás del dominio anterior** está en la conversación con Claude del 30-dic-2026. No va aquí porque este repositorio es público.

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

El Aviso y los Términos ya dicen que los contratos de la firma se rigen por el Código Civil del Estado de México, como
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
- **Figura de la firma.** El sitio dice «Socio Director». Si no hay una sociedad constituida, conviene
  decir quién responde ante el cliente; el Aviso y los Términos ya dicen que es Yohualli Emiliano García Milla.
- **¿La atención es sólo digital?** El sitio no lo afirma. Si es así, se dice.
- **Fotos del equipo** y el colegio o la barra a la que pertenecen, si los hay.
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
- **`millabogados.mx`:** cuando Emi avise, comprobar que `contacto@millabogados.mx` recibe, publicar este commit y seguir `docs/CLOUDFLARE.md` ›
  «El dominio `millabogados.mx`». Antes de apagar la dirección de `workers.dev`, cambiar la que revisa la tarea programada «Bandeja de MILLA».
- **`millabogados.com`:** con el «sí» de Emi, el orden está en `docs/CLOUDFLARE.md` › «`millabogados.com`, el dominio anterior». Volver a pedir a
  Google que lo oculte en junio de 2027 si el sitio viejo sigue abierto. La ficha de MILLA en la Matriz todavía da el correo anterior.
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
