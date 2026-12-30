# Operación diaria del sitio de MILLA

Para quien atiende las citas de asesoría virtual que se piden en el sitio. La agenda es el único formulario; WhatsApp,
llamada y correo llegan directo a la firma. La parte técnica está en `docs/CLOUDFLARE.md`.

## Quién y cuándo

- **La bandeja se revisa dos veces por día hábil:** una al empezar el día y otra después de las 4:15 de la tarde. El sitio
  cuenta con eso (ver «Qué fechas ofrece el sitio»). Se revisa aunque no llegue el aviso, porque el aviso puede fallar y hoy
  el sitio todavía no manda correos.
- **Aviso al momento.** El Panel de MILLA avisa al teléfono o a la computadora en cuanto entra una cita. Le llega a cada persona
  activa del equipo que lo encendió en su dispositivo (Panel › «Ajustes» › «Activar avisos») y que puede ver las citas: en «Equipo», con
  «Agenda y tareas» y «Todo lo de sus secciones». No dice nombres ni
  asuntos. Es una ayuda y puede perderse, por ejemplo sin batería o sin red. Si en la bandeja aparece una cita de la que no llegó
  aviso, entra a Panel › «Ajustes» › «Avisos de citas nuevas» y toca «Mandar una prueba». Si la prueba no llega, o si esa parte no
  aparece, avísale a Claude: la causa queda 7 días en los registros de `panel-milla`.
- **Aviso de respaldo.** La tarea programada «Bandeja de MILLA» (cuenta de Claude de Emi) cuenta lo pendiente de lunes a
  viernes a las 7:13 y a las 16:13, hora de la Ciudad de México. Si hay algo, avisa al teléfono con el enlace a la
  bandeja. También comprueba que el sitio abra y que la agenda dé horarios. No lee nombres, correos ni lo que contó la persona, y no
  escribe nada. No revisa fines de semana.
- **WhatsApp.** Al terminar, el sitio le ofrece a la persona mandar su folio por WhatsApp. Ese mensaje también avisa, pero no todas
  las personas lo mandan: la lista completa está en la bandeja.
- **Quien atiende es una persona.** Los avisos al momento llegan a los usuarios activos del Panel (decisión de Emi, 29-dic-2026). El de
  respaldo sólo le llega a Emi.
- La tarea se apaga o se cambia en claude.ai/code/routines. Cuando el sitio ya mande correos, deja de hacer falta.

## Qué fechas ofrece el sitio

- **La cita se pide cualquier día del año, a cualquier hora. La videollamada es en día hábil** (decisión de Emi, 29-dic-2026: se cierran los
  días festivos que marca la ley). El sitio dice las dos cosas juntas.
- Días hábiles, de lunes a viernes, a las 9 a. m., 11 a. m., 1 p. m. y 4 p. m., hora de la Ciudad de México. No ofrece los
  días de descanso obligatorio ni nada a más de 29 días.
- **La primera fecha depende de la hora.** Quien pide la cita en día hábil antes de las 4 de la tarde puede elegir desde el
  siguiente día hábil. Quien la pide después de esa hora, en fin de semana o en día de descanso, desde el segundo día hábil.
  Ejemplo: el jueves 31 de diciembre de 2026 a las 5 de la tarde, la primera fecha es el martes 5 de enero de 2027.
- Así, siempre hay por lo menos una revisión entre la solicitud y la cita. Si quien atiende no puede un
  día, otra persona revisa la bandeja.
- Si la firma no va a dar citas un día que no es de descanso obligatorio (por ejemplo, el 24 de diciembre), hay que pedirle a
  Claude que lo cierre en la agenda antes de esa fecha.

## Cada revisión (unos 10 minutos)

1. Entra a `/bandeja`. La primera vez el sistema pide cambiar la contraseña.
2. **Citas, «Por confirmar».** Empieza por la más próxima. Confirma desde `contacto@millabogados.mx` o por WhatsApp, con el
   folio y el enlace de la videollamada, y marca «Confirmada». Si no se puede en ese horario, márcala «No confirmada» y
   propón otro a la persona.
