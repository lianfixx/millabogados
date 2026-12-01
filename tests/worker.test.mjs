// Pruebas del Worker con una D1 simulada sobre node:sqlite (Node 22.13+ / 24).
// Ejecutar: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { bookingWindow, SLOTS } from '../src/worker.js';

const MIGRATION = ['0001_inicial.sql'].map((f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8')).join('\n');

function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION);
  const stmt = (sql, params = []) => ({
    bind: (...p) => stmt(sql, p),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => { const r = db.prepare(sql).run(...params); return { success: true, meta: { changes: r.changes } }; },
  });
  return { prepare: (sql) => stmt(sql), _db: db };
}

const ASSETS = { fetch: async () => new Response('<!doctype html><title>x</title>', { headers: { 'content-type': 'text/html' } }) };
let env;
let calls;
const realFetch = globalThis.fetch;

function mockFetch(handlers) {
  calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    calls.push({ url, init });
    for (const [prefix, fn] of handlers) if (url.startsWith(prefix)) return fn(url, init);
    throw new Error(`fetch inesperado: ${url}`);
  };
}

beforeEach(() => {
  globalThis.fetch = realFetch;
  env = { DB: makeD1(), ASSETS, SITE_HOST: 'millabogados.mx', MAIL_TO: 'socios@millabogados.com' };
  mockFetch([]);
});

const ORIGIN = 'https://millabogados.mx';
const req = (path, { method = 'GET', body, headers = {} } = {}) => new Request(ORIGIN + path, {
  method,
  headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const call = async (path, opts) => { const res = await worker.fetch(req(path, opts), env); return { res, data: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }; };

const contact = (over = {}) => ({
  category: 'Consulta inicial', matter: 'Fiscal', name: 'Persona Ficticia', email: 'persona@example.com', phone: '+52 55 0000 0000',
  message: 'El 12 de junio de 2026 recibí una notificación ficticia de prueba. Necesito saber qué opciones tengo y qué plazos aplican.',
  relatedParties: 'Empresa Ficticia SA', thirdPartyDataDeclared: true, privacyAccepted: true, company: '', turnstileToken: '', source: 'Directo', ...over,
});
const firstOpenSlot = () => {
  let d = bookingWindow().min;
  while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); d = x.toISOString().slice(0, 10); }
  return d;
};
const advisory = (over = {}) => ({
  name: 'Persona Ficticia', email: 'persona@example.com', phone: '', recipient: 'erika', topic: 'Fiscal',
  context: 'Síntesis ficticia del asunto para la prueba.', requestedDate: firstOpenSlot(), requestedTime: '09:00',
  company: '', privacyAccepted: true, turnstileToken: '', source: 'Directo', relatedParties: '', thirdPartyDataDeclared: true, ...over,
});

test('buzón: registra el mensaje con folio y lo guarda en D1', async () => {
  const { res, data } = await call('/api/contact', { method: 'POST', body: contact() });
  assert.equal(res.status, 201);
  assert.match(data.reference, /^FOLIO-\d{8}-[A-Z2-9]{4}$/);
  assert.equal(data.delivery.email, 'not_configured');
  const row = env.DB._db.prepare('SELECT * FROM contact_messages').get();
  assert.equal(row.reference, data.reference);
  assert.equal(row.matter, 'Fiscal');
  assert.equal(row.ip_hash.length, 32);
  assert.notEqual(row.ip_hash, '203.0.113.7');
});

test('buzón: rechaza campo trampa, mensaje corto, sin aviso de privacidad y categoría inventada', async () => {
  for (const body of [contact({ company: 'bot' }), contact({ message: 'corto' }), contact({ privacyAccepted: false }), contact({ category: 'Otra' }), contact({ email: 'no-es-correo' })]) {
    const { res } = await call('/api/contact', { method: 'POST', body });
    assert.equal(res.status, 400);
  }
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM contact_messages').get().n, 0);
});

test('buzón: exige Turnstile cuando hay secreto y respeta su veredicto', async () => {
  env.TURNSTILE_SECRET = 'prueba';
  let verdict = false;
  mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: verdict })]]);
  let r = await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) });
  assert.equal(r.res.status, 403);
  verdict = true;
  r = await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) });
  assert.equal(r.res.status, 201);
  r = await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: '' }) });
  assert.equal(r.res.status, 403, 'sin token no debe consultar ni aceptar');
});

