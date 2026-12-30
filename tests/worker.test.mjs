// Pruebas del Worker con una D1 simulada sobre node:sqlite (Node 22.13+ / 24).
// Ejecutar: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHmac, randomBytes } from 'node:crypto';
import * as moduloPrincipal from '../src/worker.js';
import { crearEstaticos } from '../tools/nube/estaticos.js';
import { AVISO_VERSION } from '../src/constantes.js';
import worker, { bookingWindow, makeReference, SLOTS, diasInhabiles, isClosedDay, entregarAlPanel, reintentarPanel, reintentarSupresionPanel, sendEmail, suprimirEnPanel, reintentarEstadoPanel } from '../src/worker.js';
import { hashPassword, cleanup, limiteConservacion, limpiarMotivo, finBloqueo, BLOQUEO_MESES } from '../src/admin.js';

const MIGRATION_FILES = ['0001_inicial.sql', '0002_bandeja.sql', '0003_supresion_y_estados.sql', '0004_panel.sql', '0005_cambio_obligatorio_y_supresion_panel.sql', '0006_version_aviso.sql', '0007_estado_en_panel.sql', '0008_bloqueo.sql'];
const readMigration = (f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
const MIGRATION = MIGRATION_FILES.map(readMigration).join('\n');

// batch() corre las sentencias en orden dentro de una transacción y, si una falla, deshace todas, como D1
// (developers.cloudflare.com/d1/worker-api/d1-database/#batch). _fallar(re, n) hace que las próximas n sentencias cuyo
// SQL coincida con `re` fallen como un error pasajero de D1, solas o dentro de un lote.
function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION);
  const fallas = [];
  const revisar = (sql) => {
    const f = fallas.find((x) => x.n > 0 && x.re.test(sql));
    if (f) { f.n--; throw new Error('D1_ERROR: Network connection lost.'); }
  };
  const ejecutar = (sql, params) => {
    revisar(sql);
    if (/^\s*(SELECT|WITH)\b/i.test(sql)) return { success: true, results: db.prepare(sql).all(...params), meta: {} };
    const r = db.prepare(sql).run(...params);
    return { success: true, results: [], meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } };
  };
  const stmt = (sql, params = []) => ({
    _sql: sql,
    _params: params,
    bind: (...p) => stmt(sql, p),
    first: async () => { revisar(sql); return db.prepare(sql).get(...params) ?? null; },
    all: async () => { revisar(sql); return { results: db.prepare(sql).all(...params) }; },
    run: async () => ejecutar(sql, params),
  });
  const batch = async (sts) => {
    db.exec('BEGIN');
    try {
      const out = sts.map((s) => ejecutar(s._sql, s._params));
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
  return { prepare: (sql) => stmt(sql), batch, _db: db, _fallar: (re, n = 1) => fallas.push({ re, n }) };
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
  env = { DB: makeD1(), ASSETS, SITE_HOST: 'millabogados.mx', MAIL_TO: 'contacto@millabogados.mx', BANDEJA_SIN_TURNSTILE: '1', HASH_SALT: 'sal-ficticia-de-pruebas' };
  mockFetch([]);
});

const ORIGIN = 'https://millabogados.mx';
const req = (path, { method = 'GET', body, headers = {} } = {}) => new Request(ORIGIN + path, {
  method,
  headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const call = async (path, opts) => { const res = await worker.fetch(req(path, opts), env); return { res, data: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }; };

// El Buzón Jurídico ya no recibe mensajes: /api/contact responde 410. Lo que el sitio hace con los que ya están guardados
// (bandeja, plazos, supresión, bloqueo y Panel) se prueba con filas sembradas en D1. guardarMensaje deja una como la dejaba
// el formulario, recién llegada y «Nuevo», y con `ctx` la entrega al Panel en segundo plano. Devuelve el folio en la misma
// forma que call(), para leerlo igual que el de una cita.
const MENSAJE = {
  category: 'Consulta inicial', matter: 'Fiscal', name: 'Persona Ficticia', email: 'persona@example.com', phone: '+52 55 0000 0000',
  message: 'El 12 de junio de 2026 recibí una notificación ficticia de prueba. Necesito saber qué opciones tengo y qué plazos aplican.',
  related_parties: 'Empresa Ficticia SA', source: 'Directo', ip_hash: 'huella-ficticia', email_status: null, privacy_version: AVISO_VERSION,
};
const insertarBuzon = (ref, { status = 'respondido', panelStatus = null, updatedAt = '2025-11-02T00:00:00.000Z', createdAt = '2025-11-01T00:00:00.000Z', ...datos } = {}) => {
  const m = { ...MENSAJE, phone: '', message: 'Mensaje ficticio de prueba.', related_parties: '', ip_hash: '', ...datos };
  env.DB._db.prepare(
    `INSERT INTO contact_messages (reference, created_at, updated_at, category, matter, name, email, phone, message,
      related_parties, third_party_declared, privacy_accepted, privacy_version, source, ip_hash, email_status, status, panel_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?)`,
  ).run(ref, createdAt, updatedAt, m.category, m.matter, m.name, m.email, m.phone, m.message, m.related_parties, m.privacy_version, m.source, m.ip_hash, m.email_status, status, panelStatus);
};
const guardarMensaje = (datos = {}, ctx = null) => {
  const reference = makeReference('FOLIO');
  insertarBuzon(reference, { status: 'nuevo', updatedAt: null, createdAt: new Date().toISOString(), ...MENSAJE, ...datos });
  if (ctx) ctx.waitUntil(entregarAlPanel(env, reference, 'buzon'));
  return { data: { reference } };
};
const firstOpenSlot = () => {
  let d = bookingWindow().min;
  while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) || isClosedDay(d)) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); d = x.toISOString().slice(0, 10); }
  return d;
};
const siguienteDia = (d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const horariosLibres = (n) => {
  const out = [];
  for (let d = bookingWindow().min; out.length < n; d = siguienteDia(d)) {
    if ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) || isClosedDay(d)) continue;
    for (const t of SLOTS) out.push({ requestedDate: d, requestedTime: t });
  }
  return out.slice(0, n);
};
const advisory = (over = {}) => ({
  name: 'Persona Ficticia', email: 'persona@example.com', phone: '', recipient: 'erika', topic: 'Fiscal',
  context: 'Síntesis ficticia del asunto para la prueba.', requestedDate: firstOpenSlot(), requestedTime: '09:00',
  company: '', privacyAccepted: true, turnstileToken: '', source: 'Directo', relatedParties: '', thirdPartyDataDeclared: true, ...over,
});

// Folio anterior de coordinación conjunta: el sitio ya no los recibe, pero los que existan siguen ocupando las dos agendas.
const volverAmbos = (reference) => env.DB._db.prepare("UPDATE advisory_requests SET recipient = 'ambos', topic = 'Alianza profesional' WHERE reference = ?").run(reference);
const buscar = (cookie, q, type = 'contact', status = '') => adm('/api/admin/items', cookie, { method: 'POST', body: { type, status, q } });

test('buzón retirado: /api/contact responde 410 a cualquier método, sin leer el cuerpo, sin guardar nada ni llamar a la verificación', async () => {
  env.TURNSTILE_SECRET = 'prueba';
  const { DB } = env;
  env.DB = { prepare: (sql) => assert.fail(`no debe consultar D1: ${sql}`), batch: () => assert.fail('no debe escribir en D1') };
  const esperado = { ok: false, message: 'Este formulario ya no está disponible. Agenda tu asesoría virtual o escríbenos por WhatsApp o a contacto@millabogados.mx.' };
  // Lo que mandaría una página vieja que se quedó abierta.
  const viejo = { category: 'Consulta inicial', matter: 'Fiscal', name: 'Persona Ficticia', email: 'persona@example.com', message: 'x'.repeat(100), thirdPartyDataDeclared: true, privacyAccepted: true, turnstileToken: 'tok' };
  for (const [method, body] of [['POST', viejo], ['GET'], ['PUT', viejo], ['DELETE'], ['OPTIONS']]) {
    const { res, data } = await call('/api/contact', { method, body });
    assert.equal(res.status, 410, method);
    assert.deepEqual(data, esperado, method);
    assert.equal(res.headers.get('cache-control'), 'no-store', method);
  }
  const head = await worker.fetch(new Request(ORIGIN + '/api/contact', { method: 'HEAD' }), env);
  assert.deepEqual([head.status, await head.text()], [410, '']);
  // Tampoco si llega de otro sitio o sin formato: la respuesta es la misma y el cuerpo se queda sin leer.
  let leidos = 0;
  const cuerpo = new ReadableStream({ pull(c) { leidos++; c.enqueue(new Uint8Array(1024)); if (leidos > 3) c.close(); } }, { highWaterMark: 0 });
  const otro = await worker.fetch(new Request(ORIGIN + '/api/contact', { method: 'POST', body: cuerpo, duplex: 'half', headers: { origin: 'https://otro.example' } }), env);
  assert.deepEqual([otro.status, leidos], [410, 0]);
  assert.equal(calls.length, 0, 'ni Turnstile, ni correo, ni Panel');
  assert.equal(DB._db.prepare('SELECT COUNT(*) n FROM contact_messages').get().n, 0);
});

test('agenda: registra la solicitud con folio y la guarda en D1 sin la dirección de conexión', async () => {
  const { res, data } = await call('/api/advisory', { method: 'POST', body: advisory({ phone: '+52 55 0000 0000', relatedParties: 'Empresa Ficticia SA' }) });
  assert.equal(res.status, 201);
  assert.match(data.reference, /^CITA-\d{8}-[A-Z2-9]{4}$/);
  assert.equal(data.delivery.email, 'not_configured');
  const row = env.DB._db.prepare('SELECT * FROM advisory_requests').get();
  assert.equal(row.reference, data.reference);
  assert.deepEqual([row.topic, row.name, row.email, row.phone, row.related_parties, row.source, row.status],
    ['Fiscal', 'Persona Ficticia', 'persona@example.com', '+52 55 0000 0000', 'Empresa Ficticia SA', 'Directo', 'pending']);
  assert.deepEqual([row.privacy_accepted, row.third_party_declared], [1, 1]);
  assert.equal(row.ip_hash.length, 32);
  assert.notEqual(row.ip_hash, '203.0.113.7');
  assert.equal(row.privacy_version, AVISO_VERSION, 'guarda la versión del Aviso aceptada');
});

test('agenda: rechaza lo que falta o no es válido y dice qué corregir, sin dos puntos ni punto y coma', async () => {
  const casos = [
    [{ company: 'bot' }, 'No pudimos registrar tu solicitud.'],
    [{ sitio: 'https://bot.example' }, 'No pudimos registrar tu solicitud.'],
    [{ name: 'X' }, 'Escribe tu nombre completo.'],
    [{ name: 'X'.repeat(121) }, 'Uno de los campos es demasiado largo.'],
    [{ email: 'no-es-correo' }, 'Escribe un correo válido para responderte.'],
    [{ phone: 'llámame' }, 'Revisa el teléfono. Escríbelo completo, con lada y sin letras.'],
    [{ privacyAccepted: false }, 'Marca la casilla del Aviso de Privacidad para continuar.'],
    [{ recipient: 'otra' }, 'Elige el tema de tu asunto.'],
    [{ topic: 'Tema inventado' }, 'Elige el tema de tu asunto.'],
    [{ context: 'x'.repeat(19) }, 'Cuéntanos tu asunto en al menos 20 caracteres.'],
    [{ context: 'x'.repeat(5001) }, 'Uno de los campos es demasiado largo.'],
    [{ thirdPartyDataDeclared: false }, 'Confirma que puedes compartir los datos de las otras personas que mencionas.'],
  ];
  for (const [cambio, mensaje] of casos) {
    const { res, data } = await call('/api/advisory', { method: 'POST', body: advisory(cambio) });
    assert.equal(res.status, 400, mensaje);
    assert.deepEqual(data, { ok: false, message: mensaje }, 'sin «code»: el problema no es la fecha');
    assert.doesNotMatch(mensaje, /[:;]/);
  }
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ context: 'x'.repeat(20) }) })).res.status, 201, '20 caracteres bastan');
});

test('agenda: exige Turnstile cuando hay secreto y respeta su veredicto', async () => {
  env.TURNSTILE_SECRET = 'prueba';
  let verdict = false;
  mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: verdict, hostname: 'millabogados.mx', action: 'cita' })]]);
  let r = await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) });
  assert.equal(r.res.status, 403);
  assert.deepEqual(r.data, { ok: false, message: 'No pudimos validar la verificación de seguridad. Complétala de nuevo. Lo que escribiste sigue aquí.' });
  verdict = true;
  r = await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) });
  assert.equal(r.res.status, 201);
  const antes = calls.length;
  r = await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: '' }) });
  assert.equal(r.res.status, 403, 'sin token no se acepta');
  assert.equal(calls.length, antes, 'ni se consulta');
});

test('turnstile: rechaza token de otro dominio o de otro formulario y avisa si el servicio no responde', async () => {
  env.TURNSTILE_SECRET = 'prueba';
  let reply = { success: true, hostname: 'otro.example', action: 'cita' };
  mockFetch([['https://challenges.cloudflare.com/', async () => (reply ? Response.json(reply) : Promise.reject(new Error('caído')))]]);
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) })).res.status, 403, 'dominio distinto');
  reply = { success: true, hostname: 'millabogados.mx', action: 'bandeja' };
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) })).res.status, 403, 'token de la bandeja usado en la agenda');
  reply = { success: true, hostname: 'millabogados.mx', action: 'cita' };
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) })).res.status, 201);
  const sent = calls.find((c) => c.url.includes('siteverify'));
  assert.ok(sent.init.body.get('idempotency_key'), 'envía clave de idempotencia');
  reply = null;
  const caido = await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) });
  assert.equal(caido.res.status, 503);
  assert.equal(caido.data.message, 'La verificación de seguridad no respondió. Intenta de nuevo en un momento. Lo que escribiste sigue aquí.');
});

test('agenda: rechaza otro origen, contenido que no es JSON y un JSON que no se puede leer', async () => {
  const r = await call('/api/advisory', { method: 'POST', body: advisory(), headers: { origin: 'https://evil.example' } });
  assert.equal(r.res.status, 403);
  const crudo = (tipo, body) => worker.fetch(new Request(ORIGIN + '/api/advisory', { method: 'POST', headers: { 'content-type': tipo, origin: ORIGIN }, body }), env);
  assert.equal((await crudo('text/plain', 'x')).status, 415);
  for (const body of ['{', '[]', 'null']) {
    const res = await crudo('application/json', body);
    assert.equal(res.status, 400, body);
    assert.equal((await res.json()).message, 'No pudimos leer tu solicitud. Intenta de nuevo.');
  }
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
});

test('agenda: limita a 5 envíos por hora desde la misma conexión', async () => {
  // Un correo y un horario distintos cada vez: lo único que se repite es la conexión.
  const pedir = (h, i) => call('/api/advisory', { method: 'POST', body: advisory({ ...h, email: `persona${i}@example.com` }) });
  const horarios = horariosLibres(6);
  for (let i = 0; i < 5; i++) assert.equal((await pedir(horarios[i], i)).res.status, 201);
  const sexta = await pedir(horarios[5], 5);
  assert.equal(sexta.res.status, 429);
  assert.deepEqual(sexta.data, { ok: false, message: 'Recibimos varias solicitudes desde tu conexión. Intenta de nuevo en una hora o escríbenos por WhatsApp.' });
});

test('agenda: envía aviso a la firma y acuse a la persona con Resend cuando está configurado', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-28T15:00:00Z') });
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  const { data } = await call('/api/advisory', { method: 'POST', body: advisory({ requestedDate: '2026-12-29', requestedTime: '11:00' }) });
  assert.equal(data.delivery.email, 'sent');
  const enviados = calls.map((c) => JSON.parse(c.init.body));
  assert.deepEqual(enviados.map((b) => b.to[0]).sort(), ['contacto@millabogados.mx', 'persona@example.com']);
  const firm = enviados.find((b) => b.to[0] === 'contacto@millabogados.mx');
  assert.equal(firm.reply_to, 'persona@example.com');
  assert.equal(firm.subject, `Asesoría por videollamada · Abogada Titular · 2026-12-29, 11 a. m. · ${data.reference}`);
  assert.match(firm.text, /^Tema: Fiscal$/m);
  assert.match(firm.text, /^Horario solicitado: martes 29 de diciembre de 2026, 11 a\. m\., hora de la Ciudad de México$/m);
  // El acuse invita a responder: la respuesta debe llegar a la firma, no al remitente (que no tiene buzón).
  const acuse = enviados.find((b) => b.to[0] === 'persona@example.com');
  assert.deepEqual(acuse.reply_to, ['contacto@millabogados.mx']);
  assert.equal(acuse.subject, `Tu solicitud de asesoría · ${data.reference}`);
  assert.equal(acuse.text, [
    'Hola, Persona Ficticia:', '',
    `Recibimos tu solicitud de asesoría por videollamada. Tu folio es ${data.reference}.`,
    'Pediste el martes 29 de diciembre de 2026, 11 a. m., hora de la Ciudad de México. La cita es con Erika Berenice Milla Sánchez, Abogada Titular.',
    'Apartamos ese horario mientras te confirmamos. La confirmación y el enlace te llegan a este correo, o por WhatsApp si nos diste tu número.', '',
    'Si necesitas cambiar la cita, responde a este correo con tu folio.',
    'Pedir la cita no significa que ya aceptamos el asunto ni crea por sí solo una relación abogado-cliente.', '',
    'MILLA ABOGADOS',
  ].join('\n'));
  assert.doesNotMatch(`${acuse.subject}\n${acuse.text.split('\n').slice(1).join('\n')}`, /[:;]|consulta/i, 'sólo el saludo lleva dos puntos');
});

test('agenda: el correo escribe la hora como se dice y la base guarda HH:MM', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  const textos = { '09:00': '9 a. m.', '11:00': '11 a. m.', '13:00': '1 p. m.', '16:00': '4 p. m.' };
  assert.deepEqual(Object.keys(textos), SLOTS);
  for (const [requestedTime, texto] of Object.entries(textos)) {
    const email = `persona${requestedTime.slice(0, 2)}@example.com`;
    const { data } = await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime, email }) });
    const acuse = calls.map((c) => JSON.parse(c.init.body)).find((b) => b.to[0] === email);
    assert.ok(acuse.text.includes(`, ${texto}, hora de la Ciudad de México.`), acuse.text);
    assert.equal(env.DB._db.prepare('SELECT requested_time FROM advisory_requests WHERE reference = ?').get(data.reference).requested_time, requestedTime);
  }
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

