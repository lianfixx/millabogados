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
   «Confirmada». Si no se puede en ese horario, márcala «No confirmada» y propón otro a la persona. Después de la
   videollamada, márcala «Realizada» o «No asistió»: desde ese cambio corren los 12 meses para borrar sus datos en el sitio.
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

## Si alguien manda datos sensibles

El Aviso promete no usarlos sin un consentimiento por escrito y firmado (arts. 2, fracción VI, y 8 de la LFPDPPP).
Datos sensibles son, entre otros, los de salud, origen étnico, creencias, opiniones políticas o vida sexual.

1. No los copies a otro lado ni los reenvíes.
2. Si el asunto los necesita, pide a la persona su consentimiento por escrito, con firma autógrafa o electrónica, y
   guárdalo en el Panel con el asunto.
3. Si no lo da, o si no hacen falta, borra esos datos: pide a la cuenta titular «Suprimir datos» en el folio, con el
   motivo real. Se borra el folio completo: antes, anota aparte el nombre y el contacto para seguir el asunto con un
   mensaje nuevo que no los incluya. Borra también el correo donde vengan.

## Solicitudes de derechos ARCO

- Llegan a `socios@millabogados.com` o por cualquier canal de la firma. Antes de actuar, comprueba la identidad de quien pide.
- Plazos del Aviso: respuesta en veinte días hábiles y, si procede, cumplimiento dentro de los quince días hábiles
  siguientes, ampliables una vez por un periodo igual cuando el caso lo justifique.
- La cancelación se hace con «Suprimir datos» en el folio (sólo la cuenta titular), que también la pide al Panel.
- Antes de suprimir, anota fuera del folio el medio de contacto que dio la persona. Avísale que sus datos se cancelaron
  (art. 24 de la LFPDPPP) cuando no queden tareas a mano y el folio diga «Borrado también en el Panel», o cuando no
  muestre «Supresión en el Panel» porque nunca llegó allá. Si dice «Borrado en el Panel, salvo…» y esa revisión ya se
  atendió, dile también qué datos se conservan y por qué (art. 25). Después borra ese contacto.
  La rectificación y lo que queda a mano están en `docs/CLOUDFLARE.md` › «Bandeja privada».

## Panel de MILLA

Cada folio llega solo, y allá se ve según lo que pidió la persona:

- **Consulta inicial o propuesta de alianza:** un prospecto en Clientes y una tarea «Responder».
- **Sugerencia o seguimiento:** sólo la tarea, con los datos de contacto.
- **Cita:** un prospecto en Clientes y la reunión en Agenda, por confirmar.

La bandeja es para el primer contacto; el seguimiento de un asunto aceptado se lleva en el Panel. Lo que cambias en la
bandeja pasa solo al Panel: una cita confirmada o cancelada cambia el título de su reunión, y un mensaje «En revisión»
o «Respondido» mueve su tarea a «En curso» o «Por revisar». Al revés no: si cancelas la reunión en el
Panel, marca también la cita en la bandeja. Si el Panel no tomó un cambio, la bandeja lo dice y casi siempre lo repite cada
hora; si te pide cambiarlo también allá, hazlo a mano en el Panel.

**Para cambiar una cita de fecha** no muevas la reunión en el Panel: la bandeja no cambia fecha ni hora, y el sitio seguiría
ofreciendo el horario nuevo a otra persona. Pide a la persona que solicite en el sitio el horario nuevo, confirma ese folio
y marca el anterior «Cancelada», para que su horario quede libre. Si su correo ya tiene dos citas vigentes, cancela primero
la anterior.

## Errores y respaldo

- Si algo falla, los visitantes ven un mensaje que los manda a WhatsApp o al correo, y el error queda en Workers Issues.
  Mientras no haya un aviso automático, revisa Issues al revisar la bandeja.
- La base se puede regresar a cualquier minuto de los últimos 30 días, pero no se restaura sola. Si falta información,
  avisa a Emi ese mismo día: restaurar reemplaza toda la base y necesita su autorización. Una copia aparte sólo se guarda cifrada
  (`docs/CLOUDFLARE.md` › «Respaldo y recuperación»).
