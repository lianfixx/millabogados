# Pendientes del sitio de MILLA

Estado al 25-dic-2026. Lo que falta para operar con datos reales y quién lo hace. Se actualiza en cada cambio.

## Emi, antes de recibir consultas reales

0. **Publicar la versión nueva.** El Box se quedó sin saldo el 25-dic y desde una sesión en la nube no se pueden subir
   los archivos del sitio. La versión nueva (Aviso 4.4, Términos 1.3 y todo lo de la auditoría) está en GitHub, junto
   con la parte del Panel de MILLA que recibe el estado de los folios, y la base ya está preparada (migración 0007). Dos
   vías:
   - **Sin costo, la recomendada:** conectar una vez los dos Workers con GitHub desde el panel de Cloudflare
     (`docs/CLOUDFLARE.md` › «Publicar con cada push»). Después, cada cambio probado se publica solo.
   - Recargar el Box, que tiene costo.

   **El Box, además, se borra el 24-ene-2027** si sigue dormido. Ahí están los respaldos de las bases, de
   cuando no había consultas reales, y las copias locales de los secretos, que en Cloudflare siguen cargados. Para el
   sitio y el Panel de MILLA no hace falta rescatarlo; revisa si guardas ahí algo de otros proyectos.
1. **Domicilio para recibir notificaciones.** El aviso de privacidad debe decir la identidad y el domicilio del
   responsable (art. 15, fracción I, LFPDPPP). Omitirlo es infracción (art. 58, fracción V), con multa de 100 a
   160,000 UMA (art. 59, fracción II). Basta un domicilio donde se reciban notificaciones; no tiene que ser una
   oficina abierta al público. Hoy el Aviso dice que se publicará en cuanto quede habilitado. Cuando lo des, va en cuatro
   lugares y en el mismo commit: el Aviso (sección 01), el aviso simplificado del Buzón (`public/index.html`), el de la
   agenda (`public/assets/app.js`) y los Términos (sección de contacto).
2. **Prueba desde tu teléfono.** Un mensaje del Buzón y una cita, con tu correo real y un texto que empiece con
   «PRUEBA». Comprueba la verificación de Cloudflare en un navegador de verdad, que un agente no puede pasar. Después,
   suprímelos desde la bandeja.
3. **Bandeja.** Volver a entrar a `/bandeja`, cambiar la contraseña si lo pide y borrar los correos con los accesos
   iniciales una vez cambiada.
4. **Quién revisa la bandeja cada día** (`docs/OPERACION.md`).
5. **Revisar el Aviso 4.4 y los Términos 1.3**, listos para publicarse (en línea siguen el 4.3 y el 1.2).
6. **Cancelación de datos: ¿lleva un periodo de bloqueo antes de borrar?** Los artículos 10 y 24 de la LFPDPPP lo
   prevén («previo bloqueo, en su caso»). Hoy el sitio borra de inmediato y el Aviso, sección 06, lo dice. Es un criterio
   jurídico tuyo; si decides que sí, Claude cambia el sitio y el Aviso.

## Emi, cuando pueda

- **Datos de la firma para el sitio:** institución que expidió cada título (el art. 42 de la Ley de Profesiones obliga
  a decirla al anunciarse), cédulas, colegio o barra al que pertenecen, y fotos del equipo. Sin estos datos el sitio no
  los inventa.
- **Figura de la firma.** El sitio dice «Socio Director» y el correo es `socios@`. Si no hay una sociedad constituida,
  conviene decir quién responde ante el cliente; el Aviso y los Términos ya dicen que es Yohualli Emiliano García Milla.
- **¿La atención es sólo digital?** El sitio ya no lo afirma en el Aviso ni en los Términos. Si es así, se dice.
- **Servicios laborales:** qué asuntos lleva de verdad la firma en esa materia, para describirlos con precisión.
- **Frases que suenan a plantilla.** Son de la versión original y no se cambian sin tu visto bueno. Propuesta:
  - «Una firma cercana por diseño.» → «Tratas directamente con quien lleva tu asunto.»
  - «Compliance y auditorías jurídicas» → «Revisión de cumplimiento legal».
  - «Holding y continuidad empresarial» → «Control entre varias empresas y sucesión».
  - «Definición de vehículos, reglas esenciales, poderes y bases documentales…» → «Te ayudamos a elegir el tipo de
    sociedad, a redactar sus reglas esenciales y a otorgar los poderes, para que la empresa empiece en orden.»
  - «Instrumentos comprensibles para distribuir obligaciones…» → «Redactamos contratos claros: quién hace qué, qué riesgo
    asume cada parte y cómo se termina la relación.»
  - «Mapeo de obligaciones, revisión documental…» → «Revisamos qué obligaciones tiene la empresa y qué documentos le
    faltan, y proponemos cómo regularizarla empezando por lo más riesgoso.»
