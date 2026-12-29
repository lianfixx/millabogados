// MILLA ABOGADOS · Bandeja privada (sin dependencias).
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, kids = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of [].concat(kids)) if (c != null) n.append(c);
    return n;
  };

  const STATUS = {
    contact: { nuevo: 'Nuevo', en_revision: 'En revisión', respondido: 'Respondido', archivado: 'Archivado', spam: 'No deseado' },
    advisory: { pending: 'Por confirmar', confirmed: 'Confirmada', rejected: 'No confirmada', cancelled: 'Cancelada', completed: 'Realizada', no_show: 'No asistió' },
  };
  const RECIPIENT = { erika: 'Abogada Titular', socios: 'Socio Director', ambos: 'Coordinación conjunta' };
  // Resultado de la entrega al Panel de MILLA (ver src/worker.js, panel_status): 'error:<código HTTP>' o
  // 'error:red|tiempo|interno|respuesta'. El código se muestra para distinguir un corte pasajero de uno que no se
  // arregla solo (401 o 404: revisar la conexión).
  const PANEL_ERR = { red: 'sin conexión', tiempo: 'sin respuesta a tiempo', interno: 'error interno', respuesta: 'respuesta inesperada', sin_configurar: 'conexión sin configurar', tipo: 'tipo de folio desconocido' };
  const panelCode = (s) => String(s).slice(String(s).indexOf(':') + 1);
  const panelErr = (s) => {
    const c = panelCode(s);
    if (Object.prototype.hasOwnProperty.call(PANEL_ERR, c)) return PANEL_ERR[c];
    return /^\d{3}$/.test(c) ? `error ${c}` : c;
  };
  // Folios que no se envían al Panel mientras tengan ese estado (BUZON_VIGENTE y CITA_VIGENTE en src/admin.js), y
  // errores tras los que el folio no llegó allá (PANEL_NO_LLEGO); con cualquier otro error pudo llegar.
  const NO_SE_ENVIA = { contact: ['spam', 'archivado'], advisory: ['cancelled', 'rejected'] };
  const PANEL_NO_LLEGO = ['error:400', 'error:401', 'error:404', 'error:503'];
  const isErr = (s) => typeof s === 'string' && s.startsWith('error:');
  const panelAlcanzado = (s) => s === 'entregado' || (isErr(s) && !PANEL_NO_LLEGO.includes(s));
  // Entrega al Panel de un folio. Un folio suprimido nunca se entrega, y uno «No deseado», «Archivado», «Cancelada» o
  // «No confirmada» tampoco mientras siga así: no se dice que se reintentará. Un folio que el Panel rechazó se registra a
  // mano allá con el folio en las notas: tras la supresión aquí sólo queda el folio para encontrarlo. Suprimido por plazo,
  // lo registrado a mano se revisa antes (revisionPlazoPanel en src/admin.js: la persona puede ser ya cliente); por
  // cancelación ARCO, se suprime.
  const panelText = (it, type) => {
    const s = it.panel_status; const at = it.panel_at;
    const ultimo = isErr(s) ? ` (último intento: ${panelErr(s)}${at ? ', ' + dt(at) : ''})` : '';
    if (s === 'entregado') return `Registrado${at ? ' · ' + dt(at) : ''}`;
    if (s && s.startsWith('rechazado:')) {
      if (!it.suppressed_at) return `El Panel no lo aceptó (${panelErr(s)}): regístralo a mano allá, con el folio en las notas para poder encontrarlo después`;
      return it.supresion_tipo === 'plazo'
        ? `El Panel no lo aceptó (${panelErr(s)}). Si se registró a mano, revisa allá si todavía es necesario: quedó como tarea a mano`
        : `El Panel no lo aceptó (${panelErr(s)}). Si se registró a mano, bórralo allá con el motivo «Bloqueo» y este folio`;
    }
    if (s && s.startsWith('omitido')) return 'No se envió';
    if (it.suppressed_at) {
      return panelAlcanzado(s)
        ? `No se confirmó si llegó${ultimo}; ya no se reintenta porque los datos se suprimieron`
        : `No se envió: los datos se suprimieron${ultimo}`;
    }
    if (NO_SE_ENVIA[type].includes(it.status)) return `No se enviará mientras esté «${label(type, it.status)}»${ultimo}`;
    if (!s) return 'Pendiente de enviar';
    return `Se reintentará en la próxima hora${ultimo}`;
  };
  // Si el último cambio de estado hecho aquí ya se ve en el Panel (panel_estado, migración 0007).
  const panelEstText = (it) => {
    const s = it.panel_estado; const at = it.panel_estado_at ? ` · ${dt(it.panel_estado_at)}` : '';
    if (!s || it.suppressed_at) return '';
    if (s === 'hecho') return `Actualizado${at}`;
    if (s === 'sin_registros') return 'Allá ya no hay un registro vigente de este folio';
    if (s === 'pendiente') return 'Se avisará en la próxima hora';
    if (s === 'error:sin_configurar') return 'Pendiente: la conexión con el Panel no está configurada en el sitio; cámbialo también allá';
    if (s.startsWith('rechazado:')) return `El Panel no aceptó el cambio (${panelErr(s)}): hazlo también allá`;
    return `Todavía no se actualiza (${panelErr(s)}); se reintenta cada hora`;
  };
  const panelBrief = (status) => {
    if (!status) return '';
    if (status === 'entregado') return 'registrado';
    if (status.startsWith('rechazado:')) return `rechazado, ${panelErr(status)}`;
    if (status.startsWith('error:')) return panelErr(status);
    return status;
  };
  // Supresión ARCO de un folio que llegó (o pudo llegar) al Panel: el sitio pide al Panel que vacíe lo creado desde ese
  // folio (panel_supresion: 'pendiente', 'hecho' o 'error:<código>'). El cron la reintenta cada hora, salvo si la
  // conexión con el Panel no está configurada en el sitio. La supresión por plazo de conservación no se pide al Panel.
  // El Panel no toca lo creado desde el folio que el despacho ya ligó a otros registros (por ejemplo, la ficha de un
  // cliente con un asunto): responde «hecho» con «conservados» = k y el sitio deja una tarea a mano con esa cifra.
  const panelSupText = (it, history) => {
    const s = it.panel_supresion; const at = it.panel_supresion_at;
    if (!s) {
      // Mismo criterio que el backend (suprimirPorPlazo): llegó, pudo llegar o se pidió registrarlo a mano.
      const enPanel = panelAlcanzado(it.panel_status) || String(it.panel_status || '').startsWith('rechazado:');
      return it.suppressed_at && it.supresion_tipo === 'plazo' && enPanel
        ? 'No se pidió: la supresión por plazo de conservación no toca el Panel; quedó como tarea a mano revisar si lo de allá sigue siendo necesario'
        : '';
    }
    if (s === 'pendiente') return 'Se pedirá al Panel en la próxima hora';
    if (s === 'hecho') {
      const { k, atendido, vacio } = conservadosPanel(it, history);
      const cuando = at ? ' · ' + dt(at) : '';
      // Siempre empieza con «Borrado también en el Panel» cuando no quedó nada allá: es la frase que el aviso de una
      // supresión sin confirmar pide buscar antes de responder a la persona (avisoSupresionPanel en src/admin.js).
      const b = enPapeleraPanel(history);
      if (!k) return vacio ? `Borrado también en el Panel: allá no había registros de este folio${cuando}`
        : `Borrado también en el Panel${b ? `; ${b === 1 ? '1 registro quedó bloqueado' : `${fmt(b)} registros quedaron bloqueados`} en su papelera hasta la fecha que marca allá` : ''}${cuando}`;
      if (atendido) {
        return k === 1
          ? `Borrado en el Panel, salvo 1 registro que ya estaba ligado a otros (por ejemplo, a un asunto) o tenía documentos; su revisión se marcó como atendida${cuando}`
          : `Borrado en el Panel, salvo ${fmt(k)} registros que ya estaban ligados a otros (por ejemplo, a un asunto) o tenían documentos; su revisión se marcó como atendida${cuando}`;
      }
      return k === 1
        ? `Borrado en el Panel, salvo 1 registro que ya está ligado a otros (por ejemplo, a un asunto) o tiene documentos: revísalo allá${cuando}`
        : `Borrado en el Panel, salvo ${fmt(k)} registros que ya están ligados a otros (por ejemplo, a un asunto) o tienen documentos: revísalos allá${cuando}`;
    }
    if (s === 'error:sin_configurar') return `Pendiente: la conexión con el Panel no está configurada en el sitio; se pedirá en cuanto se configure${at ? ' (último intento: ' + dt(at) + ')' : ''}`;
    if (isErr(s)) return `Se reintentará en la próxima hora (último intento: ${panelErr(s)}${at ? ', ' + dt(at) : ''})`;
    return 'Estado sin reconocer: revisa el historial del folio';
  };
  // Bloqueo de un folio suprimido (datos_bloqueados, src/admin.js): sólo llegan las fechas, nunca los datos.
  // Lo que el Panel bloqueó en su papelera cuenta desde el día en que respondió y allá se vacía a mano.
  const bloqueoText = (b, history, tipo) => {
    if (b?.hasta) {
      const alla = enPapeleraPanel(history) > 0;
      const aqui = b.vacio ? 'Aquí ya no hay datos.' : 'Nadie puede ver ni usar los datos desde aquí, y ese día se borran solos.';
      const panel = alla ? ' Lo bloqueado en la papelera del Panel tiene allá su propia fecha y se vacía a mano.' : '';
      const dile = tipo !== 'arco' ? '' : ` En la respuesta a la persona, dile ${alla ? 'la fecha más tardía de las dos' : 'esta fecha'}.`;
      return `Hasta el ${fecha(b.hasta)}. ${aqui}${panel}${dile}`;
    }
    const fin = (history || []).find((h) => h.action === 'fin del bloqueo' && /borraron en definitiva/.test(h.detail || ''));
    return fin ? `Terminó: los datos se borraron en definitiva el ${fecha(fin.at)}` : '';
  };
  // Cuántos registros conservó el Panel por estar ligados o tener documentos según su respuesta más reciente. El sitio no guarda la cifra
  // aparte. Mientras la revisión está pendiente, sale de la tarea a mano («Panel de MILLA: k registros del folio … no se
  // suprimieron…», pendienteConservados en src/admin.js), que el backend cambia o quita con cada respuesta del Panel.
  // Sin esa tarea, sale del resultado más reciente del Panel en la bitácora (resultadoSupresionPanel en src/admin.js,
  // también tras una entrega simultánea), aunque diga 0: después de volver a pedir la supresión, una respuesta anterior
  // ya no vale. Sólo cuentan esas entradas del sistema; no el motivo que escribe el titular, ni los avisos de una
  // supresión sin confirmar, ni las peticiones sin resultado: «Supresión pedida otra vez al Panel desde la bandeja.» (el
  // botón, repedirSupresionPanel en src/admin.js) y «Supresión pedida de nuevo al Panel desde el Box…» (la receta de
  // docs/CLOUDFLARE.md). RESULTADO_PANEL está anclado al inicio. La revisión se da por atendida sólo si después de ese
  // resultado hay una entrada «pendientes atendidos» con la tarea. `vacio`: el Panel confirmó que no tenía registros.
  const TAREA_CONSERVADOS = /Panel de MILLA: (\d+) registros? del folio \S+ no se suprimi/;
  const RESULTADO_PANEL = /^(?:Entrega simultánea a la supresión en la bandeja\. )?(?:Datos suprimidos también en el Panel de MILLA|El Panel de MILLA no suprimió|(El Panel de MILLA confirmó que no tiene registros))/;
  const ligadosEn = (texto) => {
    for (const frase of String(texto || '').split(/[.;\n]/)) {
      if (!/\bligad/i.test(frase) || !/\bregistros?\b/i.test(frase)) continue;
      const m = /(\d+)\s+registros\b/i.exec(frase);
      return m ? Number(m[1]) : 1;
    }
    return 0;
  };
  // Cuántos registros dejó el Panel bloqueados en su papelera, según su respuesta más reciente («…; 1 quedó bloqueado en su
  // papelera», resultadoSupresionPanel en src/admin.js).
  const enPapeleraPanel = (history) => {
    const r = [...(history || [])].reverse().find((h) => h.action === 'Panel de MILLA' && RESULTADO_PANEL.test(h.detail || ''));
    return Number(/; (\d+) qued(?:ó|aron) bloquead/.exec(r?.detail || '')?.[1]) || 0;
  };
  const conservadosPanel = (it, history) => {
    for (const t of manualLines(it.pendiente_manual)) {
      const m = t.startsWith('Panel de MILLA: ') ? TAREA_CONSERVADOS.exec(t) : null;
      if (m && Number(m[1]) > 0) return { k: Number(m[1]), atendido: false, vacio: false };
    }
    const hist = history || [];
    for (let i = hist.length - 1; i >= 0; i--) {
      const r = hist[i].action === 'Panel de MILLA' ? RESULTADO_PANEL.exec(hist[i].detail || '') : null;
      if (!r) continue;
      const k = ligadosEn(hist[i].detail);
      const atendido = k > 0 && hist.slice(i + 1).some((h) => h.action === 'pendientes atendidos' && TAREA_CONSERVADOS.test(h.detail || ''));
      return { k, atendido, vacio: !k && Boolean(r[1]) };
    }
    return { k: 0, atendido: false, vacio: false };
  };
  // Confirmación de «Pedir otra vez al Panel». El Panel no cuenta como vínculo un registro que está en su papelera
  // (linkedWhere filtra status <> 'deleted'), y conserva los que tienen documentos (lib/intake-suprimir.ts del Panel). Si la
  // revisión ya se marcó como atendida (por ejemplo, porque se decidió conservarlos por una causa del art. 25), se advierte.
  const confirmRepedir = (atendido) => [
    'El Panel de MILLA suprimirá los registros de este folio que ya no estén ligados a otros registros ni tengan documentos. Lo que esté en la papelera del Panel ya no cuenta como vínculo: si el asunto que ligaba al cliente está en la papelera, el cliente se suprime.',
    'Los que el equipo haya editado quedan bloqueados 5 años en su papelera; los demás se vacían y no se puede deshacer. Lo que ya está bloqueado no se toca. Aquí el bloqueo vuelve a contar 5 años desde hoy: la ficha dirá la fecha nueva.',
    atendido ? 'La revisión de estos registros ya se marcó como atendida, por ejemplo porque se decidió conservarlos por una causa del artículo 25 de la LFPDPPP. Sigue sólo si esa decisión cambió.' : null,
    '¿Continuar?',
  ].filter(Boolean).join('\n\n');
  // Mensaje tras pedirla otra vez. Si el Panel no la confirmó, el motivo y si el sistema la reintenta (con la conexión sin
  // configurar, no) llegan en r.pendientes (avisoSupresionPanel en src/admin.js): aquí no se promete nada.
  const textoRepedido = (r) => {
    const k = Number(r?.panel?.conservados) || 0;
    if (r?.panel?.supresion !== 'hecho') return 'Supresión pedida.';
    const b = Number(r?.panel?.bloqueados) || 0;
    if (k === 0 && b) return `Supresión pedida. En la papelera del Panel ${b === 1 ? 'queda 1 registro bloqueado' : `quedan ${fmt(b)} registros bloqueados`}; allá dice hasta cuándo.`;
    if (k === 0) return 'Supresión pedida. El Panel ya no conserva registros de este folio.';
    return k === 1 ? 'Supresión pedida. El Panel todavía conserva 1 registro porque sigue ligado a otros o tiene documentos.' : `Supresión pedida. El Panel todavía conserva ${fmt(k)} registros porque siguen ligados a otros o tienen documentos.`;
  };
  // Correos del folio (email_status en src/worker.js): 'firma:<estado>;acuse:<estado>'. El acuse queda «omitido» si en
  // las últimas 24 horas otro folio de ese correo ya lo envió o lo tiene reservado (pudo salir o no). Nunca se muestra el
  // código tal cual.
  const CORREO = {
    sent: 'enviado',
    failed: 'no se pudo enviar',
    not_configured: 'no se envió (correo sin configurar)',
    omitido: 'no se envió: en las últimas 24 horas ya se envió o se intentó enviar uno a este correo',
    // El acuse se reserva antes de enviarlo (enviarAcuse en src/worker.js) y el resultado reemplaza la reserva. Si la
    // reserva se queda, la invocación se cortó antes de anotar el resultado: antes o después de que Resend lo aceptara.
    reservado: 'enviándose; si sigue así después de unos minutos, no se confirmó el envío y pudo salir o no (revísalo en Resend), y este correo no recibirá otro acuse en 24 horas',
  };
  const correoText = (it) => {
    const raw = String(it.email_status || '').trim();
    if (!raw) {
      // Al suprimir se borra el estado de los correos; sin supresión, sólo falta si el envío se interrumpió o sigue en curso.
      return it.suppressed_at ? '' : 'Sin registro del envío. Si el folio tiene más de unos minutos, revisa si el aviso llegó al buzón de la firma';
    }
    const partes = {};
    for (const p of raw.split(';')) {
      const i = p.indexOf(':');
      if (i > 0) partes[p.slice(0, i).trim()] = p.slice(i + 1).trim();
    }
    const estado = (k) => {
      const v = partes[k];
      // Sólo con el acuse reservado falta la firma: el resultado de los dos correos se anota junto, al final del envío.
      if (!v) return k === 'firma' ? 'sin registro (si el folio tiene más de unos minutos, revisa si el aviso llegó al buzón de la firma)' : 'sin registro';
      return Object.prototype.hasOwnProperty.call(CORREO, v) ? CORREO[v] : 'estado sin reconocer';
    };
    return `Aviso a la firma: ${estado('firma')} · Acuse a la persona: ${estado('acuse')}`;
  };
  // Reserva en Cal.com de una cita (cal_status en src/worker.js). El consejo de confirmar a mano sólo se da mientras
  // la cita sigue «Por confirmar».
  const calText = (it) => {
    const s = String(it.cal_status || '').trim();
    const porConfirmar = it.status === 'pending';
    if (!s) {
      return it.suppressed_at ? '' : 'Sin registro de la reserva. Si la solicitud tiene más de unos minutos, revisa en Cal.com si se creó';
    }
    if (s === 'created') {
      if (porConfirmar) return 'Reserva creada; confírmala en Cal.com';
      // Cambiar el estado en la bandeja no toca la reserva (src/admin.js sólo la cancela al suprimir los datos).
      return it.status === 'cancelled' || it.status === 'rejected'
        ? 'Reserva creada. Cancelar o no confirmar la cita aquí no la cambia en Cal.com: cancélala allá si sigue activa'
        : 'Reserva creada';
    }
    if (s === 'failed') return `No se pudo crear la reserva${porConfirmar ? ': confirma la cita a mano' : ''}`;
    if (s === 'not_configured') return `Sin conexión configurada; no se creó la reserva${porConfirmar ? ': confirma la cita a mano' : ''}`;
    if (s === 'sin_consulta') {
      return porConfirmar
        ? 'Cal.com no respondió al consultar los horarios y no se creó la reserva. Este horario no se comparó con el calendario: verifica que esté libre antes de confirmar'
        : 'Cal.com no respondió al consultar los horarios y no se creó la reserva';
    }
    return 'Estado sin reconocer: revisa la reserva en Cal.com';
  };
  const SUPRESION = { arco: 'cancelación ARCO', plazo: 'plazo de conservación' };
  const FIELDS = {
    contact: [['category', 'Tipo'], ['matter', 'Materia'], ['email', 'Correo'], ['phone', 'Teléfono'], ['related_parties', 'Personas o empresas relacionadas'], ['source', 'Origen'], ['created_at', 'Recibido'], ['email_status', 'Correos'], ['panel', 'Panel de MILLA'], ['panel_est', 'Estado en el Panel'], ['suppressed_at', 'Datos suprimidos'], ['bloqueo', 'Bloqueo'], ['panel_sup', 'Supresión en el Panel']],
    advisory: [['recipient', 'Atención'], ['topic', 'Tema'], ['when', 'Horario solicitado'], ['email', 'Correo'], ['phone', 'Teléfono'], ['related_parties', 'Personas o empresas relacionadas'], ['source', 'Origen'], ['created_at', 'Recibida'], ['cal_status', 'Cal.com'], ['email_status', 'Correos'], ['panel', 'Panel de MILLA'], ['panel_est', 'Estado en el Panel'], ['suppressed_at', 'Datos suprimidos'], ['bloqueo', 'Bloqueo'], ['panel_sup', 'Supresión en el Panel']],
  };
  const SESSION_ENDED = 'sesión';
  const MUST_CHANGE = 'cambio-obligatorio';
  const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const fmt = (n) => new Intl.NumberFormat('es-MX').format(n);

  const dt = (iso) => (iso ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(new Date(iso)) : '');
  const fecha = (iso) => new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' }).format(new Date(iso));
  const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '');
  // Object.hasOwn requiere Safari 15.4; hasOwnProperty funciona en cualquier navegador.
  const label = (type, s) => (Object.prototype.hasOwnProperty.call(STATUS[type], s) ? STATUS[type][s] : s);

  async function api(path, opts = {}) {
    let res;
    try {
      res = await fetch(path, {
        method: opts.method || 'GET', credentials: 'same-origin', signal: opts.signal,
        headers: opts.body ? { 'content-type': 'application/json', accept: 'application/json' } : { accept: 'application/json' },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new Error('No hay conexión. Revisa tu internet e intenta de nuevo.');
    }
    let data = {};
    try { data = await res.json(); } catch { /* vacío */ }
    if (res.status === 401 && !opts.allow401) { showLogin('Tu sesión terminó. Vuelve a entrar.'); throw new Error(SESSION_ENDED); }
    // Contraseña inicial sin cambiar: el servidor no atiende nada más hasta cambiarla.
    if (res.status === 403 && data.mustChange) { forcePasswordChange(data.user); throw new Error(MUST_CHANGE); }
    if (!res.ok) {
      const err = new Error(data.message || 'No fue posible completar la acción.');
      err.status = res.status;
      throw err;
    }
    return data;
  }
  const say = (node, kind, text) => { node.className = `msg ${kind}`; node.textContent = text; };
  const quiet = (err) => err.message === SESSION_ENDED || err.message === MUST_CHANGE || err.name === 'AbortError';
  const needsChange = (s) => Boolean(s && (s.mustChange || (s.user && s.user.mustChange)));

  const state = { user: null, type: 'advisory', status: '', q: '', current: null, timer: null, listSeq: 0, listAbort: null, detailSeq: 0, vista: 0, fallo: 0, mustChange: false };
  const announce = (text) => { $('[data-announce]').textContent = text; };

  // ---------- Turnstile en el acceso ----------
  let tsPromise;
  const loadTurnstile = () => (tsPromise ||= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = el('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true, defer: true });
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
    s.onerror = () => { s.remove(); reject(new Error('turnstile')); };
    setTimeout(() => reject(new Error('turnstile-timeout')), 10000);
    document.head.append(s);
  }).catch((err) => { tsPromise = undefined; throw err; }));
  // AbortSignal.timeout no existe antes de Safari/iOS 16: ahí se usa un AbortController con temporizador.
  const timeoutSignal = (ms) => {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), ms);
    return ctrl.signal;
  };
  const login = { state: 'cargando', token: '', widget: undefined, error: '' };
  // El aviso de error de la verificación siempre lleva su botón «Reintentar», también después de showLogin('') o de un envío.
  const showTsError = (text) => {
    if (text) login.error = text;
    const msg = $('[data-login-form] .msg');
    msg.replaceChildren(login.error, ' ', el('button', { type: 'button', class: 'link', text: 'Reintentar', onclick: () => { msg.textContent = ''; msg.className = 'msg'; login.state = 'cargando'; mountLoginTurnstile(); } }));
    msg.className = 'msg err';
  };
  // Qué pasa con la verificación, según la familia del código de Turnstile (el mismo criterio que el sitio, app.js). Va en
  // su propia línea, bajo la verificación, para no borrar el error de un acceso anterior.
  const TS_LISTA = 'Verificación lista.';
  const TS_FALTA = 'La verificación de seguridad todavía no termina. En cuanto diga «Verificación lista», pulsa «Entrar» otra vez.';
  const avisoTs = (kind, text) => { const p = $('[data-ts-msg]'); if (p) { p.className = `hint ${kind}`; p.textContent = text; } };
  const mensajeTs = (code) => {
    const f = Math.floor(Number(code) / 1000);
    if (f === 300 || f === 600) return 'No pudimos confirmar que eres una persona. Recarga la página o prueba con otro navegador.';
    if (f === 110 || f === 400) return 'La verificación está mal configurada en Cloudflare: avisa a quien administra el sitio.';
    if (f === 200) return 'La verificación no pudo cargarse. Revisa tu conexión o desactiva el bloqueador de contenido y recarga la página.';
    return 'No se pudo completar la verificación. Recarga la página para volver a intentarlo.';
  };
  async function mountLoginTurnstile() {
    const slot = $('[data-turnstile]');
    let config;
    try {
      const r = await fetch('/api/config', { headers: { accept: 'application/json' }, signal: timeoutSignal(8000) });
      if (!r.ok) throw new Error('config');
      config = await r.json();
    } catch {
      login.state = 'error';
      showTsError('No se pudo preparar la verificación de seguridad.');
      return;
    }
    if (!config.turnstileSiteKey) { login.state = 'apagado'; slot.closest('.turnstile-field')?.remove(); return; }
    login.state = 'activo';
    try {
      const ts = await loadTurnstile();
      login.widget = ts.render(slot, {
        sitekey: config.turnstileSiteKey, action: 'bandeja', language: 'es', theme: 'light',
        // «flexible» mide como mínimo 300 px; en pantallas más angostas se usa el tamaño compacto.
        size: slot.clientWidth && slot.clientWidth < 300 ? 'compact' : 'flexible',
        'refresh-expired': 'auto', 'refresh-timeout': 'auto', retry: 'auto', 'response-field': false,
        callback: (t) => {
          login.token = t; avisoTs('', TS_LISTA);
          const m = $('[data-login-form] .msg');
          if (m?.textContent === TS_FALTA) { m.className = 'msg'; m.textContent = ''; }
        },
        'expired-callback': () => { login.token = ''; },
        'timeout-callback': () => { login.token = ''; avisoTs('', 'La verificación tardó demasiado. Vuelve a marcarla.'); },
        'before-interactive-callback': () => avisoTs('', 'Marca la casilla de verificación para poder entrar.'),
        'unsupported-callback': () => avisoTs('err', 'Tu navegador no permite completar la verificación. Actualízalo o prueba con otro.'),
        'error-callback': (code) => { login.token = ''; avisoTs('err', mensajeTs(code)); },
      });
    } catch {
      login.state = 'error';
      showTsError('No se pudo cargar la verificación de seguridad.');
    }
  }
  const resetLoginTurnstile = () => { login.token = ''; avisoTs('', ''); if (window.turnstile && login.widget !== undefined) window.turnstile.reset(login.widget); };

  // En un equipo compartido, lo que escribió o vio la cuenta anterior no se queda en la página para la siguiente:
  // formularios de «Mi cuenta» (la contraseña inicial de una cuenta nueva va en un campo de texto), sus avisos, la
  // lista de cuentas, la lista de folios y el detalle abierto.
  function clearSession() {
    state.listAbort?.abort(); state.listSeq++; state.detailSeq++; state.current = null; clearTimeout(state.timer);
    $('[data-password-form]').reset(); $('[data-user-form]').reset();
    document.querySelectorAll('[data-account] .msg').forEach((m) => { m.className = 'msg'; m.textContent = ''; });
    $('[data-users-list]').replaceChildren();
    $('[data-list]').replaceChildren(); $('[data-list]').removeAttribute('aria-busy');
    // La siguiente persona que entre en este equipo empieza en «Citas» y sin saber si hay mensajes guardados.
    markTab('advisory'); $('[data-tab="contact"]').hidden = true;
    document.querySelectorAll('[data-count]').forEach((c) => { c.textContent = ''; });
    for (const sel of ['[data-panel-note]', '[data-manual-note]', '[data-revision-note]']) { const n = $(sel); n.hidden = true; n.replaceChildren(); }
    const am = $('[data-app-msg]'); am.hidden = true; am.textContent = '';
    $('[data-announce]').textContent = '';
    $('[data-q]').value = ''; state.q = ''; state.status = '';
  }

  function showLogin(message) {
    setForced(false);
    const dlg = $('[data-account]');
    if (dlg.open) dlg.close();
    clearSession();
    $('[data-app]').hidden = true; $('[data-who]').hidden = true; $('[data-login]').hidden = false;
    const m = $('[data-login-form] .msg');
    if (message) say(m, 'err', message);
    else if (login.state === 'error') showTsError();
    else { m.className = 'msg'; m.textContent = ''; }
    $('#login-email').focus();
  }

  // ---------- Cambio obligatorio de la contraseña inicial ----------
  // Si el servidor lo pide (mustChange en /api/admin/session o en un 403 de cualquier ruta), no se muestra la lista:
  // se abre «Mi cuenta» sólo con el formulario de contraseña y la opción de salir, sin «Cerrar».
  function setForced(on) {
    state.mustChange = on;
    const dlg = $('[data-account]');
    $('[data-account-close]').hidden = on;
    $('[data-force-note]').hidden = !on;
    $('[data-force-exit]').hidden = !on;
    const fm = $('[data-force-msg]'); fm.className = 'msg'; fm.textContent = '';
    if (on) { $('[data-users]').hidden = true; dlg.setAttribute('aria-describedby', 'account-force-note'); }
    else dlg.removeAttribute('aria-describedby');
  }
  function forcePasswordChange(user) {
    if (user) state.user = user;
    state.listAbort?.abort(); state.listSeq++; state.detailSeq++;
    setForced(true);
    $('[data-login]').hidden = true; $('[data-app]').hidden = true;
    $('[data-who]').hidden = !state.user;
    if (state.user) $('[data-who-name]').textContent = state.user.name;
    $('[data-login-form]').reset();
    const dlg = $('[data-account]');
    if (!dlg.open) dlg.showModal();
    $('#pw-current').focus();
  }

  function showApp() {
    $('[data-login]').hidden = true; $('[data-app]').hidden = false; $('[data-who]').hidden = false;
    $('[data-who-name]').textContent = state.user.name;
    $('[data-users]').hidden = state.user.role !== 'titular';
    fillStatusFilter(); refresh();
  }

  // Deja marcada la pestaña de ese tipo y vacío el detalle. «Mensajes» sólo se ve si hay mensajes guardados del formulario
  // que se retiró (lo decide refresh con el resumen) o si se abrió uno desde los pendientes.
  function markTab(type) {
    const t = $(`[data-tab="${type}"]`);
    state.type = type; t.hidden = false;
    document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    $('[data-list]').setAttribute('aria-labelledby', t.id);
    $('[data-detail]').replaceChildren(el('p', { class: 'empty', text: type === 'contact' ? 'Elige un mensaje para ver el detalle.' : 'Elige una cita para ver el detalle.' }));
  }

  // Cambia entre «Citas» y «Mensajes» (también desde «Abrir folio» en las tareas a mano y en la revisión de lo conservado).
  function selectTab(type) {
    state.status = ''; state.current = null; state.detailSeq++;
    $('[data-app-msg]').hidden = true;
    markTab(type);
    $('[data-list]').replaceChildren(el('p', { class: 'empty pad', text: 'Cargando…' }));
    fillStatusFilter(); refresh();
  }

  function fillStatusFilter() {
    const sel = $('[data-status]');
    sel.replaceChildren(el('option', { value: '', text: 'Todos los estados' }),
      ...Object.entries(STATUS[state.type]).map(([v, t]) => el('option', { value: v, text: t })));
    sel.value = state.status;
    $('[data-export]').href = `/api/admin/export?type=${state.type}`;
  }

  // Panel de MILLA (resumen de /api/admin/summary): folios que no han llegado y supresiones que el Panel no ha
  // confirmado. Sólo se muestra si hay algo, para que un corte de la conexión se vea sin abrir cada folio.
  function renderPanelNote(p) {
    const note = $('[data-panel-note]');
    const c = (p && p.contact) || {}; const a = (p && p.advisory) || {}; const sp = (p && p.supresion) || {};
    const pend = num(c.pendientes) + num(a.pendientes);
    const errs = num(c.errores) + num(a.errores);
    const rech = num(c.rechazados) + num(a.rechazados);
    const sup = num(sp.pendientes) + num(sp.errores);
    const est = num(p && p.estados);
    if (!pend && !errs && !rech && !sup && !est) { note.hidden = true; note.textContent = ''; return; }
    const parts = [];
    if (pend) parts.push(`${fmt(pend)} ${pend === 1 ? 'folio' : 'folios'} por enviar`);
    if (errs) parts.push(`${fmt(errs)} con error`);
    if (rech) parts.push(`${fmt(rech)} ${rech === 1 ? 'rechazado (regístralo a mano allá, con el folio en las notas)' : 'rechazados (regístralos a mano allá, con el folio en las notas)'}`);
    // Sin decir «se reintenta cada hora»: si la conexión no está configurada en el sitio, no se reintenta.
    if (sup) parts.push(`${fmt(sup)} ${sup === 1 ? 'supresión sin confirmar' : 'supresiones sin confirmar'}`);
    if (est) parts.push(`${fmt(est)} ${est === 1 ? 'cambio de estado que allá todavía no se ve' : 'cambios de estado que allá todavía no se ven'}`);
    const u = p && p.ultimo;
    const last = (pend || errs || rech) && u && u.at ? ` Último intento de envío: ${dt(u.at)}${u.estado ? ` (${panelBrief(u.estado)})` : ''}.` : '';
    note.textContent = `Panel de MILLA: ${parts.join(' · ')}.${last}`;
    note.hidden = false;
  }

  // Lo que una supresión (cancelación ARCO o plazo de conservación) no pudo hacer sola y falta hacer a mano: correos
  // del buzón de la firma, la reserva de Cal.com o lo que el equipo registró aparte en el Panel. Se cuenta arriba de
  // las pestañas hasta que el titular lo marca como atendido (pendiente_manual en src/admin.js).
  function renderManualNote(n) {
    const note = $('[data-manual-note]');
    const count = num(n);
    if (!count) { note.hidden = true; note.replaceChildren(); return; }
    note.replaceChildren(
      `${fmt(count)} ${count === 1 ? 'supresión de datos tiene' : 'supresiones de datos tienen'} tareas por hacer a mano. `,
      el('button', { type: 'button', class: 'link', text: 'Ver cuáles', onclick: () => showManual() }),
    );
    note.hidden = false;
  }
  const manualLines = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);

  async function markManualDone(type, ref, btn, msg) {
    btn.disabled = true; msg.className = 'msg'; msg.textContent = '';
    try {
      await api('/api/admin/item/manual', { method: 'POST', body: { type, ref } });
      return true;
    } catch (err) {
      if (!quiet(err)) say(msg, 'err', err.message);
      btn.disabled = false;
      return false;
    }
  }

  async function showManual(notice) {
    const seq = ++state.detailSeq;
    state.current = null;
    document.querySelectorAll('.item').forEach((b) => b.setAttribute('aria-current', 'false'));
    const box = $('[data-detail]');
    let data;
    try { data = await api('/api/admin/manual'); } catch (err) {
      if (seq === state.detailSeq && !quiet(err)) box.replaceChildren(el('p', { class: 'msg err', text: err.message }));
      return;
    }
    if (seq !== state.detailSeq) return;
    const titular = state.user && state.user.role === 'titular';
    const title = el('h2', { text: 'Tareas a mano tras suprimir datos', tabindex: '-1' });
    const items = (data.items || []).map((m) => {
      const msg = el('p', { class: 'msg', role: 'status' });
      const done = titular ? el('button', { type: 'button', class: 'secondary', text: 'Marcar como atendido', onclick: async (e) => {
        if (await markManualDone(m.type, m.reference, e.currentTarget, msg)) { refresh(); if (seq === state.detailSeq) showManual({ text: `${m.reference}: marcado como atendido.` }); }
      } }) : null;
      return el('li', {}, [
        el('p', { class: 'row' }, [el('strong', { text: m.reference }), ` · ${SUPRESION[m.supresion_tipo] || 'supresión'}${m.suppressed_at ? ' · ' + dt(m.suppressed_at) : ''}`]),
        el('ul', {}, manualLines(m.pendiente_manual).map((t) => el('li', { text: t }))),
        el('div', { class: 'actions' }, [
          el('button', { type: 'button', class: 'secondary', text: 'Abrir folio', onclick: () => { if (m.type !== state.type) selectTab(m.type); open(m.reference); } }),
          done,
        ]),
        msg,
      ]);
    });
    const top = el('p', { class: 'msg', role: 'status' });
    box.replaceChildren(...[
      title,
      el('p', { class: 'empty', text: titular
        ? 'Lo que la supresión no pudo hacer sola. Cuando esté hecho, márcalo como atendido.'
        : 'Lo que la supresión no pudo hacer sola. El titular lo marca como atendido cuando esté hecho.' }),
      top,
      items.length ? el('ul', { class: 'manual' }, items) : el('p', { class: 'empty', text: 'No hay tareas pendientes.' }),
    ]);
    if (notice?.text) say(top, 'ok', notice.text);
    title.focus();
    announce(notice?.text || `${items.length} ${items.length === 1 ? 'supresión con tareas' : 'supresiones con tareas'} a mano`);
  }

  // Folios abiertos que están (o pueden estar) en el Panel de MILLA y llevan 12 meses sin actividad aquí (`revision` en
  // /api/admin/summary, abiertoSinRevisar en src/admin.js): el plazo de conservación nunca suprime un folio abierto y el
  // Panel no tiene plazo propio, así que alguien tiene que revisarlos. No se suprimen ni cambian solos.
  function renderRevisionNote(n) {
    const note = $('[data-revision-note]');
    const count = num(n);
    if (!count) { note.hidden = true; note.replaceChildren(); return; }
    note.replaceChildren(
      `${fmt(count)} ${count === 1 ? 'folio abierto que llegó al Panel de MILLA lleva' : 'folios abiertos que llegaron al Panel de MILLA llevan'} más de 12 meses sin actividad. `,
      el('button', { type: 'button', class: 'link', text: 'Ver cuáles', onclick: () => showRevision() }),
    );
    note.hidden = false;
  }

  async function showRevision() {
    const seq = ++state.detailSeq;
    state.current = null;
    document.querySelectorAll('.item').forEach((b) => b.setAttribute('aria-current', 'false'));
    const box = $('[data-detail]');
    let data;
    try { data = await api('/api/admin/revision'); } catch (err) {
      if (seq === state.detailSeq && !quiet(err)) box.replaceChildren(el('p', { class: 'msg err', text: err.message }));
      return;
    }
    if (seq !== state.detailSeq) return;
    const title = el('h2', { text: 'Folios abiertos sin actividad', tabindex: '-1' });
    const items = (data.items || []).map((m) => el('li', {}, [
      el('p', { class: 'row' }, [el('strong', { text: m.reference }), ` · ${label(m.type, m.status)} · última actividad: ${dt(m.ultima)}`]),
      el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'secondary', text: 'Abrir folio', onclick: () => { if (m.type !== state.type) selectTab(m.type); open(m.reference); } }),
      ]),
    ]));
    box.replaceChildren(
      title,
      el('p', { class: 'empty', text: 'Siguen abiertos aquí, así que el plazo de conservación no los suprime, y lo que llegó al Panel de MILLA tampoco tiene plazo allá. Revisa si siguen en atención: si no, ciérralos aquí (el plazo los suprimirá 12 meses después) y revisa en el Panel si lo de allá sigue siendo necesario.' }),
      items.length ? el('ul', { class: 'manual' }, items) : el('p', { class: 'empty', text: 'No hay folios por revisar.' }),
    );
    title.focus();
    announce(`${items.length} ${items.length === 1 ? 'folio abierto' : 'folios abiertos'} sin actividad`);
  }

  // ---------- Lista ----------
  async function refresh() {
    const seq = ++state.listSeq;
    state.listAbort?.abort();
    const ctrl = new AbortController();
    state.listAbort = ctrl;
    const type = state.type;
    const list = $('[data-list]');
    list.setAttribute('aria-busy', 'true');
    try {
      const [sum, data] = await Promise.all([
        api('/api/admin/summary', { signal: ctrl.signal }),
        api(`/api/admin/items?type=${type}&status=${encodeURIComponent(state.status)}&q=${encodeURIComponent(state.q)}`, { signal: ctrl.signal }),
      ]);
      if (seq !== state.listSeq || type !== state.type) return; // respuesta vieja: se descarta
      $('[data-tab="contact"]').hidden = type !== 'contact' && !Object.values(sum.contact).some((n) => n > 0);
      $('[data-count="contact"]').textContent = sum.contact.nuevo || '';
      $('[data-count="advisory"]').textContent = sum.advisory.pending || '';
      renderPanelNote(sum.panel);
      renderManualNote(sum.manuales);
      renderRevisionNote(sum.revision);
      const shown = data.items.length;
      const total = Math.max(num(data.total), shown);
      const cut = Boolean(data.truncated) && total > shown;
      if (!data.items.length) {
        list.replaceChildren(el('p', { class: 'empty pad', text: state.q || state.status ? 'No hay resultados con esos filtros.' : (type === 'contact' ? 'Todavía no hay mensajes.' : 'Todavía no hay solicitudes de cita.') }));
      } else {
        // La lista llega hasta 500 folios: si hay más, se dice y se sugiere filtrar.
        list.replaceChildren(...(cut ? [el('p', { class: 'trunc', text: `Mostrando ${fmt(shown)} de ${fmt(total)}. Usa los filtros o la búsqueda para ver los demás.` })] : []), ...data.items.map((it) => el('button', {
          type: 'button', class: 'item', 'data-ref': it.reference, 'aria-current': String(state.current === it.reference),
          onclick: () => { if (type === state.type) open(it.reference); },
        }, [
          el('span', { class: 'row' }, [el('span', { text: it.reference }), el('span', { class: `badge s-${it.status}`, text: label(type, it.status) })]),
          el('strong', { text: it.name }),
          el('p', { text: type === 'contact' ? `${it.category}${it.matter ? ' · ' + it.matter : ''} · ${dt(it.created_at)}` : `${RECIPIENT[it.recipient] || ''} · ${day(it.requested_date)} ${it.requested_time} h · ${it.topic}` }),
          // Supresión que el Panel todavía no confirma: se ve en la lista sin abrir cada folio.
          it.panel_supresion === 'pendiente' || isErr(it.panel_supresion) ? el('span', { class: 'flag', text: 'Supresión en el Panel sin confirmar' }) : null,
        ])));
      }
      announce(cut ? `${fmt(shown)} de ${fmt(total)} resultados` : `${shown} ${shown === 1 ? 'resultado' : 'resultados'}`);
    } catch (err) {
      if (seq !== state.listSeq || quiet(err)) return;
      list.replaceChildren(el('p', { class: 'msg err pad', text: err.message }));
    } finally {
      if (seq === state.listSeq) list.removeAttribute('aria-busy');
    }
  }

  // ---------- Detalle ----------
  async function open(ref, notice) {
    const seq = ++state.detailSeq;
    const type = state.type;
    state.current = ref;
    document.querySelectorAll('.item').forEach((b) => b.setAttribute('aria-current', String(b.dataset.ref === ref)));
    const box = $('[data-detail]');
    let data;
    try { data = await api(`/api/admin/item?type=${type}&ref=${encodeURIComponent(ref)}`); } catch (err) {
      if (seq !== state.detailSeq || quiet(err)) return;
      // Si sólo falló volver a pintar el mismo folio, se queda a la vista con lo que la persona escribió y se dice qué sí se
      // guardó. Tras una supresión no: el detalle todavía muestra los datos que se acaban de borrar.
      const conserva = box.dataset.ref === ref && (!notice || notice.focus === 'save' || notice.where === 'note');
      const linea = conserva ? $('[data-smsg]', box) : null;
      const texto = `${notice?.text ? `${notice.text} No se pudo actualizar la vista. ` : ''}${err.message}`;
      if (!linea) { delete box.dataset.ref; box.replaceChildren(el('p', { class: 'msg err', text: texto })); announce(texto); return; }
      state.fallo = seq;
      if (notice?.where === 'note') $('#detail-note', box).value = '';
      box.querySelectorAll('[data-focus="save"],[data-focus="note"],#detail-status').forEach((b) => { b.disabled = false; });
      say(linea, 'err', texto);
      return;
    }
    if (seq !== state.detailSeq || type !== state.type) return;
    // La ficha sigue siendo la abierta: nadie pidió otra después, o lo último que se pidió fue volver a pintarla y falló.
    const still = () => type === state.type && (seq === state.detailSeq || (seq === state.vista && state.fallo === state.detailSeq));
    state.vista = seq;
    const it = data.item;
    // Una cancelación ARCO registrada después de la supresión por plazo (cancelarTrasPlazo en src/admin.js) deja el folio
    // como 'arco', pero los datos de aquí los suprimió el plazo.
    const trasPlazo = it.supresion_tipo === 'arco' && (data.history || []).some((h) => h.action === 'supresión por plazo');
    const supTipo = !it.suppressed_at || !SUPRESION[it.supresion_tipo] ? ''
      : trasPlazo ? ` · ${SUPRESION.plazo}; cancelación ARCO registrada después` : ` · ${SUPRESION[it.supresion_tipo]}`;
    const values = { ...it, recipient: RECIPIENT[it.recipient], when: it.requested_date ? `${day(it.requested_date)} · ${it.requested_time} h (Ciudad de México)` : '', created_at: dt(it.created_at), suppressed_at: it.suppressed_at ? dt(it.suppressed_at) + supTipo : '', bloqueo: bloqueoText(data.bloqueo, data.history, it.supresion_tipo), panel: panelText(it, type), panel_est: panelEstText(it), panel_sup: panelSupText(it, data.history), email_status: correoText(it), cal_status: calText(it) };
    const dl = el('dl');
    for (const [k, name] of FIELDS[type]) if (values[k]) dl.append(el('dt', { text: name }), el('dd', { text: values[k] }));
    const suppressed = Boolean(it.suppressed_at);
    const sel = el('select', { id: 'detail-status', disabled: suppressed }, Object.entries(STATUS[type]).map(([v, t]) => el('option', { value: v, text: t })));
    sel.value = it.status;
    const smsg = el('p', { class: 'msg', role: 'status', 'data-smsg': true });
    const save = el('button', { type: 'button', class: 'primary', text: 'Guardar estado', disabled: suppressed, 'data-focus': 'save', onclick: async () => {
      save.disabled = true; sel.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Guardando y avisando al Panel…';
      try {
        const r = await api('/api/admin/item/status', { method: 'POST', body: { type, ref, status: sel.value } });
        refresh();
        const todo = (r.pendientes || []).join(' ');
        if (still()) await open(ref, { text: `Estado guardado${r.panel === 'hecho' ? ', también en el Panel' : ''}.${todo ? ' ' + todo : ''}`, focus: 'save' });
      }
      catch (err) { if (!quiet(err)) say(smsg, 'err', err.message); save.disabled = false; sel.disabled = false; if (still()) save.focus(); }
    } });
    const note = el('textarea', { id: 'detail-note', rows: 3, maxlength: 4000, disabled: suppressed, placeholder: 'Nota interna: llamada, respuesta enviada, próximos pasos…' });
    const nmsg = el('p', { class: 'msg', role: 'status' });
    const addNote = el('button', { type: 'button', class: 'secondary', text: 'Agregar nota', disabled: suppressed, 'data-focus': 'note', onclick: async () => {
      addNote.disabled = true; nmsg.textContent = '';
      try { await api('/api/admin/item/note', { method: 'POST', body: { type, ref, text: note.value } }); if (still()) await open(ref, { text: 'Nota agregada.', focus: 'note', where: 'note' }); }
      catch (err) { if (!quiet(err)) say(nmsg, 'err', err.message); addNote.disabled = false; if (still()) addNote.focus(); }
    } });
    const mail = it.email ? el('a', { class: 'secondary', href: `mailto:${encodeURIComponent(it.email)}?subject=${encodeURIComponent(`MILLA ABOGADOS · ${ref}`)}`, text: 'Responder por correo' }) : null;
    const body = type === 'contact' ? it.message : it.context;
    const title = el('h2', { text: it.name, tabindex: '-1' });
    const titular = state.user.role === 'titular';

    // Lo que la supresión no pudo hacer sola (pendiente_manual): queda a la vista hasta que el titular lo marca.
    const tareas = manualLines(it.pendiente_manual);
    let manual = null;
    if (tareas.length) {
      const mmsg = el('p', { class: 'msg', role: 'status' });
      const done = titular ? el('button', { type: 'button', class: 'secondary', text: 'Marcar como atendido', onclick: async (e) => {
        if (await markManualDone(type, ref, e.currentTarget, mmsg)) { refresh(); if (still()) await open(ref, { text: 'Tareas marcadas como atendidas.' }); }
      } }) : el('p', { class: 'empty', text: 'El titular lo marca como atendido cuando esté hecho.' });
      manual = el('section', { class: 'manual-box', 'aria-labelledby': 'detail-manual-title' }, [
        el('h3', { id: 'detail-manual-title', text: 'Falta hacer a mano' }),
        el('ul', {}, tareas.map((t) => el('li', { text: t }))),
        done, mmsg,
      ]);
    }

    // Volver a pedir la supresión al Panel (POST /api/admin/item/panel-supresion): sólo el titular, en un folio cancelado
    // por ARCO cuya supresión allá ya se confirmó pero conservó registros ligados. Sirve cuando el equipo ya quitó allá
    // el vínculo y no hay causa para conservarlos; el resultado queda en la bitácora y la tarea se quita o se actualiza.
    // Un 409 (otra pestaña la pidió, el folio cambió) vuelve a abrir el folio con el error junto al botón, o arriba si el
    // botón ya no aplica: así la vista no se queda vieja y el foco no se pierde.
    let repedir = null;
    let rmsg = null;
    const conservados = suppressed && it.supresion_tipo === 'arco' ? conservadosPanel(it, data.history) : { k: 0, atendido: false };
    if (titular && it.panel_supresion === 'hecho' && conservados.k > 0) {
      rmsg = el('p', { class: 'msg', role: 'status' });
      const ask = el('button', { type: 'button', class: 'secondary', text: 'Pedir otra vez al Panel', 'data-focus': 'repedir', onclick: async () => {
        if (!window.confirm(confirmRepedir(conservados.atendido))) return;
        ask.disabled = true; rmsg.textContent = '';
        try {
          const r = await api('/api/admin/item/panel-supresion', { method: 'POST', body: { type, ref } });
          refresh();
          if (still()) await open(ref, { text: textoRepedido(r), falta: r.pendientes, focus: 'repedir' });
        }
        catch (err) {
          if (quiet(err)) return;
          if (err.status === 409 && still()) { refresh(); await open(ref, { text: err.message, kind: 'err', where: 'repedir', focus: 'repedir' }); return; }
          say(rmsg, 'err', err.message); ask.disabled = false; if (still()) ask.focus();
        }
      } });
      repedir = el('div', { class: 'repedir' }, [
        el('p', { class: 'empty', text: 'Si ya quitaste en el Panel el vínculo de esos registros, o los bloqueaste en su papelera, y no hay causa para conservarlos, pide otra vez la supresión.' }),
        ask, rmsg,
      ]);
    } else if (conservados.k > 0 && (it.panel_supresion === 'pendiente' || String(it.panel_supresion || '').startsWith('error:'))) {
      // La supresión se pidió otra vez y el Panel todavía no responde: la tarea de los registros conservados sigue en el
      // recuadro hasta que responda, pero el botón no aparece.
      repedir = el('div', { class: 'repedir' }, [
        el('p', { class: 'empty', text: 'Ya se pidió otra vez la supresión al Panel: el resultado aparecerá en «Supresión en el Panel» cuando el Panel responda.' }),
      ]);
    }

    let privacy = null;
    let pmsg = null;
    // Suprimido por plazo: la cancelación ARCO todavía se registra y se pide al Panel (cancelarTrasPlazo en src/admin.js).
    const porPlazo = suppressed && it.supresion_tipo === 'plazo';
    if (titular && (!suppressed || porPlazo)) {
      // Qué pasa en el Panel según la entrega del folio (misma regla que PANEL_ALCANZADO_SQL en src/admin.js): el Panel
      // sólo vacía lo que el sitio creó desde el folio y conserva lo que el despacho ya ligó a otros registros, que queda
      // como tarea a mano.
      const panelAviso = panelAlcanzado(it.panel_status)
        ? ' Este folio llegó (o pudo llegar) al Panel de MILLA: ahí se vaciarán los registros creados desde él; los que el equipo haya editado quedarán bloqueados 5 años en su papelera. Si alguno ya está ligado a otros registros (por ejemplo, la ficha de un cliente con un asunto) o tiene documentos, el Panel no lo toca y quedará en «Falta hacer a mano» para que revises si una relación jurídica vigente o una obligación legal justifica conservarlo. Lo que el equipo haya registrado aparte con sus datos (asuntos, tareas, notas o documentos) hay que revisarlo allá y, si no hay motivo para conservarlo, bloquearlo en su papelera.'
        : String(it.panel_status || '').startsWith('rechazado:')
          ? ' El Panel de MILLA no aceptó este folio: si se registró a mano allá, hay que bloquearlo también allá, en su papelera.'
          : '';
      const reason = el('input', { id: 'detail-reason', maxlength: 300, placeholder: 'Motivo sin nombres ni correos, por ejemplo: solicitud ARCO de cancelación del 21/12' });
      pmsg = el('p', { class: 'msg', role: 'status' });
      const borrado = porPlazo
        ? 'Se registrará en la bitácora la cancelación ARCO de este folio, con su motivo. Sus datos ya se suprimieron aquí por el plazo de conservación. Si el folio estuvo en el Panel, el bloqueo vuelve a contar 5 años desde hoy.'
        : 'El nombre, los datos de contacto, el relato, las personas relacionadas y las notas de este folio dejarán de verse y de usarse desde ahora. Quedan bloqueados 5 años (artículos 24 de la LFPDPPP y 79 de la LFPA) y después se borran solos. Antes, copia como nota lo que haga falta de sus correos y, si todavía tienes que responderle a la persona, anota fuera de aquí su contacto: después ya no se puede. Quedarán a la vista el folio, las fechas, el tipo y la materia (o la agenda, el tema y el horario), el estado y la bitácora.';
      const go = el('button', { type: 'button', class: 'danger', text: porPlazo ? 'Registrar cancelación ARCO' : 'Suprimir datos personales', 'data-focus': 'privacy', onclick: async () => {
        if (!window.confirm(`${borrado}${panelAviso ? '\n\n' + panelAviso.trim() : ''}\n\n¿Continuar?`)) return;
        go.disabled = true; pmsg.textContent = '';
        try {
          const r = await api('/api/admin/item/suppress', { method: 'POST', body: { type, ref, reason: reason.value } });
          refresh();
          // Si el Panel conservó registros ligados, se dice en el aviso; el detalle está en «Falta hacer a mano».
          const k = Number(r?.panel?.conservados) || 0;
          const ligados = k > 0
            ? (k === 1 ? ' En el Panel no se suprimió 1 registro porque ya está ligado a otros o tiene documentos.' : ` En el Panel no se suprimieron ${fmt(k)} registros porque ya están ligados a otros o tienen documentos.`)
            : '';
          if (still()) await open(ref, { text: `${porPlazo ? 'Cancelación ARCO registrada.' : 'Datos suprimidos.'}${ligados}`, falta: r.pendientes });
        }
        catch (err) {
          if (quiet(err)) return;
          if (err.status === 409 && still()) { refresh(); await open(ref, { text: err.message, kind: 'err', where: 'privacy', focus: 'privacy' }); return; }
          say(pmsg, 'err', err.message); go.disabled = false; if (still()) go.focus();
        }
      } });
      privacy = el('details', { class: 'privacy-box' }, [
        el('summary', { text: porPlazo ? 'Derechos ARCO: registrar la cancelación de este folio' : 'Derechos ARCO: suprimir datos de este folio' }),
        // Toda supresión desde aquí se guarda con supresion_tipo 'arco' (también la de datos sensibles sin consentimiento;
        // el motivo dice cuál fue) y se pide al Panel. No es para datos que sólo dejaron de ser necesarios: ésos los
        // suprime el plazo de conservación (suprimirPorPlazo en src/admin.js).
        el('p', { class: 'empty', text: porPlazo
          ? `Los datos de este folio ya se suprimieron aquí por el plazo de conservación, que no toca el Panel. Si la persona pide la cancelación de sus datos (derechos ARCO), regístrala aquí: queda en la bitácora con su motivo y no se puede deshacer.${panelAviso || ' Este folio no llegó al Panel de MILLA: allá no hay nada que pedir.'}`
          : `Úsalo cuando la persona pida la cancelación de sus datos (derechos ARCO) o cuando mandó datos sensibles y no dio su consentimiento por escrito. Los datos de todo el folio se retiran de la bandeja, quedan bloqueados 5 años y después se borran solos; no se puede deshacer. El motivo que escribas queda en la bitácora. Si los datos sólo dejaron de ser necesarios, no hace falta: los folios cerrados se suprimen solos 12 meses después de su última actividad.${panelAviso}` }),
        el('label', { for: 'detail-reason', text: 'Motivo' }), reason, go, pmsg,
      ]);
    }

    // Al volver a pintar el mismo folio se conserva lo que la persona escribió y todavía no guarda.
    const v = (id) => $(id, box)?.value || '';
    const antes = box.dataset.ref === ref ? { nota: v('#detail-note'), motivo: v('#detail-reason'), estado: v('#detail-status') === box.dataset.estado ? '' : v('#detail-status') } : null;
    const act = document.activeElement;
    const campo = antes && notice?.where !== 'note' && ['detail-note', 'detail-reason'].includes(act?.id) ? { id: act.id, de: act.selectionStart, a: act.selectionEnd } : null;
    const arcoAbierto = Boolean(antes && $('.privacy-box', box)?.open);
    box.dataset.ref = ref; box.dataset.estado = it.status;
    box.replaceChildren(...[
      el('p', { class: 'row' }, [el('span', { class: `badge s-${it.status}`, text: label(type, it.status) }), ' ', el('span', { text: ref })]),
      title,
      dl,
      manual,
      repedir,
      body ? el('div', { class: 'body', text: body }) : el('p', { class: 'empty', text: 'Sin relato: los datos de este folio se suprimieron.' }),
      el('div', { class: 'actions' }, [el('div', {}, [el('label', { for: 'detail-status', text: 'Estado' }), sel]), save, mail]),
      smsg,
      el('h3', { text: 'Notas internas' }),
      data.notes.length ? el('ul', { class: 'notes' }, data.notes.map((n) => el('li', {}, [el('strong', { text: `${n.name} · ${dt(n.created_at)}: ` }), n.body]))) : el('p', { class: 'empty', text: 'Sin notas.' }),
      el('label', { for: 'detail-note', text: 'Nueva nota' }), note, addNote, nmsg,
      privacy,
      el('h3', { text: 'Historial' }),
      el('ul', { class: 'hist' }, data.history.map((h) => el('li', { text: `${dt(h.at)} · ${h.name || 'Sistema'} · ${h.action}${h.detail ? ' (' + h.detail + ')' : ''}` }))),
    ].filter(Boolean));
    if (antes && !suppressed) {
      if (notice?.where !== 'note') note.value = antes.nota;
      if (notice?.focus !== 'save' && antes.estado) sel.value = antes.estado;
      const motivo = $('#detail-reason', box); if (motivo) motivo.value = antes.motivo;
    }
    // Lo que falta tras suprimir: lo que ya está en «Falta hacer a mano» no se repite en el aviso.
    let text = notice?.text || '';
    if (notice?.falta) {
      const resto = notice.falta.filter((t) => !tareas.includes(t));
      if (resto.length) text += ` Falta: ${resto.join(' ')}`;
      // Sin «arriba» ni «abajo»: el aviso queda debajo del recuadro, pero el foco y el lector de pantalla parten del título.
      if (tareas.length) text += ' Lo que queda por hacer está en el recuadro «Falta hacer a mano».';
    }
    // Un error (409) va junto al botón que lo produjo si sigue a la vista; si no, junto a «Guardar estado».
    const donde = { note: nmsg, repedir: rmsg, privacy: pmsg }[notice?.where] || smsg;
    if (text) say(donde, notice.kind === 'err' ? 'err' : 'ok', text);
    if (notice?.where === 'privacy' && pmsg) privacy.open = true;
    const again = notice?.focus ? box.querySelector(`[data-focus="${notice.focus}"]`) : null;
    if (arcoAbierto && privacy) privacy.open = true;
    const sigue = campo && $(`#${campo.id}`, box);
    if (sigue && !sigue.disabled) { sigue.focus(); sigue.setSelectionRange(campo.de, campo.a); }
    else (again && !again.disabled ? again : title).focus();
    announce(text || `Folio ${ref} abierto`);
  }

  // ---------- Cuenta ----------
  async function loadUsers() {
    if (state.user.role !== 'titular') return;
    const umsg = $('[data-users-msg]');
    const data = await api('/api/admin/users');
    $('[data-users-list]').replaceChildren(...data.users.map((u) => el('li', {}, [
      `${u.name} · ${u.email}${u.role === 'titular' ? ' (titular)' : ''}${u.active ? '' : ' · desactivada'}${Number(u.must_change) === 1 ? ' · falta cambiar la contraseña inicial' : ''} `,
      u.id === state.user.id || u.role === 'titular' ? null : el('button', { type: 'button', class: 'link', text: u.active ? 'Desactivar' : 'Reactivar', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; umsg.textContent = '';
        try { await api('/api/admin/users/active', { method: 'POST', body: { id: u.id, active: !u.active } }); await loadUsers(); say(umsg, 'ok', u.active ? 'Cuenta desactivada.' : 'Cuenta reactivada.'); }
        catch (err) { if (!quiet(err)) say(umsg, 'err', err.message); b.disabled = false; }
      } }),
    ])));
  }

  function bindForms() {
    $('[data-login-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget; const m = $('.msg', f); const b = $('button[type=submit]', f);
      if (!f.reportValidity()) {
        // La burbuja del navegador dura poco: el mensaje queda escrito debajo del botón.
        say(m, 'err', !f.email.value.trim() ? 'Escribe tu correo para entrar.' : !f.email.validity.valid ? 'Revisa el correo: parece incompleto o mal escrito.' : 'Escribe tu contraseña para entrar.');
        return;
      }
      if (login.state === 'error') { showTsError('La verificación de seguridad no se pudo cargar. Usa «Reintentar» o recarga la página.'); return; }
      if (login.state === 'cargando') { say(m, 'err', 'Estamos preparando la verificación de seguridad. Intenta de nuevo en unos segundos.'); return; }
      if (login.state === 'activo' && !login.token) { say(m, 'err', TS_FALTA); return; }
      b.disabled = true; m.className = 'msg'; m.textContent = 'Verificando…';
      try {
        const pw = f.password.value;
        const r = await api('/api/admin/login', { method: 'POST', body: { email: f.email.value, password: pw, turnstileToken: login.token }, allow401: true });
        const s = await api('/api/admin/session'); state.user = s.user;
        f.reset(); m.textContent = '';
        if (needsChange(r) || needsChange(s)) forcePasswordChange(); else showApp();
      } catch (err) { if (!quiet(err)) say(m, 'err', err.message); }
      finally { b.disabled = false; resetLoginTurnstile(); }
    });
    // Sólo se da por cerrada la sesión si el servidor lo confirma (o ya había terminado): en un equipo compartido,
    // un fallo de red no debe dejar la sesión abierta con el aviso «Saliste de la bandeja».
    // Hay dos botones «Salir»: el del encabezado y el de «Mi cuenta» cuando el cambio de contraseña es obligatorio.
    document.querySelectorAll('[data-logout]').forEach((btn) => btn.addEventListener('click', async (e) => {
      const b = e.currentTarget; const am = state.mustChange ? $('[data-force-msg]') : $('[data-app-msg]');
      b.disabled = true; am.textContent = ''; if (!state.mustChange) am.hidden = true;
      try {
        await api('/api/admin/logout', { method: 'POST', body: {} });
      } catch (err) {
        if (err.message !== SESSION_ENDED) {
          say(am, 'err', 'No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.'); am.hidden = false;
          return;
        }
      } finally { b.disabled = false; }
      state.user = null; showLogin(''); say($('[data-login-form] .msg'), 'ok', 'Saliste de la bandeja.');
    }));
    // Con el cambio obligatorio, «Mi cuenta» no se cierra con Esc; si el navegador la cierra de todos modos
    // (Chrome la cierra al segundo Esc), se vuelve a abrir.
    const dlg = $('[data-account]');
    dlg.addEventListener('cancel', (e) => { if (state.mustChange) e.preventDefault(); });
    dlg.addEventListener('close', () => {
      if (!state.mustChange) return;
      setTimeout(() => { if (state.mustChange && !dlg.open) { dlg.showModal(); $('#pw-current').focus(); } }, 0);
    });
    $('[data-open-account]').addEventListener('click', () => {
      $('[data-account]').showModal();
      loadUsers().catch((err) => { if (!quiet(err)) say($('[data-users-msg]'), 'err', err.message); });
    });
    $('[data-password-form]').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget; const m = $('.msg', f); const b = $('button[type=submit]', f);
      if (!f.reportValidity()) return;
      const forced = state.mustChange;
      b.disabled = true; m.className = 'msg'; m.textContent = forced ? 'Guardando…' : '';
      try {
        await api('/api/admin/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
        f.reset();
        if (!forced) { say(m, 'ok', 'Contraseña actualizada. Se cerraron tus otras sesiones.'); return; }
        // Se confirma con el servidor antes de mostrar la bandeja.
        const s = await api('/api/admin/session');
        if (needsChange(s)) { say(m, 'err', 'La contraseña se guardó, pero el servidor todavía pide cambiarla. Recarga la página e inténtalo de nuevo.'); return; }
        state.user = s.user; m.className = 'msg'; m.textContent = '';
        setForced(false); dlg.close(); showApp();
        const am = $('[data-app-msg]'); say(am, 'ok', 'Contraseña actualizada. Ya puedes usar la bandeja.'); am.hidden = false;
        $('#principal').focus();
      } catch (err) {
        // Demasiados intentos: el servidor ya cerró la sesión.
        if (err.status === 429) { state.user = null; showLogin(err.message); return; }
        if (err.message === MUST_CHANGE) { say(m, 'err', 'El servidor todavía pide cambiar la contraseña. Inténtalo de nuevo.'); return; }
        if (!quiet(err)) say(m, 'err', err.message);
      } finally { b.disabled = false; }
    });
    $('[data-user-form]').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget; const m = $('.msg', f);
      if (!f.reportValidity()) return;
      const pw = f.password.value;
      try { await api('/api/admin/users', { method: 'POST', body: { name: f.name.value, email: f.email.value, password: pw } }); f.reset(); say(m, 'ok', 'Cuenta agregada. Al entrar por primera vez, la persona tendrá que cambiar la contraseña.'); await loadUsers(); }
      catch (err) { if (!quiet(err)) say(m, 'err', err.message); }
    });
    document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => selectTab(t.dataset.tab)));
    $('[data-status]').addEventListener('change', (e) => { state.status = e.target.value; refresh(); });
    $('[data-q]').addEventListener('input', (e) => { clearTimeout(state.timer); state.timer = setTimeout(() => { state.q = e.target.value.trim(); refresh(); }, 300); });
  }

  async function start() {
    bindForms();
    mountLoginTurnstile();
    try {
      const s = await api('/api/admin/session', { allow401: true }); state.user = s.user;
      if (needsChange(s)) forcePasswordChange(); else showApp();
    } catch (err) { if (err.message !== MUST_CHANGE) showLogin(''); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
