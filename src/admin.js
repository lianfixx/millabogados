// MILLA ABOGADOS · Bandeja privada: API de /api/admin/*.
// Acceso con correo y contraseña (PBKDF2-SHA256), sesión en cookie HttpOnly, bitácora de cada cambio.

// Prefijo __Host-: el navegador sólo la acepta con Secure, Path=/ y sin Domain, así otro Worker de *.workers.dev de
// la misma cuenta (workers.dev está en la Public Suffix List, pero comparten «sitio») no puede plantar una cookie
// con este nombre que gane a la legítima.
const COOKIE = '__Host-milla_bandeja';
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

// Lee el cuerpo sin pasar de `max` bytes: rechaza por Content-Length y, si no viene o no coincide, deja de leer en
// cuanto se pasa, así un cuerpo enorme enviado por partes no se carga entero en memoria. null = demasiado grande.
export async function leerTexto(request, max) {
  const declarada = Number(request.headers.get('content-length'));
  if (Number.isFinite(declarada) && declarada > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      try { await reader.cancel(); } catch { /* ya cerrado */ }
      return null;
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) { bytes.set(p, pos); pos += p.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function body(request) {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    throw new AdminError(415, 'Formato no admitido.');
  }
  const text = await leerTexto(request, 16 * 1024);
  if (text === null) throw new AdminError(413, 'Solicitud demasiado grande.');
  try { const d = JSON.parse(text); if (d && typeof d === 'object' && !Array.isArray(d)) return d; } catch { /* abajo */ }
  throw new AdminError(400, 'No fue posible leer la solicitud.');
}

// Condiciones de la entrega al Panel de MILLA, compartidas por src/worker.js (envío y cron) y el resumen de la bandeja.
// Pendiente o con error, y no suprimido: misma condición que los índices parciales de migrations/0004_panel.sql.
export const PANEL_PENDING = "(panel_status IS NULL OR substr(panel_status, 1, 6) = 'error:') AND suppressed_at IS NULL";
// Una cita cancelada o no confirmada en la bandeja no se envía (el Panel crearía un evento pendiente en un horario ya
// liberado), ni un mensaje del buzón marcado «No deseado» o «Archivado» (crearía un prospecto y una tarea
// «Responder»). Su panel_status no cambia: si se reactiva, el cron lo entrega.
export const CITA_VIGENTE = "status NOT IN ('cancelled', 'rejected')";
export const BUZON_VIGENTE = "status NOT IN ('spam', 'archivado')";
export const citaCerrada = (status) => status === 'cancelled' || status === 'rejected';
export const buzonCerrado = (status) => status === 'spam' || status === 'archivado';

// Entrega al Panel de MILLA (src/worker.js guarda el resultado en panel_status). Un 400, 401, 404 o 503 del Panel es
// un rechazo antes de escribir; cualquier otro error (tiempo agotado, red, 5xx, respuesta inesperada) pudo haber
// creado el registro allá aunque aquí no se confirmara.
const PANEL_NO_LLEGO = ['error:400', 'error:401', 'error:404', 'error:503'];
const NO_LLEGO_SQL = PANEL_NO_LLEGO.map((s) => `'${s}'`).join(', ');
const panelQuizas = (s) => typeof s === 'string' && s.startsWith('error:') && !PANEL_NO_LLEGO.includes(s);
// El folio llegó al Panel (o pudo llegar): al cancelarlo aquí por ARCO también hay que suprimirlo allá. Misma regla en SQL.
export const panelAlcanzado = (s) => s === 'entregado' || panelQuizas(s);
const PANEL_QUIZAS_SQL = `(substr(panel_status, 1, 6) = 'error:' AND panel_status NOT IN (${NO_LLEGO_SQL}))`;
const PANEL_ALCANZADO_SQL = `(panel_status = 'entregado' OR ${PANEL_QUIZAS_SQL})`;
// Valor de panel_status tras un intento de entrega cuyo resultado va en ?n. panel_status sólo guarda un intento, así que
// un rechazo antes de escribir (401, 404 o 503: secreto rotado, Panel apagado) no borra un «pudo llegar» anterior (tiempo
// agotado, red, 5xx): si lo borrara, una cancelación ARCO daría el folio por no llegado y no pediría la supresión allá.
export const panelStatusTrasIntento = (n) => `CASE WHEN ?${n} IN (${NO_LLEGO_SQL}) AND ${PANEL_QUIZAS_SQL} THEN panel_status ELSE ?${n} END`;

// El estado de un folio que ya está en el Panel se avisa allá solo (POST /api/intake/estado, avisarEstadoAlPanel en
// src/worker.js). Qué falta cuando el Panel no lo aplicó en ese momento; null si no falta nada.
export function avisoEstadoPanel(resultado, reference) {
  if (resultado === 'hecho' || resultado === 'sin_registros' || resultado === 'omitido') return null;
  const solo = resultado !== 'error:sin_configurar' && !resultado.startsWith('rechazado:');
  return `El Panel de MILLA todavía no muestra este cambio del folio ${reference} (${motivoSinConfirmar(resultado.replace('rechazado:', 'error:'))}). ${
    solo ? 'El sitio vuelve a avisarle cada hora.' : 'Cámbialo también allá.'}`;
}

// Por qué el Panel todavía no confirma una supresión, en palabras (el mismo criterio que PANEL_ERR en
// public/assets/bandeja.js). Los que no se arreglan solos dicen qué revisar.
const SIN_CONFIRMAR = {
  pendiente: 'todavía no responde',
  'error:red': 'no hubo conexión',
  'error:tiempo': 'no respondió a tiempo',
  'error:interno': 'hubo un error interno en el sitio',
  'error:respuesta': 'respondió algo que no corresponde al contrato',
  'error:sin_configurar': 'la conexión con el Panel no está configurada en el sitio',
  'error:400': 'el Panel rechazó la solicitud',
  'error:401': 'el Panel rechazó la firma: revisa que el secreto compartido sea el mismo en los dos Workers',
  'error:404': 'el Panel todavía no tiene publicada esa función',
  'error:503': 'el Panel tiene apagada la conexión con el sitio',
};
function motivoSinConfirmar(estado) {
  if (own(SIN_CONFIRMAR, estado)) return SIN_CONFIRMAR[estado];
  const codigo = String(estado).replace(/^error:/, '');
  if (/^3\d\d$/.test(codigo)) return 'el Panel respondió con una redirección';
  if (/^\d{3}$/.test(codigo)) return `el Panel respondió con el error ${codigo}`;
  return 'motivo desconocido';
}

// La supresión ARCO en el Panel es automática (POST /api/intake/suprimir, ver src/worker.js), pero sólo se da por hecha
// cuando el Panel la confirma. Mientras no, se dice por qué y qué revisar antes de responder a la persona; el cron la
// reintenta, aunque un 401, un 404 o una conexión sin configurar no se arreglan solos. null si ya se hizo o si el folio
// nunca llegó al Panel.
export function avisoSupresionPanel(estado, reference) {
  if (estado == null || estado === 'hecho') return null;
  const reintento = estado === 'error:sin_configurar'
    ? 'El sistema la pedirá cada hora en cuanto la conexión quede configurada'
    : 'El sistema la reintenta cada hora';
  return `El Panel de MILLA todavía no confirma la supresión del folio ${reference} (${motivoSinConfirmar(estado)}). ${reintento}; antes de responder a la persona, confirma en el folio que diga «Borrado también en el Panel».`;
}

// Registros que el Panel no suprimió porque otro registro del despacho ya los referencia (por ejemplo, un asunto ligado
// al cliente que se creó desde el folio) o porque el equipo les adjuntó documentos, que no se borran solos. El Panel no decide si se conservan: lo decide el despacho con las causas del
// art. 25 LFPDPPP (DOF 20-03-2025; antes art. 26 de la ley de 2010), entre ellas un contrato con la persona que los
// necesite para cumplirse o una obligación legal. Tarea para pendiente_manual: una línea, sin datos personales.
// Si no hay causa, se quita allá el vínculo y el titular vuelve a pedir la supresión con «Pedir otra vez al Panel» en el
// folio (POST /api/admin/item/panel-supresion): así el resultado queda en la bitácora del folio y esta tarea se quita o
// se actualiza sola. La tarea la ve cualquier cuenta de la bandeja, pero el botón sólo el titular: por eso lo nombra.
// La primera frase la leen esTareaConservados y ligadosEn (public/assets/bandeja.js): «Panel de MILLA: », « del folio X
// no se suprimi», «ligad…» y «<k> registros».
export function pendienteConservados(k, reference) {
  const uno = k === 1;
  return `Panel de MILLA: ${k} ${uno ? 'registro' : 'registros'} del folio ${reference} no se ${uno ? 'suprimió' : 'suprimieron'} porque ya ${uno ? 'está ligado' : 'están ligados'} a otros registros (por ejemplo, un asunto) o ${uno ? 'tiene' : 'tienen'} documentos. Revisa si alguna causa del artículo 25 de la LFPDPPP justifica ${uno ? 'conservarlo' : 'conservarlos'}, como un contrato vigente con la persona o una obligación legal: si la hay, dile en la respuesta qué datos se conservan y por qué; si no, quita allá el vínculo (por ejemplo, el cliente en el asunto) y, antes de responderle, que el titular de la bandeja pida otra vez la supresión con «Pedir otra vez al Panel» en este folio. Si tiene documentos, ${papeleraPanel(reference)}.`;
}
// Reconoce esa tarea en pendiente_manual (con cualquier cifra), para cambiarla o quitarla cuando el Panel responde otra.
export const esTareaConservados = (linea, reference) => linea.startsWith('Panel de MILLA: ')
  && linea.includes(` del folio ${reference} no se suprimi`);

// Texto del resultado de una llamada a /api/intake/suprimir para la bitácora del folio (también lo usa el cron).
export function resultadoSupresionPanel(r, reference) {
  if (r.estado !== 'hecho') return avisoSupresionPanel(r.estado, reference);
  const k = r.conservados > 0 ? r.conservados : 0;
  const revision = 'su revisión quedó en los pendientes del folio.';
  if (r.registros) {
    const b = r.bloqueados > 0 ? r.bloqueados : 0;
    const hecho = `Datos suprimidos también en el Panel de MILLA (${r.registros} registro${r.registros === 1 ? '' : 's'}${b ? `; ${b} ${b === 1 ? 'quedó bloqueado' : 'quedaron bloqueados'} en su papelera` : ''}).`;
    if (!k) return hecho;
    return k === 1
      ? `${hecho} Otro registro del folio no se suprimió porque ya está ligado a otros registros o tiene documentos; ${revision}`
      : `${hecho} Otros ${k} registros del folio no se suprimieron porque ya están ligados a otros registros o tienen documentos; ${revision}`;
  }
  if (k === 1) return `El Panel de MILLA no suprimió el registro de este folio porque ya está ligado a otros registros o tiene documentos; ${revision}`;
  if (k) return `El Panel de MILLA no suprimió los ${k} registros de este folio porque ya están ligados a otros registros o tienen documentos; ${revision}`;
  return 'El Panel de MILLA confirmó que no tiene registros de este folio.';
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
    `SELECT u.id, u.email, u.name, u.role, u.active, u.must_change, s.expires_at FROM admin_sessions s
     JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ?1`,
  ).bind(await sha256(sid)).first();
  if (!row || !row.active || row.expires_at <= now()) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role, mustChange: Number(row.must_change) === 1 };
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new AdminError(401, 'Tu sesión terminó. Vuelve a entrar.');
  return user;
}

