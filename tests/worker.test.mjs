// Pruebas del Worker con una D1 simulada sobre node:sqlite (Node 22.13+ / 24).
// Ejecutar: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHmac, randomBytes } from 'node:crypto';
import worker, { bookingWindow, SLOTS, diasInhabiles, isClosedDay, entregarAlPanel } from '../src/worker.js';
import { hashPassword, cleanup } from '../src/admin.js';

const MIGRATION_FILES = ['0001_inicial.sql', '0002_bandeja.sql', '0003_supresion_y_estados.sql', '0004_panel.sql'];
const readMigration = (f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
const MIGRATION = MIGRATION_FILES.map(readMigration).join('\n');

function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION);
  const stmt = (sql, params = []) => ({
    bind: (...p) => stmt(sql, p),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => { const r = db.prepare(sql).run(...params); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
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
  env = { DB: makeD1(), ASSETS, SITE_HOST: 'millabogados.mx', MAIL_TO: 'socios@millabogados.com', BANDEJA_SIN_TURNSTILE: '1' };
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
  while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) || isClosedDay(d)) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); d = x.toISOString().slice(0, 10); }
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
  mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: verdict, hostname: 'millabogados.mx', action: 'contacto' })]]);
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

test('agenda: si Cal.com falla, sigue con la agenda local, lo indica y no intenta la reserva', async () => {
  env.CAL_API_KEY = 'cal_prueba';
  env.CAL_EVENT_ERIKA = '123';
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <avisos@millabogados.mx>';
  mockFetch([
    ['https://api.cal.com/', async () => new Response('fallo', { status: 500 })],
    ['https://api.resend.com/emails', async () => Response.json({ id: 'x' })],
  ]);
  const d = firstOpenSlot();
  const avail = await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`);
  assert.equal(avail.res.status, 200);
  assert.equal(avail.data.source, 'local');
  assert.equal(avail.data.calendarUnavailable, true);
  assert.deepEqual(avail.data.availability[d], SLOTS);
  const ok = await call('/api/advisory', { method: 'POST', body: advisory() });
  assert.equal(ok.res.status, 201);
  assert.ok(!calls.some((c) => c.url === 'https://api.cal.com/v2/bookings'), 'no intenta crear la reserva');
  const row = env.DB._db.prepare('SELECT cal_status FROM advisory_requests').get();
  assert.equal(row.cal_status, 'sin_consulta', 'queda para confirmar a mano y distinto de una reserva fallida');
  const firm = calls.filter((c) => c.url.startsWith('https://api.resend.com/')).map((c) => JSON.parse(c.init.body)).find((b) => b.to[0] === 'socios@millabogados.com');
  assert.match(firm.text, /no se comparó con tu calendario: verifica que esté libre antes de confirmar/);
  mockFetch([['https://api.cal.com/', async () => Promise.reject(new DOMException('tiempo', 'TimeoutError'))]]);
  assert.equal((await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`)).data.source, 'local', 'un tiempo agotado tampoco rompe la agenda');
});

test('servicios externos: Resend y Cal.com llevan límite de tiempo', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <avisos@millabogados.mx>';
  env.CAL_API_KEY = 'cal_prueba';
  env.CAL_EVENT_ERIKA = '123';
  const d = firstOpenSlot();
  mockFetch([
    ['https://api.resend.com/emails', async () => Response.json({ id: 'x' })],
    ['https://api.cal.com/v2/slots', async () => Response.json({ status: 'success', data: { [d]: [{ start: `${d}T09:00:00.000-06:00` }] } })],
    ['https://api.cal.com/v2/bookings', async () => Response.json({ status: 'success', data: { uid: 'bk_t' } })],
  ]);
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory() })).res.status, 201);
  for (const prefix of ['https://api.resend.com/emails', 'https://api.cal.com/v2/slots', 'https://api.cal.com/v2/bookings']) {
    const c = calls.find((x) => x.url.startsWith(prefix));
    assert.ok(c?.init.signal instanceof AbortSignal, `${prefix} sin límite de tiempo`);
  }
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

// ---------- Bandeja privada ----------
async function addAdmin(email = 'titular@example.com', password = 'Contrasena-segura-1', role = 'titular') {
  env.DB._db.prepare("INSERT INTO admin_users (email, name, role, password_hash, active, created_at, password_changed_at) VALUES (?, 'Titular de prueba', ?, ?, 1, '2026-01-01', '2026-01-01')")
    .run(email, role, await hashPassword(password));
}
async function adminLogin(email = 'titular@example.com', password = 'Contrasena-segura-1') {
  const res = await worker.fetch(req('/api/admin/login', { method: 'POST', body: { email, password } }), env);
  const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
  return { res, cookie };
}
const adm = (path, cookie, opts = {}) => call(path, { ...opts, headers: { cookie, ...(opts.headers || {}) } });

test('bandeja: sin sesión no entrega datos', async () => {
  for (const p of ['/api/admin/items?type=contact', '/api/admin/summary', '/api/admin/export?type=contact']) {
    assert.equal((await call(p)).res.status, 401);
  }
});