test('turnstile: rechaza token de otro dominio o de otro formulario y avisa si el servicio no responde', async () => {
  env.TURNSTILE_SECRET = 'prueba';
  let reply = { success: true, hostname: 'otro.example', action: 'contacto' };
  mockFetch([['https://challenges.cloudflare.com/', async () => (reply ? Response.json(reply) : Promise.reject(new Error('caído')))]]);
  assert.equal((await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) })).res.status, 403, 'dominio distinto');
  reply = { success: true, hostname: 'millabogados.mx', action: 'cita' };
  assert.equal((await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) })).res.status, 403, 'token de la agenda usado en el buzón');
  reply = { success: true, hostname: 'millabogados.mx', action: 'contacto' };
  assert.equal((await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) })).res.status, 201);
  const sent = calls.find((c) => c.url.includes('siteverify'));
  assert.ok(sent.init.body.get('idempotency_key'), 'envía clave de idempotencia');
  reply = null;
  assert.equal((await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) })).res.status, 503);
});

test('buzón: rechaza otro origen y contenido que no es JSON', async () => {
  let r = await call('/api/contact', { method: 'POST', body: contact(), headers: { origin: 'https://evil.example' } });
  assert.equal(r.res.status, 403);
  const res = await worker.fetch(new Request(ORIGIN + '/api/contact', { method: 'POST', headers: { 'content-type': 'text/plain', origin: ORIGIN }, body: 'x' }), env);
  assert.equal(res.status, 415);
});

test('buzón: limita a 5 envíos por hora desde la misma conexión', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/contact', { method: 'POST', body: contact() })).res.status, 201);
  assert.equal((await call('/api/contact', { method: 'POST', body: contact() })).res.status, 429);
});

test('buzón: envía aviso a la firma y acuse al remitente con Resend cuando está configurado', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <avisos@millabogados.mx>';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  const { data } = await call('/api/contact', { method: 'POST', body: contact() });
  assert.equal(data.delivery.email, 'sent');
  const tos = calls.map((c) => JSON.parse(c.init.body).to[0]).sort();
  assert.deepEqual(tos, ['persona@example.com', 'socios@millabogados.com']);
  const firm = calls.map((c) => JSON.parse(c.init.body)).find((b) => b.to[0] === 'socios@millabogados.com');
  assert.equal(firm.reply_to, 'persona@example.com');
  assert.match(firm.text, /Materia: Fiscal/);
});

test('agenda: devuelve horarios hábiles dentro de la ventana y rechaza rangos inválidos', async () => {
  const win = bookingWindow();
  const { res, data } = await call(`/api/advisory?recipient=erika&start=${win.min}&end=${win.max}`);
  assert.equal(res.status, 200);
  assert.equal(data.source, 'local');
  for (const [date, times] of Object.entries(data.availability)) {
    assert.ok(date >= win.min && date <= win.max);
    assert.ok(![0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()), 'sin fines de semana');
    assert.deepEqual(times, SLOTS);
  }
  assert.equal((await call('/api/advisory?recipient=nadie&start=2026-01-01&end=2026-01-02')).res.status, 400);
  assert.equal((await call('/api/advisory?recipient=erika&start=2026-02-30&end=2026-03-01')).res.status, 400);
});