// ---------- Acceso ----------
// Identificador nuevo de sesión y la sentencia que lo guarda; en la base sólo queda su huella.
async function nuevaSesion(env, userId) {
  const sid = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString();
  const alta = env.DB.prepare('INSERT INTO admin_sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(await sha256(sid), userId, now(), expires);
  return { sid, alta };
}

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
  const user = await env.DB.prepare('SELECT id, email, name, role, active, must_change, password_hash FROM admin_users WHERE email = ?1').bind(email).first();
  // Se calcula el hash aunque el usuario no exista, para no revelar qué correos tienen cuenta.
  const ok = user ? await verifyPassword(pw, user.password_hash) : (await hashPassword(pw), false);
  if (!ok || !user.active) throw new AdminError(401, 'Correo o contraseña incorrectos.');
  if (attemptId != null) await env.DB.prepare('UPDATE admin_login_attempts SET ok = 1 WHERE id = ?1').bind(attemptId).run();
  const { sid, alta } = await nuevaSesion(env, user.id);
  await alta.run();
  await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?1').bind(now()).run();
  await audit(env, user.id, 'entrada');
  // mustChange: la bandeja abre «Mi cuenta» de inmediato; el servidor bloquea todo lo demás hasta el cambio.
  return json(200, { ok: true, user: { name: user.name, email: user.email, role: user.role }, mustChange: Number(user.must_change) === 1 },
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
  // Entrega al Panel, sólo de folios vigentes (sin suprimir, y ni citas canceladas o no confirmadas ni mensajes «No
  // deseado» o «Archivado»): lo que espera (nunca intentado o con error: lo que el cron todavía enviará) y lo que el
  // Panel rechazó para siempre (400/413, a registrar a mano), más el último intento. Un folio cerrado no se cuenta: ya
  // no hay que entregarlo ni registrarlo. Así un corte de la conexión se ve en la pantalla inicial sin abrir cada folio.
  const panel = async (table, vigente) => {
    const r = await env.DB.prepare(
      `SELECT COALESCE(SUM(panel_status IS NULL AND ${vigente}), 0) AS pendientes,
              COALESCE(SUM(substr(panel_status, 1, 6) = 'error:' AND ${vigente}), 0) AS errores,
              COALESCE(SUM(substr(panel_status, 1, 10) = 'rechazado:' AND ${vigente}), 0) AS rechazados,
              COALESCE(SUM(panel_estado = 'pendiente' OR substr(panel_estado, 1, 6) = 'error:' OR substr(panel_estado, 1, 10) = 'rechazado:'), 0) AS estados
       FROM ${table} WHERE suppressed_at IS NULL`,
    ).first();
    estados += r?.estados || 0;
    return { pendientes: r?.pendientes || 0, errores: r?.errores || 0, rechazados: r?.rechazados || 0 };
  };
  // Cambios de estado hechos aquí que el Panel todavía no muestra, de los dos tipos juntos.
  let estados = 0;
  const entregas = { contact: await panel('contact_messages', BUZON_VIGENTE), advisory: await panel('advisory_requests', CITA_VIGENTE) };
  const ultimo = await env.DB.prepare(
    `SELECT panel_status AS estado, panel_at AS at FROM (
       SELECT panel_status, panel_at FROM contact_messages WHERE panel_at IS NOT NULL
       UNION ALL SELECT panel_status, panel_at FROM advisory_requests WHERE panel_at IS NOT NULL)
     ORDER BY panel_at DESC LIMIT 1`,
  ).first();
  // Supresiones que el Panel todavía no confirma (el cron las reintenta cada hora), de los dos tipos juntos.
  const supresion = await env.DB.prepare(
    `SELECT COALESCE(SUM(panel_supresion = 'pendiente'), 0) AS pendientes, COALESCE(SUM(substr(panel_supresion, 1, 6) = 'error:'), 0) AS errores
     FROM (SELECT panel_supresion FROM contact_messages WHERE suppressed_at IS NOT NULL
           UNION ALL SELECT panel_supresion FROM advisory_requests WHERE suppressed_at IS NOT NULL)`,
  ).first();
  // Supresiones con algo que falta hacer a mano (correos, Cal.com, lo registrado aparte en el Panel) que el titular
  // todavía no da por atendido: así lo que deja el cron de conservación no se queda sólo en la bitácora de cada folio.
  const manual = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM contact_messages WHERE pendiente_manual IS NOT NULL)
          + (SELECT COUNT(*) FROM advisory_requests WHERE pendiente_manual IS NOT NULL) AS n`,
  ).first();
  // Folios abiertos que están (o pueden estar) en el Panel y llevan más de 12 meses sin actividad (abiertoSinRevisar).
  const revision = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM contact_messages WHERE ${abiertoSinRevisar('contact', 1)})
          + (SELECT COUNT(*) FROM advisory_requests WHERE ${abiertoSinRevisar('advisory', 1)}) AS n`,
  ).bind(limiteConservacion(new Date())).first();
  return json(200, {
    contact: toMap(c), advisory: toMap(a), upcoming: upcoming?.n || 0,
    manuales: manual?.n || 0,
    revision: revision?.n || 0,
    panel: {
      ...entregas,
      estados,
      ultimo: ultimo ? { estado: ultimo.estado, at: ultimo.at } : null,
      supresion: { pendientes: supresion?.pendientes || 0, errores: supresion?.errores || 0 },
    },
  });
}

const LIMITE_LISTA = 500;

