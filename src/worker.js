// MILLA ABOGADOS · Worker de Cloudflare.
// Sirve el sitio estático de ./public y atiende /api/*: Buzón Jurídico,
// agenda de asesoría virtual (con Cal.com si está configurado) y configuración pública.
// Variables y secretos: ver docs/CLOUDFLARE.md. Ningún secreto vive en el repositorio.

import { handleAdmin, AdminError, cleanup } from './admin.js';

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
export const CATEGORIES = ['Consulta inicial', 'Sugerencia para la firma', 'Seguimiento de atención', 'Alianza o asunto corporativo'];
export const MATTERS = ['Corporativo', 'Civil y Familiar', 'Laboral y Mercantil', 'Fiscal', 'Amparo', 'Otra / Por identificar'];

const MAX_BODY = 32 * 1024;
const RATE_LIMIT_PER_HOUR = 5;
const BOOKING_WINDOW_DAYS = 29;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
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
  if (text.length > max) throw new HttpError(400, 'Uno de los campos excede la longitud permitida.');
  return text;
};
const oneLine = (value, max) => cleanText(value, max).replace(/\s+/g, ' ');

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
const isIsoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const isWeekday = (isoDate) => { const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay(); return day !== 0 && day !== 6; };
export const bookingWindow = (now = new Date()) => {
  const today = mxToday(now);
  return { min: addDays(today, 1), max: addDays(today, BOOKING_WINDOW_DAYS) };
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
// Huella seudonimizada (SHA-256 con sal secreta) de la conexión; sin HASH_SALT se usa una sal fija, sólo en pruebas.
const ipHash = async (request, env) => (await sha256Hex(`${env.HASH_SALT || 'millabogados'}|${ipKey(clientIp(request))}`)).slice(0, 32);

const FOLIO_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeReference(prefix, now = new Date()) {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const code = [...bytes].map((b) => FOLIO_ALPHABET[b % FOLIO_ALPHABET.length]).join('');
  return `${prefix}-${mxToday(now).replaceAll('-', '')}-${code}`;
}

async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Formato de envío no admitido.');
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY) throw new HttpError(413, 'El mensaje es demasiado extenso.');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'El mensaje es demasiado extenso.');
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('shape');
    return data;
  } catch {
    throw new HttpError(400, 'No fue posible leer la solicitud.');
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
  if (!env.TURNSTILE_SECRET) return { ok: true, skipped: true };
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

const TURNSTILE_FAILED = 'No fue posible validar la verificación de seguridad. Complétala de nuevo; tus datos permanecen guardados.';
const TURNSTILE_DOWN = 'La verificación de seguridad no respondió. Intenta de nuevo en un momento; tus datos permanecen guardados.';

export async function sendEmail(env, { to, subject, text, replyTo }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || !to?.length) return 'not_configured';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 180), text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    return res.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

const firmRecipients = (env) => String(env.MAIL_TO || '').split(',').map((s) => s.trim()).filter((s) => EMAIL_RE.test(s));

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
      headers: { authorization: `Bearer ${env.CAL_API_KEY}`, 'cal-api-version': '2024-08-13', 'content-type': 'application/json' },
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
      headers: { authorization: `Bearer ${env.CAL_API_KEY}`, 'cal-api-version': '2024-08-13', 'content-type': 'application/json' },
      body: JSON.stringify({
        eventTypeId: calEventId(env, recipient),
        start: slotToUtc(row.requestedDate, row.requestedTime),
        attendee,
        metadata: { folio: row.reference, tema: row.topic.slice(0, 120) },
      }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data?.data?.uid ? { status: 'created', uid: String(data.data.uid) } : { status: 'failed', uid: null };
  } catch {
    return { status: 'failed', uid: null };
  }
}

