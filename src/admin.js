// MILLA ABOGADOS · Bandeja privada: API de /api/admin/*.
// Acceso con correo y contraseña (PBKDF2-SHA256), sesión en cookie HttpOnly, bitácora de cada cambio.

const COOKIE = 'milla_bandeja';
const SESSION_HOURS = 12;
const PBKDF2_ITERATIONS = 100000; // máximo admitido por Workers
// Fallos permitidos por conexión en la ventana. No se bloquea por correo: así nadie puede dejar fuera
// al titular con sólo conocer su dirección; la adivinación automatizada la frena Turnstile en el acceso.
const MAX_FAILS = 8;
const FAIL_WINDOW_MIN = 15;
const own = (map, key) => typeof key === 'string' && Object.hasOwn(map, key);

export const CONTACT_STATUSES = {
  nuevo: 'Nuevo', en_revision: 'En revisión', respondido: 'Respondido', archivado: 'Archivado', spam: 'No deseado',
};
export const ADVISORY_STATUSES = {
  pending: 'Por confirmar', confirmed: 'Confirmada', rejected: 'No confirmada', cancelled: 'Cancelada',
  completed: 'Realizada', no_show: 'No asistió',
};

export class AdminError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const now = () => new Date().toISOString();

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password, stored) {
  const [kind, iter, salt, hash] = String(stored || '').split('$');
  if (kind !== 'pbkdf2' || !iter || !salt || !hash) return false;
  const got = await pbkdf2(password, unb64(salt), Number(iter));
  return sameBytes(got, unb64(hash));
}

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 12) return 'La contraseña debe tener al menos 12 caracteres.';
  if (password.length > 200) return 'La contraseña es demasiado larga.';
  if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(password) || !/\d/.test(password)) return 'Usa letras y al menos un número.';
  return null;
}

const json = (status, data, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});

function readCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}

const cookieHeader = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

async function body(request) {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    throw new AdminError(415, 'Formato no admitido.');
  }
  const text = await request.text();
  if (text.length > 16 * 1024) throw new AdminError(413, 'Solicitud demasiado grande.');
  try { const d = JSON.parse(text); if (d && typeof d === 'object' && !Array.isArray(d)) return d; } catch { /* abajo */ }
  throw new AdminError(400, 'No fue posible leer la solicitud.');
}

// Entrega al Panel de MILLA (src/worker.js guarda el resultado en panel_status). Un 400, 401, 404 o 503 del Panel es
// un rechazo antes de escribir; cualquier otro error (tiempo agotado, red, 5xx, respuesta inesperada) pudo haber
// creado el registro allá aunque aquí no se confirmara.
const PANEL_NO_LLEGO = new Set(['error:400', 'error:401', 'error:404', 'error:503']);
const panelQuizas = (s) => typeof s === 'string' && s.startsWith('error:') && !PANEL_NO_LLEGO.has(s);
// Qué hay que hacer a mano en el Panel cuando aquí se suprime un folio o se cancela una cita. null si nada.
export function avisoPanel(panelStatus, reference, motivo) {
  const suprimir = motivo === 'supresion';
  if (panelStatus === 'entregado') {
    return suprimir
      ? `Suprime también en el Panel de MILLA el cliente y la tarea o el evento con el folio ${reference}: ya se habían entregado.`
      : `Cancela también en el Panel de MILLA el evento de Agenda con el folio ${reference}: ya se había entregado como pendiente de confirmar.`;
  }
  if (panelQuizas(panelStatus)) {
    return `El envío al Panel de MILLA del folio ${reference} no se confirmó y pudo haber llegado: búscalo ahí por el folio y, si aparece, ${
      suprimir ? 'suprime el cliente y la tarea o el evento' : 'cancela el evento de Agenda'}.`;
  }
  return null;
}

// Bitácora de la bandeja para avisos del sistema (sin usuario), por ejemplo una entrega al Panel que coincidió con
// una supresión o una cancelación.
export async function auditarSistema(env, action, itemType, reference, detail) {
  await audit(env, null, action, itemType, reference, detail);
}

