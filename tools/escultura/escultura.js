// «Equilibrio 01» en 3D, para la portada y Método de trabajo de MILLA ABOGADOS.
//
// Es la obra del dibujo original (cuadro de 720 × 760), no una versión parecida: cada vértice conserva su coordenada del
// dibujo y sólo se le da una profundidad. La cámara es fija, así que en reposo todo cae exactamente en su lugar, con los
// mismos tonos por cara. Al girar se ve el volumen: las piezas están cerradas por los lados y por detrás.
//
// `avance` va de 0 a 3 y cuenta el método: 0 separadas, 1 alineadas, 2 casi en su sitio, 3 en equilibrio (el original).
// Hay un solo lienzo: se muda de la portada a Método según cuál se vea. Sólo dibuja cuando se ve y cuando algo cambia.
//
// Se compila con `npm run build:escultura` → public/assets/escultura.js. No se edita el archivo compilado.
import {
  BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, NoBlending,
  PerspectiveCamera, PlaneGeometry, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';

const G = Math.PI / 180;
const limita = (v, a, b) => Math.max(a, Math.min(b, v));
const suave = (t) => t * t * (3 - 2 * t);
const mezcla = (a, b, t) => a + (b - a) * t;

// ---------- Cámara: 100 px del dibujo son una unidad. Mira desde arriba lo justo para que la base quede acostada ----------
const ANCHO = 720; const ALTO = 760;
const CAMPO = 20 * G;
const LEJOS = ALTO / 200 / Math.tan(CAMPO / 2);
const PICADA = 24 * G;
const cp = Math.cos(PICADA); const sp = Math.sin(PICADA);
// El origen del mundo es el centro de la cara de arriba de la base; «y» es la vertical.
const EJE = [345, 592];
const alMundo = (x, y, z) => new Vector3(x, y * cp + z * sp, z * cp - y * sp);
const OJO = alMundo((360 - EJE[0]) / 100, (EJE[1] - 380) / 100, LEJOS);
const rayo = (X, Y) => alMundo((X - 360) / 100, (380 - Y) / 100, -LEJOS);

// Un punto del dibujo llevado al espacio: por profundidad (hacia la cámara, positiva), por altura o sobre un plano.
const punto = (X, Y, w) => ({ X, Y, w });
const fondo = (X, Y, z) => punto(X, Y, rayo(X, Y).multiplyScalar((LEJOS - z) / LEJOS).add(OJO));
const altura = (X, Y, h) => { const r = rayo(X, Y); return punto(X, Y, r.multiplyScalar((h - OJO.y) / r.y).add(OJO)); };
const plano = (X, Y, a, b, c) => {
  const n = new Vector3().subVectors(b.w, a.w).cross(new Vector3().subVectors(c.w, a.w));
  const r = rayo(X, Y);
  return punto(X, Y, r.clone().multiplyScalar(n.dot(new Vector3().subVectors(a.w, OJO)) / n.dot(r)).add(OJO));
};
const prof = (p) => LEJOS * (1 - p.w.clone().sub(OJO).dot(rayo(360, 380)) / LEJOS ** 2);
const proyectar = (w) => { const r = w.clone().sub(OJO); const u = alMundo(0, 1, 0); const k = (LEJOS * 100) / r.dot(alMundo(0, 0, -1)); return [360 + r.x * k, 380 - r.dot(u) * k]; };

// ---------- Tonos: los mismos degradados del dibujo, evaluados en las coordenadas del dibujo ----------
const hex = (n) => [n >> 16, (n >> 8) & 255, n & 255];
const escala = (paradas) => { const p = paradas.map(([t, c]) => [t, hex(c)]); return (t) => {
  let i = 0; while (i < p.length - 2 && t > p[i + 1][0]) i++;
  const k = limita((t - p[i][0]) / (p[i + 1][0] - p[i][0]), 0, 1);
  return p[i][1].map((v, j) => mezcla(v, p[i + 1][1][j], k)); }; };
const caja = (rampa, eje, x0, y0, x1, y1) => { const r = escala(rampa); return (X, Y) => {
  const u = (X - x0) / (x1 - x0); const v = (Y - y0) / (y1 - y0);
  return r(eje === 'x' ? u : eje === 'y' ? v : (u + v) / 2); }; };
const velo = (tono, color, a) => { const c = hex(color); return (X, Y) => tono(X, Y).map((v, i) => mezcla(v, c[i], a)); };
const PIEDRA = [[0, 0xfffdf7], [0.5, 0xe9e0d0], [1, 0xc9bcaa]];
const PIEDRA_CANTO = [[0, 0xb8aa98], [1, 0xe5dac8]];
const ORO = [[0, 0xf5d889], [0.34, 0xc5942e], [0.72, 0xe6bd5d], [1, 0x8d5d16]];
const ORO_CANTO = [[0, 0x855413], [0.45, 0xf3d584], [1, 0xa56d1a]];

// ---------- Las cinco piezas ----------
// `caras`: lo que se ve de frente. `orilla`: la silueta, desde la que se cierran los lados y el respaldo hacia atrás.
function obra() {
  const piezas = [];

  // Base: losa acostada, con un canto rebajado a la izquierda y el frente metido hacia abajo.
  const b = {
    a: altura(74, 570, -0.15), b: altura(104, 565, 0), c: altura(510, 496, 0), d: altura(602, 626.2, 0), e: altura(160, 670, 0),
    f: altura(170, 642, 0), g: altura(610, 652, -0.34), h: altura(172, 696, -0.34),
  };
  const losa = caja(PIEDRA, 'd', 74, 496, 624, 670);
  piezas.push({
    id: 'base', material: 'piedra', v: b, orilla: 'eabcdgh', grueso: (p) => altura(p.X, p.Y, -0.342),
    caras: [
      { v: 'fbcde', tono: losa, filos: [['d', 'e', 0.5], ['f', 'b', 0.42], ['b', 'c', 0.22]], sombra: true },
      { v: 'afb', tono: caja(PIEDRA_CANTO, 'x', 74, 568, 170, 670), filos: [['a', 'b', 0], ['f', 'b', 0.3]], liso: 'aef' },
      { v: 'aef', tono: caja(PIEDRA_CANTO, 'x', 74, 568, 170, 670), filos: [['a', 'e', 0.2]] },
      { v: 'edgh', tono: caja([[0, 0xc5b8a9], [0.4, 0xc1b4a5], [1, 0xbcae9d]], 'x', 160, 624, 624, 696), filos: [['d', 'e', 0.35]] },
    ],
  });

  // Laja trasera: de pie detrás de la base, con el remate doblado que vuela hacia la derecha.
  const l = {};
  l.a = fondo(112, 576, prof(altura(112, 563.7, 0)) - 0.24);
  l.d = fondo(214, 584, prof(altura(214, 546.3, 0)) - 0.24);
  l.e = fondo(300, 164, prof(l.d) + 1.42);
  l.b = plano(274, 112, l.a, l.d, l.e);
  l.c = fondo(350, 82, prof(l.e) - 0.86);
  l.f = plano(366, 116, l.b, l.e, l.c);
  l.g = plano(334.9, 137.7, l.d, l.e, l.c);
  const laja = caja(PIEDRA, 'd', 112, 82, 350, 584);
  piezas.push({
    id: 'laja', material: 'piedra', v: l, orilla: 'gdabcf', vuelo: 'fg', grueso: (p) => fondo(p.X, p.Y, prof(p) - 0.42),
    caras: [
      { v: 'abed', tono: velo(laja, 0xd6cab9, 0.72), filos: [['e', 'd', 0.42], ['b', 'e', 0.35], ['a', 'b', 0.3]], sombra: true },
      { v: 'deg', tono: laja, filos: [['e', 'd', 0.3]], sombra: true },
      { v: 'bcfe', tono: caja(PIEDRA_CANTO, 'x', 274, 82, 366, 164), filos: [['b', 'e', 0.35], ['e', 'f', 0.5]] },
      { v: 'egf', tono: () => [168, 154, 134], filos: [], canto: true },
    ],
  });

  // Hoja izquierda: el frente largo, el corte oscuro de arriba y el pie que agarra la luz.
  const o = {};
  o.a = altura(205, 640, 0.02); o.d = altura(258, 650, 0.02);
  o.i = altura(220, 618, 0.3); o.j = altura(270, 632, 0.27);
  o.m = fondo(361, 206, prof(o.i) + 0.72);
  const enHoja = (X, Y) => plano(X, Y, o.i, o.j, o.m);
  o.n = enHoja(407, 268); o.p = enHoja(212.8, 618); o.q = enHoja(358.7, 206); o.r = enHoja(265.6, 630.8); o.s = enHoja(408.8, 268);
  o.b = fondo(370, 174, prof(o.m) - 0.42);
  o.c = plano(421, 237, o.m, o.n, o.b);
  const hoja = caja(ORO, 'd', 205, 174, 421, 650);
  // El filo de luz del dibujo corre apenas adentro del borde.
  const luz = [{ X: 371, Y: 178 }, { X: 209, Y: 637 }, 0.52, 1.6];
  piezas.push({
    id: 'oro-izquierdo', material: 'oro', v: o, orilla: 'rjdapqbcs', pie: 'rj', grueso: (p) => fondo(p.X, p.Y, prof(p) - 0.36), veta: [165, -466],
    caras: [
      { v: 'mnsripq', tono: hoja, filos: [luz, ['p', 'q', 0.2], ['m', 'n', 0.4]], sombra: true },
      { v: 'aip', tono: hoja, filos: [luz, ['a', 'p', 0.2]] },
      { v: 'mqb', tono: hoja, filos: [luz, ['q', 'b', 0.2]] },
      { v: 'ncs', tono: hoja, filos: [] },
      { v: 'mbcn', tono: velo(hoja, 0x8c5d19, 0.82), filos: [['m', 'n', 0.3]], sombra: true },
      { v: 'aijd', tono: caja(ORO_CANTO, 'y', 205, 618, 270, 650), filos: [['i', 'j', 0.35]] },
    ],
  });

  // Hoja derecha: cruza por delante, con un pliegue muy leve en su diagonal y el canto a la derecha. Sin sombra de la aguja,
  // como en el dibujo: tan pegada, sólo dejaba rayitas en el metal.
  const d = {};
  d.d = altura(554, 626, 0.08);
  d.c = altura(611, 652, -0.14);
  d.b = fondo(476, 148, prof(d.c) + 1.5);
  d.a = fondo(379, 236, prof(d.c) + 1.36);
  d.e = fondo(496, 170, prof(d.b) - 0.4);
  d.f = plano(626, 638, d.b, d.c, d.e);
  const ancha = caja(ORO, 'd', 379, 148, 611, 652);
  // El brillo del pliegue, como en el dibujo.
  const brillo = (X, Y) => { const c = ancha(X, Y); const r = Math.hypot((X - 379) / 232 - 0.45, (Y - 236) / 416 - 0.25) / 0.7; const a = 0.56 * 0.9 * limita(1 - r / 0.35, 0, 1); return [mezcla(c[0], 255, a), mezcla(c[1], 250, a), mezcla(c[2], 226, a)]; };
  piezas.push({
    id: 'oro-derecho', material: 'oro', v: d, orilla: 'abefcd', grueso: (p) => fondo(p.X, p.Y, prof(p) - 0.36), veta: [135, 504],
    caras: [
      { v: 'abc', tono: ancha, filos: [['b', 'c', 0.72], ['a', 'b', 0.3]] },
      { v: 'acd', tono: brillo, filos: [['a', 'd', 0.22]] },
      { v: 'befc', tono: caja(ORO_CANTO, 'y', 476, 148, 626, 652), filos: [['b', 'c', 0.6]] },
    ],
  });

  // Aguja de piedra: apoyada en la hoja derecha, un paso por delante.
  const a = {};
  a.d = plano(534, 542, d.a, d.c, d.d); a.d = fondo(534, 542, prof(a.d) + 0.1);
  a.a = fondo(527, 166, prof(a.d) + 1.02);
  a.c = fondo(581, 482, prof(a.d) + 0.13);
  a.b = plano(588, 112, a.d, a.a, a.c);
  a.e = fondo(600, 154, prof(a.b) - 0.34);
  a.f = plano(592, 468, a.b, a.c, a.e);
  piezas.push({
    id: 'aguja', material: 'piedra', v: a, orilla: 'abefcd', grueso: (p) => fondo(p.X, p.Y, prof(p) - 0.3),
    caras: [
      { v: 'abcd', tono: caja(PIEDRA, 'd', 527, 112, 588, 542), filos: [['b', 'c', 0.5], ['a', 'b', 0.35], ['c', 'd', 0.3]] },
      { v: 'befc', tono: caja(PIEDRA_CANTO, 'x', 581, 112, 600, 482), filos: [['b', 'c', 0.3]] },
    ],
  });
  return piezas;
}

// ---------- Etapas: desplazamiento en px del dibujo (derecha, abajo) y hacia la cámara, y giro (x, y, z) sobre su centro ----------
const FINAL = [0, 0, 0, 0, 0, 0];
const ETAPAS = {
  base: [[2, 40, 0, 2 * G, 6 * G, -1.5 * G], [0, 24, 0, 0, 2 * G, 0], [0, 8, 0, 0, 0, 0], FINAL],
  laja: [[-42, -26, -0.5, 1 * G, 7 * G, 5 * G], [-26, -15, -0.3, 0, 2 * G, 0], [-9, -5, -0.1, 0, 0, 0], FINAL],
  'oro-izquierdo': [[-14, 4, 0.9, 1 * G, -6 * G, 5 * G], [-7, 2, 0.5, 0, -2 * G, 0], [-3, 0, 0.15, 0, 0, 0], FINAL],
  'oro-derecho': [[20, -16, 1.5, -1 * G, -8 * G, -5 * G], [13, -9, 0.9, 0, -3 * G, 0], [5, -3, 0.3, 0, 0, 0], FINAL],
  aguja: [[56, -26, 2.0, 0, -9 * G, 4 * G], [36, -16, 1.3, 0, -3 * G, 0], [15, -6, 0.5, 0, 0, 0], FINAL],
};

// ---------- Mallas ----------
// Distancia (con signo) a una arista. Más allá de sus extremos no hay filo.
const filoDe = (p, q, k = 1, dentro = null) => { const x = q.X - p.X; const y = q.Y - p.Y; const n = Math.hypot(x, y); return (X, Y) => {
  const t = ((X - p.X) * x + (Y - p.Y) * y) / (n * n);
  const d = ((X - p.X) * y - (Y - p.Y) * x) / n;
  return t < -0.02 || t > 1.02 ? ((dentro === null ? d : dentro) < 0 ? -99 : 99) : d * k; }; };
const areaDe = (ps) => ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p.X * q.Y - q.X * p.Y; }, 0);
function normalDe(ps) {
  const n = new Vector3();
  ps.forEach((p, i) => { const q = ps[(i + 1) % ps.length].w; n.x += (p.w.y - q.y) * (p.w.z + q.z); n.y += (p.w.z - q.z) * (p.w.x + q.x); n.z += (p.w.x - q.x) * (p.w.y + q.y); });
  return n.normalize();
}