// La búsqueda viaja en el cuerpo (POST), nunca en la dirección: ahí el nombre de una persona quedaría en los registros.
async function list(env, filtros, user) {
  const type = itemType(filtros.type);
  const status = String(filtros.status || '');
  const q = String(filtros.q || '').trim().slice(0, 80);
  const where = [];
  const args = [];
  if (status) {
    if (!own(STATUSES[type], status)) throw new AdminError(400, 'Estado inválido.');
    args.push(status); where.push(`status = ?${args.length}`);
  }
  if (q) {
    // instr y no LIKE: D1 rechaza los patrones de LIKE de más de 50 bytes, y un nombre largo o un correo los pasa.
    args.push(q);
    const n = args.length;
    const campos = ['name', 'email', 'reference', type === 'contact' ? 'message' : 'context', 'related_parties'];
    where.push(`(${campos.map((c) => `instr(lower(${c}), lower(?${n})) > 0`).join(' OR ')})`);
  }
  const cols = type === 'contact'
    ? 'reference, created_at, updated_at, status, category, matter, name, email, phone, source, panel_status, panel_supresion'
    : 'reference, created_at, updated_at, status, recipient, topic, requested_date, requested_time, name, email, phone, source, panel_status, panel_supresion';
  const order = type === 'contact' ? 'created_at DESC' : 'requested_date DESC, requested_time DESC';
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sql = `SELECT ${cols} FROM ${TABLE[type]} ${whereSql} ORDER BY ${order} LIMIT ${LIMITE_LISTA}`;
  const { results } = await env.DB.prepare(sql).bind(...args).all();
  const items = results || [];
  // La lista llega hasta 500: si se llenó, se cuenta el total con los mismos filtros para avisar que faltan.
  let total = items.length;
  if (items.length === LIMITE_LISTA) {
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${TABLE[type]} ${whereSql}`).bind(...args).first();
    total = Math.max(n?.n || 0, items.length);
  }
  if (q) await audit(env, user.id, 'búsqueda', type, null, `${total} resultados`);
  return json(200, { items, total, truncated: total > items.length });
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
  // De lo bloqueado sólo se dicen las fechas: los datos no salen por ninguna ruta (art. 108 del Reglamento de la LFPDPPP).
  const bloqueo = item.suppressed_at
    ? await env.DB.prepare("SELECT vence_at AS hasta, datos = '{}' AS vacio FROM datos_bloqueados WHERE item_type = ?1 AND reference = ?2").bind(type, reference).first()
    : null;
  await audit(env, user.id, 'consulta', type, reference);
  return json(200, { item, notes: notes.results || [], history: history.results || [], bloqueo: bloqueo ? { hasta: bloqueo.hasta, vacio: Boolean(bloqueo.vacio) } : null });
}

async function setStatus(request, env, user, tools) {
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
  // En la misma sentencia queda marcado si hay que avisar al Panel: sólo si el folio llegó (o pudo llegar) allá. Si
  // todavía no llega, el aviso sale al entregarlo (revisarTrasEntrega en src/worker.js).
  let result;
  try {
    result = await env.DB.prepare(
      `UPDATE ${TABLE[type]} SET status = ?1, updated_at = ?2,
         panel_estado = CASE WHEN ${PANEL_ALCANZADO_SQL} THEN 'pendiente' ELSE NULL END, panel_estado_at = ?2
       WHERE reference = ?3 AND status = ?4 AND suppressed_at IS NULL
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
  // La bitácora del cambio se escribe antes de llamar al Panel: si la llamada se corta, el cambio ya quedó registrado y
  // el cron vuelve a avisar.
  await audit(env, user.id, 'estado', type, reference, `${label(row.status)} → ${label(status)}`);
  const panel = await tools.avisarEstadoAlPanel(env, reference, TIPO_PANEL[type]);
  const aviso = avisoEstadoPanel(panel, reference);
  return json(200, { ok: true, status, panel, pendientes: aviso ? [aviso] : [] });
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

// CSV para Excel: BOM UTF-8, separador coma, todas las celdas entre comillas y protección contra fórmulas: apóstrofo
// al inicio y también después de «;» o tabulador (separadores de lista en otras configuraciones regionales) cuando
// sigue = + - @, aunque haya comillas de por medio.
const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  s = s.replace(/([;\t])("*)([=+\-@])/g, "$1$2'$3");
  return `"${s.replace(/"/g, '""')}"`;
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

// Cada intento se registra ANTES de comprobar la contraseña actual (como en el acceso) y, pasados MAX_FAILS fallos en
// FAIL_WINDOW_MIN, se cierra esta sesión: quien robe la cookie no puede adivinar la contraseña para quedarse con la
// cuenta. Los fallos se cuentan por cuenta con la marca «CLAVE:<id>» en mayúsculas; el acceso guarda el correo escrito
// en minúsculas, así que nadie puede sumar fallos a una cuenta desde la pantalla de entrada. Llevan la huella de la
// conexión, así que también cuentan para el límite de acceso desde esa conexión.
async function changePassword(request, env, user, ipHash) {
  const d = await body(request);
  const marca = `CLAVE:${user.id}`;
  const intento = await env.DB.prepare('INSERT INTO admin_login_attempts (at, ip_hash, email, ok) VALUES (?1, ?2, ?3, 0)')
    .bind(now(), ipHash, marca).run();
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60_000).toISOString();
  const fails = await env.DB.prepare('SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ok = 0 AND at > ?1 AND email = ?2')
    .bind(since, marca).first();
  if ((fails?.n || 0) > MAX_FAILS) {
    await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?1').bind(await sha256(readCookie(request, COOKIE))).run();
    await audit(env, user.id, 'cambio de contraseña bloqueado', null, null, `Más de ${MAX_FAILS} intentos en ${FAIL_WINDOW_MIN} minutos; se cerró la sesión.`);
    return json(429, { ok: false, message: `Demasiados intentos con la contraseña actual. Por seguridad cerramos esta sesión; espera ${FAIL_WINDOW_MIN} minutos y vuelve a entrar.` },
      { 'set-cookie': cookieHeader('', 0) });
  }
  const row = await env.DB.prepare('SELECT password_hash FROM admin_users WHERE id = ?1').bind(user.id).first();
  if (!row || !(await verifyPassword(String(d.current || ''), row.password_hash))) {
    await audit(env, user.id, 'cambio de contraseña fallido');
    throw new AdminError(400, 'La contraseña actual no es correcta.');
  }
  const attemptId = intento?.meta?.last_row_id;
  if (attemptId != null) await env.DB.prepare('UPDATE admin_login_attempts SET ok = 1 WHERE id = ?1').bind(attemptId).run();
  const problem = passwordProblem(d.next);
  if (problem) throw new AdminError(400, problem);
  // Repetir la misma contraseña no cumple el cambio obligatorio de la contraseña inicial.
  if (d.next === String(d.current || '')) throw new AdminError(400, 'La contraseña nueva debe ser distinta de la actual.');
  // Se cierran todas las sesiones, también ésta, y la persona sigue con una nueva: una cookie copiada antes deja de servir.
  const { sid, alta } = await nuevaSesion(env, user.id);
  await env.DB.batch([
    env.DB.prepare('UPDATE admin_users SET password_hash = ?1, password_changed_at = ?2, must_change = 0 WHERE id = ?3').bind(await hashPassword(d.next), now(), user.id),
    env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?1').bind(user.id),
    alta,
  ]);
  await audit(env, user.id, 'cambio de contraseña');
  return json(200, { ok: true }, { 'set-cookie': cookieHeader(sid, SESSION_HOURS * 3600) });
}

async function users(env, user) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede administrar cuentas.');
  // must_change = 1: la cuenta todavía no cambia la contraseña que se le dio al darla de alta.
  const { results } = await env.DB.prepare('SELECT id, email, name, role, active, must_change, created_at FROM admin_users ORDER BY id').all();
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
    // must_change = 1: quien da de alta la cuenta conoce la contraseña; la persona debe cambiarla al entrar.
    await env.DB.prepare('INSERT INTO admin_users (email, name, role, password_hash, active, created_at, password_changed_at, must_change) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5, 1)')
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
  if (!Number.isInteger(id) || id <= 0) throw new AdminError(400, 'Cuenta inválida.');
  if (id === user.id) throw new AdminError(400, 'No puedes desactivar tu propia cuenta.');
  if (typeof d.active !== 'boolean') throw new AdminError(400, 'Indica si la cuenta queda activa o desactivada.');
  const cuenta = await env.DB.prepare('SELECT id, email, role, active FROM admin_users WHERE id = ?1').bind(id).first();
  if (!cuenta) throw new AdminError(404, 'No encontramos esa cuenta.');
  // Sólo las cuentas del equipo se activan o desactivan aquí; las de titular se cambian desde el Box.
  if (cuenta.role !== 'equipo') throw new AdminError(403, 'Las cuentas de titular no se desactivan desde la bandeja.');
  const active = d.active ? 1 : 0;
  if (Number(cuenta.active) === active) return json(200, { ok: true });
  const upd = await env.DB.prepare("UPDATE admin_users SET active = ?1 WHERE id = ?2 AND role = 'equipo' AND active != ?1").bind(active, id).run();
  if (!upd?.meta?.changes) return json(200, { ok: true });
  if (!active) await env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?1').bind(id).run();
  await audit(env, user.id, active ? 'reactivación de cuenta' : 'baja de cuenta', null, null, cuenta.email);
  return json(200, { ok: true });
}

// Columnas que se vacían al suprimir (cancelación ARCO o plazo de conservación): nombre, contacto, relato, personas
// relacionadas, origen, huella de conexión, estado de correos y, en citas, la reserva de Cal.com.
const columnasSuprimidas = (type) => `name = 'Datos suprimidos', email = '', phone = '', ${type === 'contact' ? 'message' : 'context'} = '',
  related_parties = '', source = '', ip_hash = '', email_status = NULL${type === 'advisory' ? ', cal_booking_uid = NULL, cal_status = NULL' : ''}`;

// Bloqueo antes de borrar (LFPDPPP, arts. 2-III, 10 y 24; Reglamento, arts. 107 y 108): lo que se retira del folio pasa
// a datos_bloqueados, donde nadie lo consulta ni lo usa, y el cron lo borra al vencer. Dura lo que tarda en prescribir la
// facultad de la autoridad para sancionar (cinco años, art. 79 de la LFPA, supletoria según el art. 4 de la LFPDPPP), que
// también cubre los dos años de la acción civil por daños (art. 1934 del CCF). Si cambia, cambia también el Aviso (sección 06).
export const BLOQUEO_MESES = 60;
export function finBloqueo(desde) {
  const d = new Date(desde);
  d.setUTCMonth(d.getUTCMonth() + BLOQUEO_MESES);
  return d.toISOString();
}
// Lo que se bloquea: lo mismo que vacía columnasSuprimidas, menos la huella de conexión (se borra a las 24 horas) y el
// estado de los correos, que no hacen falta para responder por el tratamiento, más las notas internas.
const datosBloqueados = (type) => `json_object('name', name, 'email', email, 'phone', phone, '${type === 'contact' ? 'message' : 'context'}', ${type === 'contact' ? 'message' : 'context'},
  'related_parties', related_parties, 'source', source${type === 'advisory' ? ", 'cal_booking_uid', cal_booking_uid" : ''},
  'notas', json((SELECT json_group_array(json_object('at', n.created_at, 'user_id', n.user_id, 'body', n.body)) FROM admin_notes n
    WHERE n.item_type = '${type}' AND n.reference = ${TABLE[type]}.reference)))`;

export const TIPO_PANEL = { contact: 'buzon', advisory: 'cita' };
// Motivo que recibe el Panel en POST /api/intake/suprimir. Es fijo y no lleva el motivo escrito en la bandeja: queda en
// la bitácora del Panel después de la supresión y no debe repetir datos de la persona. Sólo la cancelación ARCO llega
// al Panel (la supresión por plazo no se propaga: ver suprimirPorPlazo).
export const MOTIVO_PANEL = 'Supresión de datos personales registrada en la bandeja del sitio.';

const correosPendientes = (emailStatus, reference) => (emailStatus && /sent/.test(emailStatus)
  ? `Borra del buzón de la firma los correos con el folio ${reference}.`
  : `Si recibiste correos con el folio ${reference}, bórralos del buzón de la firma.`);
// Lo que la supresión automática en el Panel no alcanza: sólo actúa en lo que el sitio creó desde el folio, si no está
// ligado ni tiene documentos (lo vacía o, si el equipo lo editó, lo bloquea). Lo demás se bloquea allá a mano antes de
// suprimirlo: al borrarlo con el motivo «Bloqueo FOLIO-…», la papelera lo deja a la vista sólo de las cuentas «Titular» y «Administrador» (el rol owner se muestra allá como «Administrador»), dice
// la fecha en que termina el bloqueo y desde ese día «Suprimir datos» lo vacía (blockedUntil y suppressRecord en
// lib/suprimir-registro.ts del Panel). Si otro registro depende de él, el Panel no lo borra y dice cuántos hay que mover o
// borrar antes.
const papeleraPanel = (reference) => `bórralo allá con el motivo «Bloqueo ${reference}»: en Ajustes › Papelera queda bloqueado 5 años, sólo lo ven las cuentas «Titular» y «Administrador», y ahí mismo dice desde qué día toca «Suprimir datos»`;
const recordatorioPanel = (reference) => `La supresión en el Panel de MILLA sólo alcanza lo que el sitio creó desde el folio ${reference}: revisa allá lo que el equipo haya registrado aparte con los datos de esta persona (asuntos, tareas, notas o documentos) y, si no hay motivo para conservarlo, ${papeleraPanel(reference)}. Eso alcanza registros completos: un documento o un dato dentro de un registro que se conserva no se puede quitar desde la pantalla del Panel; pídeselo a quien le da mantenimiento.`;
// El Panel rechazó la entrega (400 o 413) y la bandeja pidió registrarlo a mano (con el folio en sus notas).
const recordatorioRechazado = (reference) => `El Panel de MILLA no aceptó el folio ${reference} y la bandeja pidió registrarlo a mano: si se registró, ${papeleraPanel(reference)}.`;
// La supresión por plazo no se propaga al Panel (ver suprimirPorPlazo), pero lo que llegó allá tampoco se queda sin
// revisar: el despacho decide si sigue siendo necesario (art. 10 LFPDPPP). No empieza con «Panel de MILLA: » para no
// confundirse con la tarea de los registros conservados. src/worker.js la usa también cuando una entrega llega allá
// mientras el plazo suprime el folio, sin repetirla.
export const revisionPlazoPanel = (reference) => `En el Panel de MILLA puede seguir lo que llegó o se registró desde el folio ${reference}: revisa si todavía es necesario (por ejemplo, si la persona ya es cliente) y, si no, ${papeleraPanel(reference)}.`;

// Supresión de un folio: bloquea los datos (datosBloqueados) y, en una sola sentencia, vacía los datos personales, cierra el folio (el buzón queda
// «Archivado»; una cita «Por confirmar» o «Confirmada» queda «Cancelada», según el estado que tenga en ese instante),
// anota el tipo ('arco' o 'plazo') y deja en pendiente_manual lo que falta a mano (`manual`, una tarea por línea, sin
// datos personales). Sólo la cancelación ARCO se propaga al Panel: si el folio llegó o pudo llegar allá, deja
// panel_supresion = 'pendiente' y agrega a lo manual `panel.alcanzado`; si el Panel lo rechazó, `panel.rechazado`.
// Todo se evalúa con el panel_status del momento de la escritura, así tampoco se escapa una entrega que terminó justo
// antes. `condicion` (con sus parámetros desde ?7) restringe la escritura. Devuelve null si no se suprimió nada.
// Los datos bloqueados, la fila, sus notas y su entrada en la bitácora van en un solo lote (env.DB.batch: una transacción de D1 que cuenta como
// una consulta frente al tope por invocación). Si algo falla, no queda nada a medias: ni un folio suprimido con las notas
// intactas, ni uno sin su entrada en la bitácora, y el reintento (o la siguiente corrida del cron) lo vuelve a intentar.
// `bitacora`: { usuario, accion, texto, siPanel, falta }; el detalle es texto + (siPanel si el folio llegó o pudo llegar
// al Panel) + falta + lo que quedó en pendiente_manual, calculado en la misma transacción.
async function suprimirFila(env, type, reference, at, { tipo, manual, panel = null, condicion = '', args = [], bitacora }) {
  const tabla = TABLE[type];
  const cerrado = type === 'contact' ? "'archivado'" : "CASE WHEN status IN ('pending','confirmed') THEN 'cancelled' ELSE status END";
  const marcaPanel = tipo === 'arco'
    ? `, panel_supresion = CASE WHEN ${PANEL_ALCANZADO_SQL} THEN 'pendiente' ELSE panel_supresion END,
       panel_supresion_at = CASE WHEN ${PANEL_ALCANZADO_SQL} THEN ?1 ELSE panel_supresion_at END`
    : '';
  // La primera copia lo que la segunda vacía, con la misma condición. Las siguientes sólo actúan si la segunda suprimió el
  // folio en esta llamada (suppressed_at = at). La bitácora, además, no repite la acción si ya existe: un folio se suprime
  // una sola vez.
  const [, done, , , leida] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO datos_bloqueados (item_type, reference, motivo, bloqueado_at, vence_at, datos)
       SELECT ?3, reference, ?4, ?1, ?5, ${datosBloqueados(type)}
       FROM ${tabla} WHERE reference = ?2 AND suppressed_at IS NULL${condicion}`,
    ).bind(at, reference, type, tipo, finBloqueo(at), ...(args.length ? [null, ...args] : [])),
    env.DB.prepare(
      `UPDATE ${tabla} SET ${columnasSuprimidas(type)}, status = ${cerrado}, suppressed_at = ?1, updated_at = ?1,
         supresion_tipo = ?3,
         pendiente_manual = ?4 || COALESCE(char(10) || CASE WHEN ${PANEL_ALCANZADO_SQL} THEN ?5
           WHEN substr(panel_status, 1, 10) = 'rechazado:' THEN ?6 END, '')${marcaPanel}
       WHERE reference = ?2 AND suppressed_at IS NULL${condicion}`,
    ).bind(at, reference, tipo, manual, panel?.alcanzado ?? null, panel?.rechazado ?? null, ...args),
    env.DB.prepare(
      `UPDATE admin_notes SET body = '[nota suprimida]' WHERE item_type = ?1 AND reference = ?2
         AND EXISTS (SELECT 1 FROM ${tabla} WHERE reference = ?2 AND suppressed_at = ?3)`,
    ).bind(type, reference, at),
    env.DB.prepare(
      `INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail)
       SELECT ?1, ?2, ?3, ?4, reference,
              ?5 || CASE WHEN ${PANEL_ALCANZADO_SQL} THEN ?6 ELSE '' END || ?7 || replace(pendiente_manual, char(10), ' ')
       FROM ${tabla} WHERE reference = ?8 AND suppressed_at = ?1
         AND NOT EXISTS (SELECT 1 FROM admin_audit WHERE item_type = ?4 AND reference = ?8 AND action = ?3)`,
    ).bind(at, bitacora.usuario ?? null, bitacora.accion, type, bitacora.texto, bitacora.siPanel, bitacora.falta, reference),
    env.DB.prepare(`SELECT panel_status, panel_supresion, pendiente_manual FROM ${tabla} WHERE reference = ?1 AND suppressed_at = ?2`)
      .bind(reference, at),
  ]);
  if (!done?.meta?.changes) return null;
  const fila = leida?.results?.[0];
  return {
    panelStatus: fila?.panel_status ?? null,
    panelSupresion: fila?.panel_supresion ?? null,
    manual: fila?.pendiente_manual ? String(fila.pendiente_manual).split('\n') : [],
  };
}

// El motivo de una supresión lo escribe el titular y su entrada en la bitácora sobrevive a la supresión (cualquier cuenta
// la ve en el historial del folio): no debe repetir los datos que se suprimen. Antes de guardarlo se cambian por «[dato
// omitido]» los correos, el teléfono del folio (con cualquier separador y con o sin lada), el nombre completo y sus tramos
// de dos o más palabras (sin empezar ni terminar en «de», «la»…), el correo y cada persona o empresa relacionada. Mismo
// criterio que cleanMotivo del Panel (lib/intake-suprimir.ts): valores completos, sin distinguir mayúsculas, entre
// límites de palabra y del más largo al más corto. Lo que el titular escriba de otra forma no se detecta.
const OMITIDO = '[dato omitido]';
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'das', 'do', 'dos', 'di', 'van', 'von', 'der']);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function limpiarMotivo(motivo, row) {
  const valores = new Set();
  const agregar = (v) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); if (t.length >= 3) valores.add(t); };
  agregar(row.name);
  agregar(row.email);
  for (const parte of String(row.related_parties ?? '').split(/[,;\n]+/)) agregar(parte);
  const palabras = String(row.name ?? '').split(/\s+/).filter(Boolean);
  for (let i = 0; i < palabras.length; i++) {
    for (let j = i + 1; j < palabras.length; j++) {
      if (!PARTICULAS.has(palabras[i].toLowerCase()) && !PARTICULAS.has(palabras[j].toLowerCase())) agregar(palabras.slice(i, j + 1).join(' '));
    }
  }
  let out = String(motivo).replace(/[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu, OMITIDO);
  // Teléfono: sus últimos 10 dígitos con cualquier separador, con la lada internacional y el paréntesis si van delante.
  const digitos = String(row.phone ?? '').replace(/\D/g, '').slice(-10);
  if (digitos.length >= 7) {
    out = out.replace(new RegExp(`(?<![\\d+])(?:\\+?\\d{1,3}[\\s.-]*)?\\(?${[...digitos].join('[\\s().-]*')}(?!\\d)`, 'g'), OMITIDO);
  }
  for (const v of [...valores].sort((a, b) => b.length - a.length)) {
    const patron = v.split(' ').map(escapeRe).join('\\s+');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${patron}(?![\\p{L}\\p{N}])`, 'giu'), OMITIDO);
  }
  return out;
}