async function audit(env, userId, action, itemType = null, reference = null, detail = null) {
  await env.DB.prepare('INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(now(), userId, action, itemType, reference, detail).run();
}

export async function currentUser(request, env) {
  const sid = readCookie(request, COOKIE);
  if (!sid || sid.length > 100) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role, u.active, s.expires_at FROM admin_sessions s
     JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ?1`,
  ).bind(await sha256(sid)).first();
  if (!row || !row.active || row.expires_at <= now()) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new AdminError(401, 'Tu sesión terminó. Vuelve a entrar.');
  return user;
}

// ---------- Acceso ----------
async function login(request, env, ipHash, tools) {
  const d = await body(request);
  const email = String(d.email || '').trim().toLowerCase().slice(0, 180);
  const pw = String(d.password || '');
  // El acceso siempre exige Turnstile: sin él, nada frena la adivinación de contraseñas desde muchas conexiones.
  if (!env.TURNSTILE_SECRET && env.BANDEJA_SIN_TURNSTILE !== '1') {
    console.error('turnstile_config', 'falta TURNSTILE_SECRET para el acceso a la bandeja');
    throw new AdminError(503, 'El acceso no está disponible en este momento.');
  }
  const ts = await tools.verifyTurnstile(env, d.turnstileToken, request, 'bandeja');
  if (!ts.ok) {
    throw new AdminError(ts.unavailable ? 503 : 403, ts.unavailable
      ? 'La verificación de seguridad no respondió. Intenta de nuevo en un momento.'
      : 'Completa la verificación de seguridad para entrar.');
  }
  // El intento se registra ANTES de verificar la contraseña: así las peticiones simultáneas
  // cuentan unas a otras y no pueden saltarse el límite.
  const attempt = await env.DB.prepare('INSERT INTO admin_login_attempts (at, ip_hash, email, ok) VALUES (?1, ?2, ?3, 0)')
    .bind(now(), ipHash, email).run();
  const attemptId = attempt?.meta?.last_row_id;
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60_000).toISOString();
  const fails = await env.DB.prepare('SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ok = 0 AND at > ?1 AND ip_hash = ?2')
    .bind(since, ipHash).first();
  if ((fails?.n || 0) > MAX_FAILS) {
    throw new AdminError(429, `Demasiados intentos desde esta conexión. Espera ${FAIL_WINDOW_MIN} minutos y vuelve a intentarlo.`);
  }
  const user = await env.DB.prepare('SELECT id, email, name, role, active, password_hash FROM admin_users WHERE email = ?1').bind(email).first();
  // Se calcula el hash aunque el usuario no exista, para no revelar qué correos tienen cuenta.
  const ok = user ? await verifyPassword(pw, user.password_hash) : (await hashPassword(pw), false);
  if (!ok || !user.active) throw new AdminError(401, 'Correo o contraseña incorrectos.');
  if (attemptId != null) await env.DB.prepare('UPDATE admin_login_attempts SET ok = 1 WHERE id = ?1').bind(attemptId).run();
  const sid = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString();
  await env.DB.prepare('INSERT INTO admin_sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(await sha256(sid), user.id, now(), expires).run();
  await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?1').bind(now()).run();
  await audit(env, user.id, 'entrada');
  return json(200, { ok: true, user: { name: user.name, email: user.email, role: user.role } },
    { 'set-cookie': cookieHeader(sid, SESSION_HOURS * 3600) });
}

async function logout(request, env) {
  const sid = readCookie(request, COOKIE);
  if (sid) await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?1').bind(await sha256(sid)).run();
  return json(200, { ok: true }, { 'set-cookie': cookieHeader('', 0) });
}

// ---------- Bandeja ----------
const TABLE = { contact: 'contact_messages', advisory: 'advisory_requests' };
const STATUSES = { contact: CONTACT_STATUSES, advisory: ADVISORY_STATUSES };
const itemType = (v) => {
  if (v !== 'contact' && v !== 'advisory') throw new AdminError(400, 'Tipo inválido.');
  return v;
};
const REF_RE = /^(FOLIO|CITA)-\d{8}-[A-Z2-9]{4}$/;
const refOf = (v) => { const r = String(v || ''); if (!REF_RE.test(r)) throw new AdminError(400, 'Folio inválido.'); return r; };

async function summary(env) {
  const c = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM contact_messages GROUP BY status").all();
  const a = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM advisory_requests GROUP BY status").all();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  const upcoming = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM advisory_requests WHERE status IN ('pending','confirmed') AND requested_date >= ?1",
  ).bind(today).first();
  const toMap = (r) => Object.fromEntries((r.results || []).map((x) => [x.status, x.n]));
  return json(200, { contact: toMap(c), advisory: toMap(a), upcoming: upcoming?.n || 0 });
}

async function list(env, url, user) {
  const type = itemType(url.searchParams.get('type'));
  const status = url.searchParams.get('status') || '';
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const where = [];
  const args = [];
  if (status) {
    if (!own(STATUSES[type], status)) throw new AdminError(400, 'Estado inválido.');
    args.push(status); where.push(`status = ?${args.length}`);
  }
  if (q) {
    args.push(`%${q.replace(/[%_]/g, '')}%`);
    const n = args.length;
    where.push(type === 'contact'
      ? `(name LIKE ?${n} OR email LIKE ?${n} OR reference LIKE ?${n} OR message LIKE ?${n} OR related_parties LIKE ?${n})`
      : `(name LIKE ?${n} OR email LIKE ?${n} OR reference LIKE ?${n} OR context LIKE ?${n} OR related_parties LIKE ?${n})`);
  }
  const cols = type === 'contact'
    ? 'reference, created_at, updated_at, status, category, matter, name, email, phone, source'
    : 'reference, created_at, updated_at, status, recipient, topic, requested_date, requested_time, name, email, phone, source';
  const order = type === 'contact' ? 'created_at DESC' : 'requested_date DESC, requested_time DESC';
  const sql = `SELECT ${cols} FROM ${TABLE[type]} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 500`;
  const { results } = await env.DB.prepare(sql).bind(...args).all();
  if (q) await audit(env, user.id, 'búsqueda', type, null, `${(results || []).length} resultados`);
  return json(200, { items: results || [] });
}

async function detail(env, url, user) {
  const type = itemType(url.searchParams.get('type'));
  const reference = refOf(url.searchParams.get('ref'));
  const item = await env.DB.prepare(`SELECT * FROM ${TABLE[type]} WHERE reference = ?1`).bind(reference).first();
  if (!item) throw new AdminError(404, 'No encontramos ese folio.');
  delete item.ip_hash;
  const notes = await env.DB.prepare(
    `SELECT n.created_at, n.body, u.name FROM admin_notes n JOIN admin_users u ON u.id = n.user_id
     WHERE n.item_type = ?1 AND n.reference = ?2 ORDER BY n.created_at`,
  ).bind(type, reference).all();
  const history = await env.DB.prepare(
    `SELECT a.at, a.action, a.detail, u.name FROM admin_audit a LEFT JOIN admin_users u ON u.id = a.user_id
     WHERE a.item_type = ?1 AND a.reference = ?2 ORDER BY a.at`,
  ).bind(type, reference).all();
  await audit(env, user.id, 'consulta', type, reference);
  return json(200, { item, notes: notes.results || [], history: history.results || [] });
}

async function setStatus(request, env, user) {
  const d = await body(request);
  const type = itemType(d.type);
  const reference = refOf(d.ref);
  const status = String(d.status || '');
  if (!own(STATUSES[type], status)) throw new AdminError(400, 'Estado inválido.');
  const row = await env.DB.prepare(`SELECT * FROM ${TABLE[type]} WHERE reference = ?1`).bind(reference).first();
  if (!row) throw new AdminError(404, 'No encontramos ese folio.');
  if (row.suppressed_at) throw new AdminError(409, 'Los datos de este folio se suprimieron; ya no se puede cambiar su estado.');
  if (row.status === status) return json(200, { ok: true, status });
  // Una sola sentencia condicionada: no pisa un folio suprimido ni un cambio simultáneo, y al reactivar una cita
  // exige que su horario siga libre en las agendas que ocupa («ambos» ocupa las dos).
  const live = (v) => v === 'pending' || v === 'confirmed';
  const reviving = type === 'advisory' && live(status) && !live(row.status);
  let result;
  try {
    result = await env.DB.prepare(
      `UPDATE ${TABLE[type]} SET status = ?1, updated_at = ?2 WHERE reference = ?3 AND status = ?4 AND suppressed_at IS NULL
       ${reviving ? `AND NOT EXISTS (SELECT 1 FROM advisory_requests o WHERE o.requested_date = ?5 AND o.requested_time = ?6
         AND o.reference != ?3 AND o.status IN ('pending','confirmed') AND (o.recipient = ?7 OR o.recipient = 'ambos' OR ?7 = 'ambos'))` : ''}`,
    ).bind(...[status, now(), reference, row.status, ...(reviving ? [row.requested_date, row.requested_time, row.recipient] : [])]).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err?.message || err))) throw new AdminError(409, 'Ese horario ya lo ocupa otra cita vigente.');
    throw err;
  }
  if (!result?.meta?.changes) {
    throw new AdminError(409, reviving ? 'Ese horario ya lo ocupa otra cita vigente.' : 'El folio cambió mientras tanto. Vuelve a abrirlo.');
  }
  const label = (v) => (own(STATUSES[type], v) ? STATUSES[type][v] : v);
  // Una cita cancelada o no confirmada aquí que ya estaba (o pudo estar) en el Panel sigue allá como pendiente:
  // el contrato no prevé actualizaciones, así que se dice qué hacer y queda en la bitácora del folio.
  const pendientes = [];
  const cierra = (v) => v === 'cancelled' || v === 'rejected';
  if (type === 'advisory' && cierra(status) && !cierra(row.status)) {
    const aviso = avisoPanel(row.panel_status, reference, 'cancelacion');
    if (aviso) pendientes.push(aviso);
  }
  await audit(env, user.id, 'estado', type, reference, `${label(row.status)} → ${label(status)}${pendientes.length ? ` · Falta: ${pendientes.join(' ')}` : ''}`);
  return json(200, { ok: true, status, pendientes });
}

async function addNote(request, env, user) {
  const d = await body(request);
  const type = itemType(d.type);
  const reference = refOf(d.ref);
  const text = String(d.text || '').replace(/\r\n?/g, '\n').trim();
  if (text.length < 2 || text.length > 4000) throw new AdminError(400, 'Escribe una nota de 2 a 4,000 caracteres.');
  const exists = await env.DB.prepare(`SELECT suppressed_at FROM ${TABLE[type]} WHERE reference = ?1`).bind(reference).first();
  if (!exists) throw new AdminError(404, 'No encontramos ese folio.');
  if (exists.suppressed_at) throw new AdminError(409, 'Los datos de este folio se suprimieron; ya no admite notas.');
  const added = await env.DB.prepare(
    `INSERT INTO admin_notes (item_type, reference, user_id, created_at, body)
     SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM ${TABLE[type]} WHERE reference = ?2 AND suppressed_at IS NULL)`,
  ).bind(type, reference, user.id, now(), text).run();
  if (!added?.meta?.changes) throw new AdminError(409, 'Los datos de este folio se suprimieron; ya no admite notas.');
  await audit(env, user.id, 'nota', type, reference);
  return json(201, { ok: true });
}

// CSV para Excel: BOM UTF-8, separador coma y protección contra fórmulas.
const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function exportCsv(env, url, user) {
  const type = itemType(url.searchParams.get('type'));
  const cols = type === 'contact'
    ? [['reference', 'Folio'], ['created_at', 'Recibido (UTC)'], ['status', 'Estado'], ['category', 'Tipo'], ['matter', 'Materia'], ['name', 'Nombre'], ['email', 'Correo'], ['phone', 'Teléfono'], ['related_parties', 'Personas o empresas relacionadas'], ['message', 'Mensaje'], ['source', 'Origen']]
    : [['reference', 'Folio'], ['created_at', 'Recibida (UTC)'], ['status', 'Estado'], ['recipient', 'Atención'], ['topic', 'Tema'], ['requested_date', 'Fecha'], ['requested_time', 'Hora (CDMX)'], ['name', 'Nombre'], ['email', 'Correo'], ['phone', 'Teléfono'], ['related_parties', 'Personas o empresas relacionadas'], ['context', 'Contexto'], ['source', 'Origen']];
  const { results } = await env.DB.prepare(`SELECT ${cols.map((c) => c[0]).join(', ')} FROM ${TABLE[type]} ORDER BY created_at DESC`).all();
  const labels = STATUSES[type];
  const lines = [cols.map((c) => csvCell(c[1])).join(',')];
  for (const r of results || []) lines.push(cols.map(([k]) => csvCell(k === 'status' && own(labels, r[k]) ? labels[r[k]] : r[k])).join(','));
  await audit(env, user.id, 'exportación', type, null, `${(results || []).length} registros`);
  const name = `${type === 'contact' ? 'buzon' : 'citas'}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response('﻿' + lines.join('\r\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' },
  });
}

