// MILLA ABOGADOS · Worker de Cloudflare.
// Sirve el sitio estático de ./public y atiende /api/*: agenda de asesoría virtual (con Cal.com si está configurado),
// configuración pública y bandeja privada. Entrega cada folio al Panel de MILLA por Service Binding (si están el binding
// PANEL y el secreto MILLA_INTAKE_SECRET). El Buzón Jurídico se retiró: /api/contact responde 410, pero la tabla
// contact_messages y todo lo que aquí dice «buzon» se conservan para los mensajes que ya estén guardados.
// Variables y secretos: ver docs/CLOUDFLARE.md. Ningún secreto vive en el repositorio.

import {
  handleAdmin, AdminError, cleanup, resultadoSupresionPanel, pendienteConservados, esTareaConservados, auditarSistema,
  leerTexto, MOTIVO_PANEL, revisionPlazoPanel,
  PANEL_PENDING, CITA_VIGENTE, BUZON_VIGENTE, citaCerrada, buzonCerrado, panelAlcanzado, panelStatusTrasIntento,
} from './admin.js';
import { AVISO_VERSION, CAL_BOOKINGS_VERSION } from './constantes.js';

const TZ = 'America/Mexico_City';
// México no aplica horario de verano desde 2022: Ciudad de México es UTC-6 todo el año.
const MX_OFFSET = '-06:00';
export const SLOTS = ['09:00', '11:00', '13:00', '16:00'];
export const RECIPIENTS = {
  erika: 'Abogada Titular',
  socios: 'Socio Director',
  ambos: 'Coordinación conjunta',
};
export const TOPICS = {
  erika: ['Corporativo', 'Civil y Familiar', 'Laboral y Mercantil', 'Fiscal', 'Amparo', 'Otra / Por identificar'],
  socios: ['Alianzas estratégicas', 'Alta Dirección y gobierno', 'Desarrollo corporativo', 'Expansión y crecimiento', 'Vinculación empresarial e institucional', 'Proyecto conjunto / Por definir'],
  ambos: ['Estrategia jurídica y directiva', 'Estructuración de proyecto empresarial', 'Prevención integral de riesgos', 'Alianza profesional', 'Otra / Por identificar'],
};

// Agendas que se pueden pedir desde el sitio. «ambos» queda en las listas de arriba sólo para leer folios anteriores:
// ocupaba las dos agendas a la vez y la página ya no la ofrece.
const AGENDAS_DEL_SITIO = ['erika', 'socios'];

const MAX_BODY = 32 * 1024;
const RATE_LIMIT_PER_HOUR = 5;
// Citas nuevas por hora sumando todas las conexiones, muy por encima de lo normal en la firma. Frena a quien quiera
// apartar toda la agenda con varias conexiones y da tiempo de verlo; no lo impide.
const CITAS_POR_HORA = 12;
const BOOKING_WINDOW_DAYS = 29;
// Hora de la Ciudad de México hasta la que una solicitud alcanza a verse para el siguiente día hábil (bookingWindow).
const HORA_DE_CORTE = 16;
// Citas vigentes (por confirmar o confirmadas, de hoy en adelante) que puede tener un mismo correo.
const MAX_CITAS_VIGENTES = 2;

// `code` (opcional) viaja en la respuesta para que la página sepa qué hacer sin leer el texto del error. Hoy hay dos y los
// dos significan «vuelve al paso de la fecha»: 'slot_taken' (el horario se ocupó) y 'slot_invalid' (la fecha o la hora no
// es válida, es día de descanso o quedó fuera de la ventana).
class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

// ---------- Utilidades ----------
const json = (status, data, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
});

const cleanText = (value, max) => {
  if (value == null) return '';
  if (typeof value !== 'string') throw new HttpError(400, 'Formato de datos inválido.');
  // Sin caracteres de control (salvo saltos de línea y tabuladores en textos largos).
  const text = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text.length > max) throw new HttpError(400, 'Uno de los campos es demasiado largo.');
  return text;
};
const oneLine = (value, max) => cleanText(value, max).replace(/\s+/g, ' ');

// '2026-12-28' → 'lunes 28 de diciembre de 2026'.
const fechaLarga = (isoDate) => new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  .format(new Date(`${isoDate}T12:00:00Z`)).replace(',', '');
// '13:00' → '1 p. m.'. Sólo para el texto que lee una persona: en la base y entre sistemas la hora sigue como HH:MM.
const horaTexto = (time) => {
  const [h, m] = time.split(':');
  return `${Number(h) % 12 || 12}${m === '00' ? '' : `:${m}`} ${Number(h) < 12 ? 'a' : 'p'}. m.`;
};

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]{2,}$/;
const PHONE_RE = /^[+()\d\s.-]{7,40}$/;

function mxToday(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const addDays = (isoDate, days) => {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
// Una fecha que no existe («2026-13-45») no lanza error: no es una fecha.
const isIsoDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const isWeekday = (isoDate) => { const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay(); return day !== 0 && day !== 6; };

// Días de descanso obligatorio del artículo 74 de la Ley Federal del Trabajo (texto vigente; la fracción VII se
// reformó en el DOF del 30-09-2024 para fijar el 1 de octubre). Sólo la ley: aquí no van cierres propios de la firma.
// La fracción IX (jornada electoral) cae en domingo, que la agenda ya excluye.
const pad2 = (n) => String(n).padStart(2, '0');
export function diasInhabiles(year) {
  const day = (month, d) => `${year}-${pad2(month)}-${pad2(d)}`;
  // n-ésimo lunes del mes (getUTCDay: domingo 0, lunes 1).
  const monday = (month, n) => day(month, 1 + ((8 - new Date(Date.UTC(year, month - 1, 1)).getUTCDay()) % 7) + 7 * (n - 1));
  const list = [
    day(1, 1), // I. 1 de enero
    monday(2, 1), // II. primer lunes de febrero
    monday(3, 3), // III. tercer lunes de marzo
    day(5, 1), // IV. 1 de mayo
    day(9, 16), // V. 16 de septiembre
    monday(11, 3), // VI. tercer lunes de noviembre
    day(12, 25), // VIII. 25 de diciembre
  ];
  // VII. 1 de octubre de cada seis años, cuando corresponde la transmisión del Poder Ejecutivo Federal (2024, 2030…).
  if (year >= 2024 && (year - 2024) % 6 === 0) list.push(day(10, 1));
  return list.sort();
}
const closedCache = new Map();
export const isClosedDay = (isoDate) => {
  const year = Number(isoDate.slice(0, 4));
  if (!closedCache.has(year)) closedCache.set(year, new Set(diasInhabiles(year)));
  return closedCache.get(year).has(isoDate);
};
// Días inhábiles dentro de un rango (ambos extremos incluidos), para que el calendario los deshabilite.
export function closedDaysBetween(start, end) {
  const out = [];
  for (let y = Number(start.slice(0, 4)); y <= Number(end.slice(0, 4)); y++) {
    for (const d of diasInhabiles(y)) if (d >= start && d <= end) out.push(d);
  }
  return out;
}
const isBusinessDay = (isoDate) => isWeekday(isoDate) && !isClosedDay(isoDate);
const nextBusinessDay = (isoDate) => { let d = addDays(isoDate, 1); while (!isBusinessDay(d)) d = addDays(d, 1); return d; };
const mxHour = (now) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now));
// Fechas que se ofrecen. Quien pide en día hábil antes de las 16:00 puede elegir desde el siguiente día hábil; quien pide
// más tarde, en fin de semana o en día de descanso, desde el segundo. Así la firma alcanza a ver la solicitud y a
// confirmarla antes de la cita. La usan igual la consulta de horarios (GET) y el registro (POST).
export const bookingWindow = (now = new Date()) => {
  const today = mxToday(now);
  const next = nextBusinessDay(today);
  const aTiempo = isBusinessDay(today) && mxHour(now) < HORA_DE_CORTE;
  return { min: aTiempo ? next : nextBusinessDay(next), max: addDays(today, BOOKING_WINDOW_DAYS) };
};
const slotToUtc = (date, time) => new Date(`${date}T${time}:00${MX_OFFSET}`).toISOString();

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const clientIp = (request) => request.headers.get('cf-connecting-ip') || '';
// Las direcciones IPv6 se agrupan por su prefijo /64 (lo normal es que una conexión tenga todo ese bloque),
// para que no baste cambiar de dirección dentro del mismo bloque para evadir los límites.
const ipKey = (ip) => {
  if (!ip.includes(':')) return ip;
  const [head] = ip.split('%');
  const parts = head.split('::');
  const left = parts[0] ? parts[0].split(':') : [];
  const right = parts.length > 1 && parts[1] ? parts[1].split(':') : [];
  const full = parts.length > 1 ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left;
  return full.slice(0, 4).map((h) => (h || '0').toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
};
// Huella seudonimizada (SHA-256 con sal secreta) de la conexión. Sin HASH_SALT se usa una sal fija que está en el
// repositorio: una IPv4 se recuperaría por fuerza bruta. Sólo vale en pruebas; publicado, queda un error en los registros.
const ipHash = async (request, env) => {
  if (!env.HASH_SALT && env.TURNSTILE_TEST_MODE !== '1') console.error('hash_salt_config', 'falta el secreto HASH_SALT: la huella de conexión usa la sal pública');
  return (await sha256Hex(`${env.HASH_SALT || 'millabogados'}|${ipKey(clientIp(request))}`)).slice(0, 32);
};

const FOLIO_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeReference(prefix, now = new Date()) {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const code = [...bytes].map((b) => FOLIO_ALPHABET[b % FOLIO_ALPHABET.length]).join('');
  return `${prefix}-${mxToday(now).replaceAll('-', '')}-${code}`;
}

async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Formato de envío no admitido.');
  // Rechaza por Content-Length y deja de leer al pasar el máximo aunque la cabecera falte (envío por partes).
  const text = await leerTexto(request, MAX_BODY);
  if (text === null) throw new HttpError(413, 'El texto es demasiado largo.');
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('shape');
    return data;
  } catch {
    throw new HttpError(400, 'No pudimos leer tu solicitud. Intenta de nuevo.');
  }
}

function assertSameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) throw new HttpError(403, 'Origen no permitido.');
}

// ---------- Servicios externos ----------
// Valida el token de Turnstile en el servidor: éxito, acción del formulario y dominio donde se resolvió.
// Las claves de prueba oficiales de Cloudflare responden con el dominio example.com y sin acción.
const TEST_SECRETS = new Set(['1x0000000000000000000000000000000AA', '2x0000000000000000000000000000000AA', '3x0000000000000000000000000000000AA']);
export async function verifyTurnstile(env, token, request, expectedAction) {
  // Sin secreto ni clave pública (pruebas o wrangler dev) no hay verificación. Con la clave pública publicada y sin
  // secreto, el formulario muestra el widget pero nadie revisaría el token: se rechaza y queda en los registros.
  if (!env.TURNSTILE_SECRET) {
    if (!env.TURNSTILE_SITE_KEY) return { ok: true, skipped: true };
    console.error('turnstile_config', 'falta TURNSTILE_SECRET');
    return { ok: false, unavailable: true };
  }
  if (!token || typeof token !== 'string' || token.length > 2048) return { ok: false, codes: ['missing-input-response'] };
  const host = new URL(request.url).hostname;
  // Las claves de prueba sólo valen con la marca explícita TURNSTILE_TEST_MODE=1 (wrangler dev o pruebas); nunca en
  // un Worker publicado, donde aceptarían el token público XXXX.DUMMY.TOKEN.XXXX.
  const testing = TEST_SECRETS.has(env.TURNSTILE_SECRET);
  if (testing && env.TURNSTILE_TEST_MODE !== '1') {
    console.error('turnstile_config', 'clave de prueba sin TURNSTILE_TEST_MODE');
    return { ok: false, unavailable: true };
  }
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  body.append('idempotency_key', crypto.randomUUID());
  const ip = clientIp(request);
  if (ip) body.append('remoteip', ip);
  let data;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body, signal: AbortSignal.timeout(8000),
    });
    data = await res.json();
  } catch {
    return { ok: false, unavailable: true };
  }
  const codes = Array.isArray(data?.['error-codes']) ? data['error-codes'] : [];
  if (data?.success !== true) {
    if (codes.includes('missing-input-secret') || codes.includes('invalid-input-secret')) {
      console.error('turnstile_config', codes.join(','));
      return { ok: false, unavailable: true, codes };
    }
    if (codes.includes('internal-error')) return { ok: false, unavailable: true, codes };
    console.warn('turnstile_rechazo', codes.join(',') || 'sin código');
    return { ok: false, codes };
  }
  if (!testing) {
    if (data.hostname !== host) { console.warn('turnstile_rechazo', 'hostname-mismatch'); return { ok: false, codes: ['hostname-mismatch'] }; }
    if (expectedAction && data.action !== expectedAction) { console.warn('turnstile_rechazo', 'action-mismatch'); return { ok: false, codes: ['action-mismatch'] }; }
  }
  return { ok: true };
}

const TURNSTILE_FAILED = 'No pudimos validar la verificación de seguridad. Complétala de nuevo. Lo que escribiste sigue aquí.';
const TURNSTILE_DOWN = 'La verificación de seguridad no respondió. Intenta de nuevo en un momento. Lo que escribiste sigue aquí.';

// Nombre del error que da Resend en su respuesta JSON ({"name":"validation_error","statusCode":403,"message":"…"}).
// Sólo el nombre, y sólo si tiene la forma de un código: el mensaje puede repetir direcciones de correo.
async function errorDeResend(res) {
  try {
    const data = await res.json();
    return typeof data?.name === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(data.name) ? data.name : '';
  } catch {
    return '';
  }
}

// Un envío fallido queda en el registro de errores (Workers Issues) como `correo_fallido` con el código HTTP y el nombre
// del error de Resend (por ejemplo 403 validation_error si el dominio no está verificado, o 429 daily_quota_exceeded),
// o con 'tiempo' o 'red' si no hubo respuesta. Nunca con destinatarios, asunto ni contenido. Sin clave o sin remitente
// no se envía nada ni se registra error: es la configuración esperada mientras el correo no esté activado.
export async function sendEmail(env, { to, subject, text, replyTo }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || !to?.length) return 'not_configured';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 180), text, ...(replyTo?.length ? { reply_to: replyTo } : {}) }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return 'sent';
    console.error('correo_fallido', res.status, await errorDeResend(res));
    return 'failed';
  } catch (err) {
    console.error('correo_fallido', err?.name === 'TimeoutError' ? 'tiempo' : 'red');
    return 'failed';
  }
}

const listaDeCorreos = (valor) => String(valor || '').split(',').map((s) => s.trim()).filter((s) => EMAIL_RE.test(s));
const firmRecipients = (env) => listaDeCorreos(env.MAIL_TO);
// A dónde llegan las respuestas a los acuses: MAIL_REPLY_TO (contacto@millabogados.mx en wrangler.jsonc). El remitente
// (MAIL_FROM, en el subdominio de envío) no tiene buzón: sin Reply-To, la respuesta de la persona se perdería. Si
// MAIL_REPLY_TO falta o no es válida, las respuestas van a los mismos correos que reciben los avisos (MAIL_TO).
const replyToAcuse = (env) => {
  const lista = listaDeCorreos(env.MAIL_REPLY_TO);
  return lista.length ? lista : firmRecipients(env);
};

const calEventId = (env, recipient) => {
  const raw = env[`CAL_EVENT_${recipient.toUpperCase()}`];
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};
const calConfigured = (env, recipient) => Boolean(env.CAL_API_KEY && calEventId(env, recipient));