test('bandeja: entra con contraseña correcta, cookie segura y rechaza la incorrecta', async () => {
  await addAdmin();
  const bad = await adminLogin('titular@example.com', 'otra-cosa-123');
  assert.equal(bad.res.status, 401);
  const nobody = await adminLogin('nadie@example.com', 'Contrasena-segura-1');
  assert.equal(nobody.res.status, 401);
  const { res, cookie } = await adminLogin();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/);
  const s = await adm('/api/admin/session', cookie);
  assert.equal(s.data.user.email, 'titular@example.com');
  const out = await worker.fetch(req('/api/admin/logout', { method: 'POST', body: {}, headers: { cookie } }), env);
  assert.equal(out.status, 200);
  assert.equal((await adm('/api/admin/session', cookie)).res.status, 401, 'la sesión cerrada ya no sirve');
});

test('bandeja: bloquea tras 8 intentos fallidos', async () => {
  await addAdmin();
  for (let i = 0; i < 8; i++) await adminLogin('titular@example.com', 'mal-intento-000');
  assert.equal((await adminLogin()).res.status, 429);
});

test('bandeja: lista, detalle, estado, nota, historial y exportación', async () => {
  await addAdmin();
  const sent = await call('/api/contact', { method: 'POST', body: contact({ message: '=SUMA(1;2) ' + contact().message }) });
  const ref = sent.data.reference;
  const { cookie } = await adminLogin();
  const list = await adm('/api/admin/items?type=contact', cookie);
  assert.equal(list.data.items.length, 1);
  assert.equal(list.data.items[0].status, 'nuevo');
  const det = await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie);
  assert.equal(det.data.item.ip_hash, undefined, 'no expone la huella de IP');
  let r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref, status: 'respondido' } });
  assert.equal(r.res.status, 200);
  r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref, status: 'inventado' } });
  assert.equal(r.res.status, 400);
  r = await adm('/api/admin/item/note', cookie, { method: 'POST', body: { type: 'contact', ref, text: 'Llamé y quedó de enviar documentos.' } });
  assert.equal(r.res.status, 201);
  const again = await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie);
  assert.equal(again.data.item.status, 'respondido');
  assert.equal(again.data.notes.length, 1);
  assert.ok(again.data.history.some((h) => h.action === 'estado' && /Nuevo → Respondido/.test(h.detail)));
  const csv = await adm('/api/admin/export?type=contact', cookie);
  assert.match(csv.res.headers.get('content-type'), /text\/csv/);
  assert.ok(csv.data.startsWith('Folio,'), 'encabezados en español');
  const raw = new Uint8Array(await (await worker.fetch(req('/api/admin/export?type=contact', { headers: { cookie } }), env)).arrayBuffer());
  assert.deepEqual([...raw.slice(0, 3)], [0xef, 0xbb, 0xbf], 'BOM para que Excel lea acentos');
  assert.ok(csv.data.includes("'=SUMA"), 'neutraliza fórmulas al exportar');
});

test('bandeja: cancelar una cita libera el horario y reactivarla respeta choques', async () => {
  await addAdmin();
  const a = await call('/api/advisory', { method: 'POST', body: advisory() });
  const { cookie } = await adminLogin();
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'cancelled' } });
  const b = await call('/api/advisory', { method: 'POST', body: advisory({ email: 'otra@example.com' }) });
  assert.equal(b.res.status, 201, 'el horario quedó libre');
  const back = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'pending' } });
  assert.equal(back.res.status, 409);
});

test('bandeja: sólo el titular administra cuentas y las contraseñas deben ser fuertes', async () => {
  await addAdmin();
  await addAdmin('equipo@example.com', 'Contrasena-equipo-2', 'equipo');
  const t = await adminLogin();
  let r = await adm('/api/admin/users', t.cookie, { method: 'POST', body: { name: 'Nueva', email: 'nueva@example.com', password: 'corta' } });
  assert.equal(r.res.status, 400);
  r = await adm('/api/admin/users', t.cookie, { method: 'POST', body: { name: 'Nueva', email: 'nueva@example.com', password: 'Contrasena-nueva-3' } });
  assert.equal(r.res.status, 201);
  const e = await adminLogin('equipo@example.com', 'Contrasena-equipo-2');
  assert.equal((await adm('/api/admin/users', e.cookie)).res.status, 403);
  r = await adm('/api/admin/users', e.cookie, { method: 'POST', body: { name: 'X', email: 'x@example.com', password: 'Contrasena-x-1234' } });
  assert.equal(r.res.status, 403);
});

test('bandeja: rechaza peticiones de otro origen', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const r = await adm('/api/admin/item/note', cookie, { method: 'POST', body: { type: 'contact', ref: 'FOLIO-20260101-AAAA', text: 'x' }, headers: { origin: 'https://evil.example' } });
  assert.equal(r.res.status, 403);
});