test('agenda: registra la solicitud, ocupa su horario y un folio anterior de «ambos» ocupa las dos agendas', async () => {
  const body = advisory();
  const first = await call('/api/advisory', { method: 'POST', body });
  assert.equal(first.res.status, 201);
  assert.match(first.data.reference, /^CITA-\d{8}-[A-Z2-9]{4}$/);
  const again = await call('/api/advisory', { method: 'POST', body: advisory({ email: 'otra@example.com' }) });
  assert.equal(again.res.status, 409, 'el mismo horario no se puede tomar dos veces');
  assert.deepEqual(again.data, { ok: false, message: 'Ese horario se acaba de ocupar. Elige otro. Lo que escribiste sigue aquí.', code: 'slot_taken' });
  const d = body.requestedDate;
  const erika = (await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`)).data.availability[d];
  const socios = (await call(`/api/advisory?recipient=socios&start=${d}&end=${d}`)).data.availability[d];
  assert.ok(!erika.includes('09:00'));
  assert.ok(socios.includes('09:00'), 'la agenda del Socio Director sigue libre');
  volverAmbos(first.data.reference);
  for (const recipient of ['erika', 'socios']) {
    assert.ok(!(await call(`/api/advisory?recipient=${recipient}&start=${d}&end=${d}`)).data.availability[d].includes('09:00'), recipient);
  }
  const socio = await call('/api/advisory', { method: 'POST', body: advisory({ recipient: 'socios', topic: 'Alianzas estratégicas', email: 'otra@example.com' }) });
  assert.equal(socio.res.status, 409);
});

test('agenda: el sitio ya no recibe «ambos», que ocupaba dos agendas con una sola solicitud', async () => {
  const d = firstOpenSlot();
  assert.equal((await call(`/api/advisory?recipient=ambos&start=${d}&end=${d}`)).res.status, 400);
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ recipient: 'ambos', topic: 'Alianza profesional' }) })).res.status, 400);
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
});

test('agenda: nadie puede apartar toda la agenda en poco tiempo, aunque cambie de conexión y de correo', async () => {
  const horarios = horariosLibres(16);
  const { error } = console;
  const avisos = [];
  console.error = (...a) => avisos.push(a.join(' '));
  try {
    const pedir = (i) => worker.fetch(reqFrom(`203.0.113.${100 + i}`, '/api/advisory', { method: 'POST', body: advisory({ ...horarios[i], email: `persona${i}@example.com` }) }), env);
    for (let i = 0; i < 12; i++) assert.equal((await pedir(i)).status, 201);
    const demas = await pedir(12);
    assert.equal(demas.status, 503);
    assert.match((await demas.json()).message, /WhatsApp/);
    // Tampoco en ráfaga.
    assert.ok((await Promise.all([13, 14, 15].map(pedir))).every((r) => r.status === 503));
    assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 12);
    assert.ok(avisos.some((a) => /agenda_saturada/.test(a)), 'queda un aviso en Issues');
    assert.ok(!avisos.some((a) => /persona|203\.0/.test(a)), 'sin datos de nadie');
    // Pasada la hora vuelve a recibir.
    env.DB._db.prepare('UPDATE advisory_requests SET created_at = ?').run(new Date(Date.now() - 3700_000).toISOString());
    assert.equal((await pedir(12)).status, 201);
  } finally { console.error = error; }
});

test('agenda: el reintento de la última solicitud que cabía en la hora también recibe su folio', async () => {
  const horarios = horariosLibres(6);
  const pedir = (i) => worker.fetch(reqFrom('203.0.113.61', '/api/advisory', { method: 'POST', body: advisory({ ...horarios[i], email: `persona${i}@example.com` }) }), env);
  let ultima;
  for (let i = 0; i < 5; i++) { ultima = await pedir(i); assert.equal(ultima.status, 201); }
  const repetida = await pedir(4);
  assert.equal(repetida.status, 200);
  assert.equal((await repetida.json()).reference, (await ultima.json()).reference);
  assert.equal((await pedir(5)).status, 429, 'una distinta sí se detiene');
});

test('agenda: si se perdió la respuesta, repetir el mismo envío devuelve el mismo folio y no ocupa otro horario', async () => {
  const body = advisory({ email: 'reintento@example.com' });
  const primera = await call('/api/advisory', { method: 'POST', body });
  assert.equal(primera.res.status, 201);
  const repetida = await call('/api/advisory', { method: 'POST', body });
  assert.equal(repetida.res.status, 200);
  assert.equal(repetida.data.reference, primera.data.reference);
  assert.equal(env.DB._db.prepare("SELECT COUNT(*) AS n FROM advisory_requests WHERE email = 'reintento@example.com'").get().n, 1);
  // Si algo cambió no es el mismo envío, y nadie más recibe el folio ajeno.
  for (const cambio of [{ email: 'otra@example.com' }, { context: `${body.context} Otro asunto.` }, { phone: '5500000000' }]) {
    const r = await call('/api/advisory', { method: 'POST', body: { ...body, ...cambio } });
    assert.equal(r.res.status, 409);
    assert.equal(r.data.code, 'slot_taken');
    assert.equal(r.data.reference, undefined);
  }
});

test('agenda: una fecha que no existe o un dato que no es texto responde 400, no 500', async () => {
  for (const q of ['start=2026-13-45&end=2026-13-46', 'start=2026-12-32&end=2026-12-32']) {
    assert.equal((await call(`/api/advisory?recipient=erika&${q}`)).res.status, 400);
  }
  for (const cambio of [{ requestedDate: '2027-01-99' }, { requestedDate: ['2026-12-29'] }, { requestedTime: { toString: 1 } }]) {
    assert.equal((await call('/api/advisory', { method: 'POST', body: advisory(cambio) })).res.status, 400);
  }
});

test('agenda: el acuse no repite un nombre que parece una dirección y el aviso a la firma no admite renglones ajenos', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  const correos = async (cambio) => {
    calls.length = 0;
    assert.equal((await call('/api/advisory', { method: 'POST', body: advisory(cambio) })).res.status, 201);
    const enviados = calls.map((c) => JSON.parse(c.init.body));
    return { acuse: enviados.find((b) => b.to[0] === cambio.email).text, firma: enviados.find((b) => b.to[0] !== cambio.email).text };
  };
  const a = await correos({ email: 'a@example.com', requestedTime: '09:00', name: 'Gana dinero en www.sitio-malo.invalid', relatedParties: 'Juan\nCal.com: reserva creada' });
  assert.match(a.acuse, /^Hola:/);
  assert.equal(a.firma.match(/^Cal\.com:/gm).length, 1);
  const b = await correos({ email: 'b@example.com', requestedTime: '11:00', name: 'M.A. López' });
  assert.match(b.acuse, /^Hola, M\.A\. López:/);
});

test('agenda: rechaza fin de semana, horario fuera de catálogo, tema ajeno y fecha fuera de ventana', async () => {
  const { min, max } = bookingWindow();
  let sat = min;
  while (new Date(`${sat}T12:00:00Z`).getUTCDay() !== 6) sat = siguienteDia(sat);
  // La fecha y la hora llevan «slot_invalid»: la página vuelve a ese paso sin leer el texto.
  for (const cambio of [{ requestedDate: sat }, { requestedTime: '10:00' }, { requestedTime: '' }, { requestedDate: '2020-01-06' }, { requestedDate: siguienteDia(max) },
    { requestedDate: '2026-02-30' }, { requestedDate: 'mañana' }, { requestedDate: '' }]) {
    const { res, data } = await call('/api/advisory', { method: 'POST', body: advisory(cambio) });
    assert.equal(res.status, 400, JSON.stringify(cambio));
    assert.deepEqual(data, { ok: false, message: 'Elige una fecha y un horario disponibles.', code: 'slot_invalid' }, JSON.stringify(cambio));
  }
  const tema = await call('/api/advisory', { method: 'POST', body: advisory({ topic: 'Alianzas estratégicas' }) });
  assert.equal(tema.res.status, 400);
  assert.equal(tema.data.code, undefined);
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
});

// Las horas de estas pruebas son de la Ciudad de México (UTC-6): 16:00 allá son las 22:00 en UTC.
test('agenda: la primera fecha es el siguiente día hábil si se pide antes de las 16:00 de un día hábil; si no, el segundo', () => {
  const casos = [
    // [momento, primera fecha, última fecha, qué se prueba]
    ['2026-12-28T15:59:59-06:00', '2026-12-29', '2027-01-26', 'lunes hábil, un segundo antes de las 16:00'],
    ['2026-12-28T16:00:00-06:00', '2026-12-30', '2027-01-26', 'lunes hábil, a las 16:00 en punto'],
    ['2026-12-28T20:00:00-06:00', '2026-12-30', '2027-01-26', 'lunes en la noche, cuando en UTC ya es martes'],
    ['2026-12-29T00:30:00-06:00', '2026-12-30', '2027-01-27', 'martes de madrugada: ya es otro día hábil'],
    ['2027-01-08T10:00:00-06:00', '2027-01-11', '2027-02-06', 'viernes en la mañana: el lunes'],
    ['2027-01-08T21:30:00-06:00', '2027-01-12', '2027-02-06', 'viernes en la noche: el martes'],
    ['2027-01-09T09:00:00-06:00', '2027-01-12', '2027-02-07', 'sábado: el martes'],
    ['2027-01-10T23:59:00-06:00', '2027-01-12', '2027-02-08', 'domingo: el martes'],
    ['2026-12-24T10:00:00-06:00', '2026-12-28', '2027-01-22', 'víspera de día inhábil: se salta el 25 y el fin de semana'],
    ['2026-12-24T17:00:00-06:00', '2026-12-29', '2027-01-22', 'víspera de día inhábil, después de las 16:00'],
    ['2026-12-25T10:00:00-06:00', '2026-12-29', '2027-01-23', 'el propio día inhábil, aunque sea viernes y temprano'],
    ['2026-12-31T17:00:00-06:00', '2027-01-05', '2027-01-29', 'fin de año: el 1 de enero no se trabaja'],
    ['2027-01-29T12:00:00-06:00', '2027-02-02', '2027-02-27', 'viernes antes del primer lunes de febrero'],
  ];
  for (const [momento, min, max, que] of casos) assert.deepEqual(bookingWindow(new Date(momento)), { min, max }, que);
});

test('agenda: la consulta de horarios y el registro usan la misma primera fecha', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-28T15:59:00-06:00') });
  const libres = async () => Object.keys((await call('/api/advisory?recipient=erika&start=2026-12-28&end=2027-01-05')).data.availability);
  const pedir = (requestedDate, requestedTime) => call('/api/advisory', { method: 'POST', body: advisory({ requestedDate, requestedTime, email: `p${requestedTime.slice(0, 2)}@example.com` }) });
  assert.deepEqual(await libres(), ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-04', '2027-01-05']);
  assert.equal((await pedir('2026-12-29', '09:00')).res.status, 201);
  t.mock.timers.setTime(new Date('2026-12-28T16:00:00-06:00').getTime());
  assert.deepEqual(await libres(), ['2026-12-30', '2026-12-31', '2027-01-04', '2027-01-05']);
  const tarde = await pedir('2026-12-29', '11:00');
  assert.deepEqual([tarde.res.status, tarde.data.code], [400, 'slot_invalid']);
  assert.equal((await pedir('2026-12-30', '11:00')).res.status, 201);
});

test('agenda: si las 16:00 pasan mientras se atiende la solicitud, la fecha que ya se aceptó sigue valiendo', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-28T15:59:59-06:00') });
  env.TURNSTILE_SECRET = 'prueba';
  mockFetch([['https://challenges.cloudflare.com/', async () => {
    t.mock.timers.setTime(new Date('2026-12-28T16:00:02-06:00').getTime());
    return Response.json({ success: true, hostname: 'millabogados.mx', action: 'cita' });
  }]]);
  const { res } = await call('/api/advisory', { method: 'POST', body: advisory({ requestedDate: '2026-12-29', turnstileToken: 'tok' }) });
  assert.equal(res.status, 201, 'no se le dice que el horario se ocupó');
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
  assert.equal(booking.init.headers['cal-api-version'], '2026-02-25', 'versión que exige Cal.com para crear reservas');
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
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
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
  const firm = calls.filter((c) => c.url.startsWith('https://api.resend.com/')).map((c) => JSON.parse(c.init.body)).find((b) => b.to[0] === 'contacto@millabogados.mx');
  assert.match(firm.text, /no se comparó con tu calendario, así que verifica que esté libre antes de confirmar/);
  mockFetch([['https://api.cal.com/', async () => Promise.reject(new DOMException('tiempo', 'TimeoutError'))]]);
  assert.equal((await call(`/api/advisory?recipient=erika&start=${d}&end=${d}`)).data.source, 'local', 'un tiempo agotado tampoco rompe la agenda');
});

test('servicios externos: Resend y Cal.com llevan límite de tiempo', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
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
  const sent = guardarMensaje({ message: `=SUMA(1;2) ${MENSAJE.message}` });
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
  assert.ok(csv.data.startsWith('"Folio",'), 'encabezados en español, entre comillas');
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
  const sent = guardarMensaje();
  const { cookie } = await adminLogin();
  for (const status of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    const r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: sent.data.reference, status } });
    assert.equal(r.res.status, 400, status);
    assert.equal((await adm(`/api/admin/items?type=contact&status=${status}`, cookie)).res.status, 400);
  }
  assert.throws(() => env.DB._db.prepare("UPDATE contact_messages SET status = 'inventado'").run(), /estado inválido/);
});

test('agenda: dos solicitudes simultáneas no ocupan el mismo horario', async () => {
  const [a, b] = await Promise.all([
    call('/api/advisory', { method: 'POST', body: advisory({ recipient: 'erika', topic: 'Fiscal' }) }),
    worker.fetch(reqFrom('203.0.113.50', '/api/advisory', { method: 'POST', body: advisory({ topic: 'Amparo', email: 'otra@example.com' }) }), env),
  ]);
  const codes = [a.res.status, b.status].sort();
  assert.deepEqual(codes, [201, 409]);
  const live = env.DB._db.prepare("SELECT COUNT(*) n FROM advisory_requests WHERE status IN ('pending','confirmed')").get().n;
  assert.equal(live, 1);
  const ocupado = { ok: false, message: 'Ese horario se acaba de ocupar. Elige otro. Lo que escribiste sigue aquí.', code: 'slot_taken' };
  assert.deepEqual(a.res.status === 409 ? a.data : await b.json(), ocupado);
  // El horario se ve libre al consultarlo y se ocupa justo antes de guardar: también ahí va el código que regresa a la fecha.
  const { prepare } = env.DB;
  const alGuardar = (hacer) => { env.DB.prepare = (sql) => (/^INSERT INTO advisory_requests/.test(sql) && hacer()) || prepare(sql); };
  alGuardar(() => { env.DB._db.prepare("UPDATE advisory_requests SET requested_time = '16:00'").run(); });
  const tarde = await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '16:00', email: 'tercera@example.com' }) });
  assert.deepEqual([tarde.res.status, tarde.data], [409, ocupado]);
  // Igual si quien lo impide es el índice único de la base.
  alGuardar(() => ({ bind: () => ({ run: async () => { throw new Error('D1_ERROR: UNIQUE constraint failed: advisory_requests.recipient, advisory_requests.requested_date, advisory_requests.requested_time'); } }) }));
  const indice = await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '13:00', email: 'tercera@example.com' }) });
  assert.deepEqual([indice.res.status, indice.data], [409, ocupado]);
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 1);
});

test('bandeja: reactivar una cita respeta el choque con «ambos»', async () => {
  await addAdmin();
  const a = await call('/api/advisory', { method: 'POST', body: advisory({ recipient: 'erika' }) });
  const { cookie } = await adminLogin();
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'cancelled' } });
  const b = await worker.fetch(reqFrom('203.0.113.51', '/api/advisory', { method: 'POST', body: advisory({ recipient: 'socios', topic: 'Alianzas estratégicas', email: 'otra@example.com' }) }), env);
  assert.equal(b.status, 201);
  volverAmbos((await b.json()).reference);
  const back = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'pending' } });
  assert.equal(back.res.status, 409);
});

test('bandeja: el titular suprime datos (ARCO); el equipo no puede', async () => {
  await addAdmin();
  await addAdmin('equipo@example.com', EQUIPO, 'equipo');
  const sent = guardarMensaje();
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
  guardarMensaje({ createdAt: '2020-01-01T00:00:00.000Z' });
  await call('/api/advisory', { method: 'POST', body: advisory() });
  env.DB._db.prepare("UPDATE advisory_requests SET created_at = '2020-01-01T00:00:00.000Z'").run();
  env.DB._db.prepare("INSERT INTO admin_login_attempts (at, ip_hash, email, ok) VALUES ('2020-01-01T00:00:00.000Z', 'x', 'y', 0)").run();
  await cleanup(env);
  for (const tabla of ['contact_messages', 'advisory_requests']) assert.equal(env.DB._db.prepare(`SELECT ip_hash FROM ${tabla}`).get().ip_hash, '', tabla);
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM admin_login_attempts').get().n, 0);
});

test('agenda: el canal de origen sólo admite categorías fijas', async () => {
  await call('/api/advisory', { method: 'POST', body: advisory({ source: 'texto libre con datos de alguien' }) });
  assert.equal(env.DB._db.prepare('SELECT source FROM advisory_requests').get().source, 'Otro');
});

test('turnstile: las claves de prueba sólo valen con TURNSTILE_TEST_MODE, y los errores del servicio dan 503', async () => {
  env.TURNSTILE_SECRET = '1x0000000000000000000000000000000AA';
  mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: true, hostname: 'example.com' })]]);
  const dummy = () => call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' }) });
  assert.equal((await dummy()).res.status, 503, 'sin la marca, una clave de prueba no se acepta');
  env.TURNSTILE_TEST_MODE = '1';
  assert.equal((await dummy()).res.status, 201, 'con la marca de pruebas sí');
  delete env.TURNSTILE_TEST_MODE;
  env.TURNSTILE_SECRET = 'real';
  for (const codes of [['internal-error'], ['invalid-input-secret']]) {
    mockFetch([['https://challenges.cloudflare.com/', async () => Response.json({ success: false, 'error-codes': codes })]]);
    assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ turnstileToken: 'tok' }) })).res.status, 503, codes[0]);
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
  assert.equal(calls.find((c) => c.url === 'https://api.cal.com/v2/bookings/bk_9/cancel').init.headers['cal-api-version'], '2026-02-25');
  assert.ok(r.data.pendientes.some((t) => /correos/.test(t)), 'pide borrar los correos');
  const row = env.DB._db.prepare('SELECT cal_booking_uid FROM advisory_requests WHERE reference = ?').get(a.data.reference);
  assert.equal(row.cal_booking_uid, null);
});

test('límites: las direcciones IPv6 del mismo bloque /64 comparten el límite', async () => {
  const horarios = horariosLibres(7);
  let n = 0;
  const desde = (ip) => { const i = n++; return worker.fetch(reqFrom(ip, '/api/advisory', { method: 'POST', body: advisory({ ...horarios[i], email: `persona${i}@example.com` }) }), env); };
  for (let i = 1; i <= 5; i++) assert.equal((await desde(`2001:db8:1:2::${i}`)).status, 201);
  assert.equal((await desde('2001:db8:1:2:abcd::99')).status, 429);
  assert.equal((await desde('2001:db8:1:3::1')).status, 201, 'otro bloque no comparte el límite');
});

test('bandeja: las búsquedas quedan en la bitácora sin guardar el término', async () => {
  await addAdmin();
  guardarMensaje();
  const { cookie } = await adminLogin();
  const r = await buscar(cookie, 'ficticia');
  assert.equal(r.data.items.length, 1, 'sin distinguir mayúsculas');
  const row = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'búsqueda'").get();
  assert.ok(row && !/Ficticia/i.test(row.detail));
  assert.equal((await adm('/api/admin/items?type=contact&q=nadie', cookie)).data.items.length, 1, 'en la dirección no se busca: ahí el nombre quedaría en los registros');
});

test('bandeja: buscar un nombre largo o con signos funciona (D1 rechaza patrones de LIKE de más de 50 bytes)', async () => {
  await addAdmin();
  const largo = 'Procuraduría de Protección al Ambiente del Estado de México, Oficina 100%_A';
  guardarMensaje({ related_parties: largo });
  guardarMensaje({ name: 'Otra Persona', email: 'otra@example.com', related_parties: '' });
  const { cookie } = await adminLogin();
  const { prepare } = env.DB;
  env.DB.prepare = (sql) => { assert.ok(!/\bLIKE \?/.test(sql), 'ninguna búsqueda usa LIKE con lo que escribe la persona'); return prepare(sql); };
  for (const [q, n] of [[largo, 1], [largo.slice(0, 48), 1], [largo.slice(0, 49), 1], ['100%_A', 1], ['%', 1], ['_', 1], ['x'.repeat(200), 0], ['', 2]]) {
    const r = await buscar(cookie, q);
    assert.equal(r.res.status, 200, q);
    assert.equal(r.data.items.length, n, q);
  }
  assert.equal((await buscar(cookie, '', 'contact', 'inventado')).res.status, 400);
  assert.equal((await buscar('', 'x')).res.status, 401);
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
  assert.doesNotMatch(r.data.message, /Ley Federal del Trabajo/, 'al cliente no se le cita la ley');
  assert.equal(r.data.code, 'slot_invalid');
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
  assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ requestedDate: '2026-12-28' }) })).res.status, 201);
  const empty = await call('/api/advisory?recipient=erika&start=2027-01-04&end=2027-01-08');
  assert.deepEqual(empty.data.closed, []);
  // En la víspera, el 25 también queda antes de la primera fecha: se dice que es día de descanso, no sólo «elige otra».
  t.mock.timers.setTime(new Date('2026-12-24T10:00:00-06:00').getTime());
  const vispera = await call('/api/advisory', { method: 'POST', body: advisory({ requestedDate: '2026-12-25' }) });
  assert.deepEqual([vispera.res.status, vispera.data.message, vispera.data.code],
    [400, 'Ese día es de descanso obligatorio y no damos citas. Elige otra fecha. Lo que escribiste sigue aquí.', 'slot_invalid']);
});

// ---------- Conexión con el Panel de MILLA ----------
const PANEL_URL = 'https://panel-milla.internal/api/intake';
const PANEL_SUPRIMIR_URL = 'https://panel-milla.internal/api/intake/suprimir';
const PANEL_ESTADO_URL = 'https://panel-milla.internal/api/intake/estado';
// Panel simulado: comprueba la firma HMAC-SHA256 (fecha + '.' + cuerpo) y la ventana de ±300 s, como el Panel real.
// Sin `responder`, se comporta como el contrato: la entrega crea 2 registros por folio (cliente y tarea o evento) o
// responde «duplicado», y la supresión responde «suprimido» con los registros de ese folio o «sin_registros».
function panelMock(clave, responder) {
  const recibidos = [];
  const creados = new Map();
  const contrato = (url, init) => {
    const { folio } = JSON.parse(init.body);
    if (url === PANEL_SUPRIMIR_URL) {
      const n = creados.get(folio) || 0;
      creados.set(folio, 0);
      return Response.json(n ? { status: 'suprimido', registros: n } : { status: 'sin_registros' });
    }
    if (url === PANEL_ESTADO_URL) return Response.json({ status: creados.get(folio) ? 'actualizado' : 'sin_registros' });
    if (creados.has(folio)) return Response.json({ status: 'duplicado' });
    creados.set(folio, 2);
    return Response.json({ status: 'creado' }, { status: 201 });
  };
  return {
    recibidos,
    creados,
    fetch: async (url, init) => {
      const fecha = init.headers['x-fecha'];
      const esperada = createHmac('sha256', clave).update(`${fecha}.${init.body}`).digest('hex');
      const vigente = /^\d+$/.test(fecha) && Math.abs(Date.now() / 1000 - Number(fecha)) <= 300;
      const valida = init.headers['x-firma'] === esperada && vigente;
      recibidos.push({ url, init, body: JSON.parse(init.body), valida });
      if (!valida) return Response.json({ status: 'firma' }, { status: 401 });
      return (responder || contrato)(url, init);
    },
  };
}
const entregas = (panel) => panel.recibidos.filter((r) => r.url === PANEL_URL);
const estados = (panel) => panel.recibidos.filter((r) => r.url === PANEL_ESTADO_URL);
const estadoRow = (table, ref) => env.DB._db.prepare(`SELECT panel_estado, panel_estado_at FROM ${table} WHERE reference = ?`).get(ref);
const supresiones = (panel) => panel.recibidos.filter((r) => r.url === PANEL_SUPRIMIR_URL);
const supresionRow = (table, ref) => env.DB._db.prepare(`SELECT panel_supresion, panel_supresion_at FROM ${table} WHERE reference = ?`).get(ref);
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

test('panel: entrega un mensaje guardado del buzón con el cuerpo del contrato, firmado, y lo anota como entregado', async () => {
  const panel = conectarPanel();
  const ctx = makeCtx();
  const { data } = guardarMensaje({}, ctx);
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
    telefono: '+52 55 0000 0000', categoria: 'Consulta inicial', materia: 'Fiscal', mensaje: MENSAJE.message,
    personas_relacionadas: 'Empresa Ficticia SA', origen: 'Directo', cita: null,
  });
  assert.deepEqual(Object.keys(body), ['folio', 'tipo', 'recibido', 'nombre', 'correo', 'telefono', 'categoria', 'materia', 'mensaje', 'personas_relacionadas', 'origen', 'cita']);
  const row = panelRow('contact_messages', data.reference);
  assert.equal(row.panel_status, 'entregado');
  assert.ok(row.panel_at);
});

test('panel: entrega la cita con fecha, hora, agenda y tema', async () => {
  // El Panel no contesta hasta que la persona ya tiene su respuesta.
  let contestar;
  const espera = new Promise((r) => { contestar = r; });
  const panel = conectarPanel(async () => { await espera; return Response.json({ status: 'creado' }, { status: 201 }); });
  setTimeout(contestar, 1000).unref();
  const ctx = makeCtx();
  const body = advisory({ recipient: 'socios', topic: 'Alianzas estratégicas', requestedTime: '16:00' });
  const { res, data } = await callCtx('/api/advisory', { method: 'POST', body }, ctx);
  assert.equal(res.status, 201);
  assert.equal(panelRow('advisory_requests', data.reference).panel_status, null, 'la respuesta al visitante no espera al Panel');
  contestar();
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
  const a = guardarMensaje({}, ctx);
  const c = await callCtx('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '11:00' }) }, ctx);
  assert.equal(c.res.status, 201);
  delete env.PANEL;
  env.MILLA_INTAKE_SECRET = clave;
  const b = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  assert.equal(b.res.status, 201);
  await ctx.settle();
  const sinCtx = await worker.fetch(req('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '13:00', email: 'otra@example.com' }) }), env);
  assert.equal(sinCtx.status, 201, 'sin ctx tampoco falla');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, null);
  for (const x of [b, c]) assert.equal(panelRow('advisory_requests', x.data.reference).panel_status, null);
  assert.equal(await entregarAlPanel(env, a.data.reference, 'buzon'), 'sin_configurar');
});

test('panel: si falla queda el error y el cron lo reintenta; «duplicado» (200) cuenta como entregado', async () => {
  let respuesta = () => Response.json({ status: 'error' }, { status: 500 });
  const panel = conectarPanel((...x) => respuesta(...x));
  const ctx = makeCtx();
  const { data } = guardarMensaje({}, ctx);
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
  const { data } = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:401');
  conectarPanel(() => Response.json({ status: 'apagado' }, { status: 503 }));
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', data.reference).panel_status, 'error:503');
});

test('panel: una fila suprimida nunca se entrega; si ya estaba en el Panel se suprime allá, también cuando vuelve la conexión', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  // Un folio que se suprime antes de que exista la conexión: nunca llegó al Panel.
  const pendiente = guardarMensaje();
  // Otro que sí llegó al Panel y se suprime mientras la conexión está desconfigurada.
  const panel = conectarPanel();
  const ctx = makeCtx();
  const entregado = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  assert.equal(entregas(panel).length, 1);
  delete env.PANEL;
  const s1 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: pendiente.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(!s1.data.pendientes.some((x) => /Panel/.test(x)), 'lo que no llegó al Panel no pide nada');
  assert.equal(s1.data.panel.supresion, null);
  assert.equal(supresionRow('contact_messages', pendiente.data.reference).panel_supresion, null);
  const s2 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref: entregado.data.reference, reason: 'Lo pidió Persona Ficticia por correo' } });
  assert.equal(s2.data.panel.supresion, 'error:sin_configurar');
  const aviso = s2.data.pendientes.find((x) => /todavía no confirma la supresión/.test(x));
  assert.match(aviso, /conexión con el Panel no está configurada/);
  assert.match(aviso, /en cuanto la conexión quede configurada/);
  assert.match(aviso, /antes de responder a la persona, confirma en el folio que diga «Borrado también en el Panel»/);
  assert.ok(!s2.data.pendientes.some((x) => /No hace falta|próxima hora|Suprime también/.test(x)), 'no promete lo que no está confirmado');
  assert.equal(supresionRow('advisory_requests', entregado.data.reference).panel_supresion, 'error:sin_configurar');
  // Vuelve la conexión: el cron no entrega las filas suprimidas, pero sí pide al Panel suprimir lo que ya tenía.
  env.PANEL = panel;
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(entregas(panel).length, 1, 'el cron no envía la fila suprimida');
  const [sup] = supresiones(panel);
  assert.ok(sup.valida, 'firmada con el mismo secreto');
  assert.deepEqual(sup.body, { folio: entregado.data.reference, motivo: 'Supresión de datos personales registrada en la bandeja del sitio.' });
  assert.ok(!sup.body.motivo.includes('Persona Ficticia'), 'el motivo escrito en la bandeja no viaja al Panel');
  assert.equal(supresionRow('advisory_requests', entregado.data.reference).panel_supresion, 'hecho');
  // La bitácora guarda los dos resultados: el intento sin conexión y la confirmación del cron (la última).
  const notas = env.DB._db.prepare("SELECT user_id, detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ? ORDER BY id").all(entregado.data.reference);
  assert.equal(notas.length, 2);
  assert.match(notas[0].detail, /todavía no confirma/);
  const nota = notas[1];
  assert.equal(nota.user_id, null);
  assert.match(nota.detail, /suprimidos también en el Panel de MILLA \(2 registros\)/);
  assert.equal(await entregarAlPanel(env, pendiente.data.reference, 'buzon'), 'omitido');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, 2, 'lo hecho no se repite y lo suprimido no se entrega');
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

test('panel: el estado que se cambia en la bandeja llega solo al Panel, en citas y en mensajes', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const panel = conectarPanel();
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  const b = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(estados(panel).length, 0, 'el estado inicial no se avisa');
  const r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'cancelled' } });
  assert.deepEqual([r.res.status, r.data.panel, r.data.pendientes], [200, 'hecho', []]);
  const [{ url, init, body, valida }] = estados(panel);
  assert.equal(url, PANEL_ESTADO_URL);
  assert.ok(valida, 'firmado igual que la entrega');
  assert.equal(init.redirect, 'manual');
  const fila = env.DB._db.prepare('SELECT status, updated_at FROM advisory_requests').get();
  assert.deepEqual(body, { folio: a.data.reference, tipo: 'cita', estado: 'cancelled', actualizado: fila.updated_at }, 'sin datos de la persona');
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'hecho');
  assert.equal(env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'estado' AND reference = ?").get(a.data.reference).detail, 'Por confirmar → Cancelada');
  const m = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: b.data.reference, status: 'respondido' } });
  assert.equal(m.data.panel, 'hecho');
  assert.deepEqual([estados(panel).at(-1).body.tipo, estados(panel).at(-1).body.estado], ['buzon', 'respondido']);
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(estados(panel).length, 2, 'lo hecho no se repite');
  assert.equal((await adm('/api/admin/summary', cookie)).data.panel.estados, 0);
});

test('panel: si el Panel no toma el cambio de estado, se dice por qué, se cuenta en el resumen y el cron lo repite', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const ctx = makeCtx();
  let caido = false;
  const base = conectarPanel();
  const normal = base.fetch;
  base.fetch = (url, init) => (caido && url === PANEL_ESTADO_URL ? Promise.resolve(new Response('no', { status: 404 })) : normal(url, init));
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  caido = true;
  const r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'confirmed' } });
  assert.equal(r.res.status, 200, 'el cambio se guarda aunque el Panel no responda');
  assert.equal(r.data.panel, 'error:404');
  assert.match(r.data.pendientes[0], /todavía no muestra este cambio del folio CITA-.* \(el Panel todavía no tiene publicada esa función\)\. El sitio vuelve a avisarle cada hora\.$/);
  assert.equal((await adm('/api/admin/summary', cookie)).data.panel.estados, 1);
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'error:404');
  caido = false;
  assert.deepEqual(await reintentarEstadoPanel(env), { intentos: 1, hechos: 1 });
  assert.equal(estados(base).at(-1).body.estado, 'confirmed');
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'hecho');
  assert.equal((await adm('/api/admin/summary', cookie)).data.panel.estados, 0);
});

test('panel: un folio que cambió antes de llegar al Panel avisa su estado al entregarse; uno cancelado sin entregar no se envía', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel(() => new Response('no', { status: 503 }));
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  const b = await callCtx('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '13:00' }) }, ctx);
  await ctx.settle();
  for (const [ref, status] of [[a.data.reference, 'confirmed'], [b.data.reference, 'cancelled']]) {
    const r = await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref, status } });
    assert.deepEqual([r.data.panel, r.data.pendientes], ['omitido', []], 'todavía no hay nada allá que cambiar');
  }
  const panel = conectarPanel();
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.deepEqual(entregas(panel).map((x) => x.body.folio), [a.data.reference]);
  assert.deepEqual(estados(panel).map((x) => [x.body.folio, x.body.estado]), [[a.data.reference, 'confirmed']]);
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'hecho');
});

test('panel: un fallo pasajero de D1 justo después de anotar la entrega no pierde el aviso de estado', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel(() => new Response('no', { status: 503 }));
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  const b = guardarMensaje({}, ctx);
  await ctx.settle();
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'confirmed' } });
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: b.data.reference, status: 'en_revision' } });
  const panel = conectarPanel();
  env.DB._fallar(/^SELECT suppressed_at, supresion_tipo, status FROM/, 2);
  await reintentarPanel(env);
  assert.equal(entregas(panel).length, 2, 'los dos folios llegan al Panel');
  assert.equal(estados(panel).length, 0, 'la revisión posterior falló antes de avisar');
  for (const [tabla, ref] of [['advisory_requests', a.data.reference], ['contact_messages', b.data.reference]]) {
    assert.equal(estadoRow(tabla, ref).panel_estado, 'pendiente', 'el aviso quedó anotado con la entrega');
  }
  await reintentarEstadoPanel(env);
  assert.deepEqual(estados(panel).map((x) => x.body.estado).sort(), ['confirmed', 'en_revision']);
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'hecho');
  assert.equal(estadoRow('contact_messages', b.data.reference).panel_estado, 'hecho');
});

test('panel: si D1 falla al anotar una entrega que sí llegó, se repite la anotación y la supresión alcanza al Panel', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const panel = conectarPanel();
  const ctx = makeCtx();
  env.DB._fallar(/SET panel_status = CASE/, 2);
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, 'entregado');
  const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: a.data.reference, reason: 'Solicitud ARCO de prueba' } });
  assert.equal(s.data.panel.supresion, 'hecho');
  assert.deepEqual(supresiones(panel).map((r) => r.body.folio), [a.data.reference]);
  // Tres fallas seguidas: queda sin anotar y la siguiente corrida del cron lo repite.
  env.DB._fallar(/SET panel_status = CASE/, 3);
  const b = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', b.data.reference).panel_status, null);
  await reintentarPanel(env);
  assert.equal(panelRow('contact_messages', b.data.reference).panel_status, 'entregado');
});

test('panel: una cancelación ARCO durante la entrega queda pendiente aunque falle la revisión posterior', async () => {
  const ref = 'FOLIO-20261225-CARR';
  env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, '2026-12-25T10:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`).run(ref);
  const panel = conectarPanel((url) => {
    if (url === PANEL_SUPRIMIR_URL) return Response.json({ status: 'suprimido', registros: 2 });
    env.DB._db.prepare("UPDATE contact_messages SET name = 'Datos suprimidos', email = '', status = 'archivado', suppressed_at = '2026-12-25T00:00:00.000Z', supresion_tipo = 'arco' WHERE reference = ?").run(ref);
    return Response.json({ status: 'creado' }, { status: 201 });
  });
  env.DB._fallar(/^SELECT suppressed_at, supresion_tipo, status FROM/, 1);
  assert.equal(await entregarAlPanel(env, ref, 'buzon'), 'entregado');
  assert.equal(panelRow('contact_messages', ref).panel_status, 'entregado');
  assert.equal(supresionRow('contact_messages', ref).panel_supresion, 'pendiente');
  assert.equal(estadoRow('contact_messages', ref).panel_estado, null, 'a un folio suprimido no se le avisa el estado');
  await reintentarSupresionPanel(env);
  assert.equal(supresionRow('contact_messages', ref).panel_supresion, 'hecho');
  assert.deepEqual(supresiones(panel).map((r) => r.body.folio), [ref]);
});

