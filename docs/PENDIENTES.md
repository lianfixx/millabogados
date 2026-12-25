# Pendientes del sitio de MILLA

Estado al 25-dic-2026. Lo que falta para operar con datos reales y quién lo hace. Se actualiza en cada cambio.

## Emi, antes de recibir consultas reales

0. **Saldo del Box.** El Box se quedó sin saldo el 25-dic y desde una sesión en la nube no se pueden subir los
   archivos del sitio. La versión nueva (Aviso 4.4, Términos 1.3 y todo lo de la auditoría) está en GitHub y la
   migración 0006 ya está aplicada; falta publicarla. Recargar el Box tiene costo y lo decides tú; con saldo, Claude
   publica y comprueba en producción.
1. **Domicilio para recibir notificaciones.** El aviso de privacidad debe decir la identidad y el domicilio del
   responsable (art. 15, fracción I, LFPDPPP). Omitirlo es infracción (art. 58, fracción V), con multa de 100 a
   160,000 UMA (art. 59, fracción II). Basta un domicilio donde se reciban notificaciones; no tiene que ser una
   oficina abierta al público. Hoy el Aviso dice que se publicará en cuanto quede habilitado.
2. **Prueba desde tu teléfono.** Un mensaje del Buzón y una cita, con tu correo real y un texto que empiece con
   «PRUEBA». Comprueba la verificación de Cloudflare en un navegador de verdad, que un agente no puede pasar. Después,
   suprímelos desde la bandeja.
3. **Bandeja.** Volver a entrar a `/bandeja`, cambiar la contraseña si lo pide y borrar los correos con los accesos
   iniciales una vez cambiada.
4. **Quién revisa la bandeja cada día** (`docs/OPERACION.md`).
5. **Revisar el Aviso 4.4 y los Términos 1.3**, listos para publicarse (en línea siguen el 4.3 y el 1.2).

## Emi, cuando pueda

- **Datos de la firma para el sitio:** universidad donde se obtuvo cada título (el art. 42 de la Ley de Profesiones
  obliga a decirla al anunciarse), cédulas, colegio o barra al que pertenecen, y fotos del equipo. Sin estos datos el
  sitio no los inventa.
- **Correo automático (Resend):** dar de alta `avisos.millabogados.com` en Resend y sus registros en IONOS; después
  Claude configura el remitente y publica (`docs/CLOUDFLARE.md` › «Correo (Resend)»).
- **Dominio:** comprar `millabogados.mx`; después se conecta con los pasos de `docs/CLOUDFLARE.md`, incluidos `www`,
  la redirección de `millabogados.com` sin tocar el correo y la baja del sitio de ChatGPT Sites.
- **Avisos de errores:** crear la automatización de Workers Issues con un destino tuyo; mientras tanto, revisar Issues a diario.
- **Panel de MILLA:** activar el segundo factor de la cuenta titular.
- **Cloudflare:** revisar el aviso de facturación de la cuenta.

## Al final, por decisión de Emi

- **Cal.com:** con la guía paso a paso de `docs/CALCOM.md`.
- **Precio, garantía y casos reales (punto E).** Antes de publicarlos, una advertencia: el Código de Ética de la
  Barra Mexicana, Colegio de Abogados, prohíbe a sus integrantes referirse a tarifas o formas de pago de los
  honorarios (art. 31.10), ofrecer facilidades de pago (art. 33.6), asegurar resultados favorables (art. 31.3) e
  informar la identidad de sus clientes sin su autorización (art. 33.8), además de revelar lo cubierto por el secreto
  profesional (art. 31.1). Obliga a quienes integran el Colegio o aceptan su Junta de Honor (art. 34). Aunque nadie
  de la firma lo integre, el art. 42 de la Ley de Profesiones sujeta la publicidad a la ética del colegio respectivo.
  Por eso: un «desde» o un precio sólo de la primera revisión, ninguna garantía de resultado y casos sólo anonimizados
  y con autorización escrita del cliente.

## Claude, cuando se pueda

- **Publicar** la versión nueva desde el Box: traer la rama por HTTPS (el repositorio es público), comprobar que el
  commit coincide con el de GitHub, `npm ci && npm test`, respaldo y `wrangler deploy` (la 0006 ya está aplicada), y
  comprobar en producción.
- **Correo:** poner `MAIL_FROM` en cuanto Resend verifique el dominio de envío.
- **Cal.com:** poner los `CAL_EVENT_*` en cuanto Emi termine los pasos de `docs/CALCOM.md`.
- **Dominio:** cuando `millabogados.mx` exista, agregarlo al widget de Turnstile y seguir los pasos de `docs/CLOUDFLARE.md`.
- **Conservación en el Panel:** la columna `panel_conservados` necesita una migración nueva.

## Fuera del sitio

- Si el Box recibe una llave nueva de solo lectura para GitHub (hoy el sitio se trae por HTTPS porque el repositorio es público).
