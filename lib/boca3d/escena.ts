// Boca en 3D. No depende de React. Medidas en mm; y hacia arriba, z hacia adelante, x hacia la izquierda del paciente.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Diente, ENCIA, INFLAMADA, lin, materiales, suave } from './diente'
import { LEJOS, crearInstrumento, type Instrumento } from './instrumentos'
import { colorSaco, valorEn, type Perio, type PiezaPerio } from './encias'
import { corridoEn, type CasoOrto, type Corrido } from './ortodoncia'
import { logosDe, texturaDe } from './logos'
import { CASOS, ORDEN, cerrador, crearProtesis, type Ajuste, type Cerrador, type Protesis, type TipoProtesis } from './protesis'
import { claves, entre, hundido, mucosa, pulso, viaje } from './ritmo'
import { crearExtra, type Ctx, type Extra, type Tejido } from './extras'
import { COLOR, conImplante, esExtraccion, falta, type BocaPaciente } from './estado'
import { GENERAL, PIEZA_SANA, apoyos, esDelantero, tramo, vecinas, type General, type Paso, type Pieza, type Procedimiento } from './procedimientos'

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
// Gota redonda y difusa, para que el agua no se vea como cuadrados
const gotita = () => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c) }
const CONDILO = new THREE.Vector3(0, 44, -30), suelta = (x: number) => 1 - (1 - x) ** 3
type Linea = { t: number; dura: number; ini: Map<number, Pieza>; fin: Map<number, Pieza>; g0: General; g1: General; a0: number; a1: number; o0: number; o1: number; paso: Paso | null; d: number }

export class EscenaBoca {
  static async crear(caja: HTMLElement, temporal: boolean) { const d = await cargar(); return new EscenaBoca(caja, d, temporal) }
  dientes = new Map<number, Diente>(); conEtiqueta: (d: number) => boolean = () => true; alTocar?: (d: number | null) => void; alEtiquetas?: (l: Etiqueta[]) => void
  private r: THREE.WebGLRenderer; private esc = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(27, 1, 5, 900); private ctrl: OrbitControls; private mat = materiales(); private fondo: THREE.Texture
  private arriba = new THREE.Group(); private abajo = new THREE.Group(); private partes: { encia: THREE.Mesh[]; hueso: THREE.Mesh[]; craneo: THREE.Mesh; lengua: THREE.Mesh }
  private gen: General = { ...GENERAL }; private abre = 0.05; private otra = 1; private linea: Linea | null = null; private pausa = false; private capas: Capas = { encia: true, hueso: true, transparente: false, abierta: true }
  private util = new THREE.Group(); private kit = new Map<string, THREE.Group>(); private gotas: THREE.Points | null = null; private enProc: { p: Procedimiento; d: number } | null = null; private boca: BocaPaciente = {}; private elegidas: number[] = []
  private viaje: { desde: V3; hasta: V3; t0: V3; t1: V3; k: number } | null = null; private cuadro = 0; private antes = 0; private vivo = true; private ob: ResizeObserver; private reloj = 0; private quieto = matchMedia('(prefers-reduced-motion: reduce)').matches; private toque: [number, number] | null = null; private ultima: VistaBoca = 'frente'

