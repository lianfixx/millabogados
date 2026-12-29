// «Equilibrio 01» en 3D, para la portada y Método de trabajo de MILLA ABOGADOS.
//
// Son las cinco piezas del dibujo original (base, dos lajas de piedra marfil y dos hojas doradas), con las mismas
// siluetas. `avance` va de 0 a 3 y cuenta el método: 0 dispersas, 1 alineadas, 2 con estructura, 3 en equilibrio.
// Hay un solo lienzo: se muda de la portada a Método según cuál se vea. Sólo dibuja cuando se ve y cuando algo cambia.
//
// Se compila con `npm run build:escultura` → public/assets/escultura.js. No se edita el archivo compilado.
import {
  AmbientLight, BackSide, BufferAttribute, BoxGeometry, Color, DataTexture, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, RepeatWrapping, RGBAFormat, Scene, ShadowMaterial, Shape, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
  VSMShadowMap, WebGLRenderer,
} from 'three';

const MARFIL = 0xd8d7d6;
const ORO = 0xd8b962;

// ---------- Piezas: silueta de frente (unidades: 100 px del dibujo), fondo y posición ----------
// Cada silueta está medida desde el centro de su apoyo.
const PIEZAS = [
  { id: 'base', material: 'piedra', ancho: 5.7, alto: 0.34, fondo: 3.0 },
  { id: 'laja', material: 'piedra', apoyo: -1.95, z: -0.55, fondo: 0.62, puntos: [[-0.54, 0], [0.52, 0], [1.9, 5.46], [1.08, 5.14]] },
  { id: 'aguja', material: 'piedra', apoyo: 1.98, z: -0.8, fondo: 0.5, puntos: [[-0.26, 0], [0.28, 0], [0.34, 5.36], [-0.28, 4.84]] },
  { id: 'oro-izquierdo', material: 'oro', apoyo: -1.28, z: 0.46, fondo: 0.46, puntos: [[-0.28, 0], [0.28, 0], [1.94, 4.08], [1.42, 4.74]] },
  { id: 'oro-derecho', material: 'oro', apoyo: 2.12, z: 0.04, fondo: 0.46, puntos: [[-0.31, 0], [0.31, 0], [-0.98, 5.0], [-1.98, 4.1]] },
];

// ---------- Etapas: desplazamiento (x, y, z) y giro (x, y, z) de cada pieza, sobre su centro, respecto a su lugar final ----------
const G = Math.PI / 180;
const FINAL = [0, 0, 0, 0, 0, 0];
const ETAPAS = {
  base: [[0.25, -0.5, -0.3, 4 * G, 13 * G, -4 * G], [0.05, -0.3, 0, 0, 5 * G, 0], FINAL, FINAL],
  laja: [[-1.3, 0.75, -1.0, 8 * G, 30 * G, 40 * G], [-1.4, 0.34, 0.45, 0, 0, 15.6 * G], [-0.5, 0.04, -0.1, 0, 0, 2.5 * G], FINAL],
  aguja: [[0.75, 0.35, -0.7, -10 * G, -34 * G, -30 * G], [0.62, 0.34, 0.7, 0, 0, 0], [0.5, 0.04, -0.1, 0, 0, -1.5 * G], FINAL],
  'oro-izquierdo': [[-0.75, -0.75, 1.2, -10 * G, -26 * G, 74 * G], [-0.42, 0.34, -0.55, 0, 0, 20.4 * G], [-0.42, 0.03, 0.1, 0, 0, 3.5 * G], FINAL],
  'oro-derecho': [[0.1, 1.15, 0.5, 10 * G, 26 * G, -30 * G], [-0.62, 0.34, -0.13, 0, 0, -18.2 * G], [0.36, 0.03, 0.05, 0, 0, -3.5 * G], FINAL],
};