// Cada cara se divide en triángulos pequeños: así el degradado del dibujo y las sombras se guardan en los vértices. Todas las
// aristas de una pieza se parten en el mismo número de tramos: si no, entre dos caras vecinas quedarían rendijas.
const TRAMOS = 22;
// Un punto de una arista, calculado siempre en el mismo sentido: las dos caras que la comparten obtienen exactamente el mismo.
const enArista = (p, q, k, m) => (p.X < q.X || (p.X === q.X && p.Y < q.Y) ? new Vector3().lerpVectors(p.w, q.w, k / m) : new Vector3().lerpVectors(q.w, p.w, (m - k) / m));
function malla(pieza, oscurece) {
  const pos = []; const nor = []; const col = []; const som = []; const fil = []; const fue = []; const uv = []; const idx = [];
  const veta = pieza.veta ? new Vector2(...pieza.veta).normalize() : null;
  const lista = (s) => [...s].map((k) => pieza.v[k]);
  const vertice = (w, n, X, Y, { tono, filos = [], sombra }, f) => {
    pos.push(w.x, w.y, w.z); nor.push(n.x, n.y, n.z);
    col.push(...tono(X, Y).map((v) => v / 255));
    som.push(sombra ? oscurece(w, n, pieza.id) : 0);
    for (let e = 0; e < 4; e++) { fil.push(f[e] ? f[e](X, Y) : 99); fue.push(filos[e]?.[2] || 0); }
    if (veta) uv.push((X * veta.y - Y * veta.x) / 128, (X * veta.x + Y * veta.y) / 5200); else uv.push(X / 128, Y / 128);
  };
  const poner = (ps, n, cara, m) => {
    const medio = [ps.reduce((s, p) => s + p.X, 0) / ps.length, ps.reduce((s, p) => s + p.Y, 0) / ps.length];
    const f = (cara.filos || []).map(([i, j, , k]) => (pieza.v[i] ? filoDe(pieza.v[i], pieza.v[j], 1, filoDe(pieza.v[i], pieza.v[j])(...medio)) : filoDe(i, j, k)));
    for (let t = 1; t < ps.length - 1; t++) {
      const [A, B, C] = [ps[0], ps[t], ps[t + 1]];
      const base = pos.length / 3;
      for (let i = 0; i <= m; i++) for (let j = 0; j <= i; j++) {
        const kb = (i - j) / m; const kc = j / m; const ka = 1 - i / m;
        const w = j === 0 ? enArista(A, B, i, m) : j === i ? enArista(A, C, i, m) : i === m ? enArista(B, C, j, m)
          : new Vector3().addScaledVector(A.w, ka).addScaledVector(B.w, kb).addScaledVector(C.w, kc);
        vertice(w, n, A.X * ka + B.X * kb + C.X * kc, A.Y * ka + B.Y * kb + C.Y * kc, cara, f);
        if (i < m) { const q = base + (i * (i + 1)) / 2 + j; const r = q + i + 1; idx.push(q, r, r + 1); if (j < i) idx.push(q, r + 1, q + 1); }
      }
    }
  };
  // De frente, con el dibujo visto en el sentido de la cámara (en pantalla «y» crece hacia abajo).
  for (const cara of pieza.caras) {
    let ps = lista(cara.v);
    if (!cara.canto && areaDe(ps) > 0) ps = [ps[0], ...ps.slice(1).reverse()];
    poner(ps, normalDe(cara.liso ? lista(cara.liso) : ps).multiplyScalar(cara.liso && areaDe(lista(cara.liso)) > 0 ? -1 : 1), cara, TRAMOS);
  }
  // Lados y respaldo: van hacia atrás sobre la misma línea de la mirada, apenas metidos; en reposo no se ven.
  let orilla = lista(pieza.orilla);
  if (areaDe(orilla) > 0) orilla = [orilla[0], ...orilla.slice(1).reverse()];
  const cx = orilla.reduce((s, p) => s + p.X, 0) / orilla.length; const cy = orilla.reduce((s, p) => s + p.Y, 0) / orilla.length;
  const vuelo = lista(pieza.vuelo || ''); const pie = lista(pieza.pie || '');
  const atras = orilla.map((p) => {
    // La parte que vuela se mete hacia arriba, bajo su propia cara; el doblez del pie, hacia abajo a la izquierda; lo demás,
    // hacia el centro de la pieza.
    const [x, y] = vuelo.includes(p) ? [p.X - 4, p.Y - 10] : pie.includes(p) ? [p.X - 10, p.Y + 4] : [cx, cy];
    const k = (pie.includes(p) ? 3.4 : 1.6) / Math.hypot(x - p.X, y - p.Y);
    return pieza.grueso(punto(p.X + (x - p.X) * k, p.Y + (y - p.Y) * k, p.w)); });
  const oro = pieza.material === 'oro';
  const y0 = Math.min(...orilla.map((p) => p.Y)); const y1 = Math.max(...orilla.map((p) => p.Y));
  const lado = { tono: oro ? caja([[0, 0x7a4d11], [0.5, 0xb98130], [1, 0x7f5113]], 'y', 0, y0, 1, y1) : caja([[0, 0xc6b9a7], [1, 0xa99b88]], 'y', 0, y0, 1, y1) };
  orilla.forEach((p, i) => {
    const j = (i + 1) % orilla.length;
    const ps = [orilla[j], p, atras[i], atras[j]];
    const n = normalDe(ps);
    if (n.lengthSq() < 0.5) return;
    const base = pos.length / 3;
    for (let k = 0; k <= TRAMOS; k++) {
      const t = k / TRAMOS; const X = mezcla(ps[0].X, ps[1].X, t); const Y = mezcla(ps[0].Y, ps[1].Y, t);
      vertice(enArista(ps[0], ps[1], k, TRAMOS), n, X, Y, lado, []);
      vertice(enArista(ps[3], ps[2], k, TRAMOS), n, X, Y, lado, []);
      if (k) { const q = base + k * 2; idx.push(q - 2, q, q + 1, q - 2, q + 1, q - 1); }
    }
  });
  // El respaldo se reparte desde el primer punto de `orilla`, el que está metido: así ningún triángulo sale de la silueta.
  const tapa = [atras[0], ...atras.slice(1).reverse()];
  tapa.slice(1, -1).forEach((p, i) => {
    const t = [tapa[0], p, tapa[i + 2]];
    // Sin astillas: un triángulo casi sin área calcula mal su profundidad y se asomaría por el frente.
    if (areaDe(t) > 2400) poner(t, normalDe(t), lado, 1);
  });

  const geo = new BufferGeometry();
  const dato = (nombre, lote, n) => geo.setAttribute(nombre, new BufferAttribute(new Float32Array(lote), n));
  dato('position', pos, 3); dato('normal', nor, 3); dato('aTono', col, 3); dato('aSombra', som, 1); dato('aFilo', fil, 4); dato('aFuerza', fue, 4); dato('uv', uv, 2);
  geo.setIndex(idx);
  const centro = orilla.reduce((s, p) => s.add(p.w), new Vector3()).divideScalar(orilla.length);
  geo.translate(-centro.x, -centro.y, -centro.z);
  return { geo, centro };
}

