// Prepara el sitio para publicarlo con sus archivos dentro del Worker. Deja en .wrangler/nube/ una entrada que envuelve
// src/worker.js sin cambiarlo, los archivos de public/ y una configuración igual a wrangler.jsonc, salvo «assets».
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.ico': 'image/vnd.microsoft.icon', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

export function empaquetar() {
  const salida = path.join(raiz, '.wrangler/nube');
  rmSync(salida, { recursive: true, force: true });
  mkdirSync(path.join(salida, 'archivos'), { recursive: true });
  const config = JSON.parse(readFileSync(path.join(raiz, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  const { binding, directory, run_worker_first: primero, html_handling: html, not_found_handling: nada } = config.assets;
  // El sustituto sólo imita esta configuración; con otra hay que revisarlo antes de publicar.
  if (binding !== 'ASSETS' || primero !== true || html !== 'auto-trailing-slash' || nada !== '404-page') throw new Error('La configuración de «assets» cambió: revisa tools/nube/estaticos.js.');
  const publico = path.join(raiz, directory);
  const archivos = readdirSync(publico, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
    .map((d) => path.relative(publico, path.join(d.parentPath, d.name)).split(path.sep).join('/')).sort();
  const imports = []; const tabla = [];
  archivos.forEach((ruta, i) => {
    if (ruta.split('/').some((p) => p.startsWith('.') || p.startsWith('_'))) throw new Error(`Archivo que no se publica así: ${ruta}`);
    const tipo = TIPOS[path.extname(ruta)];
    if (!tipo) throw new Error(`Falta el tipo de ${ruta} en tools/nube/empaquetar.mjs.`);
    const origen = path.join(publico, ruta);
    copyFileSync(origen, path.join(salida, `archivos/${i}.bin`));
    imports.push(`import a${i} from './archivos/${i}.bin';`);
    tabla.push(`  ${JSON.stringify(`/${ruta}`)}: { datos: a${i}, tipo: ${JSON.stringify(tipo)}, etag: '${createHash('sha256').update(readFileSync(origen)).digest('hex').slice(0, 32)}' },`);
  });
  writeFileSync(path.join(salida, 'entrada.js'), `// Generado por tools/nube/empaquetar.mjs. No editar.
import sitio from '../../src/worker.js';
import { crearEstaticos } from '../../tools/nube/estaticos.js';
${imports.join('\n')}
const ASSETS = crearEstaticos({
${tabla.join('\n')}
});
const con = (env) => ({ ...env, ASSETS });
export default {
  fetch: (request, env, ctx) => sitio.fetch(request, con(env), ctx),
  scheduled: (controller, env, ctx) => sitio.scheduled(controller, con(env), ctx),
};
`);
  delete config.assets; delete config.$schema;
  config.main = 'entrada.js';
  config.rules = [{ type: 'Data', globs: ['**/*.bin'], fallthrough: false }];
  for (const b of config.d1_databases) b.migrations_dir = '../../migrations';
  const archivoConfig = path.join(salida, 'wrangler.json');
  writeFileSync(archivoConfig, `${JSON.stringify(config, null, 2)}\n`);
  return { archivoConfig, archivos };
}
