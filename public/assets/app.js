// MILLA ABOGADOS · comportamiento del sitio (sin dependencias).
// Menú, navegación activa, encabezado de vidrio, barra móvil, revelado, onda al clic, Buzón Jurídico, agenda y Turnstile.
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

  // Secciones oscuras: las que tienen fondo azul marino (servicios, contacto, pie y la portada corporativa).
  const isDarkBg = (node) => {
    const m = getComputedStyle(node).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!m || (m[3] !== undefined && Number(m[3]) < 0.5)) return false;
    const [r, g, b] = m.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 70;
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
      if (!open) return;
      const first = panel.querySelector('a');
      // Con movimiento reducido el panel tarda unos cuadros en ser visible y el primer intento no toma el foco: se repite
      // en cada cuadro hasta que lo toma, mientras el foco siga en el botón (si la persona ya lo movió, no se le quita).
      let intentos = 30;
      const enfocar = () => {
        if (!first || !panel.classList.contains('open') || panel.contains(document.activeElement)) return;
        if (document.activeElement !== button && document.activeElement !== document.body) return;
        first.focus();
        if (document.activeElement !== first && intentos-- > 0) requestAnimationFrame(enfocar);
      };
      enfocar();
    };
    button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
    panel.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && panel.classList.contains('open')) { setOpen(false); button.focus(); }
    });
    matchMedia('(min-width: 1101px)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });
  }

  // ---------- Sección activa en la navegación ----------
  // Sólo cuentan los enlaces a secciones de esta misma página: en los Términos, «#contacto» es su sección 06 y no la
  // del inicio. En una página de servicio se marca «Servicios»; en una sección que no está en el menú, ninguno.
  function initActiveSection() {
    const links = [...document.querySelectorAll('.desktop-nav a')];
    const here = location.pathname.replace(/index\.html$/, '');
    if (here.startsWith('/servicios/')) { links.find((a) => a.hash === '#servicios')?.classList.add('active'); return; }
    const byId = new Map(links.filter((a) => a.hash && new URL(a.href).pathname === here).map((a) => [a.hash.slice(1), a]));
    if (!byId.size || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const current = byId.get(entry.target.id);
        for (const a of links) a.classList.toggle('active', a === current);
      }
    }, { rootMargin: '-40% 0px -55% 0px' });
    // También las que no están en el menú (Método): al pasar por ellas no queda marcada la anterior.
    document.querySelectorAll('main > section').forEach((sec) => io.observe(sec));
  }

  // ---------- Detalles decorativos (solo con puntero fino y sin movimiento reducido) ----------
  // Las órbitas y la escultura «Equilibrio 01» siguen al puntero con suavizado; la escultura gira como máximo ±6°.
  function initFlourishes() {
    if (reducedMotion || !finePointer) return;
    const hero = document.querySelector('.hero');
    const sculpture = document.querySelector('.sculpture');
    const orbits = [document.querySelector('.hero-orbit-one'), document.querySelector('.hero-orbit-two')];
    if (hero) {
      let tx = 0, ty = 0, x = 0, y = 0, running = false;
      const step = () => {
        x += (tx - x) * 0.08; y += (ty - y) * 0.08;
        if (orbits[0] && orbits[1]) {
          orbits[0].style.translate = `${x * 18}px ${y * 18}px`;
          orbits[1].style.translate = `${x * -14}px ${y * -14}px`;
        }
        if (sculpture) {
          sculpture.style.setProperty('--sculpture-rotate-y', `${(x * 12).toFixed(2)}deg`);
          sculpture.style.setProperty('--sculpture-rotate-x', `${(y * -12).toFixed(2)}deg`);
          sculpture.style.setProperty('--sculpture-shift-x', `${(x * 14).toFixed(1)}px`);
          sculpture.style.setProperty('--sculpture-shift-y', `${(y * 10).toFixed(1)}px`);
        }
        if (Math.abs(tx - x) > 0.001 || Math.abs(ty - y) > 0.001) requestAnimationFrame(step);
        else { running = false; if (!tx && !ty) sculpture?.classList.remove('is-tilting'); }
      };
      const kick = () => { if (!running) { running = true; sculpture?.classList.add('is-tilting'); requestAnimationFrame(step); } };
      hero.addEventListener('pointermove', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        const r = hero.getBoundingClientRect();
        tx = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5));
        ty = Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5));
        kick();
      }, { passive: true });
      hero.addEventListener('pointerleave', () => { tx = 0; ty = 0; kick(); }, { passive: true });
    }
    const glow = el('div', { class: 'cursor-glow', 'aria-hidden': 'true' });
    document.body.append(glow);
    window.addEventListener('pointermove', (e) => {
      glow.style.opacity = '1';
      glow.style.transform = `translate(${e.clientX - 200}px, ${e.clientY - 200}px)`;
    }, { passive: true });
  }

  // ---------- Encabezado de vidrio: marfil sobre fondos claros, azul marino sobre secciones oscuras ----------
  function initHeaderGlass() {
    const header = document.querySelector('.site-header');
    if (!header) return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { header.classList.toggle('is-scrolled', scrollY > 8); ticking = false; });
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    if (!('IntersectionObserver' in window)) return;
    // Sobre la agenda, el vidrio dejaba ver dos tonos (calendario claro y formulario azul marino): ahí va casi opaco.
    const agenda = document.querySelector('#asesoria-virtual');
    if (agenda) {
      new IntersectionObserver((entries) => { for (const e of entries) header.classList.toggle('is-solid', e.isIntersecting); },
        { rootMargin: '0px 0px -94% 0px' }).observe(agenda);
    }
    const dark = [...document.querySelectorAll('main > section, .site-footer')].filter(isDarkBg);
    if (!dark.length) return;
    // El logotipo claro se descarga después de la carga, solo en páginas con secciones oscuras.
    const ready = () => header.classList.add('glass-ready');
    if (document.readyState === 'complete') ready(); else addEventListener('load', ready, { once: true });
    const under = new Set();
    // Franja delgada a la altura del encabezado: cuenta la sección que queda debajo de él.
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) under.add(e.target); else under.delete(e.target); }
      header.classList.toggle('is-dark', under.size > 0);
    }, { rootMargin: '0px 0px -94% 0px' });
    dark.forEach((s) => io.observe(s));
  }

  // ---------- Barra de acción en móvil: aparece tras la portada y se oculta junto a la agenda, el contacto y el pie ----------
  function initActionBar() {
    const bar = document.querySelector('[data-action-bar]');
    const hero = document.querySelector('.hero');
    if (!bar || !hero || !('IntersectionObserver' in window)) return;
    const blockers = [hero, ...document.querySelectorAll('#asesoria-virtual, #contacto, .site-footer')];
    const visible = new Set();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target); }
      bar.classList.toggle('is-visible', visible.size === 0);
    }, { rootMargin: '0px 0px -12% 0px' });
    blockers.forEach((b) => io.observe(b));
    const dark = [...document.querySelectorAll('main > section')].filter(isDarkBg);
    const under = new Set();
    const below = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) under.add(e.target); else under.delete(e.target); }
      bar.classList.toggle('is-dark', under.size > 0);
    }, { rootMargin: '-94% 0px 0px 0px' });
    dark.forEach((d) => below.observe(d));
  }

  // ---------- Onda al hacer clic en los botones (también en pantallas táctiles; nunca con movimiento reducido) ----------
  function initRipple() {
    if (reducedMotion) return;
    document.addEventListener('click', (e) => {
      const target = e.target.closest?.('.button, .header-advisory, .inbox-submit, .booking-submit, .mobile-action-bar a');
      if (!target || target.disabled) return;
      const r = target.getBoundingClientRect();
      const size = Math.max(r.width, r.height);
      // Con teclado (Enter o espacio) el clic no trae coordenadas: la onda sale del centro.
      const x = e.detail === 0 ? r.width / 2 : e.clientX - r.left;
      const y = e.detail === 0 ? r.height / 2 : e.clientY - r.top;
      const ripple = el('span', { class: 'ripple', 'aria-hidden': 'true' });
      ripple.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`;
      target.append(ripple);
      setTimeout(() => ripple.remove(), 650);
    });
  }

  // ---------- Revelado al hacer scroll (nunca oculta lo que ya está en pantalla) ----------
  function initReveal() {
    if (reducedMotion || !('IntersectionObserver' in window)) return;
    const groups = ['.firm-intro-content > *', '.principles span', '.services-heading > *', '.corporate-feature', '.practice-item', '.method-title-wrap > .section-kicker', '.method-title-wrap > h2', '.method-steps li',
      '.team-heading > *', '.team-card', '.differentiators-heading > *', '.differentiators-grid article', '.virtual-advisory-heading > *', '.contact-heading > *', '.contact-card', '.contact-note',
      '.service-scope-grid > *', '.service-process li'];
    const limit = innerHeight * 0.98;
    const targets = [];
    for (const sel of groups) {
      const nodes = [...document.querySelectorAll(sel)];
      nodes.forEach((n, i) => {
        if (n.getBoundingClientRect().top < limit) return;
        n.classList.add('scroll-reveal');
        n.style.setProperty('--reveal-delay', `${Math.min(i, 6) * 60}ms`);
        targets.push(n);
      });
    }
    if (!targets.length) return;
    document.documentElement.classList.add('js-reveal');
    const done = (n) => { n.classList.remove('scroll-reveal', 'is-visible'); n.style.removeProperty('--reveal-delay'); };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        e.target.classList.add('is-visible');
        // Al terminar se quitan las clases para que las transiciones propias (hover) sigan iguales.
        setTimeout(() => done(e.target), 900 + (parseInt(e.target.style.getPropertyValue('--reveal-delay'), 10) || 0));
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    targets.forEach((t) => io.observe(t));
  }

  // ---------- Configuración pública y Turnstile ----------
  // AbortSignal.timeout no existe antes de Safari/iOS 16: ahí se usa un AbortController con temporizador.
  const timeoutSignal = (ms) => {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), ms);
    return ctrl.signal;
  };
  let configPromise;
  // Si la configuración no llega (red o servidor), no se guarda el fallo: se puede reintentar.
  const getConfig = () => (configPromise ||= fetch('/api/config', { headers: { accept: 'application/json' }, signal: timeoutSignal(8000) })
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
    const accept = form.elements.namedItem('privacy');
    let mounted = false;
    const waiters = new Set();
    const mark = (v) => { form.dataset.verificacion = v; if (v !== 'pendiente') { waiters.forEach((go) => go()); waiters.clear(); } };
    const ctl = {
      state: 'cargando',
      token: () => token,
      // Tras un envío: si la casilla del Aviso sigue marcada se prepara otra verificación; si no, se retira.
      reset: () => {
        if (!mounted) return;
        if (!accept.checked) { unmount(); return; }
        token = ''; mark('pendiente');
        if (window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId);
      },
      // Quien marca la casilla y envía de inmediato no recibe un error: se espera el resultado hasta 10 s.
      settle: () => (ctl.state !== 'activo' || token || form.dataset.verificacion !== 'pendiente' ? Promise.resolve()
        : new Promise((go) => { waiters.add(go); setTimeout(go, 10000); })),
    };
    // Sin mensaje, la línea de estado se vacía pero conserva su lugar: así el formulario no cambia de altura.
    const setStatus = (text, retry) => {
      if (!text) { status?.replaceChildren(); return; }
      if (!status) {
        status = el('p', { class: 'turnstile-status', role: 'status' });
        field?.after(status);
      }
      status.replaceChildren(text);
      if (retry) status.append(' ', el('button', { type: 'button', class: 'turnstile-retry', text: 'Reintentar verificación', onclick: () => (ctl.sitekey ? mount() : init()) }));
    };
    // La verificación envía datos técnicos a Cloudflare. El Aviso (sección 04) dice que esa transferencia se acepta al
    // marcar su casilla: antes de eso no se descarga el script ni se hace ninguna petición a Cloudflare Turnstile.
    // La configuración sí se pide al inicio (es del propio sitio).
    const sync = () => {
      if (ctl.state !== 'activo') return;
      if (accept.checked && !mounted) mount();
      else if (!accept.checked && mounted) unmount();
    };
    accept.addEventListener('change', sync);
    const unmount = () => {
      mounted = false; token = '';
      if (window.turnstile && widgetId !== undefined) window.turnstile.remove(widgetId);
      widgetId = undefined;
      field?.classList.remove('is-active');
      setStatus(''); mark('sin aceptar');
    };
    const compacta = () => Boolean(slot.clientWidth) && slot.clientWidth < 300;
    const mount = async () => {
      mounted = true;
      field?.classList.add('is-active');
      // El recuadro compacto es más alto: se reserva su lugar para que el botón de enviar no se mueva al llegar.
      field?.classList.toggle('es-compacta', compacta());
      mark('pendiente');
      setStatus('Preparando verificación de seguridad…');
      try {
        const ts = await loadTurnstile();
        if (!mounted) return;
        if (widgetId !== undefined) { ts.remove(widgetId); widgetId = undefined; }
        widgetId = ts.render(slot, {
          sitekey: ctl.sitekey,
          action,
          language: 'es',
          theme: 'dark',
          // «flexible» mide como mínimo 300 px; en pantallas más angostas se sale de la tarjeta.
          size: compacta() ? 'compact' : 'flexible',
          'refresh-expired': 'auto',
          'refresh-timeout': 'auto',
          retry: 'auto',
          'response-field': false,
          callback: (t) => { token = t; mark('lista'); setStatus(''); form.querySelector('.form-status [data-ts]')?.remove(); },
          'expired-callback': () => { token = ''; mark('pendiente'); setStatus('Renovando la verificación de seguridad…'); },
          'timeout-callback': () => { token = ''; mark('vencida'); setStatus(`La verificación tardó demasiado. Vuelve a marcarla; ${keep} conserva tus datos.`); },
          'error-callback': (code) => { token = ''; mark('error'); setStatus(turnstileMessage(code, keep)); },
          'unsupported-callback': () => { mark('error'); setStatus('Tu navegador no permite completar la verificación. Escríbenos por WhatsApp o al correo de la firma.'); },
          // Cuando Cloudflare pide marcar la casilla, se dice con palabras; al salir de ese paso, se espera el resultado.
          'before-interactive-callback': () => { mark('interactiva'); setStatus('Marca la casilla de verificación para continuar.'); },
          'after-interactive-callback': () => { if (token) return; mark('pendiente'); setStatus('Comprobando la verificación…'); },
        });
        // El widget ya muestra su propio estado mientras verifica: la línea de abajo sólo habla si hace falta algo.
        if (!token) setStatus('');
      } catch {
        if (!mounted) return;
        mark('error');
        setStatus(`No se pudo cargar la verificación. Revisa tu conexión; ${keep} conserva tus datos.`, true);
      }
    };
    const init = () => {
      ctl.state = 'cargando';
      setStatus('Preparando verificación de seguridad…');
      // Un fallo síncrono (API que el navegador no tiene) se trata igual que un fallo de red: con aviso y reintento.
      let pending;
      try { pending = getConfig(); } catch (err) { pending = Promise.reject(err); }
      pending.then((config) => {
        if (!config.turnstileSiteKey || !slot) { ctl.state = 'apagado'; field?.remove(); status?.remove(); status = null; return; }
        ctl.state = 'activo';
        ctl.sitekey = config.turnstileSiteKey;
        setStatus('');
        mark('sin aceptar');
        sync();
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

  // Lo que falta de la verificación se marca (data-ts) para retirarlo en cuanto se complete, sin tocar otros avisos.
  const showBlocked = (status, text) => { showStatus(status, 'error', text); if (status.firstElementChild) status.firstElementChild.dataset.ts = ''; };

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

  // Sin red o sin respuesta, el mensaje queda en español y el botón no se queda bloqueado. El límite de 45 s cubre
  // el peor caso del servidor (verificación, agenda y correos, cada uno con 8 s), para no cortar un envío que sí se registra.
  async function postJson(url, payload) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    let res;
    let data = {};
    try {
      res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal });
      data = await res.json().catch((err) => { if (err.name === 'AbortError') throw err; return {}; });
    } catch (err) {
      throw new Error(err.name === 'AbortError'
        ? 'No recibimos respuesta a tiempo. Revisa tu conexión e intenta de nuevo; tus datos permanecen guardados. Si el problema sigue, escríbenos por WhatsApp.'
        : 'No hay conexión. Revisa tu internet e intenta de nuevo; tus datos permanecen guardados.');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok || !data.reference) throw new Error(data.message || 'No fue posible registrar la solicitud. Intenta de nuevo o escríbenos por WhatsApp.');
    return data;
  }

  // Primero los campos por escribir o elegir y después las casillas: así el primer aviso no es una casilla a mitad del
  // formulario cuando todavía faltan el nombre o el mensaje.
  const firstInvalid = (form) => {
    const bad = [...form.elements].filter((x) => x.willValidate && !x.validity.valid);
    return bad.find((x) => x.type !== 'checkbox') || bad[0] || null;
  };
  // Señala el campo (burbuja del navegador y foco) y devuelve su explicación; vacío si todo está completo.
  const checkForm = (form) => {
    const f = firstInvalid(form);
    if (!f) return '';
    f.reportValidity();
    f.focus();
    return invalidMessage(f);
  };
  // Explica el campo que falta o no cumple, en lugar de un mensaje genérico (la burbuja del navegador es efímera).
  const invalidMessage = (f) => {
    if (!f) return 'Revisa los campos obligatorios.';
    const name = (f.labels?.[0]?.textContent || '').trim();
    const field = name ? `el campo «${name}»` : 'el campo marcado';
    const v = f.validity;
    if (f.type === 'checkbox') {
      if (f.name === 'privacy') return 'Marca la casilla del Aviso de Privacidad para continuar.';
      if (f.name === 'thirdPartyDataDeclared') return 'Marca la casilla sobre datos de terceras personas para continuar.';
      return 'Marca la casilla pendiente para continuar.';
    }
    if (v.valueMissing) return f.tagName === 'SELECT' ? `Elige una opción en ${field}.` : `Completa ${field}.`;
    if (v.tooShort) return `Escribe al menos ${f.minLength} caracteres en ${field} (llevas ${f.value.length}).`;
    if (v.typeMismatch && f.type === 'email') return 'Revisa el correo: parece incompleto o mal escrito.';
    if (v.tooLong) return `${field[0].toUpperCase()}${field.slice(1)} admite hasta ${f.maxLength} caracteres.`;
    return `Revisa ${field}.`;
  };

  // «Mínimo N caracteres · llevas M.» debajo del campo; se actualiza al escribir.
  const counter = (field, hint) => {
    const sync = () => { if (field && hint) hint.textContent = field.value.length ? `Mínimo ${field.minLength} caracteres · llevas ${field.value.length}.` : `Mínimo ${field.minLength} caracteres.`; };
    field?.addEventListener('input', sync);
    return sync;
  };

  // ---------- Buzón Jurídico ----------
  function initContactForm() {
    const form = document.querySelector('[data-contact-form]');
    if (!form) return;
    const KEY = 'milla:contact-draft:v1';
    const category = form.elements.namedItem('category');
    const consultationOnly = [form.querySelector('#inbox-parties')?.closest('.field-group'), form.querySelector('.consultation-matter')].filter(Boolean);
    const thirdParty = form.elements.namedItem('thirdPartyDataDeclared');
    const matter = form.elements.namedItem('matter');
    const message = form.elements.namedItem('message');
    const guidance = form.querySelector('.consultation-guidance');
    const syncCount = counter(message, form.querySelector('#inbox-message-hint'));
    // Ejemplo del campo según el tipo de mensaje; la guía de hechos y los 80 caracteres son sólo para una consulta.
    const EXAMPLES = {
      'Consulta inicial': message?.placeholder || '',
      'Sugerencia para la firma': 'Cuéntanos qué podríamos hacer mejor.',
      'Seguimiento de atención': 'Indica tu folio y lo que necesitas saber.',
      'Alianza o asunto corporativo': 'Describe la propuesta, la organización y el objetivo.',
    };
    const syncCategory = () => {
      const isConsultation = !category || category.value === 'Consulta inicial';
      consultationOnly.forEach((g) => { g.hidden = !isConsultation; });
      if (thirdParty) thirdParty.required = isConsultation;
      // La materia no viene preseleccionada: en una consulta hay que elegirla.
      if (matter) matter.required = isConsultation;
      if (guidance) guidance.hidden = !isConsultation;
      if (message) {
        message.minLength = isConsultation ? 80 : 20;
        message.placeholder = EXAMPLES[category?.value] ?? EXAMPLES['Consulta inicial'];
      }
      syncCount();
    };
    applyDraft(form, readDraft(KEY));
    syncCategory();
    category?.addEventListener('change', syncCategory);
    form.addEventListener('input', () => saveDraft(KEY, form));
    form.addEventListener('change', () => saveDraft(KEY, form));

    const status = form.querySelector('.form-status');
    const submit = form.querySelector('.inbox-submit');
    const submitLabel = submit.firstChild.textContent;
    // El botón llega deshabilitado en el HTML: sin JavaScript el navegador no envía el formulario a ciegas.
    submit.disabled = false;
    // El envío se registra antes de preparar Turnstile: si algo falla al prepararlo, nunca queda el envío nativo.
    let ts = { state: 'error', token: () => '', reset: () => {}, settle: async () => {} };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveDraft(KEY, form);
      const invalid = checkForm(form);
      if (invalid) { showStatus(status, 'error', invalid); return; }
      submit.disabled = true;
      submit.firstChild.textContent = 'Verificando…';
      status.replaceChildren();
      await ts.settle();
      const blocked = turnstileBlock(ts);
      if (blocked) { showBlocked(status, blocked); submit.disabled = false; submit.firstChild.textContent = submitLabel; return; }
      const fd = new FormData(form);
      const isConsultation = fd.get('category') === 'Consulta inicial';
      submit.firstChild.textContent = 'Registrando mensaje…';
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
        showStatus(status, 'success', ['Recibimos tu mensaje. Tu folio es ', el('strong', { text: data.reference }), '; consérvalo para cualquier seguimiento.',
          data.delivery?.email === 'sent' ? ' También te enviamos el acuse por correo.' : ' Una persona del equipo lo revisará y te responderá al correo que nos diste.']);
        form.reset(); clearDraft(KEY); syncCategory();
      } catch (err) {
        showStatus(status, 'error', err.message);
      } finally {
        submit.disabled = false;
        submit.firstChild.textContent = submitLabel;
        ts.reset();
      }
    });
    ts = createTurnstile(form, 'el formulario', 'contacto');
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
      availability: {}, closed: new Set(), loading: 'loading', abort: null,
    };

    const monthLabel = el('strong');
    const prev = el('button', { type: 'button', 'aria-label': 'Mes anterior', text: '←' });
    const next = el('button', { type: 'button', 'aria-label': 'Mes siguiente', text: '→' });
    const grid = el('div', { class: 'calendar-grid', role: 'group' });
    const timesLabel = el('p', { 'aria-live': 'polite' });
    const timesRow = el('div');
    const topicLabel = el('label', { for: 'booking-topic' });
    const topic = el('select', { id: 'booking-topic', name: 'topic', required: true });
    const recipient = el('select', { id: 'booking-recipient', name: 'recipient' }, [
      el('option', { value: 'erika', text: 'Abogada Titular · consulta jurídica' }),
      el('option', { value: 'socios', text: 'Socio Director · alianzas y Alta Dirección' }),
      el('option', { value: 'ambos', text: 'Coordinación conjunta · empresa o proyecto' }),
    ]);
    const context = el('textarea', { id: 'booking-context', name: 'context', rows: 5, minlength: 20, maxlength: 5000, required: true, 'aria-describedby': 'booking-context-hint' });
    const status = el('div', { class: 'form-status', 'aria-live': 'polite' });
    // Aviso junto al calendario cuando se intenta enviar sin día u hora: en el teléfono, el botón queda muy lejos de él.
    const pickHint = el('p', { class: 'calendar-hint', role: 'alert' });
    const submit = el('button', { class: 'booking-submit', type: 'submit' }, ['Solicitar videollamada', el('span', { 'aria-hidden': 'true', text: '↗' })]);
    const contextHint = el('p', { class: 'field-guidance', id: 'booking-context-hint', text: 'Mínimo 20 caracteres.' });
    const syncContextCount = counter(context, contextHint);
    const field = (label, control, extra = []) => el('div', { class: 'field-group' }, [label, control, ...extra]);

    // id="agenda": destino de «Agendar consulta» (lo hereda del marcador que reemplaza).
    const form = el('form', { class: 'advisory-booking', id: 'agenda', method: 'post', novalidate: true }, [
      el('div', { class: 'booking-calendar' }, [
        el('div', { class: 'calendar-toolbar' }, [prev, monthLabel, next]),
        pickHint,
        grid,
        el('div', { class: 'booking-times', role: 'group', 'aria-label': 'Horarios propuestos' }, [timesLabel, timesRow]),
      ]),
      el('div', { class: 'booking-details' }, [
        field(el('label', { for: 'booking-recipient', text: 'Atención solicitada' }), recipient),
        field(el('label', { for: 'booking-parties', text: 'Personas o empresas relacionadas (opcional)' }),
          el('textarea', { id: 'booking-parties', name: 'relatedParties', rows: 2, maxlength: 1500, placeholder: 'Contrapartes, empresas o personas vinculadas; separa cada nombre con una coma.' }),
          [el('p', { class: 'field-guidance', text: 'Lo usamos para revisar posibles conflictos de interés y entender tu solicitud.' }),
            el('label', { class: 'privacy-check' }, [el('input', { name: 'thirdPartyDataDeclared', type: 'checkbox', required: true }),
              el('span', { text: 'Si menciono a otras personas, tengo derecho a compartir sus datos y sólo doy los necesarios para esta solicitud.' })])]),
        field(topicLabel, topic),
        el('div', { class: 'booking-inline-fields' }, [
          field(el('label', { for: 'booking-name', text: 'Nombre completo' }), el('input', { id: 'booking-name', name: 'name', type: 'text', autocomplete: 'name', minlength: 2, maxlength: 120, required: true })),
          field(el('label', { for: 'booking-email', text: 'Correo' }), el('input', { id: 'booking-email', name: 'email', type: 'email', autocomplete: 'email', maxlength: 180, required: true })),
        ]),
        field(el('label', { for: 'booking-phone', text: 'Teléfono / WhatsApp (opcional)' }), el('input', { id: 'booking-phone', name: 'phone', type: 'tel', autocomplete: 'tel', maxlength: 40 })),
        el('div', { class: 'field-group honeypot-field', hidden: true, 'aria-hidden': 'true' }, [el('label', { for: 'booking-sitio', text: 'Deja este campo vacío' }), el('input', { id: 'booking-sitio', name: 'sitio', type: 'text', tabindex: -1, autocomplete: 'off' })]),
        field(el('label', { for: 'booking-context', text: 'Contexto' }), context, [contextHint]),
        // Aviso simplificado antes de la casilla (art. 16, fracción II): fracciones I a IV del art. 15 y dónde está el integral.
        el('p', { class: 'field-guidance privacy-short' }, [el('strong', { text: 'Aviso de privacidad simplificado.' }),
          ' Yohualli Emiliano García Milla (MILLA ABOGADOS) es responsable de tus datos. Con tu consentimiento usamos tu nombre, tus datos de contacto y lo que nos cuentes para revisar si podemos atender tu asunto, incluido si hay un conflicto de interés, y para coordinar y confirmar tu cita. También guardamos cómo llegaste al sitio y, hasta por 24 horas, una huella seudonimizada de tu conexión para evitar abusos. Sin tu consentimiento sólo los usamos para cumplir la ley y, si se formaliza el servicio, para administrarlo. No pedimos datos sensibles. Cloudflare hace la verificación de seguridad y usa por su cuenta datos técnicos de tu conexión para detectar programas automatizados; al marcar la casilla aceptas esa transferencia y sólo entonces empieza la verificación. Si no estás de acuerdo, puedes escribirnos por WhatsApp, teléfono o correo. No usamos tus datos para publicidad. Para limitar su uso o ejercer tus derechos escribe a ',
          el('a', { href: 'mailto:socios@millabogados.com', text: 'socios@millabogados.com' }), '. Consulta el ',
          el('a', { href: '/aviso-de-privacidad', text: 'aviso integral' }), '.']),
        el('label', { class: 'privacy-check' }, [el('input', { name: 'privacy', type: 'checkbox', required: true }),
          el('span', {}, ['He leído el ', el('a', { href: '/aviso-de-privacidad', text: 'Aviso de Privacidad' }), ' y autorizo el uso de estos datos, incluidos los patrimoniales o financieros que yo incluya en el contexto, para coordinar y responder esta solicitud.'])]),
        el('div', { class: 'turnstile-field' }, [el('div', { 'data-turnstile': true }), el('p', { text: 'La verificación de seguridad empieza al marcar la casilla del Aviso de Privacidad.' })]),
        submit,
        status,
        el('p', { class: 'booking-note', text: 'Tu solicitud se registra con un folio y el horario queda apartado de forma provisional. Te confirmamos la cita y el enlace por correo o WhatsApp. Pedir la cita no crea por sí mismo una relación abogado-cliente.' }),
        el('p', { class: 'booking-note urgent-note' }, ['Si tienes un plazo por vencer o una audiencia próxima, no esperes a la videollamada: ',
          el('a', { href: 'tel:+525561490498', text: 'llámanos' }), ' o escríbenos por ',
          el('a', { href: 'https://wa.me/525561490498', target: '_blank', rel: 'noreferrer', text: 'WhatsApp' }), '. Esta solicitud no garantiza atención inmediata.']),
      ]),
    ]);

    // Sin opción preseleccionada: el tema o la materia lo elige la persona (el servidor rechaza uno vacío).
    const renderTopics = (keep) => {
      const list = TOPICS[state.recipient];
      topic.replaceChildren(el('option', { value: '', disabled: true, selected: true, text: state.recipient === 'erika' ? 'Selecciona la materia' : 'Selecciona el tema' }),
        ...list.map((t) => el('option', { text: t })));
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
      grid.setAttribute('aria-label', `Calendario de ${label}. Cambia de día con las flechas`);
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
        const closed = state.closed.has(key);
        const disabled = date < min || date > max || weekend || closed || (state.loading === 'ready' && !(state.availability[key] || []).length);
        const dayName = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date);
        cells.push(el('button', {
          type: 'button', class: [state.date === key ? 'selected' : '', closed ? 'is-closed' : ''].filter(Boolean).join(' ') || false, disabled, 'data-key': key,
          'aria-pressed': String(state.date === key),
          'aria-label': closed ? `${dayName}, inhábil` : dayName,
          title: closed ? 'Día inhábil' : false,
          text: String(d),
          onclick: () => { state.date = key; state.time = ''; status.replaceChildren(); pickHint.replaceChildren(); persist(); render(); },
        }));
      }
      while (cells.length % 7) cells.push(el('span', { class: 'calendar-empty' }));
      grid.replaceChildren(...cells);
      // Una sola parada de tabulador por mes; entre días se pasa con las flechas.
      const free0 = [...grid.querySelectorAll('button:not(:disabled)')];
      const stop = free0.find((b) => b.dataset.key === focusKey) || free0.find((b) => b.dataset.key === state.date) || free0[0];
      free0.forEach((b) => { b.tabIndex = b === stop ? 0 : -1; });
      // La fecha elegida se muestra siempre, también al navegar a otro mes.
      const chosen = state.date ? ' · ' + new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${state.date}T12:00:00Z`)) : '';
      const timesText = 'Hora propuesta · Ciudad de México' + chosen + (state.loading === 'loading' ? ' · consultando agenda…' : '') +
        (state.loading === 'error' ? ' · no fue posible consultar la agenda; intenta de nuevo o escríbenos por WhatsApp' : '');
      if (timesLabel.textContent !== timesText) timesLabel.textContent = timesText;
      const free = state.availability[state.date] || [];
      const slots = SLOTS.map((t) => el('button', {
        type: 'button', class: state.time === t ? 'selected' : '', 'aria-pressed': String(state.time === t), 'data-key': `h${t}`,
        disabled: !state.date || state.loading !== 'ready' || !free.includes(t), text: t,
        onclick: () => { state.time = t; status.replaceChildren(); pickHint.replaceChildren(); persist(); render(); },
      }));
      if (state.loading === 'error') slots.push(el('button', { type: 'button', class: 'booking-retry', 'data-key': 'retry', text: 'Reintentar', onclick: () => load() }));
      timesRow.replaceChildren(...slots);
      if (focusKey) {
        const target = focusKey === 'prev' ? (prev.disabled ? next : prev)
          : focusKey === 'next' ? (next.disabled ? prev : next)
            : form.querySelector(`[data-key="${focusKey}"]:not(:disabled)`)
              || grid.querySelector('button[aria-pressed="true"]:not(:disabled)')
              || grid.querySelector('button:not(:disabled)');
        if (target && !target.disabled) target.focus();
      }
    };

    // Llegada nueva a /#agenda (no una recarga ni «Atrás»).
    const llegada = performance.getEntriesByType?.('navigation')[0]?.type;
    const aLaAgenda = location.hash === '#agenda' && llegada !== 'reload' && llegada !== 'back_forward';
    let primera = true;
    let touched = false;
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
        state.closed = new Set(Array.isArray(data.closed) ? data.closed.filter((d) => typeof d === 'string') : []);
        state.loading = 'ready';
        if (state.closed.has(state.date)) {
          state.date = ''; state.time = ''; persist();
          showStatus(status, 'error', 'El día que habías elegido es inhábil; elige otro. Tus datos siguen guardados.');
        }
        // Al abrir, si a este mes ya no le quedan días disponibles, se muestra el siguiente.
        const sigue = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() + 1, 1);
        if (primera && !state.date && sigue <= max && !Object.values(state.availability).some((h) => h.length)) {
          primera = false; state.month = sigue;
          await load();
          if (aLaAgenda && !touched && (!document.activeElement || document.activeElement === document.body)) focusDay();
          return;
        }
        primera = false;
        // Sólo se descarta la hora si la fecha elegida está en el rango consultado (cambiar de mes no la borra).
        if (state.date && state.date >= start && state.date <= end && !(data.availability[state.date] || []).includes(state.time)) state.time = '';
      } catch (err) {
        if (err.name === 'AbortError') return;
        state.availability = {}; state.loading = 'error';
      }
      render();
    };

    const persist = () => saveDraft(KEY, form, { date: state.date, time: state.time, recipient: state.recipient, topic: topic.value });

    grid.addEventListener('keydown', (e) => {
      const days = [...grid.querySelectorAll('button:not(:disabled)')];
      const i = days.indexOf(e.target);
      if (i < 0) return;
      const day = (b) => Number(b.textContent);
      const here = day(e.target);
      const to = { ArrowRight: () => days[i + 1], ArrowLeft: () => days[i - 1], Home: () => days[0], End: () => days[days.length - 1],
        ArrowDown: () => days.find((b) => day(b) > here && (day(b) - here) % 7 === 0),
        ArrowUp: () => days.filter((b) => day(b) < here && (here - day(b)) % 7 === 0).pop() }[e.key];
      if (!to) return;
      e.preventDefault();
      const target = to();
      if (!target) return;
      days.forEach((b) => { b.tabIndex = b === target ? 0 : -1; });
      target.focus();
    });
    prev.addEventListener('click', () => { state.month = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() - 1, 1); load(); });
    next.addEventListener('click', () => { state.month = utcNoon(state.month.getUTCFullYear(), state.month.getUTCMonth() + 1, 1); load(); });
    recipient.addEventListener('change', () => { state.recipient = recipient.value; state.date = ''; state.time = ''; renderTopics(); status.replaceChildren(); persist(); load(); });
    form.addEventListener('input', persist);
    form.addEventListener('change', persist);

    host.replaceWith(form);
    applyDraft(form, draft);
    syncContextCount();
    recipient.value = state.recipient;
    renderTopics(draft?.extra?.topic);
    if (state.date) {
      const [yy, mm] = state.date.split('-').map(Number);
      const candidate = utcNoon(yy, mm - 1, 1);
      if (candidate >= utcNoon(min.getUTCFullYear(), min.getUTCMonth(), 1) && candidate <= max) state.month = candidate;
      else { state.date = ''; state.time = ''; }
    }
    load();
    // «Agendar consulta» trae a la agenda: el foco pasa al día elegido o al primero disponible, para escoger fecha de
    // inmediato (con ratón no se dibuja el contorno; con teclado sí).
    const firstDay = () => grid.querySelector('button[aria-pressed="true"]:not(:disabled)') || grid.querySelector('button:not(:disabled)');
    const focusDay = () => firstDay()?.focus({ preventScroll: true });
    // Si desde el inicio hasta el destino no cabe en la pantalla (teléfono horizontal, zoom), se centra el destino.
    const bajoEncabezado = () => Math.max(0, document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0);
    const cabe = (inicio, destino) => !destino || destino.getBoundingClientRect().bottom - inicio.getBoundingClientRect().top <= innerHeight - bajoEncabezado();
    const aLaVista = (inicio, destino, behavior) => {
      const junto = cabe(inicio, destino);
      (junto ? inicio : destino).scrollIntoView({ block: junto ? 'start' : 'center', behavior });
    };
    document.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href$="#agenda"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (new URL(a.href, location.href).pathname !== location.pathname) return;
      setTimeout(() => { if (!cabe(form, firstDay())) aLaVista(form, firstDay(), reducedMotion ? 'instant' : 'smooth'); focusDay(); }, 0);
    });
    // Al llegar desde otra página, las imágenes y las fuentes de arriba todavía cambian la altura: se coloca al inicio, al
    // terminar la carga y con las fuentes listas, sin desplazamiento suave, y se deja en paz en cuanto la persona actúa.
    // Al recargar o volver con «Atrás», el navegador recupera la posición y no se toca.
    if (aLaAgenda) {
      for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, () => { touched = true; }, { once: true, passive: true });
      const place = () => { if (touched) return; aLaVista(form, firstDay(), 'instant'); focusDay(); };
      requestAnimationFrame(place);
      if (document.readyState !== 'complete') addEventListener('load', () => requestAnimationFrame(place), { once: true });
      document.fonts?.ready.then(() => requestAnimationFrame(place));
    }
    const askWhen = () => {
      const text = !state.date ? 'Elige el día de tu videollamada para continuar.' : 'Elige la hora de tu videollamada para continuar.';
      showStatus(status, 'error', `${text} Tus datos permanecen guardados.`);
      (state.date ? timesRow : grid).before(pickHint);
      pickHint.textContent = text;
      const target = state.date ? timesRow.querySelector('button:not(:disabled)') || firstDay() : firstDay();
      // Sólo se desplaza si lo que falta no está a la vista: en una pantalla amplia el botón y el aviso no se mueven.
      const falta = (state.date ? timesRow : grid).getBoundingClientRect();
      if (falta.top < bajoEncabezado() || falta.bottom > innerHeight) aLaVista(state.date ? timesLabel : form, target, reducedMotion ? 'instant' : 'smooth');
      target?.focus({ preventScroll: true });
    };
    // Igual que en el Buzón: el envío se registra antes de preparar Turnstile.
    let ts = { state: 'error', token: () => '', reset: () => {}, settle: async () => {} };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      persist();
      const invalid = checkForm(form);
      if (invalid) { showStatus(status, 'error', invalid); return; }
      if (!state.date || !state.time) { askWhen(); return; }
      submit.disabled = true;
      submit.firstChild.textContent = 'Verificando…';
      status.replaceChildren();
      await ts.settle();
      const blocked = turnstileBlock(ts);
      if (blocked) { showBlocked(status, blocked); submit.disabled = false; submit.firstChild.textContent = 'Solicitar videollamada'; return; }
      const fd = new FormData(form);
      submit.firstChild.textContent = 'Registrando solicitud…';
      try {
        const data = await postJson('/api/advisory', {
          name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'),
          recipient: state.recipient, topic: topic.value, context: fd.get('context'),
          requestedDate: state.date, requestedTime: state.time, sitio: fd.get('sitio'),
          privacyAccepted: fd.get('privacy') === 'on', turnstileToken: ts.token(), source: sourceLabel(),
          relatedParties: fd.get('relatedParties'), thirdPartyDataDeclared: fd.get('thirdPartyDataDeclared') === 'on',
        });
        showStatus(status, 'success', ['Registramos tu solicitud con el folio ', el('strong', { text: data.reference }),
          '. Apartamos el horario de forma provisional; te confirmamos la cita y el enlace por correo o WhatsApp.',
          data.delivery?.email === 'sent' ? ' El acuse ya está en tu correo.' : '']);
        form.reset(); clearDraft(KEY); syncContextCount();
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
    ts = createTurnstile(form, 'la solicitud', 'cita');
  }

  // Cada parte arranca por separado: si una falla en un navegador antiguo, las demás (agenda incluida) siguen funcionando.
  const start = () => {
    for (const init of [initMenu, initActiveSection, initHeaderGlass, initActionBar, initReveal, initFlourishes, initRipple, initContactForm, initBooking]) {
      try { init(); } catch (err) { console.error(err); }
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
