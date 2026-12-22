// MILLA ABOGADOS · comportamiento del sitio (sin dependencias).
// Menú, navegación activa, Buzón Jurídico, agenda de asesoría virtual y Turnstile.
(() => {
  'use strict';

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const TZ = 'America/Mexico_City';
  const SLOTS = ['09:00', '11:00', '13:00', '16:00'];
  const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const TOPICS = {
    erika: ['Corporativo', 'Civil y Familiar', 'Laboral y Mercantil', 'Fiscal', 'Amparo', 'Otra / Por identificar'],
    socios: ['Alianzas estratégicas', 'Alta Dirección y gobierno', 'Desarrollo corporativo', 'Expansión y crecimiento', 'Vinculación empresarial e institucional', 'Proyecto conjunto / Por definir'],
    ambos: ['Estrategia jurídica y directiva', 'Estructuración de proyecto empresarial', 'Prevención integral de riesgos', 'Alianza profesional', 'Otra / Por identificar'],
  };

  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const child of [].concat(children)) if (child != null) node.append(child);
    return node;
  };

  // ---------- Menú móvil ----------
  function initMenu() {
    const button = document.querySelector('.menu-button');
    const panel = document.querySelector('.mobile-panel');
    const header = document.querySelector('.site-header');
    if (!button || !panel) return;
    // Mientras el panel está abierto, lo de atrás no recibe foco (el panel es un diálogo modal).
    const behind = () => [document.querySelector('.skip-link'), document.querySelector('main'), document.querySelector('footer'),
      ...(header ? [...header.children].filter((c) => c !== button) : [])].filter(Boolean);
    const setOpen = (open) => {
      behind().forEach((n) => { if (open) n.setAttribute('inert', ''); else n.removeAttribute('inert'); });
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
      panel.classList.toggle('open', open);
      panel.setAttribute('aria-hidden', String(!open));
      if (open) panel.removeAttribute('inert'); else panel.setAttribute('inert', '');
      header?.classList.toggle('menu-active', open);
      document.documentElement.classList.toggle('menu-open', open);
      document.body.classList.toggle('menu-open', open);
      if (open) panel.querySelector('a')?.focus();
    };
    button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
    panel.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && panel.classList.contains('open')) { setOpen(false); button.focus(); }
    });
    matchMedia('(min-width: 1101px)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });
  }

  // ---------- Sección activa en la navegación ----------
  function initActiveSection() {
    const links = [...document.querySelectorAll('.desktop-nav a')];
    const sections = links
      .map((a) => document.getElementById((a.getAttribute('href') || '').split('#')[1] || ''))
      .filter(Boolean);
    if (!sections.length || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const a of links) a.classList.toggle('active', a.getAttribute('href').endsWith('#' + entry.target.id));
      }
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach((s) => io.observe(s));
  }

  // ---------- Detalles decorativos (solo con puntero fino y sin movimiento reducido) ----------
  function initFlourishes() {
    if (reducedMotion || !finePointer) return;
    const hero = document.querySelector('.hero');
    const orbits = [document.querySelector('.hero-orbit-one'), document.querySelector('.hero-orbit-two')];
    if (hero && orbits[0] && orbits[1]) {
      let tx = 0, ty = 0, x = 0, y = 0, running = false;
      const step = () => {
        x += (tx - x) * 0.06; y += (ty - y) * 0.06;
        orbits[0].style.translate = `${x * 18}px ${y * 18}px`;
        orbits[1].style.translate = `${x * -14}px ${y * -14}px`;
        if (Math.abs(tx - x) > 0.001 || Math.abs(ty - y) > 0.001) requestAnimationFrame(step); else running = false;
      };
      hero.addEventListener('pointermove', (e) => {
        const r = hero.getBoundingClientRect();
        tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5;
        if (!running) { running = true; requestAnimationFrame(step); }
      }, { passive: true });
    }
    const glow = el('div', { class: 'cursor-glow', 'aria-hidden': 'true' });
    document.body.append(glow);
    window.addEventListener('pointermove', (e) => {
      glow.style.opacity = '1';
      glow.style.transform = `translate(${e.clientX - 200}px, ${e.clientY - 200}px)`;
    }, { passive: true });
    document.addEventListener('click', (e) => {
      const target = e.target.closest('.button, .inbox-submit, .booking-submit');
      if (!target) return;
      const r = target.getBoundingClientRect();
      const size = Math.max(r.width, r.height);
      const ripple = el('span', { class: 'ripple', 'aria-hidden': 'true' });
      ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
      target.append(ripple);
      setTimeout(() => ripple.remove(), 650);
    });
  }

  // ---------- Configuración pública y Turnstile ----------
  let configPromise;
  // Si la configuración no llega (red o servidor), no se guarda el fallo: se puede reintentar.
  const getConfig = () => (configPromise ||= fetch('/api/config', { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
    .then((r) => { if (!r.ok) throw new Error('config'); return r.json(); })
    .catch((err) => { configPromise = undefined; throw err; }));

  let turnstilePromise;
  const loadTurnstile = () => (turnstilePromise ||= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = el('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true, defer: true });
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
    s.onerror = () => { s.remove(); reject(new Error('turnstile')); };
    setTimeout(() => reject(new Error('turnstile-timeout')), 10000);
    document.head.append(s);
  }).catch((err) => { turnstilePromise = undefined; throw err; }));

  // Mensaje según la familia del código de error de Turnstile (documentación de Cloudflare).
  const turnstileMessage = (code, keep) => {
    const family = Math.floor(Number(code) / 1000);
    if (family === 300 || family === 600) return `No pudimos confirmar que eres una persona. Recarga la página o prueba con otro navegador; ${keep} conserva tus datos.`;
    if (family === 110 || family === 400) return 'La verificación no está disponible en este momento. Escríbenos por WhatsApp o al correo de la firma.';
    if (family === 200) return `La verificación no pudo cargarse. Revisa tu conexión o desactiva el bloqueador de contenido y vuelve a intentarlo; ${keep} conserva tus datos.`;
    return `No se pudo completar la verificación. Vuelve a intentarlo; ${keep} conserva tus datos.`;
  };

  // Crea el controlador al instante (para registrar el envío sin esperar a la red) y monta el widget después.
  // state: 'cargando' mientras llega la configuración, 'apagado' si el sitio no pide verificación, 'activo' si la pide.
  function createTurnstile(form, keep, action) {
    const field = form.querySelector('.turnstile-field');
    const slot = form.querySelector('[data-turnstile]');
    let status = form.querySelector('.turnstile-status');
    let token = '';
    let widgetId;
    const ctl = { state: 'cargando', token: () => token, reset: () => {} };
    const mark = (v) => { form.dataset.verificacion = v; };
    const setStatus = (text, retry) => {
      if (!text) { status?.remove(); status = null; return; }
      if (!status) {
        status = el('p', { class: 'turnstile-status', role: 'status' });
        field?.after(status);
      }
      status.replaceChildren(text);
      if (retry) status.append(' ', el('button', { type: 'button', class: 'turnstile-retry', text: 'Reintentar verificación', onclick: () => (ctl.sitekey ? mount() : init()) }));
    };
    const mount = async () => {
      mark('pendiente');
      setStatus('Preparando verificación de seguridad…');
      try {
        const ts = await loadTurnstile();
        if (widgetId !== undefined) { ts.remove(widgetId); widgetId = undefined; }
        widgetId = ts.render(slot, {
          sitekey: ctl.sitekey,
          action,
          language: 'es',
          theme: 'dark',
          size: 'flexible',
          'refresh-expired': 'auto',
          'refresh-timeout': 'auto',
          retry: 'auto',
          'response-field': false,
          callback: (t) => { token = t; mark('lista'); setStatus(''); },
          'expired-callback': () => { token = ''; mark('vencida'); setStatus('Renovando la verificación de seguridad…'); },
          'timeout-callback': () => { token = ''; mark('vencida'); setStatus(`La verificación tardó demasiado. Vuelve a marcarla; ${keep} conserva tus datos.`); },
          'error-callback': (code) => { token = ''; mark('error'); setStatus(turnstileMessage(code, keep)); },
          'unsupported-callback': () => { mark('error'); setStatus('Tu navegador no permite completar la verificación. Escríbenos por WhatsApp o al correo de la firma.'); },
        });
        ctl.reset = () => { token = ''; mark('pendiente'); if (window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId); };
      } catch {
        mark('error');
        setStatus(`No se pudo cargar la verificación. Revisa tu conexión; ${keep} conserva tus datos.`, true);
      }
    };
    const init = () => {
      ctl.state = 'cargando';
      setStatus('Preparando verificación de seguridad…');
      getConfig().then((config) => {
        if (!config.turnstileSiteKey || !slot) { ctl.state = 'apagado'; field?.remove(); setStatus(''); return; }
        ctl.state = 'activo';
        ctl.sitekey = config.turnstileSiteKey;
        mount();
      }).catch(() => {
        ctl.state = 'error';
        mark('error');
        setStatus(`No se pudo preparar la verificación de seguridad. Revisa tu conexión; ${keep} conserva tus datos.`, true);
      });
    };
    init();
    return ctl;
  }

  // Revisa la verificación antes de enviar; devuelve un mensaje si todavía no se puede.
  const turnstileBlock = (ts) => {
    if (ts.state === 'error') return 'La verificación de seguridad no se pudo cargar. Usa «Reintentar verificación» o recarga la página; tus datos permanecen guardados.';
    if (ts.state === 'cargando') return 'Estamos preparando la verificación de seguridad. Intenta enviar de nuevo en unos segundos; tus datos permanecen guardados.';
    if (ts.state === 'activo' && !ts.token()) return 'Completa la verificación de seguridad. Tus datos permanecen guardados en esta pestaña.';
    return '';
  };

  // ---------- Borradores en la pestaña ----------
  const SKIP = new Set(['sitio']);
  const saveDraft = (key, form, extra = {}) => {
    const values = {};
    for (const f of form.elements) {
      if (!f.name || SKIP.has(f.name) || ['file', 'password', 'hidden', 'submit', 'button'].includes(f.type)) continue;
      values[f.name] = f.type === 'checkbox' ? f.checked : f.value;
    }
    try { sessionStorage.setItem(key, JSON.stringify({ values, extra })); } catch { /* sin almacenamiento */ }
  };
  const readDraft = (key) => {
    try { const d = JSON.parse(sessionStorage.getItem(key) || 'null'); return d && typeof d.values === 'object' ? d : null; } catch { return null; }
  };
  const applyDraft = (form, draft) => {
    if (!draft) return;
    for (const [name, value] of Object.entries(draft.values)) {
      const f = form.elements.namedItem(name);
      if (!f || f instanceof RadioNodeList) continue;
      if (f.type === 'checkbox') f.checked = !!value; else f.value = String(value);
    }
  };
  const clearDraft = (key) => { try { sessionStorage.removeItem(key); } catch { /* nada */ } };

  const sourceLabel = () => {
    const utm = (new URL(location.href).searchParams.get('utm_source') || '').toLowerCase();
    const ref = document.referrer.toLowerCase();
    const s = utm || ref;
    if (s.includes('google')) return 'Google';
    if (s.includes('instagram')) return 'Instagram';
    if (s.includes('linkedin')) return 'LinkedIn';
    if (s.includes('whatsapp') || s.includes('wa.me')) return 'WhatsApp';
    if (s.includes('tiktok')) return 'TikTok';
    if (utm) return 'Otro';
    return ref ? 'Referencia web' : 'Directo';
  };

  const showStatus = (box, kind, nodes) => {
    box.replaceChildren(el('p', { class: kind === 'success' ? 'form-success' : 'form-error' }, nodes));
  };

  async function postJson(url, payload) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload) });
    let data = {};
    try { data = await res.json(); } catch { /* respuesta vacía */ }
    if (!res.ok || !data.reference) throw new Error(data.message || 'No fue posible registrar la solicitud. Intenta de nuevo o escríbenos por WhatsApp.');
    return data;
  }

  // ---------- Buzón Jurídico ----------
  function initContactForm() {
    const form = document.querySelector('[data-contact-form]');
    if (!form) return;
    const KEY = 'milla:contact-draft:v1';
    const category = form.elements.namedItem('category');
    const consultationOnly = [form.querySelector('#inbox-parties')?.closest('.field-group'), form.querySelector('.consultation-matter')].filter(Boolean);
    const thirdParty = form.elements.namedItem('thirdPartyDataDeclared');
    const syncCategory = () => {
      const isConsultation = !category || category.value === 'Consulta inicial';
      consultationOnly.forEach((g) => { g.hidden = !isConsultation; });
      if (thirdParty) thirdParty.required = isConsultation;
    };
    applyDraft(form, readDraft(KEY));
    syncCategory();
    category?.addEventListener('change', syncCategory);
    form.addEventListener('input', () => saveDraft(KEY, form));
    form.addEventListener('change', () => saveDraft(KEY, form));

    const status = form.querySelector('.form-status');
    const submit = form.querySelector('.inbox-submit');
    const submitLabel = submit.firstChild.textContent;
    const ts = createTurnstile(form, 'el formulario', 'contacto');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveDraft(KEY, form);
      if (!form.reportValidity()) {
        showStatus(status, 'error', 'Completa los campos obligatorios y acepta el Aviso de Privacidad.');
        return;
      }
      const blocked = turnstileBlock(ts);
      if (blocked) { showStatus(status, 'error', blocked); return; }
      const fd = new FormData(form);
      const isConsultation = fd.get('category') === 'Consulta inicial';
      submit.disabled = true;
      submit.firstChild.textContent = 'Registrando mensaje…';
      status.replaceChildren();
      try {
        const data = await postJson('/api/contact', {
          category: fd.get('category'),
          matter: isConsultation ? fd.get('matter') : '',
          relatedParties: isConsultation ? fd.get('relatedParties') : '',
          thirdPartyDataDeclared: fd.get('thirdPartyDataDeclared') === 'on',
          name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'),
          message: fd.get('message'), sitio: fd.get('sitio'),
          privacyAccepted: fd.get('privacy') === 'on',
          turnstileToken: ts.token(), source: sourceLabel(),
        });
        showStatus(status, 'success', ['Mensaje recibido. Conserva tu folio ', el('strong', { text: data.reference }), '.',
          data.delivery?.email === 'sent' ? ' Enviamos el acuse a tu correo.' : ' La firma responderá al correo proporcionado.']);
        form.reset(); clearDraft(KEY); syncCategory();
      } catch (err) {
        showStatus(status, 'error', err.message);
      } finally {
        submit.disabled = false;
        submit.firstChild.textContent = submitLabel;
        ts.reset();
      }
    });
  }

  // ---------- Agenda de asesoría virtual ----------
  const utcNoon = (y, m, d) => new Date(Date.UTC(y, m, d, 12));
  const iso = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const todayMx = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return utcNoon(Number(p.year), Number(p.month) - 1, Number(p.day));
  };
  const sameMonth = (a, b) => a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();

  function initBooking() {
    const host = document.querySelector('[data-booking]');
    if (!host) return;
    const KEY = 'milla:advisory-draft:v1';
    const today = todayMx();
    const min = utcNoon(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1);
    const max = utcNoon(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 29);
    const draft = readDraft(KEY);
    const state = {
      month: utcNoon(min.getUTCFullYear(), min.getUTCMonth(), 1),
      date: draft?.extra?.date || '', time: draft?.extra?.time || '',
      recipient: TOPICS[draft?.extra?.recipient] ? draft.extra.recipient : 'erika',
      availability: {}, loading: 'loading', abort: null,
    };

    const monthLabel = el('strong');
    const prev = el('button', { type: 'button', 'aria-label': 'Mes anterior', text: '←' });
    const next = el('button', { type: 'button', 'aria-label': 'Mes siguiente', text: '→' });
    const grid = el('div', { class: 'calendar-grid', role: 'group' });
    const timesLabel = el('p', { 'aria-live': 'polite' });
    const timesRow = el('div');
    const topicLabel = el('label', { for: 'booking-topic' });
    const topic = el('select', { id: 'booking-topic', name: 'topic' });
    const recipient = el('select', { id: 'booking-recipient', name: 'recipient' }, [
      el('option', { value: 'erika', text: 'Abogada Titular · consulta jurídica' }),
      el('option', { value: 'socios', text: 'Socio Director · alianzas y Alta Dirección' }),
      el('option', { value: 'ambos', text: 'Coordinación conjunta · empresa o proyecto' }),
    ]);
    const context = el('textarea', { id: 'booking-context', name: 'context', rows: 5, minlength: 20, maxlength: 5000, required: true });
    const status = el('div', { class: 'form-status', 'aria-live': 'polite' });
    const submit = el('button', { class: 'booking-submit', type: 'submit' }, ['Solicitar videollamada', el('span', { 'aria-hidden': 'true', text: '↗' })]);
    const field = (label, control, extra = []) => el('div', { class: 'field-group' }, [label, control, ...extra]);

    const form = el('form', { class: 'advisory-booking', method: 'post', novalidate: true }, [
      el('div', { class: 'booking-calendar' }, [
        el('div', { class: 'calendar-toolbar' }, [prev, monthLabel, next]),
        grid,
        el('div', { class: 'booking-times', 'aria-label': 'Horarios propuestos' }, [timesLabel, timesRow]),
      ]),
      el('div', { class: 'booking-details' }, [
        field(el('label', { for: 'booking-recipient', text: 'Atención solicitada' }), recipient),
        field(el('label', { for: 'booking-parties', text: 'Personas o empresas relacionadas' }),
          el('textarea', { id: 'booking-parties', name: 'relatedParties', rows: 2, maxlength: 1500, placeholder: 'Contrapartes, empresas o personas vinculadas; separa cada nombre con una coma.' }),
          [el('p', { class: 'field-guidance', text: 'Se utiliza únicamente para una revisión preliminar de posibles conflictos de interés.' }),
            el('label', { class: 'privacy-check' }, [el('input', { name: 'thirdPartyDataDeclared', type: 'checkbox', required: true }),
              el('span', { text: 'Si incluyo datos de terceras personas, declaro que cuento con una base legítima para comunicarlos y que comparto sólo lo necesario.' })])]),
        field(topicLabel, topic),
        el('div', { class: 'booking-inline-fields' }, [
          field(el('label', { for: 'booking-name', text: 'Nombre completo' }), el('input', { id: 'booking-name', name: 'name', type: 'text', autocomplete: 'name', minlength: 2, maxlength: 120, required: true })),
          field(el('label', { for: 'booking-email', text: 'Correo' }), el('input', { id: 'booking-email', name: 'email', type: 'email', autocomplete: 'email', maxlength: 180, required: true })),
        ]),
        field(el('label', { for: 'booking-phone', text: 'Teléfono / WhatsApp' }), el('input', { id: 'booking-phone', name: 'phone', type: 'tel', autocomplete: 'tel', maxlength: 40 })),
        el('div', { class: 'field-group honeypot-field', hidden: true, 'aria-hidden': 'true' }, [el('label', { for: 'booking-sitio', text: 'Deja este campo vacío' }), el('input', { id: 'booking-sitio', name: 'sitio', type: 'text', tabindex: -1, autocomplete: 'off' })]),
        field(el('label', { for: 'booking-context', text: 'Contexto' }), context),
        el('label', { class: 'privacy-check' }, [el('input', { name: 'privacy', type: 'checkbox', required: true }),
          el('span', {}, ['He leído el ', el('a', { href: '/aviso-de-privacidad', text: 'Aviso de Privacidad' }), ' y autorizo el uso de estos datos para coordinar y responder esta solicitud.'])]),
        el('p', { class: 'field-guidance privacy-short' }, [el('strong', { text: 'Aviso de privacidad simplificado.' }),
          ' Yohualli Emiliano García Milla (MILLA ABOGADOS) es responsable de tus datos. Usamos tu nombre, tus datos de contacto y la información que compartes para coordinar y responder tu solicitud de cita; también guardamos el canal por el que llegaste al sitio y, hasta por 24 horas, una huella seudonimizada de tu conexión para evitar abusos. No pedimos datos sensibles: por favor no los incluyas. No usamos tus datos para publicidad ni los transferimos sin tu consentimiento, salvo en los casos que permite la ley. Puedes limitar su uso o ejercer tus derechos escribiendo a socios@millabogados.com. Consulta el ',
          el('a', { href: '/aviso-de-privacidad', text: 'aviso integral' }), '.']),
        el('div', { class: 'turnstile-field' }, [el('div', { 'data-turnstile': true }), el('p', { text: 'Verificación segura para proteger este canal contra envíos automatizados.' })]),
        submit,
        status,
        el('p', { class: 'booking-note', text: 'La solicitud queda registrada dentro del sitio; no abre una app externa. La cita y el enlace de videollamada se confirman por correo. Contacto jurídico: juridicoerikamilla@millabogados.com.' }),
      ]),
    ]);

    const renderTopics = (keep) => {
      const list = TOPICS[state.recipient];
      topic.replaceChildren(...list.map((t) => el('option', { text: t })));
      if (keep && list.includes(keep)) topic.value = keep;
      topicLabel.textContent = state.recipient === 'erika' ? 'Materia' : 'Tema de la conversación';
      context.placeholder = state.recipient === 'socios'
        ? 'Describe la alianza, objetivo directivo, organización o proyecto a conversar.'
        : 'Comparte una síntesis clara del asunto, sin documentos sensibles.';
    };

    const render = () => {
      const active = document.activeElement;
      const focusKey = active && (grid.contains(active) || timesRow.contains(active) || active === prev || active === next)
        ? (active.dataset.key || (active === prev ? 'prev' : active === next ? 'next' : '')) : '';
      const label = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(state.month);
      monthLabel.textContent = label;
      grid.setAttribute('aria-label', `Calendario de ${label}`);
      prev.disabled = sameMonth(state.month, min);
      const nextMonth = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() + 1, 1);
      next.disabled = nextMonth > max;
      const y = state.month.getUTCFullYear(), m = state.month.getUTCMonth();
      const lead = (utcNoon(y, m, 1).getUTCDay() + 6) % 7;
      const days = utcNoon(y, m + 1, 0).getUTCDate();
      const cells = WEEKDAYS.map((d) => el('span', { class: 'calendar-weekday', 'aria-hidden': 'true', text: d }));
      for (let i = 0; i < lead; i++) cells.push(el('span', { class: 'calendar-empty' }));
      for (let d = 1; d <= days; d++) {
        const date = utcNoon(y, m, d);
        const key = iso(date);
        const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
        const disabled = date < min || date > max || weekend || (state.loading === 'ready' && !(state.availability[key] || []).length);
        cells.push(el('button', {
          type: 'button', class: state.date === key ? 'selected' : '', disabled, 'data-key': key,
          'aria-pressed': String(state.date === key),
          'aria-label': new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date),
          text: String(d),
          onclick: () => { state.date = key; state.time = ''; status.replaceChildren(); persist(); render(); },
        }));
      }
      while (cells.length % 7) cells.push(el('span', { class: 'calendar-empty' }));
      grid.replaceChildren(...cells);
      const timesText = 'Hora propuesta · Ciudad de México' + (state.loading === 'loading' ? ' · consultando agenda…' : '') +
        (state.loading === 'error' ? ' · no fue posible consultar la agenda; intenta de nuevo o escríbenos por WhatsApp' : '');
      if (timesLabel.textContent !== timesText) timesLabel.textContent = timesText;
      const free = state.availability[state.date] || [];
      timesRow.replaceChildren(...SLOTS.map((t) => el('button', {
        type: 'button', class: state.time === t ? 'selected' : '', 'aria-pressed': String(state.time === t), 'data-key': `h${t}`,
        disabled: !state.date || state.loading !== 'ready' || !free.includes(t), text: t,
        onclick: () => { state.time = t; status.replaceChildren(); persist(); render(); },
      })));
      if (focusKey) {
        const target = focusKey === 'prev' ? (prev.disabled ? next : prev)
          : focusKey === 'next' ? (next.disabled ? prev : next)
            : form.querySelector(`[data-key="${focusKey}"]:not(:disabled)`)
              || grid.querySelector('button[aria-pressed="true"]:not(:disabled)')
              || grid.querySelector('button:not(:disabled)');
        if (target && !target.disabled) target.focus();
      }
    };

    const load = async () => {
      state.abort?.abort();
      const ctrl = new AbortController();
      state.abort = ctrl;
      const first = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth(), 1);
      const last = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() + 1, 0);
      const start = iso(first < min ? min : first), end = iso(last > max ? max : last);
      state.loading = 'loading'; render();
      try {
        const res = await fetch(`/api/advisory?recipient=${encodeURIComponent(state.recipient)}&start=${start}&end=${end}`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
        const data = await res.json();
        if (!res.ok || !data.availability) throw new Error('availability');
        state.availability = data.availability;
        state.loading = 'ready';
        if (state.date && !(data.availability[state.date] || []).includes(state.time)) state.time = '';
      } catch (err) {
        if (err.name === 'AbortError') return;
        state.availability = {}; state.loading = 'error';
      }
      render();
    };

    const persist = () => saveDraft(KEY, form, { date: state.date, time: state.time, recipient: state.recipient, topic: topic.value });

    prev.addEventListener('click', () => { state.month = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() - 1, 1); load(); });
    next.addEventListener('click', () => { state.month = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() + 1, 1); load(); });
    recipient.addEventListener('change', () => { state.recipient = recipient.value; state.date = ''; state.time = ''; renderTopics(); status.replaceChildren(); persist(); load(); });
    form.addEventListener('input', persist);
    form.addEventListener('change', persist);

    host.replaceWith(form);
    applyDraft(form, draft);
    recipient.value = state.recipient;
    renderTopics(draft?.extra?.topic);
    if (state.date) {
      const [yy, mm] = state.date.split('-').map(Number);
      const candidate = utcNoon(yy, mm - 1, 1);
      if (candidate >= utcNoon(min.getUTCFullYear(), min.getUTCMonth(), 1) && candidate <= max) state.month = candidate;
      else { state.date = ''; state.time = ''; }
    }
    load();
    const ts = createTurnstile(form, 'la solicitud', 'cita');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      persist();
      if (!form.reportValidity()) { showStatus(status, 'error', 'Completa los campos obligatorios y acepta el Aviso de Privacidad.'); return; }
      if (!state.date || !state.time) { showStatus(status, 'error', 'Selecciona una fecha y un horario disponibles. Tus datos permanecen guardados.'); return; }
      const blocked = turnstileBlock(ts);
      if (blocked) { showStatus(status, 'error', blocked); return; }
      const fd = new FormData(form);
      submit.disabled = true;
      submit.firstChild.textContent = 'Registrando solicitud…';
      status.replaceChildren();
      try {
        const data = await postJson('/api/advisory', {
          name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'),
          recipient: state.recipient, topic: topic.value, context: fd.get('context'),
          requestedDate: state.date, requestedTime: state.time, sitio: fd.get('sitio'),
          privacyAccepted: fd.get('privacy') === 'on', turnstileToken: ts.token(), source: sourceLabel(),
          relatedParties: fd.get('relatedParties'), thirdPartyDataDeclared: fd.get('thirdPartyDataDeclared') === 'on',
        });
        showStatus(status, 'success', ['Solicitud registrada con el folio ', el('strong', { text: data.reference }),
          '. El horario queda reservado provisionalmente y se confirmará al correo proporcionado.',
          data.delivery?.email === 'sent' ? ' El acuse ya fue enviado por correo.' : '']);
        form.reset(); clearDraft(KEY);
        state.date = ''; state.time = ''; state.recipient = 'erika'; recipient.value = 'erika'; renderTopics();
        load();
      } catch (err) {
        showStatus(status, 'error', err.message);
        load();
      } finally {
        submit.disabled = false;
        submit.firstChild.textContent = 'Solicitar videollamada';
        ts.reset();
      }
    });
  }

  const start = () => {
    initMenu();
    initActiveSection();
    initFlourishes();
    initContactForm();
    initBooking();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