// ---------- Regresiones de la revisión del 21-dic-2026 ----------
const TITULAR = 'Contrasena-segura-1';
const EQUIPO = 'Contrasena-equipo-2';
const creds = (email, clave, extra = {}) => ({ email, password: clave, ...extra });
const reqFrom = (ip, path, opts = {}) => new Request(ORIGIN + path, {
  method: opts.method || 'GET',
  headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': ip, ...(opts.headers || {}) },
  body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
});

test('bandeja: los fallos desde otra conexión no dejan fuera al titular', async () => {
  await addAdmin();
  for (let i = 0; i < 10; i++) {
    await worker.fetch(reqFrom(`198.51.100.${i % 3}`, '/api/admin/login', { method: 'POST', body: creds('titular@example.com', 'mal-intento-000') }), env);
  }
  const res = await worker.fetch(reqFrom('203.0.113.99', '/api/admin/login', { method: 'POST', body: creds('titular@example.com', TITULAR) }), env);
  assert.equal(res.status, 200);
});

test('bandeja: una ráfaga simultánea de intentos no se salta el límite', async () => {
  await addAdmin();
  const tries = Array.from({ length: 14 }, (_, i) => worker.fetch(reqFrom('198.51.100.7', '/api/admin/login', { method: 'POST', body: creds('titular@example.com', `mal-intento-${i}-00`) }), env));
  const codes = (await Promise.all(tries)).map((r) => r.status);
  assert.ok(codes.filter((c) => c === 429).length >= 5, `esperaba 429 en la ráfaga: ${codes.join(',')}`);
});

test('bandeja: con Turnstile configurado, el acceso exige verificación de la acción «bandeja»', async () => {
  await addAdmin();
  env.TURNSTILE_SECRET = 'prueba';
  let reply = { success: true, hostname: 'millabogados.mx', action: 'bandeja' };
  mockFetch([['https://challenges.cloudflare.com/', async () => Response.json(reply)]]);
  let r = await call('/api/admin/login', { method: 'POST', body: creds('titular@example.com', TITULAR) });
  assert.equal(r.res.status, 403, 'sin token');
  reply = { success: true, hostname: 'millabogados.mx', action: 'contacto' };
  r = await call('/api/admin/login', { method: 'POST', body: creds('titular@example.com', TITULAR, { turnstileToken: 'tok' }) });
  assert.equal(r.res.status, 403, 'token de otro formulario');
  reply = { success: true, hostname: 'millabogados.mx', action: 'bandeja' };
  r = await call('/api/admin/login', { method: 'POST', body: creds('titular@example.com', TITULAR, { turnstileToken: 'tok' }) });
  assert.equal(r.res.status, 200);
});

test('bandeja: rechaza estados heredados del prototipo', async () => {
  await addAdmin();
  const sent = await call('/api/contact', { method: 'POST', body: contact() });
  const { cookie } = await adminLogin();
  for (const status of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    const r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: sent.data.reference, status } });
    assert.equal(r.res.status, 400, status);
    assert.equal((await adm(`/api/admin/items?type=contact&status=${status}`, cookie)).res.status, 400);
  }
  assert.throws(() => env.DB._db.prepare("UPDATE contact_messages SET status = 'inventado'").run(), /estado inválido/);
});

test('agenda: dos solicitudes simultáneas «erika» y «ambos» no ocupan el mismo horario', async () => {
  const [a, b] = await Promise.all([
    call('/api/advisory', { method: 'POST', body: advisory({ recipient: 'erika', topic: 'Fiscal' }) }),
    worker.fetch(reqFrom('203.0.113.50', '/api/advisory', { method: 'POST', body: advisory({ recipient: 'ambos', topic: 'Alianza profesional', email: 'otra@example.com' }) }), env),
  ]);
  const codes = [a.res.status, b.status].sort();
  assert.deepEqual(codes, [201, 409]);
  const live = env.DB._db.prepare("SELECT COUNT(*) n FROM advisory_requests WHERE status IN ('pending','confirmed')").get().n;
  assert.equal(live, 1);
});

test('bandeja: reactivar una cita respeta el choque con «ambos»', async () => {
  await addAdmin();
  const a = await call('/api/advisory', { method: 'POST', body: advisory({ recipient: 'erika' }) });
  const { cookie } = await adminLogin();
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'cancelled' } });
  const b = await worker.fetch(reqFrom('203.0.113.51', '/api/advisory', { method: 'POST', body: advisory({ recipient: 'ambos', topic: 'Alianza profesional', email: 'otra@example.com' }) }), env);
  assert.equal(b.status, 201);
  const back = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'pending' } });
  assert.equal(back.res.status, 409);
});