const suave = (t) => t * t * (3 - 2 * t);
const limita = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- Texturas hechas aquí mismo: ninguna imagen que descargar ----------
const azarDe = (semilla) => () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 - 0.5; };

function textura(n, pinta, color) {
  // El arreglo ya redondea y limita de 0 a 255: así se calcula en la mitad del tiempo.
  const datos = new Uint8ClampedArray(n * n * 4);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) for (const v of pinta(i / (n - 1), j / (n - 1), i, j)) datos[k++] = v;
  const t = new DataTexture(datos, n, n, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  if (color) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Relieve muy leve que abomba cada cara: así el metal plano refleja un degradado, como una hoja pulida a mano.
// `raya` es el cepillado a lo largo de la hoja; `grano`, el poro de la piedra.
function relieve(fuerza, raya, grano) {
  const azar = azarDe(7);
  const rayas = Array.from({ length: 256 }, () => azar() * raya);
  return textura(256, (u, v, i) => [
    ((u - 0.5) * 2 * fuerza + rayas[i] + azar() * grano) * 127.5 + 127.5,
    ((v - 0.5) * 2 * fuerza * 0.8 + azar() * grano) * 127.5 + 127.5, 255, 255]);
}

// Piedra marfil: nubes de tono muy tenues, poro fino y algún punto oscuro, como una caliza pulida.
function caliza() {
  const azar = azarDe(23);
  const red = (n) => { const v = Array.from({ length: n * n }, azar); return (x, y) => {
    const a = Math.floor(x * n) % n; const b = Math.floor(y * n) % n; const c = (a + 1) % n; const d = (b + 1) % n;
    const s = suave(x * n - Math.floor(x * n)); const r = suave(y * n - Math.floor(y * n));
    return (v[b * n + a] * (1 - s) + v[b * n + c] * s) * (1 - r) + (v[d * n + a] * (1 - s) + v[d * n + c] * s) * r; }; };
  const nubes = [red(5), red(11), red(27)];
  return textura(256, (u, v) => {
    const n = nubes[0](u, v) * 13 + nubes[1](u, v) * 8 + nubes[2](u, v) * 5 + azar() * 9 - (azar() > 0.488 ? 26 : 0);
    return [238 + n, 235 + n, 229 + n, 255];
  }, true);
}

// Sombra de contacto: una mancha suave bajo la base.
function mancha() {
  return textura(96, (u, v) => [74, 56, 34, 255 * 0.42 * suave(limita(1 - Math.hypot(u - 0.5, v - 0.5) * 2, 0, 1))], true);
}

// Coordenadas de textura de 0 a 1 sobre la silueta (en los cantos, a la misma escala) y un tono que baja hacia el apoyo,
// como en el dibujo original.
function preparar(geo, piso) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  const nor = geo.attributes.normal;
  const w = max.x - min.x;
  const h = max.y - min.y;
  const tono = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(nor.getZ(i)) > 0.5) uv.setXY(i, (p.getX(i) - min.x) / w, (p.getY(i) - min.y) / h);
    else uv.setXY(i, 0.5 + p.getZ(i) / w, (p.getX(i) * 0.4 + p.getY(i) - min.y) / h);
    tono.fill(piso + (1 - piso) * ((p.getY(i) - min.y) / h), i * 3, i * 3 + 3);
  }
  uv.needsUpdate = true;
  geo.setAttribute('color', new BufferAttribute(tono, 3));
}