3. **Conflicto de interés.** Antes de confirmar, revisa las personas y empresas que mencionó, porque el sitio le dice a la
   persona que sus datos también se usan para eso.
4. **Costo.** Si la asesoría se va a cobrar, dilo por escrito antes de confirmarla. El sitio no menciona ningún precio.
5. **Citas que ya pasaron.** Márcalas «Realizada» o «No asistió»: desde ese cambio corren los 12 meses para retirar sus
   datos del sitio.
6. **Notas.** Antes de cerrar un folio, copia como nota lo que haga falta conservar de sus correos: cuando se suprime ya no
   admite notas.
7. **Avisos de la bandeja.** Atiende los pendientes manuales (correos que borrar, reservas que quitar) y los folios
   que llevan mucho tiempo abiertos; la bandeja los cuenta arriba.

El sitio tuvo antes un formulario de contacto y ya no recibe mensajes. Si en la base quedó alguno (folio `FOLIO-…`), la
bandeja lo sigue mostrando y se atiende igual: responderlo, marcarlo «Respondido» y, si no era una solicitud real, «No
deseado». El 29 de diciembre de 2026 no había ninguno.

## Reglas al responder

- El primer contacto no crea una relación abogado-cliente: aceptar un asunto es una decisión aparte, con su contrato.
- **Quien llega por WhatsApp, llamada o correo no vio el aviso de la agenda.** En la primera respuesta, antes de pedirle
  detalles, mándale el enlace al Aviso de Privacidad (`/aviso-de-privacidad` en la dirección del sitio). La ley pide
  informarle antes de usar sus datos (arts. 14 y 16, fracción II, de la LFPDPPP).
- **Datos patrimoniales o financieros fuera de la agenda.** La casilla de la agenda ya da ese permiso. Si alguien los manda por
  otro medio, o si hacen falta más, pídele que te responda por escrito que autoriza usarlos para su asunto y guarda esa
  respuesta (art. 7 de la LFPDPPP).
- **El contrato debe decir que lo rige el Código Civil del Estado de México** (decisión de Emi, 29-dic-2026), con la conexión
  real que lo justifica. La cláusula está en `docs/PENDIENTES.md`, paso 8. De eso depende cuánto tiempo hay que guardar los datos
  (ver «Solicitudes de derechos ARCO»).
- No pidas contraseñas ni documentos sensibles por correo o WhatsApp sin acordar antes un medio seguro: el Aviso de
  Privacidad promete indicarle a la persona cuál es.
- Datos de niñas, niños o adolescentes: sólo edad o iniciales.
- No prometas resultados ni plazos que no dependen de la firma.

## Si alguien manda datos sensibles

El Aviso promete no usarlos sin un consentimiento por escrito y firmado (arts. 2, fracción VI, y 8 de la LFPDPPP).
Datos sensibles son, entre otros, los de salud, origen étnico, creencias, opiniones políticas o vida sexual.

1. No los copies a otro lado ni los reenvíes.
2. Si el asunto los necesita, pide a la persona su consentimiento por escrito, con firma autógrafa o electrónica, y
   guárdalo en el Panel con el asunto.
3. Si no lo da, o si no hacen falta, retira esos datos: pide a la cuenta titular «Suprimir datos» en el folio, con el
   motivo real. Se retira el folio completo, queda bloqueado 5 años y después se borra: dile a la persona esa fecha, que
   está en la ficha. Antes, anota aparte el nombre y el contacto para seguir el asunto sin esos datos, con una cita nueva o
   por correo. Borra también el correo donde vengan.

## Solicitudes de derechos ARCO

- Llegan a `contacto@millabogados.mx` o por cualquier canal de la firma. Antes de actuar, comprueba la identidad de quien pide.
- Plazos del Aviso: respuesta en veinte días hábiles y, si procede, cumplimiento dentro de los quince días hábiles
  siguientes, ampliables una vez por un periodo igual cuando el caso lo justifique.
