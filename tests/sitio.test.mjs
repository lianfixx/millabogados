// Lo que Emi pidió para el sitio público, comprobado en los archivos: textos, enlaces, encabezado y pie iguales en todas las páginas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';

const PUBLICO = new URL('../public/', import.meta.url);
const lee = (ruta) => readFileSync(new URL(ruta, PUBLICO), 'utf8');
const PAGINAS = ['index.html', 'servicios.html', 'diferenciadores.html', 'aviso-de-privacidad.html', 'terminos-y-condiciones.html', '404.html',
  ...readdirSync(new URL('servicios/', PUBLICO)).map((f) => `servicios/${f}`)];
const HTML = Object.fromEntries(PAGINAS.map((p) => [p, lee(p)]));
const APP = lee('assets/app.js');
const visible = (html) => html.replace(/<head>[\s\S]*?<\/head>|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')
  .replace(/<[^>]+>/g, '\n').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ');
const deBase = (ruta) => (ruta === '/' ? 'index.html' : `${ruta.slice(1)}.html`);

test('sitio: ningún texto visible lleva dos puntos (punto 4 de Emi)', () => {
  for (const p of PAGINAS) {
    const con = visible(HTML[p]).split('\n').filter((l) => l.includes(':'));
    assert.deepEqual(con, [], p);
    for (const [, texto] of HTML[p].matchAll(/(?:\balt|aria-label|name="description" content|<title>)="?([^"<]*)/g)) assert.ok(!texto.includes(':'), `${p}: ${texto}`);
  }
  // En la agenda, los textos que ve la persona viven en app.js.
  for (const [, texto] of APP.matchAll(/(?:text|placeholder|pregunta|'aria-label'): '([^']*)'/g)) assert.ok(!texto.includes(':'), texto);
});

test('sitio: el Buzón, el texto del pie y los nombres viejos ya no están en las páginas ni en la agenda', () => {
  const fuera = [/buz[oó]n/i, /contenido de este sitio es informativo/i, /compliance/i, /holding/i, /acompañ[^<]*integral/i, /agendar consulta/i, /siguiente paso/i, /api\/contact\b/];
  for (const [nombre, texto] of [...Object.entries(HTML), ['app.js', APP]]) for (const r of fuera) assert.ok(!r.test(texto), `${nombre}: ${r}`);
  // Regla 8 de DESIGN.md: un nombre para cada cosa.
  for (const p of PAGINAS) assert.doesNotMatch(visible(HTML[p]), /\b(una|la|tu|primera|agendar) consulta\b|\bcaso concreto\b|\bcanales\b/i, p);
  assert.match(HTML['index.html'], /Revisión de cumplimiento legal/);
  assert.match(HTML['servicios/corporativo.html'], /Control entre varias empresas y sucesión/);
});

test('sitio: la portada es la original de la firma, y la agenda vive en su propia sección (29-dic)', () => {
  const inicio = HTML['index.html'];
  const portada = inicio.slice(inicio.indexOf('<section class="portada"'), inicio.indexOf('<section class="seccion alta firma"'));
  assert.match(portada, /Firma jurídica boutique/);
  assert.match(visible(portada).replace(/\s+/g, ' '), /Estrategia jurídica con rigor, claridad y visión\./);
  assert.match(portada, /data-escultura="portada"/);
  assert.doesNotMatch(portada, /data-agenda/);
  assert.match(inicio.slice(inicio.indexOf('id="asesoria-virtual"')), /id="agenda" data-agenda/);
  assert.deepEqual([...inicio.matchAll(/<section[^>]*\bid="([^"]+)"/g)].map((m) => m[1]), ['inicio', 'firma', 'servicios', 'metodo', 'equipo', 'diferenciadores', 'asesoria-virtual']);
});

test('sitio: el inicio se mira más de lo que se lee, menos de 420 palabras (29-dic)', () => {
  // Sin la agenda ni el pie. Cuenta también las cinco fichas de áreas, de las que sólo se ve una.
  const inicio = HTML['index.html'];
  const texto = visible(inicio.slice(inicio.indexOf('<main'), inicio.indexOf('id="agenda" data-agenda')));
  const palabras = texto.split(/\s+/).filter((x) => /[\p{L}\d]/u.test(x)).length;
  assert.ok(palabras < 420, `${palabras} palabras`);
});

test('sitio: cada página tiene un solo h1, títulos sin punto final y nada encima que lo repita', () => {
  for (const p of PAGINAS) {
    assert.equal((HTML[p].match(/<h1\b/g) || []).length, 1, p);
    for (const [, t] of HTML[p].matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/g)) {
      const texto = t.replace(/<[^>]+>/g, '').trim();
      // El título de la portada es una frase completa y conserva su punto, como en el original.
      assert.ok(texto && (/^Estrategia jurídica/.test(texto) || !/[.;]$/.test(texto)), `${p}: «${texto}»`);
    }
    assert.ok(!/kicker|eyebrow|area-grupo/.test(HTML[p]), p);
    // El único rótulo es el de la portada.
    assert.equal((HTML[p].match(/portada-rotulo/g) || []).length, p === 'index.html' ? 1 : 0, p);
  }
});