// Sombra propia de la obra: cuánta luz le tapan a cada punto las demás piezas (una luz ancha arriba a la izquierda y el
// contacto donde se apoyan). Se calcula una vez, al crear la escultura.
const SOL = new Vector3(-0.5, 0.78, 0.5).normalize();
function sombreador(piezas) {
  const tri = {};
  for (const p of piezas) tri[p.id] = p.caras.flatMap((c) => { const v = [...c.v].map((k) => p.v[k].w); return v.slice(1, -1).map((q, i) => [v[0], new Vector3().subVectors(q, v[0]), new Vector3().subVectors(v[i + 2], v[0])]); });
  const aureo = Math.PI * (3 - Math.sqrt(5));
  const lado = new Vector3(0, 0, 1).cross(SOL).normalize(); const alto = new Vector3().crossVectors(SOL, lado);
  const sol = Array.from({ length: 28 }, (_, i) => { const r = 0.34 * Math.sqrt((i + 0.5) / 28); return SOL.clone().addScaledVector(lado, r * Math.cos(i * aureo)).addScaledVector(alto, r * Math.sin(i * aureo)).normalize(); });
  const domo = Array.from({ length: 24 }, (_, i) => { const y = 1 - (i + 0.5) / 12; const r = Math.sqrt(1 - y * y); return new Vector3(r * Math.cos(i * aureo), y, r * Math.sin(i * aureo)); });
  const h = new Vector3(); const s = new Vector3(); const q = new Vector3();
  const toca = (o, dir, ts) => { let cerca = Infinity; for (const [a, e1, e2] of ts) {
    h.crossVectors(dir, e2); const det = e1.dot(h); if (Math.abs(det) < 1e-7) continue;
    s.subVectors(o, a); const u = s.dot(h) / det; if (u < 0 || u > 1) continue;
    q.crossVectors(s, e1); const v = dir.dot(q) / det; if (v < 0 || u + v > 1) continue;
    const t = e2.dot(q) / det; if (t > 0.004 && t < cerca) cerca = t; } return cerca; };
  const quien = { base: ['oro-izquierdo', 'oro-derecho', 'laja'], laja: ['base', 'oro-izquierdo'], 'oro-izquierdo': ['oro-derecho', 'base'] };
  const en = (w, n, id) => {
    const o = w.clone().addScaledVector(n, 0.05);
    const ts = quien[id].flatMap((k) => tri[k]);
    let a = 0; let b = 0; let m = 0;
    if (SOL.dot(n) > 0) for (const d of sol) { const t = toca(o, d, ts); if (t < 9) a += 1 - t / 14; }
    for (const d of domo) { const c = d.dot(n); if (c <= 0.12) continue; m += c; const t = toca(o, d, ts); if (t < 1.1) b += c * (1 - t / 1.1); }
    return 0.28 * (a / sol.length) + 0.4 * (b / m);
  };
  // En la base se promedia alrededor de cada punto: el contacto de los pies queda suave.
  const vecinos = [[0.1, 0.05], [-0.05, 0.1], [-0.1, -0.05], [0.05, -0.1]].map(([x, z]) => new Vector3(x, 0, z));
  return (w, n, id) => (id === 'base' ? vecinos.reduce((t, d) => t + en(w.clone().add(d), n, id) / 4, 0) : en(w, n, id));
}