- La cancelación se hace con «Suprimir datos» en el folio (sólo la cuenta titular), que también la pide al Panel. Los datos
  dejan de verse en ese momento, quedan bloqueados 5 años y después se borran solos.
- **En la respuesta, dile hasta qué fecha quedan bloqueados sus datos** (art. 107 del Reglamento de la LFPDPPP). La fecha está
  en la ficha del folio, en «Bloqueo».
- En el Panel, lo que llegó del sitio se vacía. Si el equipo editó un registro, no se vacía: queda bloqueado 5 años en la
  papelera.
- Antes de suprimir, revisa los correos del folio. Lo que haga falta para responder por el tratamiento, cópialo como nota
  del folio en la bandeja: se bloquea con lo demás. Después bórralos.
- La solicitud y tu respuesta se guardan aparte, sólo con acceso de la cuenta titular, hasta la fecha en que termina el
  bloqueo. Son la prueba de que se atendió.
- Si la persona no tiene folio (llamó o escribió por WhatsApp), borra su registro en el Panel con el motivo «Bloqueo por
  solicitud ARCO del» y la fecha. Queda igual de bloqueado.
- **Si hubo un contrato con la persona, el bloqueo puede durar más,** hasta que prescriban las acciones de ese contrato. El
  plazo cuenta desde que la obligación pudo exigirse y depende del código civil que rige el contrato:
  - Estado de México, que es el que rige los contratos de la firma (decisión de Emi, 29-dic-2026): cinco años por regla general
    (art. 7.474 del Código Civil del Estado de México).
  - Ciudad de México: diez años por regla general (art. 1159 del Código Civil para el Distrito Federal). Se usa si el contrato lo dice,
    si no dice qué ley lo rige o si nada del asunto toca el Estado de México, porque entonces la elección es discutible.

  Hay acciones con plazos más cortos, como el cobro de honorarios, que prescribe en dos años en las dos entidades (arts.
  1161, fracción I, y 7.475, fracción I), pero manda el plazo más largo que aplique. La copia del sitio se borra en la fecha
  de la ficha: si el plazo del contrato termina después, antes de responder pide que se alargue (`docs/CLOUDFLARE.md` ›
  «Bloqueo antes de borrar») y dile a la persona la fecha nueva. Si el asunto trae un incumplimiento de contrato, consulta
  antes con Emi: el art. 10 de la LFPDPPP manda eliminar los datos sobre ese incumplimiento a los 72 meses de que ocurrió.
- Si en el Panel ese registro tiene documentos, no se vacía solo: después de revisarlo, bórralo allá con el motivo
  «Bloqueo» y el folio. En la papelera queda bloqueado 5 años, sólo lo ve la cuenta titular y ahí dice la fecha. Cuando
  se cumpla, la bandeja te recuerda usar «Suprimir datos».
- Antes de suprimir, anota fuera del folio el medio de contacto que dio la persona. Avísale que sus datos se cancelaron
  (art. 24 de la LFPDPPP) cuando no queden tareas a mano y el folio diga «Borrado también en el Panel», o cuando no
  muestre «Supresión en el Panel» porque nunca llegó allá. Si dice «Borrado en el Panel, salvo…» y esa revisión ya se
  atendió, dile también qué pasó con eso: si se conserva, qué datos y por qué (art. 25); si se mandó a la papelera, hasta qué
  fecha queda bloqueado. Después borra ese contacto.
  La rectificación y lo que queda a mano están en `docs/CLOUDFLARE.md` › «Bandeja privada».

## Panel de MILLA

Cada cita llega sola al Panel: un prospecto en Clientes y la reunión en Agenda, por confirmar.

La bandeja es para el primer contacto; el seguimiento de un asunto aceptado se lleva en el Panel. Lo que cambias en la
bandeja pasa solo al Panel: una cita confirmada o cancelada cambia el título de su reunión. Al revés no: si cancelas la
reunión en el Panel, marca también la cita en la bandeja. Si el Panel no tomó un cambio, la bandeja lo dice y casi siempre lo
repite cada hora; si te pide cambiarlo también allá, hazlo a mano en el Panel.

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
