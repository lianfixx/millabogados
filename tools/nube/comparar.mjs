// Levanta en local el sitio normal (Workers Static Assets) y el empaquetado, y compara estado, encabezados y contenido
// de cada archivo y de direcciones poco comunes. No usa la cuenta de Cloudflare. Uso: node tools/nube/comparar.mjs
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { empaquetar, raiz } from './empaquetar.mjs';

const libre = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const { archivoConfig, archivos } = empaquetar();
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' };
delete env.CLOUDFLARE_API_TOKEN;
const abiertos = [];
async function levantar(config) {
  const datos = mkdtempSync(path.join(os.tmpdir(), 'milla-comparar-')); const puerto = await libre();
  const hijo = spawn(process.execPath, [path.join(raiz, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--local', '--config', config, '--ip', '127.0.0.1', '--port', String(puerto), '--inspector-port', String(await libre()), '--persist-to', datos], { cwd: raiz, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let salida = ''; for (const s of [hijo.stdout, hijo.stderr]) s.on('data', (d) => { salida += d; });
  abiertos.push({ hijo, datos });
  for (let i = 0; !/Ready on/.test(salida); i++) { if (i > 240 || hijo.exitCode !== null) throw new Error(`no arrancó ${config}\n${salida.slice(-800)}`); await espera(250); }
  return puerto;
}
const pedir = (puerto, metodo, ruta, headers = {}) => new Promise((ok, mal) => {
  const r = http.request({ host: '127.0.0.1', port: puerto, path: ruta, method: metodo, headers, timeout: 15000 }, (res) => {
    const p = []; res.on('data', (d) => p.push(d)); res.on('end', () => { let c = Buffer.concat(p);
      // El puerto local cambia de una copia a otra y sale en las redirecciones y en las etiquetas para compartir.
      if (/text\/html/.test(res.headers['content-type'] || '')) c = Buffer.from(c.toString('utf8').replaceAll(`127.0.0.1:${puerto}`, 'sitio'));
      if (res.headers.location) res.headers.location = res.headers.location.replace(`127.0.0.1:${puerto}`, 'sitio');
      ok({ estado: res.statusCode, headers: res.headers, bytes: c.length, huella: createHash('sha256').update(c).digest('hex') }); });
  });
  r.on('timeout', () => r.destroy(new Error('sin respuesta'))); r.on('error', mal); r.end();
});
let codigo = 0;
try {
  const [normal, nube] = await Promise.all([levantar(path.join(raiz, 'wrangler.jsonc')), levantar(archivoConfig)]);
  const rutas = archivos.flatMap((a) => [`/${a}`, ...(a.endsWith('.html') ? [`/${a.slice(0, -5)}`, `/${a.slice(0, -5)}/`] : [])]);
  rutas.push('/', '/index', '/?utm_source=x', '/servicios/fiscal.html?x=1&y=á', '/servicios/fiscal/?x=1', '/servicios', '/servicios/', '/servicios/index.html', '/no-existe', '/no-existe/', '/no-existe.html', '/no/existe.js',
    '/%C3%A1rea', '/servicios%2Ffiscal', '/%E0%A4%A', '//', '//servicios/fiscal', '/servicios//fiscal', '/..%2fwrangler.jsonc', '/ASSETS/APP.JS', '/assets/app.js?v=1', '/constructor', '/__proto__', '/hasOwnProperty', '/toString.html', '/_headers', '/.assetsignore', '/api/config', '/api/no-existe');
  const fuera = ['date', 'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'etag', 'cf-cache-status', 'vary'];
  const distintas = []; const estados = {}; let n = 0;
  const comparar = async (metodo, ruta) => {
    const [a, b] = await Promise.all([pedir(normal, metodo, ruta), pedir(nube, metodo, ruta)]); n++; estados[a.estado] = (estados[a.estado] || 0) + 1;
    const claves = [...new Set([...Object.keys(a.headers), ...Object.keys(b.headers)])].filter((k) => !fuera.includes(k));
    const dif = claves.filter((k) => String(a.headers[k]) !== String(b.headers[k])).map((k) => `${k}: ${a.headers[k]} ≠ ${b.headers[k]}`);
    if (a.estado !== b.estado) dif.unshift(`estado ${a.estado} ≠ ${b.estado}`);
    if (a.huella !== b.huella) dif.push(`contenido (${a.bytes} ≠ ${b.bytes} bytes)`);
    if (Boolean(a.headers.etag) !== Boolean(b.headers.etag)) dif.push(`etag: ${a.headers.etag} ≠ ${b.headers.etag}`);
    if (dif.length) distintas.push(`${metodo} ${ruta} → ${dif.join('; ')}`);
    // La misma versión no se descarga dos veces.
    if (metodo === 'GET' && a.estado === 200 && a.headers.etag && b.headers.etag) {
      const [c, d] = await Promise.all([pedir(normal, 'GET', ruta, { 'if-none-match': a.headers.etag }), pedir(nube, 'GET', ruta, { 'if-none-match': b.headers.etag })]); n++;
      if (c.estado !== d.estado || c.bytes !== d.bytes) distintas.push(`GET ${ruta} con la versión ya guardada → ${c.estado} (${c.bytes}) ≠ ${d.estado} (${d.bytes})`);
    }
  };
  for (let i = 0; i < rutas.length; i += 8) await Promise.all(rutas.slice(i, i + 8).map(async (r) => { await comparar('GET', r); await comparar('HEAD', r); }));
  for (const [m, r] of [['POST', '/'], ['POST', '/servicios/fiscal'], ['PUT', '/no-existe'], ['OPTIONS', '/'], ['DELETE', '/assets/app.js']]) await comparar(m, r);
  // Si todo respondiera lo mismo, la comparación no probaría nada.
  if (!(estados[200] > archivos.length && estados[301] > 5 && estados[404] > 5)) throw new Error(`la comparación no cubrió lo esperado: ${JSON.stringify(estados)}`);
  if (distintas.length) throw new Error(`${distintas.length} respuestas distintas de ${n}:\n${distintas.join('\n')}`);
  console.log(`Empaquetado igual al modo normal: ${n} peticiones, ${archivos.length} archivos, estados ${JSON.stringify(estados)}`);
} catch (err) { codigo = 1; console.error(err.message); } finally {
  // Termina sólo los procesos que abrió este script.
  for (const { hijo } of abiertos) { try { process.kill(-hijo.pid, 'SIGTERM'); } catch { /* ya terminó */ } }
  await espera(500);
  for (const { hijo, datos } of abiertos) { try { process.kill(-hijo.pid, 'SIGKILL'); } catch { /* ya terminó */ } rmSync(datos, { recursive: true, force: true }); }
}
process.exit(codigo);