// ---------- Texturas hechas aquí mismo: ninguna imagen que descargar ----------
function textura(datos, w, h, repite) {
  const t = new DataTexture(datos, w, h, RedFormat);
  t.magFilter = LinearFilter;
  t.minFilter = repite ? LinearMipmapLinearFilter : LinearFilter;
  t.generateMipmaps = repite;
  if (repite) { t.wrapS = RepeatWrapping; t.wrapT = RepeatWrapping; t.anisotropy = 4; }
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
// Grano: poro finísimo para la piedra y cepillado para el metal.
function grano() {
  let semilla = 23;
  const n = 256;
  const d = new Uint8Array(n * n);
  for (let i = 0; i < d.length; i++) { semilla = (semilla * 16807) % 2147483647; d[i] = 255 * (semilla / 2147483647); }
  return textura(d, n, n, true);
}
// Sombra difusa de cada pieza sobre el papel: su silueta, desenfocada (la misma del dibujo: 22 px).
const PX = 8; const SW = ANCHO / PX; const SH = (ALTO + 40) / PX;
function difusa(orilla) {
  let a = new Float32Array(SW * SH);
  const dentro = (x, y) => { let r = false; for (let i = 0, j = orilla.length - 1; i < orilla.length; j = i++) { const p = orilla[i]; const q = orilla[j]; if (p.Y > y !== q.Y > y && x < ((q.X - p.X) * (y - p.Y)) / (q.Y - p.Y) + p.X) r = !r; } return r; };
  for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) { let s = 0; for (const [u, v] of [[0.2, 0.3], [0.7, 0.2], [0.3, 0.8], [0.8, 0.7]]) if (dentro((i + u) * PX, (j + v) * PX)) s += 0.25; a[j * SW + i] = s; }
  const k = []; const sg = 21 / PX; for (let i = -8; i <= 8; i++) k.push(Math.exp(-(i * i) / (2 * sg * sg)));
  const t = k.reduce((x, y) => x + y, 0);
  for (const [dx, dy] of [[1, 0], [0, 1]]) { const b = new Float32Array(a.length);
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) { let s = 0; for (let e = -8; e <= 8; e++) { const x = i + e * dx; const y = j + e * dy; if (x >= 0 && y >= 0 && x < SW && y < SH) s += a[y * SW + x] * k[e + 8]; } b[j * SW + i] = s / t; } a = b; }
  return textura(Uint8Array.from(a, (v) => v * 255 + 0.5), SW, SH, false);
}