// Supresión de datos personales (cancelación ARCO): sólo el titular. Conserva el folio, las fechas y la
// bitácora; retira nombre, contacto, relato, personas relacionadas, origen y notas, que quedan bloqueados hasta
// finBloqueo, y borra la huella de conexión.
// Si el folio llegó (o pudo llegar) al Panel de MILLA, lo pide también allá en el acto; si el Panel no lo confirma, el
// cron lo reintenta cada hora. Lo que el sistema no alcanza (correos, Cal.com si falló, lo que el equipo registró aparte
// en el Panel y lo que el Panel conservó por estar ligado a otros registros) queda en la respuesta, en la bitácora y en
// pendiente_manual hasta que el titular lo da por atendido. En un folio que el plazo de conservación ya suprimió, registra
// la cancelación ARCO y la pide al Panel (cancelarTrasPlazo); en uno ya cancelado por ARCO no hace nada (doble clic u otra
// pestaña).
async function suppress(request, env, user, tools) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede suprimir datos.');
  const d = await body(request);
  const type = itemType(d.type);
  const reference = refOf(d.ref);
  const reason = String(d.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (reason.length < 5) throw new AdminError(400, 'Escribe el motivo (por ejemplo, «Solicitud ARCO de cancelación del 21/12»).');
  const row = await env.DB.prepare(`SELECT * FROM ${TABLE[type]} WHERE reference = ?1`).bind(reference).first();
  if (!row) throw new AdminError(404, 'No encontramos ese folio.');
  if (row.suppressed_at) {
    // Ya suprimido por el plazo de conservación: la cancelación ARCO todavía tiene que alcanzar el Panel.
    if (row.supresion_tipo === 'plazo') return cancelarTrasPlazo(env, user, type, reference, reason, row, tools);
    return json(200, { ok: true, pendientes: [], panel: { supresion: row.panel_supresion ?? null, registros: null, conservados: null } });
  }
  // La reserva en Cal.com también guarda nombre, correo y horario: se cancela antes de borrar aquí. Cancelada, Cal.com la
  // conserva con nombre y correo (su API v2 sólo cancela); se borra a mano allá.
  let cal = 'sin_reserva';
  if (type === 'advisory' && row.cal_booking_uid) cal = await tools.calCancelBooking(env, row.cal_booking_uid, 'Supresión de datos solicitada por la persona');
  const manual = [correosPendientes(row.email_status, reference)];
  if (cal === 'cancelada') manual.push(`La reserva de Cal.com del folio ${reference} quedó cancelada, pero Cal.com conserva nombre y correo: bórrala allá.`);
  if (cal === 'fallo') manual.push(`Cancela a mano la reserva de Cal.com del folio ${reference} (la cancelación automática falló) y después bórrala allá: conserva nombre y correo.`);
  // La bitácora va en el mismo lote que la supresión, antes de llamar al Panel: si quien suprime cierra la página mientras
  // el Panel responde, la supresión ya quedó registrada con su motivo. El resultado del Panel queda en una entrada aparte.
  const r = await suprimirFila(env, type, reference, now(), {
    tipo: 'arco', manual: manual.join('\n'), panel: { alcanzado: recordatorioPanel(reference), rechazado: recordatorioRechazado(reference) },
    bitacora: {
      usuario: user.id, accion: 'supresión de datos', falta: ' · Falta: ', siPanel: ' · supresión pedida al Panel de MILLA',
      texto: `${limpiarMotivo(reason, row)}${cal === 'cancelada' ? ' · reserva de Cal.com cancelada' : ''}${cal === 'fallo' ? ' · Cal.com pendiente' : ''}`,
    },
  });
  if (!r) return json(200, { ok: true, pendientes: [], panel: { supresion: null, registros: null, conservados: null } });
  return pedirSupresionAlPanel(env, type, reference, tools, r.panelSupresion, r.manual);
}