test('bandeja: el titular suprime datos (ARCO); el equipo no puede', async () => {
  await addAdmin();
  await addAdmin('equipo@example.com', EQUIPO, 'equipo');
  const sent = await call('/api/contact', { method: 'POST', body: contact() });
  const ref = sent.data.reference;
  const t = await adminLogin();
  await adm('/api/admin/item/note', t.cookie, { method: 'POST', body: { type: 'contact', ref, text: 'Llamé al teléfono que dejó.' } });
  const e = await adminLogin('equipo@example.com', EQUIPO);
  assert.equal((await adm('/api/admin/item/suppress', e.cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO' } })).res.status, 403);
  assert.equal((await adm('/api/admin/item/suppress', t.cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'x' } })).res.status, 400, 'exige motivo');
  assert.equal((await adm('/api/admin/item/suppress', t.cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  const row = env.DB._db.prepare('SELECT * FROM contact_messages WHERE reference = ?').get(ref);
  assert.equal(row.name, 'Datos suprimidos');
  assert.equal(row.email, '');
  assert.equal(row.message, '');
  assert.equal(row.ip_hash, '');
  assert.equal(row.status, 'archivado');
  assert.ok(row.suppressed_at);
  assert.equal(env.DB._db.prepare('SELECT body FROM admin_notes WHERE reference = ?').get(ref).body, '[nota suprimida]');
  assert.equal((await adm('/api/admin/item/status', t.cookie, { method: 'POST', body: { type: 'contact', ref, status: 'nuevo' } })).res.status, 409);
  assert.equal((await adm('/api/admin/item/note', t.cookie, { method: 'POST', body: { type: 'contact', ref, text: 'otra nota' } })).res.status, 409);
});

test('limpieza diaria: borra huellas de conexión viejas, intentos de acceso viejos y sesiones vencidas', async () => {
  await call('/api/contact', { method: 'POST', body: contact() });
  env.DB._db.prepare("UPDATE contact_messages SET created_at = '2020-01-01T00:00:00.000Z'").run();
  env.DB._db.prepare("INSERT INTO admin_login_attempts (at, ip_hash, email, ok) VALUES ('2020-01-01T00:00:00.000Z', 'x', 'y', 0)").run();
  await cleanup(env);
  assert.equal(env.DB._db.prepare('SELECT ip_hash FROM contact_messages').get().ip_hash, '');
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM admin_login_attempts').get().n, 0);
});

test('buzón: el canal de origen sólo admite categorías fijas', async () => {
  await call('/api/contact', { method: 'POST', body: contact({ source: 'texto libre con datos de alguien' }) });
  assert.equal(env.DB._db.prepare('SELECT source FROM contact_messages').get().source, 'Otro');
});

test('turnstile: las claves de prueba sólo valen con TURNSTILE_TEST_MODE, y los errores del servicio dan 503', async () => {
  env.TURNSTILE_SECRET = '1x0000000000000000000000000000000AA';
  mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: true, hostname: 'example.com' })]]);
  const dummy = () => call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' }) });
  assert.equal((await dummy()).res.status, 503, 'sin la marca, una clave de prueba no se acepta');
  env.TURNSTILE_TEST_MODE = '1';
  assert.equal((await dummy()).res.status, 201, 'con la marca de pruebas sí');
  delete env.TURNSTILE_TEST_MODE;
  env.TURNSTILE_SECRET = 'real';
  for (const codes of [['internal-error'], ['invalid-input-secret']]) {
    mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: false, 'error-codes': codes })]]);
    assert.equal((await call('/api/contact', { method: 'POST', body: contact({ turnstileToken: 'tok' }) })).res.status, 503, codes[0]);
  }
});

// ---------- Regresiones de la verificación de las correcciones ----------
test('bandeja: sin Turnstile configurado, el acceso no se abre', async () => {
  await addAdmin();
  delete env.BANDEJA_SIN_TURNSTILE;
  assert.equal((await adminLogin()).res.status, 503);
});

test('bandeja: suprimir y cambiar el estado al mismo tiempo deja el folio suprimido y cerrado', async () => {
  await addAdmin();
  const a = await call('/api/advisory', { method: 'POST', body: advisory() });
  const ref = a.data.reference;
  const { cookie } = await adminLogin();
  await Promise.all([
    adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref, status: 'confirmed' } }),
    adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref, reason: 'Solicitud ARCO de cancelación' } }),
  ]);
  const row = env.DB._db.prepare('SELECT status, suppressed_at FROM advisory_requests WHERE reference = ?').get(ref);
  assert.ok(row.suppressed_at);
  assert.ok(!['pending', 'confirmed'].includes(row.status), `quedó ${row.status}`);
});

test('bandeja: suprimir una cita cancela su reserva en Cal.com y dice qué falta borrar a mano', async () => {
  await addAdmin();
  env.CAL_API_KEY = 'cal_prueba';
  env.CAL_EVENT_ERIKA = '123';
  const d = firstOpenSlot();
  mockFetch([
    ['https://api.cal.com/v2/slots', async () => Response.json({ status: 'success', data: { [d]: [{ start: `${d}T09:00:00.000-06:00` }] } })],
    ['https://api.cal.com/v2/bookings/bk_9/cancel', async () => Response.json({ status: 'success' })],
    ['https://api.cal.com/v2/bookings', async () => Response.json({ status: 'success', data: { uid: 'bk_9' } })],
  ]);
  const a = await call('/api/advisory', { method: 'POST', body: advisory() });
  const { cookie } = await adminLogin();
  const r = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.equal(r.res.status, 200);
  assert.ok(calls.some((c) => c.url === 'https://api.cal.com/v2/bookings/bk_9/cancel'), 'canceló en Cal.com');
  assert.ok(r.data.pendientes.some((t) => /correos/.test(t)), 'pide borrar los correos');
  const row = env.DB._db.prepare('SELECT cal_booking_uid FROM advisory_requests WHERE reference = ?').get(a.data.reference);
  assert.equal(row.cal_booking_uid, null);
});