  private constructor(private caja: HTMLElement, D: Datos, temporal: boolean) {
    this.r = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 2, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(this.nitido);  this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 0.92
    const L = this.r.domElement; L.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;outline:none'; caja.prepend(L)
    const pm = new THREE.PMREMGenerator(this.r); this.fondo = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); this.esc.environment = this.fondo; this.esc.environmentIntensity = 0.75
    const l1 = new THREE.DirectionalLight(0xffffff, 1.7), l2 = new THREE.DirectionalLight(0xdfeeff, 0.5); l1.position.set(-40, 70, 110); l2.position.set(80, -30, 60); this.esc.add(l1, l2, this.arriba, this.abajo, this.util)
    const geo = (k: string) => { const g = D.geos[k], q = new Int16Array(D.b, D.ini + g.p, g.v * 3), p = new Float32Array(q.length); for (let i = 0; i < p.length; i++) p[i] = q[i] / 100; const x = new THREE.BufferGeometry(); x.setAttribute('position', new THREE.BufferAttribute(p, 3)); x.setIndex(new THREE.BufferAttribute(new Uint16Array(D.b, D.ini + g.i, g.t * 3), 1)); x.computeVertexNormals(); return x }
    const malla = (k: string, m: THREE.Material, a: THREE.Group) => { const x = new THREE.Mesh(geo(k), m.clone()); a.add(x); return x }
    const [s, i] = temporal ? ['s', 'i'] : ['S', 'I']
    this.partes = { encia: [malla(s, this.mat.encia, this.arriba), malla(i, this.mat.encia, this.abajo)], hueso: [malla(s + 'H', this.mat.hueso, this.arriba), malla(i + 'H', this.mat.hueso, this.abajo)], craneo: malla('craneo', this.mat.hueso, this.arriba), lengua: malla('lengua', this.mat.lengua, this.abajo) }
    for (const e of this.partes.encia) { // más oscura en los surcos y entre los dientes
      const g = e.geometry, s = hundido(g.getAttribute('position').array, g.getAttribute('normal').array, g.index!.array, 3), c = new Float32Array(s.length * 3); for (let i = 0; i < s.length; i++) { c[i * 3] = 1 - s[i] * 0.2; c[i * 3 + 1] = c[i * 3 + 2] = 1 - s[i] * 0.42 }
      e.userData.sombra = c; g.setAttribute('color', new THREE.BufferAttribute(c.slice(), 3)); mucosa(e.material as THREE.Material)
    }
    const comunes = new Map<number, { g: THREE.BufferGeometry[]; c: Uint8Array }>()
    for (const [k, x] of Object.entries(D.dientes)) {
      const d = Number(k); if (d > 50 !== temporal) continue
      let c = comunes.get(x.g); if (!c) { const g0 = D.geos[`${x.g}.0`]; c = { g: [0, 1, 2].map(j => geo(`${x.g}.${j}`)), c: new Uint8Array(D.b, D.ini + g0.r!, g0.v) }; comunes.set(x.g, c) }
      const o = D.dientes[String(x.g)], t = new Diente(d, c.g, c.c, x.m, o.ves!, o.mes!, this.mat); this.dientes.set(d, t); (t.arriba ? this.arriba : this.abajo).add(t.grupo)
    }
    // Hasta dónde llega la encía en cada diente
    this.partes.encia.forEach((e, i) => { const p = e.geometry.getAttribute('position'), v = new THREE.Vector3(); for (const t of this.dientes.values()) { if (t.arriba !== (i === 0)) continue; const inv = t.grupo.matrix.clone().invert(); const l = [0, 0, 0, 0, 0]; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(inv); const x = v.dot(t.mes) / t.ancho; if (v.dot(t.ves) > 0 && Math.abs(x) < 1 && Math.hypot(v.x, v.z) < t.fondo * 2.4) { const j = Math.min(4, Math.floor((x + 1) * 2.5)); l[j] = Math.min(l[j], v.y * t.oc) } } t.fondoEncia = Math.min(-3, Math.max(...l.filter(y => y < -3), -30) + 0.8) } })
    // La encía de arriba termina en una línea pareja por fuera (el paladar queda entero)
    { const g = this.partes.encia[0].geometry, p = g.getAttribute('position'), al = new Float32Array(p.count), nn = g.getAttribute('normal'), v = new THREE.Vector3(), ts = [...this.dientes.values()].filter(t => t.arriba).map(t => ({ t, inv: t.grupo.matrix.clone().invert() }))
      for (let k = 0; k < p.count; k++) { let W = 0, y = 0, f = 0, r = 9; for (const { t, inv } of ts) { v.fromBufferAttribute(p, k).applyMatrix4(inv); const x = v.dot(t.mes), z = v.dot(t.ves), w = Math.exp(-((Math.hypot(x / 1.6, z / 3) / 1.6) ** 2)) + 1e-9; W += w; y += v.y * t.oc * w; r = Math.min(r, Math.hypot(x, z) / t.fondo); f += (z > -t.fondo * (t.d % 10 > 5 || (t.d > 50 && t.d % 10 > 3) ? 1.55 : 1.15) ? 1 : 0) * w } const h = y / W; al[k] = W > 1e-4 && f / W > 0.5 ? h : h < -5 && (nn.getY(k) > 0.3 || (r < 1.5 && nn.getY(k) > -0.3)) ? Math.min(h, -9) : 0 }
      g.setAttribute('alto', new THREE.BufferAttribute(al, 1)); for (const { t } of ts) t.fondoEncia = Math.max(t.fondoEncia, t.d % 10 > 5 ? -4.6 : -6.2) }
    // El lado izquierdo usa la forma del derecho en espejo
    this.ctrl = new OrbitControls(this.cam, L); this.ctrl.enableDamping = true; this.ctrl.dampingFactor = 0.14; this.ctrl.minDistance = 40; this.ctrl.maxDistance = 420; this.ctrl.enablePan = true; this.ctrl.addEventListener('change', () => this.pedir()); this.ctrl.addEventListener('start', () => { this.viaje = null; this.libre = true })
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
  ponerBoca(b: BocaPaciente) { b = Object.fromEntries(Object.entries(b).map(([d, l]) => [d, l.filter(m => !m.zona)])); /* lo de una zona va solo en la lista */ this.boca = b; if (!this.enProc && !this.orto) this.volverABoca() }
  private volverABoca() {
    const fin = new Map<number, Pieza>()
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
      const logos = p.cicatriz ? [] : logosDe(l), clave = JSON.stringify(logos); if (clave !== (this.sellados.get(t.d) || '[]')) { this.sellados.set(t.d, clave); t.sellar(logos.length ? texturaDe(logos) : null) }
      fin.set(t.d, p); t.sucio = true; (t.corona.material as THREE.MeshStandardMaterial).color.set('#fbf4e6'); if (conImplante(l) && t.todo) (t.corona.material as THREE.MeshStandardMaterial).color.lerp(t.todo, 0.5)
    }
    this.cerrarEncia([...this.dientes.keys()].filter(d => fin.get(d)!.cicatriz)); this.animar(fin, this.generalDeCapas(), this.capas.abierta ? 0.24 : 0, 1, null, 0, 1.1)
  }
  private sellados = new Map<number, string>()
  private generalDeCapas(): General { const c = this.capas; return { ...GENERAL, encia: c.encia ? (c.transparente ? 0.28 : 1) : 0, hueso: c.hueso ? (c.transparente ? 0.28 : 1) : 0 } }
  capasA(c: Capas) { this.capas = c; if (this.enProc || this.orto) return; const fin = this.linea?.fin || new Map([...this.dientes].map(([d, t]) => [d, t.p])); this.animar(fin, this.generalDeCapas(), c.abierta ? 0.24 : 0, 1, null, 0, 0.9) }
  refrescar() { this.pedir() }
  elegir(l: number[]) { this.elegidas = l; for (const t of this.dientes.values()) (t.fuera.material as THREE.MeshStandardMaterial).emissive.set(l.includes(t.d) ? '#0b5566' : '#000000'); this.pedir() }

  // ---------- Línea de tiempo ----------
  // Todo cambio va desde cómo está ahora hasta cómo debe quedar, en segundos: así se puede repetir igual
  private animar(fin: Map<number, Pieza>, g1: General, a1: number, o1: number, paso: Paso | null, d: number, dura: number, ini?: Map<number, Pieza>, g0?: General) {
    this.linea = { t: this.quieto ? dura : 0, dura, fin, g1, a0: this.abre, a1, o0: this.otra, o1, paso, d, ini: ini || new Map([...this.dientes].map(([k, t]) => [k, { ...t.p }])), g0: g0 || { ...this.gen } }; this.pedir()
  }
  private aplicar(L: Linea) {
    const { t, dura, paso } = L, avance = (n: string) => { const [a, b] = paso?.tiempos?.[n as keyof Pieza] || (paso ? [0.5, Math.min(1.2, dura - 0.5)] : [0, dura]); return entre(t, a, b) }
    const mezcla = <T extends object>(a: T, b: T, o: T) => { let c = false; for (const n in b) { const x = a[n] as number, y = b[n] as number, v = x === y ? y : x + (y - x) * avance(n); if (v !== o[n]) { (o as any)[n] = v; c = true } } return c }
    mezcla(L.g0, L.g1, this.gen); this.abre = L.a0 + (L.a1 - L.a0) * entre(t, 0, Math.min(1, dura)); this.otra = L.o0 + (L.o1 - L.o0) * entre(t, 0, 0.55)
    for (const k of this.kit.values()) k.visible = false
    if (this.gotas) this.gotas.visible = false
    this.abrirA(this.abre); this.moverProtesis()
    for (const x of this.dientes.values()) for (const g of [x.limas, x.conos]) g?.children.forEach(o => { o.visible = false })
    for (const [d, x] of this.dientes) mezcla(L.ini.get(d)!, L.fin.get(d)!, x.p)
    for (const x of this.dientes.values()) this.brillo(x, this.elegidas.includes(x.d) ? '#0b5566' : '#000000')
    if (this.extra && this.enProc && paso) this.cuadroExtra(L, paso)
    if (paso?.gesto && t < dura) this.gesto(paso, L)
  }
  private brillo(t: Diente, c: string) { (t.fuera.material as THREE.MeshStandardMaterial).emissive.set(c) }

  // ---------- Encías (periodontograma) y ortodoncia ----------
  // Para cada punto de la encía y del hueso, a qué dientes sigue y en qué lado de ellos está
  private mapas = new Map<THREE.Mesh, { base: Float32Array; de: Int8Array; w: Float32Array; u: Float32Array; v: Float32Array; y: Float32Array; ejes: V3[]; mats: THREE.Matrix4[]; ts: Diente[] }>()
  private mapa(o: THREE.Mesh, arriba: boolean) {
    let m = this.mapas.get(o); if (m) return m
    const ts = [...this.dientes.values()].filter(t => t.arriba === arriba), base = (o.geometry.getAttribute('position').array as Float32Array).slice(), n = base.length / 3, inv = ts.map(t => t.grupo.matrix.clone().invert()), v = new THREE.Vector3(), p = new THREE.Vector3()
    m = { base, de: new Int8Array(n * 3).fill(-1), w: new Float32Array(n * 3), u: new Float32Array(n * 3), v: new Float32Array(n * 3), y: new Float32Array(n * 3), ejes: ts.map(t => new THREE.Vector3(0, t.oc, 0).applyMatrix4(new THREE.Matrix4().extractRotation(t.grupo.matrix)).normalize()), mats: ts.map(t => t.grupo.matrix.clone()), ts }
    for (let i = 0; i < n; i++) {
      p.fromArray(base, i * 3); const l: [number, number, number, number, number][] = []
      ts.forEach((t, k) => { v.copy(p).applyMatrix4(inv[k]); const x = v.dot(t.mes) / t.ancho, z = v.dot(t.ves) / t.fondo, d = Math.max(0, Math.hypot(x, z) - 1) * 4; if (d < 7) l.push([Math.exp(-((d / 1.7) ** 2)), k, Math.max(-1, Math.min(1, x)), suave((z + 0.35) / 0.7), v.y * t.oc]) })
      l.sort((a, b) => b[0] - a[0]); const s = Math.max(1e-6, l.slice(0, 3).reduce((a, x) => a + x[0], 0)), cerca = Math.min(1, s * 3); l.slice(0, 3).forEach((x, j) => { m!.w[i * 3 + j] = x[0] / s * cerca; m!.de[i * 3 + j] = x[1]; m!.u[i * 3 + j] = x[2]; m!.v[i * 3 + j] = x[3]; m!.y[i * 3 + j] = x[4] })
    }
    this.mapas.set(o, m); return m
  }
  // Se calculan con los dientes en su lugar. La encía se dibuja apenas por delante, para que el hueso no la atraviese al deformarla
  private mapas3() { [...this.partes.encia, ...this.partes.hueso].forEach((e, i) => this.mapa(e, i % 2 === 0)); this.mapa(this.partes.craneo, true); for (const [e, arr] of this.lomos()) this.mapa(e, arr) }
  private encimaDelHueso(si: boolean) { for (const e of this.partes.encia) { const m = e.material as THREE.MeshStandardMaterial; m.polygonOffset = si; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -1600 } }
  private perio: Perio | null = null; private senales: THREE.Object3D[] = []
  ponerPerio(perio: Perio | null) {
    if (!perio && !this.perio) return
    this.perio = perio; this.mapas3(); this.encimaDelHueso(!!perio); for (const o of this.senales) { o.removeFromParent(); o.traverse(x => { if (x instanceof THREE.Mesh) { x.geometry.dispose(); (x.material as THREE.Material).dispose() } }) } this.senales = []
    const sano: PiezaPerio | null = null, dato = (t: Diente) => { const x = perio?.[String(t.d)]; return x && !x.ausente ? x : sano }
    for (const [lista, hueso] of [[this.partes.encia, false], [this.partes.hueso, true], [[this.partes.craneo], true]] as [THREE.Mesh[], boolean][]) lista.forEach((o, i) => {
      const m = this.mapa(o, i === 0), pos = o.geometry.getAttribute('position') as THREE.BufferAttribute, P = pos.array as Float32Array, n = m.base.length / 3; P.set(m.base)
      const col = hueso ? null : o.geometry.getAttribute('color') as THREE.BufferAttribute, C = col?.array as Float32Array | undefined, c = new THREE.Color(), rojo = lin('#c11225'), naranjo = lin('#f0953a'), S = o.userData.sombra as Float32Array | undefined; if (C && S) C.set(S)
      if (perio) for (let k = 0; k < n; k++) {
        let saco = 0, yy = 0, mg = 0, W = 0
        for (let j = 0; j < 3; j++) { const a = k * 3 + j, w = m.w[a], t = m.ts[m.de[a]]; if (!w || !t) continue; const x = dato(t); if (!x) continue
          const margen = valorEn(x, m.u[a], m.v[a], s => s.margen), s = valorEn(x, m.u[a], m.v[a], s => s.saco ?? 0), y = m.y[a], baja = hueso ? -Math.min(9, Math.max(0, s - margen - 2)) : margen, largo = 7 + 1.6 * Math.abs(baja), f = suave((y + largo + 1) / largo), e = m.ejes[m.de[a]]
          P[k * 3] += e.x * baja * f * w; P[k * 3 + 1] += e.y * baja * f * w; P[k * 3 + 2] += e.z * baja * f * w
          if (baja < 0) { const v = new THREE.Vector3().setFromMatrixPosition(m.mats[m.de[a]]), q = new THREE.Vector3().fromArray(P, k * 3).sub(v); q.addScaledVector(e, -q.dot(e)); const h = q.length() || 1; const adentro = hueso ? 0.34 : 0.1; P[k * 3] -= q.x / h * -baja * adentro * f * w; P[k * 3 + 2] -= q.z / h * -baja * adentro * f * w } // la raíz es más angosta: la encía se ajusta a ella
          saco += s * w; yy += (y + baja * f) * w; mg += margen * w; W += w }
        if (C && W > 0.05) { saco /= W; yy /= W; mg /= W; const banda = suave((yy - (mg - saco - 1.5)) / 1.5) * W, a = suave((saco - 3) / 1.4), b = suave((saco - 5) / 1.3); if (a > 0) { c.copy(ENCIA).lerp(naranjo, a * 0.85 * banda).lerp(rojo, b * 0.92 * banda); C[k * 3] *= c.r / ENCIA.r; C[k * 3 + 1] *= c.g / ENCIA.g; C[k * 3 + 2] *= c.b / ENCIA.b } }
      }
      pos.needsUpdate = true; if (col) col.needsUpdate = true; o.geometry.computeVertexNormals()
    })
    if (perio) for (const t of this.dientes.values()) { const x = dato(t); if (!x) continue
      const g = new THREE.Group(), barras = new THREE.Group(); barras.name = 'barras'; g.add(barras)
      for (const s of x.sitios) {
        const an = s.lado === 0 ? 0 : 0.95, px = Math.sin(an) * s.lado, pz = Math.cos(an) * (s.cara === 'V' ? 1 : -1), en = (r: number, y: number) => t.mes.clone().multiplyScalar(px * t.ancho * r).addScaledVector(t.ves, pz * t.fondo * r).add(new THREE.Vector3(0, y * t.oc, 0))
        if (s.saco) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, s.saco, 10), new THREE.MeshStandardMaterial({ color: colorSaco(s.saco), roughness: 0.5, emissive: colorSaco(s.saco), emissiveIntensity: 0.25 })); b.position.copy(en(1.04, s.margen - s.saco / 2)); if (t.oc < 0) b.rotation.x = Math.PI; barras.add(b) } // se ven al hacer transparente la encía
        if (s.sale) { const q = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), new THREE.MeshStandardMaterial({ color: s.sale === 1 ? '#b3000f' : '#e7c94a', roughness: 0.12 })); q.scale.set(1, 1.5, 1); q.position.copy(en(1.2, s.margen + 0.35)); g.add(q) }
      }
      t.grupo.add(g); this.senales.push(g) }
    this.pedir()
  }
  // Acerca la cámara a un diente (o vuelve a la boca completa)
  irA(d: number | null, desdeAdentro = false) { if (d === null) { this.mirar(this.ultima); return } const t = this.dientes.get(d); if (!t) return; const m = this.marco(t); this.volar(m.c.clone().addScaledVector(m.oc, 1), m.ves.clone().multiplyScalar(desdeAdentro ? -1 : 1).addScaledVector(m.oc, desdeAdentro ? 0.9 : 0.12).normalize(), 88 * Math.max(1, 0.9 / this.cam.aspect)) }

  private orto: { caso: CasoOrto; k: number } | null = null; private arcos: THREE.Mesh[] = []; private brackets = new Map<number, THREE.Group>(); private metal?: THREE.MeshStandardMaterial
  ortodoncia(o: { caso: CasoOrto; k: number; brackets: boolean } | null) {
    const primera = !!o && !this.orto; if (!o && !this.orto) return; this.orto = o; this.encimaDelHueso(!!o)
    if (primera) { for (const t of this.dientes.values()) { t.caras.clear(); t.todo = null; t.raizColor = null; t.sucio = true } this.animar(new Map([...this.dientes.values()].map(t => [t.d, falta(this.boca[String(t.d)]) ? { ...PIEZA_SANA, ver: 0, cicatriz: 1 } : { ...PIEZA_SANA }])), { ...GENERAL }, 0.05, 1, null, 0, 0.6); this.mirar('frente') }
    this.mapas3(); for (const t of this.dientes.values()) t.correr(o && corridoEn(o.caso, t.d, o.k))
    // La encía y el hueso acompañan a cada diente
    ;[...this.partes.encia.map((e, i) => [e, i === 0, false] as const), ...this.partes.hueso.map((e, i) => [e, i === 0, true] as const), [this.partes.craneo, true, true] as const, ...this.lomos()].forEach(([e, arr, hueso]) => { const m = this.mapa(e, arr), pos = e.geometry.getAttribute('position') as THREE.BufferAttribute, P = pos.array as Float32Array; P.set(m.base)
      if (o) { const d = m.ts.map((t, k) => t.grupo.matrix.clone().multiply(m.mats[k].clone().invert())), v = new THREE.Vector3(), b = new THREE.Vector3(); for (let k = 0; k < P.length / 3; k++) { b.fromArray(m.base, k * 3); for (let j = 0; j < 3; j++) { const a = k * 3 + j, w = m.w[a]; if (!w) continue; v.copy(b).applyMatrix4(d[m.de[a]]).sub(b).multiplyScalar(w * (hueso ? 1.12 * suave((m.y[a] + 24) / 9) : 1)); P[k * 3] += v.x; P[k * 3 + 1] += v.y; P[k * 3 + 2] += v.z } } }
      pos.needsUpdate = true; e.geometry.computeVertexNormals() })
    for (const a of this.arcos) { a.removeFromParent(); a.geometry.dispose() } this.arcos = []; const con = !!o?.brackets && o.k < 0.995 && o.k > 0.015
    for (const t of this.dientes.values()) { const si = con && t.d % 10 <= 6 && !falta(this.boca[String(t.d)]); let g = this.brackets.get(t.d); if (si && !g) { g = this.bracket(t); this.brackets.set(t.d, g); t.grupo.add(g) } if (g) g.visible = si }
    if (con) for (const arr of [true, false]) { const l = (arr ? [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26] : [46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36]).filter(d => this.brackets.get(d)?.visible).map(d => { const t = this.dientes.get(d)!; return t.puntoFrente().clone().addScaledVector(t.ves, 1.05).applyMatrix4(t.grupo.matrix) }); if (l.length < 3) continue
      const a = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l, false, 'centripetal'), 140, 0.22, 7), this.mat.acero); (arr ? this.arriba : this.abajo).add(a); this.arcos.push(a) }
    if (!o) this.volverABoca(); this.pedir()
  }
  private bracket(t: Diente) {
    const g = new THREE.Group(), pon = (x: THREE.BufferGeometry, m: THREE.Material, y: number, z: number) => { const o = new THREE.Mesh(x, m); o.position.set(0, y, z); g.add(o) }, an = Math.min(2.7, t.ancho * 0.8), metal = this.metal ||= new THREE.MeshStandardMaterial({ color: '#d3dae0', roughness: 0.3, metalness: 0.55 })
    pon(new THREE.BoxGeometry(an, 2.7, 0.6), metal, 0, 0.1); for (const s of [-1, 1]) for (const l of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(an * 0.34, 0.85, 0.9), metal); o.position.set(l * an * 0.27, s * 0.82, 0.75); g.add(o) }
    if (t.d % 10 <= 5) pon(new THREE.TorusGeometry(0.98, 0.15, 8, 24), this.mat.acento, 0, 1.12)
    const z = t.ves.clone().normalize(), y = new THREE.Vector3(0, 1, 0), x = y.clone().cross(z).normalize(); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); g.position.copy(t.puntoFrente()); return g
  }

  // ---------- Piezas propias de cada procedimiento ----------
  private extra: { id: string; x: Extra } | null = null; private corridos: Record<number, Corrido> = {}; private blandos: Record<number, Tejido> = {}; private puestos = ''
  private ponerExtra(p: Procedimiento | null, d: number) {
    const tr = p?.extra === 'maryland' ? this.tramoDe(d) : { ausentes: [d], lados: [] }, id = p?.extra ? `${p.extra}-${d}-${tr.ausentes}` : ''; if ((this.extra?.id || '') === id) return
    if (this.extra) { const l = new Set<THREE.BufferGeometry | THREE.Material>(), suyos = new Set<unknown>([...Object.values(this.mat), ...[...this.dientes.values()].map(t => t.corona.geometry)]); for (const o of this.extra.x.objetos) { o.removeFromParent(); o.traverse(x => { if (x instanceof THREE.Mesh) { l.add(x.geometry); l.add(x.material as THREE.Material) } }) } for (const x of l) if (!suyos.has(x)) x.dispose(); this.extra = null; this.corridos = {}; this.blandos = {}; for (const t of this.dientes.values()) { t.correr(null); t.unida = null } this.amoldar(); this.encimaDelHueso(false) }
    if (!p?.extra) return; this.mapas3(); this.encimaDelHueso(true); this.extra = { id, x: crearExtra(p.extra, { ds: this.dientes, T: this.dientes.get(d)!, mat: this.mat, bracket: t => this.bracket(t), arco: t => t.arriba ? this.arriba : this.abajo, tramo: tr }) }
  }
  private cuadroExtra(L: Linea, paso: Paso) {
    const c: Ctx = { k: this.enProc!.p.pasos.indexOf(paso), t: L.t, D: L.dura, anda: L.t < L.dura, gen: this.gen, marco: t => this.marco(t), enEscena: (t, v) => this.enEscena(t, v), agua: (p, d, t) => this.agua(p, d, t), poner: (u, p, e, m, cerca, medida) => this.poner(u, p, e, m, cerca, medida), mandibula: (abre, lado) => { this.abre = abre; this.abrirA(abre); this.abajo.position.x += lado; this.abajo.updateMatrix() }, tejidos: l => { this.blandos = l },
      correr: l => { for (const [d, x] of Object.entries(l)) { const a = this.corridos[+d], b = { mes: 0, ves: 0, oc: 0, giro: 0, inclina: 0, ...x }; if (!a || (Object.keys(b) as (keyof Corrido)[]).some(k => a[k] !== b[k])) { this.corridos[+d] = b; this.dientes.get(+d)?.correr(b) } } } }
    this.extra!.x.cuadro(c); this.amoldar()
  }
  // La encía y el hueso bajan o suben donde corresponde y acompañan a los dientes que se mueven
  private lomos(): (readonly [THREE.Mesh, boolean, boolean])[] { return [...this.cerradas].map(([arr, x]) => [x.reborde, arr, false] as const) }
  private amoldar() {
    const clave = JSON.stringify([this.blandos, this.corridos]); if (clave === this.puestos || (!this.mapas.size && clave === '[{},{}]')) return; this.puestos = clave
    const lista = [...this.partes.encia.map((e, i) => [e, i === 0, false] as const), ...this.partes.hueso.map((e, i) => [e, i === 0, true] as const), [this.partes.craneo, true, true] as const, ...this.lomos()], v = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), o = new THREE.Vector3()
    for (const [e, arr, hueso] of lista) {
      const m = this.mapa(e, arr), pos = e.geometry.getAttribute('position') as THREE.BufferAttribute, P = pos.array as Float32Array, toca = m.ts.some(t => this.blandos[t.d] || this.corridos[t.d]); if (!toca && !e.userData.movida) continue
      P.set(m.base); e.userData.movida = toca; const d = m.ts.map((t, k) => this.corridos[t.d] ? t.grupo.matrix.clone().multiply(m.mats[k].clone().invert()) : null)
      if (toca) for (let k = 0; k < P.length / 3; k++) { b.fromArray(m.base, k * 3)
        for (let j = 0; j < 3; j++) { const a = k * 3 + j, w = m.w[a]; if (!w) continue; const i = m.de[a], t = m.ts[i], x = this.blandos[t.d]?.[hueso ? 'hueso' : 'encia'] || 0
          if (x) { const f = suave((m.y[a] + 7 + 1.6 * Math.abs(x) + 1) / (7 + 1.6 * Math.abs(x))), z = m.ejes[i]; P[k * 3] += z.x * x * f * w; P[k * 3 + 1] += z.y * x * f * w; P[k * 3 + 2] += z.z * x * f * w; o.setFromMatrixPosition(m.mats[i]); q.fromArray(P, k * 3).sub(o); q.addScaledVector(z, -q.dot(z)); const h = q.length() || 1, s = x < 0 ? x * (hueso ? 0.34 : 0.1) : x * 0.34 * suave((m.y[a] + 2.5) / 3); P[k * 3] += q.x / h * s * f * w; P[k * 3 + 2] += q.z / h * s * f * w }
          if (d[i]) { v.copy(b).applyMatrix4(d[i]!).sub(b).multiplyScalar(w * (hueso ? 1.12 * suave((m.y[a] + 24) / 9) : 1)); P[k * 3] += v.x; P[k * 3 + 1] += v.y; P[k * 3 + 2] += v.z } } }
      pos.needsUpdate = true; e.geometry.computeVertexNormals()
    }
  }

  // ---------- Procedimientos ----------
  // Dientes que reemplaza y en que se apoya un Maryland; si al paciente le faltan muchos, se muestra un caso de ejemplo
  private tramoDe(d: number) { const t = tramo(d, x => falta(this.boca[String(x)])); return t.ausentes.length <= 2 && t.lados.length === 2 ? t : { ausentes: [d], lados: vecinas(d) } }
  private estado(p: Procedimiento, d: number, k: number) {
    const m = new Map<number, Pieza>(), paso = p.pasos[k], lados = p.extra === 'maryland' ? this.tramoDe(d).lados : apoyos(p, d)
    for (const t of this.dientes.values()) m.set(t.d, t.d !== d && !p.sinPieza && !lados.includes(t.d) && falta(this.boca[String(t.d)]) ? { ...PIEZA_SANA, ver: 0, cicatriz: 1 } : { ...PIEZA_SANA })
    if (!p.sinPieza) { m.set(d, { ...PIEZA_SANA, ...(paso ? paso.pieza : p.inicio) }); const w = paso ? paso.vecinas : p.inicioVecinas; if (w) for (const v of lados) if (m.has(v)) m.set(v, { ...PIEZA_SANA, ...w }) }
    if (p.protesis) { const { faltan, pilares } = CASOS[p.protesis]; for (const f of faltan) m.set(f, { ...PIEZA_SANA, ver: 0, ...(pilares.includes(f) ? paso?.pilares : null) }) }
    if (paso?.gesto === 'gel') for (const t of this.dientes.values()) if (this.conGel(t, d)) m.set(t.d, { ...PIEZA_SANA, gel: 1 })
    return { m, g: { ...GENERAL, ...(paso ? paso.general : p.general) } }
  }
  private conGel(t: Diente, d: number) { return t.arriba === this.dientes.get(d)!.arriba && t.d % 10 <= 5 && !!t.carilla }
  paso(p: Procedimiento, d: number, k: number) {
    const nuevo = this.enProc?.p !== p || this.enProc.d !== d, paso = p.pasos[k]; this.enProc = { p, d }; this.elegidas = []; this.libre = this.pausa = false; if (nuevo) this.ponerExtra(null, 0); if (p.protesis) this.cerrarEncia([]); this.montar(p.protesis || null)
    if (!p.protesis) { const f = this.estado(p, d, k - 1).m, cerrado = f.get(d)!.cicatriz === 1 && this.estado(p, d, k).m.get(d)!.cicatriz === 1 && !['seno', 'injertoHueso', 'alveolitis', 'juicio', 'exoCompleja'].includes(p.extra || ''); if (p.extra === 'microtornillo') f.get(Math.floor(d / 10) * 10 + 4)!.cicatriz = 1; if (p.pasos.some(x => x.vecinas)) for (const v of vecinas(d)) if (!cerrado) f.delete(v); this.cerrarEncia([...f.keys()].filter(x => f.get(x)!.cicatriz && (x !== d || cerrado))) }
    this.ponerExtra(p, d)
    for (const t of this.dientes.values()) { t.unida = null; if (nuevo) { t.caras.clear(); t.todo = null; t.raizColor = null; (t.corona.material as THREE.MeshStandardMaterial).color.set('#fbf4e6') } t.sucio = true }
    const a = this.estado(p, d, k - 1), b = this.estado(p, d, k), boca = paso.camara === 'boca'
    this.animar(b.m, b.g, boca ? 0.12 : 0.5, boca ? 1 : 0, paso, d, paso.dura || 2.4, a.m, a.g); this.acercar(d, paso); this.pedir()
  }
  repetir() { const L = this.linea; if (!L?.paso) return; L.t = this.quieto ? L.dura : 0; L.a0 = L.a1; L.o0 = L.o1; this.libre = false; this.acercar(L.d, L.paso); this.pedir() }
  // Para revisar un momento exacto de la animación
  cuadroEn(t: number) { if (this.linea) { this.pausa = true; this.linea.t = t; if (this.viaje) this.viaje.k = Math.min(1, t / 1.1); this.pedir() } }
  salir() { this.enProc = null; this.pausa = false; this.ponerExtra(null, 0); for (const t of this.dientes.values()) t.unida = null; this.montar(null); this.volverABoca(); this.mirar('frente'); this.pedir() }
  // Prótesis: se arma la primera vez que se muestra
  private protesis: { tipo: TipoProtesis; x: Protesis } | null = null; private armadas = new Map<TipoProtesis, Protesis>()
  private enteras: Ajuste[] | null = null // la encía y el hueso con todos los dientes, para volver a dejarlos igual
  // Donde faltan dientes la encía se cierra como un lomo liso. Se calcula una vez por cada combinación.
  private cerradores = new Map<boolean, Cerrador>(); private cerradas = new Map<boolean, { clave: string; reborde: THREE.Mesh }>(); private hechas = new Map<string, { geo: THREE.BufferGeometry; encia: Ajuste; hueso: Ajuste }>(); private sanas = new Map<boolean, Ajuste[]>()
  private cerrarEncia(faltan: number[]) {
    for (const arr of [true, false]) {
      const l = faltan.filter(d => this.dientes.get(d)?.arriba === arr).sort((a, b) => a - b), clave = l.join(), hay = this.cerradas.get(arr); if ((hay?.clave || '') === clave) continue
      const i = arr ? 0 : 1, mallas = [this.partes.encia[i], this.partes.hueso[i]], leer = (m: THREE.Mesh): Ajuste => ({ pos: (this.mapas.get(m)?.base || m.geometry.getAttribute('position').array as Float32Array).slice(), indice: m.geometry.index! }), sanas = this.sanas.get(arr) || mallas.map(leer); this.sanas.set(arr, sanas)
      const poner = (a: Ajuste[]) => mallas.forEach((m, j) => { const g = m.geometry, p = g.getAttribute('position') as THREE.BufferAttribute; (p.array as Float32Array).set(a[j].pos); p.needsUpdate = true; g.setIndex(a[j].indice); g.computeVertexNormals(); this.mapas.delete(m) })
      poner(sanas); for (const t of this.dientes.values()) if (t.arriba === arr) t.sinTapon = l.includes(t.d)
      if (hay) { hay.reborde.removeFromParent(); (hay.reborde.material as THREE.Material).dispose(); this.mapas.delete(hay.reborde); this.cerradas.delete(arr) } if (!l.length) continue
      const k = `${arr}${clave}`; let h = this.hechas.get(k)
      if (!h) { let c = this.cerradores.get(arr); if (!c) { const n = [...this.dientes.keys()].some(d => d > 50); c = cerrador(this.dientes, mallas[0].geometry, n ? (arr ? [55, 54, 53, 52, 51, 61, 62, 63, 64, 65] : [85, 84, 83, 82, 81, 71, 72, 73, 74, 75]) : arr ? ORDEN.map(d => d > 40 ? d - 30 : d - 10) : ORDEN); this.cerradores.set(arr, c) } const x = c(l); h = { geo: x.geo, encia: x.ajustar(mallas[0].geometry, 0.1, true), hueso: x.ajustar(mallas[1].geometry, 1.1, false) }; this.hechas.set(k, h) }
      poner([h.encia, h.hueso]); const r = new THREE.Mesh(h.geo, mucosa((mallas[0].material as THREE.Material).clone())); (arr ? this.arriba : this.abajo).add(r); this.cerradas.set(arr, { clave, reborde: r })
    }
  }
  private montar(tipo: TipoProtesis | null) {
    if ((this.protesis?.tipo || null) === tipo) return
    const mallas = [this.partes.encia[1], this.partes.hueso[1]].map(o => o.geometry), dar = (l: Ajuste[]) => mallas.forEach((g, i) => { const p = g.getAttribute('position') as THREE.BufferAttribute; (p.array as Float32Array).set(l[i].pos); p.needsUpdate = true; g.setIndex(l[i].indice); g.computeVertexNormals() })
    this.enteras ||= mallas.map(g => ({ pos: (g.getAttribute('position').array as Float32Array).slice(), indice: g.index! })); dar(this.enteras)
    const ver = (x: Protesis, si: boolean) => { for (const o of [x.pieza, x.reborde, x.cubeta, ...x.anclas]) { if (si) this.abajo.add(o); else o.removeFromParent() } }
    if (this.protesis) ver(this.protesis.x, false); this.protesis = null; if (!tipo) return
    let x = this.armadas.get(tipo); if (!x) { x = crearProtesis(tipo, this.dientes, this.partes.encia[1], this.partes.hueso[1]); this.armadas.set(tipo, x) }
    dar(x.lisos); ver(x, true); this.protesis = { tipo, x }
  }
  private moverProtesis() {
    const x = this.protesis?.x; if (!x) return; const g = this.gen, sube = Math.max(0, g.protesisLejos)
    x.pieza.visible = g.protesis > 0.01; x.pieza.position.copy(x.centro); x.pieza.position.y += sube; x.pieza.rotation.set(g.vuelco, 0, 0); x.cubeta.visible = false; x.doblar.value = 0; x.capa.visible = g.capa > 0.01; for (const q of x.tornillos) { q.children[0].visible = q.children[1].visible = g.capa > 0.5; q.children[0].position.y = 0 }
    for (const a of x.anclas) { a.visible = g.anclas > 0.01; a.children[0].position.y = (1 - g.anclas) * 30 }
  }
  private marco(t: Diente) {
    const g = t.fijo ||= { c: new THREE.Vector3().setFromMatrixPosition(t.grupo.matrix), oc: new THREE.Vector3(0, t.oc, 0).transformDirection(t.grupo.matrix), ves: t.ves.clone().transformDirection(t.grupo.matrix) }, m = (t.arriba ? this.arriba : this.abajo).matrix
    return { c: g.c.clone().applyMatrix4(m), oc: g.oc.clone().transformDirection(m), ves: g.ves.clone().transformDirection(m) }
  }
  private acercar(d: number, paso: Paso) {
    const t = this.dientes.get(d)!, clave = paso.camara || 'normal'
    if (clave === 'boca') { this.mirar('frente'); return }
    if (clave === 'arco' || clave === 'arcoFrente') { // todo el arco, desde arriba o más de frente
      const s = t.oc, c = new THREE.Vector3(); for (const n of t.arriba ? [16, 13, 11, 21, 23, 26] : [46, 43, 41, 31, 33, 36]) { const q = this.dientes.get(n) || this.dientes.get(n + 40)!; c.add(new THREE.Vector3().setFromMatrixPosition(q.grupo.matrix)) }
      c.divideScalar(6).add(new THREE.Vector3(0, s * (clave === 'arco' ? -1 : paso.general?.protesisLejos ? 13 : 4), clave === 'arco' ? -5 : 0)); const g = new THREE.Vector3(1, 0, 0), a = this.abre; this.abrirA(0.5); if (!t.arriba) c.applyMatrix4(this.abajo.matrix); this.abrirA(a)
      const dir = new THREE.Vector3(clave === 'arco' ? 0.12 : 0.3, 0, 1).normalize().applyAxisAngle(g, t.arriba ? (clave === 'arco' ? 1.05 : 0.5) : clave === 'arco' ? -0.62 : 0.02); this.volar(c, dir, (clave === 'arco' ? (t.arriba ? 142 : 165) : 172) * (this.cam.aspect < 1.1 ? 1.1 / this.cam.aspect : 1)); return
    }
    const abre = this.abre; this.abrirA(0.5); const m = this.marco(t); this.abrirA(abre)
    if (clave === 'atras') { if (this.enProc?.p.sinPieza) { m.c.x = 0; m.ves.set(0, 0, 1) } this.volar(m.c.clone().addScaledVector(m.oc, 3), m.ves.clone().multiplyScalar(-0.75).addScaledVector(m.oc, 1).normalize(), (this.enProc?.p.sinPieza ? 92 : 78) * Math.max(1, 0.9 / this.cam.aspect)); return } // desde adentro de la boca
    if (this.enProc?.p.sinPieza) { m.c.x = 0; m.ves.set(0, 0, 1) } // de frente y centrado
    const del = esDelantero(d), lado = clave === 'lado' || clave === 'raiz', dir = m.ves.clone().multiplyScalar(lado ? 1 : del ? 0.95 : 0.6).addScaledVector(m.oc, this.enProc?.p.sinPieza ? (t.arriba ? -0.02 : -0.32) : lado ? 0.3 : del ? 0.34 : t.arriba ? 1.15 : 0.95).add(new THREE.Vector3(0, 0, del ? 0 : 0.32)).normalize(), chico = this.cam.aspect < 1 ? 1 / this.cam.aspect : 1
    this.volar(m.c.clone().addScaledVector(m.oc, clave === 'raiz' ? -5 : lado ? 1.5 : 4), dir, (lado ? 80 : 74) * Math.min(1.3, chico))
  }

  // ---------- Instrumentos ----------
  // Lleva un instrumento a un punto. `cerca` va de 0 (fuera de cuadro) a 1 (en su lugar).
  private poner(u: Instrumento, p: V3, eje: V3, m: { oc: V3; ves: V3 }, cerca: number, medida?: number) {
    const id = u + (medida ? medida.toFixed(1) : ''); let g = this.kit.get(id); if (!g) { g = crearInstrumento(u, this.mat, medida); this.kit.set(id, g); this.util.add(g) }
    // El mango sale hacia adelante de la boca y hacia un lado, para no tapar el diente
    const lat = Math.abs(m.ves.z), cuerpo = new THREE.Vector3(lat * 1.0, 0, Math.abs(m.ves.x)).addScaledVector(m.ves, 0.06 - 0.62 * Math.abs(m.ves.x)), y = eje.clone().normalize(), x = cuerpo.addScaledVector(y, -cuerpo.dot(y)).normalize()
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y))); g.visible = cerca > 0.002
    // Llega por una curva, girando un poco, y en su lugar tiene el pulso de una mano
    const f = 1 - cerca, z = new THREE.Vector3().crossVectors(x, y), s = this.linea && !this.quieto ? this.linea.t : 0; g.position.copy(p).addScaledVector(y, suave(f * 2.6) * 9 + f * LEJOS * 0.32 + pulso(s, 1) * 0.5).addScaledVector(x, f * LEJOS + pulso(s, 2)).addScaledVector(z, Math.sin(Math.min(1, f) * Math.PI) * 7 + pulso(s, 3))
    g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pulso(s, 4) * 0.14, f * 0.35 + pulso(s, 5) * 0.12, -f * 0.3 + pulso(s, 6) * 0.14))); return g
  }
  // Punto del diente (en mm del propio diente) llevado a la escena
  private enEscena(t: Diente, v: V3) { return v.clone().applyMatrix4(t.grupo.matrix).applyMatrix4((t.arriba ? this.arriba : this.abajo).matrix) }
  // Punto junto a la encía, por delante de los dientes, según qué tan a la izquierda está
  private enArco(d: number, x: number, sube: number, fuera: number) {
    const arr = this.dientes.get(d)!.arriba, l = [...this.dientes.values()].filter(t => t.arriba === arr && t.d % 10 <= 5).map(t => { const m = this.marco(t); return { m, x: m.c.x, p: m.c.clone().addScaledVector(m.ves, t.fondo * 0.82 + fuera).addScaledVector(m.oc, sube) } }).sort((a, b) => a.x - b.x)
    let i = 0; while (i < l.length - 2 && l[i + 1].x < x) i++
    const k = Math.max(0, Math.min(1, (x - l[i].x) / (l[i + 1].x - l[i].x))); return { p: l[i].p.clone().lerp(l[i + 1].p, k), m: { ves: l[i].m.ves.clone().lerp(l[i + 1].m.ves, k).normalize(), oc: l[i].m.oc } }
  }
  private agua(p: V3, dir: V3, t: number) {
    const n = 130; if (!this.gotas) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.gotas = new THREE.Points(g, new THREE.PointsMaterial({ color: '#f2fbff', size: 0.95, map: gotita(), transparent: true, opacity: 0.62, depthWrite: false })); this.gotas.frustumCulled = false; this.esc.add(this.gotas) }
    const a = this.gotas.geometry.getAttribute('position') as THREE.BufferAttribute, azar = (i: number, k: number) => { const v = Math.sin(i * 12.98 + k * 78.2) * 43758.5; return v - Math.floor(v) - 0.5 }
    for (let i = 0; i < n; i++) { const f = (t * 2.2 + i / n) % 1; a.setXYZ(i, p.x + (dir.x * 5 + azar(i, 1) * 9) * f, p.y + (dir.y * 5 + azar(i, 2) * 8) * f - 7 * f * f, p.z + (dir.z * 5 + azar(i, 3) * 6) * f) }
    a.needsUpdate = true; this.gotas.visible = true
  }
  private gesto(paso: Paso, L: Linea) {
    const t = L.t, D = L.dura, T = this.dientes.get(L.d)!, m = this.marco(T), q = T.p, V = THREE.Vector3, sale = (a: number) => 1 - entre(t, a, 0.9) ** 1.4, llega = (a: number) => suelta(Math.max(0, Math.min(1, (t - a) / 0.95))), va = (a: number, b: number) => Math.min(llega(a), sale(b))
    const punto = (h: number) => m.c.clone().addScaledVector(m.oc, h), gira = (g: THREE.Object3D, v: number) => { g.getObjectByName('punta')!.rotation.y = v }, del = esDelantero(L.d), cuello = paso.sitio === 'cuello', ejeFoco = cuello ? m.ves.clone().addScaledVector(m.oc, 0.35).normalize() : del ? m.oc.clone().multiplyScalar(0.8).addScaledVector(m.ves, 0.75).normalize() : m.oc
    const foco = () => cuello ? this.enEscena(T, T.ves.clone().multiplyScalar(T.fondo * 0.9).add(new V(0, T.oc * 1, 0))) : this.enEscena(T, T.foco.clone().addScaledVector(T.dir, -q.hoyo * 2.1)), alrededor = (r: number, a: number) => { const u = new V().crossVectors(ejeFoco, new V(0.3, 0.2, 1)).normalize(), w = new V().crossVectors(ejeFoco, u); return u.multiplyScalar(Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r) }
    const tallar = (X: Diente, a: number, b: number, k: number, cerca: number) => { // rodea el diente mientras lo rebaja
      const M = this.marco(X), an = Math.min(1, k) * 2 * Math.PI, v = new V(Math.cos(an), 0, Math.sin(an)), r = 1 / Math.sqrt((v.dot(X.mes) / (X.ancho * 0.86)) ** 2 + (v.dot(X.ves) / (X.fondo * 0.86)) ** 2)
      gira(this.poner('diamante', this.enEscena(X, v.multiplyScalar(r + 0.35).add(new V(0, X.oc * 1.3, 0))), M.oc, M, cerca), t * 50)
    }
    switch (paso.gesto) {
      case 'fresar': { const w = entre(t, 1.6, 0.3) * (1 - entre(t, 4.1, 0.3)); gira(this.poner('turbina', foco().add(alrededor(Math.min(T.ancho, T.fondo) * (cuello ? 0.2 : 0.3) * w, t * 4.6)).addScaledVector(ejeFoco, 0.15), ejeFoco, m, va(0.6, 4.3)), t * 60); if (w > 0.5) this.agua(foco(), ejeFoco, t); break }
      case 'pulir': { const w = entre(t, 1.5, 0.3) * (1 - entre(t, 3.3, 0.3)); gira(this.poner('copa', foco().add(alrededor(1.7 * w, t * 3.4)).addScaledVector(ejeFoco, 0.3), ejeFoco, m, va(0.6, 3.5)), t * 26); break }
      case 'desgastar': { const s = (t - 1.7) / 2.6, w = Math.max(0, Math.min(1, s)), M = this.marco(T), x = Math.sin(w * Math.PI * 5) * T.ancho * 0.6, e = m.oc.clone().addScaledVector(m.ves, 0.12).normalize(); gira(this.poner('diamante', this.enEscena(T, T.mes.clone().multiplyScalar(x).addScaledVector(T.ves, T.fondo * (0.84 - (x / T.ancho) ** 2 * 0.3) + 0.5).add(new V(0, T.oc * 1.6, 0))), e, M, va(0.6, 4.4)), t * 50); break }
      case 'tallar': tallar(T, 1.7, 5.5, q.tallado, va(0.6, 5.6)); if (t > 1.7 && t < 5.4) this.agua(this.enEscena(T, new V(0, T.oc * T.alto * 0.7, 0)), m.oc, t); break
      case 'tallarVecinas': { const [a, b] = vecinas(L.d).map(v => this.dientes.get(v)!), k1 = entre(t, 1.6, 2.7), k2 = entre(t, 5.2, 2.6); a.p.tallado = k1; b.p.tallado = k2; const cambio = entre(t, 4.4, 0.7); if (cambio <= 0) tallar(a, 0, 0, k1, llega(0.6)); else if (cambio >= 1) tallar(b, 0, 0, k2, sale(8)); else { const A = this.marco(a), B = this.marco(b); gira(this.poner('diamante', this.enEscena(a, new V(a.ancho * 0.86 + 0.35, a.oc * 1.3, 0)).lerp(this.enEscena(b, new V(b.ancho * 0.86 + 0.35, b.oc * 1.3, 0)), cambio).addScaledVector(A.oc, Math.sin(cambio * Math.PI) * 11), A.oc.clone().lerp(B.oc, cambio), A, 1), t * 50) } break }
      case 'fresarHueso': { // baja en tres tiempos, cada vez más hondo
        const h = claves(t, [[2.1, 0], [3, -4], [3.4, -1], [4.2, -7.5], [4.6, -3.5], [5.5, -10.5], [5.8, -10.5], [6.5, 3]]); q.lecho = claves(t, [[2.1, 0], [3, 4], [3.8, 4], [4.2, 7.5], [5.1, 7.5], [5.5, 10.5]]); gira(this.poner('fresa', punto(h - 2), m.oc, m, va(1.1, 6.4)), -t * 13); break }
      case 'atornillar': { const h = claves(t, [[0.5, 46], [1.7, 13], [2.1, 10.5]]), k = Math.max(0, Math.min(1, (t - 2.1) / 2.8)); q.implante = 1; q.implanteLejos = k > 0 ? 10.5 * (1 - (k < 0.1 ? k * k * 5 : k > 0.9 ? 1 - (1 - k) ** 2 * 5 - 0 : k)) : h; if (k >= 1) q.implanteLejos = 0; gira(this.poner('llave', punto(q.implanteLejos - 2.2), m.oc, m, k < 1 ? 1 : sale(5.1)), -q.implanteLejos * 3.8); break }
      case 'apretar': { q.pilar = 1; q.pilarLejos = claves(t, [[0.8, 44], [2.1, 3], [2.7, 0]]); const k = entre(t, 3.6, 1.3); gira(this.poner('llave', punto(1.4), m.oc, m, va(2.6, 5)), k * 9); break }
      case 'bajarCorona': { // una mano la trae con una pinza, la calza y la aprieta
        const h = claves(t, [[0.4, 44], [1.8, 5], [2.2, 3.6], [3, 0]]), l = [...L.fin.keys()].filter(x => L.fin.get(x)!.corona && !L.ini.get(x)!.corona).map(x => this.dientes.get(x)!), G = T.grupo.matrix, r = h > 0 ? viaje(G, T.oc, T.mes, T.ves, h) : null
        for (const X of l) { X.p.corona = 1; X.p.coronaLejos = 0; X.unida = r } const p = new V(0, T.oc * T.alto * 0.86, 0).applyMatrix4(G); if (r) p.applyMatrix4(r); this.poner('pinza', this.enEscena(T, p.applyMatrix4(G.clone().invert())), m.oc, m, 1 - entre(t, Math.min(3.1, D - 0.7), 0.65)); break }
      case 'carilla': { q.carilla = 1; q.carillaLejos = claves(t, [[0.4, 40], [1.8, 5], [2.2, 3.6], [3, 0]]); const e = m.ves.clone().addScaledVector(m.oc, 0.45).normalize(), l = q.carillaLejos; this.poner('aplicador', this.enEscena(T, T.puntoFrente().clone().addScaledVector(T.ves, Math.min(5, l) + 0.3).add(new V(0, T.oc * Math.max(0, l - 3), 0))), e, m, 1 - entre(t, Math.min(3.1, D - 0.7), 0.65)); break }
      case 'limar': case 'conos': { // un conducto a la vez
        const lima = paso.gesto === 'limar', [Li, Co] = T.armarLimas(this.mat), g = lima ? Li : Co, n = g.children.length || 1, u = lima ? (D - 1) / n : 0.55; Li.children.forEach(x => { x.visible = false }); Co.children.forEach(x => { x.visible = false })
        g.children.forEach((x, i) => { const s = t - 0.5 - i * u, o = x.children[0]; let y: number; if (lima) { y = claves(s, [[0, 46], [0.6 * u * 0.5, 9], [u * 0.42, 0], [u * 0.52, 3], [u * 0.62, 0], [u * 0.72, 3], [u * 0.8, 0], [u, 46]]); o.rotation.y = Math.sin(s * 9) * 1.1; x.visible = s > 0 && s < u } else { y = claves(s, [[0, 40], [0.9, 4], [1.5, 0]]); x.visible = s > 0 && q.nervio < 2.96 } o.position.y = y })
        if (lima) q.nervio = 1 + Math.min(1, Math.max(0, (t - 0.5 - u * 0.25) / (n * u - u * 0.45))); break }
      case 'rellenar': { // material por capas y luz azul
        if (cuello) { q.cuello = 1 - entre(t, 1.4, 1.3); q.cuelloRes = entre(t, 1.3, 0.8) } else { q.hoyo = claves(t, [[1.4, 1], [2, 0.5], [2.2, 0.5], [2.8, 0]]); q.resina = entre(t, 1.3, 0.5) } const w = entre(t, 1.3, 0.2) * (1 - entre(t, 2.7, 0.2)), luz = entre(t, 4, 0.25) * (1 - entre(t, 5.1, 0.25))
        if (t < 3.6) this.poner('aplicador', foco().add(alrededor(0.8 * w, t * 5)).addScaledVector(ejeFoco, 0.4), ejeFoco, m, va(0.4, 2.8))
        const g = this.poner('lampara', foco().addScaledVector(ejeFoco, 4), ejeFoco, m, va(3, 5.3)); (g.getObjectByName('luz') as THREE.Sprite).material.opacity = luz * (0.85 + 0.1 * Math.sin(t * 9)); g.getObjectByName('foco')!.visible = luz > 0.05; if (luz > 0) (T.fuera.material as THREE.MeshStandardMaterial).emissive.set('#1a57b8').multiplyScalar(luz * 0.7); break }
      case 'grabar': case 'medicar': { const w = entre(t, 1.2, 0.3) * (1 - entre(t, D - 1.6, 0.3)); if (paso.gesto === 'grabar') q.grabado = entre(t, 1.3, 1.2); this.poner('jeringa', foco().add(alrededor(1.5 * w, t * 4)).addScaledVector(ejeFoco, 0.4), ejeFoco, m, va(0.4, D - 1.4)); break }
      case 'sellar': { q.grabado = 1 - entre(t, 0.1, 0.5); q.sellante = entre(t, 1.5, 1.2); const w = entre(t, 1.3, 0.2) * (1 - entre(t, 2.7, 0.2)), luz = entre(t, 4, 0.25) * (1 - entre(t, 5.1, 0.25)); if (t < 3.6) this.poner('aplicador', foco().add(alrededor(1.5 * w, t * 5)).addScaledVector(ejeFoco, 0.4), ejeFoco, m, va(0.4, 2.8))
        const g = this.poner('lampara', foco().addScaledVector(ejeFoco, 4), ejeFoco, m, va(3, 5.3)); (g.getObjectByName('luz') as THREE.Sprite).material.opacity = luz * 0.9; g.getObjectByName('foco')!.visible = luz > 0.05; if (luz > 0) (T.fuera.material as THREE.MeshStandardMaterial).emissive.set('#1a57b8').multiplyScalar(luz * 0.7); break }
      case 'cepillar': { const k = Math.max(0, Math.min(1, (t - 1.2) / (D - 2.4))), x = 16 - 32 * k; this.gen.barrido = t < 1.2 ? 24 : k >= 1 ? -30 : x - 2 - k * 3; const w = this.enArco(L.d, x, 1.6 + 0.8 * Math.sin(t * 11), 0.2), e = w.m.ves.clone().multiplyScalar(0.5).addScaledVector(w.m.oc, 0.87), g = this.poner('cepillo', w.p, e, { ves: m.ves, oc: m.oc }, va(0.4, D - 1.2)); g.position.x += Math.sin(t * 24) * 0.7; break }
      case 'moverProtesis': { const x = this.protesis!.x, w = entre(t, 0.5, 0.4) * (1 - entre(t, D - 0.7, 0.6)); x.pieza.position.y += Math.abs(Math.sin(t * 2.6)) * 2.6 * w; x.pieza.rotation.z = Math.sin(t * 2.6) * 0.07 * w; break }
      case 'ponerCapa': { const x = this.protesis!.x, l = [46, 44, 42, 31, 33, 35, 36], u = Math.max(0, Math.min(5.999, (t - 1.4) / (D - 3) * 6)), i = Math.floor(u), en = (d: number) => new THREE.Vector3().setFromMatrixPosition(this.dientes.get(d)!.grupo.matrix).add(new THREE.Vector3(0, 0.4, 0)); this.abajo.updateMatrixWorld(true); const p = en(l[i]).lerp(en(l[i + 1]), u - i), h = x.pieza.children[0].localToWorld(p.clone()), n = x.pieza.children[0].localToWorld(p.clone().add(new THREE.Vector3(0, -1, 0))).sub(h); x.capa.visible = t > 1.3; const k = entre(t, 1.3, D - 2.9), mt = x.capa.material as THREE.MeshStandardMaterial; mt.transparent = true; mt.opacity = 0.15 + 0.85 * k; this.poner('aplicador', h.addScaledVector(n, 1.4), n, m, va(0.4, D - 1.3)); break }
      case 'atornillarProtesis': this.protesis!.x.tornillos.forEach((g, i) => { const a = 0.7 + i * 1.25, k = Math.max(0, Math.min(1, (t - a) / 1.1)), o = g.children[0], X = this.dientes.get(CASOS.hibrida.pilares[i])!, M = this.marco(X); o.visible = t > a; o.position.y = (1 - k) * 22; o.rotation.y = -(1 - k) * 16; g.children[1].visible = t > D - 0.9; if (t > a && t < a + 1.35) this.poner('llave', this.enEscena(X, new THREE.Vector3(0, X.alto + 0.8 + o.position.y, 0)), M.oc, M, t < a + 1 ? 1 : 1 - entre(t, a + 1, 0.35)).getObjectByName('punta')!.rotation.y = o.rotation.y }); break
      case 'escanear': { const x = claves(t, [[1.5, -9], [2.5, 9], [3.5, -9], [4.2, 4]]), mes = this.enEscena(T, T.mes).sub(m.c).normalize(), g = this.poner('escaner', punto(T.alto + 2.6).addScaledVector(mes, x), m.oc, m, va(0.5, 4.3)), l = g.getObjectByName('luz')!; l.visible = t > 1.4 && t < 4.3; l.scale.x = 11; break }
      case 'luxar': { const f = entre(t, 1.9, 0.7) * (1 - entre(t, 4.9, 0.5)); q.ladeo = Math.sin((t - 1.9) * 4.4) * f * (0.05 + 0.07 * entre(t, 2, 2.6)); this.tenaza(T, m, llega(0.4), 1 - entre(t, 1.3, 0.5)); break }
      case 'sacar': q.sube = claves(t, [[0.4, 2.2], [1.6, 12], [3, 60]]); q.ver = 1; q.ladeo = 0.1 * Math.sin(t * 3) * (1 - entre(t, 1.2, 0.6)); this.tenaza(T, m, 1, 0); if (q.sube > 58) q.ver = 0; break
      case 'barrer': case 'pulirArco': { const b = paso.gesto === 'barrer', a0 = 1.5, a1 = D - 1.3, k = Math.max(0, Math.min(1, (t - a0) / (a1 - a0))), x = 17 - 34 * k; if (b) this.gen.barrido = t < a0 ? 24 : k >= 1 ? -30 : x - 0.5 - k * 3; else this.gen.barrido = 99
        const w = this.enArco(L.d, x, b ? 2.2 + 0.7 * Math.sin(t * 7) : 4.4 + 1.6 * Math.sin(t * 5), b ? 0.2 : 0.5), e = b ? w.m.ves.clone().multiplyScalar(0.3).addScaledVector(w.m.oc, 0.95) : w.m.ves.clone().multiplyScalar(0.5).addScaledVector(w.m.oc, 0.87), g = this.poner(b ? 'ultrasonido' : 'copa', w.p, e, { ves: m.ves, oc: m.oc }, va(0.5, a1)); if (b) { g.position.x += Math.sin(t * 90) * 0.06; if (k > 0 && k < 1) this.agua(w.p, w.m.ves, t) } else gira(g, t * 26); break }
      case 'gel': { const k = Math.max(0, Math.min(1, (t - 1.5) / 3.6)), x = 19 - 38 * k; for (const X of this.dientes.values()) if (this.conGel(X, L.d)) X.p.gel = t < 1.4 ? 0 : suave((this.marco(X).c.x - x + 2) / 4); const w = this.enArco(L.d, x, 5, 0.8); this.poner('aplicador', w.p, w.m.ves.clone().multiplyScalar(0.35).add(w.m.oc), { ves: m.ves, oc: m.oc }, va(0.5, 5.2)); break }
      case 'molde': { const x = this.protesis!.x, h = claves(t, [[0.5, 70], [2, 6], [2.6, 0], [4.2, 0], [4.7, 6], [6, 74]]); x.cubeta.visible = h < 73; x.cubeta.position.copy(x.centro); x.cubeta.position.y += h; x.cubeta.rotation.x = claves(t, [[1, 0.16], [2.4, 0], [4.3, 0], [5.4, 0.12]]); break }
      case 'mostrarProtesis': { const x = this.protesis!.x, G = L.g1; this.gen.protesis = 1; x.pieza.visible = true; const k = entre(t, 0.4, 1.7), h = 80 + (G.protesisLejos - 80) * k; x.pieza.position.y = x.centro.y + h; x.pieza.rotation.set(G.vuelco * entre(t, 1.2, 1.4), Math.sin(Math.max(0, t - 1.4) / (D - 1.4) * Math.PI * 2) * 0.42 * k, 0); break }
      case 'doblarProtesis': { const x = this.protesis!.x, w = entre(t, 0.9, 0.5) * (1 - entre(t, D - 1, 0.7)); x.doblar.value = Math.sin((t - 0.9) * 3.1) * 0.62 * w; break }
      case 'ponerProtesis': { const x = this.protesis!.x, a = L.g0.protesisLejos, h = claves(t, [[0.4, a], [1.7, 5], [2.1, 4], [2.8, 0]]); x.pieza.visible = true; x.pieza.position.y = x.centro.y + h; x.pieza.rotation.x = L.g0.vuelco * (1 - entre(t, 0.3, 1.1)); if (this.protesis!.tipo === 'flexible') x.doblar.value = -0.16 * entre(t, 1.7, 0.5) * (1 - entre(t, 2.4, 0.4)); break }
      case 'ponerImplantes': (this.protesis ? CASOS[this.protesis.tipo].pilares : vecinas(L.d)).forEach((d, i) => { const X = this.dientes.get(d)!, a = 1 + i * 1.7, k = Math.max(0, Math.min(1, (t - a - 0.7) / 0.95)), h = t < a + 0.7 ? claves(t, [[a, 46], [a + 0.7, 10.5]]) : 10.5 * (1 - k); X.p.implante = t > a ? 1 : 0; X.p.implanteLejos = h; const M = this.marco(X); if (t > a && t < a + 2.1) this.poner('llave', M.c.clone().addScaledVector(M.oc, h - 2.2), M.oc, M, t < a + 1.65 ? 1 : 1 - entre(t, a + 1.65, 0.45)).getObjectByName('punta')!.rotation.y = -h * 3.8 }); break
      case 'ponerAnclas': this.protesis!.x.anclas.forEach((o, i) => { const a = 0.7 + i * 0.9, k = entre(t, a, 1.3); o.visible = t > a; o.children[0].position.y = (1 - k) * 34; o.children[0].rotation.y = (1 - k) * 14 }); break
      case 'retirarGel': for (const X of this.dientes.values()) if (this.conGel(X, L.d)) X.p.gel = 1 - entre(t, 0.4, 0.9); break
    }
  }
  private tenaza(T: Diente, m: { c: V3; oc: V3; ves: V3 }, cerca: number, abre: number) {
    const o = new THREE.Object3D(); T.mover(o); o.updateMatrix(); const M = o.matrix, v = new THREE.Vector3(0, T.oc * T.alto * 0.42, 0).applyMatrix4(M), eje = this.enEscena(T, new THREE.Vector3(0, T.oc, 0).applyMatrix4(M)).sub(this.enEscena(T, new THREE.Vector3().applyMatrix4(M)))
    const g = this.poner('forceps', this.enEscena(T, v), eje, m, cerca, T.fondo * 0.98); g.getObjectByName('a')!.rotation.x = -abre * 0.16; g.getObjectByName('b')!.rotation.x = abre * 0.16
  }

  // ---------- Cámara ----------
  mirar(v: VistaBoca, ya = false) {
    this.ultima = v; const estrecho = this.cam.aspect < 0.95 ? 0.95 / this.cam.aspect : 1
    const c = v === 'superior' ? new THREE.Vector3(0, 6, 24) : v === 'inferior' ? new THREE.Vector3(0, -14, 20) : new THREE.Vector3(0, -4, 20), d = { frente: [0, 0.03, 1], derecha: [-1, 0.03, 0.35], izquierda: [1, 0.03, 0.35], superior: [0, -1, 0.3], inferior: [0, 1, 0.62] }[v]
    this.volar(c, new THREE.Vector3(...d as [number, number, number]).normalize(), (v === 'superior' || v === 'inferior' ? 165 : 205) * estrecho); if (ya) { const x = this.viaje!; this.cam.position.copy(x.hasta); this.ctrl.target.copy(x.t1); this.viaje = null; this.ctrl.update() }
  }
  zoom(k: number) { this.viaje = null; const d = this.cam.position.clone().sub(this.ctrl.target); d.setLength(Math.min(420, Math.max(40, d.length() / k))); this.cam.position.copy(this.ctrl.target).add(d); this.ctrl.update(); this.pedir() }
  private libre = false
  private volar(c: V3, dir: V3, dist: number) { this.viaje = { desde: this.cam.position.clone(), hasta: c.clone().addScaledVector(dir, dist), t0: this.ctrl.target.clone(), t1: c.clone(), k: 0 }; if (this.quieto) this.viaje.k = 1; this.pedir() }
  private abrirA(a: number) { this.abajo.rotation.x = a; this.abajo.position.copy(CONDILO).sub(CONDILO.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), a)); this.abajo.updateMatrix() }

  // ---------- Dibujo ----------
  private pedir() { if (!this.cuadro && this.vivo) this.cuadro = requestAnimationFrame(t => { this.cuadro = 0; this.pintar(t) }) }
  private pintar(ahora: number) {
    const ms = ahora - this.antes, dt = Math.min(0.09, ms / 1000); this.antes = ahora; this.reloj += dt; if (this.moviendo) this.medir(ms)
    let sigue = false; const L = this.linea
    if (L) {
      if (!this.pausa) { L.t = Math.min(L.dura, L.t + dt); if (L.t < L.dura) sigue = true }
      if (sigue || this.pausa || !this.puesta || this.puesta.L !== L || this.puesta.t !== L.t) { this.aplicar(L); this.puesta = { L, t: L.t } }
    }
    const huella = [this.gen.sarro, this.gen.blanco, this.gen.sarro ? this.gen.barrido : 0].join(), pintaTodo = huella !== this.huella; this.huella = huella; const deArriba = this.enProc && this.otra < 1 ? this.dientes.get(this.enProc.d)!.arriba : null
    for (const t of this.dientes.values()) { t.velo = deArriba === null || t.arriba === deArriba ? 1 : this.otra; if (t.grupo.parent!.visible || t.sucio || t.velo > 0) t.pintar(this.gen, this.mat, pintaTodo && t.velo > 0); t.mirarSello(this.cam.position, !this.enProc && !this.orto && !this.perio && t.velo > 0.5 && Math.max(t.p.ver, t.p.corona) > 0.5) }
    const alpha = (o: THREE.Mesh, a: number, orden: number) => { const m = o.material as THREE.MeshStandardMaterial, t = a < 0.995; o.visible = a > 0.02; m.opacity = a; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true } m.depthWrite = !t; o.renderOrder = t ? orden : 0 }
    // En un procedimiento la arcada contraria se desvanece para no estorbar
    const e = this.enProc, vA = deArriba === false ? this.otra : 1, vB = deArriba === true ? this.otra : 1; this.arriba.visible = vA > 0.01 && (!!e || this.ultima !== 'inferior'); this.abajo.visible = vB > 0.01 && (!!e || this.ultima !== 'superior')
    this.partes.encia.forEach((o, i) => { alpha(o, this.gen.encia * (i ? vB : vA), 6); (o.material as THREE.MeshStandardMaterial).color.copy(ENCIA).lerp(INFLAMADA, this.gen.inflamada * 0.75) }); this.partes.hueso.forEach((o, i) => alpha(o, this.gen.hueso * (i ? vB : vA * suave((1 - this.gen.encia) * 5)), 5)); /* el de arriba asoma sobre la encía: solo se ve al transparentarla */ for (const [arr, x] of this.cerradas) { alpha(x.reborde, this.gen.encia * (arr ? vA : vB), 6); (x.reborde.material as THREE.MeshStandardMaterial).color.copy(ENCIA).lerp(INFLAMADA, this.gen.inflamada * 0.75) } alpha(this.partes.craneo, this.gen.hueso * (e ? this.otra : 1), 5); alpha(this.partes.lengua, (e ? this.otra : 1) * suave(this.gen.encia * 2 - 0.6), 4)
    if (this.protesis) { const o = this.protesis.x.reborde; alpha(o, this.gen.encia, 6); (o.material as THREE.MeshStandardMaterial).color.copy(ENCIA) }
    this.mat.tapon.opacity = Math.max(0.35, this.gen.encia); if (this.mat.tapon.transparent !== this.gen.encia < 0.99) { this.mat.tapon.transparent = this.gen.encia < 0.99; this.mat.tapon.needsUpdate = true } this.mat.tapon.depthWrite = this.gen.encia > 0.6
    for (const o of this.senales) o.children[0].visible = this.gen.encia < 0.9 // los sacos se ven con la encía transparente
    if (this.viaje) { const v = this.viaje; if (!this.pausa) v.k = Math.min(1, v.k + dt / 1.1); const s = suave(v.k), t = v.t0.clone().lerp(v.t1, s), a = v.desde.clone().sub(v.t0), b = v.hasta.clone().sub(v.t1), l = a.length() + (b.length() - a.length()) * s, o = new THREE.Spherical().setFromVector3(a), q = new THREE.Spherical().setFromVector3(b); let dth = q.theta - o.theta; dth -= Math.round(dth / (2 * Math.PI)) * 2 * Math.PI; this.cam.position.copy(t).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(l, o.phi + (q.phi - o.phi) * s, o.theta + dth * s))); this.ctrl.target.copy(t); const fin = v.k >= 1; if (fin) this.viaje = null; this.ctrl.update(); sigue = true }
    else if (L?.paso && !this.libre && !this.quieto && !this.pausa && L.t < L.dura && L.paso.camara !== 'boca') { const w = Math.cos(L.t / L.dura * Math.PI * 2) * 0.05 * dt, o = this.cam.position.clone().sub(this.ctrl.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), w); this.cam.position.copy(this.ctrl.target).add(o) } // gira apenas, para dar profundidad
    if (this.ctrl.update()) sigue = true // la vista frena suave al soltar
    this.escala(this.quedate ? this.nitido : this.movil); this.r.render(this.esc, this.cam); this.etiquetar(); this.moviendo = sigue
    clearTimeout(this.reposo); if (sigue) this.pedir(); else if (!this.quedate) this.reposo = setTimeout(() => { this.quedate = true; this.pedir() }, 140)
    this.quedate = false
  }
  private moviendo = false; private quedate = false; private huella = ''; private puesta: { L: Linea; t: number } | null = null
  private etiquetar() {
    if (!this.alEtiquetas) return
    if (this.enProc || this.orto) { this.alEtiquetas([]); return }
    const l: Etiqueta[] = [], w = this.caja.clientWidth, h = this.caja.clientHeight
    for (const t of this.dientes.values()) { if (!t.grupo.parent!.visible || !this.conEtiqueta(t.d)) continue; const m = this.marco(t), p = m.c.clone().addScaledVector(m.ves, 6.5).addScaledVector(m.oc, t.alto * 0.35), haciaCam = this.cam.position.clone().sub(p).normalize(), q = p.project(this.cam); l.push({ d: t.d, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h, atras: m.ves.clone().addScaledVector(m.oc, 0.6).dot(haciaCam) < 0.12 }) }
    this.alEtiquetas(l)
  }
  soltar() { this.vivo = false; this.ponerExtra(null, 0); for (const x of this.armadas.values()) x.soltar(); cancelAnimationFrame(this.cuadro); clearTimeout(this.reposo); this.ob.disconnect(); this.ctrl.dispose(); this.esc.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }); for (const t of this.dientes.values()) t.sellar(null); this.fondo.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove() }
}