test('panel: un segundo cambio durante el aviso no se da por hecho con el resultado del primero', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const base = conectarPanel();
  const normal = base.fetch;
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  base.fetch = async (url, init) => {
    if (url === PANEL_ESTADO_URL) {
      env.DB._db.prepare("UPDATE advisory_requests SET status = 'cancelled', updated_at = '2099-01-01T00:00:00.000Z', panel_estado = 'pendiente', panel_estado_at = '2099-01-01T00:00:00.000Z' WHERE reference = ?").run(a.data.reference);
    }
    return normal(url, init);
  };
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, status: 'confirmed' } });
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'pendiente', 'sigue pendiente el cambio más nuevo');
  base.fetch = normal;
  await reintentarEstadoPanel(env);
  assert.equal(estados(base).at(-1).body.estado, 'cancelled');
  assert.equal(estadoRow('advisory_requests', a.data.reference).panel_estado, 'hecho');
});

test('panel: si el envío no se confirmó pero pudo llegar, la supresión también se pide al Panel; un rechazo del Panel no la necesita', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel(() => Promise.reject(new DOMException('tiempo', 'TimeoutError')));
  const ctx = makeCtx();
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, 'error:tiempo');
  const s1 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: a.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.equal(s1.data.panel.supresion, 'error:tiempo');
  assert.ok(s1.data.pendientes.some((x) => /no respondió a tiempo\)\. El sistema la reintenta cada hora/.test(x) && x.includes(a.data.reference)),
    'dice por qué no se confirmó y que se reintenta');
  assert.equal(supresionRow('contact_messages', a.data.reference).panel_supresion, 'error:tiempo');
  // El Panel vuelve: el cron pide la supresión; como nunca llegó, el Panel responde «sin_registros» y queda hecho.
  const panel = conectarPanel();
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(entregas(panel).length, 0, 'un folio suprimido no se reenvía');
  assert.equal(supresiones(panel).length, 1);
  assert.equal(supresionRow('contact_messages', a.data.reference).panel_supresion, 'hecho');
  assert.ok(env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ? ORDER BY id DESC").get(a.data.reference).detail.includes('no tiene registros'));
  conectarPanel(() => Response.json({ status: 'firma' }, { status: 401 }));
  const b = guardarMensaje({ email: 'otra@example.com' }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', b.data.reference).panel_status, 'error:401');
  const antes = env.PANEL.recibidos.length;
  const s2 = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: b.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(!s2.data.pendientes.some((x) => /Panel/.test(x)), 'un 401 es un rechazo antes de escribir');
  assert.equal(env.PANEL.recibidos.length, antes, 'no se llama al Panel');
  assert.equal(supresionRow('contact_messages', b.data.reference).panel_supresion, null);
});

test('panel: si el folio se suprime mientras se entrega, se suprime también en el Panel y queda en la bitácora', async () => {
  const ref = 'FOLIO-20261222-CARR';
  env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, '2026-12-22T10:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`).run(ref);
  // La supresión ocurre mientras el Panel procesa la entrega (entre la lectura del folio y la respuesta).
  const panel = conectarPanel((url) => {
    if (url === PANEL_SUPRIMIR_URL) return Response.json({ status: 'suprimido', registros: 2 });
    env.DB._db.prepare("UPDATE contact_messages SET name = 'Datos suprimidos', email = '', suppressed_at = '2026-12-22T00:00:00.000Z' WHERE reference = ?").run(ref);
    return Response.json({ status: 'creado' }, { status: 201 });
  });
  const ctx = makeCtx();
  assert.equal(await entregarAlPanel(env, ref, 'buzon'), 'entregado');
  assert.equal(panelRow('contact_messages', ref).panel_status, 'entregado');
  assert.equal(supresionRow('contact_messages', ref).panel_supresion, 'hecho');
  assert.deepEqual(supresiones(panel).map((r) => r.body.folio), [ref]);
  const aviso = env.DB._db.prepare("SELECT user_id, detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ?").get(ref);
  assert.equal(aviso.user_id, null);
  assert.match(aviso.detail, /^Entrega simultánea a la supresión en la bandeja\. Datos suprimidos también en el Panel de MILLA \(2 registros\)\.$/);
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(entregas(panel).length, 1, 'no se reenvía');
  assert.equal(supresiones(panel).length, 1, 'la supresión hecha no se repite');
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
  const { data } = guardarMensaje({}, ctx);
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
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', a.data.reference).panel_status, 'rechazado:400');
  codigo = 413;
  const b = guardarMensaje({}, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', b.data.reference).panel_status, 'rechazado:413');
  const antes = panel.recibidos.length;
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.length, antes, 'el cron no vuelve a enviarlos');
});

// ---------- Regresiones de la auditoría del 22-dic-2026 (backend) ----------
// D1 simulada con latencia: cada sentencia espera unos milisegundos antes de ejecutarse, como la D1 real, para que
// las peticiones simultáneas se intercalen entre la consulta y la escritura.
const lento = (db, ms = 5) => {
  const espera = () => new Promise((r) => setTimeout(r, ms));
  const envolver = (st) => ({
    ...st,
    bind: (...p) => envolver(st.bind(...p)),
    first: async () => { await espera(); return st.first(); },
    all: async () => { await espera(); return st.all(); },
    run: async () => { await espera(); return st.run(); },
  });
  return { prepare: (sql) => envolver(db.prepare(sql)), batch: async (sts) => { await espera(); return db.batch(sts); }, _db: db._db };
};
const idDe = (email) => env.DB._db.prepare('SELECT id FROM admin_users WHERE email = ?').get(email).id;

test('panel: no envía mensajes del buzón marcados «No deseado» o «Archivado»; si se reactivan, el cron los entrega', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  let apagado = true;
  const panel = conectarPanel(() => (apagado ? Response.json({ status: 'apagado' }, { status: 503 }) : Response.json({ status: 'creado' }, { status: 201 })));
  const ctx = makeCtx();
  const spam = guardarMensaje({}, ctx);
  const archivado = guardarMensaje({ email: 'otra@example.com' }, ctx);
  const vigente = guardarMensaje({ email: 'tercera@example.com' }, ctx);
  await ctx.settle();
  assert.equal(panelRow('contact_messages', spam.data.reference).panel_status, 'error:503');
  assert.equal((await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: spam.data.reference, status: 'spam' } })).res.status, 200);
  assert.equal((await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: archivado.data.reference, status: 'archivado' } })).res.status, 200);
  apagado = false;
  const antes = panel.recibidos.length;
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.deepEqual(panel.recibidos.slice(antes).map((r) => r.body.folio), [vigente.data.reference], 'sólo se entrega el mensaje vigente');
  assert.equal(await entregarAlPanel(env, spam.data.reference, 'buzon'), 'omitido');
  assert.equal(panelRow('contact_messages', spam.data.reference).panel_status, 'error:503', 'sigue en cola por si se reactiva');
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: spam.data.reference, status: 'en_revision' } });
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(panel.recibidos.at(-1).body.folio, spam.data.reference);
  assert.equal(panelRow('contact_messages', spam.data.reference).panel_status, 'entregado');
  assert.equal(panelRow('contact_messages', archivado.data.reference).panel_status, 'error:503');
});

test('migración 0004: la consulta del buzón del cron usa su índice parcial', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION);
  const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT reference FROM contact_messages WHERE (panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:')
    AND suppressed_at IS NULL AND status NOT IN ('spam', 'archivado') ORDER BY panel_at`).all();
  assert.ok(plan.some((p) => /idx_contact_panel_pendiente/.test(p.detail)));
});

test('límites: una ráfaga simultánea a la agenda no se salta el límite ni ocupa la agenda', async () => {
  env.DB = lento(env.DB);
  const horarios = horariosLibres(12);
  const codes = (await Promise.all(horarios.map((h, i) => worker.fetch(req('/api/advisory', { method: 'POST', body: advisory({ ...h, email: `persona${i}@example.com` }) }), env)))).map((r) => r.status);
  assert.equal(codes.filter((c) => c === 201).length, 5, codes.join(','));
  assert.ok(codes.filter((c) => c !== 201).every((c) => c === 429), codes.join(','));
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 5);
});

test('agenda: un mismo correo no tiene más de dos citas vigentes', async () => {
  const [a, b, c, d] = horariosLibres(4);
  const pedir = (h, over = {}) => worker.fetch(reqFrom('203.0.113.60', '/api/advisory', { method: 'POST', body: advisory({ ...h, ...over }) }), env);
  const primera = await pedir(a);
  assert.equal(primera.status, 201);
  const ref = (await primera.json()).reference;
  assert.equal((await pedir(b, { recipient: 'socios', topic: 'Alianzas estratégicas' })).status, 201);
  const tercera = await pedir(c, { email: 'PERSONA@example.com' });
  assert.equal(tercera.status, 409);
  assert.deepEqual(await tercera.json(), { ok: false, message: 'No pudimos apartar esta cita en línea. Escríbenos por WhatsApp o llámanos y la vemos contigo.' }, 'sin «code», porque cambiar de horario no lo resuelve, y sin decir que ese correo ya tiene citas');
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 2, 'no se guardó la tercera');
  env.DB._db.prepare("UPDATE advisory_requests SET status = 'cancelled' WHERE reference = ?").run(ref);
  assert.equal((await pedir(d)).status, 201, 'una cita cancelada ya no cuenta');
});

test('agenda: rechaza agendas heredadas del prototipo', async () => {
  const errores = [];
  const original = console.error;
  console.error = (...x) => errores.push(x);
  try {
    const win = bookingWindow();
    for (const recipient of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      assert.equal((await call(`/api/advisory?recipient=${recipient}&start=${win.min}&end=${win.min}`)).res.status, 400, `GET ${recipient}`);
      assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ recipient }) })).res.status, 400, `POST ${recipient}`);
    }
  } finally {
    console.error = original;
  }
  assert.ok(!errores.some((e) => e[0] === 'api_error'), 'sin errores internos');
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
});

test('bandeja: cambiar la contraseña limita los intentos, los registra y cierra la sesión al pasar el límite', async () => {
  await addAdmin('equipo@example.com', EQUIPO, 'equipo');
  const e = await adminLogin('equipo@example.com', EQUIPO);
  // Fallos de acceso de terceros con ese correo no bloquean el cambio de contraseña de la cuenta.
  for (let i = 0; i < 9; i++) {
    await worker.fetch(reqFrom(`198.51.100.${20 + i}`, '/api/admin/login', { method: 'POST', body: creds('equipo@example.com', 'mal-intento-000') }), env);
  }
  const cambio = (actual, cookie = e.cookie) => adm('/api/admin/password', cookie, { method: 'POST', body: { current: actual, next: 'Otra-clave-nueva-9' } });
  for (let i = 0; i < 8; i++) assert.equal((await cambio('mal-intento-000')).res.status, 400, `intento ${i + 1}`);
  const bloqueado = await cambio(EQUIPO);
  assert.equal(bloqueado.res.status, 429);
  assert.match(bloqueado.res.headers.get('set-cookie') || '', /Max-Age=0/);
  assert.equal((await adm('/api/admin/session', e.cookie)).res.status, 401, 'cierra la sesión');
  const acciones = env.DB._db.prepare('SELECT action FROM admin_audit WHERE user_id = ?').all(idDe('equipo@example.com')).map((r) => r.action);
  assert.equal(acciones.filter((a) => a === 'cambio de contraseña fallido').length, 8);
  assert.ok(acciones.includes('cambio de contraseña bloqueado'));
  assert.ok(!acciones.includes('cambio de contraseña'), 'la contraseña no cambió');
  const otra = await worker.fetch(reqFrom('203.0.113.80', '/api/admin/login', { method: 'POST', body: creds('equipo@example.com', EQUIPO) }), env);
  assert.equal(otra.status, 200, 'la contraseña original sigue valiendo');
});

test('bandeja: un cambio de contraseña correcto marca el intento como válido', async () => {
  await addAdmin('equipo@example.com', EQUIPO, 'equipo');
  const e = await adminLogin('equipo@example.com', EQUIPO);
  assert.equal((await adm('/api/admin/password', e.cookie, { method: 'POST', body: { current: 'mal-intento-000', next: 'Otra-clave-nueva-9' } })).res.status, 400);
  assert.equal((await adm('/api/admin/password', e.cookie, { method: 'POST', body: { current: EQUIPO, next: 'Otra-clave-nueva-9' } })).res.status, 200);
  const marcas = env.DB._db.prepare("SELECT ok FROM admin_login_attempts WHERE email LIKE 'CLAVE:%' ORDER BY id").all().map((r) => r.ok);
  assert.deepEqual(marcas, [0, 1]);
});

test('bandeja: la exportación entrecomilla todo y neutraliza fórmulas después de «;» o tabulador', async () => {
  await addAdmin();
  guardarMensaje({ name: 'Ana;=2+3;Ruiz', message: `${MENSAJE.message} Texto;=10*10; y;"=1+1" fin`, related_parties: 'Empresa\t=1+1' });
  const { cookie } = await adminLogin();
  const csv = (await adm('/api/admin/export?type=contact', cookie)).data;
  assert.ok(!/[;\t]"*[=+\-@]/.test(csv), 'ninguna celda nueva empieza con fórmula');
  assert.ok(csv.includes('"Ana;\'=2+3;Ruiz"'));
  assert.ok(csv.includes('"Empresa\t\'=1+1"'));
  for (const line of csv.split('\r\n')) assert.ok(line.startsWith('"') && line.endsWith('"'), 'todas las celdas entre comillas');
});

test('bandeja: la lista dice cuántos resultados hay cuando pasa de 500', async () => {
  await addAdmin();
  const insert = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, ?, 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`);
  for (let i = 0; i < 501; i++) insert.run(`FOLIO-20261201-L${String(i).padStart(3, '0')}`, new Date(Date.UTC(2026, 11, 1, 0, 0, i)).toISOString());
  const { cookie } = await adminLogin();
  const r = await adm('/api/admin/items?type=contact&status=nuevo', cookie);
  assert.equal(r.data.items.length, 500);
  assert.equal(r.data.total, 501);
  assert.equal(r.data.truncated, true);
  assert.ok('panel_status' in r.data.items[0], 'la lista trae el estado de la entrega al Panel');
  const vacia = await adm('/api/admin/items?type=contact&status=spam', cookie);
  assert.deepEqual({ total: vacia.data.total, truncated: vacia.data.truncated }, { total: 0, truncated: false });
});

test('bandeja: la cookie usa el prefijo __Host- y una cookie con el nombre anterior no abre sesión', async () => {
  await addAdmin();
  const { res, cookie } = await adminLogin();
  const header = res.headers.get('set-cookie');
  assert.ok(header.startsWith('__Host-milla_bandeja='), header);
  assert.match(header, /; Path=\/;/);
  assert.doesNotMatch(header, /Domain=/i);
  assert.equal((await adm('/api/admin/session', cookie)).res.status, 200);
  const plantada = `milla_bandeja=${cookie.split('=').slice(1).join('=')}`;
  assert.equal((await adm('/api/admin/session', plantada)).res.status, 401);
});

test('límites: un cuerpo enorme sin Content-Length se corta al pasar el máximo', async () => {
  for (const [path, max] of [['/api/advisory', 32 * 1024], ['/api/admin/login', 16 * 1024]]) {
    let leidos = 0;
    const cuerpo = new ReadableStream({
      pull(c) {
        if (leidos >= 2 * 1024 * 1024) { c.close(); return; }
        leidos += 1024;
        c.enqueue(new Uint8Array(1024).fill(0x61));
      },
    }, { highWaterMark: 0 });
    const res = await worker.fetch(new Request(ORIGIN + path, {
      method: 'POST', body: cuerpo, duplex: 'half',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7' },
    }), env);
    assert.equal(res.status, 413, path);
    assert.ok(leidos <= max + 4 * 1024, `${path} leyó ${leidos} bytes`);
  }
});

test('limpieza: los intentos de acceso pierden la huella de conexión antes de 24 h y se conservan para la bitácora', async () => {
  const hace = (h) => new Date(Date.now() - h * 3600_000).toISOString();
  const ins = env.DB._db.prepare('INSERT INTO admin_login_attempts (at, ip_hash, email, ok) VALUES (?, ?, ?, 0)');
  ins.run(hace(48), 'huella-vieja', 'alguien@example.com');
  ins.run(hace(1), 'huella-reciente', 'alguien@example.com');
  await cleanup(env);
  const filas = env.DB._db.prepare('SELECT ip_hash, email FROM admin_login_attempts ORDER BY at').all().map((r) => ({ ...r }));
  assert.deepEqual(filas, [{ ip_hash: '', email: 'alguien@example.com' }, { ip_hash: 'huella-reciente', email: 'alguien@example.com' }]);
});

test('acuse: sólo repite el nombre si parece un nombre y no se envía dos veces en 24 h al mismo correo', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  const acuses = (correo) => calls.map((c) => JSON.parse(c.init.body)).filter((b) => b.to[0] === correo);
  const [h1, h2, h3, h4] = horariosLibres(4);
  const pedir = (h, over) => call('/api/advisory', { method: 'POST', body: advisory({ ...h, ...over }) });
  const a = await pedir(h1, { name: 'Pago pendiente entra a https://sitio-falso.invalid/pago', email: 'tercero@example.org' });
  assert.equal(a.data.delivery.email, 'sent');
  const [primero] = acuses('tercero@example.org');
  assert.ok(primero.text.startsWith('Hola:\n'), primero.text.slice(0, 60));
  assert.ok(!primero.text.includes('sitio-falso'));
  const b = await pedir(h2, { email: 'tercero@example.org' });
  assert.equal(b.data.delivery.email, 'omitido');
  assert.equal(acuses('tercero@example.org').length, 1, 'un solo acuse en 24 h');
  // Un mensaje del buzón guardado hace menos de 24 horas también cuenta; uno más viejo, no.
  guardarMensaje({ email: 'escribio@example.org', email_status: 'firma:sent;acuse:sent' });
  const c = await pedir(h3, { email: 'escribio@example.org' });
  assert.equal(c.data.delivery.email, 'omitido');
  env.DB._db.prepare("UPDATE contact_messages SET created_at = '2026-01-01T00:00:00.000Z' WHERE email = 'escribio@example.org'").run();
  const d = await call('/api/advisory', { method: 'POST', body: advisory({ ...h4, email: 'escribio@example.org' }) });
  assert.equal(d.data.delivery.email, 'sent');
  assert.equal(acuses('contacto@millabogados.mx').length, 4, 'los avisos a la firma no cambian');
  await pedir({ ...h1, recipient: 'socios', topic: 'Alianzas estratégicas' }, { name: 'María José Pérez-López', email: 'otra@example.org' });
  assert.ok(acuses('otra@example.org')[0].text.startsWith('Hola, María José Pérez-López:'));
});