test('límites: las direcciones IPv6 del mismo bloque /64 comparten el límite', async () => {
  for (let i = 1; i <= 5; i++) {
    const r = await worker.fetch(reqFrom(`2001:db8:1:2::${i}`, '/api/contact', { method: 'POST', body: contact() }), env);
    assert.equal(r.status, 201);
  }
  const blocked = await worker.fetch(reqFrom('2001:db8:1:2:abcd::99', '/api/contact', { method: 'POST', body: contact() }), env);
  assert.equal(blocked.status, 429);
  const other = await worker.fetch(reqFrom('2001:db8:1:3::1', '/api/contact', { method: 'POST', body: contact() }), env);
  assert.equal(other.status, 201, 'otro bloque no comparte el límite');
});

test('bandeja: las búsquedas quedan en la bitácora sin guardar el término', async () => {
  await addAdmin();
  await call('/api/contact', { method: 'POST', body: contact() });
  const { cookie } = await adminLogin();
  await adm('/api/admin/items?type=contact&q=Ficticia', cookie);
  const row = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'búsqueda'").get();
  assert.ok(row && !/Ficticia/.test(row.detail));
});

// ---------- Días inhábiles (art. 74 de la Ley Federal del Trabajo) ----------
test('días inhábiles: calcula los descansos obligatorios del art. 74 LFT por año', () => {
  assert.deepEqual(diasInhabiles(2026), ['2026-01-01', '2026-02-02', '2026-03-16', '2026-05-01', '2026-09-16', '2026-11-16', '2026-12-25']);
  assert.deepEqual(diasInhabiles(2027), ['2027-01-01', '2027-02-01', '2027-03-15', '2027-05-01', '2027-09-16', '2027-11-15', '2027-12-25']);
  assert.ok(diasInhabiles(2030).includes('2030-10-01'), 'transmisión del Poder Ejecutivo Federal (fr. VII, reforma DOF 30-09-2024)');
  assert.ok(diasInhabiles(2024).includes('2024-10-01'));
  for (const y of [2026, 2027, 2028, 2029]) assert.ok(!diasInhabiles(y).includes(`${y}-10-01`), `sin 1 de octubre en ${y}`);
  for (const y of [2026, 2027]) assert.ok(!diasInhabiles(y).some((d) => d.endsWith('-12-24') || d.endsWith('-12-31')), 'sin cierres que la ley no prevé');
});

test('agenda: rechaza días inhábiles y los devuelve en «closed» para el calendario', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-20T18:00:00Z') });
  const { res, data } = await call('/api/advisory?recipient=erika&start=2026-12-21&end=2027-01-10');
  assert.equal(res.status, 200);
  assert.deepEqual(data.closed, ['2026-12-25', '2027-01-01']);
  assert.equal(data.availability['2026-12-25'], undefined);
  assert.equal(data.availability['2027-01-01'], undefined);
  assert.deepEqual(data.availability['2026-12-24'], SLOTS, 'el 24 de diciembre no es descanso obligatorio por ley');
  const r = await call('/api/advisory', { method: 'POST', body: advisory({ requestedDate: '2026-12-25' }) });
  assert.equal(r.res.status, 400);
  assert.match(r.data.message, /descanso obligatorio/);
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ requestedDate: '2026-12-28' }) })).res.status, 201);
  const empty = await call('/api/advisory?recipient=erika&start=2027-01-04&end=2027-01-08');
  assert.deepEqual(empty.data.closed, []);
});

// ---------- Conexión con el Panel de MILLA ----------
const PANEL_URL = 'https://panel-milla.internal/api/intake';
// Panel simulado: comprueba la firma HMAC-SHA256 (fecha + '.' + cuerpo) y la ventana de ±300 s, como el Panel real.
function panelMock(clave, responder = () => Response.json({ status: 'creado' }, { status: 201 })) {
  const recibidos = [];
  return {
    recibidos,
    fetch: async (url, init) => {
      const fecha = init.headers['x-fecha'];
      const esperada = createHmac('sha256', clave).update(`${fecha}.${init.body}`).digest('hex');
      const vigente = /^\d+$/.test(fecha) && Math.abs(Date.now() / 1000 - Number(fecha)) <= 300;
      const valida = init.headers['x-firma'] === esperada && vigente;
      recibidos.push({ url, init, body: JSON.parse(init.body), valida });
      if (!valida) return Response.json({ status: 'firma' }, { status: 401 });
      return responder(url, init);
    },
  };
}
const makeCtx = () => {
  const pending = [];
  return { waitUntil: (p) => pending.push(p), settle: () => Promise.all(pending) };
};
const callCtx = async (path, opts, ctx) => {
  const res = await worker.fetch(req(path, opts), env, ctx);
  return { res, data: await res.json() };
};
const conectarPanel = (responder) => {
  const clave = randomBytes(32).toString('hex');
  env.MILLA_INTAKE_SECRET = clave;
  env.PANEL = panelMock(clave, responder);
  return env.PANEL;
};
const panelRow = (table, ref) => env.DB._db.prepare(`SELECT panel_status, panel_at FROM ${table} WHERE reference = ?`).get(ref);