test('sitio: todos los enlaces internos llevan a una página y a un ancla que existen', () => {
  let revisados = 0;
  for (const p of PAGINAS) {
    const ids = [...HTML[p].matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${p}: identificador repetido`);
    for (const [, href] of HTML[p].matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      if (/^(https?:|tel:|mailto:)/.test(href)) {
        if (href.startsWith('tel:')) assert.equal(href, 'tel:+525561490498', p);
        if (href.startsWith('mailto:')) assert.match(href, /^mailto:contacto@millabogados\.mx/, p);
        continue;
      }
      const url = new URL(href, `https://x/${p === 'index.html' ? '' : p.replace('.html', '')}`);
      const destino = p === '404.html' && href.startsWith('#') ? '404.html' : deBase(url.pathname);
      assert.ok(existsSync(new URL(destino, PUBLICO)), `${p} → ${href}`);
      if (url.hash) assert.ok(HTML[destino].includes(`id="${url.hash.slice(1)}"`), `${p} → ${href}: el ancla no existe`);
      const tema = url.searchParams.get('tema');
      if (tema) assert.ok(APP.includes(`'${tema}':`) || APP.includes(`${tema}:`), `${p}: tema desconocido ${tema}`);
      revisados++;
    }
  }
  assert.ok(revisados > 150, `sólo se revisaron ${revisados}`);
});

test('sitio: encabezado, menú y pie son los mismos en las once páginas', () => {
  const nombres = (html, desde, hasta) => [...html.slice(html.indexOf(desde), html.indexOf(hasta)).matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').trim());
  for (const p of PAGINAS) {
    assert.deepEqual(nombres(HTML[p], '<header', '</header>').filter(Boolean), ['Firma', 'Áreas de atención', 'Equipo', 'Diferenciadores', 'Contacto', 'Agendar asesoría'], p);
    assert.deepEqual(nombres(HTML[p], 'id="menu"', '<main').slice(0, 6), ['Asesoría virtual', 'Firma', 'Áreas de atención', 'Equipo', 'Diferenciadores', 'Contacto'], p);
    const pie = visible(HTML[p].slice(HTML[p].indexOf('<footer')));
    for (const t of ['Escríbenos', 'WhatsApp', 'Llamada', 'contacto@millabogados.mx', 'Aviso de Privacidad', 'Términos y Condiciones', 'Instagram', 'LinkedIn']) assert.ok(pie.includes(t), `${p}: falta ${t}`);
  }
});

test('sitio: los archivos llevan una sola versión, y las clases del HTML existen en la hoja de estilos', () => {
  const css = lee('assets/site.css');
  const versiones = new Set(PAGINAS.flatMap((p) => [...HTML[p].matchAll(/\?v=(\w+)/g)].map((m) => m[1])));
  assert.equal(versiones.size, 1, [...versiones].join(', '));
  const sinEstilo = new Set();
  for (const p of PAGINAS) for (const [, c] of HTML[p].matchAll(/\bclass="([^"]+)"/g)) for (const k of c.split(/\s+/)) if (!new RegExp(`\\.${k}(?![\\w-])`).test(css)) sinEstilo.add(`${p}: ${k}`);
  assert.deepEqual([...sinEstilo], []);
});

test('sitio: con movimiento reducido no queda ninguna transición', () => {
  // Una duración mínima para todo también anima el tamaño de letra al cargar, y a veces el texto se quedaba a medias.
  const css = lee('assets/site.css');
  const regla = css.slice(css.indexOf('@media (prefers-reduced-motion:reduce)'));
  assert.match(regla, /\*,:before,:after\{[^}]*transition:none!important/);
  assert.doesNotMatch(css, /transition-duration:[^;}]*!important/);
});