test('bandeja: activar o desactivar cuentas valida la cuenta, su rol y el valor', async () => {
  await addAdmin();
  await addAdmin('otro-titular@example.com', TITULAR, 'titular');
  await addAdmin('equipo@example.com', EQUIPO, 'equipo');
  const { cookie } = await adminLogin();
  const cambiar = (body) => adm('/api/admin/users/active', cookie, { method: 'POST', body });
  const equipo = idDe('equipo@example.com');
  const activa = () => env.DB._db.prepare('SELECT active FROM admin_users WHERE id = ?').get(equipo).active;
  const bajas = () => env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'baja de cuenta'").all().map((r) => r.detail);
  assert.equal((await cambiar({ id: 999, active: false })).res.status, 404);
  assert.equal((await cambiar({ id: idDe('otro-titular@example.com'), active: false })).res.status, 403);
  assert.equal((await cambiar({ id: idDe('titular@example.com'), active: false })).res.status, 400);
  assert.match((await cambiar({ id: 'x', active: false })).data.message, /Cuenta inválida/);
  assert.equal((await cambiar({ id: equipo, active: 'false' })).res.status, 400);
  assert.equal(activa(), 1);
  assert.equal((await cambiar({ id: equipo, active: false })).res.status, 200);
  assert.equal(activa(), 0);
  assert.equal((await cambiar({ id: equipo, active: false })).res.status, 200, 'sin cambio');
  assert.deepEqual(bajas(), ['equipo@example.com'], 'una sola baja, con el correo y sin bajas falsas');
});

test('conservación: a los 12 meses sin cambios de estado ni notas se suprimen los folios cerrados, nunca los abiertos, y el Panel no se toca', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-12-22T12:00:00.000Z') });
  const panel = conectarPanel();
  const buzon = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, updated_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status)
    VALUES (?, '2025-11-01T00:00:00.000Z', ?, 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '+52 55 0000 0000',
    'Mensaje ficticio de prueba.', 'Empresa Ficticia SA', 1, 1, 'Directo', '', ?, ?)`);
  buzon.run('FOLIO-20251101-RESP', '2026-12-01T00:00:00.000Z', 'respondido', 'entregado');
  buzon.run('FOLIO-20251101-SPAM', '2026-12-21T12:00:00.000Z', 'spam', null);
  buzon.run('FOLIO-20251101-ARCH', '2026-12-23T00:00:00.000Z', 'archivado', null);
  // Los abiertos quedan fuera de la entrega (omitido:anterior) para que el reintento del cron no llame al Panel.
  buzon.run('FOLIO-20251101-NUEV', null, 'nuevo', 'omitido:anterior');
  buzon.run('FOLIO-20251101-REVI', '2025-11-02T00:00:00.000Z', 'en_revision', 'omitido:anterior');
  buzon.run('FOLIO-20251101-NOTA', '2026-01-01T00:00:00.000Z', 'respondido', 'entregado');
  // El cliente que el Panel creó desde el folio respondido sigue en atención allá: la supresión por plazo no lo toca.
  panel.creados.set('FOLIO-20251101-RESP', 2);
  const cita = env.DB._db.prepare(`INSERT INTO advisory_requests (reference, created_at, updated_at, recipient, topic, requested_date, requested_time,
    name, email, phone, context, related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, cal_booking_uid, panel_status)
    VALUES (?, '2025-11-01T00:00:00.000Z', '2026-11-15T00:00:00.000Z', 'erika', 'Fiscal', '2025-11-10', ?, 'Persona Ficticia', 'persona@example.com', '',
    'Síntesis ficticia.', '', 1, 1, 'Directo', '', ?, ?, ?)`);
  cita.run('CITA-20251101-CANC', '09:00', 'cancelled', null, 'error:500');
  cita.run('CITA-20251101-RECH', '11:00', 'rejected', null, null);
  cita.run('CITA-20251101-REAL', '13:00', 'completed', 'bk_1', 'entregado');
  cita.run('CITA-20251101-NOAS', '16:00', 'no_show', null, 'omitido:anterior');
  cita.run('CITA-20251101-PEND', '09:00', 'pending', null, 'omitido:anterior');
  cita.run('CITA-20251101-CONF', '11:00', 'confirmed', null, 'omitido:anterior');
  await addAdmin();
  await addAdmin('equipo@example.com', undefined, 'equipo');
  const nota = env.DB._db.prepare("INSERT INTO admin_notes (item_type, reference, user_id, created_at, body) VALUES ('contact', ?, ?, ?, 'Nota ficticia')");
  nota.run('FOLIO-20251101-SPAM', idDe('titular@example.com'), '2026-01-01');
  // Una nota de seguimiento reciente es actividad: el folio respondido no se suprime aunque su estado no cambie.
  nota.run('FOLIO-20251101-NOTA', idDe('titular@example.com'), '2027-06-01T10:00:00.000Z');
  const errores = [];
  const original = console.error;
  console.error = (...a) => errores.push(a);
  const ctx = makeCtx();
  try {
    await worker.scheduled({}, env, ctx);
    await ctx.settle();
  } finally {
    console.error = original;
  }
  const suprimidos = (t) => env.DB._db.prepare(`SELECT reference FROM ${t} WHERE suppressed_at IS NOT NULL ORDER BY reference`).all().map((r) => r.reference);
  assert.deepEqual(suprimidos('contact_messages'), ['FOLIO-20251101-RESP', 'FOLIO-20251101-SPAM']);
  assert.deepEqual(suprimidos('advisory_requests'), ['CITA-20251101-CANC', 'CITA-20251101-NOAS', 'CITA-20251101-REAL', 'CITA-20251101-RECH']);
  const resp = env.DB._db.prepare("SELECT * FROM contact_messages WHERE reference = 'FOLIO-20251101-RESP'").get();
  assert.deepEqual([resp.name, resp.email, resp.phone, resp.message, resp.related_parties, resp.source], ['Datos suprimidos', '', '', '', '', '']);
  assert.equal(resp.suppressed_at, '2027-12-22T12:00:00.000Z', 'con el reloj del cron');
  assert.equal(resp.created_at, '2025-11-01T00:00:00.000Z', 'conserva el folio y sus fechas');
  assert.equal(resp.supresion_tipo, 'plazo');
  assert.equal(env.DB._db.prepare("SELECT body FROM admin_notes WHERE reference = 'FOLIO-20251101-SPAM'").get().body, '[nota suprimida]');
  assert.equal(env.DB._db.prepare("SELECT body FROM admin_notes WHERE reference = 'FOLIO-20251101-NOTA'").get().body, 'Nota ficticia');
  assert.equal(env.DB._db.prepare("SELECT status FROM advisory_requests WHERE reference = 'CITA-20251101-REAL'").get().status, 'completed');
  for (const ref of ['FOLIO-20251101-NUEV', 'FOLIO-20251101-REVI', 'FOLIO-20251101-NOTA']) {
    assert.equal(env.DB._db.prepare('SELECT name FROM contact_messages WHERE reference = ?').get(ref).name, 'Persona Ficticia', `${ref} se conserva`);
  }
  for (const ref of ['CITA-20251101-PEND', 'CITA-20251101-CONF']) {
    assert.equal(env.DB._db.prepare('SELECT name FROM advisory_requests WHERE reference = ?').get(ref).name, 'Persona Ficticia', `${ref} sigue abierta`);
  }
  // El Panel no recibe nada: ni lo entregado ni lo que pudo llegar se marca para suprimir allá.
  assert.equal(supresiones(panel).length, 0, 'el plazo no se propaga al Panel');
  assert.equal(panel.creados.get('FOLIO-20251101-RESP'), 2);
  for (const [t, ref] of [['contact_messages', 'FOLIO-20251101-RESP'], ['advisory_requests', 'CITA-20251101-REAL'], ['advisory_requests', 'CITA-20251101-CANC']]) {
    assert.equal(supresionRow(t, ref).panel_supresion, null, ref);
  }
  const bitacora = env.DB._db.prepare("SELECT user_id, reference, detail FROM admin_audit WHERE action = 'supresión por plazo' ORDER BY reference").all();
  assert.equal(bitacora.length, 6);
  assert.ok(bitacora.every((b) => b.user_id === null), 'actor: sistema');
  const de = (ref) => bitacora.find((b) => b.reference === ref).detail;
  assert.match(de('FOLIO-20251101-RESP'), /«Respondido» sin cambios de estado ni notas por más de 12 meses\. Lo que llegó al Panel de MILLA no se toca desde aquí\. Falta: .*En el Panel de MILLA puede seguir lo que llegó o se registró desde el folio FOLIO-20251101-RESP: revisa si todavía es necesario/);
  // Lo que llegó (o pudo llegar) al Panel no se suprime allá, pero queda la revisión a mano (art. 10 LFPDPPP), sin la
  // forma de la tarea de los registros conservados («Panel de MILLA: k registros…»).
  const manualDe = (t, ref) => env.DB._db.prepare(`SELECT pendiente_manual FROM ${t} WHERE reference = ?`).get(ref).pendiente_manual;
  const revision = (ref) => `En el Panel de MILLA puede seguir lo que llegó o se registró desde el folio ${ref}: revisa si todavía es necesario (por ejemplo, si la persona ya es cliente) y, si no, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos».`;
  assert.ok(manualDe('contact_messages', 'FOLIO-20251101-RESP').split('\n').includes(revision('FOLIO-20251101-RESP')));
  assert.ok(manualDe('advisory_requests', 'CITA-20251101-CANC').split('\n').includes(revision('CITA-20251101-CANC')));
  assert.doesNotMatch(manualDe('contact_messages', 'FOLIO-20251101-SPAM'), /Panel/, 'sin Panel, sin revisión');
  assert.doesNotMatch(revision('X'), /^Panel de MILLA: /);
  assert.doesNotMatch(de('FOLIO-20251101-SPAM'), /Panel/, 'lo que nunca llegó al Panel no lo menciona');
  assert.match(de('CITA-20251101-REAL'), /Cal\.com del 2025-11-10 a las 13:00 h/);
  assert.match(de('CITA-20251101-CANC'), /Lo que llegó al Panel de MILLA no se toca desde aquí/, 'tampoco lo que pudo llegar');
  assert.ok(!bitacora.some((b) => /Persona Ficticia|persona@example\.com/.test(b.detail)), 'la bitácora no repite datos personales');
  assert.equal(env.DB._db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'Panel de MILLA'").get().n, 0);
  // Lo que queda a mano no se pierde en la bitácora: se cuenta, se lista y el titular lo da por atendido.
  assert.deepEqual(errores.filter((e) => e[0] === 'conservacion_pendiente_manual'), [['conservacion_pendiente_manual', 6]]);
  assert.deepEqual(env.DB._db.prepare("SELECT pendiente_manual FROM advisory_requests WHERE reference = 'CITA-20251101-REAL'").get().pendiente_manual.split('\n'), [
    'Si recibiste correos con el folio CITA-20251101-REAL, bórralos del buzón de la firma.',
    'La reserva de Cal.com del 2025-11-10 a las 13:00 h con el folio CITA-20251101-REAL conserva nombre y correo: bórrala allá.',
    revision('CITA-20251101-REAL'),
  ]);
  const { cookie } = await adminLogin();
  assert.equal((await adm('/api/admin/summary', cookie)).data.manuales, 6);
  const lista = (await adm('/api/admin/manual', cookie)).data.items;
  assert.equal(lista.length, 6);
  assert.ok(lista.every((i) => i.supresion_tipo === 'plazo' && i.pendiente_manual && !/Persona Ficticia|persona@example\.com/.test(i.pendiente_manual)));
  const equipo = await adminLogin('equipo@example.com');
  assert.equal((await adm('/api/admin/item/manual', equipo.cookie, { method: 'POST', body: { type: 'advisory', ref: 'CITA-20251101-REAL' } })).res.status, 403);
  assert.equal((await adm('/api/admin/item/manual', cookie, { method: 'POST', body: { type: 'advisory', ref: 'CITA-20251101-REAL' } })).res.status, 200);
  assert.equal((await adm('/api/admin/summary', cookie)).data.manuales, 5);
  assert.equal((await adm('/api/admin/item/manual', cookie, { method: 'POST', body: { type: 'advisory', ref: 'CITA-20251101-REAL' } })).res.status, 200, 'repetirlo no falla');
  const atendido = env.DB._db.prepare("SELECT user_id, detail FROM admin_audit WHERE action = 'pendientes atendidos'").all();
  assert.equal(atendido.length, 1);
  assert.equal(atendido[0].user_id, idDe('titular@example.com'));
  assert.match(atendido[0].detail, /bórrala allá\. En el Panel de MILLA puede seguir .*toca «Suprimir datos»\.$/);
  // Un día después vence el archivado del 23-dic-2026; lo abierto sigue sin tocarse y lo hecho no se repite.
  t.mock.timers.setTime(new Date('2027-12-23T12:00:00.000Z').getTime());
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.deepEqual(suprimidos('contact_messages'), ['FOLIO-20251101-ARCH', 'FOLIO-20251101-RESP', 'FOLIO-20251101-SPAM']);
  assert.equal(suprimidos('advisory_requests').length, 4);
  assert.equal(panel.recibidos.length, 0, 'tampoco se reenvía lo suprimido');
});

test('conservación: una entrega que llega al Panel mientras el plazo suprime el folio no se suprime allá y queda como pendiente manual', async () => {
  const ref = 'FOLIO-20251101-TARD';
  env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, updated_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status)
    VALUES (?, '2025-11-01T00:00:00.000Z', '2025-11-02T00:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '',
    'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'respondido', 'error:500')`).run(ref);
  // La supresión por plazo ocurre mientras el Panel procesa el reintento de la entrega.
  const panel = conectarPanel((url) => {
    if (url === PANEL_SUPRIMIR_URL) return Response.json({ status: 'suprimido', registros: 2 });
    return cleanup(env, new Date('2027-12-22T12:00:00.000Z')).then(() => Response.json({ status: 'creado' }, { status: 201 }));
  });
  assert.equal(await entregarAlPanel(env, ref, 'buzon'), 'entregado');
  const fila = env.DB._db.prepare('SELECT suppressed_at, supresion_tipo, panel_status, panel_supresion, pendiente_manual FROM contact_messages WHERE reference = ?').get(ref);
  assert.ok(fila.suppressed_at);
  assert.equal(fila.supresion_tipo, 'plazo');
  assert.equal(fila.panel_status, 'entregado');
  assert.equal(fila.panel_supresion, null);
  assert.equal(supresiones(panel).length, 0, 'no se pide al Panel');
  // Una sola tarea del Panel, la misma que deja el plazo (con la instrucción de «Suprimir datos»): el folio tenía un
  // error que pudo llegar, así que el plazo ya la dejó, y la entrega simultánea no agrega otra con otras palabras.
  assert.deepEqual(fila.pendiente_manual.split('\n'), [
    `Si recibiste correos con el folio ${ref}, bórralos del buzón de la firma.`,
    `En el Panel de MILLA puede seguir lo que llegó o se registró desde el folio ${ref}: revisa si todavía es necesario (por ejemplo, si la persona ya es cliente) y, si no, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos».`,
  ]);
  assert.match(env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ?").get(ref).detail,
    /^Entrega simultánea a la supresión por plazo: el folio llegó al Panel de MILLA y allá no se suprime\. Falta: En el Panel de MILLA puede seguir lo que llegó/);
  // Sin un intento anterior que pudiera llegar, el plazo no deja la tarea y la entrega simultánea la agrega una vez.
  const ref2 = 'FOLIO-20251101-TAR2';
  env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, updated_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status)
    VALUES (?, '2025-11-01T00:00:00.000Z', '2025-11-02T00:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '',
    'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'respondido', NULL)`).run(ref2);
  assert.equal(await entregarAlPanel(env, ref2, 'buzon'), 'entregado');
  const lineas = env.DB._db.prepare('SELECT pendiente_manual FROM contact_messages WHERE reference = ?').get(ref2).pendiente_manual.split('\n');
  assert.equal(lineas.filter((l) => l.includes('Panel de MILLA')).length, 1, lineas.join(' | '));
  assert.ok(lineas.at(-1).startsWith(`En el Panel de MILLA puede seguir lo que llegó o se registró desde el folio ${ref2}: `));
  assert.equal(supresiones(panel).length, 0);
});

test('supresión ARCO: la bitácora queda escrita antes de llamar al Panel y lo que falta a mano se guarda en el folio', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  let auditadoAntes = null;
  const panel = conectarPanel((url, init) => {
    const { folio } = JSON.parse(init.body);
    if (url === PANEL_SUPRIMIR_URL) {
      // Si quien suprime cierra la página aquí, la supresión ya quedó registrada con su motivo.
      auditadoAntes = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'supresión de datos' AND reference = ?").get(folio)?.detail ?? null;
      return new Promise(() => {}).then(() => null);
    }
    return Response.json({ status: 'creado' }, { status: 201 });
  });
  const ctx = makeCtx();
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  const ref = a.data.reference;
  // El Panel no responde nunca: la petición de la bandeja queda abierta (como una pestaña que se cerró).
  adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } });
  for (let i = 0; i < 200 && auditadoAntes === null; i++) await new Promise((r) => setTimeout(r, 5));
  assert.match(auditadoAntes, /^Solicitud ARCO de cancelación · supresión pedida al Panel de MILLA · Falta: /);
  const fila = env.DB._db.prepare('SELECT supresion_tipo, panel_supresion, pendiente_manual FROM contact_messages WHERE reference = ?').get(ref);
  assert.equal(fila.supresion_tipo, 'arco');
  assert.equal(fila.panel_supresion, 'pendiente');
  assert.deepEqual(fila.pendiente_manual.split('\n'), [
    `Si recibiste correos con el folio ${ref}, bórralos del buzón de la firma.`,
    `La supresión en el Panel de MILLA sólo alcanza lo que el sitio creó desde el folio ${ref}: revisa allá lo que el equipo haya registrado aparte con los datos de esta persona (asuntos, tareas, notas o documentos) y, si no hay motivo para conservarlo, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos». Eso alcanza registros completos: un documento o un dato dentro de un registro que se conserva no se puede quitar desde la pantalla del Panel; pídeselo a quien le da mantenimiento.`,
  ]);
  assert.equal(supresiones(panel).length, 1);
});

test('supresión ARCO: si el Panel rechazó el folio y se pidió registrarlo a mano, la supresión lo recuerda', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel(() => Response.json({ status: 'invalido' }, { status: 400 }));
  const ctx = makeCtx();
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  const ref = a.data.reference;
  assert.equal(panelRow('contact_messages', ref).panel_status, 'rechazado:400');
  const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } });
  assert.equal(s.data.panel.supresion, null, 'no se llama al Panel');
  // En el Panel, «Borrar» sólo manda a la papelera: la tarea dice dónde se suprime (Ajustes › Papelera).
  assert.ok(s.data.pendientes.some((x) => x === `El Panel de MILLA no aceptó el folio ${ref} y la bandeja pidió registrarlo a mano: si se registró, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos».`));
  assert.equal(supresiones(env.PANEL).length, 0);
  assert.equal((await adm('/api/admin/summary', cookie)).data.manuales, 1);
});

test('huella de conexión: avisa en los registros si falta HASH_SALT', async () => {
  const errores = [];
  const original = console.error;
  console.error = (...x) => errores.push(x);
  try {
    delete env.HASH_SALT;
    assert.equal((await call('/api/advisory', { method: 'POST', body: advisory() })).res.status, 201);
    assert.ok(errores.some((e) => e[0] === 'hash_salt_config'));
    errores.length = 0;
    env.HASH_SALT = 'sal-ficticia-de-pruebas';
    assert.equal((await call('/api/advisory', { method: 'POST', body: advisory({ requestedTime: '11:00' }) })).res.status, 201);
    assert.ok(!errores.some((e) => e[0] === 'hash_salt_config'));
  } finally {
    console.error = original;
  }
});

test('bandeja: el resumen cuenta los folios que no han llegado al Panel', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const ctx = makeCtx();
  conectarPanel(() => Response.json({ status: 'x' }, { status: 404 }));
  guardarMensaje({}, ctx);
  await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  conectarPanel(() => Response.json({ status: 'invalido' }, { status: 400 }));
  guardarMensaje({ email: 'otra@example.com' }, ctx);
  await ctx.settle();
  delete env.PANEL;
  guardarMensaje({ email: 'tercera@example.com' });
  const spam = guardarMensaje({ email: 'cuarta@example.com' });
  await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: spam.data.reference, status: 'spam' } });
  const { data } = await adm('/api/admin/summary', cookie);
  assert.deepEqual(data.panel.contact, { pendientes: 1, errores: 1, rechazados: 1 });
  assert.deepEqual(data.panel.advisory, { pendientes: 0, errores: 1, rechazados: 0 });
  assert.equal(data.panel.ultimo.estado, 'rechazado:400');
  assert.ok(data.panel.ultimo.at);
});

test('configuración: las URL de versión quedan apagadas en wrangler.jsonc', () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"preview_urls":\s*false/);
});

// ---------- Segunda ronda de la auditoría del 22-dic-2026 (backend) ----------
const CAMBIO = 'Cambia tu contraseña para continuar.';
// Contraseñas de prueba generadas en cada corrida (ninguna queda escrita en el repositorio).
const NUEVA = `Prueba-${randomBytes(6).toString('hex')}-1`;
const OTRA_NUEVA = `Prueba-${randomBytes(6).toString('hex')}-2`;

test('contraseña inicial: hasta cambiarla, la cuenta sólo consulta su sesión, cambia la contraseña y sale', async () => {
  await addAdmin();
  const sent = guardarMensaje();
  const ref = sent.data.reference;
  const t = await adminLogin();
  assert.equal(t.res.status, 200);
  assert.equal((await t.res.json()).mustChange, false, 'una cuenta que ya cambió su contraseña entra normal');
  assert.equal((await adm('/api/admin/users', t.cookie, { method: 'POST', body: { name: 'Nueva', email: 'nueva@example.com', password: NUEVA } })).res.status, 201);
  assert.equal(env.DB._db.prepare("SELECT must_change FROM admin_users WHERE email = 'nueva@example.com'").get().must_change, 1, 'el alta desde «Mi cuenta» la deja obligada');
  const lista = await adm('/api/admin/users', t.cookie);
  assert.equal(lista.data.users.find((u) => u.email === 'nueva@example.com').must_change, 1, 'el titular ve quién no la ha cambiado');
  const n = await adminLogin('nueva@example.com', NUEVA);
  assert.equal(n.res.status, 200);
  assert.equal((await n.res.json()).mustChange, true);
  const sesion = await adm('/api/admin/session', n.cookie);
  assert.equal(sesion.res.status, 200);
  assert.equal(sesion.data.mustChange, true);
  assert.equal(sesion.data.user.email, 'nueva@example.com');
  const bloqueadas = [
    ['/api/admin/summary'], ['/api/admin/items?type=contact'], [`/api/admin/item?type=contact&ref=${ref}`], ['/api/admin/export?type=contact'],
    ['/api/admin/users'], ['/api/admin/item/status', { type: 'contact', ref, status: 'respondido' }],
    ['/api/admin/item/note', { type: 'contact', ref, text: 'Nota ficticia' }], ['/api/admin/users', { name: 'Otra', email: 'otra@example.com', password: NUEVA }],
  ];
  for (const [path, body] of bloqueadas) {
    const r = await adm(path, n.cookie, body ? { method: 'POST', body } : {});
    assert.equal(r.res.status, 403, path);
    assert.deepEqual({ error: r.data.error, mustChange: r.data.mustChange }, { error: CAMBIO, mustChange: true }, path);
    assert.ok(!('items' in r.data) && !('item' in r.data), 'sin datos');
  }
  assert.equal(env.DB._db.prepare('SELECT status FROM contact_messages WHERE reference = ?').get(ref).status, 'nuevo', 'no cambió nada');
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM admin_notes').get().n, 0);
  // Salir funciona sin cambiarla.
  const otra = await adminLogin('nueva@example.com', NUEVA);
  const out = await worker.fetch(req('/api/admin/logout', { method: 'POST', body: {}, headers: { cookie: otra.cookie } }), env);
  assert.equal(out.status, 200);
  assert.equal((await adm('/api/admin/session', otra.cookie)).res.status, 401);
  // Repetir la misma contraseña no cuenta como cambio.
  const igual = await adm('/api/admin/password', n.cookie, { method: 'POST', body: { current: NUEVA, next: NUEVA } });
  assert.equal(igual.res.status, 400);
  assert.match(igual.data.message, /distinta de la actual/);
  assert.equal(env.DB._db.prepare("SELECT must_change FROM admin_users WHERE email = 'nueva@example.com'").get().must_change, 1);
  const ok = await adm('/api/admin/password', n.cookie, { method: 'POST', body: { current: NUEVA, next: OTRA_NUEVA } });
  assert.equal(ok.res.status, 200);
  assert.equal(env.DB._db.prepare("SELECT must_change FROM admin_users WHERE email = 'nueva@example.com'").get().must_change, 0);
  const nueva = ok.res.headers.get('set-cookie').split(';')[0];
  assert.match(ok.res.headers.get('set-cookie'), /^__Host-milla_bandeja=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200$/);
  assert.notEqual(nueva, n.cookie);
  assert.equal((await adm('/api/admin/session', n.cookie)).res.status, 401, 'la cookie anterior deja de servir');
  assert.equal((await adm('/api/admin/session', nueva)).data.mustChange, false);
  assert.equal((await adm('/api/admin/items?type=contact', nueva)).res.status, 200, 'después del cambio ya trabaja');
});