test('panel: entrega el buzón con el cuerpo del contrato, firmado, y lo anota como entregado', async () => {
  const panel = conectarPanel();
  const ctx = makeCtx();
  const { res, data } = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  assert.equal(res.status, 201, 'la respuesta al visitante no espera al Panel');
  await ctx.settle();
  assert.equal(panel.recibidos.length, 1);
  const [{ url, init, body, valida }] = panel.recibidos;
  assert.equal(url, PANEL_URL);
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['content-type'], 'application/json');
  assert.ok(init.signal instanceof AbortSignal, 'límite de tiempo');
  assert.ok(valida, 'firma HMAC válida');
  const created = env.DB._db.prepare('SELECT created_at FROM contact_messages').get().created_at;
  assert.deepEqual(body, {
    folio: data.reference, tipo: 'buzon', recibido: created, nombre: 'Persona Ficticia', correo: 'persona@example.com',
    telefono: '+52 55 0000 0000', categoria: 'Consulta inicial', materia: 'Fiscal', mensaje: contact().message,
    personas_relacionadas: 'Empresa Ficticia SA', origen: 'Directo', cita: null,
  });
  assert.deepEqual(Object.keys(body), ['folio', 'tipo', 'recibido', 'nombre', 'correo', 'telefono', 'categoria', 'materia', 'mensaje', 'personas_relacionadas', 'origen', 'cita']);
  const row = panelRow('contact_messages', data.reference);
  assert.equal(row.panel_status, 'entregado');
  assert.ok(row.panel_at);
});

test('panel: entrega la cita con fecha, hora, agenda y tema', async () => {
  const panel = conectarPanel();
  const ctx = makeCtx();
  const body = advisory({ recipient: 'socios', topic: 'Alianzas estratégicas', requestedTime: '16:00' });
  const { res, data } = await callCtx('/api/advisory', { method: 'POST', body }, ctx);
  assert.equal(res.status, 201);
  await ctx.settle();
  const sent = panel.recibidos[0].body;
  assert.ok(panel.recibidos[0].valida);
  assert.equal(sent.folio, data.reference);
  assert.equal(sent.tipo, 'cita');
  assert.equal(sent.mensaje, body.context);
  assert.equal(sent.categoria, '');
  assert.equal(sent.telefono, '', 'cadena vacía si no hay dato');
  assert.deepEqual(sent.cita, { fecha: body.requestedDate, hora: '16:00', agenda: 'socios', tema: 'Alianzas estratégicas' });
  assert.equal(panelRow('advisory_requests', data.reference).panel_status, 'entregado');
});

test('panel: sin binding o sin secreto no envía nada, no rompe la respuesta y deja el folio pendiente', async () => {
  const clave = randomBytes(32).toString('hex');
  env.PANEL = panelMock(clave);
  const ctx = makeCtx();
  const a = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  assert.equal(a.res.status, 201);
  delete env.PANEL;
  env.MILLA_INTAKE_SECRET = clave;
  const b = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  assert.equal(b.res.status, 201);
  await ctx.settle();
  const sinCtx = await worker.fetch(req('/api/contact', { method: 'POST', body: contact() }), env);
  assert.equal(sinCtx.status, 201, 'sin ctx tampoco falla');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, null);
  assert.equal(panelRow('advisory_requests', b.data.reference).panel_status, null);
  assert.equal(await entregarAlPanel(env, a.data.reference, 'buzon'), 'sin_configurar');
});

test('panel: si falla queda el error y el cron lo reintenta; «duplicado» (200) cuenta como entregado', async () => {
  let respuesta = () => Response.json({ status: 'error' }, { status: 500 });
  const panel = conectarPanel((...x) => respuesta(...x));
  const ctx = makeCtx();
  const { data } = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:500');
  respuesta = () => Promise.reject(new TypeError('sin red'));
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:red');
  respuesta = () => Response.json({ status: 'duplicado' }, { status: 200 });
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'entregado');
  assert.equal(panel.recibidos.length, 3);
  assert.ok(panel.recibidos.every((r) => r.valida), 'cada reintento va firmado de nuevo');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, 3, 'lo entregado no se reenvía');
});