test('agenda: registra la solicitud, ocupa el horario y «ambos» bloquea las dos agendas', async () => {
  const body = advisory();
  const first = await call('/api/advisory', { method: 'POST', body });
  assert.equal(first.res.status, 201);
  assert.match(first.data.reference, /^CITA-\d{8}-[A-Z2-9]{4}$/);
  const again = await call('/api/advisory', { method: 'POST', body: advisory({ email: 'otra@example.com' }) });
  assert.equal(again.res.status, 409, 'el mismo horario no se puede tomar dos veces');
  const d = body.requestedDate;
  const erika = (await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`)).data.availability[d];
  const socios = (await call(`/api/advisory?recipient=socios&start=${d}&end=${d}`)).data.availability[d];
  const ambos = (await call(`/api/advisory?recipient=ambos&start=${d}&end=${d}`)).data.availability[d];
  assert.ok(!erika.includes('09:00'));
  assert.ok(socios.includes('09:00'), 'la agenda del Socio Director sigue libre');
  assert.ok(!ambos.includes('09:00'), 'la coordinación conjunta requiere ambas agendas');
});

test('agenda: rechaza fin de semana, horario fuera de catálogo, tema ajeno y fecha fuera de ventana', async () => {
  let sat = bookingWindow().min;
  while (new Date(`${sat}T12:00:00Z`).getUTCDay() !== 6) { const x = new Date(`${sat}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); sat = x.toISOString().slice(0, 10); }
  for (const body of [advisory({ requestedDate: sat }), advisory({ requestedTime: '10:00' }), advisory({ topic: 'Alianzas estratégicas' }), advisory({ requestedDate: '2020-01-06' })]) {
    assert.equal((await call('/api/advisory', { method: 'POST', body })).res.status, 400);
  }
});

test('agenda: con Cal.com usa sus horarios y crea la reserva en UTC', async () => {
  env.CAL_API_KEY = 'cal_prueba';
  env.CAL_EVENT_ERIKA = '123';
  const d = firstOpenSlot();
  mockFetch([
    ['https://api.cal.com/v2/slots', async () => Response.json({ status: 'success', data: { [d]: [{ start: `${d}T11:00:00.000-06:00` }, { start: `${d}T16:00:00.000-06:00` }] } })],
    ['https://api.cal.com/v2/bookings', async () => Response.json({ status: 'success', data: { uid: 'bk_1' } })],
  ]);
  const avail = await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`);
  assert.equal(avail.data.source, 'calendar');
  assert.deepEqual(avail.data.availability[d], ['11:00', '16:00']);
  const slotsCall = calls.find((c) => c.url.startsWith('https://api.cal.com/v2/slots'));
  assert.equal(slotsCall.init.headers['cal-api-version'], '2024-09-04');
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '09:00' }) })).res.status, 409);
  const ok = await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '11:00', phone: '+52 55 1234 5678' }) });
  assert.equal(ok.res.status, 201);
  const booking = calls.find((c) => c.url === 'https://api.cal.com/v2/bookings');
  const sent = JSON.parse(booking.init.body);
  assert.equal(sent.start, new Date(`${d}T17:00:00Z`).toISOString(), '11:00 en CDMX es 17:00 UTC');
  assert.equal(sent.eventTypeId, 123);
  assert.equal(sent.attendee.phoneNumber, '+525512345678');
  const row = env.DB._db.prepare('SELECT cal_status, cal_booking_uid FROM advisory_requests').get();
  assert.deepEqual({ ...row }, { cal_status: 'created', cal_booking_uid: 'bk_1' });
});

test('agenda: si Cal.com falla al consultar, no ofrece horarios inventados', async () => {
  env.CAL_API_KEY = 'cal_prueba';
  env.CAL_EVENT_ERIKA = '123';
  mockFetch([['https://api.cal.com/', async () => new Response('fallo', { status: 500 })]]);
  const d = firstOpenSlot();
  assert.equal((await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`)).res.status, 502);
});

test('sitio: cabeceras de seguridad, noindex fuera del dominio final y www → dominio', async () => {
  let res = await worker.fetch(new Request('https://millabogados.mx/'), env);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-robots-tag'), null);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  res = await worker.fetch(new Request('https://millabogados.milla-abogados.workers.dev/'), env);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  res = await worker.fetch(new Request('https://www.millabogados.mx/servicios/fiscal?x=1'), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://millabogados.mx/servicios/fiscal?x=1');
});

test('config: no publica la clave de Turnstile si falta el secreto', async () => {
  env.TURNSTILE_SITE_KEY = '0x4AAA';
  assert.equal((await call('/api/config')).data.turnstileSiteKey, '');
  env.TURNSTILE_SECRET = 's';
  assert.equal((await call('/api/config')).data.turnstileSiteKey, '0x4AAA');
  assert.equal((await call('/api/nada')).res.status, 404);
});