test('migración 0005: las cuentas que no han cambiado su contraseña inicial quedan obligadas, lo suprimido antes se pide al Panel y los índices nuevos se usan', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATION_FILES.slice(0, 4).map(readMigration).join('\n'));
  const ins = db.prepare("INSERT INTO admin_users (email, name, role, password_hash, active, created_at, password_changed_at) VALUES (?, 'Cuenta ficticia', 'titular', 'x', 1, ?, ?)");
  ins.run('inicial@example.com', '2026-12-22T01:00:00.000Z', '2026-12-22T01:00:00.000Z');
  ins.run('cambiada@example.com', '2026-12-22T01:00:00.000Z', '2026-12-22T05:00:00.000Z');
  db.prepare(`INSERT INTO contact_messages (reference, created_at, category, name, email, message, ip_hash, panel_status)
    VALUES ('FOLIO-20261222-AAAA', '2026-12-22T00:00:00.000Z', 'Consulta inicial', 'Persona Ficticia', 'persona@example.com', 'x', '', 'entregado')`).run();
  // Folios suprimidos con la versión publicada (sólo supresión ARCO): su bitácora pedía borrarlos a mano en el Panel.
  const previo = db.prepare(`INSERT INTO contact_messages (reference, created_at, category, name, email, message, ip_hash, status, panel_status, suppressed_at)
    VALUES (?, '2026-12-22T00:00:00.000Z', 'Consulta inicial', 'Datos suprimidos', '', '', '', 'archivado', ?, '2026-12-22T03:00:00.000Z')`);
  previo.run('FOLIO-20261222-ENTR', 'entregado');
  previo.run('FOLIO-20261222-E500', 'error:500');
  previo.run('FOLIO-20261222-E401', 'error:401');
  previo.run('FOLIO-20261222-OMIT', 'omitido:anterior');
  db.prepare(`INSERT INTO advisory_requests (reference, created_at, recipient, topic, requested_date, requested_time, name, email, context, ip_hash,
    status, panel_status, suppressed_at) VALUES ('CITA-20261222-ENTR', '2026-12-22T00:00:00.000Z', 'erika', 'Fiscal', '2026-12-28', '09:00',
    'Datos suprimidos', '', '', '', 'cancelled', 'entregado', '2026-12-22T04:00:00.000Z')`).run();
  db.exec(readMigration('0005_cambio_obligatorio_y_supresion_panel.sql'));
  const previos = db.prepare(`SELECT reference, supresion_tipo, panel_supresion, panel_supresion_at, pendiente_manual FROM contact_messages WHERE suppressed_at IS NOT NULL
    UNION ALL SELECT reference, supresion_tipo, panel_supresion, panel_supresion_at, pendiente_manual FROM advisory_requests ORDER BY reference`).all().map((r) => ({ ...r }));
  assert.deepEqual(previos, [
    { reference: 'CITA-20261222-ENTR', supresion_tipo: 'arco', panel_supresion: 'pendiente', panel_supresion_at: '2026-12-22T04:00:00.000Z', pendiente_manual: null },
    { reference: 'FOLIO-20261222-E401', supresion_tipo: 'arco', panel_supresion: null, panel_supresion_at: null, pendiente_manual: null },
    { reference: 'FOLIO-20261222-E500', supresion_tipo: 'arco', panel_supresion: 'pendiente', panel_supresion_at: '2026-12-22T03:00:00.000Z', pendiente_manual: null },
    { reference: 'FOLIO-20261222-ENTR', supresion_tipo: 'arco', panel_supresion: 'pendiente', panel_supresion_at: '2026-12-22T03:00:00.000Z', pendiente_manual: null },
    { reference: 'FOLIO-20261222-OMIT', supresion_tipo: 'arco', panel_supresion: null, panel_supresion_at: null, pendiente_manual: null },
  ]);
  const marcas = db.prepare('SELECT email, must_change FROM admin_users ORDER BY id').all().map((r) => [r.email, r.must_change]);
  assert.deepEqual(marcas, [['inicial@example.com', 1], ['cambiada@example.com', 0]]);
  const fila = db.prepare("SELECT panel_status, panel_supresion, panel_supresion_at, supresion_tipo FROM contact_messages WHERE reference = 'FOLIO-20261222-AAAA'").get();
  assert.deepEqual({ ...fila }, { panel_status: 'entregado', panel_supresion: null, panel_supresion_at: null, supresion_tipo: null }, 'lo no suprimido no se marca');
  for (const [tabla, indice] of [['contact_messages', 'idx_contact_panel_supresion'], ['advisory_requests', 'idx_advisory_panel_supresion']]) {
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT reference FROM ${tabla} WHERE suppressed_at IS NOT NULL
      AND (panel_supresion = 'pendiente' OR substr(panel_supresion, 1, 6) = 'error:') ORDER BY panel_supresion_at`).all();
    assert.ok(plan.some((p) => p.detail.includes(indice)), `${tabla}: ${plan.map((p) => p.detail).join(' | ')}`);
  }
  for (const [tabla, indice] of [['contact_messages', 'idx_contact_pendiente_manual'], ['advisory_requests', 'idx_advisory_pendiente_manual']]) {
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT reference, pendiente_manual FROM ${tabla} WHERE pendiente_manual IS NOT NULL ORDER BY suppressed_at`).all();
    assert.ok(plan.some((p) => p.detail.includes(indice)), `${tabla}: ${plan.map((p) => p.detail).join(' | ')}`);
  }
});

test('panel: al suprimir un folio entregado se suprime también en el Panel, firmado y con el cuerpo del contrato', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const panel = conectarPanel();
  const ctx = makeCtx();
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  const ref = a.data.reference;
  const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Lo pidió Persona Ficticia el 21/12' } });
  assert.equal(s.res.status, 200);
  assert.deepEqual(s.data.panel, { supresion: 'hecho', registros: 2, conservados: 0 });
  assert.ok(!s.data.pendientes.some((x) => /todavía no confirma/.test(x)), 'el Panel ya confirmó');
  // Lo que la supresión automática no alcanza se dice: lo que el equipo registró aparte en el Panel.
  assert.ok(s.data.pendientes.some((x) => /sólo alcanza lo que el sitio creó desde el folio/.test(x) && x.includes(ref)));
  const [sup] = supresiones(panel);
  assert.equal(sup.url, PANEL_SUPRIMIR_URL);
  assert.equal(sup.init.method, 'POST');
  assert.equal(sup.init.headers['content-type'], 'application/json');
  assert.equal(sup.init.redirect, 'manual');
  assert.ok(sup.init.signal instanceof AbortSignal, 'límite de tiempo');
  assert.ok(sup.valida, 'firma HMAC de x-fecha + "." + cuerpo');
  assert.deepEqual(Object.keys(sup.body), ['folio', 'motivo']);
  assert.equal(sup.body.folio, ref);
  assert.ok(sup.body.motivo.length >= 5 && sup.body.motivo.length <= 300);
  assert.ok(!sup.body.motivo.includes('Persona Ficticia'), 'el motivo de la bandeja no viaja al Panel');
  const fila = supresionRow('contact_messages', ref);
  assert.equal(fila.panel_supresion, 'hecho');
  assert.ok(fila.panel_supresion_at);
  // La supresión queda en la bitácora antes que el resultado del Panel, que va en una entrada aparte sin usuario.
  const bitacora = env.DB._db.prepare("SELECT id, user_id, action, detail FROM admin_audit WHERE reference = ? AND action IN ('supresión de datos', 'Panel de MILLA') ORDER BY id").all(ref);
  assert.deepEqual(bitacora.map((b) => b.action), ['supresión de datos', 'Panel de MILLA']);
  // El motivo no guarda el nombre de la persona: la bitácora sobrevive a la supresión.
  assert.match(bitacora[0].detail, /^Lo pidió \[dato omitido\] el 21\/12 · supresión pedida al Panel de MILLA · Falta: /);
  assert.equal(bitacora[1].user_id, null);
  assert.equal(bitacora[1].detail, 'Datos suprimidos también en el Panel de MILLA (2 registros).');
  // Repetir la supresión, el cron y la entrega no vuelven a llamar al Panel.
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO repetida' } })).data.panel.supresion, 'hecho');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(await entregarAlPanel(env, ref, 'buzon'), 'omitido');
  assert.equal(panel.recibidos.length, 2, 'una entrega y una supresión');
});

test('panel: si el Panel no confirma la supresión, la bandeja lo dice, lo cuenta y el cron la reintenta', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  let modo = 'contrato';
  const creados = new Map();
  const panel = conectarPanel((url, init) => {
    const { folio } = JSON.parse(init.body);
    if (url === PANEL_URL) { creados.set(folio, 2); return Response.json({ status: 'creado' }, { status: 201 }); }
    if (modo === 'apagado') return Response.json({ status: 'apagado' }, { status: 503 });
    if (modo === 'raro') return Response.json({ status: 'otro' });
    return Response.json({ status: 'suprimido', registros: creados.get(folio) || 0 });
  });
  const ctx = makeCtx();
  const a = await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx);
  await ctx.settle();
  const ref = a.data.reference;
  modo = 'apagado';
  const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref, reason: 'Solicitud ARCO de cancelación' } });
  assert.equal(s.data.panel.supresion, 'error:503');
  const frase = s.data.pendientes.find((x) => x.includes(ref) && /todavía no confirma la supresión/.test(x));
  assert.match(frase, /\(el Panel tiene apagada la conexión con el sitio\)\. El sistema la reintenta cada hora/);
  assert.ok(!s.data.pendientes.some((x) => /No hace falta|próxima hora|error:503/.test(x)), 'sin promesas ni códigos en crudo');
  assert.match(env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ?").get(ref).detail, /todavía no confirma/);
  assert.equal(supresionRow('advisory_requests', ref).panel_supresion, 'error:503');
  assert.deepEqual((await adm('/api/admin/summary', cookie)).data.panel.supresion, { pendientes: 0, errores: 1 });
  assert.equal((await adm('/api/admin/items?type=advisory', cookie)).data.items[0].panel_supresion, 'error:503');
  assert.equal((await adm(`/api/admin/item?type=advisory&ref=${ref}`, cookie)).data.item.panel_supresion, 'error:503');
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(supresionRow('advisory_requests', ref).panel_supresion, 'error:503', 'sigue pendiente mientras el Panel esté apagado');
  modo = 'raro';
  await reintentarSupresionPanel(env);
  assert.equal(supresionRow('advisory_requests', ref).panel_supresion, 'error:respuesta', 'una respuesta fuera del contrato no cuenta como hecha');
  modo = 'contrato';
  await worker.scheduled({}, env, ctx);
  await ctx.settle();
  assert.equal(supresionRow('advisory_requests', ref).panel_supresion, 'hecho');
  assert.deepEqual((await adm('/api/admin/summary', cookie)).data.panel.supresion, { pendientes: 0, errores: 0 });
  assert.match(env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ? ORDER BY id DESC").get(ref).detail, /2 registros/);
  assert.equal(supresiones(panel).length, 4);
  assert.equal(entregas(panel).length, 1, 'nunca se reenvía el folio suprimido');
});

test('panel: el cron reintenta hasta 20 supresiones por corrida, un 400 no lo detiene y un 401 sí', async () => {
  const insert = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status, suppressed_at, panel_supresion, panel_supresion_at)
    VALUES (?, '2026-01-02T10:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Datos suprimidos', '', '', '', '', 1, 1, '', '', 'archivado', 'entregado',
    '2026-01-02T11:00:00.000Z', 'pendiente', ?)`);
  for (let i = 0; i < 22; i++) insert.run(`FOLIO-20260102-S${String(i).padStart(3, '0')}`, `2026-01-02T11:${String(i).padStart(2, '0')}:00.000Z`);
  let firma = true;
  const panel = conectarPanel((url, init) => {
    if (!firma) return Response.json({ status: 'firma' }, { status: 401 });
    return JSON.parse(init.body).folio.endsWith('S000') ? Response.json({ status: 'invalido' }, { status: 400 }) : Response.json({ status: 'sin_registros' });
  });
  assert.deepEqual(await reintentarSupresionPanel(env), { intentos: 20, hechos: 19 }, 'máximo 20 y el 400 del primero no detiene la corrida');
  assert.equal(supresionRow('contact_messages', 'FOLIO-20260102-S000').panel_supresion, 'error:400');
  assert.deepEqual(await reintentarSupresionPanel(env), { intentos: 3, hechos: 2 }, 'después van los que faltaban y al final el que falló');
  insert.run('FOLIO-20260102-S100', '2026-01-02T12:00:00.000Z');
  insert.run('FOLIO-20260102-S101', '2026-01-02T12:01:00.000Z');
  firma = false;
  assert.deepEqual(await reintentarSupresionPanel(env), { intentos: 1, hechos: 0 }, 'con 401 se detiene al primer intento');
  assert.equal(supresionRow('contact_messages', 'FOLIO-20260102-S100').panel_supresion, 'error:401');
  assert.equal(supresionRow('contact_messages', 'FOLIO-20260102-S101').panel_supresion, 'pendiente');
  assert.ok(supresiones(panel).every((r) => r.valida));
});

test('panel: una entrega que termina entre la lectura y la escritura de la supresión también se suprime en el Panel', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const a = guardarMensaje();
  const ref = a.data.reference;
  const panel = conectarPanel();
  panel.creados.set(ref, 2);
  // La bandeja leyó el folio sin entregar; justo antes de su escritura, la entrega en curso lo marca como entregado.
  const base = env.DB;
  env.DB = {
    _db: base._db,
    prepare: (sql) => base.prepare(sql),
    batch: async (sts) => {
      if (sts.some((x) => /panel_supresion = CASE/.test(x._sql))) {
        base._db.prepare("UPDATE contact_messages SET panel_status = 'entregado' WHERE reference = ?").run(ref);
      }
      return base.batch(sts);
    },
  };
  const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } });
  env.DB = base;
  assert.deepEqual(s.data.panel, { supresion: 'hecho', registros: 2, conservados: 0 });
  assert.deepEqual(supresiones(panel).map((r) => r.body.folio), [ref]);
});

test('conservación: el plazo de 12 meses se cuenta por meses de calendario', () => {
  assert.equal(limiteConservacion(new Date('2027-12-22T12:00:00.000Z')), '2026-12-22T12:00:00.000Z');
  assert.equal(limiteConservacion(new Date('2028-02-29T00:00:00.000Z')), '2027-03-01T00:00:00.000Z');
});

test('configuración: Workers Issues queda activado en wrangler.jsonc y sin variables de plazos', () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"issues":\s*\{\s*"enabled":\s*true\s*\}/);
  assert.doesNotMatch(config, /PLAZOS_CONSERVACION/);
});

// ---------- Tercera ronda del backend: registros ligados en el Panel, Reply-To de los acuses y fallos de correo ----------
// console.error va a Workers Issues; console.warn, sólo a Workers Logs (avisos que no son fallas).
const capturarErrores = () => {
  const errores = [];
  const avisos = [];
  const original = console.error;
  const originalWarn = console.warn;
  console.error = (...x) => errores.push(x);
  console.warn = (...x) => avisos.push(x);
  return { errores, avisos, restaurar: () => { console.error = original; console.warn = originalWarn; } };
};
const tareaConservados = (k, ref) => (k === 1
  ? `Panel de MILLA: 1 registro del folio ${ref} no se suprimió porque ya está ligado a otros registros (por ejemplo, un asunto) o tiene documentos. Revisa si alguna causa del artículo 25 de la LFPDPPP justifica conservarlo, como un contrato vigente con la persona o una obligación legal: si la hay, dile en la respuesta qué datos se conservan y por qué; si no, quita allá el vínculo (por ejemplo, el cliente en el asunto) y, antes de responderle, que el titular de la bandeja pida otra vez la supresión con «Pedir otra vez al Panel» en este folio. Si tiene documentos, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos».`
  : `Panel de MILLA: ${k} registros del folio ${ref} no se suprimieron porque ya están ligados a otros registros (por ejemplo, un asunto) o tienen documentos. Revisa si alguna causa del artículo 25 de la LFPDPPP justifica conservarlos, como un contrato vigente con la persona o una obligación legal: si la hay, dile en la respuesta qué datos se conservan y por qué; si no, quita allá el vínculo (por ejemplo, el cliente en el asunto) y, antes de responderle, que el titular de la bandeja pida otra vez la supresión con «Pedir otra vez al Panel» en este folio. Si tiene documentos, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos».`);

test('panel: si el Panel conserva registros ligados, la supresión queda hecha y su revisión queda en los pendientes del folio', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  let respuesta = { status: 'suprimido', registros: 1, conservados: 1 };
  const panel = conectarPanel((url) => (url === PANEL_SUPRIMIR_URL ? Response.json(respuesta) : Response.json({ status: 'creado' }, { status: 201 })));
  const ctx = makeCtx();
  const a = guardarMensaje({}, ctx);
  await ctx.settle();
  const ref = a.data.reference;
  const tarea = tareaConservados(1, ref);
  const log = capturarErrores();
  let s;
  try {
    s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } });
  } finally {
    log.restaurar();
  }
  assert.equal(s.res.status, 200);
  assert.deepEqual(s.data.panel, { supresion: 'hecho', registros: 1, conservados: 1 });
  assert.ok(s.data.pendientes.includes(tarea), s.data.pendientes.join(' | '));
  assert.ok(!s.data.pendientes.some((x) => /todavía no confirma/.test(x)), 'el Panel sí respondió: no se dice que falte su confirmación');
  assert.ok(!/Persona Ficticia|persona@example\.com/.test(tarea), 'la tarea no lleva datos personales');
  const fila = () => env.DB._db.prepare('SELECT panel_supresion, pendiente_manual FROM contact_messages WHERE reference = ?').get(ref);
  assert.equal(fila().panel_supresion, 'hecho');
  assert.deepEqual(fila().pendiente_manual.split('\n'), [
    `Si recibiste correos con el folio ${ref}, bórralos del buzón de la firma.`,
    `La supresión en el Panel de MILLA sólo alcanza lo que el sitio creó desde el folio ${ref}: revisa allá lo que el equipo haya registrado aparte con los datos de esta persona (asuntos, tareas, notas o documentos) y, si no hay motivo para conservarlo, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos». Eso alcanza registros completos: un documento o un dato dentro de un registro que se conserva no se puede quitar desde la pantalla del Panel; pídeselo a quien le da mantenimiento.`,
    tarea,
  ]);
  const nota = () => env.DB._db.prepare("SELECT user_id, detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ? ORDER BY id DESC").get(ref);
  assert.equal(nota().user_id, null);
  assert.equal(nota().detail, 'Datos suprimidos también en el Panel de MILLA (1 registro). Otro registro del folio no se suprimió porque ya está ligado a otros registros o tiene documentos; su revisión quedó en los pendientes del folio.');
  // No es una falla y la petición responde 200: advertencia en Workers Logs, no ocurrencia de Workers Issues (que guardaría
  // los datos de la petición).
  assert.deepEqual(log.avisos.filter((e) => e[0] === 'panel_supresion_conservados'), [['panel_supresion_conservados', 'buzon', 1]], 'advertencia sin folio');
  assert.deepEqual(log.errores, [], 'nada para Workers Issues');
  assert.ok(!JSON.stringify(log.avisos).includes(ref));
  assert.equal((await adm('/api/admin/summary', cookie)).data.manuales, 1);
  assert.ok((await adm('/api/admin/manual', cookie)).data.items[0].pendiente_manual.endsWith(tarea));
  assert.deepEqual((await adm('/api/admin/summary', cookie)).data.panel.supresion, { pendientes: 0, errores: 0 }, 'hecho: el cron no la repite');
  // Repetir la llamada (entrega tardía o reintento) no duplica la tarea.
  const pedirDeNuevo = async () => {
    env.DB._db.prepare("UPDATE contact_messages SET panel_supresion = 'pendiente' WHERE reference = ?").run(ref);
    assert.deepEqual(await reintentarSupresionPanel(env), { intentos: 1, hechos: 1 });
    assert.equal(fila().panel_supresion, 'hecho');
  };
  const comunes = [
    `Si recibiste correos con el folio ${ref}, bórralos del buzón de la firma.`,
    `La supresión en el Panel de MILLA sólo alcanza lo que el sitio creó desde el folio ${ref}: revisa allá lo que el equipo haya registrado aparte con los datos de esta persona (asuntos, tareas, notas o documentos) y, si no hay motivo para conservarlo, bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos». Eso alcanza registros completos: un documento o un dato dentro de un registro que se conserva no se puede quitar desde la pantalla del Panel; pídeselo a quien le da mantenimiento.`,
  ];
  await pedirDeNuevo();
  assert.deepEqual(fila().pendiente_manual.split('\n'), [...comunes, tarea]);
  // Otra cifra: la tarea se actualiza, no se acumula.
  respuesta = { status: 'suprimido', registros: 1, conservados: 2 };
  await pedirDeNuevo();
  assert.deepEqual(fila().pendiente_manual.split('\n'), [...comunes, tareaConservados(2, ref)]);
  // El equipo quita los vínculos en el Panel y se vuelve a pedir (docs/CLOUDFLARE.md): el Panel los suprime y la tarea
  // de los conservados desaparece; lo demás sigue pendiente.
  respuesta = { status: 'suprimido', registros: 3, conservados: 0 };
  await pedirDeNuevo();
  assert.deepEqual(fila().pendiente_manual.split('\n'), comunes);
  assert.equal(nota().detail, 'Datos suprimidos también en el Panel de MILLA (3 registros).');
  // El titular da todo por atendido; si después el Panel vuelve a conservar algo, la tarea vuelve.
  assert.equal((await adm('/api/admin/item/manual', cookie, { method: 'POST', body: { type: 'contact', ref } })).res.status, 200);
  assert.equal(fila().pendiente_manual, null);
  await pedirDeNuevo();
  assert.equal(fila().pendiente_manual, null, 'sin conservados no se agrega nada');
  respuesta = { status: 'suprimido', registros: 2, conservados: 1 };
  await pedirDeNuevo();
  assert.equal(fila().pendiente_manual, tarea);
  assert.equal(supresiones(panel).length, 6);
});

test('panel: «conservados» ausente o 0 no deja tarea; sin nada suprimido lo dice; un valor fuera del contrato no cuenta como hecho', async () => {
  const insert = env.DB._db.prepare(`INSERT INTO advisory_requests (reference, created_at, recipient, topic, requested_date, requested_time, name, email,
    phone, context, related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status, suppressed_at, supresion_tipo,
    panel_supresion, panel_supresion_at)
    VALUES (?, '2026-01-02T10:00:00.000Z', 'erika', 'Fiscal', '2026-01-05', '09:00', 'Datos suprimidos', '', '', '', '', 1, 1, '', '', 'cancelled',
    'entregado', '2026-01-02T11:00:00.000Z', 'arco', 'pendiente', '2026-01-02T11:00:00.000Z')`);
  const respuestas = {
    'CITA-20260102-K0AA': { status: 'suprimido', registros: 2, conservados: 0 },
    'CITA-20260102-SINK': { status: 'suprimido', registros: 2 },
    'CITA-20260102-SOLO': { status: 'suprimido', registros: 0, conservados: 3 },
    'CITA-20260102-NEGA': { status: 'suprimido', registros: 2, conservados: -1 },
    'CITA-20260102-TEXT': { status: 'suprimido', registros: 2, conservados: '1' },
    'CITA-20260102-NULO': { status: 'suprimido', registros: 2, conservados: null },
  };
  for (const ref of Object.keys(respuestas)) insert.run(ref);
  conectarPanel((url, init) => Response.json(respuestas[JSON.parse(init.body).folio]));
  const fila = (ref) => ({ ...env.DB._db.prepare('SELECT panel_supresion, pendiente_manual FROM advisory_requests WHERE reference = ?').get(ref) });
  assert.deepEqual(await suprimirEnPanel(env, 'CITA-20260102-K0AA', 'cita'), { estado: 'hecho', registros: 2, conservados: 0 });
  assert.deepEqual(await suprimirEnPanel(env, 'CITA-20260102-SINK', 'cita'), { estado: 'hecho', registros: 2, conservados: 0 }, 'compatibilidad');
  for (const ref of ['CITA-20260102-K0AA', 'CITA-20260102-SINK']) assert.deepEqual(fila(ref), { panel_supresion: 'hecho', pendiente_manual: null });
  for (const ref of ['CITA-20260102-NEGA', 'CITA-20260102-TEXT', 'CITA-20260102-NULO']) {
    assert.equal((await suprimirEnPanel(env, ref, 'cita')).estado, 'error:respuesta', ref);
    assert.deepEqual(fila(ref), { panel_supresion: 'error:respuesta', pendiente_manual: null }, ref);
  }
  // Todo lo que el sitio creó desde el folio está ligado: «hecho», con la tarea y una bitácora que no dice «suprimidos».
  const solo = 'CITA-20260102-SOLO';
  env.DB._db.prepare("UPDATE advisory_requests SET panel_supresion_at = '2026-01-01T00:00:00.000Z' WHERE reference = ?").run(solo);
  assert.deepEqual(await reintentarSupresionPanel(env, 1), { intentos: 1, hechos: 1 });
  assert.deepEqual(fila(solo), { panel_supresion: 'hecho', pendiente_manual: tareaConservados(3, solo) });
  const nota = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ?").get(solo);
  assert.equal(nota.detail, 'El Panel de MILLA no suprimió los 3 registros de este folio porque ya están ligados a otros registros o tienen documentos; su revisión quedó en los pendientes del folio.');
});

test('panel: si la entrega termina después de la supresión y el Panel conserva registros ligados, la tarea queda en el folio', async () => {
  const ref = 'FOLIO-20261222-LIGA';
  env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status)
    VALUES (?, '2026-12-22T10:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Persona Ficticia', 'persona@example.com', '', 'Mensaje ficticio de prueba.', '', 1, 1, 'Directo', '', 'nuevo')`).run(ref);
  conectarPanel((url) => {
    if (url === PANEL_SUPRIMIR_URL) return Response.json({ status: 'suprimido', registros: 1, conservados: 1 });
    env.DB._db.prepare("UPDATE contact_messages SET name = 'Datos suprimidos', email = '', suppressed_at = '2026-12-22T00:00:00.000Z', supresion_tipo = 'arco' WHERE reference = ?").run(ref);
    return Response.json({ status: 'creado' }, { status: 201 });
  });
  const log = capturarErrores();
  try {
    assert.equal(await entregarAlPanel(env, ref, 'buzon'), 'entregado');
  } finally {
    log.restaurar();
  }
  const fila = env.DB._db.prepare('SELECT panel_supresion, pendiente_manual FROM contact_messages WHERE reference = ?').get(ref);
  assert.equal(fila.panel_supresion, 'hecho');
  assert.equal(fila.pendiente_manual, tareaConservados(1, ref));
  const aviso = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ?").get(ref);
  assert.equal(aviso.detail, 'Entrega simultánea a la supresión en la bandeja. Datos suprimidos también en el Panel de MILLA (1 registro). Otro registro del folio no se suprimió porque ya está ligado a otros registros o tiene documentos; su revisión quedó en los pendientes del folio.');
});