- **Copia de respaldo fuera de Cloudflare:** opcional mientras no haya consultas reales. Necesita una llave tuya y un plazo
  para destruirla (`docs/CLOUDFLARE.md` › «Respaldo y recuperación»). Propuesta: una copia semanal y una llave por trimestre.
- **Correo automático (Resend):** dar de alta `avisos.millabogados.com` en Resend y sus registros en IONOS; después
  Claude configura el remitente y publica (`docs/CLOUDFLARE.md` › «Correo (Resend)»).
- **Dominio:** comprar `millabogados.mx`; después se conecta con los pasos de `docs/CLOUDFLARE.md`, incluidos `www`,
  la redirección de `millabogados.com` sin tocar el correo y la baja del sitio de ChatGPT Sites.
- **`contacto@millabogados.mx`:** decidir si reemplaza a `socios@millabogados.com` como correo público. Necesita el
  dominio y un buzón contratado, con sus registros de correo en «DNS only». Al cambiarlo, Claude lo actualiza en las
  páginas (enlaces y datos estructurados), el Aviso (versión nueva), los Términos, `public/assets/app.js`,
  `src/worker.js` y `MAIL_TO` y `MAIL_REPLY_TO` de `wrangler.jsonc`, todo en el mismo commit. El correo viejo se
  conserva: ya está en avisos aceptados.
- **Avisos de errores:** crear la automatización de Workers Issues con un destino tuyo; mientras tanto, revisar Issues a diario.
- **Panel de MILLA:** cambiar la contraseña inicial y activar el segundo factor de la cuenta titular.
- **Rama del Panel.** La entrada del sitio vive en la rama `claude/intake-sitio-milla` del Panel, no en `main`. Decidir
  si se integra: mientras no, publicar `panel-milla` desde `main` cortaría la conexión con el sitio.
- **Propuesta en Claude Design:** las mejoras se propusieron por escrito y numeradas. Decidir si basta.
- **Cloudflare:** revisar el aviso de facturación de la cuenta.

## Al final, por decisión de Emi

- **Cal.com:** con la guía paso a paso de `docs/CALCOM.md`.
- **Precio, garantía y casos reales (punto E).** Antes de publicarlos, una advertencia: el Código de Ética de la
  Barra Mexicana, Colegio de Abogados, prohíbe a sus integrantes referirse a tarifas o formas de pago de los
  honorarios (art. 31.10), ofrecer facilidades de pago (art. 33.6), asegurar resultados favorables (art. 31.3) e
  informar la identidad de sus clientes sin su autorización (art. 33.8), además de revelar lo cubierto por el secreto
  profesional (art. 31.1). Obliga a quienes integran el Colegio o aceptan su Junta de Honor (art. 34). Aunque nadie
  de la firma lo integre, el art. 42 de la Ley de Profesiones sujeta la publicidad a la ética del colegio respectivo.
  Por eso la propuesta es: el costo de la primera consulta se dice por correo antes de confirmar la cita, no en la
  página; ninguna garantía de resultado; y casos sólo anonimizados y con autorización escrita del cliente.

## Claude, cuando se pueda

- **Publicar**, en este orden: `panel-milla` desde `claude/intake-sitio-milla` (trae la ruta
  `/api/intake/estado`) y después el sitio desde el último commit de `claude/gallant-knuth-m2wp1y`. **No publicar los
  commits b8ee94e ni 5fd78e4: no arrancan.** Con Workers Builds basta un push después de conectar. Desde el Box, para el
  sitio: traer la rama por HTTPS, comprobar que el commit coincide con el de GitHub, `npm ci && npm test && npm run check`,
  marcador de Time Travel, migraciones si falta alguna y `wrangler deploy`.
- **Prueba de Workers Issues:** después de publicar, provocar un error con datos ficticios y anotar qué guarda la
  ocurrencia, en especial si guarda la IP (`docs/CLOUDFLARE.md` › «Privacidad de Issues y de los registros»).
- **Correo:** poner `MAIL_FROM` en cuanto Resend verifique el dominio de envío y, en el mismo cambio, que la supresión de
  un folio con correos enviados recuerde que Resend borra su copia a los 30 días y que, si hace falta antes, se pide a su
  soporte con el identificador del correo (`correosPendientes`, `src/admin.js`), con su prueba.
- **Cal.com:** poner `CAL_EVENT_ERIKA` y `CAL_EVENT_SOCIOS` en cuanto Emi termine los pasos de `docs/CALCOM.md`.
- **Dominio:** cuando `millabogados.mx` exista, agregarlo al widget de Turnstile y seguir los pasos de `docs/CLOUDFLARE.md`.
- **Conservación en el Panel:** la columna `panel_conservados` necesita una migración nueva.

## Fuera del sitio

- Si el Box recibe una llave nueva de solo lectura para GitHub (hoy el sitio se trae por HTTPS porque el repositorio es público).