// Llama al Panel si la supresión quedó 'pendiente' (el folio llegó o pudo llegar allá), deja el resultado en la bitácora
// y responde con lo que falta a mano: `manual` (lo que quedó en pendiente_manual), la tarea de los registros que el Panel
// conservó por estar ligados (ya está en pendiente_manual: suprimirEnPanel, misma sentencia) y, si el Panel no confirmó,
// por qué.
async function pedirSupresionAlPanel(env, type, reference, tools, supresion, manual) {
  let panel = null;
  if (supresion === 'pendiente' && typeof tools?.suprimirEnPanel === 'function') {
    panel = await tools.suprimirEnPanel(env, reference, TIPO_PANEL[type], MOTIVO_PANEL);
    await auditarSistema(env, 'Panel de MILLA', type, reference, resultadoSupresionPanel(panel, reference));
  }
  const estado = panel ? panel.estado : supresion;
  const pendientes = [...manual];
  if (panel?.conservados > 0) pendientes.push(pendienteConservados(panel.conservados, reference));
  const aviso = avisoSupresionPanel(estado, reference);
  if (aviso) pendientes.push(aviso);
  return json(200, { ok: true, pendientes, panel: { supresion: estado, registros: panel?.registros ?? null, conservados: panel?.conservados ?? null, ...(panel?.bloqueados ? { bloqueados: panel.bloqueados } : {}) } });
}