test('bandeja: el resumen cuenta como rechazados por el Panel sólo los folios vigentes', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  conectarPanel(() => Response.json({ status: 'invalido' }, { status: 400 }));
  const ctx = makeCtx();
  const refs = [];
  for (const email of ['uno@example.com', 'dos@example.com', 'tres@example.com']) {
    refs.push(guardarMensaje({ email }, ctx).data.reference);
  }
  const cita = (await callCtx('/api/advisory', { method: 'POST', body: advisory() }, ctx)).data.reference;
  await ctx.settle();
  const resumen = async () => (await adm('/api/admin/summary', cookie)).data.panel;
  assert.deepEqual((await resumen()).contact, { pendientes: 0, errores: 0, rechazados: 3 });
  assert.deepEqual((await resumen()).advisory, { pendientes: 0, errores: 0, rechazados: 1 });
  // Archivado, no deseado, suprimido o cita cancelada: ya no hay que registrarlo a mano en el Panel.
  const estado = (type, ref, status) => adm('/api/admin/item/status', cookie, { method: 'POST', body: { type, ref, status } });
  assert.equal((await estado('contact', refs[0], 'archivado')).res.status, 200);
  assert.equal((await estado('contact', refs[1], 'spam')).res.status, 200);
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: refs[2], reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  assert.equal((await estado('advisory', cita, 'cancelled')).res.status, 200);
  assert.deepEqual((await resumen()).contact, { pendientes: 0, errores: 0, rechazados: 0 });
  assert.deepEqual((await resumen()).advisory, { pendientes: 0, errores: 0, rechazados: 0 });
  // Si se reabre, vuelve a contar.
  assert.equal((await estado('contact', refs[0], 'nuevo')).res.status, 200);
  assert.deepEqual((await resumen()).contact, { pendientes: 0, errores: 0, rechazados: 1 });
});

test('correo: los acuses llevan Reply-To a MAIL_REPLY_TO y el aviso a la firma, el correo de la persona', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  env.MAIL_REPLY_TO = 'contacto@millabogados.mx';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  const enviados = () => calls.map((c) => JSON.parse(c.init.body));
  const [h1, h2, h3, h4] = horariosLibres(4);
  const pedir = (h, email) => call('/api/advisory', { method: 'POST', body: advisory({ ...h, email }) });
  assert.equal((await pedir(h1, 'una@example.com')).data.delivery.email, 'sent');
  assert.equal((await pedir(h2, 'otra@example.com')).data.delivery.email, 'sent');
  for (const correo of ['una@example.com', 'otra@example.com']) {
    const acuse = enviados().find((b) => b.to[0] === correo);
    assert.equal(acuse.from, 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>');
    assert.deepEqual(acuse.reply_to, ['contacto@millabogados.mx'], `acuse a ${correo}`);
    assert.match(acuse.text, /responde/);
  }
  const avisos = enviados().filter((b) => b.to[0] === 'contacto@millabogados.mx');
  assert.deepEqual(avisos.map((b) => b.reply_to).sort(), ['otra@example.com', 'una@example.com'], 'el aviso a la firma responde a la persona');
  // Sin MAIL_REPLY_TO válida, las respuestas van a quien recibe los avisos, nunca al remitente.
  env.MAIL_TO = 'equipo@example.com';
  env.MAIL_REPLY_TO = 'no-es-correo';
  await pedir(h3, 'sin-reply@example.com');
  assert.deepEqual(enviados().find((b) => b.to[0] === 'sin-reply@example.com').reply_to, ['equipo@example.com']);
  delete env.MAIL_REPLY_TO;
  await pedir(h4, 'sin-variable@example.com');
  assert.deepEqual(enviados().find((b) => b.to[0] === 'sin-variable@example.com').reply_to, ['equipo@example.com']);
});

test('correo: un envío fallido queda en el registro con el código y el nombre del error de Resend, sin destinatarios ni contenido', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  let respuesta = () => Response.json({ name: 'validation_error', statusCode: 403, message: 'The avisos.millabogados.mx domain is not verified (persona@example.com).' }, { status: 403 });
  mockFetch([['https://api.resend.com/emails', async () => respuesta()]]);
  const log = capturarErrores();
  try {
    const a = await call('/api/advisory', { method: 'POST', body: advisory() });
    assert.equal(a.data.delivery.email, 'failed');
    assert.equal(env.DB._db.prepare('SELECT email_status FROM advisory_requests WHERE reference = ?').get(a.data.reference).email_status, 'firma:failed;acuse:failed');
    assert.deepEqual(log.errores.filter((e) => e[0] === 'correo_fallido'), [['correo_fallido', 403, 'validation_error'], ['correo_fallido', 403, 'validation_error']]);
    const correo = { to: ['persona@example.com'], subject: 'Asunto de prueba', text: 'Texto ficticio' };
    const casos = [
      [() => Response.json({ name: 'daily_quota_exceeded', statusCode: 429, message: 'You have exceeded your daily email sending quota.' }, { status: 429 }), ['correo_fallido', 429, 'daily_quota_exceeded']],
      [() => Response.json({ name: 'Nombre raro con persona@example.com', message: 'x' }, { status: 422 }), ['correo_fallido', 422, '']],
      [() => new Response('<html>error</html>', { status: 502, headers: { 'content-type': 'text/html' } }), ['correo_fallido', 502, '']],
      [() => Promise.reject(new DOMException('tiempo', 'TimeoutError')), ['correo_fallido', 'tiempo']],
      [() => Promise.reject(new TypeError('fallo de red')), ['correo_fallido', 'red']],
    ];
    for (const [r, esperado] of casos) {
      respuesta = r;
      log.errores.length = 0;
      assert.equal(await sendEmail(env, correo), 'failed');
      assert.deepEqual(log.errores, [esperado]);
    }
    // Un envío correcto o sin configurar no deja nada en el registro de errores.
    respuesta = () => Response.json({ id: 'x' });
    log.errores.length = 0;
    assert.equal(await sendEmail(env, correo), 'sent');
    delete env.MAIL_FROM;
    assert.equal(await sendEmail(env, correo), 'not_configured');
    assert.deepEqual(log.errores, []);
  } finally {
    log.restaurar();
  }
  const todo = JSON.stringify(log.errores);
  for (const dato of ['@', 'Persona Ficticia', 'CITA-', 'Recibimos', 'not verified', 'Asunto de prueba']) assert.ok(!todo.includes(dato), dato);
});

test('configuración: MAIL_FROM sigue vacío hasta verificar el dominio y las respuestas a los acuses van a contacto@millabogados.mx', () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"MAIL_FROM":\s*""/);
  assert.match(config, /"MAIL_REPLY_TO":\s*"contacto@millabogados\.mx"/);
});

// ---------- Cuarta ronda del backend: supresión atómica, acuse reservado, motivo limpio y estado del Panel ----------
const NOTA_CON_DATOS = 'Llamé a Persona Ficticia al 55 0000 0000';
// D1 con el tope de consultas por invocación (50 en Workers Free): cada first/all/run cuenta una y cada batch() una sola,
// como documenta Cloudflare (developers.cloudflare.com/d1/platform/limits, «Batch limits»).
const conTope = (db, max) => {
  let usadas = 0;
  const contar = () => { if (++usadas > max) throw new Error('D1_ERROR: Too many API requests by single worker invocation.'); };
  const envolver = (st) => ({
    ...st,
    bind: (...p) => envolver(st.bind(...p)),
    first: async () => { contar(); return st.first(); },
    all: async () => { contar(); return st.all(); },
    run: async () => { contar(); return st.run(); },
  });
  return { prepare: (sql) => envolver(db.prepare(sql)), batch: async (sts) => { contar(); return db.batch(sts); }, _db: db._db, usadas: () => usadas };
};
// n folios del buzón «Respondido» sin actividad desde nov-2025, cada uno con una nota con datos personales.
function sembrarVencidos(D1, n) {
  D1._db.prepare("INSERT OR IGNORE INTO admin_users (id, email, name, role, password_hash, active, created_at, password_changed_at) VALUES (1, 'titular@example.com', 'Titular de prueba', 'titular', 'x', 1, '2025-01-01', '2025-01-02')").run();
  const fila = D1._db.prepare(`INSERT INTO contact_messages (reference, created_at, updated_at, category, name, email, phone, message, ip_hash, status)
    VALUES (?, '2025-11-01T00:00:00.000Z', '2025-11-02T00:00:00.000Z', 'Consulta inicial', 'Persona Ficticia', 'persona@example.com', '+52 55 0000 0000', 'Mensaje ficticio.', '', 'respondido')`);
  const nota = D1._db.prepare("INSERT INTO admin_notes (item_type, reference, user_id, created_at, body) VALUES ('contact', ?, 1, '2025-11-02T00:00:00.000Z', ?)");
  const refs = [];
  for (let i = 0; i < n; i++) {
    const ref = `FOLIO-20251101-${'ABCDEFGHJKLMNPQRSTUVWXYZ'[i]}AAA`;
    fila.run(ref);
    nota.run(ref, NOTA_CON_DATOS);
    refs.push(ref);
  }
  return refs;
}
// Ningún folio a medias: suprimido = nombre vacío, notas suprimidas y una entrada en la bitácora; si no, todo intacto.
function sinFoliosAMedias(D1) {
  let suprimidos = 0;
  for (const f of D1._db.prepare('SELECT reference, name, suppressed_at FROM contact_messages').all()) {
    const notas = D1._db.prepare('SELECT body FROM admin_notes WHERE reference = ?').all(f.reference).map((x) => x.body);
    const entradas = D1._db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE reference = ? AND action = 'supresión por plazo'").get(f.reference).n;
    const bloqueados = D1._db.prepare("SELECT COUNT(*) AS n FROM datos_bloqueados WHERE item_type = 'contact' AND reference = ?").get(f.reference).n;
    assert.equal(bloqueados, f.suppressed_at ? 1 : 0, `${f.reference}: lo que se retira del folio queda bloqueado, y sólo eso`);
    if (f.suppressed_at) {
      suprimidos++;
      assert.deepEqual([f.name, notas, entradas], ['Datos suprimidos', ['[nota suprimida]'], 1], f.reference);
    } else {
      assert.deepEqual([f.name, notas, entradas], ['Persona Ficticia', [NOTA_CON_DATOS], 0], f.reference);
    }
  }
  return suprimidos;
}
const CORTE_PLAZO = new Date('2026-12-22T12:00:00.000Z');
const NOTAS_DEL_FOLIO = /^\s*UPDATE admin_notes SET body = '\[nota suprimida\]' WHERE item_type/;

test('conservación: si D1 falla a media supresión, el folio no queda suprimido con las notas intactas ni sin bitácora', async () => {
  const [ref] = sembrarVencidos(env.DB, 1);
  env.DB._fallar(NOTAS_DEL_FOLIO);
  await assert.rejects(cleanup(env, CORTE_PLAZO), /Network connection lost/);
  assert.equal(sinFoliosAMedias(env.DB), 0, 'el lote se deshizo completo');
  await cleanup(env, new Date(CORTE_PLAZO.getTime() + 3600_000));
  assert.equal(sinFoliosAMedias(env.DB), 1, 'la siguiente corrida lo suprime completo');
  assert.equal(env.DB._db.prepare('SELECT supresion_tipo FROM contact_messages WHERE reference = ?').get(ref).supresion_tipo, 'plazo');
});

test('conservación: el tope de consultas por invocación no deja folios a medias y la limpieza cabe en el de Workers Free', async () => {
  for (let max = 0; max <= 15; max++) {
    const D1 = makeD1();
    sembrarVencidos(D1, 12);
    await cleanup({ DB: conTope(D1, max) }, CORTE_PLAZO).catch(() => {});
    sinFoliosAMedias(D1);
  }
  const D1 = makeD1();
  sembrarVencidos(D1, 24);
  const conLimite = conTope(D1, 50);
  await cleanup({ DB: conLimite }, CORTE_PLAZO);
  // 2 lotes fijos (limpieza y fin del bloqueo) + 2 consultas de folios vencidos + 1 lote por folio, hasta 10 por tipo.
  assert.equal(conLimite.usadas(), 14);
  assert.equal(sinFoliosAMedias(D1), 10);
  await cleanup({ DB: D1 }, new Date(CORTE_PLAZO.getTime() + 3600_000));
  await cleanup({ DB: D1 }, new Date(CORTE_PLAZO.getTime() + 7200_000));
  assert.equal(sinFoliosAMedias(D1), 24);
});

test('supresión ARCO: si D1 falla a media supresión, la bandeja responde error y el reintento la hace completa, con su bitácora', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const a = guardarMensaje();
  const ref = a.data.reference;
  assert.equal((await adm('/api/admin/item/note', cookie, { method: 'POST', body: { type: 'contact', ref, text: NOTA_CON_DATOS } })).res.status, 201);
  env.DB._fallar(NOTAS_DEL_FOLIO);
  const cuerpo = { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' };
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: cuerpo })).res.status, 500);
  const estado = () => ({
    ...env.DB._db.prepare('SELECT name, suppressed_at FROM contact_messages WHERE reference = ?').get(ref),
    nota: env.DB._db.prepare('SELECT body FROM admin_notes WHERE reference = ?').get(ref).body,
    entradas: env.DB._db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE reference = ? AND action = 'supresión de datos'").get(ref).n,
  });
  assert.deepEqual(estado(), { name: 'Persona Ficticia', suppressed_at: null, nota: NOTA_CON_DATOS, entradas: 0 });
  const r = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: cuerpo });
  assert.equal(r.res.status, 200);
  assert.ok(r.data.pendientes.some((x) => /bórralos del buzón/.test(x)), 'el reintento devuelve lo que falta a mano');
  const despues = estado();
  assert.equal(despues.name, 'Datos suprimidos');
  assert.equal(despues.nota, '[nota suprimida]');
  assert.equal(despues.entradas, 1);
});

test('limpieza: vacía las notas que la versión anterior dejó en folios ya suprimidos', async () => {
  const [suprimido, vigente] = sembrarVencidos(env.DB, 2);
  env.DB._db.prepare("UPDATE contact_messages SET name = 'Datos suprimidos', suppressed_at = '2026-01-01T00:00:00.000Z', supresion_tipo = 'arco' WHERE reference = ?").run(suprimido);
  env.DB._db.prepare("UPDATE contact_messages SET status = 'nuevo' WHERE reference = ?").run(vigente);
  await cleanup(env, CORTE_PLAZO);
  const nota = (ref) => env.DB._db.prepare('SELECT body FROM admin_notes WHERE reference = ?').get(ref).body;
  assert.equal(nota(suprimido), '[nota suprimida]');
  assert.equal(nota(vigente), NOTA_CON_DATOS, 'un folio vigente conserva sus notas');
});

test('acuse: una ráfaga simultánea al mismo correo manda un solo acuse, desde una conexión o desde varias', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  env.DB = lento(env.DB);
  let fallar = '';
  mockFetch([['https://api.resend.com/emails', async (url, init) => {
    await new Promise((r) => setTimeout(r, 30));
    return JSON.parse(init.body).to[0] === fallar ? Response.json({ name: 'internal_server_error' }, { status: 500 }) : Response.json({ id: 'x' });
  }]]);
  const acuses = (correo) => calls.map((c) => JSON.parse(c.init.body)).filter((b) => b.to[0] === correo);
  const desde = (ip) => ({ 'cf-connecting-ip': ip });
  const horarios = horariosLibres(12);
  const pedir = (h, email, ip) => call('/api/advisory', { method: 'POST', body: advisory({ ...h, email }), headers: desde(ip) });
  const codigos = (xs) => xs.map((x) => x.res.status).sort();
  // Seis conexiones distintas: un correo sólo puede tener dos citas vigentes, así que entran dos y una sola lleva acuse.
  const varias = await Promise.all(horarios.slice(0, 6).map((h, i) => pedir(h, 'rafaga@example.org', `203.0.113.${20 + i}`)));
  assert.deepEqual(codigos(varias), [201, 201, 409, 409, 409, 409]);
  assert.equal(acuses('rafaga@example.org').length, 1);
  assert.deepEqual(varias.filter((x) => x.res.status === 201).map((x) => x.data.delivery.email).sort(), ['omitido', 'sent']);
  const estados = env.DB._db.prepare("SELECT email_status AS e FROM advisory_requests WHERE email = 'rafaga@example.org'").all().map((x) => x.e).sort();
  assert.deepEqual(estados, ['firma:sent;acuse:omitido', 'firma:sent;acuse:sent']);
  // Una sola conexión: lo mismo.
  const una = await Promise.all(horarios.slice(6, 9).map((h) => pedir(h, 'misma@example.org', '203.0.113.50')));
  assert.deepEqual(codigos(una), [201, 201, 409]);
  assert.equal(acuses('misma@example.org').length, 1);
  // Un mensaje guardado del buzón que tiene el acuse reservado también lo impide.
  guardarMensaje({ email: 'ambos@example.org', email_status: 'acuse:reservado' });
  assert.equal((await pedir(horarios[9], 'ambos@example.org', '203.0.113.60')).data.delivery.email, 'omitido');
  assert.equal(acuses('ambos@example.org').length, 0);
  // Si el envío falla, la reserva se libera: el siguiente folio de ese correo sí lo intenta.
  fallar = 'falla@example.org';
  assert.equal((await pedir(horarios[10], 'falla@example.org', '203.0.113.70')).data.delivery.email, 'failed');
  fallar = '';
  assert.equal((await pedir(horarios[11], 'falla@example.org', '203.0.113.71')).data.delivery.email, 'sent');
});

test('acuse: la relación abogado-cliente se escribe con guion, como en el sitio', async () => {
  env.RESEND_API_KEY = 're_prueba';
  env.MAIL_FROM = 'MILLA ABOGADOS <buzon@avisos.millabogados.mx>';
  mockFetch([['https://api.resend.com/emails', async () => Response.json({ id: 'x' })]]);
  await call('/api/advisory', { method: 'POST', body: advisory({ email: 'uno@example.org' }) });
  const textos = calls.map((c) => JSON.parse(c.init.body)).filter((b) => b.to[0] !== 'contacto@millabogados.mx').map((b) => b.text);
  assert.equal(textos.length, 1);
  assert.ok(textos[0].includes('relación abogado-cliente'), textos[0]);
  assert.ok(!textos[0].includes('–'), 'sin raya corta');
});

test('supresión ARCO: el motivo no deja en la bitácora el nombre, el correo, el teléfono ni las personas relacionadas', async () => {
  await addAdmin();
  await addAdmin('equipo@example.com', undefined, 'equipo');
  const a = guardarMensaje({ name: 'Juana Ficticia de la Prueba', email: 'juana@example.org', phone: '+52 55 1234 5678', related_parties: 'Empresa Ficticia SA, Pedro Ficticio' });
  const ref = a.data.reference;
  const t = await adminLogin();
  const reason = 'Solicitud ARCO de JUANA FICTICIA (juana@example.org, tel. 55-1234-5678) del 21/12/2026, también sobre Pedro Ficticio y otra@example.net';
  assert.equal((await adm('/api/admin/item/suppress', t.cookie, { method: 'POST', body: { type: 'contact', ref, reason } })).res.status, 200);
  // Cualquier cuenta del equipo ve el historial del folio.
  const e = await adminLogin('equipo@example.com');
  const { data } = await adm(`/api/admin/item?type=contact&ref=${ref}`, e.cookie);
  const entrada = data.history.find((h) => h.action === 'supresión de datos');
  assert.match(entrada.detail, /^Solicitud ARCO de \[dato omitido\] \(\[dato omitido\], tel\. \[dato omitido\]\) del 21\/12\/2026, también sobre \[dato omitido\] y \[dato omitido\] · Falta: /);
  const historial = JSON.stringify(data.history);
  for (const dato of ['Juana', 'JUANA', 'juana@', '1234', '5678', 'Pedro', 'otra@example.net']) assert.ok(!historial.includes(dato), dato);
});

test('supresión ARCO: limpiarMotivo sólo cambia los datos de la persona', () => {
  const row = { name: 'María de la Luz Ficticia', email: 'maria@example.org', phone: '55 1234 5678', related_parties: 'Empresa Ficticia SA\nOtra Persona' };
  assert.equal(limpiarMotivo('Lo pidió María de la Luz Ficticia el 21/12/2026 (FOLIO-20261221-ABCD)', row), 'Lo pidió [dato omitido] el 21/12/2026 (FOLIO-20261221-ABCD)');
  assert.equal(limpiarMotivo('Llamada de Luz Ficticia al +52 (55) 1234-5678, recibida el 2026-12-21 10:30', row), 'Llamada de [dato omitido] al [dato omitido], recibida el 2026-12-21 10:30');
  assert.equal(limpiarMotivo('Escribió desde <MARIA@example.org>, copia a otra.cuenta@sub.example.com.', row), 'Escribió desde <[dato omitido]>, copia a [dato omitido].');
  assert.equal(limpiarMotivo('Solicitud de la persona por correo de la firma', row), 'Solicitud de la persona por correo de la firma', 'partículas y palabras sueltas no se tocan');
  assert.equal(limpiarMotivo('Pide cancelar todo lo de empresa ficticia sa y de otra persona', row), 'Pide cancelar todo lo de [dato omitido] y de [dato omitido]');
  assert.equal(limpiarMotivo('Tel. 5512345678', row), 'Tel. [dato omitido]');
});