// ---------- Materiales ----------
// Los colores del dibujo son la obra vista en reposo. La luz del estudio se calcula como razón entre lo que refleja la cara
// ahora y lo que refleja en reposo: quieta es idéntica al original y al girar el brillo corre por el metal.
const LUZ = /* glsl */`
  float lobulo(vec3 r, vec3 d, float k) { return exp(k * (dot(r, d) - 1.0)); }
  float estudio(vec3 r) {
    return 0.62 + 1.25 * lobulo(r, normalize(vec3(-0.76, 0.26, 0.6)), 7.0) + 0.95 * lobulo(r, normalize(vec3(0.72, 0.18, 0.67)), 12.0)
      + 0.6 * lobulo(r, normalize(vec3(-0.05, 0.96, 0.28)), 6.0) - 0.22 * lobulo(r, normalize(vec3(0.12, -0.35, 0.93)), 9.0);
  }
  float dia(vec3 n) { return 0.5 + 0.5 * pow(0.5 + 0.5 * dot(n, vec3(-0.475, 0.741, 0.475)), 1.6) + 0.12 * max(0.0, dot(n, vec3(0.7, 0.2, 0.68))); }`;
const VERTICE = /* glsl */`
  attribute vec3 aTono; attribute float aSombra; attribute vec4 aFilo; attribute vec4 aFuerza;
  uniform vec3 centro;
  varying vec3 vTono; varying float vSombra; varying vec4 vFilo; varying vec4 vFuerza; varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vN0; varying vec3 vP0;
  void main() {
    vTono = aTono; vSombra = aSombra; vFilo = aFilo; vFuerza = aFuerza; vUv = uv;
    vec4 p = modelMatrix * vec4(position, 1.0);
    vP = p.xyz; vN = mat3(modelMatrix) * normal; vP0 = position + centro; vN0 = normal;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;
const FRAGMENTO = /* glsl */`
  uniform sampler2D grano; uniform float asiento; uniform float metal; uniform float ruido;
  varying vec3 vTono; varying float vSombra; varying vec4 vFilo; varying vec4 vFuerza; varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vN0; varying vec3 vP0;
  ${LUZ}
  void main() {
    vec3 n = normalize(vN); vec3 n0 = normalize(vN0);
    vec3 v = normalize(cameraPosition - vP); vec3 v0 = normalize(cameraPosition - vP0);
    float g = texture2D(grano, vUv).r - 0.5;
    vec3 c = pow(vTono, vec3(2.2));
    float razon; vec3 luz;
    if (metal > 0.5) {
      // Oro satinado: cepillado muy tenue a lo largo de la hoja.
      float ancho = texture2D(grano, vUv * vec2(0.21, 0.5) + 0.37).r - 0.5;
      vec3 r = reflect(-v, normalize(n + vec3(0.03, 0.012, 0.0) * g)); vec3 r0 = reflect(-v0, n0);
      razon = max(estudio(r) / estudio(r0), 0.7);
      // Lo que gana de brillo se frena poco a poco: sigue siendo oro satinado, nunca amarillo limón.
      if (razon > 1.0) razon = 1.0 + 0.3 * (1.0 - exp((1.0 - razon) / 0.3));
      c *= 1.0 + 0.05 * g + 0.04 * ancho;
      // Al perder luz va hacia el bronce y al ganarla, hacia el marfil; nunca hacia el verde.
      c *= pow(vec3(razon), vec3(0.9, razon > 1.0 ? 1.06 : 1.12, 1.35));
      luz = vec3(1.0, 0.94, 0.70);
    } else {
      razon = clamp(dia(n) / dia(n0), 0.7, 1.3); razon = pow(razon, 1.5); c *= razon;
      float nube = texture2D(grano, vUv * 0.045).r - 0.5;
      c *= 1.0 + 0.055 * g + 0.02 * nube;
      luz = vec3(1.0, 0.985, 0.94);
    }
    // Sombra cálida, nunca gris.
    float s = clamp(vSombra * asiento, 0.0, 1.0);
    c *= mix(vec3(1.0), metal > 0.5 ? vec3(0.42, 0.33, 0.22) : vec3(0.52, 0.45, 0.37), s);
    c = pow(max(c, 0.0), vec3(1.0 / 2.2));
    // Filo de luz: un bisel mínimo en las aristas.
    vec4 aa = fwidth(vFilo) * 0.75; float w = metal > 0.5 ? 1.35 : 0.9;
    vec4 f = (1.0 - smoothstep(vec4(w) - aa, vec4(w) + aa, abs(vFilo))) * vFuerza;
    float filo = max(max(f.x, f.y), max(f.z, f.w)) * (1.0 - 0.6 * s);
    c = mix(c, luz, clamp(filo * mix(1.0, razon, 0.8), 0.0, 0.95));
    // Tope suave del metal: los tres canales bajan juntos, así que el tono no cambia y nada llega a quemarse.
    if (metal > 0.5 && c.r > 0.965) c *= (0.965 + 0.02 * (1.0 - exp((0.965 - c.r) / 0.02))) / c.r;
    // Una pizca de ruido evita escalones en los degradados.
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0 * ruido;
    gl_FragColor = vec4(c, 1.0);
  }`;
// El papel: la sombra de las cinco piezas fundida en una sola, como en el dibujo, y la del suelo bajo la base.
const PAPEL_V = 'varying vec2 vN; void main() { vN = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const PAPEL_F = /* glsl */`
  uniform sampler2D mapa[5]; uniform vec4 mueve[5]; uniform vec2 giro[5]; uniform vec2 cuadro; uniform vec2 fuerza; uniform vec2 suelo; uniform float ruido;
  varying vec2 vN;
  float una(sampler2D m, vec2 q, vec4 mu, vec2 g) {
    vec2 e = q - mu.zw - mu.xy;
    return texture2D(m, (vec2(e.x * g.x + e.y * g.y, e.y * g.x - e.x * g.y) + mu.zw) / vec2(${ANCHO}.0, ${ALTO + 40}.0)).r;
  }
  void main() {
    vec2 q = vec2(360.0, 380.0) + vN * vec2(1.0, -1.0) * cuadro;
    float libre = 1.0;
    ${[0, 1, 2, 3, 4].map((i) => `libre *= 1.0 - una(mapa[${i}], q, mueve[${i}], giro[${i}]);`).join(' ')}
    float a = (1.0 - libre) * fuerza.x;
    vec2 k = (q - suelo) / vec2(285.0, 74.0); float b = fuerza.y * exp(-2.1 * pow(dot(k, k), 1.35));
    vec3 c = vec3(0.353, 0.271, 0.173) * a + vec3(0.24, 0.18, 0.11) * b * (1.0 - a); a += b * (1.0 - a);
    // Se desvanece antes de la orilla del lienzo: nunca se ve cortada.
    vec2 o = smoothstep(vec2(0.0), vec2(0.1, 0.075), 1.0 - abs(vN)); float m = o.x * o.y;
    float d = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0 * step(0.004, a * m) * ruido;
    gl_FragColor = vec4(c * m, a * m + d);
  }`;

export function crearEscultura({ alPerder } = {}) {
  const lienzo = document.createElement('canvas');
  lienzo.className = 'escultura-lienzo';
  lienzo.setAttribute('aria-hidden', 'true');
  const renderer = new WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true, powerPreference: 'low-power' });
  // Los sombreadores ya entregan el color final.
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const escena = new Scene();
  const camara = new PerspectiveCamera(CAMPO / G, ANCHO / ALTO, 4, 60);
  camara.position.copy(OJO);
  camara.rotation.x = -PICADA;
  camara.updateMatrixWorld();

  const raiz = new Group();
  escena.add(raiz);
  const forma = obra();
  const oscurece = sombreador(forma);
  const poro = grano();
  const ruido = { value: 1 };
  const sombra = { mapa: { value: [] }, mueve: { value: [] }, giro: { value: [] }, cuadro: { value: new Vector2(360, 380) }, fuerza: { value: new Vector2() }, suelo: { value: new Vector2() }, ruido };
  const piezas = forma.map((p) => {
    const { geo, centro } = malla(p, oscurece);
    const u = { centro: { value: centro }, grano: { value: poro }, asiento: { value: 1 }, metal: { value: p.material === 'oro' ? 1 : 0 }, ruido };
    const cuerpo = new Mesh(geo, new ShaderMaterial({ vertexShader: VERTICE, fragmentShader: FRAGMENTO, uniforms: u }));
    raiz.add(cuerpo);
    sombra.mapa.value.push(difusa([...p.orilla].map((k) => p.v[k])));
    sombra.mueve.value.push(new Vector4());
    sombra.giro.value.push(new Vector2(1, 0));
    return { id: p.id, cuerpo, centro, u, lugar: proyectar(centro) };
  });
  // Se dibuja primero, sobre el lienzo vacío, y no toca a las piezas.
  const papel = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    vertexShader: PAPEL_V, fragmentShader: PAPEL_F, uniforms: sombra, depthTest: false, depthWrite: false, blending: NoBlending,
  }));
  papel.frustumCulled = false;
  papel.renderOrder = -1;
  escena.add(papel);

  // ---------- Estado ----------
  const DERECHA = alMundo(0.01, 0, 0); const ABAJO = alMundo(0, -0.01, 0); const HACIA = alMundo(0, 0, 1);
  let avance = 0;
  let destino = 0;
  let mx = 0; let my = 0; let gx = 0; let gy = 0;
  let anfitrion = null;
  let cuadro = 0;
  let antes = 0;
  let animacion = null; // recorrido con duración fija (la entrada de la portada)
  let pausa = false;
  let encaje = 1;

  const colocar = () => {
    const p = limita(avance, 0, 3);
    raiz.rotation.set(gy * 2.4 * G, gx * 6 * G, 0);
    const asiento = suave(limita(p - 2, 0, 1));
    const suelta = 1 - suave(limita(p / 3, 0, 1));
    piezas.forEach((pieza, i) => {
      // Cada pieza llega un poco después que la anterior.
      const local = limita(p + (p < 3 ? -0.05 * i * Math.sin((p % 1) * Math.PI) : 0), 0, 3);
      const a = Math.min(2, Math.floor(local));
      const t = suave(local - a);
      const v = ETAPAS[pieza.id][a].map((n, k) => mezcla(n, ETAPAS[pieza.id][a + 1][k], t));
      const { cuerpo, lugar } = pieza;
      cuerpo.position.copy(pieza.centro).addScaledVector(DERECHA, v[0]).addScaledVector(ABAJO, v[1]).addScaledVector(HACIA, v[2]);
      cuerpo.rotation.set(v[3], v[4], v[5]);
      pieza.u.asiento.value = asiento;
      const [x, y] = proyectar(cuerpo.position.clone().applyEuler(raiz.rotation));
      sombra.mueve.value[i].set(x - lugar[0], y - lugar[1] + 30 + suelta * 14, lugar[0], lugar[1]);
      sombra.giro.value[i].set(Math.cos(v[5]), -Math.sin(v[5]));
      if (pieza.id === 'base') sombra.suelo.value.set(372 + x - lugar[0], 664 + suelta * 10);
    });
    sombra.fuerza.value.set(0.22 - suelta * 0.06, 0.1 - suelta * 0.04);
    // Con las piezas separadas la cámara deja un poco más de aire.
    camara.zoom = mezcla(0.92, 1, suave(limita(p / 3, 0, 1)));
    const k = encaje / camara.zoom;
    sombra.cuadro.value.set((ALTO / 2) * camara.aspect * k, (ALTO / 2) * k);
    camara.updateProjectionMatrix();
  };

  const medir = () => {
    if (!anfitrion) return;
    const w = anfitrion.clientWidth; const h = anfitrion.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    // El cuadro de 720 × 760 siempre cabe completo, como una imagen con object-fit: contain.
    encaje = Math.max(1, ANCHO / ALTO / camara.aspect);
    camara.fov = (2 * Math.atan(Math.tan(CAMPO / 2) * encaje)) / G;
  };

  const dibujar = (ahora) => {
    cuadro = 0;
    if (pausa || !anfitrion) return;
    const dt = Math.min(0.05, antes ? (ahora - antes) / 1000 : 0.016);
    antes = ahora;
    let sigue = false;
    if (animacion) {
      animacion.t += dt * 1000;
      const k = limita((animacion.t - animacion.espera) / animacion.dura, 0, 1);
      avance = animacion.desde + (animacion.hasta - animacion.desde) * (1 - (1 - k) ** 3);
      if (k < 1) sigue = true; else { destino = animacion.hasta; const fin = animacion.fin; animacion = null; fin?.(); }
    } else {
      const f = 1 - Math.exp(-dt * 6.5);
      avance += (destino - avance) * f;
      if (Math.abs(destino - avance) > 0.0008) sigue = true; else avance = destino;
    }
    const f2 = 1 - Math.exp(-dt * 4);
    gx += (mx - gx) * f2; gy += (my - gy) * f2;
    if (Math.abs(mx - gx) > 0.0008 || Math.abs(my - gy) > 0.0008) sigue = true; else { gx = mx; gy = my; }
    colocar();
    renderer.render(escena, camara);
    if (sigue) pedir(); else antes = 0;
  };
  const pedir = () => { if (!cuadro && !pausa) cuadro = requestAnimationFrame(dibujar); };

  const observador = new ResizeObserver(() => {
    medir();
    // Cambiar el tamaño borra el lienzo: se dibuja de inmediato para que no parpadee.
    if (!pausa && anfitrion) { colocar(); renderer.render(escena, camara); }
  });
  lienzo.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pausa = true; alPerder?.(); });

  return {
    lienzo,
    get avance() { return avance; },
    // Muda el lienzo a otro lugar de la página.
    montar(nodo) {
      if (anfitrion === nodo) return;
      if (anfitrion) observador.unobserve(anfitrion);
      anfitrion = nodo;
      nodo.append(lienzo);
      observador.observe(nodo);
      medir();
      pedir();
    },
    // Lleva la escultura a una etapa; `ya` la coloca sin transición.
    ir(p, ya = false) {
      destino = limita(p, 0, 3);
      animacion = null;
      if (ya) avance = destino;
      pedir();
    },
    // Recorre las etapas en un tiempo fijo.
    recorrer(desde, hasta, dura, espera = 0, fin) {
      avance = desde;
      animacion = { desde, hasta, dura, espera, t: 0, fin };
      pedir();
    },
    // De -1 a 1 en cada eje: hasta 6 grados a los lados.
    mirar(x, y) { mx = limita(x, -1, 1); my = limita(y, -1, 1); pedir(); },
    dormir(v) { pausa = v; antes = 0; if (!v) pedir(); },
    // Dibuja de inmediato. `fija` quita el ruido fino, para sacar las imágenes de public/media sin que pesen de más.
    foto(fija = false) { ruido.value = fija ? 0 : 1; colocar(); renderer.render(escena, camara); ruido.value = 1; },
  };
}
