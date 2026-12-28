// La boca real del paciente: su escaneo STL, con las prestaciones y los logos sobre sus propios dientes.
// Funciona con las mismas órdenes que EscenaBoca, para que la pantalla sea la misma.
import * as THREE from 'three'
import { TrackballControls } from 'three/addons/controls/TrackballControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { logosDe, texturaDe } from './logos'
import { esDelantero } from './procedimientos'
import type { BocaPaciente } from './estado'
import type { Etiqueta, VistaBoca } from './escena'

type V3 = THREE.Vector3
export type Punto = [number, number, number]
export type Piezas = Record<string, Punto> // dónde está cada diente, en las coordenadas del archivo
export const GUIA = { arriba: [17, 13, 11, 23, 27], abajo: [47, 43, 41, 33, 37] }
const ANCHO = { arriba: [0, 8.5, 6.6, 7.6, 7, 6.8, 10.3, 9.8, 8.8], abajo: [0, 5.3, 5.8, 6.8, 7, 7.1, 11.2, 10.5, 10] } // mm promedio, de los centrales a las muelas
const esArriba = (d: number) => d < 30, ancho = (d: number) => (esArriba(d) ? ANCHO.arriba : ANCHO.abajo)[d % 10], fila = (arr: boolean) => { const [a, b] = arr ? [10, 20] : [40, 30]; return [7, 6, 5, 4, 3, 2, 1].map(n => a + n).concat([1, 2, 3, 4, 5, 6, 7].map(n => b + n)) }

// El STL trae cada triángulo suelto: se juntan los puntos iguales para que la superficie se vea suave
function suavizar(g: THREE.BufferGeometry) {
  g.computeVertexNormals(); const a = g.getAttribute('position').array as Float32Array, N = g.getAttribute('normal').array as Float32Array, n = a.length / 3; let cap = 1; while (cap < n * 2) cap <<= 1
  const tabla = new Int32Array(cap).fill(-1), de = new Int32Array(n), S = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const x = Math.round(a[i * 3] * 200), y = Math.round(a[i * 3 + 1] * 200), z = Math.round(a[i * 3 + 2] * 200); let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1)
    for (;;) { const j = tabla[h]; if (j < 0) { tabla[h] = i; de[i] = i; break } if (Math.round(a[j * 3] * 200) === x && Math.round(a[j * 3 + 1] * 200) === y && Math.round(a[j * 3 + 2] * 200) === z) { de[i] = j; break } h = (h + 1) & (cap - 1) }
    for (let k = 0; k < 3; k++) S[de[i] * 3 + k] += N[i * 3 + k] }
  for (let i = 0; i < n; i++) { const j = de[i] * 3, l = Math.hypot(S[j], S[j + 1], S[j + 2]) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] = S[j + k] / l }
}

