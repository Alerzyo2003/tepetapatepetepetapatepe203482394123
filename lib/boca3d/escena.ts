// Boca en 3D. No depende de React. Medidas en mm; y hacia arriba, z hacia adelante, x hacia la izquierda del paciente.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { cuerpo, pilar, triangulos } from './implante'
import { COLOR, conImplante, esExtraccion, falta, type BocaPaciente } from './estado'
import { GENERAL, PIEZA_SANA, esDelantero, vecinas, type General, type Paso, type Pieza, type Procedimiento, type Util } from './procedimientos'

type Geo = { v: number; t: number; p: number; i: number; r?: number }
type Datos = { geos: Record<string, Geo>; dientes: Record<string, { g: number; m: number[]; mes?: number[]; ves?: number[] }>; b: ArrayBuffer; ini: number }
let pedido: Promise<Datos> | null = null
const cargar = () => pedido ||= fetch('/modelos/boca.bin?v=2').then(async r => {
  if (!r.ok) throw new Error('No se pudo descargar el modelo.')
  const b = await r.arrayBuffer(), v = new DataView(b); if (v.getUint32(0) !== 0x424f4341) throw new Error('El modelo no es válido.')
  const n = v.getUint32(4, true), c = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))); return { ...c, b, ini: 8 + n }
}).catch(e => { pedido = null; throw e })

export type VistaBoca = 'frente' | 'derecha' | 'izquierda' | 'superior' | 'inferior'
export type Capas = { encia: boolean; hueso: boolean; transparente: boolean; abierta: boolean }
export type Etiqueta = { d: number; x: number; y: number; atras: boolean }
type V3 = THREE.Vector3
const lin = (h: string) => new THREE.Color(h), suave = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
const ESMALTE = lin('#f4efe4'), RAIZ = lin('#dcbf8f'), AMARILLO = lin('#e2cd98'), BLANCO = lin('#ffffff'), CARIES = lin('#2b1a10'), HOYO = lin('#d9b877'), SARRO = lin('#b08a3c'), RESINA = lin('#fbf8f1')
const NERVIO = ['#d8404c', '#7d1420', '#f3e3bd', '#ef8354'].map(lin)
const ENCIA = lin('#dd8387'), INFLAMADA = lin('#c93a44')
const CONDILO = new THREE.Vector3(0, 44, -30)

