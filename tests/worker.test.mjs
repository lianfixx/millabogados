// Pruebas del Worker con una D1 simulada sobre node:sqlite (Node 22.13+ / 24).
// Ejecutar: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { bookingWindow, SLOTS } from '../src/worker.js';
import { hashPassword, cleanup } from '../src/admin.js';

const MIGRATION = ['0001_inicial.sql', '0002_bandeja.sql', '0003_supresion_y_estados.sql'].map((f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8')).join('\n');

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