test('panel: con firma rechazada (401) o Panel apagado (503) no se marca entregado', async () => {
  conectarPanel();
  const otraClave = randomBytes(32).toString('hex');
  env.MILLA_INTAKE_SECRET = otraClave; // el sitio firma con una clave distinta de la del Panel
  const ctx = makeCtx();
  const { data } = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:401');
  conectarPanel(() => Response.json({ status: 'apagado' }, { status: 503 }));
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:503');
});

test('panel: una fila suprimida nunca se entrega y la supresión avisa si ya estaba en el Panel', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  // Un folio que se suprime antes de que exista la conexión.
  const pendiente = await call('/api/contact', { method: 'POST', body: contact() });
  // Otro que sí llegó al Panel y después se suprime.
  const panel = conectarPanel();
  const ctx = makeCtx();
  const entregado = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, 1);
  delete env.PANEL;
  const s1 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: pendiente.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(!s1.data.pendientes.some((x) => /Panel/.test(x)));
  const s2 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref: entregado.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(s2.data.pendientes.some((x) => /Panel de MILLA/.test(x)), 'pide suprimir también en el Panel');
  conectarPanel();
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(env.PANEL.recibidos.length, 0, 'el cron no envía la fila suprimida');
  assert.equal(await entregarAlPanel(env, pendiente.data.reference, 'buzon'), 'omitido');
  assert.equal(env.PANEL.recibidos.length, 0);
});

test('panel: el cron entrega hasta 20 por corrida, se detiene si el Panel está apagado y no se atora con un folio fallido', async () => {
  const insert = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, ?, 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`);
  for (let i = 0; i < 25; i++) insert.run(`FOLIO-20261222-T${String(i).padStart(3, '0')}`, `2026-12-22T10:${String(i).padStart(2, '0')}:00.000Z`);
  let apagado = true;
  const panel = conectarPanel((url, init) => {
    if (apagado) return Response.json({ status: 'apagado' }, { status: 503 });
    // El primer folio siempre es inválido para el Panel: no debe impedir que pasen los demás.
    return JSON.parse(init.body).folio.endsWith('T000') ? Response.json({ status: 'invalido' }, { status: 400 }) : Response.json({ status: 'creado' }, { status: 201 });
  });
  const ctx = makeCtx();
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, 1, 'con el Panel apagado se detiene al primer intento');
  apagado = false;
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, 21, 'máximo 20 por corrida');
  const pend = () => env.DB._db.prepare("SELECT COUNT(*) n FROM contact_messages WHERE panel_status IS NULL OR panel_status LIKE 'error:%'").get().n;
  assert.equal(pend(), 5, 'primero van los nunca intentados; el que falló espera a la siguiente corrida');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(pend(), 0, 'el folio que el Panel rechaza ya no queda pendiente');
  assert.equal(panelRow('contact_messages', 'FOLIO-20261222-T000').panel_status, 'rechazado:400');
});

test('migración 0004: lo registrado antes de la conexión no se envía solo', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION_FILES.slice(0, 3).map(readMigration).join('\n'));
  db.prepare(`INSERT INTO contact_messages (reference, created_at, category, name, email, message, ip_hash)
    VALUES ('FOLIO-20261201-AAAA', '2026-12-01T00:00:00.000Z', 'Consulta inicial', 'Persona Ficticia', 'persona@example.com', 'x', '')`).run();
  db.exec(readMigration('0004_panel.sql'));
  assert.equal(db.prepare('SELECT panel_status FROM contact_messages').get().panel_status, 'omitido:anterior');
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT reference FROM contact_messages WHERE (panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:') AND suppressed_at IS NULL ORDER BY panel_at").all();
  assert.ok(plan.some((p) => /idx_contact_panel_pendiente/.test(p.detail)), 'usa el índice parcial de pendientes');
});

test('panel: no envía citas canceladas o no confirmadas en la bandeja; si se reactivan, el cron las entrega', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  let apagado = true;
  const panel = conectarPanel(() => (apagado ? Response.json({ status: 'apagado' }, { status: 503 }) : Response.json({ status: 'creado' }, { status: 201 })));
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  const b = await callCtx('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '11:00' }) }, ctx);
  await ctx.settle();
  assert.equal(panelRow('advisory_requests', a.data.reference).panel_status, 'error:503');
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'cancelled' } });
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: b.data.reference, status: 'rejected' } });
  apagado = false;
  const antes = panel.recibidos.length;
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, antes, 'el cron no envía citas cerradas');
  assert.equal(await entregarAlPanel(env, a.data.reference, 'cita'), 'omitido');
  assert.equal(panelRow('advisory_requests', a.data.reference).panel_status, 'error:503', 'sigue pendiente por si se reactiva');
  const back = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'pending' } });
  assert.equal(back.res.status, 200);
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, antes + 1);
  assert.equal(panel.recibidos.at(-1).body.folio, a.data.reference);
  assert.equal(panelRow('advisory_requests', a.data.reference).panel_status, 'entregado');
  assert.equal(panelRow('advisory_requests', b.data.reference).panel_status, 'error:503');
});

test('panel: cancelar en la bandeja una cita ya entregada pide cancelarla también en el Panel', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel();
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  const r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'cancelled' } });
  assert.equal(r.res.status, 200);
  assert.ok(r.data.pendientes.some((x) => x.includes('Cancela también en el Panel de MILLA') && x.includes(a.data.reference)));
  const hist = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'estado' AND reference = ?").get(a.data.reference);
  assert.match(hist.detail, /Falta: Cancela también en el Panel de MILLA/, 'queda en la bitácora del folio');
  const otra = await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '13:00' }) });
  const r2 = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: otra.data.reference, status: 'confirmed' } });
  assert.deepEqual(r2.data.pendientes, [], 'otros cambios de estado no piden nada');
});

test('panel: la supresión avisa si el envío no se confirmó pero pudo llegar; un rechazo del Panel no pide nada', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel(() => Promise.reject(new DOMException('tiempo', 'TimeoutError')));
  const ctx = makeCtx();
  const a = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, 'error:tiempo');
  const s1 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: a.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(s1.data.pendientes.some((x) => /pudo haber llegado/.test(x) && x.includes(a.data.reference)));
  conectarPanel(() => Response.json({ status: 'firma' }, { status: 401 }));
  const b = await callCtx('/api/contact', { method: 'POST', body: contact({ email: 'otra@example.com' }) }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', b.data.reference).panel_status, 'error:401');
  const s2 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: b.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(!s2.data.pendientes.some((x) => /Panel/.test(x)), 'un 401 es un rechazo antes de escribir');
});

test('panel: si el folio se suprime mientras se entrega, queda anotado y el aviso va a la bitácora', async () => {
  const ref = 'FOLIO-20261222-CARR';
  env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, '2026-12-22T10:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`).run(ref);
  // La supresión ocurre mientras el Panel procesa la petición (entre la lectura del folio y la respuesta).
  conectarPanel(() => {
    env.DB._db.prepare("UPDATE contact_messages SET name = 'Datos suprimidos', email = '', suppressed_at = '2026-12-22T00:00:00.000Z' WHERE reference = ?").run(ref);
    return Response.json({ status: 'creado' }, { status: 201 });
  });
  const ctx = makeCtx();
  assert.equal(await entregarAlPanel(env, ref, 'buzon'), 'entregado');
  assert.equal(panelRow('contact_messages', ref).panel_status, 'entregado');
  const aviso = env.DB._db.prepare("SELECT user_id, detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ?").get(ref);
  assert.equal(aviso.user_id, null);
  assert.match(aviso.detail, /Suprime también en el Panel de MILLA/);
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(env.PANEL.recibidos.length, 1, 'no se reenvía');
});