class Diente {
  grupo = new THREE.Group(); fuera: THREE.Mesh; interior: THREE.Mesh; nervio: THREE.Mesh; corona: THREE.Mesh; carilla: THREE.Mesh | null = null; extras = new THREE.Group()
  p: Pieza = { ...PIEZA_SANA }; meta: Pieza = { ...PIEZA_SANA }; caras = new Map<string, THREE.Color>(); todo: THREE.Color | null = null; raizColor: THREE.Color | null = null
  implante?: THREE.Object3D; pilar?: THREE.Object3D; tapon: THREE.Mesh; herida: THREE.Mesh; limas?: THREE.Object3D
  oc: number; arriba: boolean; base: Float32Array; nor: Float32Array; esCorona: Uint8Array; cara: string[] = []; pesoCara: Record<string, Float32Array> = {}; foco = new THREE.Vector3(); dir = new THREE.Vector3(); peso: Float32Array; alto: number; ancho = 4; fondo = 4; ves: V3; sucio = true; fijo?: { c: V3; oc: V3; ves: V3 }
  constructor(public d: number, geos: THREE.BufferGeometry[], esCorona: Uint8Array, m: number[], ves: number[], mes: number[], mat: Materiales) {
    const q = Math.floor(d / 10); this.arriba = [1, 2, 5, 6].includes(q); this.oc = this.arriba ? -1 : 1; this.esCorona = esCorona; this.ves = new THREE.Vector3(...ves)
    const g = geos[0], pos = g.getAttribute('position') as THREE.BufferAttribute, n = pos.count, M = new THREE.Vector3(...mes)
    this.base = pos.array as Float32Array; this.nor = g.getAttribute('normal').array as Float32Array; this.peso = new Float32Array(n)
    const propia = new THREE.BufferGeometry(); propia.setIndex(g.index); propia.setAttribute('position', new THREE.BufferAttribute(this.base.slice(), 3)); propia.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(), 3)); propia.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    this.fuera = new THREE.Mesh(propia, mat.diente.clone()); this.interior = new THREE.Mesh(geos[1], mat.dentina.clone()); this.nervio = new THREE.Mesh(geos[2], mat.nervio.clone())
    // Caras del diente según hacia dónde mira cada punto de la corona
    let alto = 0, ax = 0, az = 0; const v = new THREE.Vector3(), nn = new THREE.Vector3()
    for (let i = 0; i < n; i++) if (esCorona[i]) { v.fromArray(this.base, i * 3); alto = Math.max(alto, v.y * this.oc); ax = Math.max(ax, Math.abs(v.dot(M))); az = Math.max(az, Math.abs(v.dot(this.ves))) }
    this.alto = alto; this.ancho = ax; this.fondo = az
    const del = esDelantero(d)
    for (let i = 0; i < n; i++) {
      if (!esCorona[i]) { this.cara.push(''); continue }
      v.fromArray(this.base, i * 3); nn.fromArray(this.nor, i * 3); const x = v.dot(M) / ax, z = v.dot(this.ves) / az, y = v.y * this.oc / alto
      this.cara.push(del ? (y > 0.86 ? 'O' : Math.abs(x) > 0.72 ? (x > 0 ? 'M' : 'D') : nn.dot(this.ves) > 0 ? 'V' : 'L') : y > 0.6 && nn.y * this.oc > 0.25 && Math.abs(x) < 0.8 && Math.abs(z) < 0.8 ? 'O' : Math.abs(x) > Math.abs(z) ? (x > 0 ? 'M' : 'D') : z > 0 ? 'V' : 'L')
    }
    // Bordes suaves entre caras: cada punto se promedia con los de al lado
    const ix = g.index!.array
    for (const c of ['V', 'M', 'D', 'O', 'L']) {
      let w = new Float32Array(n); for (let i = 0; i < n; i++) if (this.cara[i] === c) w[i] = 1
      for (let v2 = 0; v2 < 2; v2++) { const s = w.slice(), k = new Float32Array(n).fill(1); for (let i = 0; i < ix.length; i += 3) for (let a = 0; a < 3; a++) { const x = ix[i + a], y = ix[i + (a + 1) % 3]; if (esCorona[x] && esCorona[y]) { s[x] += w[y]; k[x]++; s[y] += w[x]; k[y]++ } } for (let i = 0; i < n; i++) s[i] /= k[i]; w = s }
      this.pesoCara[c] = w
    }
    // Dónde aparece la caries y se prepara la cavidad: al centro de la muela, o en la cara de adelante
    this.dir.copy(del ? this.ves : new THREE.Vector3(0, this.oc, 0)); let mejor = -1e9, cuenta = 0
    for (let i = 0; i < n; i++) if (esCorona[i]) { v.fromArray(this.base, i * 3); if (del) { const f = v.dot(this.ves) - Math.abs(v.y * this.oc - alto * 0.5) * 0.6 - Math.abs(v.dot(M) - ax * 0.3) * 0.6; if (f > mejor) { mejor = f; this.foco.copy(v) } } else if (Math.hypot(v.x, v.z) < 1.4 && v.y * this.oc > alto * 0.4) { this.foco.add(v); cuenta++ } }
    if (!del && cuenta) this.foco.divideScalar(cuenta)
    const r = del ? 1.9 : Math.min(ax, az) * 0.62
    for (let i = 0; i < n; i++) if (esCorona[i]) { v.fromArray(this.base, i * 3).sub(this.foco); const h = v.dot(this.dir), l = Math.sqrt(Math.max(0, v.lengthSq() - h * h)), borde = 1 + 0.16 * Math.sin(Math.atan2(v.z, v.x + v.y) * 3 + d); this.peso[i] = Math.abs(h) < 3 ? 1 - suave((l / (r * borde) - 0.72) / 0.28) : 0 }
    // Corona y carilla: la misma forma del diente, sin la raíz
    const trozo = (f: (a: number) => boolean, extra: number) => { const idx = g.index!.array, t: number[] = []; for (let i = 0; i < idx.length; i += 3) if (f(idx[i]) && f(idx[i + 1]) && f(idx[i + 2])) t.push(idx[i], idx[i + 1], idx[i + 2]); const c = new THREE.BufferGeometry(), p2 = this.base.slice(); for (let i = 0; i < p2.length; i++) p2[i] += this.nor[i] * extra; c.setAttribute('position', new THREE.BufferAttribute(p2, 3)); c.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); c.setIndex(t); return c }
    this.corona = new THREE.Mesh(trozo(i => !!esCorona[i], 0.06), mat.ceramica.clone())
    if (d % 10 <= 5 && d < 50) this.carilla = new THREE.Mesh(trozo(i => !!esCorona[i] && this.nor[i * 3] * this.ves.x + this.nor[i * 3 + 1] * this.ves.y + this.nor[i * 3 + 2] * this.ves.z > 0.3, 0.1), mat.ceramica.clone())
    // Encía cerrada cuando falta el diente, y la herida recién hecha
    const bola = new THREE.SphereGeometry(1, 28, 18); this.tapon = new THREE.Mesh(bola, mat.tapon); this.tapon.scale.set(1, 1, 1); this.herida = new THREE.Mesh(bola, mat.herida)
    const giro = new THREE.Matrix4().makeBasis(M, new THREE.Vector3(0, 1, 0), this.ves.clone()); if (giro.determinant() < 0) giro.makeBasis(M.clone().negate(), new THREE.Vector3(0, 1, 0), this.ves.clone())
    for (const [o, e] of [[this.tapon, [ax * 1.14, 3.5, az * 1.16]], [this.herida, [ax * 0.72, 1.6, az * 0.72]]] as [THREE.Mesh, number[]][]) { o.quaternion.setFromRotationMatrix(giro); o.userData.e = e }
    this.grupo.add(this.fuera, this.interior, this.nervio, this.corona, this.tapon, this.herida, this.extras); if (this.carilla) this.grupo.add(this.carilla)
    this.grupo.matrixAutoUpdate = false; this.grupo.matrix.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1)
    for (const o of [this.fuera, this.corona]) o.userData.d = d
  }
  // Piezas del implante y limas: se crean solo si hacen falta
  armarImplante(mat: Materiales) {
    if (this.implante) return
    const hacer = (t: Float32Array, m: THREE.Material) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t, 3)); g.computeVertexNormals(); const x = new THREE.Mesh(g, m); if (this.arriba) x.rotation.x = Math.PI; const o = new THREE.Group(); o.add(x); this.extras.add(o); return o }
    const diam = Math.min(4.2, this.ancho * 1.05), largo = 10
    this.implante = hacer(triangulos(cuerpo(diam, largo), 0, 2 * Math.PI, 64), mat.titanio); this.pilar = hacer(triangulos(pilar(diam), 0, 2 * Math.PI, 48), mat.pilar)
  }
  armarLimas(mat: Materiales) {
    if (this.limas) return
    // Una lima por conducto: va de la entrada a la punta de cada raíz del nervio
    const g = this.limas = new THREE.Group(), a = (this.nervio.geometry.getAttribute('position') as THREE.BufferAttribute), v = new THREE.Vector3(), puntas: V3[] = []
    const orden = Array.from({ length: a.count }, (_, i) => i).sort((i, j) => a.getY(i) * this.oc - a.getY(j) * this.oc)
    for (const i of orden) { v.fromBufferAttribute(a, i); if (v.y * this.oc > -5 || puntas.length > 2) break; if (puntas.every(p => Math.hypot(p.x - v.x, p.z - v.z) > 2.2)) puntas.push(v.clone()) }
    for (const [k, p] of puntas.entries()) {
      const sale = new THREE.Vector3(p.x * 0.42, this.oc * (this.alto + 4.5), p.z * 0.42), eje = sale.clone().sub(p), L = eje.length(), o = new THREE.Group()
      const lima = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.12, L, 10), mat.acero); lima.position.y = L / 2; const mango = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 5, 16), new THREE.MeshStandardMaterial({ color: ['#e11d48', '#2563eb', '#f59e0b'][k], roughness: 0.4 })); mango.position.y = L + 2.2
      o.add(lima, mango); o.position.copy(p); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje.normalize()); g.add(o)
    }
    this.extras.add(g)
  }
  private clave = ''
  pintar(gen: General, mat: Materiales, repintar = false) {
    const q = this.p, clave = [q.caries, q.hoyo, q.resina, q.tallado, gen.sarro, gen.blanco].join()
    if (this.sucio || repintar || clave !== this.clave) { this.clave = clave; this.colorear(gen) }
    this.ubicar(mat); this.sucio = false
  }
  private colorear(gen: General) {
    const p = this.p, pos = this.fuera.geometry.getAttribute('position') as THREE.BufferAttribute, col = this.fuera.geometry.getAttribute('color') as THREE.BufferAttribute, P = pos.array as Float32Array, C = col.array as Float32Array, c = new THREE.Color(), n = this.cara.length
    const base = gen.blanco < 0 ? ESMALTE.clone().lerp(AMARILLO, -gen.blanco) : ESMALTE.clone().lerp(BLANCO, gen.blanco * 0.9), raiz = this.raizColor ? RAIZ.clone().lerp(this.raizColor, 0.65) : RAIZ, caras = [...this.caras].map(([x, f]) => [this.pesoCara[x], f] as const).filter(x => x[0]), mueve = p.hoyo > 0.001 || p.tallado > 0.001 || this.fuera.userData.movido
    for (let i = 0; i < n; i++) {
      const k = i * 3, w = this.peso[i]
      if (this.esCorona[i]) {
        c.copy(base); if (this.todo) c.lerp(this.todo, 0.55); for (const [x, f] of caras) if (x[i]) c.lerp(f, x[i] * 0.88)
        if (gen.sarro > 0) { const y = this.base[k + 1] * this.oc, s = suave((2.6 + 0.9 * Math.sin(this.base[k] * 2.3 + this.d) * Math.cos(this.base[k + 2] * 1.7) - y) / 1.1); c.lerp(SARRO, s * gen.sarro * 0.85) }
        if (p.tallado > 0) c.lerp(HOYO, p.tallado * 0.45)
        if (w > 0) { if (p.caries > 0) c.lerp(CARIES, suave(w * 1.6) * p.caries * 0.94); if (p.hoyo > 0) c.lerp(HOYO, w * p.hoyo); if (p.resina > 0) c.lerp(RESINA, w * p.resina) }
      } else c.copy(raiz)
      C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b
if (mueve) { const h = w * p.hoyo * 2.4, y = this.base[k + 1] * this.oc / this.alto, t = this.esCorona[i] ? p.tallado * suave(y / 0.22) * 0.24 : 0; P[k] = this.base[k] * (1 - t) - this.dir.x * h; P[k + 1] = this.base[k + 1] * (1 - t * 0.9) - this.dir.y * h; P[k + 2] = this.base[k + 2] * (1 - t) - this.dir.z * h }
    }
    col.needsUpdate = true; if (mueve) { pos.needsUpdate = true; this.fuera.geometry.computeVertexNormals(); this.fuera.userData.movido = p.hoyo > 0.001 || p.tallado > 0.001 }
  }
  private ubicar(mat: Materiales) {
    const p = this.p
    const alpha = (o: THREE.Mesh, a: number) => { const m = o.material as THREE.MeshStandardMaterial, t = a < 0.995; o.visible = a > 0.01; m.opacity = a; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true } m.depthWrite = a > 0.6; o.renderOrder = t ? 3 : 0 }
    const oc = new THREE.Vector3(0, this.oc, 0)
    for (const o of [this.fuera, this.interior, this.nervio]) o.position.copy(oc).multiplyScalar(p.sube)
    alpha(this.fuera, p.ver * (1 - 0.76 * p.vidrio)); alpha(this.interior, p.ver * p.vidrio * 0.16); alpha(this.nervio, p.ver * suave(p.vidrio * 2)); this.nervio.renderOrder = 1; this.interior.renderOrder = 2
    const e = Math.min(2.999, Math.max(0, p.nervio)), i0 = Math.floor(e); (this.nervio.material as THREE.MeshStandardMaterial).color.copy(NERVIO[i0]).lerp(NERVIO[i0 + 1], e - i0)
    alpha(this.corona, p.corona); this.corona.position.copy(oc).multiplyScalar(p.coronaLejos)
    if (this.carilla) { alpha(this.carilla, p.carilla); this.carilla.position.copy(this.ves).multiplyScalar(p.carillaLejos) }
    for (const [o, s, y] of [[this.tapon, p.cicatriz, -1.7], [this.herida, p.sangre, -2.4]] as [THREE.Mesh, number, number][]) { o.visible = s > 0.01; const x = o.userData.e; o.scale.set(x[0] * (0.6 + 0.4 * s), Math.max(0.01, x[1] * s), x[2] * (0.6 + 0.4 * s)); o.position.set(0, this.oc * y, 0) }
    if (p.implante > 0.01 || p.pilar > 0.01) this.armarImplante(mat)
    if (this.implante && this.pilar) { this.implante.visible = p.implante > 0.05; this.implante.position.set(0, this.oc * (p.implanteLejos - 2), 0); this.implante.rotation.y = p.implanteLejos * 1.6; this.pilar.visible = p.pilar > 0.05; this.pilar.position.set(0, this.oc * (p.pilarLejos - 2), 0) }
    if (p.limas > 0.01) this.armarLimas(mat)
    if (this.limas) { this.limas.visible = p.limas > 0.05; this.limas.position.set(0, this.oc * p.limasLejos, 0) }
  }
}