// ---------- Luz de estudio para los reflejos ----------
function estudio(renderer) {
  const s = new Scene();
  const luz = (color, fuerza, ancho, alto, x, y, z) => {
    const m = new Mesh(new PlaneGeometry(ancho, alto), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(fuerza), side: DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 1, 0);
    s.add(m);
  };
  s.add(new Mesh(new SphereGeometry(30, 24, 16), new MeshBasicMaterial({ color: new Color(0xcdbf9f).multiplyScalar(0.8), side: BackSide })));
  luz(0xfff8ea, 6.5, 12, 13, -12, 8, 9);
  luz(0xffffff, 4.2, 3, 18, 14, 6, 6);
  luz(0xfff0d2, 2.4, 26, 10, 0, 17, -2);
  luz(0xfffaf0, 2.1, 9, 7, -3, -3, 16);
  luz(0x4a3410, 0.7, 5, 18, 5.5, 2, 15);
  luz(0x5c421a, 0.6, 4, 12, -6.5, 7, 15);
  const gen = new PMREMGenerator(renderer);
  const tex = gen.fromScene(s, 0.05).texture;
  gen.dispose();
  s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

export function crearEscultura({ alPerder } = {}) {
  const lienzo = document.createElement('canvas');
  lienzo.className = 'escultura-lienzo';
  lienzo.setAttribute('aria-hidden', 'true');
  const renderer = new WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;

  const escena = new Scene();
  escena.environment = estudio(renderer);
  const camara = new PerspectiveCamera(24, 1, 1, 60);

  const materiales = {
    oro: new MeshPhysicalMaterial({
      color: ORO, metalness: 1, roughness: 0.29, normalMap: relieve(0.42, 0.05, 0.008), normalScale: new Vector2(1, 1),
      clearcoat: 0.2, clearcoatRoughness: 0.35, envMapIntensity: 1, vertexColors: true,
    }),
    piedra: new MeshPhysicalMaterial({
      color: MARFIL, map: caliza(), metalness: 0, roughness: 0.86, normalMap: relieve(0.2, 0, 0.3), normalScale: new Vector2(0.8, 0.8),
      envMapIntensity: 0.34, vertexColors: true,
    }),
  };

  const raiz = new Group();
  escena.add(raiz);
  const canto = 0.035;
  const piezas = PIEZAS.map((def) => {
    const esBase = def.id === 'base';
    // La base es un rectángulo acostado; las demás, su silueta de pie. Todas llevan el mismo canto pulido.
    const puntos = esBase ? [[-def.ancho / 2, -def.fondo / 2], [def.ancho / 2, -def.fondo / 2], [def.ancho / 2, def.fondo / 2], [-def.ancho / 2, def.fondo / 2]] : def.puntos;
    const grueso = esBase ? def.alto : def.fondo;
    const forma = new Shape(puntos.map(([x, y]) => new Vector2(x, y)));
    const geo = new ExtrudeGeometry(forma, { depth: grueso - canto * 2, bevelEnabled: true, bevelThickness: canto, bevelSize: canto, bevelOffset: -canto, bevelSegments: 3 });
    geo.translate(0, 0, -grueso / 2 + canto);
    preparar(geo, esBase ? 0.96 : def.material === 'oro' ? 0.78 : 0.7);
    // El centro de cada pieza es su eje de giro.
    const centro = esBase ? [0, 0] : [puntos.reduce((n, v) => n + v[0], 0) / 4, puntos.reduce((n, v) => n + v[1], 0) / 4];
    geo.translate(-centro[0], -centro[1], 0);
    if (esBase) geo.rotateX(-Math.PI / 2);
    const malla = new Mesh(geo, materiales[def.material]);
    malla.castShadow = true;
    malla.receiveShadow = true;
    const grupo = new Group();
    grupo.add(malla);
    raiz.add(grupo);
    return { id: def.id, grupo, lugar: esBase ? [0.05, -def.alto / 2, -0.1] : [def.apoyo + centro[0], centro[1], def.z] };
  });

  const sol = new DirectionalLight(0xfffbf5, 2.3);
  sol.position.set(-8.5, 11, 6);
  sol.target.position.set(0, 1.6, 0);
  sol.castShadow = true;
  sol.shadow.mapSize.set(1024, 1024);
  Object.assign(sol.shadow.camera, { left: -7, right: 7, top: 7.5, bottom: -5, near: 2, far: 30 });
  sol.shadow.radius = 11;
  sol.shadow.blurSamples = 18;
  sol.shadow.bias = -0.0006;
  sol.shadow.normalBias = 0.03;
  escena.add(sol, sol.target, new AmbientLight(0xeeece8, 0.6));

  const suelo = new Mesh(new PlaneGeometry(26, 18), new ShadowMaterial({ color: 0x4a3822, opacity: 0.17 }));
  suelo.rotation.x = -Math.PI / 2;
  suelo.position.y = -0.36;
  suelo.receiveShadow = true;
  const contacto = new Mesh(new PlaneGeometry(8.6, 5.4), new MeshBasicMaterial({ map: mancha(), transparent: true, depthWrite: false, toneMapped: false }));
  contacto.rotation.x = -Math.PI / 2;
  contacto.position.set(0.15, -0.355, -0.1);
  escena.add(suelo, contacto);

  // ---------- Estado ----------
  const lejos = new Vector3();
  const cerca = new Vector3();
  let avance = 0;
  let destino = 0;
  let mx = 0; let my = 0; let gx = 0; let gy = 0;
  let anfitrion = null;
  let cuadro = 0;
  let antes = 0;
  let animacion = null; // recorrido con duración fija (la entrada de la portada)
  let pausa = false;

  const colocar = () => {
    const p = limita(avance, 0, 3);
    piezas.forEach((pieza, i) => {
      // Cada pieza llega un poco después que la anterior.
      const local = limita(p + (p < 3 ? -0.05 * i * Math.sin((p % 1) * Math.PI) : 0), 0, 3);
      const a = Math.min(2, Math.floor(local));
      const t = suave(local - a);
      const desde = ETAPAS[pieza.id][a];
      const hasta = ETAPAS[pieza.id][a + 1];
      const v = desde.map((n, k) => n + (hasta[k] - n) * t);
      pieza.grupo.position.set(pieza.lugar[0] + v[0], pieza.lugar[1] + v[1], pieza.lugar[2] + v[2]);
      pieza.grupo.rotation.set(v[3], v[4], v[5]);
    });
    raiz.rotation.y = -0.27 + gx * 0.24 + (3 - p) * 0.05;
    raiz.rotation.x = gy * 0.05;
    // El suelo acompaña a la base: baja mientras las piezas están sueltas y su sombra aparece al asentarse.
    const suelta = 1 - suave(limita(p / 2, 0, 1));
    suelo.position.y = -0.36 - suelta * 0.95;
    contacto.position.y = suelo.position.y + 0.005;
    contacto.material.opacity = 1 - suelta * 0.7;
    camara.position.lerpVectors(lejos, cerca, suave(limita(p / 3, 0, 1)));
    camara.lookAt(0.12, 2.3, 0);
  };

  const medir = () => {
    if (!anfitrion) return;
    const w = anfitrion.clientWidth; const h = anfitrion.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    // La escultura mide unas 8.4 × 6.9 unidades con las piezas dispersas: la cámara deja aire para que quepan también su punta y su sombra.
    const alto = 7.9; const ancho = 8.9;
    const t = Math.tan((camara.fov * G) / 2);
    const d = Math.max(alto / 2 / t, ancho / 2 / t / camara.aspect);
    lejos.set(0.15, 2.45 + d * 0.17, d);
    cerca.set(0.15, 2.45 + d * 0.16, d * 0.94);
    camara.updateProjectionMatrix();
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
    const f2 = 1 - Math.exp(-dt * 5);
    gx += (mx - gx) * f2; gy += (my - gy) * f2;
    if (Math.abs(mx - gx) > 0.0008 || Math.abs(my - gy) > 0.0008) sigue = true;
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
    mirar(x, y) { mx = x; my = y; pedir(); },
    dormir(v) { pausa = v; antes = 0; if (!v) pedir(); },
    foto() { colocar(); renderer.render(escena, camara); },
  };
}