// Cancelación ARCO que llega cuando el plazo de conservación ya suprimió el folio aquí. La supresión por plazo no toca el
// Panel, pero la cancelación sí debe alcanzar lo que el sitio creó allá desde el folio (Aviso de Privacidad, sección 06: «no
// esperamos ningún plazo»). Aquí ya no queda nada que borrar: el folio pasa a supresion_tipo = 'arco', la cancelación queda
// en la bitácora con su motivo y, si el folio llegó o pudo llegar al Panel, se pide allá como cualquier cancelación ARCO
// (después, «Pedir otra vez al Panel» también sirve). Como allá los datos siguieron en uso hasta hoy, el bloqueo cuenta desde
// hoy: se alarga el de la copia de aquí y ésa es la fecha que se le dice a la persona. Si aquí el bloqueo ya había terminado
// y no queda copia, la fila va sin datos y el Panel bloquea en lugar de vaciar (`bloquear`, suprimirEnPanel). La tarea de revisión del plazo (revisionPlazoPanel), que pregunta si
// lo de allá sigue siendo necesario, se cambia por la de una cancelación: lo registrado aparte (recordatorioPanel) o, si el
// Panel rechazó el folio, lo registrado a mano (recordatorioRechazado). Las demás tareas no cambian. Un solo lote,
// condicionado a lo leído: si el folio cambió mientras tanto, nada se escribe.
async function cancelarTrasPlazo(env, user, type, reference, reason, row, tools) {
  const tabla = TABLE[type];
  const alcanzado = panelAlcanzado(row.panel_status);
  const tarea = alcanzado ? recordatorioPanel(reference)
    : String(row.panel_status || '').startsWith('rechazado:') ? recordatorioRechazado(reference) : null;
  const revision = revisionPlazoPanel(reference);
  const lineas = String(row.pendiente_manual || '').split('\n').filter((l) => l && l !== revision && l !== tarea);
  if (tarea) lineas.push(tarea);
  const manual = lineas.length ? lineas.join('\n') : null;
  const at = now();
  // Los datos de la persona ya no están en el folio: limpiarMotivo sólo puede quitar los correos que se escriban.
  const detalle = `${limpiarMotivo(reason, {})} · los datos del sitio ya se habían suprimido por plazo de conservación${alcanzado ? ' · supresión pedida al Panel de MILLA' : ''}${manual ? ` · Falta: ${lineas.join(' ')}` : ''}`;
  const [cambio] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE ${tabla} SET supresion_tipo = 'arco', updated_at = ?1, pendiente_manual = ?2,
         panel_supresion = CASE WHEN ?3 = 1 THEN 'pendiente' ELSE panel_supresion END,
         panel_supresion_at = CASE WHEN ?3 = 1 THEN ?1 ELSE panel_supresion_at END
       WHERE reference = ?4 AND suppressed_at IS NOT NULL AND supresion_tipo = 'plazo' AND panel_status IS ?5 AND pendiente_manual IS ?6`,
    ).bind(at, manual, alcanzado ? 1 : 0, reference, row.panel_status ?? null, row.pendiente_manual ?? null),
    env.DB.prepare(
      `INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail)
       SELECT ?1, ?2, 'cancelación ARCO', ?3, reference, ?4 FROM ${tabla} WHERE reference = ?5 AND supresion_tipo = 'arco' AND updated_at = ?1`,
    ).bind(at, user.id, type, detalle, reference),
    ...(tarea ? [env.DB.prepare(
      `INSERT INTO datos_bloqueados (item_type, reference, motivo, bloqueado_at, vence_at, datos)
       SELECT ?1, reference, 'arco', ?2, ?3, '{}' FROM ${tabla} WHERE reference = ?4 AND supresion_tipo = 'arco' AND updated_at = ?2
       ON CONFLICT (item_type, reference) DO UPDATE SET motivo = 'arco', vence_at = excluded.vence_at`,
    ).bind(type, at, finBloqueo(at), reference)] : []),
  ]);
  if (!cambio?.meta?.changes) {
    const ahora = await env.DB.prepare(`SELECT supresion_tipo, panel_supresion FROM ${tabla} WHERE reference = ?1`).bind(reference).first();
    // Otra pestaña la registró al mismo tiempo: ya está hecho.
    if (ahora?.supresion_tipo === 'arco') return json(200, { ok: true, pendientes: [], panel: { supresion: ahora.panel_supresion ?? null, registros: null, conservados: null } });
    throw new AdminError(409, 'El folio cambió mientras tanto. Vuelve a abrirlo.');
  }
  return pedirSupresionAlPanel(env, type, reference, tools, alcanzado ? 'pendiente' : null, lineas);
}

// Por qué no se puede pedir otra vez (409), con lo que sí se puede hacer. Una petición de hace menos de un minuto puede
// estar en vuelo (otra pestaña u otro titular; la llamada al Panel tarda a lo más 8 s): se resuelve sola en segundos. Una
// más vieja que no se confirmó, o un error, se explica como en la supresión (avisoSupresionPanel): con la conexión sin
// configurar, el cron no la reintenta hasta que se configure.
const EN_VUELO_MS = 60_000;
async function motivoSinRepedir(env, type, reference) {
  const row = await env.DB.prepare(`SELECT suppressed_at, supresion_tipo, panel_status, panel_supresion, panel_supresion_at FROM ${TABLE[type]} WHERE reference = ?1`)
    .bind(reference).first();
  if (!row) throw new AdminError(404, 'No encontramos ese folio.');
  if (row.suppressed_at && row.supresion_tipo === 'plazo') {
    return 'Este folio se suprimió por el plazo de conservación, que no se pide al Panel. Si la persona pidió la cancelación de sus datos, regístrala en el folio con «Registrar cancelación ARCO»: así también se pide al Panel.';
  }
  if (!row.suppressed_at || row.supresion_tipo !== 'arco') return 'Sólo se puede pedir otra vez en un folio suprimido por cancelación ARCO.';
  if (row.panel_supresion == null) {
    return String(row.panel_status || '').startsWith('rechazado:')
      ? `El Panel de MILLA no aceptó este folio, así que el sitio no tiene nada que pedirle: si se registró a mano allá, ${papeleraPanel(reference)}.`
      : 'Este folio no llegó al Panel de MILLA: allá no hay nada que suprimir.';
  }
  if (row.panel_supresion === 'hecho') return 'Otra petición al Panel acaba de terminar: vuelve a abrir el folio para ver el resultado.';
  const desde = Date.parse(row.panel_supresion_at || '');
  if (row.panel_supresion === 'pendiente' && Number.isFinite(desde) && Date.now() - desde < EN_VUELO_MS) {
    return 'Otra petición está pidiendo esta supresión al Panel en este momento: vuelve a abrir el folio en unos segundos para ver el resultado.';
  }
  return `No se puede pedir otra vez mientras la anterior no se confirme. ${avisoSupresionPanel(row.panel_supresion, reference)}`;
}

// El titular vuelve a pedir al Panel la supresión ARCO de un folio que el Panel ya confirmó: por ejemplo, después de quitar
// allá el vínculo de un registro que conservó por estar ligado (pendienteConservados). Es lo mismo que la receta del Box
// de docs/CLOUDFLARE.md, pero llama al Panel en el acto. La llamada es idempotente: lo ya suprimido no cambia, y la tarea
// de los conservados se actualiza o se quita según lo que responda el Panel. La interfaz no sustituye esta comprobación.
// Lo que el Panel conservó siguió en uso hasta hoy: como en cancelarTrasPlazo, el bloqueo vuelve a contar desde hoy, antes
// de llamar al Panel, para que la copia de aquí no venza antes que lo que allá se vacíe.
async function repedirSupresionPanel(request, env, user, tools) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede pedir otra vez la supresión en el Panel.');
  const d = await body(request);
  const type = itemType(d.type);
  const reference = refOf(d.ref);
  const at = now();
  const [marcada] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE ${TABLE[type]} SET panel_supresion = 'pendiente', panel_supresion_at = ?1
       WHERE reference = ?2 AND suppressed_at IS NOT NULL AND supresion_tipo = 'arco' AND panel_supresion = 'hecho'`,
    ).bind(at, reference),
    env.DB.prepare(
      `INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail)
       SELECT ?1, ?3, 'Panel de MILLA', ?4, reference, 'Supresión pedida otra vez al Panel desde la bandeja.'
       FROM ${TABLE[type]} WHERE reference = ?2 AND panel_supresion = 'pendiente' AND panel_supresion_at = ?1`,
    ).bind(at, reference, user.id, type),
    env.DB.prepare(
      `INSERT INTO datos_bloqueados (item_type, reference, motivo, bloqueado_at, vence_at, datos)
       SELECT ?1, reference, 'arco', ?2, ?3, '{}' FROM ${TABLE[type]} WHERE reference = ?4 AND panel_supresion = 'pendiente' AND panel_supresion_at = ?2
       ON CONFLICT (item_type, reference) DO UPDATE SET vence_at = excluded.vence_at`,
    ).bind(type, at, finBloqueo(at), reference),
  ]);
  if (!marcada?.meta?.changes) throw new AdminError(409, await motivoSinRepedir(env, type, reference));
  let panel = { estado: 'pendiente', registros: null, conservados: null };
  if (typeof tools?.suprimirEnPanel === 'function') {
    panel = await tools.suprimirEnPanel(env, reference, TIPO_PANEL[type], MOTIVO_PANEL);
    await auditarSistema(env, 'Panel de MILLA', type, reference, resultadoSupresionPanel(panel, reference));
  }
  const pendientes = [];
  if (panel.conservados > 0) pendientes.push(pendienteConservados(panel.conservados, reference));
  const aviso = avisoSupresionPanel(panel.estado, reference);
  if (aviso) pendientes.push(aviso);
  return json(200, { ok: true, pendientes, panel: { supresion: panel.estado, registros: panel.registros ?? null, conservados: panel.conservados ?? null, ...(panel.bloqueados ? { bloqueados: panel.bloqueados } : {}) } });
}