// Horarios libres según Cal.com, como { 'AAAA-MM-DD': Set('HH:MM') } en hora de Ciudad de México.
export async function calFreeSlots(env, recipient, start, end) {
  const params = new URLSearchParams({ eventTypeId: String(calEventId(env, recipient)), start, end, timeZone: TZ });
  const res = await fetch(`https://api.cal.com/v2/slots?${params}`, {
    headers: { authorization: `Bearer ${env.CAL_API_KEY}`, 'cal-api-version': '2024-09-04' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new HttpError(502, 'No fue posible consultar la agenda.');
  const data = await res.json();
  const out = {};
  for (const [date, slots] of Object.entries(data?.data || {})) {
    out[date] = new Set((slots || []).map((s) => String(typeof s === 'string' ? s : s.start).slice(11, 16)));
  }
  return out;
}

// Cancela una reserva en Cal.com (supresión de datos). Devuelve 'cancelada', 'fallo' o 'sin_conexion'.
async function calCancelBooking(env, uid, reason) {
  if (!env.CAL_API_KEY) return 'fallo';
  try {
    const res = await fetch(`https://api.cal.com/v2/bookings/${encodeURIComponent(uid)}/cancel`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CAL_API_KEY}`, 'cal-api-version': CAL_BOOKINGS_VERSION, 'content-type': 'application/json' },
      body: JSON.stringify({ cancellationReason: reason }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? 'cancelada' : 'fallo';
  } catch {
    return 'fallo';
  }
}

async function calCreateBooking(env, recipient, row) {
  const attendee = { name: row.name, email: row.email, timeZone: TZ, language: 'es' };
  const phone = row.phone.replace(/[\s().-]/g, '');
  if (/^\+\d{8,15}$/.test(phone)) attendee.phoneNumber = phone;
  try {
    const res = await fetch('https://api.cal.com/v2/bookings', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CAL_API_KEY}`, 'cal-api-version': CAL_BOOKINGS_VERSION, 'content-type': 'application/json' },
      body: JSON.stringify({
        eventTypeId: calEventId(env, recipient),
        start: slotToUtc(row.requestedDate, row.requestedTime),
        attendee,
        metadata: { folio: row.reference, tema: row.topic.slice(0, 120) },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data?.data?.uid ? { status: 'created', uid: String(data.data.uid) } : { status: 'failed', uid: null };
  } catch {
    return { status: 'failed', uid: null };
  }
}

// ---------- Base de datos ----------
const LIMITE_MSG = 'Recibimos varias solicitudes desde tu conexión. Intenta de nuevo en una hora o escríbenos por WhatsApp.';
// No menciona el correo ni citas previas: quien escriba el correo de otra persona no debe enterarse de que ya nos buscó.
const CITAS_VIGENTES_MSG = 'No pudimos apartar esta cita en línea. Escríbenos por WhatsApp o llámanos y la vemos contigo.';
const AGENDA_SATURADA_MSG = 'En este momento no podemos recibir más citas en línea. Escríbenos por WhatsApp o llámanos y la vemos contigo.';
const unaHoraAntes = () => new Date(Date.now() - 3600_000).toISOString();
// Condición del límite por conexión para el INSERT: se comprueba en la misma sentencia que escribe (D1 ejecuta cada
// sentencia de forma atómica), así una ráfaga simultánea no se lo salta. enforceRateLimit sólo adelanta el 429.
const dentroDelLimite = (table, hashParam, sinceParam) =>
  `(SELECT COUNT(*) FROM ${table} WHERE ip_hash = ?${hashParam} AND created_at > ?${sinceParam}) < ${RATE_LIMIT_PER_HOUR}`;
async function enforceRateLimit(env, table, hash) {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ?1 AND created_at > ?2`)
    .bind(hash, unaHoraAntes()).first();
  if ((row?.n || 0) >= RATE_LIMIT_PER_HOUR) throw new HttpError(429, LIMITE_MSG);
}

// Acuse al remitente: el nombre sólo se repite si parece un nombre (letras, espacios, punto, apóstrofo y guion), y se
// envía como máximo uno cada 24 h a un mismo correo (cuentan también los mensajes guardados del buzón). Así el acuse no
// sirve para mandar texto o enlaces arbitrarios a terceros con el remitente de la firma.
const NOMBRE_RE = /^(?!.*\.[\p{L}\p{M}-]{2})[\p{L}\p{M} .'’-]{2,60}$/u;
const saludo = (name) => (NOMBRE_RE.test(name) ? `Hola, ${name}:` : 'Hola:');
// El acuse se reserva en el folio antes de enviarlo, con una sola sentencia condicionada (D1 ejecuta cada sentencia de
// forma atómica): sólo se envía si ningún otro folio de ese correo en las últimas 24 h ya lo envió o lo tiene reservado.
// Así una ráfaga simultánea, desde una conexión o desde varias, no manda más de uno. El UPDATE final de email_status
// reemplaza la reserva con el resultado. Si la invocación se corta antes de ese UPDATE, la reserva se queda y no se sabe
// si el acuse salió (pudo cortarse antes o después de que Resend lo aceptara); en los dos casos, ese correo no recibe
// otro acuse en 24 h, porque la reserva cuenta como enviado.
const ACUSE_RESERVADO = 'acuse:reservado';
const acuseYaEnviado = (table) => `EXISTS (SELECT 1 FROM ${table} WHERE email = ?2 AND reference <> ?1 AND created_at > ?3
  AND (email_status LIKE '%acuse:sent%' OR email_status = '${ACUSE_RESERVADO}'))`;
async function enviarAcuse(env, table, reference, email, subject, text) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return 'not_configured';
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const reserva = await env.DB.prepare(
    `UPDATE ${table} SET email_status = '${ACUSE_RESERVADO}' WHERE reference = ?1
       AND NOT ${acuseYaEnviado('contact_messages')} AND NOT ${acuseYaEnviado('advisory_requests')}`,
  ).bind(reference, email, since).run();
  if (!reserva?.meta?.changes) return 'omitido';
  return sendEmail(env, { to: [email], subject, text, replyTo: replyToAcuse(env) });
}

// Horarios ocupados por solicitudes vigentes. «ambos» bloquea a las dos agendas y viceversa.
async function takenSlots(env, recipient, start, end) {
  const { results } = await env.DB.prepare(
    `SELECT recipient, requested_date, requested_time FROM advisory_requests
     WHERE requested_date BETWEEN ?1 AND ?2 AND status IN ('pending','confirmed')`,
  ).bind(start, end).all();
  const taken = new Set();
  for (const r of results || []) {
    if (recipient === 'ambos' || r.recipient === 'ambos' || r.recipient === recipient) taken.add(`${r.requested_date} ${r.requested_time}`);
  }
  return taken;
}

export async function availability(env, recipient, start, end, now = new Date()) {
  const win = bookingWindow(now);
  const from = start < win.min ? win.min : start;
  const to = end > win.max ? win.max : end;
  const result = {};
  if (from > to) return { availability: result, source: calConfigured(env, recipient) ? 'calendar' : 'local' };
  const taken = await takenSlots(env, recipient, from, to);
  // Si Cal.com no responde (o tarda más de 8 s), la agenda sigue con los horarios locales y confirmación manual,
  // igual que cuando Cal.com no está configurado: la reserva atómica en D1 evita choques entre solicitudes del sitio.
  let cal = null;
  let calendarUnavailable = false;
  if (calConfigured(env, recipient)) {
    try {
      cal = await calFreeSlots(env, recipient, from, to);
    } catch (err) {
      calendarUnavailable = true;
      console.error('cal_horarios', err?.name === 'TimeoutError' ? 'tiempo agotado' : 'sin respuesta válida');
    }
  }
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isBusinessDay(d)) continue;
    const free = SLOTS.filter((t) => !taken.has(`${d} ${t}`) && (!cal || cal[d]?.has(t)));
    if (free.length) result[d] = free;
  }
  return { availability: result, source: cal ? 'calendar' : 'local', ...(calendarUnavailable ? { calendarUnavailable: true } : {}) };
}

async function insertWithReference(env, prefix, buildStatement) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const reference = makeReference(prefix);
    try {
      const result = await buildStatement(reference).run();
      if (result?.meta && result.meta.changes === 0) return null;
      return reference;
    } catch (err) {
      const msg = String(err?.message || err);
      if (/UNIQUE/i.test(msg) && /reference/i.test(msg)) continue;
      throw err;
    }
  }
  throw new HttpError(500, 'No pudimos generar tu folio. Intenta de nuevo.');
}

// ---------- Entrega al Panel de MILLA ----------
// Cada folio de la agenda, y cada mensaje guardado del buzón, se envía al Panel (Worker «panel-milla») por un Service
// Binding, firmado con HMAC-SHA256 y el secreto compartido MILLA_INTAKE_SECRET. D1 del sitio sigue siendo la fuente
// («outbox»): el resultado queda en panel_status y el cron reintenta lo pendiente. Ver docs/CLOUDFLARE.md.
const PANEL_URL = 'https://panel-milla.internal/api/intake';
const PANEL_SUPRIMIR_URL = 'https://panel-milla.internal/api/intake/suprimir';
const PANEL_ESTADO_URL = 'https://panel-milla.internal/api/intake/estado';
const PANEL_TIMEOUT_MS = 8000;
const PANEL_BATCH = 20;
const PANEL_TABLES = { buzon: 'contact_messages', cita: 'advisory_requests' };
// PANEL_PENDING, CITA_VIGENTE y BUZON_VIGENTE viven en src/admin.js (también las usa el resumen de la bandeja): no se
// envía una cita cancelada o no confirmada ni un mensaje «No deseado» o «Archivado»; si se reactivan, el cron los entrega.
// Fallos de configuración o de disponibilidad del Panel, no del folio: el cron deja de intentar hasta la siguiente hora.
const PANEL_CORTE = new Set(['error:401', 'error:404', 'error:503', 'error:red', 'error:tiempo', 'error:interno', 'error:respuesta']);
const panelCorta = (estado) => PANEL_CORTE.has(estado) || /^error:3\d\d$/.test(estado);
const ITEM_TYPE = { buzon: 'contact', cita: 'advisory' };
const panelConfigured = (env) => Boolean(env.PANEL && typeof env.PANEL.fetch === 'function' && env.MILLA_INTAKE_SECRET);
const isPendingPanel = (status) => status == null || String(status).startsWith('error:');

// La clave HMAC son los bytes UTF-8 del valor de MILLA_INTAKE_SECRET tal como se guardó (no se decodifica de hex).
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function hmacSha256Hex(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

// Cuerpo del contrato sitio→Panel. Cadenas vacías cuando no hay dato; nada se completa por inferencia.
export function panelBody(tipo, row) {
  const base = {
    folio: row.reference, tipo, recibido: row.created_at,
    nombre: row.name || '', correo: row.email || '', telefono: row.phone || '',
    categoria: '', materia: '', mensaje: '',
    personas_relacionadas: row.related_parties || '', origen: row.source || '', cita: null,
  };
  if (tipo === 'buzon') return { ...base, categoria: row.category || '', materia: row.matter || '', mensaje: row.message || '' };
  return {
    ...base,
    mensaje: row.context || '',
    cita: { fecha: row.requested_date, hora: row.requested_time, agenda: row.recipient, tema: row.topic || '' },
  };
}

// «Entregado» exige el código y el cuerpo del contrato: 201 {"status":"creado"} o 200 {"status":"duplicado"}. Las
// redirecciones no se siguen (redirect: 'manual'), así una página de acceso que responda 200 no cuenta como entrega.
async function estadoDeRespuesta(res) {
  const esperado = res.status === 201 ? 'creado' : res.status === 200 ? 'duplicado' : null;
  if (!esperado) {
    try { await res.body?.cancel(); } catch { /* sin cuerpo que descartar */ }
    // 400 y 413: el Panel no aceptará nunca ese cuerpo. Es definitivo (no empieza con «error:», así que no se reintenta)
    // y queda en el registro de errores para revisarlo a mano.
    if (res.status === 400 || res.status === 413) {
      console.error('panel_rechazo', res.status);
      return `rechazado:${res.status}`;
    }
    return `error:${res.status}`;
  }
  let data = null;
  try { data = await res.json(); } catch { /* cuerpo que no es JSON */ }
  return data?.status === esperado ? 'entregado' : 'error:respuesta';
}

// D1 repite sola las lecturas que fallan por un corte pasajero, pero no las escrituras. Las que anotan el resultado de una
// entrega se pueden repetir sin efectos dobles: se intentan hasta tres veces antes de darlas por perdidas.
async function conReintento(escribir) {
  for (const espera of [200, 400]) {
    try { return await escribir(); } catch { await new Promise((r) => setTimeout(r, espera)); }
  }
  return escribir();
}

// Si mientras se enviaba el folio se suprimió en la bandeja, la supresión no supo que el folio llegaba al Panel: se
// anota el resultado y, si llegó o pudo llegar, en una cancelación ARCO se suprime también allá en este momento (si el
// Panel no responde, queda pendiente para el cron). Una supresión por plazo no se propaga al Panel: lo que acaba de
// llegar allá se queda y se deja como pendiente manual para revisarlo. Si el estado del folio cambió antes de llegar al
// Panel (por ejemplo, la cita ya se confirmó o se canceló), se le avisa en ese momento.
async function revisarTrasEntrega(env, table, tipo, referencia, estado) {
  const row = await env.DB.prepare(`SELECT suppressed_at, supresion_tipo, status FROM ${table} WHERE reference = ?1`).bind(referencia).first();
  if (!row) return;
  if (row.suppressed_at) {
    if (!panelAlcanzado(estado)) return;
    if (row.supresion_tipo === 'plazo') {
      // La misma tarea que deja la supresión por plazo de un folio que llegó al Panel, y una sola vez: si el folio ya
      // tenía un error que pudo llegar, el plazo ya la dejó (se compara la línea completa en la misma sentencia).
      const tarea = revisionPlazoPanel(referencia);
      await conReintento(() => env.DB.prepare(
        `UPDATE ${table} SET pendiente_manual = CASE
           WHEN instr(char(10) || COALESCE(pendiente_manual, '') || char(10), char(10) || ?1 || char(10)) > 0 THEN pendiente_manual
           ELSE COALESCE(pendiente_manual || char(10), '') || ?1 END
         WHERE reference = ?2`,
      ).bind(tarea, referencia).run());
      await auditarSistema(env, 'Panel de MILLA', ITEM_TYPE[tipo], referencia,
        `Entrega simultánea a la supresión por plazo: el folio ${estado === 'entregado' ? 'llegó' : 'pudo llegar'} al Panel de MILLA y allá no se suprime. Falta: ${tarea}`);
      return;
    }
    // Se marca aunque ya dijera «hecho»: esta entrega pudo crear registros después de esa supresión.
    await conReintento(() => env.DB.prepare(`UPDATE ${table} SET panel_supresion = 'pendiente', panel_supresion_at = ?1 WHERE reference = ?2 AND suppressed_at IS NOT NULL`)
      .bind(new Date().toISOString(), referencia).run());
    const r = await suprimirEnPanel(env, referencia, tipo);
    await auditarSistema(env, 'Panel de MILLA', ITEM_TYPE[tipo], referencia,
      `Entrega simultánea a la supresión en la bandeja. ${resultadoSupresionPanel(r, referencia)}`);
    return;
  }
  // El aviso ya quedó 'pendiente' al anotar la entrega (entregarAlPanel); aquí se manda de inmediato.
  if (row.status !== ESTADO_INICIAL[tipo] && panelAlcanzado(estado)) await avisarEstadoAlPanel(env, referencia, tipo);
}

// ---------- Estado del folio en el Panel de MILLA ----------
// Contrato: POST /api/intake/estado por el mismo binding, firmado igual que la entrega, con {folio, tipo, estado,
// actualizado}. El Panel lo escribe en la reunión de Agenda (cita) o en la tarea (buzón) que creó el folio y no toca lo
// demás. 200 {"status":"actualizado"|"sin_cambios"} es hecho y {"status":"sin_registros"} dice que allá ya no hay un
// registro vigente; 400 y 413 no se reintentan; cualquier otra cosa es error y el cron la repite. La llamada se puede
// repetir y desordenar: el Panel ignora un aviso más viejo que el último que aplicó.
const ESTADO_INICIAL = { buzon: 'nuevo', cita: 'pending' };
const ESTADO_PENDIENTE = "suppressed_at IS NULL AND (panel_estado = 'pendiente' OR substr(panel_estado, 1, 6) = 'error:')";
async function estadoDeAviso(res) {
  if (res.status !== 200) {
    try { await res.body?.cancel(); } catch { /* sin cuerpo que descartar */ }
    return res.status === 400 || res.status === 413 ? `rechazado:${res.status}` : `error:${res.status}`;
  }
  let data = null;
  try { data = await res.json(); } catch { /* cuerpo que no es JSON */ }
  if (data?.status === 'actualizado' || data?.status === 'sin_cambios') return 'hecho';
  return data?.status === 'sin_registros' ? 'sin_registros' : 'error:respuesta';
}

// Avisa al Panel el estado actual del folio y anota el resultado en panel_estado. Devuelve ese resultado u 'omitido' si
// no hay nada que avisar; nunca lanza. El resultado sólo se escribe si nadie cambió el estado después de leerlo
// (panel_estado_at sigue igual): ese otro cambio lleva su propio aviso. Los registros no llevan el folio.
export async function avisarEstadoAlPanel(env, referencia, tipo) {
  const table = PANEL_TABLES[tipo];
  if (!table) return 'error:tipo';
  try {
    const row = await env.DB.prepare(`SELECT status, updated_at, created_at, panel_estado_at FROM ${table} WHERE reference = ?1 AND ${ESTADO_PENDIENTE}`)
      .bind(referencia).first();
    if (!row) return 'omitido';
    let resultado = 'error:sin_configurar';
    if (panelConfigured(env)) {
      const cuerpo = JSON.stringify({ folio: referencia, tipo, estado: row.status, actualizado: row.updated_at || row.created_at });
      const fecha = String(Math.floor(Date.now() / 1000));
      const firma = await hmacSha256Hex(env.MILLA_INTAKE_SECRET, `${fecha}.${cuerpo}`);
      try {
        resultado = await estadoDeAviso(await env.PANEL.fetch(PANEL_ESTADO_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-fecha': fecha, 'x-firma': firma },
          body: cuerpo,
          redirect: 'manual',
          signal: AbortSignal.timeout(PANEL_TIMEOUT_MS),
        }));
      } catch (err) {
        resultado = err?.name === 'TimeoutError' ? 'error:tiempo' : 'error:red';
      }
    }
    await env.DB.prepare(`UPDATE ${table} SET panel_estado = ?1, panel_estado_at = ?2 WHERE reference = ?3 AND panel_estado_at = ?4 AND ${ESTADO_PENDIENTE}`)
      .bind(resultado, new Date().toISOString(), referencia, row.panel_estado_at).run();
    if (resultado !== 'hecho' && resultado !== 'sin_registros') console.error('panel_estado', tipo, resultado);
    return resultado;
  } catch (err) {
    console.error('panel_estado', tipo, 'error:interno', err?.name || '');
    return 'error:interno';
  }
}

// Cron: hasta 20 avisos de estado que faltan o fallaron, el más antiguo primero; se detiene si el Panel no está disponible.
export async function reintentarEstadoPanel(env, limite = PANEL_BATCH) {
  const resumen = { intentos: 0, hechos: 0 };
  if (!panelConfigured(env)) return resumen;
  const { results } = await env.DB.prepare(
    `SELECT reference, tipo FROM (
       SELECT reference, 'buzon' AS tipo, panel_estado_at FROM contact_messages WHERE ${ESTADO_PENDIENTE}
       UNION ALL
       SELECT reference, 'cita' AS tipo, panel_estado_at FROM advisory_requests WHERE ${ESTADO_PENDIENTE})
     ORDER BY panel_estado_at LIMIT ?1`,
  ).bind(limite).all();
  for (const r of results || []) {
    const resultado = await avisarEstadoAlPanel(env, r.reference, r.tipo);
    resumen.intentos++;
    if (resultado === 'hecho' || resultado === 'sin_registros') resumen.hechos++;
    else if (panelCorta(resultado)) break;
  }
  return resumen;
}

// ---------- Supresión en el Panel de MILLA ----------
// Sólo para cancelaciones ARCO (la supresión por plazo no se propaga: ver suprimirPorPlazo en src/admin.js).
// Contrato: POST /api/intake/suprimir por el mismo binding, firmado igual que la entrega, con {folio, motivo} y, si acaso, bloquear.
// 200 {"status":"suprimido","registros":n,"conservados":k} o 200 {"status":"sin_registros"} cuentan como hecho; 400,
// 401, 503 o cualquier otra cosa es error y el cron lo reintenta (la llamada es idempotente). n son los registros
// creados desde el folio que quedaron suprimidos (también los que ya lo estaban) y k los que el Panel no tocó porque
// otro registro del despacho ya los referencia (por ejemplo, un asunto ligado al cliente), con el mismo criterio con el
// que el Panel impide borrar un registro ligado. Una respuesta sin «conservados» (versión anterior del Panel) cuenta
// como k = 0; un valor que no sea un entero ≥ 0 no es del contrato. «bloqueados» (sólo si hay) dice cuántos de los n
// quedaron en la papelera del Panel en lugar de vaciarse: los que el equipo editó o los que ya estaban bloqueados. El
// sitio pide {"bloquear": true} cuando ya no guarda su copia bloqueada del folio, para que allá no se vacíe nada.
const enteroNoNegativo = (v) => Number.isInteger(v) && v >= 0;
async function estadoDeSupresion(res) {
  if (res.status !== 200) {
    try { await res.body?.cancel(); } catch { /* sin cuerpo que descartar */ }
    return { estado: `error:${res.status}`, registros: null, conservados: null };
  }
  let data = null;
  try { data = await res.json(); } catch { /* cuerpo que no es JSON */ }
  if (data?.status === 'suprimido' && enteroNoNegativo(data.registros)) {
    const conservados = data.conservados === undefined ? 0 : data.conservados;
    const bloqueados = data.bloqueados === undefined ? 0 : data.bloqueados;
    if (enteroNoNegativo(conservados) && enteroNoNegativo(bloqueados)) return { estado: 'hecho', registros: data.registros, conservados, ...(bloqueados ? { bloqueados } : {}) };
  }
  if (data?.status === 'sin_registros') return { estado: 'hecho', registros: 0, conservados: 0 };
  return { estado: 'error:respuesta', registros: null, conservados: null };
}

// Pide al Panel suprimir los registros creados desde un folio ya suprimido aquí y anota el resultado en
// panel_supresion ('hecho' o 'error:<código>'). Si el Panel conservó registros ligados (k > 0), queda 'hecho' (el Panel
// hizo todo lo que le toca) y en la misma sentencia se agrega a pendiente_manual la tarea de revisarlos (sin repetirla
// si ya está). Devuelve { estado, registros, conservados }; nunca lanza. El resultado sólo se escribe si nadie volvió a
// marcar el folio como pendiente después de empezar esta llamada (una entrega simultánea). Los registros de errores no
// llevan el folio ni datos personales.
export async function suprimirEnPanel(env, referencia, tipo, motivo) {
  const table = PANEL_TABLES[tipo];
  if (!table) return { estado: 'error:tipo', registros: null, conservados: null };
  const inicio = new Date().toISOString();
  let resultado;
  try {
    if (!panelConfigured(env)) {
      resultado = { estado: 'error:sin_configurar', registros: null, conservados: null };
    } else {
      const texto = String(motivo || '').replace(/\s+/g, ' ').trim();
      const copia = await env.DB.prepare("SELECT 1 FROM datos_bloqueados WHERE item_type = ?1 AND reference = ?2 AND datos <> '{}' AND vence_at > ?3")
        .bind(ITEM_TYPE[tipo], referencia, inicio).first();
      const cuerpo = JSON.stringify({ folio: referencia, motivo: texto.length >= 5 ? texto.slice(0, 300) : MOTIVO_PANEL, ...(copia ? {} : { bloquear: true }) });
      const fecha = String(Math.floor(Date.now() / 1000));
      const firma = await hmacSha256Hex(env.MILLA_INTAKE_SECRET, `${fecha}.${cuerpo}`);
      try {
        const res = await env.PANEL.fetch(PANEL_SUPRIMIR_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-fecha': fecha, 'x-firma': firma },
          body: cuerpo,
          redirect: 'manual',
          signal: AbortSignal.timeout(PANEL_TIMEOUT_MS),
        });
        resultado = await estadoDeSupresion(res);
      } catch (err) {
        resultado = { estado: err?.name === 'TimeoutError' ? 'error:tiempo' : 'error:red', registros: null, conservados: null };
      }
    }
    // Con respuesta del Panel, la tarea de registros conservados refleja la última cifra: se agrega (una sola vez) si
    // k > 0 y se quita la de una cifra anterior, también cuando ahora k = 0 (el equipo quitó los vínculos y se volvió a
    // pedir). Cada línea se quita con replace() en la misma sentencia: si el titular ya la dio por atendida, no pasa nada.
    let manual = '';
    const args = [resultado.estado, new Date().toISOString(), referencia, inicio];
    if (resultado.estado === 'hecho') {
      const tarea = resultado.conservados > 0 ? pendienteConservados(resultado.conservados, referencia) : null;
      const fila = await env.DB.prepare(`SELECT pendiente_manual FROM ${table} WHERE reference = ?1`).bind(referencia).first();
      const previas = String(fila?.pendiente_manual || '').split('\n').filter((l) => esTareaConservados(l, referencia) && l !== tarea);
      let texto = "char(10) || COALESCE(pendiente_manual, '') || char(10)";
      for (const linea of previas.slice(0, 5)) {
        args.push(linea);
        texto = `replace(${texto}, char(10) || ?${args.length} || char(10), char(10))`;
      }
      if (tarea) {
        args.push(tarea);
        const n = args.length;
        texto = `CASE WHEN instr(${texto}, char(10) || ?${n} || char(10)) > 0 THEN ${texto} ELSE ${texto} || ?${n} END`;
      }
      if (previas.length || tarea) manual = `, pendiente_manual = NULLIF(trim(${texto}, char(10)), '')`;
    }
    await env.DB.prepare(
      `UPDATE ${table} SET panel_supresion = ?1, panel_supresion_at = ?2${manual}
       WHERE reference = ?3 AND suppressed_at IS NOT NULL AND panel_supresion IS NOT NULL AND (panel_supresion_at IS NULL OR panel_supresion_at <= ?4)`,
    ).bind(...args).run();
  } catch (err) {
    console.error('panel_supresion', tipo, 'error:interno', err?.name || '');
    return { estado: 'error:interno', registros: null, conservados: null };
  }
  if (resultado.estado !== 'hecho') {
    console.error('panel_supresion', tipo, resultado.estado);
  } else if (resultado.conservados > 0) {
    // No es una falla: queda como advertencia en Workers Logs (sin folio). Con console.error, Workers Issues guardaría
    // una ocurrencia con los datos de la petición (puede incluir la IP) aunque la respuesta sea 200; la tarea a mano ya
    // se cuenta en el resumen de la bandeja.
    console.warn('panel_supresion_conservados', tipo, resultado.conservados);
  }
  return resultado;
}

// Supresiones en el Panel que faltan o fallaron (misma condición que los índices parciales de migrations/0005).
const SUPRESION_PENDIENTE = "suppressed_at IS NOT NULL AND (panel_supresion = 'pendiente' OR substr(panel_supresion, 1, 6) = 'error:')";

// Cron: reintenta hasta 20 supresiones en el Panel, la de intento más antiguo primero. Si el Panel está apagado, no
// responde, rechaza la firma o no tiene la ruta, se detiene hasta la siguiente hora. Cada supresión confirmada queda
// en la bitácora del folio.
export async function reintentarSupresionPanel(env, limite = PANEL_BATCH) {
  const resumen = { intentos: 0, hechos: 0 };
  if (!panelConfigured(env)) return resumen;
  const { results } = await env.DB.prepare(
    `SELECT reference, tipo FROM (
       SELECT reference, 'buzon' AS tipo, panel_supresion_at FROM contact_messages WHERE ${SUPRESION_PENDIENTE}
       UNION ALL
       SELECT reference, 'cita' AS tipo, panel_supresion_at FROM advisory_requests WHERE ${SUPRESION_PENDIENTE})
     ORDER BY panel_supresion_at LIMIT ?1`,
  ).bind(limite).all();
  for (const r of results || []) {
    const resultado = await suprimirEnPanel(env, r.reference, r.tipo);
    resumen.intentos++;
    if (resultado.estado === 'hecho') {
      resumen.hechos++;
      await auditarSistema(env, 'Panel de MILLA', ITEM_TYPE[r.tipo], r.reference, resultadoSupresionPanel(resultado, r.reference));
    } else if (panelCorta(resultado.estado)) break;
  }
  return resumen;
}

// Entrega un folio. Devuelve 'entregado', 'error:<código>', 'sin_configurar' u 'omitido'. Nunca lanza: un fallo
// aquí no debe romper la respuesta al visitante ni el cron. Los registros no llevan datos personales.
export async function entregarAlPanel(env, referencia, tipo) {
  const table = PANEL_TABLES[tipo];
  if (!table || !panelConfigured(env)) return 'sin_configurar';
  try {
    const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE reference = ?1`).bind(referencia).first();
    // Una fila suprimida (ARCO o plazo) nunca se entrega; una ya entregada u omitida no se repite.
    if (!row || row.suppressed_at || !isPendingPanel(row.panel_status)) return 'omitido';
    if (tipo === 'cita' && citaCerrada(row.status)) return 'omitido';
    if (tipo === 'buzon' && buzonCerrado(row.status)) return 'omitido';
    const cuerpo = JSON.stringify(panelBody(tipo, row));
    const fecha = String(Math.floor(Date.now() / 1000));
    const firma = await hmacSha256Hex(env.MILLA_INTAKE_SECRET, `${fecha}.${cuerpo}`);
    let estado;
    try {
      const res = await env.PANEL.fetch(PANEL_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-fecha': fecha, 'x-firma': firma },
        body: cuerpo,
        redirect: 'manual',
        signal: AbortSignal.timeout(PANEL_TIMEOUT_MS),
      });
      // 201 = creado; 200 = el folio ya existía en el Panel (duplicado). Los dos cuentan como entregado.
      estado = await estadoDeRespuesta(res);
    } catch (err) {
      estado = err?.name === 'TimeoutError' ? 'error:tiempo' : 'error:red';
    }
    // Un 401, 404 o 503 no borra un «pudo llegar» anterior (panelStatusTrasIntento); el cron corta con `estado`.
    // Si llegó o pudo llegar, la misma sentencia deja pendiente lo que falta avisar allá, y si algo falla después el cron
    // lo encuentra: el estado, si ya no es el inicial, o la supresión, si el folio se canceló (ARCO) durante el envío.
    const cambio = `suppressed_at IS NULL AND status <> '${ESTADO_INICIAL[tipo]}'`;
    const arco = "suppressed_at IS NOT NULL AND supresion_tipo = 'arco'";
    const aviso = panelAlcanzado(estado)
      ? `, panel_estado = CASE WHEN ${cambio} THEN 'pendiente' ELSE panel_estado END, panel_estado_at = CASE WHEN ${cambio} THEN ?2 ELSE panel_estado_at END,
         panel_supresion = CASE WHEN ${arco} THEN 'pendiente' ELSE panel_supresion END, panel_supresion_at = CASE WHEN ${arco} THEN ?2 ELSE panel_supresion_at END`
      : '';
    await conReintento(() => env.DB.prepare(
      `UPDATE ${table} SET panel_status = ${panelStatusTrasIntento(1)}, panel_at = ?2${aviso}
       WHERE reference = ?3 AND (panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:')`,
    ).bind(estado, new Date().toISOString(), referencia).run());
    try {
      await revisarTrasEntrega(env, table, tipo, referencia, estado);
    } catch (err) {
      console.error('panel_revision', tipo, err?.name || '');
    }
    if (estado !== 'entregado') console.error('panel_entrega', tipo, estado);
    return estado;
  } catch (err) {
    console.error('panel_entrega', tipo, 'error:interno', err?.name || '');
    return 'error:interno';
  }
}

// Tras guardar un folio: entrega en segundo plano (ctx.waitUntil) para no demorar la respuesta.
function queuePanel(ctx, env, referencia, tipo) {
  if (!panelConfigured(env)) return;
  const pending = entregarAlPanel(env, referencia, tipo);
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(pending);
}

// Cron: reintenta hasta 20 folios pendientes o con error. Primero los nunca intentados y luego los de intento más
// antiguo, para que un folio que siempre falla no bloquee a los demás. Si el Panel está apagado, no responde, rechaza
// la firma (401), no tiene la ruta (404) o contesta algo fuera del contrato, se detiene y espera a la siguiente corrida.
export async function reintentarPanel(env, limite = PANEL_BATCH) {
  const resumen = { intentos: 0, entregados: 0 };
  if (!panelConfigured(env)) return resumen;
  const { results } = await env.DB.prepare(
    `SELECT reference, tipo FROM (
       SELECT reference, 'buzon' AS tipo, panel_at, created_at FROM contact_messages WHERE ${PANEL_PENDING} AND ${BUZON_VIGENTE}
       UNION ALL
       SELECT reference, 'cita' AS tipo, panel_at, created_at FROM advisory_requests WHERE ${PANEL_PENDING} AND ${CITA_VIGENTE})
     ORDER BY panel_at IS NOT NULL, panel_at, created_at LIMIT ?1`,
  ).bind(limite).all();
  for (const r of results || []) {
    const estado = await entregarAlPanel(env, r.reference, r.tipo);
    resumen.intentos++;
    if (estado === 'entregado') resumen.entregados++;
    else if (panelCorta(estado)) break;
  }
  return resumen;
}

// ---------- Validación ----------
// Canal por el que llegó la persona: sólo categorías fijas, nunca texto libre (ver Aviso de Privacidad, sección 02).
const SOURCES = new Set(['Directo', 'Google', 'Instagram', 'LinkedIn', 'WhatsApp', 'TikTok', 'Referencia web', 'Otro']);
function validateCommon(body) {
  if (body.sitio || body.company) throw new HttpError(400, 'No pudimos registrar tu solicitud.'); // campo trampa
  const name = oneLine(body.name, 120);
  const email = oneLine(body.email, 180).toLowerCase();
  const phone = oneLine(body.phone, 40);
  if (name.length < 2) throw new HttpError(400, 'Escribe tu nombre completo.');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Escribe un correo válido para responderte.');
  if (phone && !PHONE_RE.test(phone)) throw new HttpError(400, 'Revisa el teléfono. Escríbelo completo, con lada y sin letras.');
  if (body.privacyAccepted !== true) throw new HttpError(400, 'Marca la casilla del Aviso de Privacidad para continuar.');
  return {
    name, email, phone,
    relatedParties: cleanText(body.relatedParties, 1500),
    thirdPartyDataDeclared: body.thirdPartyDataDeclared === true,
    source: SOURCES.has(body.source) ? body.source : 'Otro',
  };
}

// ---------- Rutas ----------
// El Buzón Jurídico ya no existe. La ruta contesta para quien tenga abierta una página vieja y para los robots que la
// recuerden, sin leer el cuerpo ni llamar a Turnstile o a D1: por aquí no entra ningún dato.
const BUZON_RETIRADO = 'Este formulario ya no está disponible. Agenda tu asesoría virtual o escríbenos por WhatsApp o a contacto@millabogados.mx.';

async function handleAdvisoryGet(env, url) {
  const recipient = url.searchParams.get('recipient') || '';
  const start = url.searchParams.get('start') || '';
  const end = url.searchParams.get('end') || '';
  if (!AGENDAS_DEL_SITIO.includes(recipient) || !isIsoDate(start) || !isIsoDate(end) || start > end || addDays(start, 31) < end) {
    throw new HttpError(400, 'Rango inválido.');
  }
  const data = await availability(env, recipient, start, end);
  // Días de descanso obligatorio dentro del rango pedido, para que el calendario los muestre deshabilitados.
  return json(200, { ok: true, ...data, closed: closedDaysBetween(start, end) }, { 'cache-control': 'no-store' });
}

async function handleAdvisoryPost(request, env, url, ctx) {
  assertSameOrigin(request, url);
  const body = await readJson(request);
  const common = validateCommon(body);
  const recipient = oneLine(body.recipient, 20);
  if (!AGENDAS_DEL_SITIO.includes(recipient)) throw new HttpError(400, 'Elige el tema de tu asunto.');
  const topic = oneLine(body.topic, 80);
  if (!TOPICS[recipient].includes(topic)) throw new HttpError(400, 'Elige el tema de tu asunto.');
  const context = cleanText(body.context, 5000);
  if (context.length < 20) throw new HttpError(400, 'Cuéntanos tu asunto en al menos 20 caracteres.');
  if (!common.thirdPartyDataDeclared) throw new HttpError(400, 'Confirma que puedes compartir los datos de las otras personas que mencionas.');
  const requestedDate = oneLine(body.requestedDate, 40);
  const requestedTime = oneLine(body.requestedTime, 40);
  // Un solo reloj para toda la solicitud: si las 16:00 o la medianoche pasan mientras se atiende, la fecha que ya se
  // aceptó aquí no queda fuera de la ventana al comprobar abajo si el horario sigue libre.
  const now = new Date();
  const today = mxToday(now);
  const win = bookingWindow(now);
  const FECHA_INVALIDA = 'Elige una fecha y un horario disponibles.';
  if (!isIsoDate(requestedDate) || !SLOTS.includes(requestedTime) || requestedDate <= today || requestedDate > win.max) {
    throw new HttpError(400, FECHA_INVALIDA, 'slot_invalid');
  }
  // Antes que win.min: en la víspera de un día de descanso, ese día también queda antes de la primera fecha.
  if (isClosedDay(requestedDate)) {
    throw new HttpError(400, 'Ese día es de descanso obligatorio y no damos citas. Elige otra fecha. Lo que escribiste sigue aquí.', 'slot_invalid');
  }
  if (!isWeekday(requestedDate) || requestedDate < win.min) throw new HttpError(400, FECHA_INVALIDA, 'slot_invalid');

  const ts = await verifyTurnstile(env, body.turnstileToken, request, 'cita');
  if (!ts.ok) throw new HttpError(ts.unavailable ? 503 : 403, ts.unavailable ? TURNSTILE_DOWN : TURNSTILE_FAILED);

  const ocupado = () => new HttpError(409, 'Ese horario se acaba de ocupar. Elige otro. Lo que escribiste sigue aquí.', 'slot_taken');
  // Si la respuesta de un envío anterior se perdió en el camino, reenviar lo mismo devuelve el folio ya guardado, no
  // «se acaba de ocupar». Tiene que coincidir todo lo que la persona escribió. Va antes del límite por conexión: si ésa fue
  // la última que cabía en la hora, el reintento también recibe su folio.
  const repetida = await env.DB.prepare(
    `SELECT reference, email_status FROM advisory_requests WHERE email = ?1 AND recipient = ?2 AND topic = ?3 AND requested_date = ?4
       AND requested_time = ?5 AND name = ?6 AND phone = ?7 AND context = ?8 AND status IN ('pending','confirmed') AND created_at > ?9`,
  ).bind(common.email, recipient, topic, requestedDate, requestedTime, common.name, common.phone, context, unaHoraAntes()).first();
  if (repetida) return json(200, { ok: true, reference: repetida.reference, delivery: { email: /acuse:sent/.test(repetida.email_status || '') ? 'sent' : 'omitido' } });
  const hash = await ipHash(request, env);
  await enforceRateLimit(env, 'advisory_requests', hash);
  const { availability: free, calendarUnavailable } = await availability(env, recipient, requestedDate, requestedDate, now);
  if (!(free[requestedDate] || []).includes(requestedTime)) throw ocupado();

  const createdAt = new Date().toISOString();
  const since = unaHoraAntes();
  let reference;
  try {
    reference = await insertWithReference(env, 'CITA', (ref) => env.DB.prepare(
      // Reserva atómica: sólo inserta si nadie ocupa ese horario en las agendas afectadas («ambos» ocupa la de la
      // Abogada Titular y la del Socio Director), si la conexión no pasó del límite por hora, si el correo no tiene ya
      // MAX_CITAS_VIGENTES citas vigentes y si en la última hora no entraron CITAS_POR_HORA. Todo en la misma sentencia,
      // para que una ráfaga no se lo salte.
      `INSERT INTO advisory_requests (reference, created_at, recipient, topic, requested_date, requested_time, name, email, phone,
        context, related_parties, third_party_declared, privacy_accepted, privacy_version, source, ip_hash, status)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, 1, ?16, ?12, ?13, 'pending'
       WHERE NOT EXISTS (SELECT 1 FROM advisory_requests WHERE requested_date = ?5 AND requested_time = ?6
         AND status IN ('pending','confirmed') AND (recipient = ?3 OR recipient = 'ambos' OR ?3 = 'ambos'))
       AND ${dentroDelLimite('advisory_requests', 13, 14)}
       AND (SELECT COUNT(*) FROM advisory_requests WHERE email = ?8 AND status IN ('pending','confirmed')
         AND requested_date >= ?15) < ${MAX_CITAS_VIGENTES}
       AND (SELECT COUNT(*) FROM advisory_requests WHERE created_at > ?14) < ${CITAS_POR_HORA}`,
    ).bind(ref, createdAt, recipient, topic, requestedDate, requestedTime, common.name, common.email, common.phone,
      context, common.relatedParties, common.source, hash, since, today, AVISO_VERSION));
  } catch (err) {
    if (/UNIQUE/i.test(String(err?.message || err))) throw ocupado();
    throw err;
  }
  if (!reference) {
    // No se insertó: se distingue si fue el límite por conexión, el tope de citas del correo o el horario.
    const motivo = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM advisory_requests WHERE ip_hash = ?1 AND created_at > ?2) AS envios,
              (SELECT COUNT(*) FROM advisory_requests WHERE email = ?3 AND status IN ('pending','confirmed') AND requested_date >= ?4) AS vigentes,
              (SELECT COUNT(*) FROM advisory_requests WHERE created_at > ?2) AS todas`,
    ).bind(hash, since, common.email, today).first();
    if ((motivo?.envios || 0) >= RATE_LIMIT_PER_HOUR) throw new HttpError(429, LIMITE_MSG);
    if ((motivo?.vigentes || 0) >= MAX_CITAS_VIGENTES) throw new HttpError(409, CITAS_VIGENTES_MSG);
    if ((motivo?.todas || 0) >= CITAS_POR_HORA) {
      // Sin datos de nadie: sólo avisa en Issues que la agenda llegó al tope.
      console.error('agenda_saturada', `${CITAS_POR_HORA} solicitudes en una hora`);
      throw new HttpError(503, AGENDA_SATURADA_MSG);
    }
    throw ocupado();
  }
  queuePanel(ctx, env, reference, 'cita');

  const row = { reference, recipient, topic, requestedDate, requestedTime, name: common.name, email: common.email, phone: common.phone };
  // Si Cal.com no respondió al consultar horarios, no se intenta la reserva: queda para confirmar a mano.
  const cal = !calConfigured(env, recipient) ? { status: 'not_configured', uid: null }
    : calendarUnavailable ? { status: 'sin_consulta', uid: null }
      : await calCreateBooking(env, recipient, row);
  const when = `${fechaLarga(requestedDate)}, ${horaTexto(requestedTime)}, hora de la Ciudad de México`;
  const firmText = [
    `Folio: ${reference}`, `Atención: ${RECIPIENTS[recipient]}`, `Tema: ${topic}`, `Horario solicitado: ${when}`,
    `Nombre: ${common.name}`, `Correo: ${common.email}`, common.phone ? `Teléfono: ${common.phone}` : null,
    common.relatedParties ? `Personas o empresas relacionadas: ${oneLine(common.relatedParties, 1500)}` : null,
    `Cal.com: ${cal.status === 'created' ? `reserva creada (${cal.uid}). Confírmala en Cal.com`
      : cal.status === 'sin_consulta' ? 'no respondió al consultar los horarios y no se creó la reserva. Este horario no se comparó con tu calendario, así que verifica que esté libre antes de confirmar'
        : cal.status === 'failed' ? 'no se pudo crear la reserva. Confirma la cita a mano' : 'sin conexión configurada. Confirma la cita a mano'}`,
    `Origen: ${common.source}`, '', context,
  ].filter((x) => x !== null).join('\n');
  const ATIENDE = { erika: 'Erika Berenice Milla Sánchez, Abogada Titular', socios: 'Yohualli Emiliano García Milla, Socio Director', ambos: 'la Abogada Titular y el Socio Director' };
  const ackText = [
    saludo(common.name), '',
    `Recibimos tu solicitud de asesoría por videollamada. Tu folio es ${reference}.`,
    `Pediste el ${when}. La cita es con ${ATIENDE[recipient]}.`,
    'Apartamos ese horario mientras te confirmamos. La confirmación y el enlace te llegan a este correo, o por WhatsApp si nos diste tu número.', '',
    'Si necesitas cambiar la cita, responde a este correo con tu folio.',
    'Pedir la cita no significa que ya aceptamos el asunto ni crea por sí solo una relación abogado-cliente.', '',
    'MILLA ABOGADOS',
  ].join('\n');
  const [firm, ack] = await Promise.all([
    sendEmail(env, { to: firmRecipients(env), subject: `Asesoría por videollamada · ${RECIPIENTS[recipient]} · ${requestedDate}, ${horaTexto(requestedTime)} · ${reference}`, text: firmText, replyTo: common.email }),
    enviarAcuse(env, 'advisory_requests', reference, common.email, `Tu solicitud de asesoría · ${reference}`, ackText),
  ]);
  await env.DB.prepare('UPDATE advisory_requests SET cal_status = ?1, cal_booking_uid = ?2, email_status = ?3 WHERE reference = ?4')
    .bind(cal.status, cal.uid, `firma:${firm};acuse:${ack}`, reference).run();
  return json(201, { ok: true, reference, delivery: { email: ack } });
}

async function handleApi(request, env, url, ctx) {
  const { pathname } = url;
  // HEAD se atiende como GET (el cuerpo se quita al responder); en admin cada ruta decide.
  const method = request.method === 'HEAD' ? 'GET' : request.method;
  if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, url, await ipHash(request, env), { verifyTurnstile, calCancelBooking, suprimirEnPanel, avisarEstadoAlPanel });
  if (pathname === '/api/config' && method === 'GET') {
    return json(200, { turnstileSiteKey: env.TURNSTILE_SECRET ? (env.TURNSTILE_SITE_KEY || '') : '' }, { 'cache-control': 'public, max-age=300' });
  }
  if (pathname === '/api/contact') return json(410, { ok: false, message: BUZON_RETIRADO });
  if (pathname === '/api/advisory') {
    if (method === 'GET') return handleAdvisoryGet(env, url);
    if (method === 'POST') return handleAdvisoryPost(request, env, url, ctx);
    return json(405, { ok: false, message: 'Método no permitido.' }, { allow: 'GET, HEAD, POST' });
  }
  return json(404, { ok: false, message: 'Recurso no encontrado.' });
}

// ---------- Cabeceras ----------
// wrangler dev atiende en http://localhost: ahí no se redirige a https.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "connect-src 'self'",
  'upgrade-insecure-requests',
].join('; ');

function cacheControl(pathname, contentType) {
  if (pathname.startsWith('/fonts/')) return 'public, max-age=31536000, immutable';
  if (/\.(png|jpg|jpeg|webp|avif|ico|svg)$/.test(pathname)) return 'public, max-age=2592000';
  if (/\.(css|js)$/.test(pathname)) return 'public, max-age=3600, must-revalidate';
  if (contentType.includes('text/html')) return 'public, max-age=0, must-revalidate';
  return null;
}

export function withSecurityHeaders(response, url, env) {
  const res = new Response(response.body, response);
  const h = res.headers;
  h.set('content-security-policy', CSP);
  h.set('strict-transport-security', 'max-age=63072000; includeSubDomains');
  h.set('x-content-type-options', 'nosniff');
  h.set('x-frame-options', 'DENY');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  h.set('cross-origin-opener-policy', 'same-origin');
  if (!url.pathname.startsWith('/api/')) {
    const cc = cacheControl(url.pathname, h.get('content-type') || '');
    if (cc && (response.status === 200 || response.status === 304)) h.set('cache-control', cc);
  }
  // Fuera del dominio final (p. ej. *.workers.dev) no se indexa, para no duplicar contenido.
  if ((env.SITE_HOST && url.hostname !== env.SITE_HOST) || url.pathname.startsWith('/bandeja')) h.set('x-robots-tag', 'noindex, nofollow');
  if (url.pathname.startsWith('/bandeja')) h.set('cache-control', 'no-store');
  return res;
}

// Las páginas anuncian el dominio final en sus etiquetas (canonical, og:url, og:image). Mientras se ven en otra dirección
// (workers.dev, antes de conectar el dominio), esas etiquetas apuntarían a un sitio que no abre y el enlace compartido por
// WhatsApp saldría sin imagen: aquí se cambian por la dirección desde la que se sirve la página. En el dominio final no
// se toca nada. HTMLRewriter sólo existe en el motor de Workers: lo comprueba tools/arranque.mjs, no las pruebas en Node.
export function direccionesPropias(response, url, env) {
  if (!env.SITE_HOST || url.hostname === env.SITE_HOST || !response.body || typeof HTMLRewriter === 'undefined'
      || !(response.headers.get('content-type') || '').includes('text/html')) return response;
  const final = `https://${env.SITE_HOST}`;
  const cambia = (atributo) => ({
    element(el) {
      const v = el.getAttribute(atributo);
      if (v === final || v?.startsWith(`${final}/`)) el.setAttribute(atributo, url.origin + v.slice(final.length));
    },
  });
  return new HTMLRewriter().on('link[rel="canonical"]', cambia('href')).on('meta[property="og:url"]', cambia('content'))
    .on('meta[property="og:image"]', cambia('content')).on('meta[name="twitter:image"]', cambia('content')).transform(response);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // www y los dominios anteriores (HOSTS_ANTERIORES, separados por comas) van al dominio de la firma en un solo salto, con
    // la misma ruta y consulta. Va antes del cambio a https para no encadenar dos redirecciones.
    const anteriores = (env.HOSTS_ANTERIORES || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (env.SITE_HOST && url.hostname !== env.SITE_HOST && [`www.${env.SITE_HOST}`, ...anteriores].includes(url.hostname)) {
      url.hostname = env.SITE_HOST;
      url.protocol = 'https:';
      url.port = '';
      return Response.redirect(url.toString(), 301);
    }
    if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    let response;
    if (url.pathname.startsWith('/api/')) {
      try {
        response = await handleApi(request, env, url, ctx);
      } catch (err) {
        if (err instanceof HttpError || err instanceof AdminError) response = json(err.status, { ok: false, message: err.message, ...(err.code ? { code: err.code } : {}) });
        else {
          console.error('api_error', url.pathname, err?.message || err);
          response = json(500, { ok: false, message: 'No pudimos completar tu solicitud. Intenta de nuevo o escríbenos por WhatsApp.' });
        }
      }
    } else {
      response = direccionesPropias(await env.ASSETS.fetch(request), url, env);
      // /index.html, /servicios/fiscal.html o /servicios/fiscal/ llevan a la URL limpia: redirección permanente (301)
      // en lugar del 307 de los assets, para que los buscadores consoliden una sola dirección.
      const location = response.headers.get('location');
      if (response.status === 307 && location && (request.method === 'GET' || request.method === 'HEAD')) {
        const destino = new URL(location, url);
        if (destino.origin === url.origin) return withSecurityHeaders(Response.redirect(destino.toString(), 301), url, env);
      }
    }
    if (request.method === 'HEAD' && response.body) response = new Response(null, response);
    return withSecurityHeaders(response, url, env);
  },
  // Cada hora (ver triggers.crons en wrangler.jsonc): limpieza de datos técnicos y supresión por plazo de conservación
  // (que no se propaga al Panel), después las supresiones ARCO que el Panel todavía no confirma y, en paralelo, el
  // reintento de lo que no llegó al Panel y de los cambios de estado que todavía no muestra.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanup(env).catch((err) => console.error('limpieza_fallida', err?.message || err))
      .then(() => reintentarSupresionPanel(env))
      .catch((err) => console.error('panel_supresion_reintento', err?.name || 'error')));
    ctx.waitUntil(reintentarPanel(env).catch((err) => console.error('panel_reintento', err?.name || 'error'))
      .then(() => reintentarEstadoPanel(env))
      .catch((err) => console.error('panel_estado_reintento', err?.name || 'error')));
  },
};