export class EscenaReal {
  conEtiqueta: (d: number) => boolean = () => true; alTocar?: (d: number | null) => void; alEtiquetas?: (l: Etiqueta[]) => void; alPunto?: ((p: Punto) => void) | null = null
  private r: THREE.WebGLRenderer; private esc = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(27, 1, 1, 3000); private ctrl: TrackballControls; private luz = new THREE.Group(); private mallas: THREE.Mesh[] = []; private marcas = new THREE.Group(); private sellos = new Map<number, { g: THREE.Group; clave: string }>()
  private centro = new THREE.Vector3(); private tam = 60; private piezas = new Map<number, { p: V3; ves: V3; oc: V3 }>(); private x = new THREE.Vector3(1, 0, 0); private y = new THREE.Vector3(0, 0, 1); private z = new THREE.Vector3(0, -1, 0); private boca: BocaPaciente = {}; private lado: ('arriba' | 'abajo' | null)[] = []
  private cuadro = 0; private vivo = true; private ob: ResizeObserver; private toque: [number, number] | null = null; private fondo: THREE.Texture; private abajoEn: (e: PointerEvent) => void; private hasta = 0
  static async crear(caja: HTMLElement, mallas: Float32Array[]) { return new EscenaReal(caja, mallas) }
  private constructor(private caja: HTMLElement, lista: Float32Array[]) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.08
    const L = this.r.domElement; L.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;outline:none'; caja.prepend(L)
    const pm = new THREE.PMREMGenerator(this.r); this.fondo = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); this.esc.environment = this.fondo; this.esc.environmentIntensity = 0.7
    const l1 = new THREE.DirectionalLight(0xffffff, 1.9), l2 = new THREE.DirectionalLight(0xdfeeff, 0.6); l1.position.set(-0.6, 0.9, 1); l2.position.set(1, -0.5, 0.5); this.luz.add(l1, l2, l1.target, l2.target); this.esc.add(this.luz, this.marcas)
    const todo = new THREE.Box3()
    for (const t of lista) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t.slice(), 3)); g.computeBoundingBox(); todo.union(g.boundingBox!); this.mallas.push(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#f6ebdc', roughness: 0.36, side: THREE.DoubleSide }))) }
    todo.getCenter(this.centro); this.tam = Math.max(20, todo.getSize(new THREE.Vector3()).length())
    for (const m of this.mallas) { m.geometry.translate(-this.centro.x, -this.centro.y, -this.centro.z); suavizar(m.geometry); m.geometry.computeBoundingSphere(); this.esc.add(m) }
    this.ctrl = new TrackballControls(this.cam, L); this.ctrl.rotateSpeed = 3.2; this.ctrl.zoomSpeed = 1.1; this.ctrl.panSpeed = 0.7; this.ctrl.dynamicDampingFactor = 0.18; this.ctrl.minDistance = this.tam * 0.35; this.ctrl.maxDistance = this.tam * 6; this.ctrl.addEventListener('change', () => this.pedir())
    const sigue = () => { this.hasta = performance.now() + 900; this.pedir() }
    this.abajoEn = e => { this.toque = [e.clientX, e.clientY]; sigue() }; L.addEventListener('pointerdown', this.abajoEn); L.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') sigue() }); L.addEventListener('wheel', sigue, { passive: true })
    L.addEventListener('pointerup', e => { sigue(); const t = this.toque; this.toque = null; if (!t || Math.hypot(e.clientX - t[0], e.clientY - t[1]) > 5) return; const p = this.bajo(e); if (this.alPunto) { if (p) { const q = p.clone().add(this.centro); this.alPunto([q.x, q.y, q.z]) } } else this.alTocar?.(p && this.cercana(p)) })
    this.ob = new ResizeObserver(() => { const w = caja.clientWidth, h = caja.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.ctrl.handleResize(); this.pedir() }); this.ob.observe(caja); this.mirar('frente')
  }
  private bajo(e: PointerEvent): V3 | null { const r = this.caja.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam); return rc.intersectObjects(this.mallas.filter(m => m.visible), false)[0]?.point || null }
  private cercana(p: V3): number | null { let d: number | null = null, menor = 1e9; for (const [k, x] of this.piezas) { const a = p.clone().sub(x.p), n = Math.hypot(a.dot(x.oc) * 0.45, a.clone().addScaledVector(x.oc, -a.dot(x.oc)).length()); if (n < ancho(k) * 0.75 && n < menor) { menor = n; d = k } } return d }
  private rayo(de: V3, hacia: V3, arr: boolean, lejos: number): V3 | null { const rc = new THREE.Raycaster(de, hacia.clone().normalize(), 0, lejos), l = this.mallas.filter((_, i) => !this.lado[i] || this.lado[i] === (arr ? 'arriba' : 'abajo')); return rc.intersectObjects(l, false)[0]?.point || null }

  // Con cinco toques (segunda muela, canino, central, canino, segunda muela) se ubican los demás según el ancho promedio de cada diente
  ubicar(arr: boolean, puntos: Punto[]): Piezas {
    const p = puntos.map(q => new THREE.Vector3(...q).sub(this.centro)), x = p[4].clone().sub(p[0]).normalize(), medio = p[0].clone().lerp(p[4], 0.5), z = p[2].clone().sub(medio); z.addScaledVector(x, -z.dot(x)).normalize(); const y = z.clone().cross(x), oc = y.multiplyScalar(arr ? -1 : 1)
    const l = fila(arr), s: number[] = []; l.forEach((d, i) => s.push(i ? s[i - 1] + (ancho(l[i - 1]) + ancho(d)) / 2 : 0)); const guia = GUIA[arr ? 'arriba' : 'abajo'].map(d => l.indexOf(d)), curva = new THREE.CatmullRomCurve3(p, false, 'centripetal'), r: Piezas = {}
    this.lado = this.mallas.map((_, i) => this.lado[i] ?? null); const mia = this.mallaDe(p[2]); if (this.mallas.length > 1 && mia >= 0) this.lado[mia] = arr ? 'arriba' : 'abajo'
    const tramo = (b: number, t: number) => { const N = 80, L = [0], P = Array.from({ length: N + 1 }, (_, k) => curva.getPoint((b + k / N) / 4)); for (let k = 1; k <= N; k++) L.push(L[k - 1] + P[k].distanceTo(P[k - 1])); return P[Math.max(0, L.findIndex(v => v >= t * L[N]))] } // por largo real
    l.forEach((d, i) => { const k = guia.indexOf(i); let q: V3; if (k >= 0) q = p[k]; else { const b = guia.findIndex(g => g > i), t = (s[i] - s[guia[b - 1]]) / (s[guia[b]] - s[guia[b - 1]]), c = tramo(b - 1, t); q = this.apoyar(c, oc, x, z, arr) } q = q.clone().add(this.centro); r[d] = [q.x, q.y, q.z] })
    return r
  }
  // Baja el punto a la superficie probando varios rayos: el escaneo puede traer huecos y uno solo pasaría de largo
  private apoyar(c: V3, oc: V3, x: V3, z: V3, arr: boolean): V3 {
    const h: number[] = []; for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = this.rayo(c.clone().addScaledVector(x, i).addScaledVector(z, j).addScaledVector(oc, 6), oc.clone().negate(), arr, 11); if (r) h.push(r.sub(c).dot(oc)) }
    h.sort((a, b) => a - b); return h.length ? c.clone().addScaledVector(oc, h[h.length >> 1]) : c
  }
  private mallaDe(p: V3) { let r = -1, m = 1e9; this.mallas.forEach((o, i) => { const a = o.geometry.getAttribute('position').array; for (let k = 0; k < a.length; k += 9) { const d = (a[k] - p.x) ** 2 + (a[k + 1] - p.y) ** 2 + (a[k + 2] - p.z) ** 2; if (d < m) { m = d; r = i } } }); return r }
  ponerPiezas(l: Piezas) {
    const antes = this.piezas.size, P = new Map(Object.entries(l).map(([d, q]) => [Number(d), new THREE.Vector3(...q).sub(this.centro)])); this.piezas.clear(); this.lado = this.mallas.map(() => null)
    let orientado = false
    for (const arr of [true, false]) {
      const f = fila(arr).filter(d => P.has(d)); if (f.length < 5) continue
      const x = P.get(f[f.length - 1])!.clone().sub(P.get(f[0])!).normalize(), medio = P.get(f[0])!.clone().lerp(P.get(f[f.length - 1])!, 0.5), frente = f.reduce((a, b) => b % 10 < a % 10 ? b : a), z = P.get(frente)!.clone().sub(medio); z.addScaledVector(x, -z.dot(x)).normalize(); const y = z.clone().cross(x).normalize()
      if (!orientado) { this.x.copy(x); this.y.copy(y); this.z.copy(z); orientado = true }
      if (this.mallas.length > 1) { const m = this.mallaDe(P.get(frente)!); if (m >= 0) this.lado[m] = arr ? 'arriba' : 'abajo' }
      const oc = y.clone().multiplyScalar(arr ? -1 : 1), centro = medio.clone().addScaledVector(z, 12)
      f.forEach((d, i) => { const t = P.get(f[Math.min(f.length - 1, i + 1)])!.clone().sub(P.get(f[Math.max(0, i - 1)])!), ves = t.cross(y).normalize(), p = P.get(d)!; if (ves.dot(p.clone().sub(centro)) < 0) ves.negate(); ves.addScaledVector(oc, -ves.dot(oc)).normalize(); this.piezas.set(d, { p, ves, oc }) })
    }
    for (const s of this.sellos.values()) this.borrar(s.g); this.sellos.clear(); this.pintarLogos(); if (orientado && !antes) this.mirar('frente'); this.pedir()
  }
  // Puntos tocados mientras se ubican los dientes
  ponerMarcas(l: Punto[]) { this.marcas.children.slice().forEach(o => { o.removeFromParent(); (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose() }); for (const q of l) { const o = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 14), new THREE.MeshStandardMaterial({ color: '#0596af', roughness: 0.3 })); o.position.set(...q).sub(this.centro); this.marcas.add(o) } this.pedir() }
  ponerBoca(b: BocaPaciente) { this.boca = b; this.pintarLogos(); this.pedir() }
  private borrar(g: THREE.Group) { g.removeFromParent(); g.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); const m = o.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose() } }) }
  private pintarLogos() {
    for (const [d, q] of this.piezas) {
      const logos = logosDe((this.boca[String(d)] || []).filter(m => !m.zona && !/^ausente$/i.test(m.nombre))), clave = JSON.stringify(logos), ya = this.sellos.get(d); if (ya?.clave === clave) continue
      if (ya) this.borrar(ya.g); const g = new THREE.Group(); this.sellos.set(d, { g, clave }); if (!logos.length) continue
      const mat = new THREE.MeshStandardMaterial({ map: texturaDe(logos), transparent: true, roughness: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }), arr = esArriba(d), del = esDelantero(d), lado = Math.max(4.6, ancho(d) * 0.82)
      const hondo = del ? 4 : 2.6, h = this.rayo(q.p.clone().addScaledVector(q.oc, -hondo).addScaledVector(q.ves, 11), q.ves.clone().negate(), arr, 18); if (h) { const m = new THREE.Mesh(this.trozo(h, q.ves, this.y, lado), mat); m.renderOrder = 5; m.name = 'frente'; g.add(m) }
      if (!del) { const m = new THREE.Mesh(this.trozo(q.p, q.oc, arr ? this.z : this.z.clone().negate(), lado), mat); m.renderOrder = 5; m.name = 'masticar'; g.add(m) }
      this.esc.add(g)
    }
    for (const [d, s] of this.sellos) if (!this.piezas.has(d)) { this.borrar(s.g); this.sellos.delete(d) }
  }
  // La superficie del escaneo alrededor de un punto, con el dibujo proyectado derecho para quien la mira de frente
  private trozo(c: V3, hacia: V3, arriba: V3, lado: number) {
    const eje = arriba.clone().addScaledVector(hacia, -arriba.dot(hacia)).normalize(), der = eje.clone().cross(hacia), P: number[] = [], N: number[] = [], U: number[] = [], r2 = (lado * 0.95) ** 2, v = new THREE.Vector3()
    for (const m of this.mallas) { const a = m.geometry.getAttribute('position').array, n = m.geometry.getAttribute('normal').array
      for (let i = 0; i < a.length; i += 9) { const x = a[i] - c.x, y = a[i + 1] - c.y, z = a[i + 2] - c.z; if (x * x + y * y + z * z > r2 || n[i] * hacia.x + n[i + 1] * hacia.y + n[i + 2] * hacia.z < 0.12) continue
        for (let k = 0; k < 9; k += 3) { P.push(a[i + k] + n[i] * 0.09, a[i + k + 1] + n[i + 1] * 0.09, a[i + k + 2] + n[i + 2] * 0.09); N.push(n[i], n[i + 1], n[i + 2]); v.set(a[i + k], a[i + k + 1], a[i + k + 2]).sub(c); U.push(v.dot(der) / lado + 0.5, v.dot(eje) / lado + 0.5) } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g
  }
  // Al ubicar una arcada se ve solo su archivo
  private sola: number | null = null
  soloMalla(i: number | null) { if (this.sola === i) return; this.sola = i; this.mallas.forEach((m, k) => { m.visible = i === null || k === i }); this.pedir() }
  mirar(v: VistaBoca) {
    const m = (a: number, b: number, c: number) => this.x.clone().multiplyScalar(a).addScaledVector(this.y, b).addScaledVector(this.z, c).normalize(), dir = v === 'frente' ? m(0, 0.12, 1) : v === 'derecha' ? m(-1, 0.1, 0.45) : v === 'izquierda' ? m(1, 0.1, 0.45) : v === 'superior' ? m(0, -1, 0.05) : m(0, 1, 0.05)
    this.mallas.forEach((o, i) => { o.visible = this.sola !== null ? i === this.sola : !(v === 'superior' && this.lado[i] === 'abajo') && !(v === 'inferior' && this.lado[i] === 'arriba') })
    this.ctrl.target.set(0, 0, 0); this.cam.position.copy(dir).multiplyScalar(this.tam * 1.75 * Math.max(1, 1.05 / (this.cam.aspect || 1))); this.cam.up.copy(v === 'superior' ? this.z : v === 'inferior' ? this.z.clone().negate() : this.y); this.cam.lookAt(0, 0, 0); this.ctrl.update(); this.pedir()
  }
  zoom(k: number) { const d = this.cam.position.clone().sub(this.ctrl.target); d.setLength(Math.min(this.ctrl.maxDistance, Math.max(this.ctrl.minDistance, d.length() / k))); this.cam.position.copy(this.ctrl.target).add(d); this.pedir() }
  refrescar() { this.pedir() }
  private pedir() { if (!this.cuadro && this.vivo) this.cuadro = requestAnimationFrame(() => { this.cuadro = 0; this.pintar() }) }
  private pintar() {
    this.ctrl.update(); this.luz.quaternion.copy(this.cam.quaternion)
    for (const [d, s] of this.sellos) { const q = this.piezas.get(d); if (!q) continue; const c = this.cam.position.clone().sub(q.p).normalize(), f = c.dot(q.ves), o = c.dot(q.oc), dos = s.g.children.length > 1, oculta = this.vistaOculta(d); for (const x of s.g.children) x.visible = !oculta && (!dos || (x.name === 'frente') === f >= o * 0.9) }
    this.r.render(this.esc, this.cam); this.etiquetar(); if (performance.now() < this.hasta) this.pedir()
  }
  private vistaOculta(d: number) { const k = esArriba(d) ? 'arriba' : 'abajo'; return this.mallas.some((m, i) => this.lado[i] === k && !m.visible) }
  private etiquetar() {
    if (!this.alEtiquetas) return
    const w = this.caja.clientWidth, h = this.caja.clientHeight, l: Etiqueta[] = []
    for (const [d, q] of this.piezas) { if (!this.conEtiqueta(d) || this.vistaOculta(d)) continue; const p = q.p.clone().addScaledVector(q.ves, 3).addScaledVector(q.oc, -7), c = this.cam.position.clone().sub(p).normalize(), s = p.project(this.cam); l.push({ d, x: (s.x + 1) / 2 * w, y: (1 - s.y) / 2 * h, atras: q.ves.clone().addScaledVector(q.oc, 0.7).dot(c) < 0.08 }) }
    this.alEtiquetas(l)
  }
  // Lo que solo existe en el modelo general
  capasA() {} elegir() {} paso() {} repetir() {} salir() {} ponerPerio() {} ortodoncia() {} irA() {}
  soltar() { this.vivo = false; cancelAnimationFrame(this.cuadro); this.ob.disconnect(); this.ctrl.dispose(); for (const s of this.sellos.values()) this.borrar(s.g); this.ponerMarcas([]); this.mallas.forEach(m => { m.geometry.dispose(); (m.material as THREE.Material).dispose() }); this.fondo.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove() }
}
