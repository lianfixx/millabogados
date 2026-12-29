// Sustituto del enlace ASSETS cuando los archivos de public/ viajan dentro del Worker (ver tools/nube/empaquetar.mjs).
// Responde igual que Workers Static Assets con la configuración de este sitio: direcciones sin .html
// («auto-trailing-slash»), página 404 propia, etiqueta de versión (ETag) y 304. tools/nube/comparar.mjs lo comprueba
// petición por petición contra el servicio real de Cloudflare en local.
export function crearEstaticos(archivos) {
  const respuesta = (metodo, archivo, estado, pide) => {
    const headers = new Headers({ 'cache-control': 'public, max-age=0, must-revalidate', etag: `"${archivo.etag}"` });
    if (archivo.tipo) headers.set('content-type', archivo.tipo);
    const iguales = estado === 200 && (pide || '').split(',').some((t) => t.trim().replace(/^W\//, '') === `"${archivo.etag}"`);
    if (iguales) { headers.delete('content-type'); return new Response(null, { status: 304, headers }); }
    return new Response(metodo === 'HEAD' ? null : archivo.datos, { status: estado, headers });
  };
  const existe = (ruta) => Object.hasOwn(archivos, ruta);
  // Devuelve { archivo } para servir o { a } para redirigir; null si no hay nada en esa dirección.
  const resolver = (ruta) => {
    if (ruta.endsWith('/index.html') || ruta.endsWith('/index')) {
      const base = ruta.replace(/index(\.html)?$/, '');
      if (existe(`${base}index.html`)) return { a: base };
      if (base !== '/' && existe(`${base.slice(0, -1)}.html`)) return { a: base.slice(0, -1) };
    }
    if (ruta.endsWith('.html')) {
      const limpia = ruta.slice(0, -5);
      if (existe(ruta)) return { a: limpia };
      if (existe(`${limpia}/index.html`)) return { a: `${limpia}/` };
      return null;
    }
    if (ruta.endsWith('/')) {
      if (existe(`${ruta}index.html`)) return { archivo: archivos[`${ruta}index.html`] };
      if (ruta !== '/' && existe(`${ruta.slice(0, -1)}.html`)) return { a: ruta.slice(0, -1) };
      return null;
    }
    if (existe(ruta)) return { archivo: archivos[ruta] };
    if (existe(`${ruta}.html`)) return { archivo: archivos[`${ruta}.html`] };
    if (existe(`${ruta}/index.html`)) return { a: `${ruta}/` };
    return null;
  };
  return {
    async fetch(entrada, init) {
      const request = new Request(entrada, init);
      const url = new URL(request.url);
      const partes = (texto, f) => texto.split('/').map((t) => { try { return f(t); } catch { return t; } }).join('/');
      const ruta = partes(url.pathname, decodeURIComponent).replace(/\/+/g, '/');
      let r = resolver(ruta); let estado = 200;
      if (!r && existe('/404.html')) { r = { archivo: archivos['/404.html'] }; estado = 404; }
      if (!r) return new Response(null, { status: 404 });
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
      // Una misma página tiene una sola dirección: la que resulta de decodificar y volver a codificar la ruta.
      const canonica = partes(r.a ?? ruta, encodeURIComponent);
      if (r.a || canonica !== url.pathname) return new Response(null, { status: 307, headers: { location: canonica + url.search } });
      return respuesta(request.method, r.archivo, estado, request.headers.get('if-none-match'));
    },
  };
}