// ---------- Base de datos ----------
async function enforceRateLimit(env, table, hash) {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ?1 AND created_at > ?2`)
    .bind(hash, new Date(Date.now() - 3600_000).toISOString()).first();
  if ((row?.n || 0) >= RATE_LIMIT_PER_HOUR) {
    throw new HttpError(429, 'Recibimos varias solicitudes desde tu conexión. Intenta de nuevo en una hora o escríbenos por WhatsApp.');
  }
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
  const cal = calConfigured(env, recipient) ? await calFreeSlots(env, recipient, from, to) : null;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isWeekday(d)) continue;
    const free = SLOTS.filter((t) => !taken.has(`${d} ${t}`) && (!cal || cal[d]?.has(t)));
    if (free.length) result[d] = free;
  }
  return { availability: result, source: cal ? 'calendar' : 'local' };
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
  throw new HttpError(500, 'No fue posible generar el folio. Intenta de nuevo.');
}

// ---------- Validación ----------
// Canal por el que llegó la persona: sólo categorías fijas, nunca texto libre (ver Aviso de Privacidad, sección 02).
const SOURCES = new Set(['Directo', 'Google', 'Instagram', 'LinkedIn', 'WhatsApp', 'TikTok', 'Referencia web', 'Otro']);
function validateCommon(body) {
  if (body.sitio || body.company) throw new HttpError(400, 'No fue posible registrar la solicitud.'); // campo trampa
  const name = oneLine(body.name, 120);
  const email = oneLine(body.email, 180).toLowerCase();
  const phone = oneLine(body.phone, 40);
  if (name.length < 2) throw new HttpError(400, 'Escribe tu nombre completo.');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Escribe un correo válido para responderte.');
  if (phone && !PHONE_RE.test(phone)) throw new HttpError(400, 'Revisa el teléfono: usa sólo números, espacios y el signo +.');
  if (body.privacyAccepted !== true) throw new HttpError(400, 'Para continuar debes aceptar el Aviso de Privacidad.');
  return {
    name, email, phone,
    relatedParties: cleanText(body.relatedParties, 1500),
    thirdPartyDataDeclared: body.thirdPartyDataDeclared === true,
    source: SOURCES.has(body.source) ? body.source : 'Otro',
  };
}

// ---------- Rutas ----------
async function handleContact(request, env, url) {
  assertSameOrigin(request, url);
  const body = await readJson(request);
  const common = validateCommon(body);
  const category = oneLine(body.category, 60);
  if (!CATEGORIES.includes(category)) throw new HttpError(400, 'Elige el tipo de mensaje.');
  const isConsultation = category === 'Consulta inicial';
  const matter = isConsultation ? oneLine(body.matter, 60) : '';
  if (isConsultation && !MATTERS.includes(matter)) throw new HttpError(400, 'Elige la materia del asunto.');
  if (isConsultation && !common.thirdPartyDataDeclared) throw new HttpError(400, 'Confirma la declaración sobre datos de terceras personas.');
  const message = cleanText(body.message, 7000);
  if (message.length < 80) throw new HttpError(400, 'Describe los hechos con al menos 80 caracteres para poder revisarlos.');

  const ts = await verifyTurnstile(env, body.turnstileToken, request, 'contacto');
  if (!ts.ok) throw new HttpError(ts.unavailable ? 503 : 403, ts.unavailable ? TURNSTILE_DOWN : TURNSTILE_FAILED);

  const hash = await ipHash(request, env);
  await enforceRateLimit(env, 'contact_messages', hash);
  const createdAt = new Date().toISOString();
  const reference = await insertWithReference(env, 'FOLIO', (ref) => env.DB.prepare(
    `INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message, related_parties,
      third_party_declared, privacy_accepted, source, ip_hash, status)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1, ?11, ?12, 'nuevo')`,
  ).bind(ref, createdAt, category, matter, common.name, common.email, common.phone, message, common.relatedParties,
    common.thirdPartyDataDeclared ? 1 : 0, common.source, hash));

  const firmText = [
    `Folio: ${reference}`, `Tipo: ${category}`, matter ? `Materia: ${matter}` : null,
    `Nombre: ${common.name}`, `Correo: ${common.email}`, common.phone ? `Teléfono: ${common.phone}` : null,
    common.relatedParties ? `Personas o empresas relacionadas: ${common.relatedParties}` : null,
    `Origen: ${common.source}`, '', message,
  ].filter((x) => x !== null).join('\n');
  const ackText = [
    `Hola, ${common.name}:`, '',
    `Recibimos tu mensaje en el Buzón Jurídico de MILLA ABOGADOS con el folio ${reference}.`,
    'Te responderemos a este correo. Si necesitas agregar información, responde citando tu folio.', '',
    'El primer contacto no implica aceptación del asunto ni crea por sí solo una relación abogado–cliente.',
    'No envíes contraseñas, identificaciones completas ni documentos sensibles por este medio.', '',
    'MILLA ABOGADOS',
  ].join('\n');
  const [firm, ack] = await Promise.all([
    sendEmail(env, { to: firmRecipients(env), subject: `Buzón Jurídico · ${category} · ${reference}`, text: firmText, replyTo: common.email }),
    sendEmail(env, { to: [common.email], subject: `Recibimos tu mensaje · ${reference}`, text: ackText }),
  ]);
  await env.DB.prepare('UPDATE contact_messages SET email_status = ?1 WHERE reference = ?2').bind(`firma:${firm};acuse:${ack}`, reference).run();
  return json(201, { ok: true, reference, delivery: { email: ack } });
}

async function handleAdvisoryGet(env, url) {
  const recipient = url.searchParams.get('recipient') || '';
  const start = url.searchParams.get('start') || '';
  const end = url.searchParams.get('end') || '';
  if (!RECIPIENTS[recipient] || !isIsoDate(start) || !isIsoDate(end) || start > end || addDays(start, 31) < end) {
    throw new HttpError(400, 'Rango inválido.');
  }
  const data = await availability(env, recipient, start, end);
  return json(200, { ok: true, ...data }, { 'cache-control': 'no-store' });
}

async function handleAdvisoryPost(request, env, url) {
  assertSameOrigin(request, url);
  const body = await readJson(request);
  const common = validateCommon(body);
  const recipient = oneLine(body.recipient, 20);
  if (!RECIPIENTS[recipient]) throw new HttpError(400, 'Elige con quién deseas la videollamada.');
  const topic = oneLine(body.topic, 80);
  if (!TOPICS[recipient].includes(topic)) throw new HttpError(400, 'Elige el tema de la conversación.');
  const context = cleanText(body.context, 5000);
  if (context.length < 20) throw new HttpError(400, 'Comparte una síntesis del asunto de al menos 20 caracteres.');
  if (!common.thirdPartyDataDeclared) throw new HttpError(400, 'Confirma la declaración sobre datos de terceras personas.');
  const requestedDate = String(body.requestedDate || '');
  const requestedTime = String(body.requestedTime || '');
  const win = bookingWindow();
  if (!isIsoDate(requestedDate) || !SLOTS.includes(requestedTime) || !isWeekday(requestedDate)
      || requestedDate < win.min || requestedDate > win.max) {
    throw new HttpError(400, 'Selecciona una fecha y un horario disponibles.');
  }

  const ts = await verifyTurnstile(env, body.turnstileToken, request, 'cita');
  if (!ts.ok) throw new HttpError(ts.unavailable ? 503 : 403, ts.unavailable ? TURNSTILE_DOWN : TURNSTILE_FAILED);

  const hash = await ipHash(request, env);
  await enforceRateLimit(env, 'advisory_requests', hash);
  const { availability: free } = await availability(env, recipient, requestedDate, requestedDate);
  if (!(free[requestedDate] || []).includes(requestedTime)) {
    throw new HttpError(409, 'Ese horario acaba de ocuparse. Elige otro; tus datos permanecen guardados.');
  }

  const createdAt = new Date().toISOString();
  let reference;
  try {
    reference = await insertWithReference(env, 'CITA', (ref) => env.DB.prepare(
      // Reserva atómica: sólo inserta si nadie ocupa ese horario en las agendas afectadas
      // («ambos» ocupa la de la Abogada Titular y la del Socio Director).
      `INSERT INTO advisory_requests (reference, created_at, recipient, topic, requested_date, requested_time, name, email, phone,
        context, related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, 1, ?12, ?13, 'pending'
       WHERE NOT EXISTS (SELECT 1 FROM advisory_requests WHERE requested_date = ?5 AND requested_time = ?6
         AND status IN ('pending','confirmed') AND (recipient = ?3 OR recipient = 'ambos' OR ?3 = 'ambos'))`,
    ).bind(ref, createdAt, recipient, topic, requestedDate, requestedTime, common.name, common.email, common.phone,
      context, common.relatedParties, common.source, hash));
  } catch (err) {
    if (/UNIQUE/i.test(String(err?.message || err))) throw new HttpError(409, 'Ese horario acaba de ocuparse. Elige otro; tus datos permanecen guardados.');
    throw err;
  }
  if (!reference) throw new HttpError(409, 'Ese horario acaba de ocuparse. Elige otro; tus datos permanecen guardados.');

  const row = { reference, recipient, topic, requestedDate, requestedTime, name: common.name, email: common.email, phone: common.phone };
  const cal = calConfigured(env, recipient) ? await calCreateBooking(env, recipient, row) : { status: 'not_configured', uid: null };
  const when = `${requestedDate} · ${requestedTime} h (Ciudad de México)`;
  const firmText = [
    `Folio: ${reference}`, `Atención: ${RECIPIENTS[recipient]}`, `Tema: ${topic}`, `Horario solicitado: ${when}`,
    `Nombre: ${common.name}`, `Correo: ${common.email}`, common.phone ? `Teléfono: ${common.phone}` : null,
    common.relatedParties ? `Personas o empresas relacionadas: ${common.relatedParties}` : null,
    `Cal.com: ${cal.status === 'created' ? `reserva creada (${cal.uid}); confírmala en Cal.com` : cal.status === 'failed' ? 'no se pudo crear la reserva; confirmar manualmente' : 'sin conexión configurada; confirmar manualmente'}`,
    `Origen: ${common.source}`, '', context,
  ].filter((x) => x !== null).join('\n');
  const ackText = [
    `Hola, ${common.name}:`, '',
    `Registramos tu solicitud de asesoría virtual con el folio ${reference}.`,
    `Horario propuesto: ${when}.`,
    'El horario queda reservado provisionalmente. Te confirmaremos la cita y el enlace de videollamada a este correo.', '',
    'Si necesitas cambiarla, responde a este correo citando tu folio.',
    'El primer contacto no implica aceptación del asunto ni crea por sí solo una relación abogado–cliente.', '',
    'MILLA ABOGADOS',
  ].join('\n');
  const [firm, ack] = await Promise.all([
    sendEmail(env, { to: firmRecipients(env), subject: `Asesoría virtual · ${RECIPIENTS[recipient]} · ${requestedDate} ${requestedTime} · ${reference}`, text: firmText, replyTo: common.email }),
    sendEmail(env, { to: [common.email], subject: `Solicitud de asesoría registrada · ${reference}`, text: ackText }),
  ]);
  await env.DB.prepare('UPDATE advisory_requests SET cal_status = ?1, cal_booking_uid = ?2, email_status = ?3 WHERE reference = ?4')
    .bind(cal.status, cal.uid, `firma:${firm};acuse:${ack}`, reference).run();
  return json(201, { ok: true, reference, delivery: { email: ack } });
}

async function handleApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;
  if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, url, await ipHash(request, env), { verifyTurnstile, calCancelBooking });
  if (pathname === '/api/config' && method === 'GET') {
    return json(200, { turnstileSiteKey: env.TURNSTILE_SECRET ? (env.TURNSTILE_SITE_KEY || '') : '' }, { 'cache-control': 'public, max-age=300' });
  }
  if (pathname === '/api/contact') {
    if (method !== 'POST') return json(405, { ok: false, message: 'Método no permitido.' }, { allow: 'POST' });
    return handleContact(request, env, url);
  }
  if (pathname === '/api/advisory') {
    if (method === 'GET') return handleAdvisoryGet(env, url);
    if (method === 'POST') return handleAdvisoryPost(request, env, url);
    return json(405, { ok: false, message: 'Método no permitido.' }, { allow: 'GET, POST' });
  }
  return json(404, { ok: false, message: 'Recurso no encontrado.' });
}

// ---------- Cabeceras ----------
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
    if (cc && response.status === 200) h.set('cache-control', cc);
  }
  // Fuera del dominio final (p. ej. *.workers.dev) no se indexa, para no duplicar contenido.
  if ((env.SITE_HOST && url.hostname !== env.SITE_HOST) || url.pathname.startsWith('/bandeja')) h.set('x-robots-tag', 'noindex, nofollow');
  if (url.pathname.startsWith('/bandeja')) h.set('cache-control', 'no-store');
  return res;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (env.SITE_HOST && url.hostname === `www.${env.SITE_HOST}`) {
      url.hostname = env.SITE_HOST;
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    let response;
    if (url.pathname.startsWith('/api/')) {
      try {
        response = await handleApi(request, env, url);
      } catch (err) {
        if (err instanceof HttpError || err instanceof AdminError) response = json(err.status, { ok: false, message: err.message });
        else {
          console.error('api_error', url.pathname, err?.message || err);
          response = json(500, { ok: false, message: 'No fue posible completar la solicitud. Intenta de nuevo o escríbenos por WhatsApp.' });
        }
      }
    } else {
      response = await env.ASSETS.fetch(request);
    }
    return withSecurityHeaders(response, url, env);
  },
  // Limpieza de datos técnicos cada hora (ver triggers.crons en wrangler.jsonc).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanup(env).catch((err) => console.error('limpieza_fallida', err?.message || err)));
  },
};
