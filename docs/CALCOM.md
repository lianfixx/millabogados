# Conectar Cal.com, paso a paso

Por decisión de Emi (30-nov-2026) Cal.com se conecta **al final**. Mientras tanto la agenda funciona sola: guarda la
solicitud con folio, aparta el horario para que nadie más lo tome y la firma confirma a mano desde la bandeja.
Revisado contra la documentación de Cal.com el 25-dic-2026.

## Qué cambia al conectarlo

- El sitio pregunta a Cal.com qué horarios están libres. Sigue ofreciendo sólo 09:00, 11:00, 13:00 y 16:00 (Ciudad de
  México), de lunes a viernes y sin días de descanso obligatorio. La primera fecha es el siguiente día hábil si se pide
  antes de las 16:00, o el segundo si es más tarde, y la última es a 29 días. Cal.com dice cuáles de esos
  están libres según los calendarios conectados.
- Cada solicitud crea la reserva en Cal.com, que queda por confirmar. Al confirmarla allá, Cal.com manda la
  invitación con el enlace de la videollamada.
- Si Cal.com no responde en 8 segundos, la solicitud se guarda igual en modo local y la bandeja pide revisar el
  calendario antes de confirmar.
- Una supresión ARCO cancela la reserva en Cal.com. Borrarla del todo queda como pendiente manual en la bandeja,
  porque la API de Cal.com sólo cancela y la reserva cancelada conserva nombre y correo.

## Decisión: una sola cuenta de Cal.com para la firma

El sitio usa una sola clave (`CAL_API_KEY`), así que las agendas viven en una cuenta de la firma creada con
`socios@millabogados.com`. Así la clave, las reservas y los avisos de Cal.com quedan en un correo de la firma.

## Lo que hace Emi

1. **Crear la cuenta** en cal.com con `socios@millabogados.com` y activar el segundo factor.
2. **Conectar los calendarios** de quien atiende (Google, Outlook o iCloud) en la sección de calendarios de la
   configuración, para que Cal.com no ofrezca horarios en los que ya hay algo.
3. **Crear los tipos de evento** (Event Types › New), uno por agenda:
   - «Videollamada · Abogada Titular»
   - «Videollamada · Socio Director»
   - «Videollamada · Coordinación conjunta» (ver «Coordinación conjunta» abajo)

   En cada uno: duración de 60 minutos; ubicación Cal Video o Google Meet; disponibilidad de lunes a viernes de 09:00
   a 17:00 con zona horaria America/Mexico_City; **requiere confirmación** activado; aviso mínimo de 12 horas (el sitio ya
   aplica la regla de las 16:00) y reservas hasta 29 días. Con 60 minutos y ese horario, Cal.com ofrece inicios a cada hora, entre ellos los cuatro que usa el sitio.
4. **Copiar el número de cada tipo de evento.** Al abrir el evento para editarlo, es el número de la dirección
   (`…/event-types/123`). Esos números no son secretos: se le pueden pasar a Claude por el chat.
5. **Crear la clave.** Según la documentación de Cal.com, las claves están en Settings › Security. Ponle vencimiento
   de un año: Cal.com avisa por correo 7 días y 1 día antes de que venza. La clave se ve una sola vez.
6. **Guardar la clave en Cloudflare**, sin pasarla por el chat ni por otro lado: Workers & Pages › `millabogados` ›
   Settings › Variables and Secrets › Add, tipo **Secret**, nombre `CAL_API_KEY`, y Deploy.
7. **Avisar a Claude** con los números de los tipos de evento.

## Lo que hace Claude

8. Pone los números en `CAL_EVENT_ERIKA` y `CAL_EVENT_SOCIOS` de `wrangler.jsonc` (`CAL_EVENT_AMBOS` se queda vacío hasta
   resolver «Coordinación conjunta»), corre las
   pruebas y publica como indica `docs/CLOUDFLARE.md` (publicar después no borra el secreto).
9. Comprueba que `GET /api/advisory` responde con `"source": "calendar"` en cada agenda configurada.

## Prueba (Emi, desde su teléfono)

10. Pide una cita en el sitio con un correo suyo real y un contexto que empiece con «PRUEBA».
11. La reserva debe aparecer por confirmar en Cal.com, y el folio en la bandeja con «Reserva creada; confírmala en Cal.com».
12. Confirma la reserva en Cal.com y revisa que llegue la invitación con el enlace.
13. Suprime el folio de prueba desde la bandeja: la reserva se cancela en Cal.com. Después bórrala allá y marca el
    pendiente como atendido.

## Antes de activarlo

- **Privacidad.** La sección 04 del Aviso ya nombra a Cal.com «cuando se active». Antes de conectarlo, revisar en la
  política de Cal.com dónde guarda los datos y, si cambia algo de lo que dice el Aviso, publicar una versión nueva.
- **Las citas entran por el sitio.** No compartas la página pública de Cal.com: en el sitio están el aviso de
  privacidad, las casillas de consentimiento y la verificación contra programas automatizados.
- **Coordinación conjunta.** Para que esa agenda respete los calendarios de las dos personas, los dos calendarios
  deben estar conectados a la cuenta o hace falta un equipo de Cal.com con evento colectivo. Antes de crear un equipo,
  revisar en cal.com/pricing si tiene costo: contratar es decisión de Emi. Mientras tanto, `CAL_EVENT_AMBOS` se deja
  vacío y esa agenda sigue en modo local.
- **Versiones de la API.** La documentación de Cal.com exige `cal-api-version` 2024-09-04 para consultar horarios y
  2026-02-25 para crear y cancelar reservas; la de reservas está en `src/constantes.js` y la de
  horarios en `src/worker.js`, las dos con pruebas. Si Cal.com cambia de versión,
  la cita de prueba lo muestra antes de que llegue una real.
