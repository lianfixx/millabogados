// Arranca el Worker en el motor real de Cloudflare (workerd, con `wrangler dev`) y hace unas peticiones de lectura.
// Las pruebas de tests/ corren en Node y no detectan un módulo que workerd rechaza. No usa la cuenta de Cloudflare ni
// datos reales: la D1 es local y temporal. Uso: node tools/arranque.mjs (forma parte de `npm run check`).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = path.join(raiz, 'node_modules/wrangler/bin/wrangler.js');
const datos = mkdtempSync(path.join(os.tmpdir(), 'milla-arranque-'));
const puertoLibre = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const puerto = await puertoLibre();

const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' };
delete env.CLOUDFLARE_API_TOKEN;
const hijo = spawn(process.execPath, [wrangler, 'dev', '--local', '--ip', '127.0.0.1', '--port', String(puerto),
  '--inspector-port', String(await puertoLibre()), '--persist-to', datos], { cwd: raiz, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
let salida = '';
for (const s of [hijo.stdout, hijo.stderr]) s.on('data', (d) => { salida += d; });
let cerrado = false;
hijo.on('exit', () => { cerrado = true; });
const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });

const pedir = (metodo, ruta) => new Promise((ok, mal) => {
  const r = http.request({ host: '127.0.0.1', port: puerto, path: ruta, method: metodo, timeout: 10000 }, (res) => {
    const partes = []; res.on('data', (d) => partes.push(d)); res.on('end', () => ok({ estado: res.statusCode, texto: Buffer.concat(partes).toString('utf8') }));
  });
  r.on('timeout', () => r.destroy(new Error('sin respuesta'))); r.on('error', mal); r.end();
});

let codigo = 0;
try {
  const limite = Date.now() + 60000;
  while (!/Ready on/.test(salida)) {
    if (cerrado || /runtime failed to start/i.test(salida)) throw new Error('el Worker no arranca');
    if (Date.now() > limite) throw new Error('el Worker no arrancó en 60 s');
    await espera(250);
  }
  for (const [metodo, ruta, esperado] of [['GET', '/', 200], ['HEAD', '/', 200], ['GET', '/aviso-de-privacidad', 200], ['GET', '/api/config', 200], ['GET', '/no-existe', 404]]) {
    const { estado, texto } = await pedir(metodo, ruta);
    if (estado !== esperado) throw new Error(`${metodo} ${ruta} respondió ${estado} y se esperaba ${esperado}`);
    if (metodo === 'HEAD' && texto) throw new Error(`HEAD ${ruta} trae cuerpo`);
  }
  // Fuera del dominio final, las etiquetas para compartir llevan la dirección que se está usando.
  const { texto } = await pedir('GET', '/servicios/fiscal');
  const og = texto.match(/<meta property="og:(?:url|image)" content="[^"]*"/g) || [];
  if (og.length !== 2 || !og.every((t) => t.includes(`content="http://127.0.0.1:${puerto}/`))) throw new Error(`etiquetas para compartir: ${og.join(' ')}`);
  console.log('Arranque en workerd: aprobado');
} catch (err) {
  codigo = 1;
  console.error(`Arranque en workerd: ${err.message}\n${salida.split('\n').filter((l) => /error|failed/i.test(l)).slice(0, 5).join('\n')}`);
} finally {
  // Termina sólo el grupo de procesos que abrió este script (wrangler y su workerd).
  if (!cerrado) { try { process.kill(-hijo.pid, 'SIGTERM'); } catch { /* ya terminó */ } }
  await espera(500);
  try { process.kill(-hijo.pid, 'SIGKILL'); } catch { /* ya terminó */ }
  rmSync(datos, { recursive: true, force: true });
}
process.exit(codigo);