// Pendientes manuales de las supresiones (ARCO y plazo): la lista para la bandeja, sin datos personales.
async function manualList(env) {
  const { results } = await env.DB.prepare(
    `SELECT 'contact' AS type, reference, suppressed_at, supresion_tipo, pendiente_manual FROM contact_messages WHERE pendiente_manual IS NOT NULL
     UNION ALL
     SELECT 'advisory' AS type, reference, suppressed_at, supresion_tipo, pendiente_manual FROM advisory_requests WHERE pendiente_manual IS NOT NULL
     ORDER BY suppressed_at LIMIT ${LIMITE_LISTA}`,
  ).all();
  return json(200, { items: results || [] });
}

// El titular da por atendido lo que faltaba a mano tras una supresión. Queda en la bitácora con el texto atendido.
async function manualDone(request, env, user) {
  if (user.role !== 'titular') throw new AdminError(403, 'Sólo el titular puede dar por atendidos los pendientes de una supresión.');
  const d = await body(request);
  const type = itemType(d.type);
  const reference = refOf(d.ref);
  const row = await env.DB.prepare(`SELECT pendiente_manual FROM ${TABLE[type]} WHERE reference = ?1`).bind(reference).first();
  if (!row) throw new AdminError(404, 'No encontramos ese folio.');
  if (row.pendiente_manual == null) return json(200, { ok: true });
  // Condicionada al texto leído: si mientras tanto se agregó otra tarea, no se da por atendida sin verla.
  const upd = await env.DB.prepare(`UPDATE ${TABLE[type]} SET pendiente_manual = NULL WHERE reference = ?1 AND pendiente_manual = ?2`)
    .bind(reference, row.pendiente_manual).run();
  if (!upd?.meta?.changes) throw new AdminError(409, 'El folio cambió mientras tanto. Vuelve a abrirlo.');
  await audit(env, user.id, 'pendientes atendidos', type, reference, String(row.pendiente_manual).replace(/\n/g, ' '));
  return json(200, { ok: true });
}

// Plazo de conservación (art. 10 LFPDPPP; decisión del 22-dic-2026, ver docs/CLOUDFLARE.md): un folio cerrado se
// suprime 12 meses después de su última actividad (cambio de estado o nota interna). Cerrados: en el buzón
// «Respondido», «Archivado» y «No deseado»; en la agenda «Cancelada», «No confirmada», «Realizada» y «No asistió». Un
// folio abierto («Nuevo», «En revisión», «Por confirmar», «Confirmada») nunca se toca, por viejo que sea (si está en el
// Panel, el resumen de la bandeja lo cuenta para revisarlo: abiertoSinRevisar). Es la misma
// supresión que la bandeja, sin usuario, hasta PLAZO_LOTE folios por tipo en cada corrida. No se propaga al Panel: el cliente
// que se creó allá desde el folio puede seguir en atención (con documentos y asuntos). Si el folio llegó, pudo llegar o
// se pidió registrarlo a mano allá, queda la tarea de revisar si lo de allá sigue siendo necesario (revisionPlazoPanel).
// Lo que queda a mano (correos, la reserva de Cal.com y esa revisión) se cuenta en el resumen de la bandeja.
export const PLAZO_CONSERVACION_MESES = 12;
export const ESTADOS_CERRADOS = {
  contact: ['respondido', 'archivado', 'spam'],
  advisory: ['cancelled', 'rejected', 'completed', 'no_show'],
};
// Folios por tipo en cada corrida. El cron hace todo en una invocación, y en Workers Free D1 admite 50 consultas por
// invocación (1000 en Workers Paid): la limpieza usa a lo más 4 + 2 × PLAZO_LOTE (cada supresión es un lote, que cuenta
// como una), y deja el resto a los reintentos del Panel. Si aun así se pasa del tope, ningún folio queda a medias.
const PLAZO_LOTE = 10;
export function limiteConservacion(at) {
  const d = new Date(at.getTime());
  d.setUTCMonth(d.getUTCMonth() - PLAZO_CONSERVACION_MESES);
  return d.toISOString();
}

// Cerrado (u otro de `estados`) y sin actividad desde `?n` (el límite): ni cambio de estado ni nota interna.
const sinActividad = (type, n, estados = ESTADOS_CERRADOS[type]) => `status IN (${estados.map((s) => `'${s}'`).join(', ')})
  AND COALESCE(updated_at, created_at) < ?${n}
  AND NOT EXISTS (SELECT 1 FROM admin_notes n WHERE n.item_type = '${type}' AND n.reference = ${TABLE[type]}.reference AND n.created_at >= ?${n})`;

// Folios abiertos que llegaron, pudieron llegar o se pidió registrar a mano en el Panel y llevan más de
// PLAZO_CONSERVACION_MESES sin actividad aquí: por ejemplo, el equipo atendió (o descartó) a la persona en el Panel y el
// folio se quedó «Nuevo». El plazo nunca suprime un folio abierto y el Panel no tiene plazo propio, así que nada pediría
// revisar lo de allá. No se suprimen ni se cambian: el resumen de la bandeja los cuenta (`revision`) y
// GET /api/admin/revision los lista, sin datos personales, para que alguien decida si siguen en atención.
export const ESTADOS_ABIERTOS = {
  contact: ['nuevo', 'en_revision'],
  advisory: ['pending', 'confirmed'],
};
const abiertoSinRevisar = (type, n) => `suppressed_at IS NULL
  AND (${PANEL_ALCANZADO_SQL} OR substr(panel_status, 1, 10) = 'rechazado:') AND ${sinActividad(type, n, ESTADOS_ABIERTOS[type])}`;