test('panel: un 401, 404 o 503 después de un envío que pudo llegar no lo borra, y la cancelación ARCO pide la supresión allá', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  let modo = 'tiempo';
  const creados = new Map();
  const clave = randomBytes(32).toString('hex');
  env.MILLA_INTAKE_SECRET = clave;
  env.PANEL = panelMock(clave, (url, init) => {
    const { folio } = JSON.parse(init.body);
    if (url === PANEL_SUPRIMIR_URL) {
      const n = creados.get(folio) || 0;
      creados.set(folio, 0);
      return Response.json(n ? { status: 'suprimido', registros: n, conservados: 0 } : { status: 'sin_registros' });
    }
    // El Panel crea el cliente y la tarea, pero la respuesta no llega a tiempo al sitio.
    if (modo === 'tiempo') { creados.set(folio, 2); throw new DOMException('tiempo', 'TimeoutError'); }
    return Response.json({ status: modo }, { status: modo === 'apagado' ? 503 : 404 });
  });
  const ctx = makeCtx();
  const refs = [];
  // De uno en uno: el cron empieza por el intento más viejo, y las tres entregas a la vez terminarían en cualquier orden.
  for (let i = 0; i < 3; i++) {
    refs.push(guardarMensaje({ email: `p${i}@example.org` }, ctx).data.reference);
    await ctx.settle();
    await new Promise((r) => setTimeout(r, 2));
  }
  const [a, b, c] = refs;
  for (const ref of refs) assert.equal(panelRow('contact_messages', ref).panel_status, 'error:tiempo');
  assert.deepEqual([...creados.values()], [2, 2, 2]);
  // El Panel se apaga (503), la ruta desaparece (404) o el secreto se rota sólo en un lado (401).
  modo = 'apagado';
  const antes = panelRow('contact_messages', a).panel_at;
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(await reintentarPanel(env), { intentos: 1, entregados: 0 }, 'el cron sigue cortando con el 503');
  assert.equal(panelRow('contact_messages', a).panel_status, 'error:tiempo', 'el 503 no borra el «pudo llegar»');
  assert.notEqual(panelRow('contact_messages', a).panel_at, antes, 'sí anota la hora del intento');
  modo = 'sin_ruta';
  assert.equal(await entregarAlPanel(env, b, 'buzon'), 'error:404');
  env.MILLA_INTAKE_SECRET = randomBytes(32).toString('hex');
  assert.equal(await entregarAlPanel(env, c, 'buzon'), 'error:401');
  env.MILLA_INTAKE_SECRET = clave;
  for (const ref of refs) assert.equal(panelRow('contact_messages', ref).panel_status, 'error:tiempo');
  // La cancelación ARCO pide la supresión allá y deja el recordatorio de lo registrado aparte.
  for (const ref of refs) {
    const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } });
    assert.deepEqual(s.data.panel, { supresion: 'hecho', registros: 2, conservados: 0 }, ref);
    assert.ok(s.data.pendientes.some((x) => /sólo alcanza lo que el sitio creó desde el folio/.test(x)));
  }
  assert.deepEqual([...creados.values()], [0, 0, 0], 'el Panel ya no tiene los datos');
  // Sin un intento anterior que pudiera llegar, un 503 se anota tal cual y la supresión no llama al Panel.
  modo = 'apagado';
  const d = guardarMensaje({ email: 'p9@example.org' }, ctx).data.reference;
  await ctx.settle();
  assert.equal(panelRow('contact_messages', d).panel_status, 'error:503');
  const s = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref: d, reason: 'Solicitud ARCO de cancelación' } });
  assert.equal(s.data.panel.supresion, null);
});

test('bandeja: suprimir una cita con reserva cancelada en Cal.com pide borrarla allá', async () => {
  await addAdmin();
  env.CAL_API_KEY = 'cal_prueba';
  env.CAL_EVENT_ERIKA = '123';
  const d = firstOpenSlot();
  let cancelar = () => Response.json({ status: 'success' });
  mockFetch([
    ['https://api.cal.com/v2/slots', async () => Response.json({ status: 'success', data: { [d]: [{ start: `${d}T09:00:00.000-06:00` }, { start: `${d}T11:00:00.000-06:00` }] } })],
    ['https://api.cal.com/v2/bookings/bk_', async (url) => cancelar(url)],
    ['https://api.cal.com/v2/bookings', async () => Response.json({ status: 'success', data: { uid: `bk_${calls.length}` } })],
  ]);
  const a = await call('/api/advisory', { method: 'POST', body: advisory({ email: 'uno@example.org' }) });
  const b = await call('/api/advisory', { method: 'POST', body: advisory({ email: 'dos@example.org', requestedTime: '11:00' }) });
  const { cookie } = await adminLogin();
  const r = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref: a.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(r.data.pendientes.includes(`La reserva de Cal.com del folio ${a.data.reference} quedó cancelada, pero Cal.com conserva nombre y correo: bórrala allá.`), r.data.pendientes.join(' | '));
  cancelar = () => new Response('error', { status: 500 });
  const f = await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref: b.data.reference, reason: 'Solicitud ARCO de cancelación' } });
  assert.ok(f.data.pendientes.includes(`Cancela a mano la reserva de Cal.com del folio ${b.data.reference} (la cancelación automática falló) y después bórrala allá: conserva nombre y correo.`), f.data.pendientes.join(' | '));
  const bitacora = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'supresión de datos' ORDER BY id").all().map((x) => x.detail);
  assert.match(bitacora[0], /reserva de Cal\.com cancelada · Falta: .*bórrala allá/);
  assert.match(bitacora[1], /Cal\.com pendiente · Falta: .*Cancela a mano/);
});

test('bandeja: el titular vuelve a pedir la supresión al Panel después de quitar allá el vínculo', async () => {
  await addAdmin();
  await addAdmin('equipo@example.com', undefined, 'equipo');
  const t = await adminLogin();
  const e = await adminLogin('equipo@example.com');
  let respuesta = () => Response.json({ status: 'suprimido', registros: 1, conservados: 1 });
  conectarPanel((url) => (url === PANEL_SUPRIMIR_URL ? respuesta() : Response.json({ status: 'creado' }, { status: 201 })));
  const ctx = makeCtx();
  const ref = guardarMensaje({}, ctx).data.reference;
  const vigente = guardarMensaje({ email: 'otra@example.org' }, ctx).data.reference;
  await ctx.settle();
  const repedir = (cookie, r = ref, type = 'contact') => adm('/api/admin/item/panel-supresion', cookie, { method: 'POST', body: { type, ref: r } });
  assert.equal((await adm('/api/admin/item/suppress', t.cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } })).data.panel.conservados, 1);
  const manual = () => env.DB._db.prepare('SELECT pendiente_manual FROM contact_messages WHERE reference = ?').get(ref).pendiente_manual;
  assert.ok(manual().includes(tareaConservados(1, ref)));
  // Sólo el titular, sólo un folio suprimido por ARCO que llegó al Panel y con la supresión ya confirmada.
  assert.equal((await repedir(e.cookie)).res.status, 403);
  assert.equal((await repedir(t.cookie, vigente)).res.status, 409);
  assert.equal((await repedir(t.cookie, 'FOLIO-20990101-ZZZZ')).res.status, 404);
  assert.equal((await repedir(t.cookie, ref, 'otro')).res.status, 400);
  // El equipo quitó allá el vínculo: el Panel suprime el registro y la tarea de los conservados se quita sola.
  respuesta = () => Response.json({ status: 'suprimido', registros: 2, conservados: 0 });
  const r = await repedir(t.cookie);
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.data.panel, { supresion: 'hecho', registros: 2, conservados: 0 });
  assert.deepEqual(r.data.pendientes, []);
  assert.ok(!manual().includes('no se suprimi'), manual());
  const bitacora = env.DB._db.prepare("SELECT user_id, detail FROM admin_audit WHERE action = 'Panel de MILLA' AND reference = ? ORDER BY id").all(ref).map((x) => ({ ...x }));
  assert.deepEqual(bitacora.slice(-2), [
    { user_id: idDe('titular@example.com'), detail: 'Supresión pedida otra vez al Panel desde la bandeja.' },
    { user_id: null, detail: 'Datos suprimidos también en el Panel de MILLA (2 registros).' },
  ]);
  // Si el Panel no responde, queda pendiente para el cron y no se puede pedir otra vez mientras tanto.
  respuesta = () => Response.json({ status: 'apagado' }, { status: 503 });
  const f = await repedir(t.cookie);
  assert.equal(f.data.panel.supresion, 'error:503');
  assert.ok(f.data.pendientes.some((x) => /todavía no confirma la supresión/.test(x)));
  assert.equal((await repedir(t.cookie)).res.status, 409);
  // Un folio suprimido por plazo no se propaga al Panel.
  env.DB._db.prepare("UPDATE contact_messages SET supresion_tipo = 'plazo', panel_supresion = 'hecho' WHERE reference = ?").run(ref);
  assert.equal((await repedir(t.cookie)).res.status, 409);
});

// ---------- Revisión de la tercera ronda integrada ----------
const papelera = (ref) => `bórralo allá con el motivo «Bloqueo ${ref}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos»`;

test('supresión ARCO: una cancelación que llega después de la supresión por plazo también se pide al Panel', async () => {
  await addAdmin();
  await addAdmin('equipo@example.com', undefined, 'equipo');
  const panel = conectarPanel();
  const [llego, rechazado, nunca] = ['FOLIO-20251101-ARC2', 'FOLIO-20251101-ARC3', 'FOLIO-20251101-ARC4'];
  insertarBuzon(llego, { panelStatus: 'entregado' });
  insertarBuzon(rechazado, { panelStatus: 'rechazado:400' });
  insertarBuzon(nunca);
  panel.creados.set(llego, 2);
  await cleanup(env, new Date('2027-12-22T12:00:00.000Z'));
  const t = await adminLogin();
  const e = await adminLogin('equipo@example.com');
  const fila = (ref) => ({ ...env.DB._db.prepare('SELECT supresion_tipo, panel_supresion, pendiente_manual FROM contact_messages WHERE reference = ?').get(ref) });
  const correos = (ref) => `Si recibiste correos con el folio ${ref}, bórralos del buzón de la firma.`;
  assert.equal(fila(llego).supresion_tipo, 'plazo');
  assert.equal(supresiones(panel).length, 0, 'el plazo no se propaga al Panel');
  // «Pedir otra vez al Panel» no sirve en un folio suprimido por plazo, pero dice qué hacer.
  const repedido = await adm('/api/admin/item/panel-supresion', t.cookie, { method: 'POST', body: { type: 'contact', ref: llego } });
  assert.equal(repedido.res.status, 409);
  assert.match(repedido.data.message, /plazo de conservación.*«Registrar cancelación ARCO»/);
  const suprimir = (cookie, ref) => adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO del 22/12 enviada desde persona@example.com' } });
  assert.equal((await suprimir(e.cookie, llego)).res.status, 403);
  // La persona pide la cancelación 12 meses después: el Panel recibe la supresión de lo que el sitio creó allá.
  const r = await suprimir(t.cookie, llego);
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.data.panel, { supresion: 'hecho', registros: 2, conservados: 0 });
  assert.equal(supresiones(panel).length, 1);
  assert.ok(supresiones(panel)[0].valida);
  assert.equal(panel.creados.get(llego), 0, 'el Panel ya no tiene los datos');
  assert.deepEqual([fila(llego).supresion_tipo, fila(llego).panel_supresion], ['arco', 'hecho']);
  // La revisión del plazo («revisa si todavía es necesario») se cambia por la de una cancelación.
  const tareas = [correos(llego), `La supresión en el Panel de MILLA sólo alcanza lo que el sitio creó desde el folio ${llego}: revisa allá lo que el equipo haya registrado aparte con los datos de esta persona (asuntos, tareas, notas o documentos) y, si no hay motivo para conservarlo, ${papelera(llego)}. Eso alcanza registros completos: un documento o un dato dentro de un registro que se conserva no se puede quitar desde la pantalla del Panel; pídeselo a quien le da mantenimiento.`];
  assert.deepEqual(fila(llego).pendiente_manual.split('\n'), tareas);
  assert.deepEqual(r.data.pendientes, tareas);
  const bitacora = () => env.DB._db.prepare('SELECT user_id, action, detail FROM admin_audit WHERE reference = ? ORDER BY id').all(llego).map((x) => ({ ...x }));
  const arco = bitacora().filter((b) => b.action === 'cancelación ARCO');
  assert.equal(arco.length, 1);
  assert.equal(arco[0].user_id, idDe('titular@example.com'));
  assert.equal(arco[0].detail, `Solicitud ARCO del 22/12 enviada desde [dato omitido] · los datos del sitio ya se habían suprimido por plazo de conservación · supresión pedida al Panel de MILLA · Falta: ${tareas.join(' ')}`);
  assert.deepEqual(bitacora().at(-1), { user_id: null, action: 'Panel de MILLA', detail: 'Datos suprimidos también en el Panel de MILLA (2 registros).' });
  // Repetirla (doble clic u otra pestaña) no vuelve a registrar nada.
  assert.equal((await suprimir(t.cookie, llego)).res.status, 200);
  assert.equal(bitacora().filter((b) => b.action === 'cancelación ARCO').length, 1);
  assert.equal(supresiones(panel).length, 1);
  // El Panel había rechazado el folio: no se le pide nada, y la tarea es la de lo registrado a mano.
  const rr = await suprimir(t.cookie, rechazado);
  assert.equal(rr.data.panel.supresion, null);
  assert.deepEqual(fila(rechazado).pendiente_manual.split('\n'), [correos(rechazado), `El Panel de MILLA no aceptó el folio ${rechazado} y la bandeja pidió registrarlo a mano: si se registró, ${papelera(rechazado)}.`]);
  // Nunca llegó al Panel: sólo queda registrada la cancelación.
  const rn = await suprimir(t.cookie, nunca);
  assert.equal(rn.data.panel.supresion, null);
  assert.deepEqual(fila(nunca), { supresion_tipo: 'arco', panel_supresion: null, pendiente_manual: correos(nunca) });
  assert.doesNotMatch(env.DB._db.prepare("SELECT detail FROM admin_audit WHERE action = 'cancelación ARCO' AND reference = ?").get(nunca).detail, /Panel/);
  assert.equal(supresiones(panel).length, 1);
});

test('bandeja: «Pedir otra vez al Panel» dice por qué no se puede, sin prometer un reintento que no ocurre', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const insert = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, category, matter, name, email, phone, message,
    related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status, suppressed_at, supresion_tipo, panel_supresion, panel_supresion_at)
    VALUES (?, '2026-01-02T10:00:00.000Z', 'Consulta inicial', 'Fiscal', 'Datos suprimidos', '', '', '', '', 1, 1, '', '', 'archivado', ?,
    '2026-01-02T11:00:00.000Z', 'arco', ?, ?)`);
  const casos = {
    'FOLIO-20260102-VUEL': ['entregado', 'pendiente', new Date().toISOString()],
    'FOLIO-20260102-VIEJ': ['entregado', 'pendiente', '2026-01-02T11:00:00.000Z'],
    'FOLIO-20260102-CONF': ['entregado', 'error:sin_configurar', '2026-01-02T11:00:00.000Z'],
    'FOLIO-20260102-APAG': ['entregado', 'error:503', '2026-01-02T11:00:00.000Z'],
    'FOLIO-20260102-RECH': ['rechazado:400', null, null],
    'FOLIO-20260102-NUNC': [null, null, null],
  };
  for (const [ref, v] of Object.entries(casos)) insert.run(ref, ...v);
  const msg = async (ref) => {
    const r = await adm('/api/admin/item/panel-supresion', cookie, { method: 'POST', body: { type: 'contact', ref } });
    assert.equal(r.res.status, 409, ref);
    return r.data.message;
  };
  // Otra pestaña la está pidiendo: se resuelve en segundos, no «cada hora».
  const vuelo = await msg('FOLIO-20260102-VUEL');
  assert.match(vuelo, /en este momento: vuelve a abrir el folio en unos segundos/);
  assert.doesNotMatch(vuelo, /cada hora/);
  assert.match(await msg('FOLIO-20260102-VIEJ'), /\(todavía no responde\)\. El sistema la reintenta cada hora/);
  // Sin la conexión configurada, el cron no la reintenta.
  const conf = await msg('FOLIO-20260102-CONF');
  assert.match(conf, /la conexión con el Panel no está configurada en el sitio\)\. El sistema la pedirá cada hora en cuanto la conexión quede configurada/);
  assert.doesNotMatch(conf, /El sistema la reintenta cada hora/);
  assert.match(await msg('FOLIO-20260102-APAG'), /el Panel tiene apagada la conexión con el sitio\)\. El sistema la reintenta cada hora/);
  // Un folio rechazado que la bandeja pidió registrar a mano no se da por «nada que suprimir».
  const rech = await msg('FOLIO-20260102-RECH');
  assert.equal(rech, `El Panel de MILLA no aceptó este folio, así que el sitio no tiene nada que pedirle: si se registró a mano allá, ${papelera("FOLIO-20260102-RECH")}.`);
  assert.equal(await msg('FOLIO-20260102-NUNC'), 'Este folio no llegó al Panel de MILLA: allá no hay nada que suprimir.');
});

test('bandeja: el resumen cuenta los folios abiertos que están en el Panel y llevan 12 meses sin actividad, sin suprimirlos', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-12-22T12:00:00.000Z') });
  await addAdmin();
  await addAdmin('equipo@example.com', undefined, 'equipo');
  insertarBuzon('FOLIO-20251101-VIEA', { status: 'nuevo', panelStatus: 'entregado', updatedAt: null });
  insertarBuzon('FOLIO-20251101-VIEB', { status: 'en_revision', panelStatus: 'rechazado:400' });
  insertarBuzon('FOLIO-20251101-VIEC', { status: 'nuevo', panelStatus: 'error:500' });
  insertarBuzon('FOLIO-20251101-NOLL', { status: 'nuevo', panelStatus: 'error:503' });
  insertarBuzon('FOLIO-20251101-OMIT', { status: 'nuevo', panelStatus: 'omitido:anterior' });
  insertarBuzon('FOLIO-20251101-RECI', { status: 'nuevo', panelStatus: 'entregado', updatedAt: '2027-06-01T00:00:00.000Z' });
  insertarBuzon('FOLIO-20251101-CERR', { status: 'respondido', panelStatus: 'entregado' });
  insertarBuzon('FOLIO-20251101-NOTA', { status: 'nuevo', panelStatus: 'entregado' });
  env.DB._db.prepare("INSERT INTO admin_notes (item_type, reference, user_id, created_at, body) VALUES ('contact', 'FOLIO-20251101-NOTA', ?, '2027-06-01T10:00:00.000Z', 'Nota ficticia')")
    .run(idDe('titular@example.com'));
  env.DB._db.prepare(`INSERT INTO advisory_requests (reference, created_at, updated_at, recipient, topic, requested_date, requested_time,
    name, email, phone, context, related_parties, third_party_declared, privacy_accepted, source, ip_hash, status, panel_status)
    VALUES ('CITA-20251101-VIED', '2025-11-01T00:00:00.000Z', '2025-11-01T00:00:00.000Z', 'erika', 'Fiscal', '2025-11-10', '09:00', 'Persona Ficticia',
    'persona@example.com', '', 'Síntesis ficticia.', '', 1, 1, 'Directo', '', 'confirmed', 'entregado')`).run();
  const { cookie } = await adminLogin();
  const equipo = await adminLogin('equipo@example.com');
  const esperados = ['CITA-20251101-VIED', 'FOLIO-20251101-VIEA', 'FOLIO-20251101-VIEB', 'FOLIO-20251101-VIEC'];
  assert.equal((await adm('/api/admin/summary', cookie)).data.revision, 4);
  const lista = (await adm('/api/admin/revision', equipo.cookie)).data;
  assert.equal(lista.meses, 12);
  assert.deepEqual(lista.items.map((i) => i.reference).sort(), esperados);
  assert.ok(lista.items.every((i) => Object.keys(i).sort().join() === 'reference,status,type,ultima'), 'sin datos personales');
  // No se suprimen: un folio abierto sigue en atención hasta que alguien lo cierre.
  await cleanup(env, new Date());
  for (const ref of esperados) {
    const tabla = ref.startsWith('CITA') ? 'advisory_requests' : 'contact_messages';
    assert.equal(env.DB._db.prepare(`SELECT name FROM ${tabla} WHERE reference = ?`).get(ref).name, 'Persona Ficticia', ref);
  }
  // Cerrarlo es actividad: sale de la revisión (y el plazo lo suprimirá 12 meses después).
  assert.equal((await adm('/api/admin/item/status', cookie, { method: 'POST', body: { type: 'contact', ref: 'FOLIO-20251101-VIEA', status: 'archivado' } })).res.status, 200);
  assert.equal((await adm('/api/admin/summary', cookie)).data.revision, 3);
});

test('bandeja: abre en «Citas» y sólo enseña «Mensajes» si queda alguno guardado o se abre uno desde los pendientes', async () => {
  const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
  const html = leer('../public/bandeja.html');
  const pestanas = [...html.matchAll(/<button[^>]*data-tab="(\w+)"[^>]*>/g)].map((m) => [m[1], /aria-selected="true"/.test(m[0]), / hidden>/.test(m[0])]);
  assert.deepEqual(pestanas, [['advisory', true, false], ['contact', false, true]]);
  assert.match(html, /role="tabpanel" aria-labelledby="tab-advisory"/);
  assert.doesNotMatch(html, /Buzón Jurídico/);
  const js = leer('../public/assets/bandeja.js');
  assert.match(js, /const state = \{ user: null, type: 'advisory',/);
  // La regla de refresh() y el cambio de pestaña, tal como están en el archivo, sobre una página de mentira.
  const regla = js.match(/\$\('\[data-tab="contact"\]'\)\.hidden = (type [^\n]+);\n/)[1];
  const oculta = new Function('type', 'sum', `return ${regla};`);
  const nodo = (id) => ({ id, hidden: false, attrs: {}, texto: '', setAttribute(k, v) { this.attrs[k] = v; }, replaceChildren(x) { this.texto = x?.text ?? ''; } });
  const nodos = { '[data-tab="contact"]': nodo('tab-contact'), '[data-tab="advisory"]': nodo('tab-advisory'), '[data-list]': nodo('panel-list'), '[data-detail]': nodo(''), '[data-app-msg]': nodo('') };
  nodos['[data-tab="contact"]'].hidden = true;
  const state = { type: 'advisory', status: 'pending', current: 'CITA-X', detailSeq: 0 };
  const cambios = js.slice(js.indexOf('  function markTab('), js.indexOf('  function fillStatusFilter('));
  const salir = js.slice(js.indexOf('  function clearSession('), js.indexOf('  function showLogin('));
  let listas = 0;
  const otro = new Proxy({}, { get: (_, k) => (k === 'reset' || k === 'replaceChildren' || k === 'removeAttribute' ? () => {} : undefined), set: () => true });
  nodos['[data-list]'].removeAttribute = () => {};
  const { selectTab, clearSession } = new Function('$', 'el', 'document', 'state', 'fillStatusFilter', 'refresh', `${cambios}\n${salir}\nreturn { selectTab, clearSession };`)(
    (s) => nodos[s] || otro, (_, attrs) => attrs, { querySelectorAll: (s) => (s === '[data-tab]' ? [nodos['[data-tab="contact"]'], nodos['[data-tab="advisory"]']] : []) },
    state, () => {}, () => { listas++; });
  selectTab('contact'); // «Abrir folio» de un mensaje
  assert.equal(listas, 1, 'pide la lista de esa pestaña');
  assert.deepEqual([state.type, state.status, state.current], ['contact', '', null]);
  assert.equal(nodos['[data-tab="contact"]'].hidden, false);
  assert.deepEqual(['contact', 'advisory'].map((t) => nodos[`[data-tab="${t}"]`].attrs['aria-selected']), ['true', 'false']);
  assert.equal(nodos['[data-list]'].attrs['aria-labelledby'], 'tab-contact');
  assert.equal(nodos['[data-detail]'].texto, 'Elige un mensaje para ver el detalle.');
  clearSession(); // salir, o la sesión que termina
  assert.equal(state.type, 'advisory');
  assert.equal(nodos['[data-tab="contact"]'].hidden, true, 'quien entra después no ve «Mensajes» hasta saber si hay');
  assert.deepEqual(['contact', 'advisory'].map((t) => nodos[`[data-tab="${t}"]`].attrs['aria-selected']), ['false', 'true']);
  assert.equal(nodos['[data-list]'].attrs['aria-labelledby'], 'tab-advisory');
  // Con lo que responde el servidor de verdad: sin mensajes, con uno cerrado y con la pestaña abierta.
  await addAdmin();
  const { cookie } = await adminLogin();
  const resumen = async () => (await adm('/api/admin/summary', cookie)).data;
  assert.equal(oculta('advisory', await resumen()), true, 'sin mensajes no se ve');
  assert.equal(oculta('contact', await resumen()), false, 'la pestaña abierta no se esconde');
  insertarBuzon('FOLIO-20251101-CERR', { status: 'archivado' });
  assert.equal(oculta('advisory', await resumen()), false, 'un mensaje archivado también cuenta');
});

// Funciones de texto de la bandeja (public/assets/bandeja.js), sin navegador: las declaraciones puras van de STATUS a
// api(), más manualLines. Se cortan por nombre, no por número de línea.
const bandejaPura = () => {
  const src = readFileSync(new URL('../public/assets/bandeja.js', import.meta.url), 'utf8');
  const desde = src.indexOf('\n  const STATUS = {');
  const hasta = src.indexOf('\n  async function api(');
  const manual = /^  const manualLines = .*$/m.exec(src)[0];
  assert.ok(desde > 0 && hasta > desde);
  return new Function(`${src.slice(desde, hasta)}\n${manual}\nreturn { panelText, panelSupText, correoText, confirmRepedir, textoRepedido, bloqueoText };`)();
};

test('bandeja (textos): un folio rechazado y suprimido por plazo se revisa en el Panel; por ARCO se suprime allá', () => {
  const { panelText, panelSupText } = bandejaPura();
  const base = { panel_status: 'rechazado:400', suppressed_at: '2027-12-22T12:00:00.000Z', panel_supresion: null };
  const plazo = panelText({ ...base, supresion_tipo: 'plazo' }, 'contact');
  assert.equal(plazo, 'El Panel no lo aceptó (error 400). Si se registró a mano, revisa allá si todavía es necesario: quedó como tarea a mano');
  assert.doesNotMatch(plazo, /bórralo|suprímelo/);
  assert.equal(panelText({ ...base, supresion_tipo: 'arco' }, 'contact'),
    'El Panel no lo aceptó (error 400). Si se registró a mano, bórralo allá con el motivo «Bloqueo» y este folio');
  // Sin suprimir: registrarlo a mano con el folio en las notas, que es lo único que queda para encontrarlo después.
  assert.match(panelText({ panel_status: 'rechazado:413', status: 'nuevo' }, 'contact'), /regístralo a mano allá, con el folio en las notas/);
  // «Supresión en el Panel» explica el plazo también para un folio rechazado, igual que para uno que llegó.
  const PLAZO = 'No se pidió: la supresión por plazo de conservación no toca el Panel; quedó como tarea a mano revisar si lo de allá sigue siendo necesario';
  assert.equal(panelSupText({ ...base, supresion_tipo: 'plazo' }, []), PLAZO);
  assert.equal(panelSupText({ ...base, panel_status: 'entregado', supresion_tipo: 'plazo' }, []), PLAZO);
  assert.equal(panelSupText({ ...base, panel_status: null, supresion_tipo: 'plazo' }, []), '');
});

test('bandeja (textos): el acuse reservado no afirma que no se mandó y el omitido dice por qué', () => {
  const { correoText } = bandejaPura();
  const reservado = correoText({ email_status: 'acuse:reservado' });
  assert.doesNotMatch(reservado, /no se mandó/);
  assert.equal(reservado, 'Aviso a la firma: sin registro (si el folio tiene más de unos minutos, revisa si el aviso llegó al buzón de la firma) · Acuse a la persona: enviándose; si sigue así después de unos minutos, no se confirmó el envío y pudo salir o no (revísalo en Resend), y este correo no recibirá otro acuse en 24 horas');
  assert.equal(correoText({ email_status: 'firma:sent;acuse:omitido' }),
    'Aviso a la firma: enviado · Acuse a la persona: no se envió: en las últimas 24 horas ya se envió o se intentó enviar uno a este correo');
});

test('bandeja (textos): «Pedir otra vez al Panel» advierte de la papelera y los documentos, y no promete reintentos', () => {
  const { confirmRepedir, textoRepedido } = bandejaPura();
  const normal = confirmRepedir(false);
  assert.match(normal, /Lo que esté en la papelera del Panel ya no cuenta como vínculo/);
  assert.match(normal, /ligados a otros registros ni tengan documentos\./);
  assert.match(normal, /quedan bloqueados 5 años en su papelera; los demás se vacían y no se puede deshacer\. Lo que ya está bloqueado no se toca\./);
  assert.doesNotMatch(normal, /atendida/);
  assert.ok(normal.endsWith('¿Continuar?'));
  // Si la revisión ya se marcó como atendida (por ejemplo, para conservarlos), lo advierte antes de seguir.
  assert.match(confirmRepedir(true), /ya se marcó como atendida.*Sigue sólo si esa decisión cambió\.\n\n¿Continuar\?$/s);
  // Sin confirmación del Panel, el motivo llega en los pendientes del servidor: el mensaje propio no promete nada.
  for (const supresion of ['pendiente', 'error:tiempo', 'error:sin_configurar']) {
    assert.equal(textoRepedido({ panel: { supresion, conservados: null } }), 'Supresión pedida.');
  }
  assert.equal(textoRepedido({ panel: { supresion: 'hecho', conservados: 0 } }), 'Supresión pedida. El Panel ya no conserva registros de este folio.');
  assert.equal(textoRepedido({ panel: { supresion: 'hecho', conservados: 0, bloqueados: 1 } }), 'Supresión pedida. En la papelera del Panel queda 1 registro bloqueado; allá dice hasta cuándo.');
  assert.equal(textoRepedido({ panel: { supresion: 'hecho', conservados: 1 } }), 'Supresión pedida. El Panel todavía conserva 1 registro porque sigue ligado a otros o tiene documentos.');
});

// ---------- Auditoría de cumplimiento (25-dic-2026) ----------
test('aviso: la versión que se guarda es la publicada en /aviso-de-privacidad', () => {
  const aviso = readFileSync(new URL('../public/aviso-de-privacidad.html', import.meta.url), 'utf8');
  assert.match(aviso, new RegExp(`Versión ${AVISO_VERSION.replace('.', '\\.')} ·`));
});

test('turnstile: con la clave pública publicada y sin secreto, la solicitud se rechaza y queda en registros', async (t) => {
  env.TURNSTILE_SITE_KEY = '0x4AAA';
  const errores = t.mock.method(console, 'error', () => {});
  const r = await call('/api/advisory', { method: 'POST', body: advisory() });
  assert.equal(r.res.status, 503);
  assert.ok(errores.mock.calls.some((c) => c.arguments[0] === 'turnstile_config'), 'el error queda en los registros (Issues)');
  assert.equal(env.DB._db.prepare('SELECT COUNT(*) n FROM advisory_requests').get().n, 0);
});

test('HEAD: la API pública y las páginas responden sin cuerpo', async () => {
  const head = (path) => worker.fetch(new Request(ORIGIN + path, { method: 'HEAD', headers: { origin: ORIGIN } }), env);
  let res = await head('/api/config');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
  const { min } = bookingWindow();
  res = await head(`/api/advisory?recipient=erika&start=${min}&end=${min}`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
  res = await head('/');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
  const put = await call('/api/advisory', { method: 'PUT', body: {} });
  assert.equal(put.res.status, 405);
  assert.equal(put.res.headers.get('allow'), 'GET, HEAD, POST');
});

test('redirecciones: http pasa a https y las URL duplicadas usan 301', async () => {
  let res = await worker.fetch(new Request('http://millabogados.mx/servicios/fiscal?x=1'), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://millabogados.mx/servicios/fiscal?x=1');
  res = await worker.fetch(new Request('http://localhost:8787/'), env);
  assert.equal(res.status, 200, 'wrangler dev sigue en http');
  env.ASSETS = { fetch: async () => new Response(null, { status: 307, headers: { location: '/servicios/fiscal' } }) };
  res = await worker.fetch(new Request(ORIGIN + '/servicios/fiscal.html'), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://millabogados.mx/servicios/fiscal');
  assert.ok(res.headers.get('strict-transport-security'));
  env.ASSETS = { fetch: async () => new Response(null, { status: 307, headers: { location: 'https://otro.example/' } }) };
  res = await worker.fetch(new Request(ORIGIN + '/x.html'), env);
  assert.equal(res.status, 307, 'no convierte redirecciones a otro dominio');
});

test('el módulo principal sólo exporta funciones u objetos: con un texto o un número, workerd no arranca', () => {
  for (const [nombre, valor] of Object.entries(moduloPrincipal)) {
    assert.ok(typeof valor === 'function' || (typeof valor === 'object' && valor !== null), `«${nombre}» no puede exportarse desde src/worker.js`);
  }
});

test('archivos dentro del Worker (publicación desde la nube): direcciones limpias, 404 propia, versión guardada y nada más', async () => {
  const a = (datos, tipo = 'text/html') => ({ datos, tipo, etag: `v-${datos}` });
  const { fetch: servir } = crearEstaticos({ '/index.html': a('inicio'), '/404.html': a('no está'), '/aviso.html': a('aviso'), '/s/fiscal.html': a('fiscal'), '/a.js': a('js', 'text/javascript') });
  const pide = (ruta, init) => servir(`https://milla.prueba${ruta}`, init);
  for (const [ruta, texto] of [['/', 'inicio'], ['/aviso', 'aviso'], ['/s/fiscal', 'fiscal'], ['/a.js?v=1', 'js']]) {
    const r = await pide(ruta);
    assert.equal(r.status, 200, ruta);
    assert.equal(await r.text(), texto);
  }
  for (const [ruta, a2] of [['/index.html', '/'], ['/aviso.html?x=1', '/aviso?x=1'], ['/aviso/', '/aviso'], ['//aviso', '/aviso'], ['/s%2Ffiscal', '/s/fiscal']]) {
    const r = await pide(ruta);
    assert.equal(r.status, 307, ruta);
    assert.equal(r.headers.get('location'), a2, ruta);
  }
  for (const ruta of ['/no', '/__proto__', '/constructor', '/toString', '/a.js/', '/A.JS']) {
    const r = await pide(ruta);
    assert.equal(r.status, 404, ruta);
    assert.equal(await r.text(), 'no está');
  }
  assert.equal((await pide('/aviso', { headers: { 'if-none-match': 'W/"v-aviso"' } })).status, 304);
  assert.equal((await pide('/aviso', { headers: { 'if-none-match': '"otra"' } })).status, 200);
  assert.equal((await pide('/aviso', { method: 'POST' })).status, 405);
  assert.equal(await (await pide('/aviso', { method: 'HEAD' })).text(), '');
});