type Materiales = ReturnType<typeof materiales>
function materiales() {
  const f = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
  return {
    diente: f({ vertexColors: true, roughness: 0.26 }), dentina: f({ color: '#ecd29a', roughness: 0.6, transparent: true }), nervio: f({ color: '#d8404c', roughness: 0.45, transparent: true }),
    ceramica: f({ color: '#fbf8f1', roughness: 0.16, side: THREE.DoubleSide }), encia: f({ color: ENCIA, roughness: 0.36 }), hueso: f({ color: '#e6dcc4', roughness: 0.82 }),
    lengua: f({ color: '#cf6f74', roughness: 0.6 }), tapon: f({ color: ENCIA, roughness: 0.42 }), herida: f({ color: '#7f1220', roughness: 0.25 }), titanio: f({ color: '#9aa5b0', roughness: 0.36, metalness: 0.9, side: THREE.DoubleSide }), pilar: f({ color: '#cfd6dd', roughness: 0.22, metalness: 0.95, side: THREE.DoubleSide }), acero: f({ color: '#dfe5ea', roughness: 0.25, metalness: 0.9 }), mango: f({ color: '#5b6b78', roughness: 0.35, metalness: 0.7 }),
  }
}

export class EscenaBoca {
  static async crear(caja: HTMLElement, temporal: boolean) { const d = await cargar(); return new EscenaBoca(caja, d, temporal) }
  dientes = new Map<number, Diente>(); conEtiqueta: (d: number) => boolean = () => true; alTocar?: (d: number | null) => void; alEtiquetas?: (l: Etiqueta[]) => void
  private r: THREE.WebGLRenderer; private esc = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(27, 1, 5, 900); private ctrl: OrbitControls; private mat = materiales(); private fondo: THREE.Texture
  private arriba = new THREE.Group(); private abajo = new THREE.Group(); private partes: { encia: THREE.Mesh[]; hueso: THREE.Mesh[]; craneo: THREE.Mesh; lengua: THREE.Mesh }
  private gen: General = { ...GENERAL }; private metaGen: General = { ...GENERAL }; private abre = 0.2; private metaAbre = 0.2; private capas: Capas = { encia: true, hueso: true, transparente: false, abierta: true }
  private util = new THREE.Group(); private queUtil: Util = null; private enProc: { p: Procedimiento; d: number } | null = null; private boca: BocaPaciente = {}; private elegida: number | null = null
  private viaje: { desde: V3; hasta: V3; t0: V3; t1: V3; k: number } | null = null; private cuadro = 0; private antes = 0; private vivo = true; private ob: ResizeObserver; private reloj = 0; private quieto = matchMedia('(prefers-reduced-motion: reduce)').matches; private toque: [number, number] | null = null; private ultima: VistaBoca = 'frente'