async function changePassword(request, env, user) {
  const d = await body(request);
  const row = await env.DB.prepare('SELECT password_hash FROM admin_users WHERE id = ?1').bind(user.id).first();
  if (!row || !(await verifyPassword(String(d.current || ''), row.password_hash))) throw new AdminError(400, 'La contraseña actual no es correcta.');
  const problem = passwordProblem(d.next);
  if (problem) throw new AdminError(400, problem);
  await env.DB.prepare('UPDATE admin_users SET password_hash = ?1, password_changed_at = ?2 WHERE id = ?3').bind(await hashPassword(d.next), now(), user.id).run();
  await env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?1 AND token_hash != ?2').bind(user.id, await sha256(readCookie(request, COOKIE))).run();
  await audit(env, user.id, 'cambio de contraseña');
  return json(200, { ok: true });
}

async function users(env, user) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede administrar cuentas.');
  const { results } = await env.DB.prepare('SELECT id, email, name, role, active, created_at FROM admin_users ORDER BY id').all();
  return json(200, { users: results || [] });
}

async function addUser(request, env, user) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede administrar cuentas.');
  const d = await body(request);
  const email = String(d.email || '').trim().toLowerCase();
  const name = String(d.name || '').trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || name.length < 2) throw new AdminError(400, 'Escribe nombre y correo válidos.');
  const problem = passwordProblem(d.password);
  if (problem) throw new AdminError(400, problem);
  try {
    await env.DB.prepare('INSERT INTO admin_users (email, name, role, password_hash, active, created_at, password_changed_at) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)')
      .bind(email, name, 'equipo', await hashPassword(d.password), now()).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err?.message || err))) throw new AdminError(409, 'Ya existe una cuenta con ese correo.');
    throw err;
  }
  await audit(env, user.id, 'alta de cuenta', null, null, email);
  return json(201, { ok: true });
}