// ---------- Bloqueo de los datos cancelados antes de borrarlos (LFPDPPP, arts. 2-III, 10 y 24) ----------
const bloqueados = () => env.DB._db.prepare('SELECT * FROM datos_bloqueados ORDER BY reference').all();

test('bloqueo: al suprimir, los datos se retiran del folio, quedan guardados aparte 5 años y ninguna ruta los devuelve', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const { reference: ref } = guardarMensaje().data;
  const antes = env.DB._db.prepare('SELECT * FROM contact_messages WHERE reference = ?').get(ref);
  await adm('/api/admin/item/note', cookie, { method: 'POST', body: { type: 'contact', ref, text: 'Nota con «comillas» y acentos.' } });
  assert.equal((await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie)).data.bloqueo, null, 'un folio vigente no está bloqueado');
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  const [b] = bloqueados();
  assert.deepEqual([b.item_type, b.reference, b.motivo, b.vence_at], ['contact', ref, 'arco', finBloqueo(b.bloqueado_at)]);
  const datos = JSON.parse(b.datos);
  for (const k of ['name', 'email', 'phone', 'message', 'related_parties', 'source']) assert.equal(datos[k], antes[k], k);
  assert.deepEqual(datos.notas.map((n) => n.body), ['Nota con «comillas» y acentos.']);
  assert.ok(!('ip_hash' in datos), 'la huella de conexión no se conserva');
  const ficha = await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie);
  assert.deepEqual(ficha.data.bloqueo, { hasta: b.vence_at, vacio: false });
  for (const ruta of [`/api/admin/item?type=contact&ref=${ref}`, '/api/admin/items?type=contact', '/api/admin/summary', '/api/admin/manual']) {
    const r = await adm(ruta, cookie);
    assert.equal(r.res.status, 200, ruta);
    assert.ok(!/Persona Ficticia|persona@example\.com|comillas/.test(JSON.stringify(r.data)), ruta);
  }
  assert.equal((await buscar(cookie, 'Persona')).data.items.length, 0, 'lo suprimido no se encuentra');
  // Repetir la supresión no toca lo bloqueado ni alarga el plazo.
  await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } });
  assert.deepEqual(bloqueados(), [b]);
});

test('bloqueo: al vencer se borra solo, queda la constancia y se recuerda lo que siga en la papelera del Panel', async () => {
  const D = (ref, tipo, vence) => env.DB._db.prepare("INSERT INTO datos_bloqueados (item_type, reference, motivo, bloqueado_at, vence_at, datos) VALUES (?, ?, 'arco', '2026-12-26T10:00:00.000Z', ?, '{}')").run(tipo, ref, vence);
  const vence = finBloqueo('2026-12-26T10:00:00.000Z');
  assert.equal(vence, '2031-12-26T10:00:00.000Z');
  assert.equal(BLOQUEO_MESES, 60);
  const fila = env.DB._db.prepare(`INSERT INTO contact_messages (reference, created_at, updated_at, category, name, email, message, ip_hash, status, panel_status, suppressed_at, supresion_tipo, pendiente_manual)
    VALUES (?, '2026-12-01', '2026-12-26T10:00:00.000Z', 'Consulta inicial', 'Datos suprimidos', '', '', '', 'archivado', ?, '2026-12-26T10:00:00.000Z', 'arco', ?)`);
  fila.run('FOLIO-20261201-PANE', 'entregado', null);
  fila.run('FOLIO-20261201-SOLO', null, null);
  fila.run('FOLIO-20261201-DESP', 'entregado', null);
  D('FOLIO-20261201-PANE', 'contact', vence); D('FOLIO-20261201-SOLO', 'contact', vence); D('FOLIO-20261201-DESP', 'contact', '2031-12-27T10:00:00.000Z');
  await cleanup(env, new Date('2031-12-26T09:59:59.999Z'));
  assert.equal(bloqueados().length, 3, 'un instante antes siguen bloqueados');
  await cleanup(env, new Date(vence));
  assert.deepEqual(bloqueados().map((x) => x.reference), ['FOLIO-20261201-DESP']);
  const fin = env.DB._db.prepare("SELECT reference, user_id, at FROM admin_audit WHERE action = 'fin del bloqueo' ORDER BY reference").all().map((x) => ({ ...x }));
  assert.deepEqual(fin, [{ reference: 'FOLIO-20261201-PANE', user_id: null, at: vence }, { reference: 'FOLIO-20261201-SOLO', user_id: null, at: vence }]);
  const tarea = (ref) => env.DB._db.prepare('SELECT pendiente_manual AS p FROM contact_messages WHERE reference = ?').get(ref).p;
  assert.match(tarea('FOLIO-20261201-PANE'), /^Terminó el bloqueo de este folio\. .*«Bloqueo FOLIO-20261201-PANE»/);
  assert.equal(tarea('FOLIO-20261201-SOLO'), null, 'si nunca llegó al Panel, no hay nada que recordar');
  assert.equal(tarea('FOLIO-20261201-DESP'), null);
  await cleanup(env, new Date('2031-12-26T11:00:00.000Z'));
  assert.equal(env.DB._db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'fin del bloqueo'").get().n, 2, 'no se repite');
});

test('bloqueo: el plazo de conservación también bloquea, y una cancelación ARCO posterior de un folio que nunca llegó al Panel no lo alarga', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  env.DB._db.prepare(`INSERT INTO advisory_requests (reference, created_at, updated_at, recipient, topic, requested_date, requested_time, name, email, phone, context, related_parties, ip_hash, status, cal_booking_uid)
    VALUES ('CITA-20250101-PLAZ', '2025-01-01', '2025-01-02T00:00:00.000Z', 'erika', 'Fiscal', '2025-01-10', '09:00', 'Persona Ficticia', 'persona@example.com', '', 'Síntesis ficticia.', '', '', 'completed', 'bk_9')`).run();
  await cleanup(env, new Date('2026-12-25T12:00:00.000Z'));
  const [b] = bloqueados();
  assert.deepEqual([b.item_type, b.motivo, b.bloqueado_at, b.vence_at], ['advisory', 'plazo', '2026-12-25T12:00:00.000Z', '2031-12-25T12:00:00.000Z']);
  const datos = JSON.parse(b.datos);
  assert.deepEqual([datos.name, datos.context, datos.cal_booking_uid, datos.notas], ['Persona Ficticia', 'Síntesis ficticia.', 'bk_9', []]);
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'advisory', ref: b.reference, reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  assert.deepEqual(bloqueados(), [b]);
});

test('bloqueo (textos): la ficha dice hasta cuándo o cuándo terminó, y el Aviso dice el mismo plazo', () => {
  const { bloqueoText } = bandejaPura();
  assert.match(bloqueoText({ hasta: '2031-12-26T10:00:00.000Z' }, [], 'arco'), /^Hasta el 26 de diciembre de 2031\. .*dile esta fecha\.$/);
  assert.doesNotMatch(bloqueoText({ hasta: '2031-12-26T10:00:00.000Z' }, [], 'plazo'), /dile esta fecha/, 'por plazo nadie pidió nada: no hay respuesta que dar');
  assert.equal(bloqueoText(null, []), '');
  assert.equal(bloqueoText(null, [{ action: 'fin del bloqueo', at: '2031-12-26T18:00:00.000Z', detail: 'Terminó el bloqueo: los datos se borraron en definitiva.' }]), 'Terminó: los datos se borraron en definitiva el 26 de diciembre de 2031');
  const aviso = readFileSync(new URL('../public/aviso-de-privacidad.html', import.meta.url), 'utf8');
  assert.ok(aviso.includes(`Versión ${AVISO_VERSION} `));
  assert.ok(aviso.includes(`durante ${BLOQUEO_MESES / 12} años`));
});

test('bloqueo: si la cancelación llega después del plazo, el bloqueo cuenta desde ese día aquí y en el Panel', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const enviados = [];
  conectarPanel((url, init) => {
    if (url !== PANEL_SUPRIMIR_URL) return Response.json({ status: 'creado' });
    enviados.push(JSON.parse(init.body));
    return Response.json({ status: 'suprimido', registros: 2, bloqueados: 1, conservados: 0 });
  });
  const ref = 'FOLIO-20250101-TARD';
  insertarBuzon(ref, { panelStatus: 'entregado', createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-02T00:00:00.000Z' });
  const plazo = new Date(Date.now() - 58 * 30 * 86400_000);
  await cleanup(env, plazo);
  const [viejo] = bloqueados();
  assert.deepEqual([viejo.motivo, viejo.vence_at], ['plazo', finBloqueo(plazo.toISOString())]);
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  const [b, otra] = bloqueados();
  assert.equal(otra, undefined, 'una fila por folio');
  assert.deepEqual([b.id, b.motivo, b.bloqueado_at, b.datos], [viejo.id, 'arco', viejo.bloqueado_at, viejo.datos], 'la copia sigue ahí');
  assert.ok(b.vence_at > viejo.vence_at);
  assert.deepEqual(enviados.map((x) => x.bloquear), [undefined], 'aquí hay copia: el Panel puede vaciar');
  assert.deepEqual((await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie)).data.bloqueo, { hasta: b.vence_at, vacio: false });
  const { p } = env.DB._db.prepare("SELECT group_concat(detail, ' ') AS p FROM admin_audit WHERE reference = ?").get(ref);
  assert.match(p, /\(2 registros; 1 quedó bloqueado en su papelera\)/);
  const tareas = () => (env.DB._db.prepare('SELECT pendiente_manual AS p FROM contact_messages WHERE reference = ?').get(ref).p || '').split('\n').filter((l) => l.startsWith('Terminó el bloqueo'));
  await cleanup(env, new Date(viejo.vence_at));
  assert.deepEqual([bloqueados().length, tareas().length], [1, 0], 'la fecha que se le dijo a la persona se cumple');
  await cleanup(env, new Date(b.vence_at));
  assert.deepEqual([bloqueados().length, tareas().length], [0, 1]);
});

test('bloqueo: «Pedir otra vez al Panel» vuelve a contar desde ese día, con copia o sin ella, y la ficha dice lo que quedó bloqueado allá', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const enviados = [];
  let respuesta = { status: 'suprimido', registros: 1, conservados: 1 };
  conectarPanel((url, init) => {
    if (url !== PANEL_SUPRIMIR_URL) return Response.json({ status: 'creado' });
    enviados.push(JSON.parse(init.body));
    return Response.json(respuesta);
  });
  const ref = 'FOLIO-20260101-OTRA';
  insertarBuzon(ref, { panelStatus: 'entregado', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' });
  const body = { type: 'contact', ref };
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { ...body, reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  // A la copia le queda un mes cuando por fin se desliga el registro del Panel.
  const pronto = new Date(Date.now() + 30 * 86400_000).toISOString();
  const envejecer = () => env.DB._db.prepare('UPDATE datos_bloqueados SET vence_at = ?').run(pronto);
  envejecer();
  respuesta = { status: 'suprimido', registros: 2, conservados: 0 };
  let r = await adm('/api/admin/item/panel-supresion', cookie, { method: 'POST', body });
  assert.deepEqual([r.res.status, r.data.panel.bloqueados], [200, undefined]);
  let [b] = bloqueados();
  assert.ok(b.vence_at > '2031' && b.datos !== '{}', 'la copia no vence antes que lo que se acaba de vaciar allá');
  assert.deepEqual(enviados.map((x) => x.bloquear), [undefined, undefined]);
  // Y si la copia ya se había borrado: el Panel bloquea, y aquí queda la fecha.
  env.DB._db.prepare('DELETE FROM datos_bloqueados').run();
  env.DB._db.prepare("UPDATE contact_messages SET panel_supresion = 'hecho' WHERE reference = ?").run(ref);
  respuesta = { status: 'suprimido', registros: 2, bloqueados: 1, conservados: 0 };
  r = await adm('/api/admin/item/panel-supresion', cookie, { method: 'POST', body });
  assert.deepEqual([r.data.panel.bloqueados, enviados.at(-1).bloquear], [1, true]);
  [b] = bloqueados();
  assert.deepEqual([b.motivo, b.datos, b.vence_at], ['arco', '{}', finBloqueo(b.bloqueado_at)]);
  const { data } = await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie);
  const { panelSupText } = bandejaPura();
  assert.match(panelSupText(data.item, data.history), /^Borrado también en el Panel; 1 registro quedó bloqueado en su papelera hasta la fecha que marca allá · /);
  // Un 409 no mueve la fecha.
  env.DB._db.prepare("UPDATE contact_messages SET panel_supresion = 'pendiente' WHERE reference = ?").run(ref);
  envejecer();
  assert.equal((await adm('/api/admin/item/panel-supresion', cookie, { method: 'POST', body })).res.status, 409);
  assert.equal(bloqueados()[0].vence_at, pronto);
});

test('bloqueo: si aquí ya se había borrado la copia, el Panel bloquea en lugar de vaciar y la ficha lo dice', async () => {
  await addAdmin();
  const { cookie } = await adminLogin();
  const enviados = [];
  conectarPanel((url, init) => {
    if (url !== PANEL_SUPRIMIR_URL) return Response.json({ status: 'creado' });
    enviados.push(JSON.parse(init.body));
    return Response.json({ status: 'suprimido', registros: 2, bloqueados: 2, conservados: 0 });
  });
  const ref = 'FOLIO-20190101-SINC';
  insertarBuzon(ref, { panelStatus: 'entregado', createdAt: '2018-01-01T00:00:00.000Z', updatedAt: '2018-01-02T00:00:00.000Z' });
  await cleanup(env, new Date(Date.now() - 62 * 31 * 86400_000));
  await cleanup(env, new Date());
  assert.deepEqual(bloqueados(), []);
  assert.equal((await adm('/api/admin/item/suppress', cookie, { method: 'POST', body: { type: 'contact', ref, reason: 'Solicitud ARCO de cancelación' } })).res.status, 200);
  const [b] = bloqueados();
  assert.deepEqual([b.motivo, b.datos], ['arco', '{}']);
  assert.deepEqual(enviados.map((x) => x.bloquear), [true]);
  const { data } = await adm(`/api/admin/item?type=contact&ref=${ref}`, cookie);
  assert.deepEqual(data.bloqueo, { hasta: b.vence_at, vacio: true });
  const { bloqueoText } = bandejaPura();
  assert.match(bloqueoText(data.bloqueo, data.history, 'arco'), /\. Aquí ya no hay datos\. Lo bloqueado en la papelera del Panel .*dile la fecha más tardía de las dos\.$/);
  await cleanup(env, new Date(b.vence_at));
  const fines = env.DB._db.prepare("SELECT detail FROM admin_audit WHERE reference = ? AND action = 'fin del bloqueo' ORDER BY id").all(ref).map((x) => x.detail);
  assert.deepEqual(fines, ['Terminó el bloqueo: los datos se borraron en definitiva.', 'Terminó el bloqueo de lo que quedó en el Panel; aquí ya no había datos.']);
});

test('dominio anterior: su raíz y su www van a la misma ruta del dominio de la firma con un solo 301', async () => {
  const ir = (u) => worker.fetch(new Request(u), env);
  assert.equal((await ir('https://millabogados.com/')).status, 200, 'sin HOSTS_ANTERIORES no se redirige nada');
  env.HOSTS_ANTERIORES = 'millabogados.com, www.millabogados.com';
  for (const origen of ['http://millabogados.com', 'https://millabogados.com', 'http://www.millabogados.com', 'https://www.millabogados.com', 'http://www.millabogados.mx', 'https://www.millabogados.mx']) {
    for (const ruta of ['/', '/servicios/fiscal?utm_source=instagram', '/aviso-de-privacidad', '/sitemap.xml', '/bandeja']) {
      const r = await ir(origen + ruta);
      assert.equal(r.status, 301, origen + ruta);
      assert.equal(r.headers.get('location'), `https://millabogados.mx${ruta}`, origen + ruta);
    }
  }
  assert.equal((await ir('https://millabogados.mx/')).status, 200, 'el dominio de la firma no se redirige a sí mismo');
  assert.equal((await ir('https://millabogados.milla-abogados.workers.dev/')).status, 200);
});

test('dominio: fuera del dominio de la firma nada se indexa y en él sólo la bandeja queda fuera de los buscadores', async () => {
  const robots = async (u) => (await worker.fetch(new Request(u), env)).headers.get('x-robots-tag');
  for (const host of ['millabogados.mx', 'millabogados.com']) {
    env.SITE_HOST = host;
    assert.equal(await robots(`https://${host}/`), null, host);
    assert.equal(await robots(`https://${host}/bandeja`), 'noindex, nofollow', host);
    assert.equal(await robots('https://millabogados.milla-abogados.workers.dev/'), 'noindex, nofollow', host);
  }
});