  private constructor(private caja: HTMLElement, D: Datos, temporal: boolean) {
    this.r = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 2, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(this.nitido);  this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 0.92
    const L = this.r.domElement; L.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;outline:none'; caja.prepend(L)
    const pm = new THREE.PMREMGenerator(this.r); this.fondo = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); this.esc.environment = this.fondo; this.esc.environmentIntensity = 0.75
    const l1 = new THREE.DirectionalLight(0xffffff, 1.7), l2 = new THREE.DirectionalLight(0xdfeeff, 0.5); l1.position.set(-40, 70, 110); l2.position.set(80, -30, 60); this.esc.add(l1, l2, this.arriba, this.abajo, this.util); this.util.visible = false
    const geo = (k: string) => { const g = D.geos[k], q = new Int16Array(D.b, D.ini + g.p, g.v * 3), p = new Float32Array(q.length); for (let i = 0; i < p.length; i++) p[i] = q[i] / 100; const x = new THREE.BufferGeometry(); x.setAttribute('position', new THREE.BufferAttribute(p, 3)); x.setIndex(new THREE.BufferAttribute(new Uint16Array(D.b, D.ini + g.i, g.t * 3), 1)); x.computeVertexNormals(); return x }
    const malla = (k: string, m: THREE.Material, a: THREE.Group) => { const x = new THREE.Mesh(geo(k), m.clone()); a.add(x); return x }
    const [s, i] = temporal ? ['s', 'i'] : ['S', 'I']
    this.partes = { encia: [malla(s, this.mat.encia, this.arriba), malla(i, this.mat.encia, this.abajo)], hueso: [malla(s + 'H', this.mat.hueso, this.arriba), malla(i + 'H', this.mat.hueso, this.abajo)], craneo: malla('craneo', this.mat.hueso, this.arriba), lengua: malla('lengua', this.mat.lengua, this.abajo) }
    const comunes = new Map<number, { g: THREE.BufferGeometry[]; c: Uint8Array }>()
    for (const [k, x] of Object.entries(D.dientes)) {
      const d = Number(k); if (d > 50 !== temporal) continue
      let c = comunes.get(x.g); if (!c) { const g0 = D.geos[`${x.g}.0`]; c = { g: [0, 1, 2].map(j => geo(`${x.g}.${j}`)), c: new Uint8Array(D.b, D.ini + g0.r!, g0.v) }; comunes.set(x.g, c) }
      const o = D.dientes[String(x.g)], t = new Diente(d, c.g, c.c, x.m, o.ves!, o.mes!, this.mat); this.dientes.set(d, t); (t.arriba ? this.arriba : this.abajo).add(t.grupo)
    }
    // El lado izquierdo usa la forma del derecho en espejo
    this.ctrl = new OrbitControls(this.cam, L); this.ctrl.enableDamping = true; this.ctrl.dampingFactor = 0.14; this.ctrl.minDistance = 40; this.ctrl.maxDistance = 420; this.ctrl.enablePan = true; this.ctrl.addEventListener('change', () => this.pedir()); this.ctrl.addEventListener('start', () => { this.viaje = null })
    L.addEventListener('pointerdown', e => { this.toque = [e.clientX, e.clientY] }); L.addEventListener('pointerup', e => { const t = this.toque; this.toque = null; if (t && Math.hypot(e.clientX - t[0], e.clientY - t[1]) < 5) this.alTocar?.(this.bajo(e)) })
    this.ob = new ResizeObserver(() => { const w = caja.clientWidth, h = caja.clientHeight; if (!w || !h) return; const primera = this.r.domElement.width < 2 || !this.antesTam; this.antesTam = true; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (primera) this.mirar('frente', true); this.pedir() }); this.ob.observe(caja)
    this.mirar('frente', true)
    const l: THREE.MeshStandardMaterial[] = []; this.esc.traverse(o => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) l.push(o.material) }); const antes = l.map(m => m.transparent)
    for (const v of [false, true]) { for (const m of l) { m.transparent = v; m.needsUpdate = true } this.r.compile(this.esc, this.cam) }
    l.forEach((m, i) => { m.transparent = antes[i]; m.needsUpdate = true })
  }
  private antesTam = false
  // En reposo se dibuja nítido; mientras algo se mueve baja la resolución hasta que vaya fluido en este equipo
  private nitido = Math.min(window.devicePixelRatio || 1, 2); private movil = Math.min(this.nitido, 1.25); private lento = 0; private rapido = 0; private reposo: ReturnType<typeof setTimeout> | undefined
  private escala(x: number) { if (Math.abs(this.r.getPixelRatio() - x) > 0.01) this.r.setPixelRatio(x) }
  private medir(ms: number) {
    if (ms > 1000) return
    if (ms > 24) { this.rapido = 0; this.lento += ms > 60 ? 2 : 1; if (this.lento > 3) { this.lento = 0; this.movil = Math.max(0.5, this.movil * 0.78) } } else { this.lento = Math.max(0, this.lento - 0.5); if (ms < 18 && ++this.rapido > 90) { this.rapido = 0; this.movil = Math.min(this.nitido, 1.5, this.movil * 1.12) } }
  }
  private bajo(e: PointerEvent) {
    const r = this.caja.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam)
    const l = [...this.dientes.values()].flatMap(t => [t.fuera, t.corona, t.tapon]).filter(o => o.visible && this.seVe(o)), h = rc.intersectObjects(l, false)[0]; if (!h) return null
    for (const t of this.dientes.values()) if (h.object === t.fuera || h.object === t.corona || h.object === t.tapon) return t.d
    return null
  }
  private seVe(o: THREE.Object3D | null) { for (; o; o = o.parent) if (!o.visible) return false; return true }

  // ---------- Boca del paciente ----------
  ponerBoca(b: BocaPaciente) { this.boca = b; if (!this.enProc) this.volverABoca() }
  private volverABoca() {
    for (const t of this.dientes.values()) {
      const l = this.boca[String(t.d)] || [], p = { ...PIEZA_SANA }; t.caras.clear(); t.todo = null; t.raizColor = null
      const orden = ['previo', 'realizado', 'pendiente', 'lesion'] // lo más importante se pinta al final
      for (const m of [...l].sort((a, b) => orden.indexOf(a.condicion) - orden.indexOf(b.condicion))) {
        const c = lin(COLOR[m.condicion])
        if (/endodon|pulpar|conducto|perno/i.test(m.nombre)) { t.raizColor = c; if (!m.caras.length) continue }
        if (m.caras.length) for (const x of m.caras) t.caras.set(x, c); else if (!/ausente/i.test(m.nombre) || esExtraccion(m)) t.todo = c
      }
      if (conImplante(l)) Object.assign(p, { ver: 0, implante: 1, implanteLejos: 0, pilar: 1, pilarLejos: 0, corona: 1, coronaLejos: 0 })
      else if (falta(l)) Object.assign(p, { ver: 0, cicatriz: 1 })
      t.meta = p; t.sucio = true; (t.corona.material as THREE.MeshStandardMaterial).color.set('#fbf8f1'); if (conImplante(l) && t.todo) (t.corona.material as THREE.MeshStandardMaterial).color.lerp(t.todo, 0.5)
    }
    this.metaGen = { ...GENERAL }; this.ponerUtil(null); this.capasA(this.capas)
  }
  capasA(c: Capas) {
    this.capas = c; this.metaAbre = this.enProc ? 0.5 : c.abierta ? 0.24 : 0
    if (!this.enProc) this.metaGen = { ...GENERAL, encia: c.encia ? (c.transparente ? 0.28 : 1) : 0, hueso: c.hueso ? (c.transparente ? 0.28 : 1) : 0 }
    this.pedir()
  }
  refrescar() { this.pedir() }
  elegir(d: number | null) { this.elegida = d; for (const t of this.dientes.values()) (t.fuera.material as THREE.MeshStandardMaterial).emissive.set(t.d === d ? '#0b5566' : '#000000'); this.pedir() }

  // ---------- Procedimientos ----------
  paso(p: Procedimiento, d: number, k: number) {
    const nuevo = this.enProc?.p !== p || this.enProc.d !== d, paso = p.pasos[k]; this.enProc = { p, d }
    if (nuevo) for (const t of this.dientes.values()) { t.caras.clear(); t.todo = null; t.raizColor = null; t.meta = { ...PIEZA_SANA }; t.sucio = true; (t.corona.material as THREE.MeshStandardMaterial).color.set('#fbf8f1') }
    if (nuevo) for (const t of this.dientes.values()) if (t.d !== d && falta(this.boca[String(t.d)]) && !p.sinPieza) t.meta = { ...PIEZA_SANA, ver: 0, cicatriz: 1 }
    const poner = (x: number, q?: Partial<Pieza>) => { const t = this.dientes.get(x); if (t) { t.meta = { ...PIEZA_SANA, ...q }; t.sucio = true } }
    if (!p.sinPieza) { poner(d, paso.pieza); if (p.pasos.some(x => x.vecinas)) for (const v of vecinas(d)) poner(v, paso.vecinas) }
    this.metaGen = { ...GENERAL, ...paso.general }; this.metaAbre = paso.camara === 'boca' ? 0.12 : 0.5; if (nuevo) { this.elegir(null); this.queUtil = null } this.ponerUtil(paso.util || null); this.acercar(d, paso, nuevo)
    if (this.quieto) this.saltar()
    this.pedir()
  }
  salir() { this.enProc = null; this.volverABoca(); this.mirar('frente'); this.pedir() }
  private marco(t: Diente) {
    const g = t.fijo ||= { c: new THREE.Vector3().setFromMatrixPosition(t.grupo.matrix), oc: new THREE.Vector3(0, t.oc, 0).transformDirection(t.grupo.matrix), ves: t.ves.clone().transformDirection(t.grupo.matrix) }, m = (t.arriba ? this.arriba : this.abajo).matrix
    return { c: g.c.clone().applyMatrix4(m), oc: g.oc.clone().transformDirection(m), ves: g.ves.clone().transformDirection(m) }
  }
  private acercar(d: number, paso: Paso, nuevo: boolean) {
    const t = this.dientes.get(d)!, clave = paso.camara || 'normal'
    if (clave === 'boca') { this.mirar('frente'); return }
    if (!nuevo && this.camara === clave) return
    this.camara = clave
    const abre = this.abajo.rotation.x; this.abrirA(this.metaAbre); const m = this.marco(t); this.abrirA(abre)
    const del = esDelantero(d), lado = clave === 'lado', dir = m.ves.clone().multiplyScalar(lado ? 1 : del ? 0.95 : 0.62).addScaledVector(m.oc, lado ? 0.28 : del ? 0.3 : 0.78).add(new THREE.Vector3(0, 0, del ? 0 : 0.3)).normalize()
    this.volar(m.c.clone().addScaledVector(m.oc, lado ? -1 : 2), dir, lado ? 62 : 56)
  }
  private camara = ''
  private saltar() { for (const t of this.dientes.values()) { t.p = { ...t.meta }; t.sucio = true } this.gen = { ...this.metaGen }; this.abre = this.metaAbre; if (this.viaje) this.viaje.k = 1 }

  // ---------- Instrumentos ----------
  private ponerUtil(u: Util) {
    if (u === this.queUtil && this.util.visible === !!u) return
    for (const t of this.dientes.values()) (t.fuera.material as THREE.MeshStandardMaterial).emissive.set(u === 'lampara' && t.d === this.enProc?.d ? '#123f86' : '#000000')
    this.queUtil = u; this.util.clear(); this.util.visible = !!u; if (!u) return
    const m = this.mat, add = (g: THREE.BufferGeometry, mt: THREE.Material, y: number, padre: THREE.Object3D = this.util) => { const o = new THREE.Mesh(g, mt); o.position.y = y; padre.add(o); return o }
    const punta = new THREE.Group(); punta.name = 'punta'; this.util.add(punta)
    if (u === 'fresa') { const t = new Float32Array(triangulos(a => { const l: [number, number, number][] = [[0, 0, 0]]; for (let i = 0; i <= 60; i++) { const y = 0.2 + i / 60 * 12, r = Math.min(1.5, 0.25 + i * 0.12) * (0.8 + 0.2 * Math.cos(2 * a - y * 1.5)); l.push([r * Math.cos(a), y, r * Math.sin(a)]) } l.push([0, 12.2, 0]); return l }, 0, 2 * Math.PI, 40)), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t, 3)); g.computeVertexNormals(); punta.add(new THREE.Mesh(g, m.acero)); add(new THREE.CylinderGeometry(1, 1, 4, 20), m.acero, 14, punta) }
    if (u === 'turbina') { add(new THREE.SphereGeometry(0.75, 16, 12), m.acero, 0.6, punta); add(new THREE.CylinderGeometry(0.45, 0.45, 7, 14), m.acero, 4.2, punta) }
    if (u === 'fresa' || u === 'turbina') { const y = u === 'fresa' ? 18 : 10; add(new THREE.CylinderGeometry(2.9, 2.7, 6.4, 28), m.mango, y); const b = add(new THREE.CapsuleGeometry(2.1, 34, 8, 20), m.mango, y + 5); b.rotation.z = -1.25; b.position.x = 17 }
    if (u === 'lampara') { const luz = new THREE.Mesh(new THREE.ConeGeometry(4.2, 7, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#4aa8ff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); luz.position.y = 4.2; luz.name = 'luz'; this.util.add(luz); add(new THREE.CylinderGeometry(2.4, 2.2, 5, 24), m.mango, 9.5); const b = add(new THREE.CapsuleGeometry(2.6, 34, 8, 20), m.mango, 15); b.rotation.z = -1.2; b.position.x = 17 }
    if (u === 'ultrasonido') { const c = new THREE.CatmullRomCurve3([[0, 0, 0], [0.8, 2, 0.4], [0.6, 5, 1.6], [2, 9, 3], [8, 14, 4]].map(p => new THREE.Vector3(...p as [number, number, number]))); punta.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.42, 10), m.acero)); const b = add(new THREE.CapsuleGeometry(2.6, 34, 8, 20), m.mango, 24); b.rotation.z = -0.95; b.position.set(23, 24.5, 4) }
  }
  private moverUtil() {
    const u = this.queUtil, e = this.enProc; if (!u || !e) return
    const t = this.dientes.get(e.d)!, m = this.marco(t), s = this.quieto ? 0 : this.reloj, eje = u === 'ultrasonido' ? m.ves.clone().addScaledVector(m.oc, 0.55).normalize() : esDelantero(e.d) && u !== 'fresa' ? m.oc.clone().addScaledVector(m.ves, 0.5).normalize() : m.oc
    const p = t.foco.clone().applyMatrix4(t.grupo.matrix).applyMatrix4((t.arriba ? this.arriba : this.abajo).matrix)
    if (u === 'fresa') p.copy(m.c).addScaledVector(m.oc, -6.5 + 3.5 * Math.cos(s * 1.4)); else if (u === 'turbina') p.addScaledVector(eje, -1 + 0.7 * Math.sin(s * 2)); else if (u === 'lampara') p.addScaledVector(eje, 3)
    else { const ancho = Math.sin(s * 0.9); p.copy(m.c).addScaledVector(m.ves, 4 - Math.abs(ancho) * 1.4).addScaledVector(m.oc, 1.4 + 0.6 * Math.sin(s * 3)); p.x += ancho * 11; p.z -= ancho * ancho * 2.5 }
    this.util.position.copy(p); this.util.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje)
    // El mango sale hacia la cámara, para que no tape el diente
    const haciaCam = this.cam.position.clone().sub(p).applyQuaternion(this.util.quaternion.clone().invert()); this.util.rotateY(-Math.atan2(haciaCam.z, haciaCam.x) + 1.1); this.util.getObjectByName('punta')!.rotation.y = u === 'ultrasonido' ? 0.05 * Math.sin(s * 60) : s * 14
  }

  // ---------- Cámara ----------
  mirar(v: VistaBoca, ya = false) {
    this.ultima = v; this.camara = ''; const estrecho = this.cam.aspect < 0.95 ? 0.95 / this.cam.aspect : 1
    const c = v === 'superior' ? new THREE.Vector3(0, 6, 24) : v === 'inferior' ? new THREE.Vector3(0, -14, 20) : new THREE.Vector3(0, -4, 20), d = { frente: [0, 0.03, 1], derecha: [-1, 0.03, 0.35], izquierda: [1, 0.03, 0.35], superior: [0, -1, 0.3], inferior: [0, 1, 0.62] }[v]
    this.volar(c, new THREE.Vector3(...d as [number, number, number]).normalize(), (v === 'superior' || v === 'inferior' ? 165 : 205) * estrecho); if (ya) { const x = this.viaje!; this.cam.position.copy(x.hasta); this.ctrl.target.copy(x.t1); this.viaje = null; this.ctrl.update() }
  }
  zoom(k: number) { this.viaje = null; const d = this.cam.position.clone().sub(this.ctrl.target); d.setLength(Math.min(420, Math.max(40, d.length() / k))); this.cam.position.copy(this.ctrl.target).add(d); this.ctrl.update(); this.pedir() }
  private volar(c: V3, dir: V3, dist: number) { this.viaje = { desde: this.cam.position.clone(), hasta: c.clone().addScaledVector(dir, dist), t0: this.ctrl.target.clone(), t1: c.clone(), k: 0 }; if (this.quieto) this.viaje.k = 1; this.pedir() }
  private abrirA(a: number) { this.abajo.rotation.x = a; this.abajo.position.copy(CONDILO).sub(CONDILO.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), a)); this.abajo.updateMatrix() }

  // ---------- Dibujo ----------
  private pedir() { if (!this.cuadro && this.vivo) this.cuadro = requestAnimationFrame(t => { this.cuadro = 0; this.pintar(t) }) }
  private pintar(ahora: number) {
    const ms = ahora - this.antes, dt = Math.min(0.05, ms / 1000); this.antes = ahora; this.reloj += dt; if (this.moviendo) this.medir(ms)
    const k = this.quieto ? 1 : 1 - Math.exp(-dt * 3.6); let sigue = false
    const acerca = <T extends Record<string, number>>(a: T, b: T, lento?: (n: string) => number) => { let c = false; for (const n in b) { const f = b[n] - a[n]; if (Math.abs(f) < 0.004) { if (f) { (a as any)[n] = b[n]; c = true } } else { (a as any)[n] = a[n] + f * (lento ? 1 - Math.pow(1 - k, lento(n)) : k); c = true; sigue = true } } return c }
    const g = acerca(this.gen, this.metaGen), pintaTodo = g && (this.gen.sarro !== this.sarroAntes || this.gen.blanco !== this.blancoAntes); this.sarroAntes = this.gen.sarro; this.blancoAntes = this.gen.blanco
    for (const t of this.dientes.values()) if (acerca(t.p, t.meta, n => n.endsWith('Lejos') ? 0.62 : n === 'ver' && t.meta.sube > 5 ? 0.35 : 1) || t.sucio || pintaTodo) t.pintar(this.gen, this.mat, pintaTodo)
    if (Math.abs(this.metaAbre - this.abre) > 0.0005) { this.abre += (this.metaAbre - this.abre) * k; sigue = true } else this.abre = this.metaAbre
    this.abrirA(this.abre)
    const alpha = (o: THREE.Mesh, a: number, orden: number) => { const m = o.material as THREE.MeshStandardMaterial, t = a < 0.995; o.visible = a > 0.02; m.opacity = a; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true } m.depthWrite = !t; o.renderOrder = t ? orden : 0 }
    // En un procedimiento se muestra solo el maxilar que corresponde
    const e = this.enProc, boca = !e || this.metaAbre < 0.2, arr = boca ? !!e || this.ultima !== 'inferior' : this.dientes.get(e!.d)!.arriba, aba = boca ? !!e || this.ultima !== 'superior' : !this.dientes.get(e!.d)!.arriba; this.arriba.visible = arr; this.abajo.visible = aba
    this.partes.encia.forEach(o => { alpha(o, this.gen.encia, 6); (o.material as THREE.MeshStandardMaterial).color.copy(ENCIA).lerp(INFLAMADA, this.gen.inflamada * 0.75) }); this.partes.hueso.forEach(o => alpha(o, this.gen.hueso, 5)); alpha(this.partes.craneo, e && !boca ? 0 : this.gen.hueso, 5); this.partes.lengua.visible = !e && this.gen.encia > 0.5
    this.mat.tapon.opacity = Math.max(0.35, this.gen.encia); if (this.mat.tapon.transparent !== this.gen.encia < 0.99) { this.mat.tapon.transparent = this.gen.encia < 0.99; this.mat.tapon.needsUpdate = true } this.mat.tapon.depthWrite = this.gen.encia > 0.6
    if (this.viaje) { const v = this.viaje; v.k = Math.min(1, v.k + dt / 0.9); const s = suave(v.k), t = v.t0.clone().lerp(v.t1, s), a = v.desde.clone().sub(v.t0), b = v.hasta.clone().sub(v.t1), l = a.length() + (b.length() - a.length()) * s, o = new THREE.Spherical().setFromVector3(a), q = new THREE.Spherical().setFromVector3(b); let dth = q.theta - o.theta; dth -= Math.round(dth / (2 * Math.PI)) * 2 * Math.PI; this.cam.position.copy(t).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(l, o.phi + (q.phi - o.phi) * s, o.theta + dth * s))); this.ctrl.target.copy(t); const fin = v.k >= 1; if (fin) this.viaje = null; this.ctrl.update(); sigue = true }
    if (this.queUtil) { this.moverUtil(); if (!this.quieto) sigue = true }
    if (this.ctrl.update()) sigue = true // la vista frena suave al soltar
    this.escala(this.quedate ? this.nitido : this.movil); this.r.render(this.esc, this.cam); this.etiquetar(); this.moviendo = sigue
    clearTimeout(this.reposo); if (sigue) this.pedir(); else if (!this.quedate) this.reposo = setTimeout(() => { this.quedate = true; this.pedir() }, 140)
    this.quedate = false
  }
  private moviendo = false; private quedate = false; private sarroAntes = 0; private blancoAntes = 0
  private etiquetar() {
    if (!this.alEtiquetas) return
    if (this.enProc) { this.alEtiquetas([]); return }
    const l: Etiqueta[] = [], w = this.caja.clientWidth, h = this.caja.clientHeight
    for (const t of this.dientes.values()) { if (!t.grupo.parent!.visible || !this.conEtiqueta(t.d)) continue; const m = this.marco(t), p = m.c.clone().addScaledVector(m.ves, 6.5).addScaledVector(m.oc, t.alto * 0.35), haciaCam = this.cam.position.clone().sub(p).normalize(), q = p.project(this.cam); l.push({ d: t.d, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h, atras: m.ves.clone().addScaledVector(m.oc, 0.6).dot(haciaCam) < 0.12 }) }
    this.alEtiquetas(l)
  }
  soltar() { this.vivo = false; cancelAnimationFrame(this.cuadro); clearTimeout(this.reposo); this.ob.disconnect(); this.ctrl.dispose(); this.esc.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }); this.fondo.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove() }
}
