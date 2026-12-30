// MILLA ABOGADOS · comportamiento del sitio. El diseño que sigue está en DESIGN.md.
// Este archivo no usa librerías; sólo la escultura 3D (assets/escultura.js, con three.js) se carga aparte y al final.
// Menú, navegación activa, encabezado de vidrio, barra del teléfono, agenda con Turnstile, áreas,
// escultura y pasos del método, luz del vidrio y onda al clic.
(() => {
  'use strict';

  // La versión con la que se pidió este archivo; la escultura se pide con la misma.
  const VERSION = new URL(document.currentScript?.src || location.href).search;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const UNA_COLUMNA = matchMedia('(max-width: 59.9375em)');
  const TZ = 'America/Mexico_City';
  const CORREO = 'contacto@millabogados.mx';
  const WHATSAPP = 'https://wa.me/525561490498';

  const limita = (v, a, b) => Math.min(b, Math.max(a, v));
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
  const aWhatsApp = (texto = 'WhatsApp') => el('a', { href: WHATSAPP, target: '_blank', rel: 'noreferrer', text: texto });
  const aCorreo = () => el('a', { href: `mailto:${CORREO}`, text: CORREO });

  // Secciones oscuras: las que tienen fondo azul marino (áreas, cierre de las páginas interiores y pie).
  const esOscura = (node) => {
    const m = getComputedStyle(node).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!m || (m[3] !== undefined && Number(m[3]) < 0.5)) return false;
    const [r, g, b] = m.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 70;
  };

  // ---------- Menú del teléfono ----------
  function initMenu() {
    const button = document.querySelector('.boton-menu');
    const panel = document.querySelector('.menu-panel');
    const header = document.querySelector('.encabezado');
    if (!button || !panel) return;
    // Mientras el panel está abierto, lo de atrás no recibe foco (el panel es un diálogo modal).
    const behind = () => [...document.querySelectorAll('.saltar, main, .pie, .barra'),
      ...(header ? [...header.children].filter((c) => c !== button) : [])];
    const setOpen = (open) => {
      behind().forEach((n) => { if (open) n.setAttribute('inert', ''); else n.removeAttribute('inert'); });
      button.setAttribute('aria-expanded', String(open));
      button.textContent = open ? 'Cerrar' : 'Menú';
      panel.classList.toggle('abierto', open);
      panel.setAttribute('aria-hidden', String(!open));
      if (open) panel.removeAttribute('inert'); else panel.setAttribute('inert', '');
      header?.classList.toggle('con-menu', open);
      document.documentElement.classList.toggle('menu-abierto', open);
      if (!open) return;
      const first = panel.querySelector('a');
      // Con movimiento reducido el panel tarda unos cuadros en ser visible y el primer intento no toma el foco: se repite
      // en cada cuadro hasta que lo toma, mientras el foco siga en el botón (si la persona ya lo movió, no se le quita).
      let intentos = 30;
      const enfocar = () => {
        if (!first || !panel.classList.contains('abierto') || panel.contains(document.activeElement)) return;
        if (document.activeElement !== button && document.activeElement !== document.body) return;
        first.focus();
        if (document.activeElement !== first && intentos-- > 0) requestAnimationFrame(enfocar);
      };
      enfocar();
    };
    button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
    panel.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && panel.classList.contains('abierto')) { setOpen(false); button.focus(); }
    });
    UNA_COLUMNA.addEventListener('change', (m) => { if (!m.matches && panel.classList.contains('abierto')) setOpen(false); });
  }

  // ---------- Sección activa en la navegación ----------
  // «Áreas de atención» y «Diferenciadores» llevan a su página, y en el inicio marcan la sección del mismo nombre.
  function initSeccionActiva() {
    const links = [...document.querySelectorAll('.menu-ancho a')];
    const aqui = location.pathname.replace(/index\.html$/, '').replace(/\.html$/, '');
    const ruta = (a) => new URL(a.href).pathname;
    const propia = links.find((a) => ruta(a) !== '/' && !a.hash && (aqui === ruta(a) || aqui.startsWith(`${ruta(a)}/`)));
    if (propia) { propia.classList.add('activo'); if (aqui === ruta(propia)) propia.setAttribute('aria-current', 'page'); return; }
    if (aqui !== '/' || !('IntersectionObserver' in window)) return;
    const porId = new Map(links.map((a) => [a.hash ? a.hash.slice(1) : ruta(a).slice(1), a]));
    // También cuentan las que no están en el menú (la portada, el método): al pasar por ellas no queda marcada la anterior.
    const secciones = [...document.querySelectorAll('main > section, .pie')];
    const enFranja = new Set();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) enFranja.add(e.target); else enFranja.delete(e.target); }
      const ultima = secciones.filter((s) => enFranja.has(s)).pop();
      if (ultima) for (const a of links) a.classList.toggle('activo', a === porId.get(ultima.id));
    }, { rootMargin: '-40% 0px -50% 0px' });
    secciones.forEach((s) => io.observe(s));
  }

  // ---------- Encabezado de vidrio: marfil sobre fondos claros, azul marino sobre secciones oscuras ----------
  function initEncabezado() {
    const header = document.querySelector('.encabezado');
    if (!header || !('IntersectionObserver' in window)) return;
    const oscuras = [...document.querySelectorAll('main > section, .pie')].filter(esOscura);
    if (!oscuras.length) return;
    // El logotipo claro se descarga después de la carga, sólo en páginas con secciones oscuras.
    const listo = () => header.classList.add('con-logo-claro');
    if (document.readyState === 'complete') listo(); else addEventListener('load', listo, { once: true });
    const debajo = new Set();
    // Franja de 1 px a la mitad del encabezado: cuenta la sección que queda debajo de él, sea cual sea el alto de la ventana.
    let io = null;
    const vigilar = () => {
      io?.disconnect();
      debajo.clear();
      const mitad = Math.round(header.offsetTop + header.offsetHeight / 2);
      io = new IntersectionObserver((entries) => {
        for (const e of entries) { if (e.isIntersecting) debajo.add(e.target); else debajo.delete(e.target); }
        header.classList.toggle('sobre-noche', debajo.size > 0);
      }, { rootMargin: `-${mitad}px 0px -${Math.max(0, innerHeight - mitad - 1)}px 0px` });
      oscuras.forEach((s) => io.observe(s));
    };
    vigilar();
    addEventListener('resize', vigilar, { passive: true });
  }

  // ---------- Barra del teléfono: aparece cuando la agenda (o el inicio de la página) ya no se ve y se oculta en el pie ----------
  function initBarra() {
    const barra = document.querySelector('[data-barra]');
    if (!barra || !('IntersectionObserver' in window)) return;
    const estorban = [...document.querySelectorAll('.portada, #agenda, .inicio-pagina, .cierre, .pie')];
    const visibles = new Set();
    let medido = false;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) visibles.add(e.target); else visibles.delete(e.target); }
      medido = true;
      barra.classList.toggle('es-visible', medido && visibles.size === 0);
    }, { rootMargin: '-80px 0px 0px 0px' });
    estorban.forEach((b) => io.observe(b));
    const oscuras = [...document.querySelectorAll('main > section')].filter(esOscura);
    const debajo = new Set();
    const abajo = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) debajo.add(e.target); else debajo.delete(e.target); }
      barra.classList.toggle('sobre-noche', debajo.size > 0);
    }, { rootMargin: '-94% 0px -5% 0px' });
    oscuras.forEach((d) => abajo.observe(d));
  }

  // ---------- Onda al hacer clic en los botones (también en pantallas táctiles; nunca con movimiento reducido) ----------
  function initOnda() {
    if (reducedMotion) return;
    document.addEventListener('click', (e) => {
      const target = e.target.closest?.('.boton');
      if (!target || target.disabled) return;
      const r = target.getBoundingClientRect();
      const size = Math.max(r.width, r.height);
      // Con teclado (Enter o espacio) el clic no trae coordenadas: la onda sale del centro.
      const x = e.detail === 0 ? r.width / 2 : e.clientX - r.left;
      const y = e.detail === 0 ? r.height / 2 : e.clientY - r.top;
      const onda = el('span', { class: 'onda', 'aria-hidden': 'true' });
      onda.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`;
      target.append(onda);
      setTimeout(() => onda.remove(), 650);
    });
  }

  // ---------- Vidrio: la luz del canto sigue al puntero ----------
  function initVidrio() {
    if (!finePointer || reducedMotion) return;
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      // Primero se mide y después se escribe: así el navegador no vuelve a acomodar la página en cada movimiento.
      const paneles = [...document.querySelectorAll('.vidrio')];
      const cajas = paneles.map((p) => p.getBoundingClientRect());
      paneles.forEach((p, i) => {
        const r = cajas[i];
        if (r.bottom < -200 || r.top > innerHeight + 200) return;
        p.style.setProperty('--luz-x', `${Math.round(e.clientX - r.left)}px`);
        p.style.setProperty('--luz-y', `${Math.round(e.clientY - r.top)}px`);
      });
    }, { passive: true });
  }

  // ---------- Áreas de atención: al señalar o enfocar un área, el panel muestra su enfoque y sus temas ----------
  function initAreas() {
    const seccion = document.querySelector('[data-areas]');
    if (!seccion) return;
    const enlaces = [...seccion.querySelectorAll('[data-area]')];
    const fichas = [...seccion.querySelectorAll('[data-ficha]')];
    const mostrar = (area) => {
      enlaces.forEach((a) => a.classList.toggle('es-actual', a.dataset.area === area));
      fichas.forEach((f) => f.classList.toggle('es-visible', f.dataset.ficha === area));
    };
    enlaces.forEach((a) => {
      a.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') mostrar(a.dataset.area); });
      a.addEventListener('focus', () => mostrar(a.dataset.area));
    });
    mostrar(enlaces[0]?.dataset.area);
  }

  // ---------- Escultura «Equilibrio 01» en 3D (three.js, en su propio archivo) y pasos del método ----------
  // Un solo lienzo que se muda entre la portada y el método. Se descarga cuando la página ya se puede leer y usar; sin
  // aceleración gráfica, con movimiento reducido o con ahorro de datos queda la imagen fija de la misma escultura.
  function initEscultura() {
    const portada = document.querySelector('[data-escultura="portada"]');
    const metodo = document.querySelector('[data-escultura="metodo"]');
    const seccion = document.querySelector('[data-metodo]');
    const pasos = [...(seccion?.querySelectorAll('.metodo-pasos li') || [])];
    let obra = null;
    let actual = null;
    let elegido = -1;
    let avance = 0;

    // ----- Método: el avance sale del desplazamiento; señalar un paso lo muestra -----
    const medirAvance = () => {
      // En una columna, la etapa es el paso que se está leyendo.
      if (UNA_COLUMNA.matches) {
        const l = pasos[0].parentElement.getBoundingClientRect();
        return limita(((innerHeight * 0.7 - l.top) / l.height) * 4 - 0.5, 0, 3);
      }
      // En dos columnas termina cuando la sección ya se ve completa bajo el encabezado.
      const inicio = innerHeight * 0.62;
      return limita((inicio - seccion.getBoundingClientRect().top) / Math.max(1, inicio - 130), 0, 1) * 3;
    };
    const pintarMetodo = () => {
      const p = elegido >= 0 ? elegido : avance;
      const paso = Math.round(p);
      pasos.forEach((li, i) => li.classList.toggle('es-actual', i === paso));
      if (obra && actual === metodo) obra.ir(p);
    };
    if (seccion && metodo && pasos.length && !reducedMotion) {
      seccion.classList.add('con-avance');
      let pendiente = false;
      const alMover = () => {
        if (pendiente) return;
        pendiente = true;
        requestAnimationFrame(() => {
          pendiente = false;
          const nuevo = medirAvance();
          if (Math.abs(nuevo - avance) < 0.004) return;
          avance = nuevo;
          pintarMetodo();
        });
      };
      addEventListener('scroll', alMover, { passive: true });
      addEventListener('resize', alMover, { passive: true });
      avance = medirAvance();
      pintarMetodo();
      pasos.forEach((li, i) => {
        li.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { elegido = i; pintarMetodo(); } });
        li.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { elegido = -1; pintarMetodo(); } });
      });
    }

    // ----- Escultura -----
    const lugares = [portada, metodo].filter(Boolean);
    if (!lugares.length || reducedMotion || navigator.connection?.saveData || !('IntersectionObserver' in window)) return;
    const conAceleracion = () => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
        if (!gl) return false;
        // Algunos navegadores dibujan por programa y no lo avisan: sin tarjeta gráfica, la imagen fija es mejor.
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        const equipo = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return !/swiftshader|llvmpipe|software|basic render/i.test(equipo);
      } catch { return false; }
    };
    if (!conAceleracion()) return;
    // En el teléfono, la escultura acompaña a los pasos sólo si se puede dibujar. Su lugar se aparta desde ahora: si se
    // abriera al llegar el archivo, movería la agenda a quien ya tocó «Agendar asesoría».
    seccion?.classList.add('con-escultura');
    // La imagen fija se ve desde el principio; la escultura la releva en la misma postura, sin que se note el cambio.
    const rendirse = () => {
      lugares.forEach((h) => h.classList.remove('viva'));
      obra?.lienzo.remove();
      obra = null;
    };
    const visibles = new Set();
    const mudar = (lugar) => {
      if (!obra) return;
      if (!lugar) { obra.dormir(true); return; }
      obra.dormir(false);
      if (actual === lugar) return;
      actual?.classList.remove('viva');
      actual = lugar;
      obra.mirar(0, 0);
      // En la portada la obra está en equilibrio; en el método se arma con los pasos.
      obra.ir(lugar === portada ? 3 : elegido >= 0 ? elegido : avance, true);
      obra.montar(lugar);
      requestAnimationFrame(() => requestAnimationFrame(() => { if (actual === lugar && obra) lugar.classList.add('viva') }));
    };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) visibles.add(e.target); else visibles.delete(e.target); }
      // Sin nada a la vista, la escultura no dibuja.
      mudar(visibles.has(actual) ? actual : lugares.find((h) => visibles.has(h)));
    }, { rootMargin: '160px 0px' });

    let pedida = false;
    const cargar = async () => {
      if (pedida) return;
      pedida = true;
      try {
        const { crearEscultura } = await import(`/assets/escultura.js${VERSION}`);
        obra = crearEscultura({ alPerder: rendirse });
        obra.dormir(true);
        lugares.forEach((h) => io.observe(h));
      } catch (err) { console.warn('Escultura: queda la imagen fija.', err); rendirse(); }
    };
    // Se pide cuando la página terminó de cargar, el navegador está desocupado y la escultura está cerca.
    const cerca = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      cerca.disconnect();
      if ('requestIdleCallback' in window) requestIdleCallback(cargar, { timeout: 900 }); else setTimeout(cargar, 120);
    }, { rootMargin: '400px 0px' });
    const vigilar = () => lugares.forEach((h) => cerca.observe(h));
    if (document.readyState === 'complete') vigilar(); else addEventListener('load', vigilar, { once: true });

    if (finePointer) {
      addEventListener('pointermove', (e) => {
        if (!obra || !actual || e.pointerType === 'touch') return;
        const r = actual.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        obra.mirar(limita((e.clientX - r.left - r.width / 2) / innerWidth, -0.5, 0.5) * 2, limita((e.clientY - r.top - r.height / 2) / innerHeight, -0.5, 0.5) * 2);
      }, { passive: true });
    }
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

  const SIGUE_AQUI = 'Lo que escribiste sigue aquí.';
  // Mensaje según la familia del código de error de Turnstile (documentación de Cloudflare).
  const mensajeDeTurnstile = (code) => {
    const familia = Math.floor(Number(code) / 1000);
    if (familia === 300 || familia === 600) return 'No pudimos confirmar que eres una persona. Recarga la página; lo que escribiste no se pierde. Si sigue igual, prueba con otro navegador o escríbenos por WhatsApp.';
    if (familia === 110 || familia === 400) return `La verificación no está disponible en este momento. Escríbenos por WhatsApp o a ${CORREO}.`;
    if (familia === 200) return `No se pudo cargar la verificación. Revisa tu conexión o desactiva el bloqueador de anuncios y vuelve a intentarlo. ${SIGUE_AQUI}`;
    return `No se pudo completar la verificación. Vuelve a intentarlo. ${SIGUE_AQUI}`;
  };

  // Crea el controlador al instante (para registrar el envío sin esperar a la red) y monta el widget después.
  // state: 'cargando' mientras llega la configuración, 'apagado' si el sitio no pide verificación, 'activo' si la pide.
  function createTurnstile(form, action) {
    const field = form.querySelector('.verificacion');
    const slot = form.querySelector('[data-turnstile]');
    const status = form.querySelector('.verificacion-estado');
    const accept = form.elements.namedItem('privacy');
    let token = '';
    let widgetId;
    let mounted = false;
    const waiters = new Set();
    const mark = (v) => { form.dataset.verificacion = v; if (v !== 'pendiente') { waiters.forEach((go) => go()); waiters.clear(); } };
    const ctl = {
      state: 'cargando',
      token: () => token,
      fallo: () => form.dataset.verificacion === 'error',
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
    const setStatus = (text, retry) => {
      if (!text) { status.replaceChildren(); return; }
      status.replaceChildren(text);
      if (retry) status.append(' ', el('button', { type: 'button', class: 'enlace', text: 'Reintentar', onclick: () => { status.tabIndex = -1; status.focus({ preventScroll: true }); if (ctl.sitekey) mount(); else init(); } }));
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
      field.classList.remove('es-activa');
      setStatus(''); mark('sin aceptar');
    };
    const compacta = () => Boolean(slot.clientWidth) && slot.clientWidth < 300;
    const mount = async () => {
      mounted = true;
      field.classList.add('es-activa');
      // El recuadro compacto es más alto: se reserva su lugar para que el botón de enviar no se mueva al llegar.
      field.classList.toggle('es-compacta', compacta());
      mark('pendiente');
      setStatus('Preparando la verificación…');
      try {
        const ts = await loadTurnstile();
        if (!mounted) return;
        if (widgetId !== undefined) { ts.remove(widgetId); widgetId = undefined; }
        widgetId = ts.render(slot, {
          sitekey: ctl.sitekey,
          action,
          language: 'es',
          theme: 'light',
          // «flexible» mide como mínimo 300 px; en pantallas más angostas se sale del panel.
          size: compacta() ? 'compact' : 'flexible',
          'refresh-expired': 'auto',
          'refresh-timeout': 'auto',
          retry: 'auto',
          'response-field': false,
          callback: (t) => { token = t; mark('lista'); setStatus(''); form.querySelector('.envio-estado [data-ts]')?.remove(); },
          'expired-callback': () => { token = ''; mark('pendiente'); setStatus('Renovando la verificación…'); },
          'timeout-callback': () => { token = ''; mark('vencida'); setStatus(`La verificación tardó demasiado. Vuelve a marcarla. ${SIGUE_AQUI}`); },
          'error-callback': (code) => { token = ''; mark('error'); setStatus(mensajeDeTurnstile(code), !/^(110|400)/.test(String(code))); },
          'unsupported-callback': () => { mark('error'); setStatus(`Tu navegador no permite completar la verificación. Escríbenos por WhatsApp o a ${CORREO}.`); },
          // Cuando Cloudflare pide marcar la casilla, se dice con palabras; al salir de ese paso, se espera el resultado.
          'before-interactive-callback': () => { mark('interactiva'); setStatus('Marca la casilla de verificación para continuar.'); },
          'after-interactive-callback': () => { if (token) return; mark('pendiente'); setStatus('Comprobando la verificación…'); },
        });
        // El widget ya muestra su propio estado mientras verifica: la línea de abajo sólo habla si hace falta algo.
        if (!token) setStatus('');
      } catch {
        if (!mounted) return;
        mark('error');
        setStatus(`No se pudo cargar la verificación. Revisa tu conexión y toca «Reintentar». ${SIGUE_AQUI}`, true);
      }
    };
    const init = () => {
      ctl.state = 'cargando';
      // Un fallo síncrono (API que el navegador no tiene) se trata igual que un fallo de red: con aviso y reintento.
      let pending;
      try { pending = getConfig(); } catch (err) { pending = Promise.reject(err); }
      pending.then((config) => {
        if (!config.turnstileSiteKey) { ctl.state = 'apagado'; setStatus(''); return; }
        ctl.state = 'activo';
        ctl.sitekey = config.turnstileSiteKey;
        setStatus('');
        mark('sin aceptar');
        sync();
      }).catch(() => {
        ctl.state = 'error';
        mark('error');
        setStatus(`No se pudo preparar la verificación. Revisa tu conexión y toca «Reintentar». ${SIGUE_AQUI}`, true);
      });
    };
    init();
    return ctl;
  }

  // Revisa la verificación antes de enviar; devuelve un mensaje si todavía no se puede.
  const faltaVerificar = (ts) => {
    if (ts.state === 'error') return `No se pudo cargar la verificación. Usa «Reintentar» o recarga la página. ${SIGUE_AQUI}`;
    if (ts.state === 'cargando') return 'La verificación todavía se está preparando. Intenta otra vez en unos segundos.';
    if (ts.state === 'activo' && ts.fallo()) return 'La verificación de seguridad no funcionó y sin ella no podemos registrar la cita. Arriba del botón te decimos qué hacer.';
    if (ts.state === 'activo' && !ts.token()) return 'Falta completar la verificación de seguridad. Está arriba del botón.';
    return '';
  };

  // ---------- Borrador en la pestaña (nunca guarda la casilla del Aviso: el consentimiento se marca cada vez) ----------
  const BORRADOR = 'milla:agenda:v3';
  const guardarBorrador = (form, extra) => {
    const values = {};
    for (const f of form.elements) if (f.name && f.name !== 'sitio' && ['text', 'email', 'tel', 'textarea'].includes(f.type)) values[f.name] = f.value;
    try { sessionStorage.setItem(BORRADOR, JSON.stringify({ values, extra })); } catch { /* sin almacenamiento */ }
  };
  const leerBorrador = () => {
    try { const d = JSON.parse(sessionStorage.getItem(BORRADOR) || 'null'); return d && typeof d.values === 'object' ? d : null; } catch { return null; }
  };
  // El folio de la última cita, sin datos de la persona, para que recargar la pestaña no lo borre de la pantalla.
  const CITA = 'milla:agenda:cita';
  const borrarBorrador = () => { try { sessionStorage.removeItem(BORRADOR); } catch { /* nada */ } };

  // El canal se anota en la primera página de la visita: al pasar de otra página del sitio a la agenda, el navegador ya
  // sólo dice que la persona viene de aquí mismo.
  const canal = () => {
    const utm = (new URL(location.href).searchParams.get('utm_source') || '').toLowerCase();
    const ref = document.referrer.startsWith(location.origin) ? '' : document.referrer.toLowerCase();
    try {
      const anotado = sessionStorage.getItem('milla:canal');
      if (anotado && !utm && !ref) return anotado;
      sessionStorage.setItem('milla:canal', deDonde(utm, ref));
    } catch { /* sin almacenamiento */ }
    return deDonde(utm, ref);
  };
  const deDonde = (utm, ref) => {
    const s = utm || ref;
    if (s.includes('google')) return 'Google';
    if (s.includes('instagram')) return 'Instagram';
    if (s.includes('linkedin')) return 'LinkedIn';
    if (s.includes('whatsapp') || s.includes('wa.me')) return 'WhatsApp';
    if (s.includes('tiktok')) return 'TikTok';
    if (utm) return 'Otro';
    return ref ? 'Referencia web' : 'Directo';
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
      data = await res.json().catch((err) => { if (err.name === 'AbortError') throw err; return {}; }) || {};
    } catch (err) {
      throw new Error(err.name === 'AbortError'
        ? `No recibimos respuesta a tiempo. Revisa tu conexión e intenta de nuevo. ${SIGUE_AQUI} Si sigue fallando, escríbenos por WhatsApp.`
        : `No hay conexión. Revisa tu internet e intenta de nuevo. ${SIGUE_AQUI}`);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok || !data.reference) throw Object.assign(new Error(data.message || 'No pudimos registrar tu solicitud. Intenta de nuevo o escríbenos por WhatsApp.'), { code: data.code });
    return data;
  }

  // ---------- Errores: debajo de cada campo, en palabras ----------
  // El navegador no cuenta como corto lo que se recuperó del borrador; aquí sí.
  const corto = (f) => f.minLength > 0 && f.value.length > 0 && f.value.trim().length < f.minLength;
  // El navegador corta sin avisar lo que se pega de más.
  const lleno = (f) => f.maxLength > 0 && f.value.length >= f.maxLength;
  const estaBien = (f) => f.validity.valid && !corto(f);
  const mensajeDeError = (f) => {
    const v = f.validity;
    if (f.type === 'checkbox') return 'Marca la casilla del Aviso de Privacidad para continuar.';
    if (v.valueMissing) return f.name === 'email' ? 'Escribe tu correo para poder responderte.' : f.name === 'name' ? 'Escribe tu nombre completo.' : 'Escribe unas líneas para saber de qué se trata.';
    if (v.tooShort || corto(f)) return f.name === 'name' ? 'Escribe tu nombre completo.' : `Escribe al menos ${f.minLength} caracteres. Llevas ${f.value.trim().length}.`;
    if (v.typeMismatch || (v.patternMismatch && f.name === 'email')) return 'El correo parece incompleto o mal escrito. Revísalo.';
    if (v.patternMismatch) return 'Revisa el teléfono. Escríbelo completo, con lada y sin letras.';
    if (v.tooLong || lleno(f)) return `Aquí caben ${f.maxLength.toLocaleString('es-MX')} caracteres. Lo que pasa de ahí se corta.`;
    return 'Revisa este campo.';
  };
  const quitarError = (f) => {
    const aviso = f.avisoDeError;
    if (!aviso) return;
    aviso.remove();
    f.removeAttribute('aria-invalid');
    const resto = (f.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== aviso.id).join(' ');
    if (resto) f.setAttribute('aria-describedby', resto); else f.removeAttribute('aria-describedby');
    delete f.avisoDeError;
  };
  const ponerError = (f) => {
    const aviso = el('p', { class: 'campo-error', id: `${f.id}-error`, text: mensajeDeError(f) });
    const casilla = f.closest('.casilla');
    if (casilla) casilla.after(aviso); else f.closest('.campo').append(aviso);
    f.setAttribute('aria-invalid', 'true');
    f.setAttribute('aria-describedby', [f.getAttribute('aria-describedby'), aviso.id].filter(Boolean).join(' '));
    f.avisoDeError = aviso;
  };
  // Marca todo lo que falta y lleva el foco a lo primero; devuelve si el formulario se puede enviar.
  const revisar = (form) => {
    [...form.elements].forEach(quitarError);
    const mal = [...form.elements].filter((f) => f.willValidate && !estaBien(f));
    if (!mal.length) return true;
    mal.forEach(ponerError);
    mal[0].focus({ preventScroll: true });
    mal[0].scrollIntoView({ block: 'center', behavior: reducedMotion ? 'instant' : 'smooth' });
    return false;
  };

  // ---------- Agenda: tres preguntas, una a la vez ----------
  const alMediodia = (y, m, d) => new Date(Date.UTC(y, m, d, 12));
  const iso = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const hoyEnMexico = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return alMediodia(Number(p.year), Number(p.month) - 1, Number(p.day));
  };
  const fechaDe = (key, opciones) => new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', ...opciones }).format(new Date(`${key}T12:00:00Z`));
  const fechaLarga = (key) => fechaDe(key, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const sinPunto = (texto) => texto.replace('.', '');
  // Lo que valida y guarda el servidor, y cómo se dice.
  const HORAS = { '09:00': '9\u00a0a.\u00a0m.', '11:00': '11\u00a0a.\u00a0m.', '13:00': '1\u00a0p.\u00a0m.', '16:00': '4\u00a0p.\u00a0m.' };
  const DIAS_A_LA_VISTA = 8;

  // El primer valor es el que guarda el servidor; el segundo, como lo diría la persona.
  const CON = {
    erika: {
      pregunta: '¿De qué trata tu asunto?',
      asunto: ['Cuéntanos tu asunto en unas líneas', 'Incluye qué pasó, con qué persona o empresa y si hay un plazo o una audiencia cerca. Si hay menores de edad, escribe sólo su edad o sus iniciales. No incluyas datos de salud ni contraseñas.'],
      temas: [['Civil y Familiar', 'Familia, herencias o\u00a0bienes'], ['Laboral y Mercantil', 'Trabajo, contratos o\u00a0negocios'], ['Corporativo', 'Mi empresa'],
        ['Fiscal', 'Impuestos o el SAT'], ['Amparo', 'Amparo contra una autoridad'], ['Otra / Por identificar', 'Otro tema o no lo sé']],
    },
    socios: {
      pregunta: '¿De qué quieres hablar?',
      asunto: ['Cuéntanos de qué se trata en unas líneas', 'Dinos qué empresa o institución es y qué te gustaría lograr. No incluyas datos de salud ni contraseñas.'],
      temas: [['Alianzas estratégicas', 'Una alianza con la firma'], ['Alta Dirección y gobierno', 'La dirección de mi empresa'], ['Desarrollo corporativo', 'La organización de mi empresa'],
        ['Expansión y crecimiento', 'El crecimiento de mi empresa'], ['Vinculación empresarial e institucional', 'Un proyecto con otra empresa o institución'], ['Proyecto conjunto / Por definir', 'Otro proyecto o no lo sé']],
    },
  };
  // Desde la página de un área se llega con el tema ya elegido: /?tema=fiscal#agenda. Son listas cerradas.
  const TEMA_DE_PAGINA = { corporativo: 'Corporativo', 'civil-familiar': 'Civil y Familiar', 'laboral-mercantil': 'Laboral y Mercantil', fiscal: 'Fiscal', amparo: 'Amparo' };

  // Object.hasOwn no existe antes de Safari 15.4, y sin él la agenda no arranca.
  const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function initAgenda() {
    const lugar = document.querySelector('[data-agenda]');
    if (!lugar) return;
    try { sessionStorage.removeItem('milla:contact-draft:v2'); sessionStorage.removeItem('milla:advisory-draft:v2'); } catch { /* nada */ }
    let desde;
    let hasta;
    const medirVentana = () => {
      const hoy = hoyEnMexico();
      const mas = (n) => iso(alMediodia(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + n));
      desde = mas(1);
      hasta = mas(29);
    };
    medirVentana();
    const borrador = leerBorrador();
    const previo = borrador?.extra || {};
    const temaValido = (con, t) => Boolean(CON[con]?.temas.some(([valor]) => valor === t));
    const state = { paso: 1, con: tiene(CON, previo.con || '') ? previo.con : 'erika', tema: '', fecha: '', hora: '', horarios: {}, carga: 'cargando', todas: false, enviando: false, abort: null };
    if (temaValido(state.con, previo.tema)) state.tema = previo.tema;
    if (previo.fecha >= desde && previo.fecha <= hasta && tiene(HORAS, previo.hora || '')) { state.fecha = previo.fecha; state.hora = previo.hora; }

    // Lo que pide la dirección manda sobre el borrador, y se quita de ella para que recargar no lo repita.
    const pedir = (con, tema) => {
      if (con !== state.con) { state.con = con; state.fecha = ''; state.hora = ''; state.tema = ''; }
      if (tema) state.tema = tema;
    };
    const url = new URL(location.href);
    const pedido = url.searchParams.get('tema') || '';
    if (url.searchParams.get('con') === 'socios') pedir('socios', '');
    else if (tiene(TEMA_DE_PAGINA, pedido)) pedir('erika', TEMA_DE_PAGINA[pedido]);
    // «Agendar asesoría» desde otra página abre el asunto legal, aunque antes se haya visto la cita con el Socio Director.
    else if (url.hash === '#agenda' && !history.state?.agenda) pedir('erika', '');
    if (url.searchParams.has('con') || url.searchParams.has('tema')) {
      url.searchParams.delete('con'); url.searchParams.delete('tema');
      history.replaceState(history.state, '', url);
    }

    // ----- Piezas -----
    const titulo = (texto) => el('h3', { tabindex: -1, text: texto });
    const volver = el('button', { type: 'button', class: 'enlace', text: 'Volver', onclick: () => regresar() });
    const cuenta = el('span');
    const elegido = () => el('ul', { class: 'agenda-elegido', 'aria-label': 'Lo que llevas elegido' });
    const elegidoDos = elegido();
    const elegidoTres = elegido();

    const pregunta = titulo('');
    const temas = el('div', { class: 'opciones temas', role: 'group', 'aria-label': 'Tema' });
    const conQuien = el('p', { class: 'ayuda' }, ['Para asesoría legal, ',
      el('button', { type: 'button', class: 'enlace', text: 'agenda con la Abogada Titular', onclick: () => { cambiarCon('erika'); pregunta.focus({ preventScroll: true }); } })]);

    // En el teléfono, el botón «Agendar asesoría» deja la vista en el panel: aquí se dice el medio y quién atiende.
    const quienAtiende = el('p', { class: 'ayuda solo-telefono' });

    const avisoFecha = el('p', { class: 'agenda-aviso', role: 'alert' });
    const estadoDias = el('div', { class: 'agenda-estado', 'aria-live': 'polite' });
    const dias = el('div', { class: 'dias', role: 'group', 'aria-label': 'Días disponibles' });
    const masFechas = el('button', { type: 'button', class: 'enlace', text: 'Ver más fechas' });
    const diaElegido = el('p', { class: 'agenda-dia-elegido', id: 'agenda-dia', 'aria-live': 'polite' });
    const horas = el('div', { class: 'opciones horas', role: 'group', 'aria-labelledby': 'agenda-dia' });

    const campo = (id, etiqueta, control, { ancho = false, ayuda } = {}) => el('div', { class: `campo${ancho ? ' campo-ancho' : ''}` }, [
      el('label', { for: id, text: etiqueta }), control, ayuda ? el('p', { class: 'ayuda', id: `${id}-ayuda`, text: ayuda }) : null]);
    const asunto = campo('agenda-asunto', CON.erika.asunto[0], el('textarea', { id: 'agenda-asunto', name: 'context', rows: 3, minlength: 20, maxlength: 5000, required: true, 'aria-describedby': 'agenda-asunto-ayuda' }), { ancho: true, ayuda: CON.erika.asunto[1] });
    const estado = el('div', { class: 'envio-estado', 'aria-live': 'polite' });
    const ENVIAR = 'Pedir la cita';
    const enviar = el('button', { class: 'boton boton-enviar', type: 'submit', text: ENVIAR });

    const pasos = [
      el('section', { class: 'agenda-paso', 'aria-label': 'Paso 1 de 3, de qué trata' }, [pregunta, temas, quienAtiende, conQuien]),
      el('section', { class: 'agenda-paso', 'aria-label': 'Paso 2 de 3, cuándo te queda bien' }, [titulo('¿Cuándo te queda bien?'), elegidoDos, avisoFecha, estadoDias, dias, masFechas, diaElegido, horas]),
      el('section', { class: 'agenda-paso', 'aria-label': 'Paso 3 de 3, cómo te confirmamos la cita' }, [
        titulo('¿Cómo te confirmamos la cita?'), elegidoTres,
        el('div', { class: 'campos' }, [
          campo('agenda-nombre', 'Nombre completo', el('input', { id: 'agenda-nombre', name: 'name', type: 'text', autocomplete: 'name', minlength: 2, maxlength: 120, required: true }), { ancho: true }),
          campo('agenda-correo', 'Correo', el('input', { id: 'agenda-correo', name: 'email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: 180, pattern: '[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}', required: true })),
          campo('agenda-telefono', 'WhatsApp o teléfono (opcional)', el('input', { id: 'agenda-telefono', name: 'phone', type: 'tel', autocomplete: 'tel', maxlength: 40, pattern: '[+\\(\\)\\d\\s.\\-]{7,40}' })),
          asunto,
        ]),
        el('div', { hidden: true, 'aria-hidden': 'true' }, [el('label', { for: 'agenda-sitio', text: 'Deja este campo vacío' }), el('input', { id: 'agenda-sitio', name: 'sitio', type: 'text', tabindex: -1, autocomplete: 'off' })]),
        // Aviso simplificado antes de la casilla (art. 16, fracción II): fracciones I a IV del art. 15 y dónde está el integral.
        el('div', { class: 'aviso-corto' }, [
          el('p', {}, [el('strong', { text: 'Aviso de privacidad simplificado.' }), ' Yohualli Emiliano García Milla (MILLA ABOGADOS) es responsable de tus datos. Con tu consentimiento usamos tu nombre, tu contacto y lo que nos cuentes para revisar si podemos atender tu asunto y si hay algún conflicto de interés, y para coordinar la cita. También guardamos por qué canal llegaste, para organizar la atención, y hasta por 24 horas una huella seudonimizada de tu conexión, para evitar abusos. Sin tu consentimiento sólo los usamos para cumplir la ley y, si se formaliza el servicio, para administrarlo. No pedimos datos sensibles ni usamos tus datos para publicidad.']),
          el('p', { text: 'Al marcar la casilla aceptas que Cloudflare, que hace la verificación de seguridad, use por su cuenta datos técnicos de tu conexión para detectar programas automatizados. Si no lo aceptas, llámanos o escríbenos por WhatsApp o correo.' }),
          el('p', {}, ['Para limitar el uso de tus datos o ejercer tus derechos escribe a ', aCorreo(), '. Lo demás está en el ', el('a', { href: '/aviso-de-privacidad', target: '_blank', text: 'aviso integral' }), '.'])]),
        el('label', { class: 'casilla' }, [el('input', { id: 'agenda-aviso', name: 'privacy', type: 'checkbox', required: true }),
          el('span', {}, ['Leí el ', el('a', { href: '/aviso-de-privacidad', target: '_blank', text: 'Aviso de Privacidad' }),
            ' y autorizo el uso de estos datos, incluidos los patrimoniales o financieros que yo escriba, para coordinar y responder esta solicitud. Si menciono a otras personas, tengo derecho a compartir sus datos y sólo doy los necesarios.'])]),
        el('div', { class: 'verificacion' }, [el('div', { 'data-turnstile': true })]),
        el('p', { class: 'verificacion-estado', role: 'status' }),
        el('p', { class: 'ayuda', text: 'Apartamos el horario y, si la asesoría tiene costo, te lo decimos por escrito antes de confirmarla.' }),
        enviar, estado,
      ]),
      el('section', { class: 'agenda-paso agenda-listo', 'aria-label': 'Cita pedida' }),
    ];
    const urgente = el('p', { class: 'agenda-pie' }, ['¿Tienes una audiencia o se te vence un plazo en estos días? ', el('a', { href: 'tel:+525561490498', text: 'Llámanos' }), ' o escríbenos por ', aWhatsApp(), ' sin esperar la cita.']);
    // id="agenda": destino de «Agendar asesoría» (lo hereda del lugar que reemplaza).
    const form = el('form', { class: 'agenda vidrio', id: 'agenda', method: 'post', novalidate: true, 'aria-label': 'Agenda de asesoría virtual' }, [
      el('div', { class: 'agenda-arriba' }, [cuenta, volver]), ...pasos, urgente]);

    // La sección dice con quién es la cita: cambia si es con el Socio Director.
    const QUIEN = { erika: 'Erika Berenice Milla Sánchez, Abogada Titular', socios: 'Yohualli Emiliano García Milla, Socio Director' };
    const ENCABEZADO = [
      ['#asesoria-titulo span:first-child', 'Asesoría virtual'],
      ['.asesoria .dorado', 'con el Socio Director'],
      ['.asesoria .entrada', 'Para hablar de una alianza, de un proyecto empresarial o de la dirección de tu empresa.'],
      ['.asesoria-quien', `Te atiende ${QUIEN.socios}.`],
    ].map(([donde, socios]) => { const nodo = document.querySelector(donde); return { nodo, socios, erika: nodo?.textContent }; }).filter((x) => x.nodo);
    const alSocio = document.querySelector('.asesoria-socio');
    const decirQuien = (con) => {
      for (const x of ENCABEZADO) if (x.nodo.textContent !== x[con]) x.nodo.textContent = x[con];
      if (alSocio) alSocio.hidden = con === 'socios';
    };
    const guardar = () => guardarBorrador(form, { con: state.con, tema: state.tema, fecha: state.fecha, hora: state.hora });

    // ----- Dibujo -----
    const temaDicho = () => `${CON[state.con].temas.find(([valor]) => valor === state.tema)?.[1] || ''}${state.con === 'socios' ? ', con el Socio Director' : ''}`;
    const pintarTemas = () => {
      pregunta.textContent = CON[state.con].pregunta;
      conQuien.hidden = state.con !== 'socios';
      quienAtiende.textContent = `Te atiende por videollamada ${QUIEN[state.con]}.`;
      asunto.querySelector('label').textContent = CON[state.con].asunto[0];
      asunto.querySelector('.ayuda').textContent = CON[state.con].asunto[1];
      temas.replaceChildren(...CON[state.con].temas.map(([valor, dicho]) => el('button', {
        type: 'button', class: 'opcion', 'aria-pressed': String(state.tema === valor), onclick: () => { state.tema = valor; guardar(); pintarTemas(); avanzar(state.fecha && state.hora ? 3 : 2); },
      }, [dicho])));
    };
    const disponibles = () => Object.keys(state.horarios).filter((k) => state.horarios[k].length).sort();
    const pintarFechas = () => {
      const lista = disponibles();
      const hay = state.carga === 'lista' && lista.length > 0;
      dias.hidden = horas.hidden = diaElegido.hidden = !hay;
      if (state.carga === 'cargando') estadoDias.replaceChildren(el('p', { class: 'ayuda buscando', text: 'Buscando horarios…' }));
      else if (state.carga === 'error') estadoDias.replaceChildren(el('p', { class: 'ayuda' }, ['No pudimos cargar los horarios. ', el('button', { type: 'button', class: 'enlace', text: 'Reintentar', onclick: () => { cargar(); enfocarPaso(); } }), ' o escríbenos por ', aWhatsApp(), '.']));
      else if (!hay) estadoDias.replaceChildren(el('p', { class: 'ayuda' }, ['No quedan horarios en las próximas semanas. Escríbenos por ', aWhatsApp(), ' y buscamos otro.']));
      else estadoDias.replaceChildren();
      if (!hay) { masFechas.hidden = true; return; }
      // Sin un día elegido se abre el primero que tiene lugar: quien no tiene preferencia sólo toca una hora.
      const abierto = lista.includes(state.fecha) ? state.fecha : lista[0];
      // El día abierto siempre queda a la vista, aunque esté más adelante.
      if (lista.indexOf(abierto) >= DIAS_A_LA_VISTA) state.todas = true;
      const visibles = state.todas ? lista : lista.slice(0, DIAS_A_LA_VISTA);
      masFechas.hidden = visibles.length === lista.length;
      const enfoque = dias.contains(document.activeElement) ? document.activeElement.dataset.key : '';
      dias.replaceChildren(...visibles.map((k) => el('button', {
        type: 'button', class: 'dia', 'data-key': k, 'aria-pressed': String(abierto === k),
        onclick: () => { if (state.fecha !== k) state.hora = ''; state.fecha = k; avisoFecha.replaceChildren(); guardar(); pintarFechas(); horas.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth' }); },
      }, [el('span', { 'aria-hidden': 'true', text: sinPunto(fechaDe(k, { weekday: 'short' })) }), el('strong', { 'aria-hidden': 'true', text: String(Number(k.slice(8))) }),
        el('span', { 'aria-hidden': 'true', text: sinPunto(fechaDe(k, { month: 'short' })) }), el('span', { class: 'solo-lector', text: fechaLarga(k) })])));
      if (enfoque) dias.querySelector(`[data-key="${enfoque}"]`)?.focus({ preventScroll: true });
      const texto = `${fechaLarga(abierto)}, hora de la Ciudad de México`;
      if (diaElegido.textContent !== texto) diaElegido.textContent = texto;
      horas.replaceChildren(...state.horarios[abierto].filter((t) => tiene(HORAS, t)).map((t) => el('button', {
        type: 'button', class: 'opcion', 'aria-pressed': String(state.fecha === abierto && state.hora === t), onclick: () => { state.fecha = abierto; state.hora = t; avisoFecha.replaceChildren(); guardar(); avanzar(3); },
      }, [HORAS[t]])));
    };
    const pintarElegido = () => {
      const fila = (texto, etiqueta, paso) => el('li', {}, [el('span', { text: texto }), el('button', { type: 'button', class: 'enlace', 'aria-label': `Cambiar ${etiqueta}`, text: 'Cambiar', onclick: () => avanzar(paso) })]);
      const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
      elegidoDos.replaceChildren(fila(temaDicho(), 'el tema', 1));
      elegidoTres.replaceChildren(fila(temaDicho(), 'el tema', 1), ...(state.fecha && state.hora ? [fila(`${mayuscula(fechaLarga(state.fecha))}, ${HORAS[state.hora]}`, 'la fecha', 2)] : []));
    };
    const mostrar = () => {
      const paso = state.paso;
      form.dataset.paso = paso;
      pasos.forEach((s, i) => { s.hidden = i !== paso - 1; s.classList.toggle('entra', i === paso - 1 && state.movido); });
      volver.hidden = paso === 1 || paso === 4;
      cuenta.textContent = paso < 4 ? `${paso} de 3` : 'Cita pedida';
      urgente.hidden = paso === 4 || state.con === 'socios';
      if (paso < 4) decirQuien(state.con);
      pintarElegido();
      if (paso === 2) pintarFechas();
    };
    const enfocarPaso = () => pasos[state.paso - 1].querySelector('h3')?.focus({ preventScroll: true });
    // Al cambiar de paso, el inicio del panel queda a la vista; si ya lo está, la página no se mueve.
    const aLaVista = (behavior) => {
      const arriba = form.getBoundingClientRect().top;
      const encabezado = Math.max(0, document.querySelector('.encabezado')?.getBoundingClientRect().bottom || 0);
      if (arriba < encabezado || arriba > innerHeight * 0.45) form.scrollIntoView({ block: 'start', behavior });
    };
    // Nunca se llega a un paso sin lo anterior.
    const posible = (paso) => Math.max(1, Math.min(paso, !state.tema ? 1 : !state.fecha || !state.hora ? 2 : 3));
    // El segundo toque de un doble clic no contesta la pregunta que acaba de aparecer en ese mismo lugar.
    let toque = { t: -Infinity };
    form.addEventListener('click', (e) => {
      const t = performance.now();
      if (e.detail > 0 && toque.paso !== state.paso && (e.detail > 1 || t - toque.t < 500) && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 24) { e.preventDefault(); e.stopPropagation(); return; }
      toque = { t, x: e.clientX, y: e.clientY, paso: state.paso };
    }, true);
    // Tampoco pone el cursor en el campo que quedó debajo.
    form.addEventListener('mousedown', (e) => {
      if (toque.paso !== state.paso && performance.now() - toque.t < 500 && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 24) e.preventDefault();
    }, true);
    const ir = (paso) => {
      const nuevo = posible(paso);
      form.classList.toggle('regresa', nuevo < state.paso);
      state.movido = nuevo !== state.paso;
      state.paso = nuevo;
      mostrar();
      aLaVista(reducedMotion ? 'instant' : 'smooth');
      enfocarPaso();
    };

    // ----- Historial: el botón Atrás del navegador regresa un paso, no saca a la persona del sitio -----
    const nivel = () => history.state?.nivel || 0;
    let nivelActual = nivel();
    const anotar = (como, n) => {
      history[como]({ ...(como === 'replaceState' ? history.state : { previo: history.state?.agenda }), agenda: state.paso, nivel: n }, '');
      nivelActual = n;
    };
    const avanzar = (paso) => {
      const antes = state.paso;
      ir(paso);
      if (state.paso === antes) return;
      // Al volver a esta pregunta la coloca la agenda, no la posición que recuerda el navegador (quedaría a la mitad).
      history.scrollRestoration = 'manual';
      anotar('pushState', nivel() + 1);
      history.scrollRestoration = 'auto';
    };
    // «Volver» va siempre a la pregunta anterior. Usa el historial sólo si la nota de atrás es justo esa pregunta; si no
    // (se cambió la fecha, se ocupó el horario o hubo un enlace interno en medio), regresa sin depender de él.
    const regresar = () => {
      if (state.enviando) return;
      if (history.state?.previo === state.paso - 1) { history.back(); return; }
      ir(state.paso - 1);
      anotar('replaceState', nivel());
    };
    addEventListener('popstate', (e) => {
      // Sin nota es un enlace interno (#firma, #agenda): la persona se queda en su paso. Con la cita pedida, el folio no se pierde.
      if (!e.state?.agenda || state.enviando || state.paso === 4) return;
      const atras = nivel() < nivelActual;
      nivelActual = nivel();
      requestAnimationFrame(() => requestAnimationFrame(() => { history.scrollRestoration = 'auto'; }));
      if (posible(e.state.agenda) !== state.paso) ir(e.state.agenda);
      // Esta nota repite la pregunta que ya se ve (se cambió la fecha o se ocupó el horario): se salta.
      else if (atras && nivel() > 0) history.back();
    });

    // ----- Horarios: una sola consulta trae toda la ventana de fechas -----
    async function cargar() {
      state.abort?.abort();
      const ctrl = new AbortController();
      state.abort = ctrl;
      medirVentana();
      state.consulta = Date.now();
      // El servidor responde en menos de 8 s; pasado este límite se ofrece reintentar o WhatsApp.
      const limite = setTimeout(() => ctrl.abort(), 12000);
      state.carga = 'cargando';
      pintarFechas();
      try {
        const res = await fetch(`/api/advisory?recipient=${encodeURIComponent(state.con)}&start=${desde}&end=${hasta}`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
        const data = await res.json();
        if (!res.ok || !data.availability) throw new Error('availability');
        const cerrados = new Set(Array.isArray(data.closed) ? data.closed : []);
        state.horarios = Object.fromEntries(Object.entries(data.availability).filter(([k, v]) => !cerrados.has(k) && Array.isArray(v)));
        state.carga = 'lista';
        if (state.hora && !(state.horarios[state.fecha] || []).includes(state.hora) && !state.enviando) {
          const estabaEnDatos = state.paso === 3;
          state.fecha = ''; state.hora = '';
          if (estabaEnDatos) {
            // Si la persona está escribiendo aquí, se le lleva a la fecha; si está en otra parte, la página no se mueve.
            if (form.contains(document.activeElement)) ir(2); else { state.paso = 2; mostrar(); }
            anotar('replaceState', nivel());
            avisoFecha.textContent = 'El horario que habías elegido ya se ocupó. Elige otro. Lo que escribiste sigue aquí.';
          }
          guardar();
        }
      } catch {
        // La consulta que otra reemplazó no dice nada; la que venció el límite sí es un error.
        if (state.abort !== ctrl) return;
        state.horarios = {}; state.carga = 'error';
      } finally { clearTimeout(limite); }
      pintarFechas();
      const n = disponibles().length;
      if (state.carga === 'lista' && n) estadoDias.replaceChildren(el('p', { class: 'solo-lector', text: n === 1 ? '1 día disponible.' : `${n} días disponibles.` }));
    }
    const cambiarCon = (con) => { pedir(con, ''); avisoFecha.replaceChildren(); pintarTemas(); mostrar(); guardar(); cargar(); };

    // En el teléfono la pestaña se queda abierta por horas o días: al volver a ella se consultan otra vez los horarios.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !state.enviando && Date.now() - state.consulta > 10 * 60000) cargar();
    });
    masFechas.addEventListener('click', () => {
      const primera = disponibles()[DIAS_A_LA_VISTA];
      state.todas = true;
      pintarFechas();
      dias.querySelector(`[data-key="${primera}"]`)?.focus({ preventScroll: true });
    });
    form.addEventListener('input', (e) => {
      // Un número copiado de otra aplicación puede traer marcas de dirección que no se ven.
      const INVISIBLES = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;
      if (e.target.name === 'phone' && e.target.value.search(INVISIBLES) >= 0) e.target.value = e.target.value.replace(INVISIBLES, '');
      guardar();
      if (e.target.avisoDeError && estaBien(e.target)) quitarError(e.target);
      if (lleno(e.target) && !e.target.avisoDeError) ponerError(e.target);
    });

    lugar.replaceWith(form);
    for (const [name, value] of Object.entries(borrador?.values || {})) {
      const f = form.elements.namedItem(name);
      if (f && f.type !== 'checkbox') f.value = String(value);
    }
    pintarTemas();
    guardar();
    const confirmada = history.state?.agenda === 4;
    // Con un tema elegido (borrador o página de un área) se retoma donde se quedó.
    state.paso = posible(state.tema ? (state.fecha && state.hora ? 3 : 2) : 1);
    mostrar();
    anotar('replaceState', nivel());
    cargar();

    // «Agendar asesoría» trae a la agenda: el foco pasa a la pregunta actual para contestar de inmediato.
    document.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href$="#agenda"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const destino = new URL(a.href, location.href);
      if (destino.pathname !== location.pathname) return;
      if (destino.searchParams.get('con') === 'socios') {
        e.preventDefault();
        if (state.enviando) return;
        if (state.con !== 'socios' || state.paso === 4) { cambiarCon('socios'); ir(1); anotar('replaceState', nivel()); }
        form.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'instant' : 'smooth' });
      } else if (state.con === 'socios' && !state.enviando) { cambiarCon('erika'); ir(1); }
      // Firefox quita el foco al saltar al ancla después del clic: se espera a que termine.
      // El salto crea una entrada nueva en el historial: se anota, para que «Atrás» siga regresando un paso.
      requestAnimationFrame(() => setTimeout(() => { if (!history.state?.agenda) anotar('replaceState', nivelActual); enfocarPaso(); }, 0));
    });
    // Al llegar desde otra página, las imágenes y las fuentes todavía cambian la altura: se coloca al inicio, al terminar
    // la carga y con las fuentes listas, sin desplazamiento suave, y se deja en paz en cuanto la persona actúa.
    // Al recargar o volver con «Atrás», el navegador recupera la posición y no se toca.
    const llegada = performance.getEntriesByType?.('navigation')[0]?.type;
    if (location.hash === '#agenda' && llegada !== 'reload' && llegada !== 'back_forward') {
      let tocada = false;
      for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, () => { tocada = true; }, { once: true, passive: true });
      const colocar = () => { if (tocada) return; form.scrollIntoView({ block: 'start', behavior: 'instant' }); enfocarPaso(); };
      requestAnimationFrame(colocar);
      if (document.readyState !== 'complete') addEventListener('load', () => requestAnimationFrame(colocar), { once: true });
      document.fonts?.ready.then(() => requestAnimationFrame(colocar));
    }

    // ----- Envío. Se registra antes de preparar Turnstile, para que Enter nunca recargue la página. -----
    let ts = { state: 'error', token: () => '', fallo: () => false, reset: () => {}, settle: async () => {} };
    const avisar = (texto, deVerificacion) => {
      const p = el('p', { class: 'envio-error', tabindex: -1, text: texto });
      if (deVerificacion) p.dataset.ts = '';
      estado.replaceChildren(p);
      // El error queda a la vista y con el foco: el botón que lo pidió puede estar al pie de la pantalla.
      p.focus({ preventScroll: true });
      requestAnimationFrame(() => p.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'instant' : 'smooth' }));
    };
    const pintarListo = (cita, data, conTelefono) => {
      const cuando = `${fechaLarga(cita.fecha)}, ${HORAS[cita.hora]}`;
      const copiar = el('button', { type: 'button', class: 'enlace', text: 'Copiar', onclick: async () => {
        try { await navigator.clipboard.writeText(data.reference); } catch { getSelection()?.selectAllChildren(folio); copiar.textContent = 'Seleccionado'; return; }
        copiar.textContent = 'Copiado';
        setTimeout(() => { copiar.textContent = 'Copiar'; }, 2400);
      } });
      const folio = el('strong', { text: data.reference });
      pasos[3].replaceChildren(titulo('Apartamos tu horario'),
        el('p', { class: 'entrada agenda-cita', text: `${cuando}, hora de la Ciudad de México.` }),
        el('p', { text: `Te atiende ${QUIEN[cita.con]}.` }),
        el('div', { class: 'folio' }, [el('span', {}, ['Tu folio es ', folio]), el('span', { 'aria-live': 'polite' }, [copiar])]),
        el('p', { text: `Te confirmamos la cita y te mandamos el enlace de la videollamada por correo${conTelefono ? ' o por WhatsApp' : ''}.${data.delivery?.email === 'sent' ? ' Ya te mandamos un correo con tu folio.' : ''}${cita.con === 'socios' ? '' : ' Mientras tanto, reúne los documentos que tengas del asunto.'}` }),
        el('a', { class: 'boton', href: `${WHATSAPP}?text=${encodeURIComponent(`Hola, pedí una ${cita.con === 'socios' ? 'cita con el Socio Director' : 'asesoría virtual'} para el ${cuando.replace(/\u00a0/g, ' ')}, hora de la Ciudad de México. Mi folio es ${data.reference}.`)}`, target: '_blank', rel: 'noreferrer', text: 'Enviar mi folio por WhatsApp' }),
        el('button', { type: 'button', class: 'enlace', text: 'Pedir otra cita', onclick: () => { state.paso = 1; state.movido = true; mostrar(); anotar('replaceState', nivel()); aLaVista('instant'); enfocarPaso(); } }));
    };
    // Al recargar, o al volver a la pestaña que el teléfono había cerrado, la cita pedida se muestra otra vez.
    if (confirmada) {
      try {
        const [cita, data, conTelefono] = JSON.parse(sessionStorage.getItem(CITA));
        if (cita.fecha >= iso(hoyEnMexico()) && HORAS[cita.hora] && QUIEN[cita.con] && data.reference) {
          pintarListo(cita, data, conTelefono);
          decirQuien(cita.con);
          state.paso = 4; mostrar(); anotar('replaceState', nivel());
        }
      } catch { /* sin cita guardada */ }
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.paso !== 3 || state.enviando) return;
      estado.replaceChildren();
      if (!revisar(form)) return;
      // La cita que se envía es la que se confirma: mientras se registra, no se puede cambiar.
      const cita = { con: state.con, tema: state.tema, fecha: state.fecha, hora: state.hora };
      const fijar = (v) => { state.enviando = v; enviar.disabled = v; elegidoTres.inert = v; volver.inert = v; };
      fijar(true);
      enviar.textContent = 'Verificando…';
      estado.replaceChildren();
      try {
        await ts.settle();
        const falta = faltaVerificar(ts);
        if (falta) { avisar(falta, true); return; }
        const fd = new FormData(form);
        enviar.textContent = 'Enviando tu solicitud…';
        const data = await postJson('/api/advisory', {
          name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'),
          recipient: cita.con, topic: cita.tema, context: fd.get('context'),
          requestedDate: cita.fecha, requestedTime: cita.hora, sitio: fd.get('sitio'),
          privacyAccepted: fd.get('privacy') === 'on', turnstileToken: ts.token(), source: canal(),
          // La casilla dice las dos cosas: el uso de los datos propios y el derecho a compartir los de otras personas.
          relatedParties: '', thirdPartyDataDeclared: fd.get('privacy') === 'on',
        });
        const conTelefono = Boolean(String(fd.get('phone') || '').trim());
        pintarListo(cita, data, conTelefono);
        try {
          sessionStorage.setItem(CITA, JSON.stringify([{ con: cita.con, fecha: cita.fecha, hora: cita.hora }, { reference: data.reference, delivery: data.delivery }, conTelefono]));
        } catch { /* sin almacenamiento */ }
        form.reset();
        borrarBorrador();
        Object.assign(state, { paso: 4, movido: true, con: 'erika', tema: '', fecha: '', hora: '', todas: false });
        pintarTemas(); mostrar(); anotar('replaceState', nivel());
        aLaVista(reducedMotion ? 'instant' : 'smooth'); enfocarPaso();
        cargar();
        ts.reset();
      } catch (err) {
        ts.reset();
        // Si el problema es el horario, se vuelve a la fecha con lo demás intacto.
        if (err.code === 'slot_taken' || err.code === 'slot_invalid') {
          state.enviando = false;
          state.hora = ''; guardar(); ir(2); anotar('replaceState', nivel()); avisoFecha.textContent = err.message;
          // Safari cancela el desplazamiento suave al redibujar los horarios: se llega de golpe para que el aviso se vea.
          aLaVista('instant'); cargar();
        } else avisar(err.message);
      } finally {
        fijar(false);
        enviar.textContent = ENVIAR;
      }
    });
    ts = createTurnstile(form, 'cita');
  }

  // Cada parte arranca por separado: si una falla en un navegador antiguo, las demás (agenda incluida) siguen funcionando.
  const start = () => {
    for (const init of [canal, initMenu, initAgenda, initSeccionActiva, initEncabezado, initBarra, initAreas, initEscultura, initVidrio, initOnda]) {
      try { init(); } catch (err) { console.error(err); }
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