test('sitio: la escultura tiene su imagen fija en AVIF y en WebP, en los dos tamaños, y ninguna pesa de más', () => {
  const inicio = HTML['index.html'];
  const citadas = new Set(inicio.match(/\/media\/equilibrio-01-\d+\.(?:avif|webp)/g));
  assert.deepEqual([...citadas].sort(), ['/media/equilibrio-01-1280.avif', '/media/equilibrio-01-1280.webp', '/media/equilibrio-01-640.avif', '/media/equilibrio-01-640.webp']);
  for (const ruta of citadas) assert.ok(statSync(new URL(ruta.slice(1), PUBLICO)).size < 100_000, ruta);
});

// El dominio de las páginas y el de SITE_HOST cambian juntos: si no, el sitio anuncia un dominio que no abre.
test('dominio: canonical, vista previa, datos estructurados, robots y sitemap usan el SITE_HOST de wrangler.jsonc', () => {
  const raizSitio = new URL('../public/', import.meta.url);
  const lee = (f) => readFileSync(new URL(f, raizSitio), 'utf8');
  const host = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').match(/^\s*"SITE_HOST":\s*"([^"]+)"/m)[1];
  const base = `https://${host}`;
  const mapa = [...lee('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(mapa.length, 10);
  for (const loc of mapa) {
    assert.ok(loc.startsWith(`${base}/`), loc);
    const ruta = loc.slice(base.length + 1) || 'index';
    const html = lee(`${ruta}.html`);
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)[1], loc, `${ruta}: canonical`);
    assert.equal(html.match(/property="og:url" content="([^"]+)"/)[1], loc, `${ruta}: og:url`);
    for (const re of [/property="og:image" content="([^"]+)"/, /name="twitter:image" content="([^"]+)"/]) assert.equal(html.match(re)[1], `${base}/og-image.jpg`, ruta);
    assert.doesNotMatch(html, /<meta name="robots" content="[^"]*noindex/, ruta);
    // Ninguna dirección absoluta del despacho con otro dominio (el correo no lleva https).
    for (const [u, h] of html.matchAll(/https?:\/\/((?:www\.)?millabogados\.[a-z.]+)/g)) assert.equal(h, host, `${ruta}: ${u}`);
  }
  assert.match(lee('robots.txt'), new RegExp(`^Sitemap: ${base.replaceAll('.', '\\.')}/sitemap\\.xml$`, 'm'));
});

// La firma dejó de usar millabogados.com el 30-dic-2026; su dirección de hoy es millabogados.mx.
test('dominio: nada de lo publicado menciona millabogados.com', () => {
  const raizSitio = new URL('../public/', import.meta.url);
  for (const f of readdirSync(raizSitio, { recursive: true })) {
    if (/\.(?:html|js|css|txt|xml|json|webmanifest|svg)$/.test(f)) assert.doesNotMatch(readFileSync(new URL(f, raizSitio), 'utf8'), /millabogados\.com\b/, f);
  }
  for (const f of ['../src/worker.js', '../src/admin.js', '../src/constantes.js', '../wrangler.jsonc']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /@(?:[\w-]+\.)*millabogados\.com\b/, f);
});
