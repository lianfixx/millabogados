# Operación diaria del sitio de MILLA

Para quien atiende las consultas y las citas que llegan por el sitio. La parte técnica está en `docs/CLOUDFLARE.md`.

## Quién y cuándo

- **Pendiente de Emi:** decidir quién revisa la bandeja cada día.
- **Propuesta:** revisarla dos veces por día hábil, en la mañana y en la tarde. Mientras no esté activo el correo
  automático (Resend), la bandeja es el único aviso de que llegó algo: sin revisión diaria, una consulta puede
  quedarse sin respuesta y un horario apartado sin confirmar.

## Cada revisión (unos 10 minutos)

1. Entra a `/bandeja`. La primera vez el sistema pide cambiar la contraseña.
2. **Buzón, «Nuevo».** Lee el folio, pásalo a «En revisión» y responde desde `socios@millabogados.com` citando el folio.
   Al responder, márcalo «Respondido». Lo que no es una consulta real va a «No deseado».
3. **Citas, «Por confirmar».** Confirma por correo o por WhatsApp con el enlace de la videollamada y marca
   «Confirmada». Si no se puede en ese horario, márcala «No confirmada» y propón otro a la persona.
4. **Conflicto de interés.** Antes de aceptar un asunto, revisa las «Personas o empresas relacionadas» del folio.
   El sitio le dice a la persona que para eso las pedimos.
5. **Avisos de la bandeja.** Atiende los pendientes manuales (correos que borrar, reservas que quitar) y los folios
   que llevan mucho tiempo abiertos; la bandeja los cuenta arriba.

## Reglas al responder

- El primer contacto no crea una relación abogado-cliente: aceptar un asunto es una decisión aparte, con su contrato.
- No pidas contraseñas ni documentos sensibles por correo o WhatsApp sin acordar antes un canal seguro: el sitio
  promete que primero se confirma el canal y los documentos necesarios.
- Datos de niñas, niños o adolescentes: sólo edad o iniciales.
- No prometas resultados ni plazos que no dependen de la firma.

## Solicitudes de derechos ARCO

- Llegan a `socios@millabogados.com` o por cualquier canal de la firma. Antes de actuar, comprueba la identidad de quien pide.
- Plazos del Aviso: respuesta en veinte días hábiles y, si procede, cumplimiento dentro de los quince días hábiles
  siguientes, ampliables una vez por un periodo igual cuando el caso lo justifique.
- La cancelación se hace con «Suprimir datos» en el folio (sólo la cuenta titular), que también la pide al Panel.
  La rectificación y lo que queda a mano están en `docs/CLOUDFLARE.md` › «Bandeja privada».

## Panel de MILLA

Cada folio llega al Panel de MILLA como prospecto con una tarea. La bandeja es para el primer contacto; el
seguimiento de un asunto aceptado se lleva en el Panel.

## Errores y respaldo

- Si algo falla, los visitantes ven un mensaje que los manda a WhatsApp o al correo, y el error queda en Workers Issues.
  Mientras no haya un aviso automático, revisa Issues al revisar la bandeja.
- Respaldo semanal de la base desde el Box (`docs/CLOUDFLARE.md` › «Respaldo y recuperación»).