async function setUserActive(request, env, user) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede administrar cuentas.');
  const d = await body(request);
  const id = Number(d.id);
  if (!Number.isInteger(id) || id === user.id) throw new AdminError(400, 'No puedes desactivar tu propia cuenta.');
  const active = d.active ? 1 : 0;
  await env.DB.prepare('UPDATE admin_users SET active = ?1 WHERE id = ?2').bind(active, id).run();
  if (!active) await env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?1').bind(id).run();
  await audit(env, user.id, active ? 'reactivación de cuenta' : 'baja de cuenta', null, null, String(id));
  return json(200, { ok: true });
}

// Supresión de datos personales (cancelación ARCO): sólo el titular. Conserva el folio, las fechas y la
// bitácora; borra nombre, contacto, relato, personas relacionadas, origen y huella de conexión, y vacía las notas.
async function suppress(request, env, user, tools) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede suprimir datos.');
  const d = await body(request);
  const type = itemType(d.type);
  const reference = refOf(d.ref);
  const reason = String(d.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (reason.length < 5) throw new AdminError(400, 'Escribe el motivo (por ejemplo, «Solicitud ARCO de cancelación del 21/12»).');
  const row = await env.DB.prepare(`SELECT * FROM ${TABLE[type]} WHERE reference = ?1`).bind(reference).first();
  if (!row) throw new AdminError(404, 'No encontramos ese folio.');
  if (row.suppressed_at) return json(200, { ok: true, pendientes: [] });
  // La reserva en Cal.com también guarda nombre, correo y horario: se cancela antes de borrar aquí.
  let cal = 'sin_reserva';
  if (type === 'advisory' && row.cal_booking_uid) cal = await tools.calCancelBooking(env, row.cal_booking_uid, 'Supresión de datos solicitada por la persona');
  const at = now();
  const text = type === 'contact' ? 'message' : 'context';
  const closed = type === 'contact' ? 'archivado' : (row.status === 'pending' || row.status === 'confirmed' ? 'cancelled' : row.status);
  const calCols = type === 'advisory' ? ', cal_booking_uid = NULL, cal_status = NULL' : '';
  const done = await env.DB.prepare(
    `UPDATE ${TABLE[type]} SET name = 'Datos suprimidos', email = '', phone = '', ${text} = '', related_parties = '',
     source = '', ip_hash = '', email_status = NULL${calCols}, status = ?1, suppressed_at = ?2, updated_at = ?2
     WHERE reference = ?3 AND suppressed_at IS NULL`,
  ).bind(closed, at, reference).run();
  if (!done?.meta?.changes) return json(200, { ok: true, pendientes: [] });
  await env.DB.prepare("UPDATE admin_notes SET body = '[nota suprimida]' WHERE item_type = ?1 AND reference = ?2").bind(type, reference).run();
  // Lo que el sistema no puede borrar por sí solo queda dicho en la respuesta y en la bitácora.
  const pendientes = [];
  if (row.email_status && /sent/.test(row.email_status)) pendientes.push(`Borra del buzón de la firma los correos con el folio ${reference}.`);
  else pendientes.push(`Si recibiste correos con el folio ${reference}, bórralos del buzón de la firma.`);
  if (cal === 'fallo') pendientes.push('Cancela a mano la reserva en Cal.com: la cancelación automática falló.');
  // Lo que ya llegó (o pudo llegar) al Panel de MILLA no se borra desde aquí; a partir de ahora el folio ya no se envía.
  const panel = avisoPanel(row.panel_status, reference, 'supresion');
  if (panel) pendientes.push(panel);
  await audit(env, user.id, 'supresión de datos', type, reference, `${reason}${cal === 'cancelada' ? ' · reserva de Cal.com cancelada' : ''}${cal === 'fallo' ? ' · Cal.com pendiente' : ''}`);
  return json(200, { ok: true, pendientes });
}

