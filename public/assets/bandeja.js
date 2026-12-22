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
  // Resultado de la entrega al Panel de MILLA (ver src/worker.js, panel_status).
  const panelText = (status, at) => {
    if (!status) return 'Pendiente de enviar';
    if (status === 'entregado') return `Registrado${at ? ' · ' + dt(at) : ''}`;
    if (status.startsWith('rechazado:')) return 'El Panel no lo aceptó: regístralo a mano';
    if (status.startsWith('omitido')) return 'No se envió';
    return 'Se reintentará en la próxima hora';
  };
  const FIELDS = {
    contact: [['category', 'Tipo'], ['matter', 'Materia'], ['email', 'Correo'], ['phone', 'Teléfono'], ['related_parties', 'Personas o empresas relacionadas'], ['source', 'Origen'], ['created_at', 'Recibido'], ['email_status', 'Correos'], ['panel', 'Panel de MILLA'], ['suppressed_at', 'Datos suprimidos']],
    advisory: [['recipient', 'Atención'], ['topic', 'Tema'], ['when', 'Horario solicitado'], ['email', 'Correo'], ['phone', 'Teléfono'], ['related_parties', 'Personas o empresas relacionadas'], ['source', 'Origen'], ['created_at', 'Recibida'], ['cal_status', 'Cal.com'], ['email_status', 'Correos'], ['panel', 'Panel de MILLA'], ['suppressed_at', 'Datos suprimidos']],
  };
  const SESSION_ENDED = 'sesión';

  const dt = (iso) => (iso ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(new Date(iso)) : '');
  const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '');
  const label = (type, s) => (Object.hasOwn(STATUS[type], s) ? STATUS[type][s] : s);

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
    if (!res.ok) throw new Error(data.message || 'No fue posible completar la acción.');
    return data;
  }
  const say = (node, kind, text) => { node.className = `msg ${kind}`; node.textContent = text; };
  const quiet = (err) => err.message === SESSION_ENDED || err.name === 'AbortError';

  const state = { user: null, type: 'contact', status: '', q: '', current: null, timer: null, listSeq: 0, listAbort: null, detailSeq: 0 };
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
  const login = { state: 'cargando', token: '', widget: undefined };
  async function mountLoginTurnstile() {
    const slot = $('[data-turnstile]');
    const msg = $('[data-login-form] .msg');
    let config;
    try {
      const r = await fetch('/api/config', { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('config');
      config = await r.json();
    } catch {
      login.state = 'error';
      msg.replaceChildren('No se pudo preparar la verificación de seguridad. ', el('button', { type: 'button', class: 'link', text: 'Reintentar', onclick: () => { msg.textContent = ''; mountLoginTurnstile(); } }));
      msg.className = 'msg err';
      return;
    }
    if (!config.turnstileSiteKey) { login.state = 'apagado'; slot.closest('.turnstile-field')?.remove(); return; }
    login.state = 'activo';
    try {
      const ts = await loadTurnstile();
      login.widget = ts.render(slot, {
        sitekey: config.turnstileSiteKey, action: 'bandeja', language: 'es', theme: 'light', size: 'flexible',
        'refresh-expired': 'auto', 'refresh-timeout': 'auto', retry: 'auto', 'response-field': false,
        callback: (t) => { login.token = t; },
        'expired-callback': () => { login.token = ''; },
        'error-callback': () => { login.token = ''; say(msg, 'err', 'No se pudo completar la verificación de seguridad. Recarga la página o prueba con otro navegador.'); },
      });
    } catch {
      login.state = 'error';
      msg.replaceChildren('No se pudo cargar la verificación de seguridad. ', el('button', { type: 'button', class: 'link', text: 'Reintentar', onclick: () => { msg.textContent = ''; mountLoginTurnstile(); } }));
      msg.className = 'msg err';
    }
  }
  const resetLoginTurnstile = () => { login.token = ''; if (window.turnstile && login.widget !== undefined) window.turnstile.reset(login.widget); };

  function showLogin(message) {
    const dlg = $('[data-account]');
    if (dlg.open) dlg.close();
    $('[data-app]').hidden = true; $('[data-who]').hidden = true; $('[data-login]').hidden = false;
    const m = $('[data-login-form] .msg');
    if (message) say(m, 'err', message); else { m.className = 'msg'; m.textContent = ''; }
    $('#login-email').focus();
  }

  function showApp() {
    $('[data-login]').hidden = true; $('[data-app]').hidden = false; $('[data-who]').hidden = false;
    $('[data-who-name]').textContent = state.user.name;
    $('[data-users]').hidden = state.user.role !== 'titular';
    fillStatusFilter(); refresh();
  }

  function fillStatusFilter() {
    const sel = $('[data-status]');
    sel.replaceChildren(el('option', { value: '', text: 'Todos los estados' }),
      ...Object.entries(STATUS[state.type]).map(([v, t]) => el('option', { value: v, text: t })));
    sel.value = state.status;
    $('[data-export]').href = `/api/admin/export?type=${state.type}`;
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
      $('[data-count="contact"]').textContent = sum.contact.nuevo || '';
      $('[data-count="advisory"]').textContent = sum.advisory.pending || '';
      if (!data.items.length) {
        list.replaceChildren(el('p', { class: 'empty pad', text: state.q || state.status ? 'No hay resultados con esos filtros.' : (type === 'contact' ? 'Todavía no hay mensajes.' : 'Todavía no hay solicitudes de cita.') }));
      } else {
        list.replaceChildren(...data.items.map((it) => el('button', {
          type: 'button', class: 'item', 'data-ref': it.reference, 'aria-current': String(state.current === it.reference),
          onclick: () => { if (type === state.type) open(it.reference); },
        }, [
          el('span', { class: 'row' }, [el('span', { text: it.reference }), el('span', { class: `badge s-${it.status}`, text: label(type, it.status) })]),
          el('strong', { text: it.name }),
          el('p', { text: type === 'contact' ? `${it.category}${it.matter ? ' · ' + it.matter : ''} · ${dt(it.created_at)}` : `${RECIPIENT[it.recipient] || ''} · ${day(it.requested_date)} ${it.requested_time} h · ${it.topic}` }),
        ])));
      }
      announce(`${data.items.length} ${data.items.length === 1 ? 'resultado' : 'resultados'}`);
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
      if (seq === state.detailSeq && !quiet(err)) box.replaceChildren(el('p', { class: 'msg err', text: err.message }));
      return;
    }
    if (seq !== state.detailSeq || type !== state.type) return;
    const still = () => seq === state.detailSeq && type === state.type;
    const it = data.item;
    const values = { ...it, recipient: RECIPIENT[it.recipient], when: it.requested_date ? `${day(it.requested_date)} · ${it.requested_time} h (Ciudad de México)` : '', created_at: dt(it.created_at), suppressed_at: dt(it.suppressed_at), panel: panelText(it.panel_status, it.panel_at) };
    const dl = el('dl');
    for (const [k, name] of FIELDS[type]) if (values[k]) dl.append(el('dt', { text: name }), el('dd', { text: values[k] }));
    const suppressed = Boolean(it.suppressed_at);
    const sel = el('select', { id: 'detail-status', disabled: suppressed }, Object.entries(STATUS[type]).map(([v, t]) => el('option', { value: v, text: t })));
    sel.value = it.status;
    const smsg = el('p', { class: 'msg', role: 'status' });
    const save = el('button', { type: 'button', class: 'primary', text: 'Guardar estado', disabled: suppressed, 'data-focus': 'save', onclick: async () => {
      save.disabled = true; smsg.textContent = '';
      try {
        const r = await api('/api/admin/item/status', { method: 'POST', body: { type, ref, status: sel.value } });
        refresh();
        const todo = (r.pendientes || []).join(' ');
        if (still()) await open(ref, { text: `Estado guardado.${todo ? ' Falta: ' + todo : ''}`, focus: 'save' });
      }
      catch (err) { if (!quiet(err)) say(smsg, 'err', err.message); save.disabled = false; }
    } });
    const note = el('textarea', { id: 'detail-note', rows: 3, maxlength: 4000, disabled: suppressed, placeholder: 'Nota interna: llamada, respuesta enviada, próximos pasos…' });
    const nmsg = el('p', { class: 'msg', role: 'status' });
    const addNote = el('button', { type: 'button', class: 'secondary', text: 'Agregar nota', disabled: suppressed, 'data-focus': 'note', onclick: async () => {
      addNote.disabled = true; nmsg.textContent = '';
      try { await api('/api/admin/item/note', { method: 'POST', body: { type, ref, text: note.value } }); if (still()) await open(ref, { text: 'Nota agregada.', focus: 'note', where: 'note' }); }
      catch (err) { if (!quiet(err)) say(nmsg, 'err', err.message); addNote.disabled = false; }
    } });
    const mail = it.email ? el('a', { class: 'secondary', href: `mailto:${encodeURIComponent(it.email)}?subject=${encodeURIComponent(`MILLA ABOGADOS · ${ref}`)}`, text: 'Responder por correo' }) : null;
    const body = type === 'contact' ? it.message : it.context;
    const title = el('h2', { text: it.name, tabindex: '-1' });

    let privacy = null;
    if (state.user.role === 'titular' && !suppressed) {
      const reason = el('input', { id: 'detail-reason', maxlength: 300, placeholder: 'Motivo, por ejemplo: solicitud ARCO de cancelación del 21/12' });
      const pmsg = el('p', { class: 'msg', role: 'status' });
      const go = el('button', { type: 'button', class: 'danger', text: 'Suprimir datos personales', onclick: async () => {
        if (!window.confirm('Se borrarán de forma definitiva el nombre, los datos de contacto, el relato y las notas de este folio. Sólo quedarán el folio, las fechas y la bitácora. ¿Continuar?')) return;
        go.disabled = true; pmsg.textContent = '';
        try {
          const r = await api('/api/admin/item/suppress', { method: 'POST', body: { type, ref, reason: reason.value } });
          refresh();
          const todo = (r.pendientes || []).join(' ');
          if (still()) await open(ref, { text: `Datos suprimidos.${todo ? ' Falta: ' + todo : ''}` });
        }
        catch (err) { if (!quiet(err)) say(pmsg, 'err', err.message); go.disabled = false; }
      } });
      privacy = el('details', { class: 'privacy-box' }, [
        el('summary', { text: 'Derechos ARCO: suprimir datos de este folio' }),
        el('p', { class: 'empty', text: 'Úsalo cuando la persona pida la cancelación de sus datos o cuando ya no sean necesarios. No se puede deshacer.' }),
        el('label', { for: 'detail-reason', text: 'Motivo' }), reason, go, pmsg,
      ]);
    }

    box.replaceChildren(...[
      el('p', { class: 'row' }, [el('span', { class: `badge s-${it.status}`, text: label(type, it.status) }), ' ', el('span', { text: ref })]),
      title,
      dl,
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
    if (notice?.text) say(notice.where === 'note' ? nmsg : smsg, 'ok', notice.text);
    const again = notice?.focus ? box.querySelector(`[data-focus="${notice.focus}"]`) : null;
    (again && !again.disabled ? again : title).focus();
    announce(notice?.text || `Folio ${ref} abierto`);
  }

  // ---------- Cuenta ----------
  async function loadUsers() {
    if (state.user.role !== 'titular') return;
    const umsg = $('[data-users-msg]');
    const data = await api('/api/admin/users');
    $('[data-users-list]').replaceChildren(...data.users.map((u) => el('li', {}, [
      `${u.name} · ${u.email}${u.role === 'titular' ? ' (titular)' : ''}${u.active ? '' : ' · desactivada'} `,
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
      if (!f.reportValidity()) return;
      if (login.state === 'error') { say(m, 'err', 'La verificación de seguridad no se pudo cargar. Usa «Reintentar» o recarga la página.'); return; }
      if (login.state === 'cargando') { say(m, 'err', 'Estamos preparando la verificación de seguridad. Intenta de nuevo en unos segundos.'); return; }
      if (login.state === 'activo' && !login.token) { say(m, 'err', 'Completa la verificación de seguridad para entrar.'); return; }
      b.disabled = true; m.className = 'msg'; m.textContent = 'Verificando…';
      try {
        const pw = f.password.value;
        await api('/api/admin/login', { method: 'POST', body: { email: f.email.value, password: pw, turnstileToken: login.token }, allow401: true });
        const s = await api('/api/admin/session'); state.user = s.user;
        f.reset(); m.textContent = ''; showApp();
      } catch (err) { if (!quiet(err)) say(m, 'err', err.message); }
      finally { b.disabled = false; resetLoginTurnstile(); }
    });
    $('[data-logout]').addEventListener('click', async () => {
      await api('/api/admin/logout', { method: 'POST', body: {} }).catch(() => {});
      state.user = null; showLogin(''); say($('[data-login-form] .msg'), 'ok', 'Saliste de la bandeja.');
    });
    $('[data-open-account]').addEventListener('click', () => {
      $('[data-account]').showModal();
      loadUsers().catch((err) => { if (!quiet(err)) say($('[data-users-msg]'), 'err', err.message); });
    });
    $('[data-password-form]').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget; const m = $('.msg', f);
      if (!f.reportValidity()) return;
      try { await api('/api/admin/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } }); f.reset(); say(m, 'ok', 'Contraseña actualizada. Se cerraron tus otras sesiones.'); }
      catch (err) { if (!quiet(err)) say(m, 'err', err.message); }
    });
    $('[data-user-form]').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget; const m = $('.msg', f);
      if (!f.reportValidity()) return;
      const pw = f.password.value;
      try { await api('/api/admin/users', { method: 'POST', body: { name: f.name.value, email: f.email.value, password: pw } }); f.reset(); say(m, 'ok', 'Cuenta agregada.'); await loadUsers(); }
      catch (err) { if (!quiet(err)) say(m, 'err', err.message); }
    });
    document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => {
      state.type = t.dataset.tab; state.status = ''; state.current = null; state.detailSeq++;
      document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
      $('[data-list]').setAttribute('aria-labelledby', t.id);
      $('[data-list]').replaceChildren(el('p', { class: 'empty pad', text: 'Cargando…' }));
      $('[data-detail]').replaceChildren(el('p', { class: 'empty', text: 'Elige un mensaje o una cita para ver el detalle.' }));
      fillStatusFilter(); refresh();
    }));
    $('[data-status]').addEventListener('change', (e) => { state.status = e.target.value; refresh(); });
    $('[data-q]').addEventListener('input', (e) => { clearTimeout(state.timer); state.timer = setTimeout(() => { state.q = e.target.value.trim(); refresh(); }, 300); });
  }

  async function start() {
    bindForms();
    mountLoginTurnstile();
    try { const s = await api('/api/admin/session', { allow401: true }); state.user = s.user; showApp(); }
    catch { showLogin(''); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
