// MILLA ABOGADOS · comportamiento del sitio. El diseño que sigue está en DESIGN.md.
// Este archivo no usa librerías; sólo la escultura 3D (assets/escultura.js, con three.js) se carga aparte y al final.
// Menú, navegación activa, encabezado y paneles de vidrio, barra del teléfono, escultura y método, áreas, revelado,
// onda al clic, Buzón Jurídico, agenda y Turnstile.
(() => {
  'use strict';

  // La versión con la que se pidió este archivo; la escultura se pide con la misma.
  const VERSION = new URL(document.currentScript?.src || location.href).search;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const TZ = 'America/Mexico_City';
  const SLOTS = ['09:00', '11:00', '13:00', '16:00'];
  const TOPICS = {
    erika: ['Corporativo', 'Civil y Familiar', 'Laboral y Mercantil', 'Fiscal', 'Amparo', 'Otra / Por identificar'],
    socios: ['Alianzas estratégicas', 'Alta Dirección y gobierno', 'Desarrollo corporativo', 'Expansión y crecimiento', 'Vinculación empresarial e institucional', 'Proyecto conjunto / Por definir'],
    ambos: ['Estrategia jurídica y directiva', 'Estructuración de proyecto empresarial', 'Prevención integral de riesgos', 'Alianza profesional', 'Otra / Por identificar'],
  };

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

  // Secciones oscuras: las que tienen fondo azul marino (áreas, Buzón, pie y la portada corporativa).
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
      button.textContent = open ? 'Cerrar' : 'Menú';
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
  // del inicio. «Servicios» y «Diferenciadores» llevan a su página, y en el inicio marcan la sección del mismo nombre.
  function initActiveSection() {
    const links = [...document.querySelectorAll('.desktop-nav a')];
    const here = location.pathname.replace(/index\.html$/, '').replace(/\.html$/, '');
    const ruta = (a) => new URL(a.href).pathname;
    const propia = links.find((a) => ruta(a) !== '/' && !a.hash && (here === ruta(a) || here.startsWith(`${ruta(a)}/`)));
    if (propia) { propia.classList.add('active'); if (here === ruta(propia)) propia.setAttribute('aria-current', 'page'); return; }
    const byId = new Map(links.filter((a) => (a.hash ? ruta(a) === here : here === '/')).map((a) => [a.hash ? a.hash.slice(1) : ruta(a).slice(1), a]));
    if (!byId.size || !('IntersectionObserver' in window)) return;
    // También cuentan las que no están en el menú (Método): al pasar por ellas no queda marcada la anterior.
    const secciones = [...document.querySelectorAll('main > section')];
    const enFranja = new Set();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) enFranja.add(e.target); else enFranja.delete(e.target); }
      const ultima = secciones.filter((s) => enFranja.has(s)).pop();
      if (ultima) for (const a of links) a.classList.toggle('active', a === byId.get(ultima.id));
    }, { rootMargin: '-40% 0px -55% 0px' });
    secciones.forEach((s) => io.observe(s));
  }

  // ---------- Detalles de la portada (solo con puntero fino y sin movimiento reducido) ----------
  // Las órbitas acompañan al puntero con suavizado y una luz dorada muy tenue lo sigue por la página.
  function initFlourishes() {
    if (reducedMotion || !finePointer) return;
    const hero = document.querySelector('.hero');
    const orbits = [document.querySelector('.hero-orbit-one'), document.querySelector('.hero-orbit-two')];
    if (hero && orbits[0] && orbits[1]) {
      let tx = 0, ty = 0, x = 0, y = 0, running = false;
      const step = () => {
        x += (tx - x) * 0.08; y += (ty - y) * 0.08;
        orbits[0].style.translate = `${x * 18}px ${y * 18}px`;
        orbits[1].style.translate = `${x * -14}px ${y * -14}px`;
        if (Math.abs(tx - x) > 0.001 || Math.abs(ty - y) > 0.001) requestAnimationFrame(step); else running = false;
      };
      const kick = () => { if (!running) { running = true; requestAnimationFrame(step); } };
      hero.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const r = hero.getBoundingClientRect();
        tx = limita((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
        ty = limita((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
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
      if (innerWidth <= 1100) {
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
      seccion.style.setProperty('--avance', (p / 3).toFixed(3));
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
    } else pasos.forEach((li) => li.classList.add('es-actual'));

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
    // La imagen fija espera un momento a la escultura; si no llega pronto, aparece ella y la escultura la releva después.
    let mostrada = false;
    const fija = () => { mostrada = true; portada?.classList.remove('espera'); };
    if (portada && portada.getBoundingClientRect().top < innerHeight) portada.classList.add('espera'); else mostrada = true;
    const reloj = setTimeout(fija, 2600);
    const rendirse = () => {
      clearTimeout(reloj); fija();
      lugares.forEach((h) => h.classList.remove('viva'));
      seccion?.classList.remove('con-escultura');
      obra?.lienzo.remove();
      obra = null;
    };
    const visibles = new Set();
    let estrenada = false;
    const mudar = (lugar) => {
      if (!obra) return;
      if (!lugar) { obra.dormir(true); return; }
      obra.dormir(false);
      if (actual === lugar) return;
      actual?.classList.remove('viva');
      actual = lugar;
      obra.mirar(0, 0);
      if (lugar === portada) {
        if (estrenada || mostrada) obra.ir(3, true); else obra.ir(0, true);
        obra.montar(lugar);
        if (!estrenada && !mostrada) obra.recorrer(0, 3, 2400, 180);
        estrenada = true;
      } else {
        obra.ir(elegido >= 0 ? elegido : avance, true);
        obra.montar(lugar);
      }
      requestAnimationFrame(() => requestAnimationFrame(() => { if (actual === lugar && obra) { lugar.classList.add('viva'); lugar.classList.remove('espera'); } }));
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
        clearTimeout(reloj);
        lugares.forEach((h) => io.observe(h));
        // En el teléfono, la escultura acompaña a los pasos sólo si se mueve con ellos.
        seccion?.classList.add('con-escultura');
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

  // ---------- Áreas de atención: al señalar o enfocar un área, el vidrio muestra su enfoque y sus temas ----------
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

  // ---------- Vidrio tallado: la luz del canto sigue al puntero y, en navegadores con Chromium, el borde refracta ----------
  function initVidrio() {
    const paneles = [...document.querySelectorAll('.vidrio')];
    if (!paneles.length) return;
    if (finePointer && !reducedMotion) {
      addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        // Primero se mide y después se escribe: así el navegador no vuelve a acomodar la página en cada movimiento.
        const cajas = paneles.map((p) => p.getBoundingClientRect());
        paneles.forEach((p, i) => {
          const r = cajas[i];
          if (r.bottom < -200 || r.top > innerHeight + 200) return;
          p.style.setProperty('--luz-x', `${Math.round(e.clientX - r.left)}px`);
          p.style.setProperty('--luz-y', `${Math.round(e.clientY - r.top)}px`);
        });
      }, { passive: true });
    }
    // Safari y Firefox no aplican filtros SVG a lo que hay detrás de un panel y @supports no lo distingue: ahí el diseño
    // completo es desenfoque y luz. Tampoco se usa en teléfonos ni con «Reducir transparencia».
    const chromium = navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
    if (!chromium || !finePointer || innerWidth <= 1100 || matchMedia('(prefers-reduced-transparency: reduce)').matches || !('ResizeObserver' in window)) return;
    const NS = 'http://www.w3.org/2000/svg';
    const nodo = (tag, attrs, hijos = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...hijos); return n; };
    const defs = nodo('defs', {});
    const svg = nodo('svg', { width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' }, [defs]);
    svg.style.cssText = 'position:absolute;width:0;height:0';
    document.body.append(svg);
    const CANTO = 34; // ancho del bisel, en px
    // Mapa del bisel: rojo y verde dicen hacia dónde se desvía la luz; el alfa del segundo mapa, dónde hay bisel.
    const mapas = (w, h) => {
      const lienzo = el('canvas', { width: w, height: h });
      const c = lienzo.getContext('2d');
      const desvio = c.createImageData(w, h);
      const borde = c.createImageData(w, h);
      const b = CANTO / 2;
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
          const izq = Math.max(0, 1 - x / b), der = Math.max(0, 1 - (w - 1 - x) / b);
          const arr = Math.max(0, 1 - y / b), aba = Math.max(0, 1 - (h - 1 - y) / b);
          desvio.data[i] = 128 + 127 * (izq * izq - der * der);
          desvio.data[i + 1] = 128 + 127 * (arr * arr - aba * aba);
          desvio.data[i + 2] = 128; desvio.data[i + 3] = 255;
          borde.data[i + 3] = 235 * Math.max(izq, der, arr, aba) ** 1.4;
        }
      }
      const salida = [];
      for (const datos of [desvio, borde]) { c.putImageData(datos, 0, 0); salida.push(lienzo.toDataURL('image/png')); }
      return salida;
    };
    const tallar = (panel, id) => {
      const w = panel.offsetWidth, h = panel.offsetHeight;
      if (!w || !h) return;
      const [desvio, borde] = mapas(Math.ceil(w / 2), Math.ceil(h / 2));
      const caja = { x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none' };
      const filtro = nodo('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, [
        nodo('feImage', { ...caja, href: desvio, result: 'desvio' }),
        nodo('feImage', { ...caja, href: borde, result: 'bisel' }),
        nodo('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 14, result: 'cuerpo' }),
        nodo('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 5, result: 'nitido' }),
        nodo('feDisplacementMap', { in: 'nitido', in2: 'desvio', scale: 56, xChannelSelector: 'R', yChannelSelector: 'G', result: 'doblado' }),
        nodo('feComposite', { in: 'doblado', in2: 'bisel', operator: 'in', result: 'canto' }),
        nodo('feMerge', { result: 'junto' }, [nodo('feMergeNode', { in: 'cuerpo' }), nodo('feMergeNode', { in: 'canto' })]),
        nodo('feColorMatrix', { in: 'junto', type: 'saturate', values: 1.5 }),
      ]);
      defs.querySelector(`#${id}`)?.remove();
      defs.append(filtro);
      panel.style.setProperty('--refraccion', `url(#${id})`);
      panel.classList.add('refracta');
    };
    paneles.forEach((panel, i) => {
      let espera;
      new ResizeObserver(() => { clearTimeout(espera); espera = setTimeout(() => tallar(panel, `canto-${i}`), 140); }).observe(panel);
    });
  }

  // ---------- Titulares: cada uno sube desde su propia línea, una sola vez, al entrar en pantalla ----------
  function initTitulares() {
    if (reducedMotion || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        e.target.classList.add('sube-ya');
        // Al terminar, el titular vuelve a su marcado original.
        setTimeout(() => { e.target.replaceChildren(...e.target.originales); e.target.classList.remove('sube', 'sube-ya'); }, 1300);
      }
    }, { rootMargin: '0px 0px -12% 0px' });
    for (const h of document.querySelectorAll('main > section h2')) {
      if (h.closest('.vidrio, .area, .razon, .privacy-content') || h.getBoundingClientRect().top < innerHeight) continue;
      h.originales = [...h.childNodes];
      const lineas = h.originales.filter((n) => n.nodeType === 1 || n.textContent.trim());
      h.replaceChildren(...lineas.map((n, i) => {
        const dentro = el('span', { class: 'linea-texto' }, [n.cloneNode(true)]);
        dentro.style.transitionDelay = `${i * 90}ms`;
        return el('span', { class: 'linea' }, [dentro]);
      }));
      h.classList.add('sube');
      io.observe(h);
    }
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
      const target = e.target.closest?.('.button, .header-advisory, .mobile-action-bar a');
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
    const groups = ['.firm-intro-content > p', '.principles span', '.areas-indice li', '.areas-vidrio', '.metodo-pasos li', '.equipo-encabezado > p', '.equipo-lista article',
      '.dif-encabezado .enlace', '.dif-lista li', '.asesoria-texto > p', '.buzon-texto > p', '.buzon-canales li', '.guia-lista li', '.area-inner > *', '.razon > *', '.limites li',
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
      if (retry) status.append(' ', el('button', { type: 'button', class: 'turnstile-retry', text: 'Reintentar verificación', onclick: () => { status.tabIndex = -1; status.focus({ preventScroll: true }); if (ctl.sitekey) mount(); else init(); } }));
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
          theme: form.dataset.tema || 'dark',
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
      if (f.type === 'radio' && !f.checked) continue;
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
      if (!f) continue;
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
    const aviso = el('p', { class: kind === 'success' ? 'form-success' : 'form-error', tabindex: -1 }, nodes);
    box.replaceChildren(aviso);
    // El folio o el error quedan a la vista y con el foco: el botón que los pidió puede estar al pie de la pantalla.
    aviso.focus({ preventScroll: true });
    // Un cuadro después: al vaciarse, el formulario cambia de altura.
    requestAnimationFrame(() => aviso.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'instant' : 'smooth' }));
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
    if (!res.ok || !data.reference) throw Object.assign(new Error(data.message || 'No fue posible registrar la solicitud. Intenta de nuevo o escríbenos por WhatsApp.'), { status: res.status });
    return data;
  }

  // ---------- Errores: debajo de cada campo, en palabras ----------
  const limpiarError = (f) => {
    const aviso = f.avisoDeError;
    if (!aviso) return;
    aviso.remove();
    f.removeAttribute('aria-invalid');
    const resto = (f.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== aviso.id).join(' ');
    if (resto) f.setAttribute('aria-describedby', resto); else f.removeAttribute('aria-describedby');
    delete f.avisoDeError;
  };
  const limpiarErrores = (form) => [...form.elements].forEach(limpiarError);
  const marcarError = (f) => {
    const aviso = el('p', { class: 'campo-error', id: `${f.id || `${f.form.id || 'buzon'}-${f.name}`}-error`, text: invalidMessage(f) });
    const casilla = f.closest('.casilla');
    if (casilla) casilla.after(aviso); else (f.closest('.campo, .grupo') || f.parentElement).append(aviso);
    if (f.type !== 'radio') f.setAttribute('aria-invalid', 'true');
    f.setAttribute('aria-describedby', [f.getAttribute('aria-describedby'), aviso.id].filter(Boolean).join(' '));
    f.avisoDeError = aviso;
    // El aviso se va en cuanto el campo queda bien.
    const revisar = (e) => { if (e.target !== f && e.target.name !== f.name) return; if (f.validity.valid && !corto(f)) { limpiarError(f); f.form.removeEventListener('input', revisar); } };
    f.form.addEventListener('input', revisar);
  };
  // El navegador no cuenta como corto lo que se recuperó del borrador; aquí sí.
  const corto = (f) => f.minLength > 0 && f.value.length > 0 && f.value.length < f.minLength;
  // Marca todo lo que falta y lleva el foco a lo primero; devuelve si el formulario se puede enviar.
  const checkForm = (form) => {
    limpiarErrores(form);
    const vistos = new Set();
    const mal = [...form.elements].filter((f) => f.willValidate && (!f.validity.valid || corto(f)) && !vistos.has(f.name) && vistos.add(f.name));
    if (!mal.length) return true;
    mal.forEach(marcarError);
    mal[0].closest('details')?.setAttribute('open', '');
    mal[0].focus({ preventScroll: true });
    mal[0].scrollIntoView({ block: 'center', behavior: reducedMotion ? 'instant' : 'smooth' });
    return false;
  };
  const invalidMessage = (f) => {
    const v = f.validity;
    if (f.type === 'checkbox') return 'Marca la casilla del Aviso de Privacidad para continuar.';
    if (f.type === 'radio') return 'Elige una opción. Si no está la tuya o no sabes cuál es, elige «Otra o no lo sé».';
    if (v.valueMissing) return f.name === 'email' ? 'Escribe tu correo: ahí te respondemos.' : f.name === 'name' ? 'Escribe tu nombre completo.' : f.name === 'message' ? 'Escribe tu mensaje.' : 'Escribe unas líneas sobre tu asunto.';
    if (v.tooShort || corto(f)) return `Escribe al menos ${f.minLength} caracteres (llevas ${f.value.length}).`;
    if (v.typeMismatch) return 'Revisa el correo: parece incompleto o mal escrito.';
    if (v.patternMismatch) return 'Revisa el teléfono: usa sólo números, espacios y el signo +.';
    if (v.tooLong) return `Este campo admite hasta ${f.maxLength} caracteres.`;
    return 'Revisa este campo.';
  };

  // Lo opcional se abre y se cierra; el rótulo dice qué va a pasar.
  const rotular = (mas, conPersonas) => { mas.querySelector('summary').textContent = mas.open ? `Ocultar teléfono${conPersonas ? ' y personas relacionadas' : ''}` : `Agregar teléfono${conPersonas ? ' o personas relacionadas' : ''}`; };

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
    const KEY = 'milla:contact-draft:v2';
    const soloConsulta = [...form.querySelectorAll('[data-solo-consulta]')];
    const materias = [...form.querySelectorAll('[name="matter"]')];
    const message = form.elements.namedItem('message');
    const guia = form.querySelector('#inbox-guia');
    const mas = form.querySelector('.mas');
    const syncCount = counter(message, form.querySelector('#inbox-message-hint'));
    // La guía cambia con el tipo de mensaje; los 80 caracteres y la materia son sólo para una consulta.
    const GUIAS = {
      'Consulta inicial': guia.textContent,
      'Seguimiento de atención': 'Indica tu folio y lo que necesitas saber.',
      'Alianza o asunto corporativo': 'Describe la propuesta, la organización y el objetivo.',
      'Sugerencia para la firma': 'Cuéntanos qué podríamos hacer mejor.',
    };
    const categoria = () => form.elements.namedItem('category').value;
    const syncCategory = () => {
      const esConsulta = categoria() === 'Consulta inicial';
      soloConsulta.forEach((n) => { n.hidden = !esConsulta; });
      // La materia no viene elegida: en una consulta hay que decirla o contestar «Otra o no lo sé».
      materias.forEach((m) => { m.required = esConsulta; });
      message.minLength = esConsulta ? 80 : 20;
      guia.textContent = GUIAS[categoria()];
      rotular(mas, esConsulta);
      syncCount();
    };
    applyDraft(form, readDraft(KEY));
    if (form.elements.namedItem('phone').value || form.elements.namedItem('relatedParties').value) mas.open = true;
    syncCategory();
    mas.addEventListener('toggle', () => rotular(mas, categoria() === 'Consulta inicial'));
    form.addEventListener('change', (e) => { if (e.target.name === 'category') { limpiarErrores(form); syncCategory(); } saveDraft(KEY, form); });
    form.addEventListener('input', () => saveDraft(KEY, form));

    const status = form.querySelector('.form-status');
    const submit = form.querySelector('[type="submit"]');
    const ENVIAR = submit.textContent;
    // El botón llega deshabilitado en el HTML: sin JavaScript el navegador no envía el formulario a ciegas.
    submit.disabled = false;
    // El envío se registra antes de preparar Turnstile: si algo falla al prepararlo, nunca queda el envío nativo.
    let ts = { state: 'error', token: () => '', reset: () => {}, settle: async () => {} };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveDraft(KEY, form);
      status.replaceChildren();
      if (!checkForm(form)) return;
      submit.disabled = true;
      submit.textContent = 'Verificando…';
      await ts.settle();
      const blocked = turnstileBlock(ts);
      if (blocked) { showBlocked(status, blocked); submit.disabled = false; submit.textContent = ENVIAR; return; }
      const fd = new FormData(form);
      const esConsulta = fd.get('category') === 'Consulta inicial';
      submit.textContent = 'Registrando mensaje…';
      try {
        const data = await postJson('/api/contact', {
          category: fd.get('category'),
          matter: esConsulta ? fd.get('matter') : '',
          relatedParties: esConsulta ? fd.get('relatedParties') : '',
          // La casilla dice las dos cosas: el uso de los datos propios y el derecho a compartir los de otras personas.
          thirdPartyDataDeclared: fd.get('privacy') === 'on',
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
        submit.textContent = ENVIAR;
        ts.reset();
      }
    });
    ts = createTurnstile(form, 'el formulario', 'contacto');
  }

  // ---------- Agenda de asesoría virtual: tres preguntas, una a la vez ----------
  const utcNoon = (y, m, d) => new Date(Date.UTC(y, m, d, 12));
  const iso = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const todayMx = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return utcNoon(Number(p.year), Number(p.month) - 1, Number(p.day));
  };
  const fechaDe = (key, opciones) => new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', ...opciones }).format(new Date(`${key}T12:00:00Z`));
  const fechaLarga = (key) => fechaDe(key, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const corta = (texto) => texto.replace('.', '');

  // Qué necesita la persona decide quién atiende: no tiene que saberlo de antemano.
  const ATENCION = {
    erika: { opcion: 'Un asunto legal', quien: 'Te atiende la Abogada Titular, Erika Berenice Milla Sánchez.', breve: 'con la Abogada Titular', temas: '¿En qué materia?' },
    socios: { opcion: 'Una alianza o un tema de dirección', quien: 'Te atiende el Socio Director, Yohualli Emiliano García Milla.', breve: 'con el Socio Director', temas: '¿Sobre qué tema?' },
    ambos: { opcion: 'Un proyecto de empresa', quien: 'Te atienden juntos la Abogada Titular y el Socio Director.', breve: 'con la Abogada Titular y el Socio Director', temas: '¿Sobre qué tema?' },
  };
  // El servidor guarda «Otra / Por identificar»; a la persona se le dice como lo diría ella.
  const temaVisible = (t, quien) => (t !== 'Otra / Por identificar' ? t : quien === 'ambos' ? 'Otro o no lo sé' : 'Otra o no lo sé');
  const DIAS_A_LA_VISTA = 8;

  function initBooking() {
    const host = document.querySelector('[data-booking]');
    if (!host) return;
    const KEY = 'milla:advisory-draft:v2';
    const hoy = todayMx();
    const min = iso(utcNoon(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + 1));
    const max = iso(utcNoon(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + 29));
    const draft = readDraft(KEY);
    const previo = draft?.extra || {};
    const state = {
      paso: 1, recipient: TOPICS[previo.recipient] ? previo.recipient : 'erika', topic: '',
      date: /^\d{4}-\d{2}-\d{2}$/.test(previo.date || '') && previo.date >= min && previo.date <= max ? previo.date : '', time: SLOTS.includes(previo.time) ? previo.time : '',
      horarios: {}, carga: 'cargando', todas: false, abort: null,
    };
    if (TOPICS[state.recipient].includes(previo.topic)) state.topic = previo.topic;
    if (!state.date) state.time = '';

    // ----- Piezas -----
    const titulo = (texto) => el('h3', { tabindex: -1, text: texto });
    const cuenta = el('p', { class: 'agenda-cuenta' });
    const hilo = el('span');
    const elegido = el('ul', { class: 'agenda-elegido', 'aria-label': 'Lo que llevas elegido' });

    const quien = el('p', { class: 'agenda-quien', 'aria-live': 'polite' });
    const temasTitulo = el('p', { class: 'agenda-pregunta', id: 'agenda-temas' });
    const temas = el('div', { class: 'opciones opciones-3', role: 'group', 'aria-labelledby': 'agenda-temas' });
    const tipos = el('fieldset', { class: 'grupo' }, [el('legend', { class: 'solo-lector', text: 'Tipo de consulta' }),
      el('div', { class: 'opciones opciones-tipo' }, Object.entries(ATENCION).map(([valor, a]) => el('label', { class: 'opcion' }, [
        el('input', { type: 'radio', name: 'recipient', value: valor, checked: valor === state.recipient }), el('span', { text: a.opcion })])))]);

    const avisoFecha = el('p', { class: 'agenda-aviso', role: 'alert' });
    const estadoDias = el('div', { class: 'agenda-estado', 'aria-live': 'polite' });
    const dias = el('div', { class: 'agenda-dias', role: 'group', 'aria-label': 'Días disponibles' });
    const mas = el('button', { type: 'button', class: 'enlace', text: 'Más fechas' });
    const horasTitulo = el('p', { class: 'agenda-pregunta', id: 'agenda-horas', 'aria-live': 'polite' });
    const horas = el('div', { class: 'opciones opciones-4', role: 'group', 'aria-labelledby': 'agenda-horas' });

    const contexto = el('textarea', { id: 'booking-context', name: 'context', rows: 3, minlength: 20, maxlength: 5000, required: true, 'aria-describedby': 'booking-context-ayuda booking-context-hint' });
    const cuentaContexto = el('p', { class: 'ayuda ayuda-cuenta', id: 'booking-context-hint', text: 'Mínimo 20 caracteres.' });
    const syncContextCount = counter(contexto, cuentaContexto);
    const status = el('div', { class: 'form-status', 'aria-live': 'polite' });
    const ENVIAR = 'Pedir la videollamada';
    const submit = el('button', { class: 'button button-primary boton-enviar', type: 'submit' }, [ENVIAR]);
    const campo = (id, etiqueta, control, extra = []) => el('div', { class: 'campo' }, [el('label', { for: id, text: etiqueta }), control, ...extra]);
    const volver = () => el('button', { type: 'button', class: 'enlace agenda-volver', text: 'Volver', onclick: () => ir(state.paso - 1) });

    const pasos = [
      el('section', { class: 'agenda-paso', 'data-paso': 1, 'aria-label': 'Paso 1: qué necesitas' }, [titulo('¿Qué necesitas?'), tipos, quien, temasTitulo, temas]),
      el('section', { class: 'agenda-paso', 'data-paso': 2, 'aria-label': 'Paso 2: cuándo' }, [titulo('¿Cuándo te queda bien?'), avisoFecha, estadoDias, dias, mas, horasTitulo, horas, volver()]),
      el('section', { class: 'agenda-paso', 'data-paso': 3, 'aria-label': 'Paso 3: a dónde te confirmamos' }, [
        titulo('¿A dónde te confirmamos?'),
        el('div', { class: 'campos-2' }, [
          campo('booking-name', 'Nombre completo', el('input', { id: 'booking-name', name: 'name', type: 'text', autocomplete: 'name', minlength: 2, maxlength: 120, required: true })),
          campo('booking-email', 'Correo', el('input', { id: 'booking-email', name: 'email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: 180, required: true })),
        ]),
        campo('booking-context', 'Tu asunto en unas líneas', contexto, [
          el('p', { class: 'ayuda', id: 'booking-context-ayuda', text: 'Qué pasó, si corre algún plazo y qué buscas. Sin datos de salud ni documentos.' }), cuentaContexto]),
        el('details', { class: 'mas' }, [el('summary'),
          campo('booking-phone', 'Teléfono o WhatsApp (opcional)', el('input', { id: 'booking-phone', name: 'phone', type: 'tel', autocomplete: 'tel', maxlength: 40, pattern: '[+\\(\\)\\d\\s.\\-]{7,40}' })),
          campo('booking-parties', 'Personas o empresas relacionadas (opcional)', el('textarea', { id: 'booking-parties', name: 'relatedParties', rows: 2, maxlength: 1500, 'aria-describedby': 'booking-parties-ayuda' }),
            [el('p', { class: 'ayuda', id: 'booking-parties-ayuda', text: 'Nos sirve para revisar posibles conflictos de interés. Separa cada nombre con una coma.' })])]),
        el('div', { class: 'campo-trampa', hidden: true, 'aria-hidden': 'true' }, [el('label', { for: 'booking-sitio', text: 'Deja este campo vacío' }), el('input', { id: 'booking-sitio', name: 'sitio', type: 'text', tabindex: -1, autocomplete: 'off' })]),
        // Aviso simplificado antes de la casilla (art. 16, fracción II): fracciones I a IV del art. 15 y dónde está el integral.
        el('p', { class: 'aviso-corto' }, [el('strong', { text: 'Aviso de privacidad simplificado.' }),
          ' Yohualli Emiliano García Milla (MILLA ABOGADOS) es responsable de tus datos. Con tu consentimiento usamos tu nombre, tus datos de contacto y lo que nos cuentes para revisar si podemos atender tu asunto, incluido si hay un conflicto de interés, y para coordinar y confirmar tu cita. También guardamos por qué canal llegaste, para organizar la atención, y hasta por 24 horas una huella seudonimizada de tu conexión, para evitar abusos. Sin tu consentimiento sólo los usamos para cumplir la ley y, si se formaliza el servicio, para administrarlo. No pedimos datos sensibles ni usamos tus datos para publicidad. Cloudflare hace la verificación de seguridad y usa por su cuenta datos técnicos de tu conexión para detectar programas automatizados: al marcar la casilla aceptas esa transferencia y sólo entonces empieza. Si no la aceptas, escríbenos por WhatsApp, teléfono o correo. Para limitar el uso de tus datos o ejercer tus derechos escribe a ',
          el('a', { href: 'mailto:socios@millabogados.com', text: 'socios@millabogados.com' }), '. Consulta el ',
          el('a', { href: '/aviso-de-privacidad', text: 'aviso integral' }), '.']),
        el('label', { class: 'casilla' }, [el('input', { name: 'privacy', type: 'checkbox', required: true }),
          el('span', {}, ['Leí el ', el('a', { href: '/aviso-de-privacidad', text: 'Aviso de Privacidad' }),
            ' y autorizo el uso de estos datos, incluidos los patrimoniales o financieros que yo escriba, para coordinar y responder esta solicitud. Si menciono a otras personas, tengo derecho a compartir sus datos y sólo doy los necesarios.'])]),
        el('div', { class: 'turnstile-field' }, [el('div', { 'data-turnstile': true })]),
        el('p', { class: 'turnstile-status', role: 'status' }),
        submit, status,
        el('p', { class: 'ayuda', text: 'El horario queda apartado de forma provisional hasta que te confirmemos. Pedir la cita no crea por sí mismo una relación abogado-cliente.' }),
      ]),
    ];
    const listo = el('section', { class: 'agenda-paso agenda-listo', 'data-paso': 4, 'aria-label': 'Solicitud registrada' });
    // id="agenda": destino de «Agendar consulta» (lo hereda del marcador que reemplaza).
    const form = el('form', { class: 'agenda vidrio vidrio-claro', id: 'agenda', method: 'post', novalidate: true, 'data-tema': 'light' }, [
      el('div', { class: 'agenda-avance' }, [cuenta, el('div', { class: 'agenda-hilo', 'aria-hidden': 'true' }, [hilo])]), elegido, ...pasos, listo]);

    const persist = () => saveDraft(KEY, form, { date: state.date, time: state.time, recipient: state.recipient, topic: state.topic });

    // ----- Dibujo -----
    const pintarTemas = () => {
      const a = ATENCION[state.recipient];
      quien.textContent = a.quien;
      temasTitulo.textContent = a.temas;
      temas.replaceChildren(...TOPICS[state.recipient].map((t) => el('button', {
        type: 'button', class: 'opcion', 'aria-pressed': String(state.topic === t), onclick: () => { state.topic = t; persist(); ir(3); },
      }, [el('span', { text: temaVisible(t, state.recipient) })])));
    };
    const disponibles = () => Object.keys(state.horarios).filter((k) => state.horarios[k].length).sort();
    const pintarFechas = () => {
      const lista = disponibles();
      dias.hidden = horas.hidden = horasTitulo.hidden = state.carga !== 'lista' || !lista.length;
      if (state.carga === 'cargando') estadoDias.replaceChildren(el('p', { class: 'ayuda', text: 'Consultando la agenda…' }));
      else if (state.carga === 'error') estadoDias.replaceChildren(el('p', { class: 'ayuda' }, ['No pudimos consultar la agenda. ', el('button', { type: 'button', class: 'enlace', text: 'Reintentar', onclick: () => { cargar(); enfocarPaso(); } }), ' o escríbenos por ', el('a', { href: 'https://wa.me/525561490498', target: '_blank', rel: 'noreferrer', text: 'WhatsApp' }), '.']));
      else if (!lista.length) estadoDias.replaceChildren(el('p', { class: 'ayuda' }, ['No quedan horarios en las próximas semanas. Escríbenos por ', el('a', { href: 'https://wa.me/525561490498', target: '_blank', rel: 'noreferrer', text: 'WhatsApp' }), ' y buscamos otro.']));
      else estadoDias.replaceChildren();
      mas.hidden = state.carga !== 'lista' || state.todas || lista.length <= DIAS_A_LA_VISTA;
      if (dias.hidden) return;
      // El día elegido siempre queda a la vista, aunque esté más adelante.
      if (state.date && lista.indexOf(state.date) >= DIAS_A_LA_VISTA) state.todas = true;
      const visibles = state.todas ? lista : lista.slice(0, DIAS_A_LA_VISTA);
      mas.hidden = visibles.length === lista.length;
      const enfoque = dias.contains(document.activeElement) ? document.activeElement.dataset.key : '';
      dias.replaceChildren(...visibles.map((k) => el('button', {
        type: 'button', class: 'agenda-dia', 'data-key': k, 'aria-pressed': String(state.date === k),
        onclick: () => { if (state.date !== k) state.time = ''; state.date = k; avisoFecha.replaceChildren(); persist(); pintarFechas(); horas.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth' }); },
      }, [el('span', { 'aria-hidden': 'true', text: corta(fechaDe(k, { weekday: 'short' })) }), el('strong', { 'aria-hidden': 'true', text: String(Number(k.slice(8))) }),
        el('span', { 'aria-hidden': 'true', text: corta(fechaDe(k, { month: 'short' })) }), el('span', { class: 'solo-lector', text: fechaLarga(k) })])));
      if (enfoque) dias.querySelector(`[data-key="${enfoque}"]`)?.focus({ preventScroll: true });
      const libres = state.horarios[state.date] || [];
      const textoHoras = state.date ? `${fechaLarga(state.date)}, hora de la Ciudad de México` : 'Elige un día para ver las horas. Son de la Ciudad de México.';
      if (horasTitulo.textContent !== textoHoras) horasTitulo.textContent = textoHoras;
      horas.replaceChildren(...libres.map((t) => el('button', {
        type: 'button', class: 'opcion', 'aria-pressed': String(state.time === t), onclick: () => { state.time = t; avisoFecha.replaceChildren(); persist(); ir(3); },
      }, [el('span', { text: t })])));
    };
    const pintarElegido = () => {
      const fila = (texto, etiqueta, paso) => el('li', {}, [el('span', { text: texto }), el('button', { type: 'button', class: 'enlace', 'aria-label': `Cambiar ${etiqueta}`, text: 'Cambiar', onclick: () => ir(paso) })]);
      const filas = [];
      if (state.paso > 1 && state.paso < 4) filas.push(fila(`${state.topic !== 'Otra / Por identificar' ? state.topic : state.recipient === 'ambos' ? 'Tema por definir' : 'Materia por definir'}, ${ATENCION[state.recipient].breve}`, 'el tema', 1));
      if (state.paso === 3) filas.push(fila(`${fechaLarga(state.date)}, ${state.time}, hora de CDMX`, 'la fecha', 2));
      elegido.replaceChildren(...filas);
      elegido.hidden = !filas.length;
    };
    const mostrar = () => {
      form.dataset.paso = state.paso;
      [...pasos, listo].forEach((s) => { const actual = Number(s.dataset.paso) === state.paso; s.hidden = !actual; s.classList.toggle('es-actual', actual); });
      cuenta.textContent = state.paso < 4 ? `Paso ${state.paso} de 3` : 'Listo';
      hilo.style.transform = `scaleX(${Math.min(1, state.paso / 3)})`;
      pintarElegido();
      if (state.paso === 2) pintarFechas();
    };
    const bajoEncabezado = () => Math.max(0, document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0);
    const enfocarPaso = () => form.querySelector('.agenda-paso.es-actual h3')?.focus({ preventScroll: true });
    // Al cambiar de paso, el inicio del panel queda a la vista; si ya lo está, la página no se mueve.
    const aLaVista = (behavior) => {
      const arriba = form.getBoundingClientRect().top;
      if (arriba < bajoEncabezado() || arriba > innerHeight * 0.45) form.scrollIntoView({ block: 'start', behavior });
    };
    function ir(paso) {
      // Nunca se llega a un paso sin lo anterior.
      state.paso = Math.max(1, Math.min(paso, !state.topic ? 1 : !state.date || !state.time ? 2 : 3));
      mostrar();
      aLaVista(reducedMotion ? 'instant' : 'smooth');
      enfocarPaso();
    }

    // ----- Horarios: una sola consulta trae toda la ventana de fechas -----
    async function cargar() {
      state.abort?.abort();
      const ctrl = new AbortController();
      state.abort = ctrl;
      // El servidor responde en menos de 8 s; pasado este límite se ofrece reintentar o WhatsApp.
      const limite = setTimeout(() => ctrl.abort(), 12000);
      state.carga = 'cargando';
      pintarFechas();
      try {
        const res = await fetch(`/api/advisory?recipient=${encodeURIComponent(state.recipient)}&start=${min}&end=${max}`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
        const data = await res.json();
        if (!res.ok || !data.availability) throw new Error('availability');
        const cerrados = new Set(Array.isArray(data.closed) ? data.closed : []);
        state.horarios = Object.fromEntries(Object.entries(data.availability).filter(([k, v]) => !cerrados.has(k) && Array.isArray(v)));
        state.carga = 'lista';
        const libres = state.horarios[state.date] || [];
        if (state.date && !libres.length) { state.date = ''; state.time = ''; }
        if (state.time && !libres.includes(state.time)) state.time = '';
        if (state.paso === 3 && !state.time && !state.enviando) {
          // Si la persona está escribiendo aquí, se le lleva a la fecha; si está en otra parte, la página no se mueve.
          if (form.contains(document.activeElement)) ir(2); else { state.paso = 2; mostrar(); }
          avisoFecha.textContent = 'El horario que habías elegido ya no está libre. Elige otro; tus datos siguen guardados.';
        }
        persist();
      } catch (err) {
        // La consulta que otra reemplazó no dice nada; la que venció el límite sí es un error.
        if (state.abort !== ctrl) return;
        state.horarios = {}; state.carga = 'error';
      } finally { clearTimeout(limite); }
      pintarFechas();
      const n = disponibles().length;
      if (n) estadoDias.replaceChildren(el('p', { class: 'solo-lector', text: n === 1 ? '1 día disponible.' : `${n} días disponibles.` }));
    }

    mas.addEventListener('click', () => {
      const primera = disponibles()[DIAS_A_LA_VISTA];
      state.todas = true;
      pintarFechas();
      dias.querySelector(`[data-key="${primera}"]`)?.focus({ preventScroll: true });
    });
    tipos.addEventListener('change', (e) => {
      if (e.target.name !== 'recipient') return;
      state.recipient = e.target.value; state.topic = ''; state.date = ''; state.time = '';
      avisoFecha.replaceChildren();
      pintarTemas(); persist(); cargar();
    });
    form.addEventListener('input', persist);
    form.addEventListener('change', persist);

    host.replaceWith(form);
    applyDraft(form, draft);
    const detalles = form.querySelector('.mas');
    if (form.elements.namedItem('phone').value || form.elements.namedItem('relatedParties').value) detalles.open = true;
    rotular(detalles, true);
    detalles.addEventListener('toggle', () => rotular(detalles, true));
    syncContextCount();
    pintarTemas();
    // Con un borrador completo se retoma donde se quedó.
    if (state.topic && state.date && state.time) state.paso = 3; else if (state.topic && draft) state.paso = 2;
    mostrar();
    cargar();

    // «Agendar consulta» trae a la agenda: el foco pasa a la pregunta actual para contestar de inmediato.
    document.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href$="#agenda"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (new URL(a.href, location.href).pathname !== location.pathname) return;
      setTimeout(enfocarPaso, 0);
    });
    // Al llegar desde otra página, las imágenes y las fuentes de arriba todavía cambian la altura: se coloca al inicio, al
    // terminar la carga y con las fuentes listas, sin desplazamiento suave, y se deja en paz en cuanto la persona actúa.
    // Al recargar o volver con «Atrás», el navegador recupera la posición y no se toca.
    const llegada = performance.getEntriesByType?.('navigation')[0]?.type;
    if (location.hash === '#agenda' && llegada !== 'reload' && llegada !== 'back_forward') {
      let touched = false;
      for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, () => { touched = true; }, { once: true, passive: true });
      const place = () => { if (touched) return; form.scrollIntoView({ block: 'start', behavior: 'instant' }); enfocarPaso(); };
      requestAnimationFrame(place);
      if (document.readyState !== 'complete') addEventListener('load', () => requestAnimationFrame(place), { once: true });
      document.fonts?.ready.then(() => requestAnimationFrame(place));
    }

    // Igual que en el Buzón: el envío se registra antes de preparar Turnstile.
    let ts = { state: 'error', token: () => '', reset: () => {}, settle: async () => {} };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      persist();
      if (state.paso !== 3) return;
      if (!checkForm(form)) return;
      submit.disabled = true;
      submit.textContent = 'Verificando…';
      // La cita que se envía es la que se confirma: mientras se registra, no se puede cambiar.
      const cita = { recipient: state.recipient, topic: state.topic, date: state.date, time: state.time };
      const fijar = (v) => { state.enviando = v; elegido.inert = v; };
      fijar(true);
      status.replaceChildren();
      await ts.settle();
      const blocked = turnstileBlock(ts);
      if (blocked) { fijar(false); showBlocked(status, blocked); submit.disabled = false; submit.textContent = ENVIAR; return; }
      const fd = new FormData(form);
      submit.textContent = 'Registrando solicitud…';
      try {
        const data = await postJson('/api/advisory', {
          name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'),
          recipient: cita.recipient, topic: cita.topic, context: fd.get('context'),
          requestedDate: cita.date, requestedTime: cita.time, sitio: fd.get('sitio'),
          privacyAccepted: fd.get('privacy') === 'on', turnstileToken: ts.token(), source: sourceLabel(),
          // La casilla dice las dos cosas: el uso de los datos propios y el derecho a compartir los de otras personas.
          relatedParties: fd.get('relatedParties'), thirdPartyDataDeclared: fd.get('privacy') === 'on',
        });
        listo.replaceChildren(titulo('Tu solicitud quedó registrada.'),
          el('p', { class: 'agenda-folio' }, ['Folio ', el('strong', { text: data.reference })]),
          el('p', { text: `Apartamos de forma provisional el ${fechaLarga(cita.date)}, ${cita.time}, hora de la Ciudad de México. Te confirmamos la cita y el enlace por correo${String(fd.get('phone') || '').trim() ? ' o WhatsApp' : ''}.` }),
          el('p', { text: data.delivery?.email === 'sent' ? 'El acuse ya está en tu correo.' : 'Guarda tu folio: sirve para cualquier seguimiento.' }),
          el('button', { type: 'button', class: 'enlace', text: 'Pedir otra videollamada', onclick: () => { state.paso = 1; mostrar(); aLaVista('instant'); enfocarPaso(); } }));
        form.reset(); form.elements.namedItem('recipient').value = 'erika'; detalles.open = false;
        clearDraft(KEY); syncContextCount();
        Object.assign(state, { paso: 4, date: '', time: '', topic: '', recipient: 'erika', todas: false });
        pintarTemas(); mostrar(); aLaVista(reducedMotion ? 'instant' : 'smooth'); enfocarPaso();
        cargar();
      } catch (err) {
        fijar(false);
        // Si el problema es el horario, se vuelve a la fecha con lo demás intacto.
        if (/horario|fecha/i.test(err.message) && err.status !== 429) {
          state.time = ''; persist(); ir(2); avisoFecha.textContent = err.message; cargar();
        } else showStatus(status, 'error', err.message);
      } finally {
        fijar(false);
        submit.disabled = false;
        submit.textContent = ENVIAR;
        ts.reset();
      }
    });
    ts = createTurnstile(form, 'la solicitud', 'cita');
  }

  // Cada parte arranca por separado: si una falla en un navegador antiguo, las demás (agenda incluida) siguen funcionando.
  const start = () => {
    for (const init of [initMenu, initActiveSection, initHeaderGlass, initActionBar, initContactForm, initBooking, initAreas, initTitulares, initReveal, initEscultura, initVidrio, initFlourishes, initRipple]) {
      try { init(); } catch (err) { console.error(err); }
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
