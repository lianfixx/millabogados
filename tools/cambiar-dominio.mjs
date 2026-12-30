// Cambia el dominio que anuncia el sitio, en un solo paso:  node tools/cambiar-dominio.mjs millabogados.com
// Toca SITE_HOST en wrangler.jsonc, las direcciones absolutas de public/ y la fecha del sitemap. No publica nada.
// El dominio del correo (socios@…) no cambia: sólo se reemplaza lo que lleva https://.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = new URL('../', import.meta.url);
const nuevo = (process.argv[2] || '').trim().toLowerCase();
if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(nuevo)) {
  console.error('Escribe el dominio sin https ni diagonales. Ejemplo: node tools/cambiar-dominio.mjs millabogados.com');
  process.exit(1);
}

const config = fileURLToPath(new URL('wrangler.jsonc', raiz));
const texto = readFileSync(config, 'utf8');
const linea = /^(\s*"SITE_HOST":\s*")([^"]+)(")/m;
const actual = texto.match(linea)?.[2];
if (!actual) { console.error('No encontré SITE_HOST en wrangler.jsonc.'); process.exit(1); }
if (actual === nuevo) { console.log(`El sitio ya anuncia ${nuevo}. No cambié nada.`); process.exit(0); }

// La fecha del sitemap es la de México, que es la que lee la firma.
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const publico = fileURLToPath(new URL('public/', raiz));
let archivos = 0, direcciones = 0;
for (const f of readdirSync(publico, { recursive: true })) {
  if (!/\.(?:html|txt|xml|webmanifest|json)$/.test(f)) continue;
  const antes = readFileSync(publico + f, 'utf8');
  const partes = antes.split(`https://${actual}`);
  if (partes.length === 1) continue;
  let despues = partes.join(`https://${nuevo}`);
  if (f === 'sitemap.xml') despues = despues.replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${hoy}</lastmod>`);
  writeFileSync(publico + f, despues);
  archivos += 1;
  direcciones += partes.length - 1;
}
writeFileSync(config, texto.replace(linea, `$1${nuevo}$3`));
console.log(`${actual} → ${nuevo}: SITE_HOST y ${direcciones} direcciones en ${archivos} archivos de public/.`);
console.log('Falta: npm test, npm run check, revisar que el widget de Turnstile acepte el dominio y publicar.');