async function revisionList(env) {
  const { results } = await env.DB.prepare(
    `SELECT 'contact' AS type, reference, status, COALESCE(updated_at, created_at) AS ultima FROM contact_messages WHERE ${abiertoSinRevisar('contact', 1)}
     UNION ALL
     SELECT 'advisory' AS type, reference, status, COALESCE(updated_at, created_at) AS ultima FROM advisory_requests WHERE ${abiertoSinRevisar('advisory', 1)}
     ORDER BY ultima LIMIT ${LIMITE_LISTA}`,
  ).bind(limiteConservacion(new Date())).all();
  return json(200, { items: results || [], meses: PLAZO_CONSERVACION_MESES });
}

async function suprimirPorPlazo(env, at) {
  const limite = limiteConservacion(at);
  let manuales = 0;
  for (const type of ['contact', 'advisory']) {
    const { results } = await env.DB.prepare(
      `SELECT reference, status, email_status${type === 'advisory' ? ', cal_booking_uid, requested_date, requested_time' : ''} FROM ${TABLE[type]}
       WHERE suppressed_at IS NULL AND ${sinActividad(type, 1)}
       ORDER BY updated_at LIMIT ${PLAZO_LOTE}`,
    ).bind(limite).all();
    for (const row of results || []) {
      const manual = [correosPendientes(row.email_status, row.reference)];
      if (row.cal_booking_uid) {
        manual.push(`La reserva de Cal.com del ${row.requested_date} a las ${row.requested_time} h con el folio ${row.reference} conserva nombre y correo: bórrala allá.`);
      }
      // La condición se repite al escribir: si el folio se reabrió, recibió una nota o cambió mientras tanto, no se toca.
      // La bitácora va en el mismo lote (sin usuario: la hace el sistema).
      const r = await suprimirFila(env, type, row.reference, at.toISOString(), {
        tipo: 'plazo', manual: manual.join('\n'), condicion: ` AND ${sinActividad(type, 7)}`, args: [limite],
        panel: { alcanzado: revisionPlazoPanel(row.reference), rechazado: revisionPlazoPanel(row.reference) },
        bitacora: {
          usuario: null, accion: 'supresión por plazo', falta: ' Falta: ',
          texto: `Folio «${STATUSES[type][row.status]}» sin cambios de estado ni notas por más de ${PLAZO_CONSERVACION_MESES} meses.`,
          siPanel: ' Lo que llegó al Panel de MILLA no se toca desde aquí.',
        },
      });
      if (r) manuales++;
    }
  }
  // Lo que queda a mano se cuenta en el resumen de la bandeja; también se avisa en los registros (Workers Issues), sin
  // folios ni datos personales, para que alguien lo atienda aunque no abra la bandeja.
  if (manuales) console.error('conservacion_pendiente_manual', manuales);
}

// Notas de folios ya suprimidos que todavía tienen texto: las que dejó a medias la versión anterior, que suprimía la fila
// y las notas en sentencias separadas. Es seguro porque addNote no admite notas en un folio suprimido.
const notasSinSuprimir = (type) => `(item_type = '${type}' AND EXISTS (SELECT 1 FROM ${TABLE[type]} t
  WHERE t.reference = admin_notes.reference AND t.suppressed_at IS NOT NULL))`;

// Fin del bloqueo: borra en definitiva lo que ya venció y lo anota en la bitácora de cada folio, como constancia de que se
// cumplió el plazo (art. 39 del Reglamento de la LFPDPPP). Si el folio estuvo en el Panel, deja la tarea de vaciar lo que
// se bloqueó allá en la papelera. Todo o nada: un solo lote.
async function borrarBloqueados(env, at) {
  const ahora = at.toISOString();
  const tarea = (type) => env.DB.prepare(
    `UPDATE ${TABLE[type]} SET pendiente_manual = COALESCE(pendiente_manual || char(10), '')
       || 'Terminó el bloqueo de este folio. En el Panel de MILLA, revisa en Ajustes › Papelera lo borrado con el motivo «Bloqueo ' || reference
       || '»: desde la fecha que marca ahí, usa «Suprimir datos».'
     WHERE (${PANEL_ALCANZADO_SQL} OR substr(panel_status, 1, 10) = 'rechazado:')
       AND reference IN (SELECT reference FROM datos_bloqueados WHERE item_type = '${type}' AND vence_at <= ?1)`,
  ).bind(ahora);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO admin_audit (at, user_id, action, item_type, reference, detail)
       SELECT ?1, NULL, 'fin del bloqueo', item_type, reference,
              CASE WHEN datos = '{}' THEN 'Terminó el bloqueo de lo que quedó en el Panel; aquí ya no había datos.' ELSE 'Terminó el bloqueo: los datos se borraron en definitiva.' END
       FROM datos_bloqueados WHERE vence_at <= ?1`,
    ).bind(ahora),
    tarea('contact'), tarea('advisory'),
    env.DB.prepare('DELETE FROM datos_bloqueados WHERE vence_at <= ?1').bind(ahora),
  ]);
}

// Limpieza cada hora (cron): huellas de conexión de más de 23 h (así ninguna dura más de 24 h, también en los intentos
// de acceso), intentos de acceso de más de 30 días, sesiones vencidas, notas de folios suprimidos, datos cuyo bloqueo ya
// venció y supresión por plazo de conservación. Lo fijo va en un solo lote: una consulta frente al tope por invocación.
export async function cleanup(env, at = new Date()) {
  const day = new Date(at.getTime() - 23 * 3600_000).toISOString();
  const month = new Date(at.getTime() - 30 * 24 * 3600_000).toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE contact_messages SET ip_hash = '' WHERE ip_hash != '' AND created_at < ?1").bind(day),
    env.DB.prepare("UPDATE advisory_requests SET ip_hash = '' WHERE ip_hash != '' AND created_at < ?1").bind(day),
    env.DB.prepare("UPDATE admin_login_attempts SET ip_hash = '' WHERE ip_hash != '' AND at < ?1").bind(day),
    env.DB.prepare('DELETE FROM admin_login_attempts WHERE at < ?1').bind(month),
    env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?1').bind(at.toISOString()),
    env.DB.prepare(`UPDATE admin_notes SET body = '[nota suprimida]' WHERE body != '[nota suprimida]'
      AND (${notasSinSuprimir('contact')} OR ${notasSinSuprimir('advisory')})`),
  ]);
  await borrarBloqueados(env, at);
  await suprimirPorPlazo(env, at);
}

const CAMBIO_OBLIGATORIO = 'Cambia tu contraseña para continuar.';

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
  if (pathname === '/api/admin/session' && m === 'GET') {
    const { mustChange, ...datos } = user;
    return json(200, { user: datos, mustChange });
  }
  if (pathname === '/api/admin/password' && m === 'POST') return changePassword(request, env, user, ipHash);
  // Contraseña inicial (alta desde el Box o desde «Mi cuenta», o restablecimiento): hasta cambiarla sólo se puede
  // consultar la sesión, cambiar la contraseña y salir. La interfaz no sustituye esta comprobación.
  if (user.mustChange) return json(403, { ok: false, error: CAMBIO_OBLIGATORIO, message: CAMBIO_OBLIGATORIO, mustChange: true });
  if (pathname === '/api/admin/summary' && m === 'GET') return summary(env);
  if (pathname === '/api/admin/items' && m === 'GET') return list(env, { type: url.searchParams.get('type'), status: url.searchParams.get('status') }, user);
  if (pathname === '/api/admin/items' && m === 'POST') return list(env, await body(request), user);
  if (pathname === '/api/admin/item' && m === 'GET') return detail(env, url, user);
  if (pathname === '/api/admin/item/status' && m === 'POST') return setStatus(request, env, user, tools);
  if (pathname === '/api/admin/item/note' && m === 'POST') return addNote(request, env, user);
  if (pathname === '/api/admin/item/suppress' && m === 'POST') return suppress(request, env, user, tools);
  if (pathname === '/api/admin/item/panel-supresion' && m === 'POST') return repedirSupresionPanel(request, env, user, tools);
  if (pathname === '/api/admin/manual' && m === 'GET') return manualList(env);
  if (pathname === '/api/admin/revision' && m === 'GET') return revisionList(env);
  if (pathname === '/api/admin/item/manual' && m === 'POST') return manualDone(request, env, user);
  if (pathname === '/api/admin/export' && m === 'GET') return exportCsv(env, url, user);
  if (pathname === '/api/admin/users' && m === 'GET') return users(env, user);
  if (pathname === '/api/admin/users' && m === 'POST') return addUser(request, env, user);
  if (pathname === '/api/admin/users/active' && m === 'POST') return setUserActive(request, env, user);
  throw new AdminError(404, 'Recurso no encontrado.');
}