test('panel: «entregado» exige el cuerpo del contrato y no sigue redirecciones', async () => {
  const respuestas = [
    () => new Response('<html>acceso</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    () => Response.json({ status: 'otro' }, { status: 201 }),
    () => new Response(null, { status: 302, headers: { location: '/login' } }),
  ];
  let i = 0;
  const panel = conectarPanel(() => respuestas[i++]());
  const ctx = makeCtx();
  const { data } = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos[0].init.redirect, 'manual');
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:respuesta');
  assert.equal(await entregarAlPanel(env, data.reference, 'buzon'), 'error:respuesta');
  assert.equal(await entregarAlPanel(env, data.reference, 'buzon'), 'error:302');
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:302');
});

test('panel: una firma rechazada (401) o una ruta inexistente (404) detienen la corrida del cron', async () => {
  const insert = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, ?, 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`);
  for (let i = 0; i < 6; i++) insert.run(`FOLIO-20261222-R${String(i).padStart(3, '0')}`, `2026-12-22T11:0${i}:00.000Z`);
  for (const status of [401, 404]) {
    const panel = conectarPanel(() => Response.json({ status: 'x' }, { status }));
    const ctx = makeCtx();
    await worker.scheduled({}, env, ctx);
    await ctx.settle();
    assert.equal(panel.recibidos.length, 1, `con ${status} se detiene al primer intento`);
  }
});

test('migración 0004: la consulta de citas del cron usa su índice parcial', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION);
  const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT reference FROM advisory_requests WHERE (panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:')
    AND suppressed_at IS NULL AND status NOT IN ('cancelled', 'rejected') ORDER BY panel_at`).all();
  assert.ok(plan.some((p) => /idx_advisory_panel_pendiente/.test(p.detail)));
});

test('panel: un 400 o 413 es rechazo definitivo y el cron no lo reintenta', async () => {
  let codigo = 400;
  const panel = conectarPanel(() => Response.json({ status: 'invalido' }, { status: codigo }));
  const ctx = makeCtx();
  const a = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, 'rechazado:400');
  codigo = 413;
  const b = await callCtx('/api/contact', { method: 'POST', body: contact() }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', b.data.reference).panel_status, 'rechazado:413');
  const antes = panel.recibidos.length;
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, antes, 'el cron no vuelve a enviarlos');
});