// Limpieza cada hora (cron): huellas de conexión de más de 23 h (así ninguna dura más de 24 h), intentos de acceso
// de más de 30 días y sesiones vencidas.
export async function cleanup(env, at = new Date()) {
  const day = new Date(at.getTime() - 23 * 3600_000).toISOString();
  const month = new Date(at.getTime() - 30 * 24 * 3600_000).toISOString();
  await env.DB.prepare("UPDATE contact_messages SET ip_hash = '' WHERE ip_hash != '' AND created_at < ?1").bind(day).run();
  await env.DB.prepare("UPDATE advisory_requests SET ip_hash = '' WHERE ip_hash != '' AND created_at < ?1").bind(day).run();
  await env.DB.prepare('DELETE FROM admin_login_attempts WHERE at < ?1').bind(month).run();
  await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?1').bind(at.toISOString()).run();
}

export async function handleAdmin(request, env, url, ipHash, tools) {
  const { pathname } = url;
  const m = request.method;
  if (m === 'POST') {
    const origin = request.headers.get('origin');
    if (!origin || origin !== url.origin) throw new AdminError(403, 'Origen no permitido.');
  }
  if (pathname === '/api/admin/login' && m === 'POST') return login(request, env, ipHash, tools);
  if (pathname === '/api/admin/logout' && m === 'POST') return logout(request, env);
  const user = await requireUser(request, env);
  if (pathname === '/api/admin/session' && m === 'GET') return json(200, { user });
  if (pathname === '/api/admin/summary' && m === 'GET') return summary(env);
  if (pathname === '/api/admin/items' && m === 'GET') return list(env, url, user);
  if (pathname === '/api/admin/item' && m === 'GET') return detail(env, url, user);
  if (pathname === '/api/admin/item/status' && m === 'POST') return setStatus(request, env, user);
  if (pathname === '/api/admin/item/note' && m === 'POST') return addNote(request, env, user);
  if (pathname === '/api/admin/item/suppress' && m === 'POST') return suppress(request, env, user, tools);
  if (pathname === '/api/admin/export' && m === 'GET') return exportCsv(env, url, user);
  if (pathname === '/api/admin/password' && m === 'POST') return changePassword(request, env, user);
  if (pathname === '/api/admin/users' && m === 'GET') return users(env, user);
  if (pathname === '/api/admin/users' && m === 'POST') return addUser(request, env, user);
  if (pathname === '/api/admin/users/active' && m === 'POST') return setUserActive(request, env, user);
  throw new AdminError(404, 'Recurso no encontrado.');
}
