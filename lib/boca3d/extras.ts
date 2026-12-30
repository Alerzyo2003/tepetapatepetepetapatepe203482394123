// Piezas y movimientos propios de cada procedimiento (férulas, injertos, placas, muelas incluidas…).
// Cada uno se arma una vez y después se dibuja según el paso (k) y el segundo (t), así se puede repetir o detener en cualquier momento.
import * as THREE from 'three'
import { claves, entre, llevar, mucosa, unir, viaje, vuelo } from './ritmo'
import { ENCIA, INFLAMADA, lin, suave, type Diente, type Materiales } from './diente'
import type { Instrumento } from './instrumentos'
import { corridoEn, type Corrido } from './ortodoncia'
import { vecinas, type General } from './procedimientos'

type V3 = THREE.Vector3
const V = THREE.Vector3
export type Marco = { c: V3; oc: V3; ves: V3 }
export type Tejido = { encia?: number; hueso?: number } // mm que sube (+) o baja (-) el borde
export type Taller = { ds: Map<number, Diente>; T: Diente; mat: Materiales; bracket: (t: Diente) => THREE.Group; arco: (t: Diente) => THREE.Group; tramo: { ausentes: number[]; lados: number[] } }
export type Ctx = {
  k: number; t: number; D: number; anda: boolean; gen: General
  marco: (t: Diente) => Marco; enEscena: (t: Diente, v: V3) => V3; agua: (p: V3, dir: V3, t: number) => void
  poner: (u: Instrumento, p: V3, eje: V3, m: { oc: V3; ves: V3 }, cerca: number, medida?: number) => THREE.Group
  correr: (l: Record<number, Corrido>) => void; tejidos: (l: Record<number, Tejido>) => void; mandibula: (abre: number, lado: number) => void
}
export type Extra = { cuadro: (c: Ctx) => void; objetos: THREE.Object3D[] }
type Hacer = (w: Taller & { pon: <T extends THREE.Object3D>(o: T, padre: THREE.Object3D) => T }) => (c: Ctx) => void

// Valor de cada paso: pasa del anterior al actual entre los segundos a y a+d
const pasa = (c: Ctx, v: number[], a = 0.5, d = 1.2) => { const y = v[Math.min(c.k, v.length - 1)], x = v[Math.max(0, Math.min(c.k, v.length) - 1)]; return x + (y - x) * entre(c.t, a, Math.min(d, Math.max(0.1, c.D - a))) }
const visita = (c: Ctx, a: number, b: number) => Math.min(suave((c.t - a) / 0.8), 1 - suave((c.t - b) / 0.8)) // un instrumento llega, trabaja y se va
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
const hilo = (p: V3[], r: number, cortes = 120, cerrado = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, cerrado, 'centripetal'), cortes, r, 8, cerrado)
const alambre = () => std({ color: '#d3dae0', roughness: 0.28, metalness: 0.7 }), resina = () => std({ color: '#fffaf0', roughness: 0.22 })
const azar = (i: number, k: number) => { const v = Math.sin(i * 12.98 + k * 78.2) * 43758.5; return v - Math.floor(v) }

// Punto de la superficie del diente mirando hacia un lado, a cierta altura desde el cuello (mm del propio diente)
function borde(t: Diente, hacia: V3, y: number) {
  const P = t.base; let r = 0; for (let i = 0; i < P.length; i += 3) { if (Math.abs(P[i + 1] * t.oc - y) > 0.8) continue; const h = P[i] * hacia.x + P[i + 2] * hacia.z, l = Math.hypot(P[i], P[i + 2]); if (h > r && h > l * 0.94) r = h }
  return hacia.clone().multiplyScalar(r).add(new V(0, y * t.oc, 0))
}
const atras = (t: Diente) => t.ves.clone().negate(), alArco = (t: Diente, v: V3) => v.clone().applyMatrix4(t.grupo.matrix)
const enLado = (t: Diente, g: THREE.Object3D, hacia: V3) => { const z = hacia.clone().normalize(), y = new V(0, 1, 0), x = y.clone().cross(z).normalize(); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); return g }

// Corta la forma del diente donde f cambia de signo y tapa el corte. Sirve para partir muelas, sacar puntas de raíz o armar incrustaciones.
function cortar(t: Diente, f: (v: V3) => number, o: { cambia?: (v: V3) => void; infla?: number; color?: boolean; tapa?: boolean } = {}) {
  const ix = t.fuera.geometry.index!.array, n = t.base.length / 3, P: V3[] = [], F = new Float32Array(n), E = lin('#f4efe4'), R = lin('#dcbf8f'), W = lin('#e9cf98')
  for (let i = 0; i < n; i++) { const v = new V().fromArray(t.base, i * 3); if (o.infla) v.addScaledVector(new V().fromArray(t.nor, i * 3), o.infla); F[i] = f(v); o.cambia?.(v); P.push(v) }
  const pos: number[] = [], col: number[] = [], seg: [V3, V3][] = [], pon = (v: V3, c: THREE.Color) => { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b) }
  for (let i = 0; i < ix.length; i += 3) {
    const l: { v: V3; c: THREE.Color }[] = [], cruces: V3[] = []
    for (let k = 0; k < 3; k++) { const a = ix[i + k], b = ix[i + (k + 1) % 3], ca = t.esCorona[a] ? E : R; if (F[a] > 0) l.push({ v: P[a], c: ca }); if (F[a] > 0 !== F[b] > 0) { const v = P[a].clone().lerp(P[b], F[a] / (F[a] - F[b])); l.push({ v, c: ca }); cruces.push(v) } }
    for (let k = 1; k < l.length - 1; k++) { pon(l[0].v, l[0].c); pon(l[k].v, l[k].c); pon(l[k + 1].v, l[k + 1].c) }
    if (cruces.length === 2) seg.push([cruces[0], cruces[1]])
  }
  const juntos = pos.length / 3; if (o.tapa !== false && seg.length) { const m = new V(); for (const [a, b] of seg) m.add(a).add(b); m.divideScalar(seg.length * 2); for (const [a, b] of seg) { pon(a, W); pon(b, W); pon(m, W) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
  // Normales suaves: se promedian los puntos que coinciden (la tapa no)
  const N = g.getAttribute('normal') as THREE.BufferAttribute, suma = new Map<string, V3>(), clave = (i: number) => `${pos[i * 3].toFixed(2)},${pos[i * 3 + 1].toFixed(2)},${pos[i * 3 + 2].toFixed(2)}`
  for (let i = 0; i < juntos; i++) { const k = clave(i), s = suma.get(k); if (s) { s.x += N.getX(i); s.y += N.getY(i); s.z += N.getZ(i) } else suma.set(k, new V().fromBufferAttribute(N, i)) }
  for (let i = 0; i < juntos; i++) { const s = suma.get(clave(i))!, l = s.length() || 1; N.setXYZ(i, s.x / l, s.y / l, s.z / l) }
  return g
}
const matDiente = () => std({ vertexColors: true, roughness: 0.28, side: THREE.DoubleSide }), ceramica = () => std({ color: '#fdf6e8', roughness: 0.14, side: THREE.DoubleSide })
// Una placa entera se trae como una sola pieza: viene desde adelante, ladeada, y se asienta
function traer(T: Diente, l: { o: THREE.Object3D; t: Diente | null }[], mm: number) {
  const s = T.arriba ? -1 : 1, v = vuelo(mm), r = mm <= 0 ? null : new THREE.Matrix4().makeTranslation(0, s * v.sube, v.fuera * 1.15).multiply(new THREE.Matrix4().makeTranslation(0, 0, 20)).multiply(new THREE.Matrix4().makeRotationX(s * v.giro * 0.55)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -20)); for (const { o, t } of l) unir(o, t ? t.grupo.matrix : new THREE.Matrix4(), r)
}
// Pasto de granos (injerto de hueso) dentro de una zona
function granos(n: number, donde: (i: number) => V3, r = 0.55) { const o = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(r, 0), std({ color: '#f3e7cc', roughness: 0.85 }), n), M = new THREE.Matrix4(), q = new THREE.Quaternion(); const lugares = Array.from({ length: n }, (_, i) => donde(i)); o.userData.caer = (k: number, oc: number) => { let c = 0; lugares.forEach((p, i) => { const f = suave(k * 1.5 - i / n * 0.5); if (f <= 0) return; q.setFromEuler(new THREE.Euler(i, i * 2, i * 3)); M.compose(p.clone().add(new V(0, oc * (1 - f) * 4.5, 0)), q, new V(1, 1, 1).multiplyScalar(0.7 + azar(i, 9) * 0.6)); o.setMatrixAt(c++, M) }); o.count = c; o.instanceMatrix.needsUpdate = true; o.visible = c > 0 }; o.frustumCulled = false; return o }
// Puntos de sutura que cruzan la herida
function puntos(t: Diente, l: number[], y = 0.4) { const g = new THREE.Group(), m = std({ color: '#26324a', roughness: 0.6 }); for (const x of l) { const a: V3[] = []; for (let i = 0; i <= 10; i++) { const u = i / 10 * 2 - 1; a.push(t.mes.clone().multiplyScalar(x * t.ancho).addScaledVector(t.ves, u * t.fondo * 0.86).add(new V(0, t.oc * (y + 1.5 * (1 - u * u)), 0))) } g.add(new THREE.Mesh(hilo(a, 0.17, 30), m)); const nudo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), m); nudo.position.copy(a[8]); g.add(nudo); for (const s of [-1, 1]) g.add(new THREE.Mesh(hilo([a[8], a[8].clone().addScaledVector(t.ves, 0.9).addScaledVector(t.mes, s * 0.7).add(new V(0, t.oc * 0.9, 0))], 0.12, 6), m)) } return g }
const opaco = (o: THREE.Object3D, a: number) => { o.visible = a > 0.01; o.traverse(x => { if (x instanceof THREE.Mesh) { const m = x.material as THREE.MeshStandardMaterial, tr = a < 0.995; m.opacity = a; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true } } }) }
const estirar = (o: THREE.Object3D, a: V3, b: V3) => { o.position.copy(a).lerp(b, 0.5); o.quaternion.setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize()); o.scale.set(1, a.distanceTo(b), 1) }
const lampara = (c: Ctx, p: V3, m: Marco, eje: V3, a: number, b: number, sobre?: Diente) => { const g = c.poner('lampara', p.clone().addScaledVector(eje, 4), eje, m, visita(c, a, b)), luz = entre(c.t, a + 0.9, 0.2) * (1 - entre(c.t, b - 0.2, 0.2)); (g.getObjectByName('luz') as THREE.Sprite).material.opacity = luz * 0.9; g.getObjectByName('foco')!.visible = luz > 0.05; if (sobre && luz > 0) (sobre.fuera.material as THREE.MeshStandardMaterial).emissive.set('#1a57b8').multiplyScalar(luz * 0.6) }
const fila = (t: Diente, n: number) => t.arriba ? [...Array.from({ length: n }, (_, i) => 10 + n - i), ...Array.from({ length: n }, (_, i) => 21 + i)] : [...Array.from({ length: n }, (_, i) => 40 + n - i), ...Array.from({ length: n }, (_, i) => 31 + i)]
// Inflamación redonda junto a la encía
const bulto = (color: THREE.ColorRepresentation, blando = false) => { const g = new THREE.SphereGeometry(1, 40, 28), p = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = 1 + 0.07 * Math.sin(x * 3.1 + 1) * Math.cos(y * 2.7) + 0.05 * Math.sin(z * 4.3 + y * 2.1); p.setXYZ(i, x * r, y * r, z * r) } g.computeVertexNormals(); const m = std({ color, roughness: 0.28 }); return new THREE.Mesh(g, blando ? mucosa(m) : m) }
const giro = (t: Diente) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V(0, 1, 0).cross(t.ves).normalize(), new V(0, 1, 0), t.ves.clone().normalize()))
// Placa que cubre los dientes: cada parte va pegada a su diente, así los acompaña si se mueven
const funda = (w: { ds: Map<number, Diente>; pon: <T extends THREE.Object3D>(o: T, p: THREE.Object3D) => T }, l: number[], grosor: number, m: THREE.Material) => l.map(d => { const t = w.ds.get(d)!, g = t.corona.geometry.clone(), p = g.getAttribute('position') as THREE.BufferAttribute; g.setAttribute('position', new THREE.BufferAttribute((p.array as Float32Array).slice(), 3)); const q = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < q.count; i++) q.setXYZ(i, q.getX(i) + t.nor[i * 3] * grosor, q.getY(i) + t.nor[i * 3 + 1] * grosor, q.getZ(i) + t.nor[i * 3 + 2] * grosor); const o = w.pon(new THREE.Mesh(g, m), t.grupo); o.renderOrder = 7; return { o, t: t as Diente | null } })
const plastico = (color = '#d9f1fb', opacity = 0.42) => std({ color, roughness: 0.06, transparent: true, opacity, depthWrite: false })

export const EXTRAS: Record<string, Hacer> = {
  // Diente golpeado: vuelve a su lugar y se amarra a los vecinos
  ferula: ({ ds, T, pon, arco }) => {
    const l = fila(T, 3), g = pon(new THREE.Group(), arco(T)), p = l.map(d => { const t = ds.get(d)!; return alArco(t, t.puntoFrente().clone().addScaledVector(t.ves, 0.45)) }); g.add(new THREE.Mesh(hilo(p, 0.3), alambre()))
    const gotas = l.map((d, i) => { const t = ds.get(d)!, o = new THREE.Mesh(new THREE.SphereGeometry(1.35, 24, 16).scale(1.3, 1.1, 0.4), resina()); o.position.copy(p[i]); o.quaternion.setFromUnitVectors(new V(0, 0, 1), t.ves.clone().transformDirection(t.grupo.matrix)); return pon(o, arco(T)) }), frente = T.ves.clone().transformDirection(T.grupo.matrix)
    return c => {
      const a = pasa(c, [1, 0, 0, 0], 0.9, 2.2), tiembla = c.k === 0 ? Math.sin(c.t * 7) * (1 - entre(c.t, c.D - 0.9, 0.8)) : 0; c.correr({ [T.d]: { oc: 2 * a, ves: 1.1 * a, giro: 7 * a, inclina: 10 * a + tiembla * 2 } })
      const lejos = c.k < 2 ? 1 : c.k === 2 ? 1 - entre(c.t, 0.4, 1.5) : 0; g.visible = lejos < 1; g.position.copy(frente).multiplyScalar(lejos * 34)
      gotas.forEach((o, i) => { const s = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 2.1 + i * 0.35, 0.4) : 1; o.visible = s > 0.02; o.scale.setScalar(Math.max(0.01, s)) })
      if (c.k === 2 && c.anda) { const m = c.marco(T), i = Math.max(0, Math.min(5, (c.t - 2.1) / 0.35)), q = p[Math.floor(i)].clone().lerp(p[Math.min(5, Math.floor(i) + 1)], i % 1).applyMatrix4(arco(T).matrix), e = m.ves.clone().addScaledVector(m.oc, 0.5).normalize(); c.poner('aplicador', q, e, m, visita(c, 1.5, 4.3)); lampara(c, c.enEscena(T, T.puntoFrente()), m, m.ves, 4.6, 6.6) }
    }
  },
  // Alambre pegado por detrás de los dientes de adelante
  contencionFija: ({ ds, T, pon, arco }) => {
    const l = fila(T, 3), p = l.map(d => { const t = ds.get(d)!; return alArco(t, borde(t, atras(t), t.alto * 0.42).addScaledVector(t.ves, -0.3)) }), g = pon(new THREE.Group(), arco(T)); g.add(new THREE.Mesh(hilo(p, 0.32), alambre()))
    const gotas = p.map(q => { const o = new THREE.Mesh(new THREE.SphereGeometry(1.15, 18, 12).scale(1.1, 0.9, 0.8), resina()); o.position.copy(q); return pon(o, arco(T)) })
    return c => {
      const x = c.k === 0 ? entre(c.t, 1.2, 2.6) : c.k === 1 ? 1 - entre(c.t, 0.2, 0.8) : 0; c.correr(Object.fromEntries(l.map(d => { const o = corridoEn('apinados', d, 0); return [d, { ves: o.ves * x, giro: o.giro * x }] })))
      const f = c.k < 1 ? 1 : c.k === 1 ? 1 - entre(c.t, 0.9, 1.5) : 0, m = c.marco(T); g.visible = f < 1; g.position.set(0, T.oc * f * 30, 0)
      gotas.forEach((o, i) => { const s = c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 2.6 + i * 0.35, 0.4) : 1; o.visible = s > 0.02; o.scale.setScalar(Math.max(0.01, s)) })
      if (c.k === 1 && c.anda) { const i = Math.max(0, Math.min(5, (c.t - 2.6) / 0.35)), q = p[Math.floor(i)].clone().lerp(p[Math.min(5, Math.floor(i) + 1)], i % 1).applyMatrix4(arco(T).matrix); c.poner('aplicador', q, m.oc.clone().addScaledVector(m.ves, -0.6).normalize(), m, visita(c, 2, 4.8)); lampara(c, p[2].clone().applyMatrix4(arco(T).matrix), m, m.oc.clone().addScaledVector(m.ves, -0.8).normalize(), 5, 6.8) }
    }
  },
  // Placa transparente para mantener los dientes en su lugar
  contencionPlaca: w => {
    const l = fila(w.T, 6), f = funda(w, l, 0.42, plastico()); return c => { const a = c.k < 1 ? 1 : c.k === 1 ? claves(c.t, [[0.5, 1], [2.2, 0.12], [2.8, 0.1], [3.4, 0]]) : 0; const x = c.k === 0 ? entre(c.t, 1.2, 2.4) : c.k === 1 ? 1 - entre(c.t, 0.1, 0.5) : 0; c.correr(Object.fromEntries(l.map(d => { const o = corridoEn('apinados', d, 0); return [d, { ves: o.ves * x * 0.8, giro: o.giro * x * 0.8 }] }))); for (const { o } of f) o.visible = a < 1; traer(w.T, f, a * 60) }
  },
  // Placas transparentes en serie que ordenan los dientes
  alineadores: w => {
    const l = fila(w.T, 6), f = funda(w, l, 0.42, plastico()), mueve = (c: Ctx, x: number) => c.correr(Object.fromEntries(l.map(d => [d, corridoEn('apinados', d, 1 - x)])))
    return c => {
      const total = c.k === 3 ? Math.max(0, Math.min(3, (c.t - 0.6) / 1.9)) : 0, i = Math.floor(total), u = total - i, x = c.k < 3 ? 1 : c.k > 3 ? 0 : 1 - Math.min(1, (i + suave((u - 0.3) / 0.5)) / 3); mueve(c, x)
      const a = c.k < 2 || c.k > 3 ? 1 : c.k === 2 ? claves(c.t, [[0.5, 1], [2.2, 0.12], [3.2, 0]]) : c.t >= c.D ? 1 : total >= 3 ? entre(c.t, 6.4, 0.6) : i > 0 && u < 0.24 ? Math.sin(u / 0.24 * Math.PI) * 0.75 : 0
      for (const { o } of f) o.visible = a < 0.98; traer(w.T, f, a * 60)
    }
  },
  // Placa firme para dormir: separa los dientes que se aprietan
  bruxismo: w => {
    const { ds, T, pon, arco } = w, l = fila(T, 7), m = std({ color: '#cfeaf6', roughness: 0.05, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), f = funda(w, l, 0.5, m), N = 90, kC = new THREE.CatmullRomCurve3(l.map(d => { const t = ds.get(d)!; return alArco(t, new V(0, t.oc * (t.alto + (d % 10 <= 3 ? 0.4 : 0.9)), 0)) }), false, 'centripetal'), kV = new THREE.CatmullRomCurve3(l.map(d => { const t = ds.get(d)!; return t.ves.clone().transformDirection(t.grupo.matrix) }), false, 'centripetal'), an = l.map(d => Math.max(3.4, ds.get(d)!.fondo)), pos: number[] = [], idx: number[] = [], perfil = [[-1, -1.7], [-1.08, 0.2], [-0.9, 1.1], [0.9, 1.1], [1.08, 0.2], [1, -1.7]], n = perfil.length
    for (let i = 0; i <= N; i++) { const u = i / N, c = kC.getPoint(u), v = kV.getPoint(u).normalize(), k = u * (l.length - 1), j = Math.min(l.length - 2, Math.floor(k)), a = an[j] + (an[j + 1] - an[j]) * (k - j) + 0.6; for (const [x, y] of perfil) pos.push(c.x + v.x * x * a, c.y + v.y * x * a + T.oc * y, c.z + v.z * x * a) }
    for (let i = 0; i < N; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const losa = pon(new THREE.Mesh(g, m), arco(T)); losa.renderOrder = 8
    return c => {
      const a = c.k < 2 ? 1 : c.k === 2 ? claves(c.t, [[0.5, 1], [2.2, 0.1], [3.2, 0]]) : 0; const todo = [...f, { o: losa, t: null }]; for (const { o } of todo) o.visible = a < 1; traer(T, todo, a * 60)
      if (c.k === 0) c.mandibula(0.012, Math.sin(c.t * 3.4) * 1.7 * (1 - entre(c.t, c.D - 0.6, 0.6))); if (c.k === 3) c.mandibula(0.052, Math.sin(c.t * 1.8) * 1.5 * (1 - entre(c.t, c.D - 0.6, 0.6)))
    }
  },
  // Expansor del paladar: un tornillo separa de a poco las dos mitades
  disyuntor: ({ ds, T, pon, arco }) => {
    const l = [16, 14, 24, 26].map(d => ds.get(d)!), g = [pon(new THREE.Group(), arco(T)), pon(new THREE.Group(), arco(T))], me = alambre(), c0 = new V(); for (const t of l) c0.add(new V().setFromMatrixPosition(t.grupo.matrix)); c0.divideScalar(4).add(new V(0, 5, 2)) // junto al paladar
    for (const t of l) { const h = g[new V().setFromMatrixPosition(t.grupo.matrix).x > 0 ? 1 : 0], b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3.6, 40, 1, true).scale(t.ancho + 0.3, 1, t.fondo + 0.3), std({ color: '#cfd6dc', roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide })), q = new THREE.Group(); b.quaternion.copy(giro(t)); b.position.set(0, t.oc * t.alto * 0.36, 0); q.add(b); q.matrixAutoUpdate = false; q.matrix.copy(t.grupo.matrix); h.add(q)
      const s = Math.sign(new V().setFromMatrixPosition(t.grupo.matrix).x), p = alArco(t, borde(t, atras(t), t.alto * 0.4)), fin = c0.clone().add(new V(s * 3.4, 0, Math.sign(p.z - c0.z) * 3)); h.add(new THREE.Mesh(hilo([p, p.clone().lerp(fin, 0.5).add(new V(0, 2.2, 0)), fin], 0.75, 40), me)) }
    g.forEach((h, i) => { const o = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.6, 9), me); o.position.copy(c0).add(new V(i ? 3.1 : -3.1, 0, 0)); h.add(o) }); const eje = pon(new THREE.Group(), arco(T)); for (const z of [-2.6, 2.6]) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 15, 14).rotateZ(Math.PI / 2), me); o.position.copy(c0).add(new V(0, 0, z)); eje.add(o) } const tuerca = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.2, 6).rotateZ(Math.PI / 2), std({ color: '#0596af', roughness: 0.4 })); tuerca.position.copy(c0); eje.add(tuerca)
    const todos = [...ds.values()].filter(t => t.arriba)
    return c => {
      const lejos = c.k < 1 ? 1 : c.k === 1 ? claves(c.t, [[0.5, 1], [2.2, 0.1], [3.2, 0]]) : c.k === 4 ? entre(c.t, 0.6, 1.6) : 0, x = pasa(c, [0, 0, 1, 1, 1], 0.8, 4.4), cierra = pasa(c, [0, 0, 0, 1, 1], 0.8, 2.4)
      for (const o of [...g, eje]) { o.visible = lejos < 0.99; o.position.set(0, -lejos * 52, 0) } g[0].position.x = -2.1 * x; g[1].position.x = 2.1 * x; tuerca.rotation.x = c.k === 2 ? entre(c.t, 0.8, 4.4) * 14 : 0
      c.correr(Object.fromEntries(todos.map(t => { const n = t.d % 10, f = t.ves.clone().transformDirection(t.grupo.matrix), s = Math.sign(new V().setFromMatrixPosition(t.grupo.matrix).x), lado = Math.abs(f.x), dx = 2.1 * x; return [t.d, { ves: dx * lado * (Math.sign(f.x) === s ? 1 : -1), mes: -dx * Math.sqrt(Math.max(0, 1 - lado * lado)) + (n <= 2 ? cierra * (n === 1 ? 2 : 1) : 0) }] })))
    }
  },
  // Guarda el espacio de un diente de leche que se perdió antes de tiempo
  mantenedor: ({ ds, T, pon }) => {
    const q = Math.floor(T.d / 10) * 10, a = ds.get(q + 5)!, b = ds.get(q + 3)!, g = pon(new THREE.Group(), a.grupo), me = alambre(), ban = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3, 40, 1, true).scale(a.ancho + 0.25, 1, a.fondo + 0.25), std({ color: '#cfd6dc', roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide })); ban.quaternion.copy(giro(a)); ban.position.y = a.oc * a.alto * 0.42; g.add(ban)
    const inv = a.grupo.matrix.clone().invert(), p = alArco(b, borde(b, b.mes.clone().negate(), b.alto * 0.4)).applyMatrix4(inv), y = a.oc * a.alto * 0.36, sale = (s: number) => a.ves.clone().multiplyScalar(s * a.fondo * 0.72).addScaledVector(a.mes, a.ancho * 0.78).setY(y), cerca = (s: number) => p.clone().addScaledVector(a.ves, s * 2.4).addScaledVector(a.mes, -0.8)
    g.add(new THREE.Mesh(hilo([sale(1), sale(1).lerp(cerca(1), 0.5).addScaledVector(a.ves, 0.6), cerca(1), p, cerca(-1), sale(-1).lerp(cerca(-1), 0.5).addScaledVector(a.ves, -0.6), sale(-1)], 0.42, 90), me))
    return c => { const x = c.k === 0 ? entre(c.t, 1.2, 2.2) : c.k === 1 ? 1 - entre(c.t, 0, 0.5) : 0; c.correr({ [a.d]: { mes: 2.6 * x, giro: 6 * x }, [b.d]: { mes: -1.2 * x } }); const f = c.k < 1 ? 1 : c.k === 1 ? claves(c.t, [[0.6, 1], [2.3, 0.1], [3.2, 0]]) : 0; g.visible = f < 1; llevar(g, a.oc, a.mes, a.ves, f * 44); if (c.anda && c.k === 1) { const m = c.marco(a); c.poner('pinza', c.enEscena(a, new V(0, a.oc * a.alto * 0.62, 0).addScaledVector(a.ves, a.fondo * 0.9).applyQuaternion(g.quaternion).add(g.position)), m.oc.clone().addScaledVector(m.ves, 0.7).normalize(), m, 1 - entre(c.t, 3.2, 0.7)) } }
  },
  // Tornillo pequeño que sirve de apoyo para mover un diente
  microtornillo: ({ ds, T, pon, arco, bracket }) => {
    const q = Math.floor(T.d / 10) * 10, a = ds.get(q + 5)!, b = ds.get(q + 6)!, C = ds.get(q + 3)!, br = [C, a, b].map(t => pon(bracket(t), t.grupo)), medio = (y: number) => alArco(a, borde(a, a.ves, y)).lerp(alArco(b, borde(b, b.ves, y)), 0.5), n = a.ves.clone().transformDirection(a.grupo.matrix).add(b.ves.clone().transformDirection(b.grupo.matrix)).normalize(), p0 = medio(-3.6).addScaledVector(n, 1.9), tor = pon(new THREE.Group(), arco(T)), me = std({ color: '#c9b26a', roughness: 0.3, metalness: 0.85 })
    const perfil: THREE.Vector2[] = [new THREE.Vector2(0.05, -7)]; for (let i = 0; i <= 28; i++) perfil.push(new THREE.Vector2(Math.min(0.75, 0.2 + i * 0.09) + (i % 4 < 2 ? 0.22 : 0), -6.6 + i * 0.2)); perfil.push(new THREE.Vector2(1.3, -0.7), new THREE.Vector2(1.3, 0.2), new THREE.Vector2(0.8, 0.5), new THREE.Vector2(0.8, 1.1), new THREE.Vector2(1.45, 1.5), new THREE.Vector2(1.3, 2.5), new THREE.Vector2(0, 2.7)); const cu = new THREE.Mesh(new THREE.LatheGeometry(perfil, 28), me); tor.add(cu); tor.quaternion.setFromUnitVectors(new V(0, 1, 0), n)
    const goma = pon(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 12), std({ color: '#5aa6e8', roughness: 0.5 })), arco(T)), arcoM = pon(new THREE.Mesh(new THREE.BufferGeometry(), alambre()), arco(T)); let puesto = NaN
    return c => {
      const f4 = ds.get(q + 4)!; f4.p.ver = 0; f4.p.cicatriz = 1; const lejos = c.k < 1 ? 1 : c.k === 1 ? claves(c.t, [[0.6, 1], [1.7, 0.24], [3.6, 0]]) : c.k === 3 ? entre(c.t, 1.4, 1.2) : 0, x = pasa(c, [0, 0, 1, 1], 1.4, 3.6), M = c.marco(a)
      tor.visible = lejos < 1; tor.position.copy(p0).addScaledVector(n, 0.4 + lejos * 34); cu.rotation.y = -lejos * 40; c.correr({ [C.d]: { mes: -5.6 * x } }); br.forEach(o => { o.visible = true })
      const pc = alArco(C, C.puntoFrente().clone().addScaledVector(C.ves, 1.5)), pt = tor.position.clone().addScaledVector(n, 1.2); goma.visible = c.k === 2 || (c.k === 3 && c.t < 1); if (goma.visible) estirar(goma, pc, pt)
      if (puesto !== x) { puesto = x; arcoM.geometry.dispose(); arcoM.geometry = hilo([C, a, b].map(t => alArco(t, t.puntoFrente().clone().addScaledVector(t.ves, 1.05))), 0.24, 60) }
      if (c.k === 1 && c.anda) { const eje = n.clone().transformDirection(arco(T).matrix); c.poner('llave', tor.position.clone().addScaledVector(n, 2.6).applyMatrix4(arco(T).matrix), eje, { ...M, ves: M.oc }, Math.min(entre(c.t, 0.5, 0.6), 1 - entre(c.t, 4, 0.7))).getObjectByName('punta')!.rotation.y = -lejos * 40 }
    }
  },
  // Limpieza profunda: sarro debajo de la encía y sobre la raíz
  raspado: ({ ds, T, pon }) => {
    const l = [T, ...vecinas(T.d).map(d => ds.get(d)).filter(Boolean) as Diente[]], sarro = std({ color: '#6d5a36', roughness: 0.9 }), pie: { o: THREE.Mesh; x: number; t: Diente }[] = []
    l.forEach((t, j) => { for (let i = 0; i < 22; i++) { const u = azar(i, j) * 1.7 - 0.85, y = -0.4 - azar(i, j + 3) * 4.2, dirr = t.ves.clone().multiplyScalar(Math.sqrt(1 - u * u)).addScaledVector(t.mes, u).setY(0).normalize(), o = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 + azar(i, 5) * 0.42, 1), sarro); o.position.copy(borde(t, dirr, y)); if (o.position.length() < 1) continue; o.scale.set(1, 1.3, 0.7); pon(o, t.grupo); pie.push({ o, t, x: j === 0 ? u : 9 }) } })
    return c => {
      const quita = c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 1.4, c.D - 2.6) : 1; for (const { o, x, t } of pie) o.visible = t.p.ver < 0.5 ? false : x > 5 ? c.k < 2 : quita < 0.02 || (x + 0.9) / 1.8 > quita * 1.05
      const e = pasa(c, [-0.6, -0.6, -0.9, -2.2], 0.6, 2), h = -4.6; c.tejidos(Object.fromEntries(l.map(t => [t.d, { encia: e, hueso: h }])))
      if (c.anda && (c.k === 1 || c.k === 2)) { const u = c.k === 1 ? -0.9 + 1.8 * quita : Math.sin(c.t * 1.3) * 0.7, y = -2.2 + Math.sin(c.t * 8) * 1.7, r = T.ves.clone().multiplyScalar(Math.sqrt(Math.max(0, 1 - u * u))).addScaledVector(T.mes, u).setY(0).normalize(), m = c.marco(T), p = c.enEscena(T, borde(T, r, y).addScaledVector(r, 0.35)); c.poner('cureta', p, m.oc.clone().addScaledVector(m.ves, 0.28).normalize(), m, visita(c, 0.5, c.D - 1.3)); if (c.k === 2) c.agua(p, m.ves, c.t) }
    }
  },
  // Recorta la encía que tapa los dientes de adelante
  gingivectomia: ({ ds, T }) => {
    const l = fila(T, 3), xs = l.map(d => new V().setFromMatrixPosition(ds.get(d)!.grupo.matrix).x), x0 = Math.min(...xs) - 4, x1 = Math.max(...xs) + 4
    return c => {
      const k = c.k < 1 ? 0 : c.k === 1 ? Math.max(0, Math.min(1, (c.t - 1.4) / (c.D - 2.8))) : 1, x = x1 - (x1 - x0) * k; c.tejidos(Object.fromEntries(l.map((d, i) => [d, { encia: 2.7 * (1 - suave((xs[i] - x + 3) / 6)) * (c.k === 0 ? 1 : 1) }])))
      if (c.k === 1 && c.anda) { let i = 0; const o = l.map((d, j) => [xs[j], ds.get(d)!] as const).sort((a, b) => a[0] - b[0]); while (i < o.length - 2 && o[i + 1][0] < x) i++; const f = Math.max(0, Math.min(1, (x - o[i][0]) / (o[i + 1][0] - o[i][0]))), q = (t: Diente) => c.enEscena(t, t.ves.clone().multiplyScalar(t.fondo + 0.6).add(new V(0, t.oc * 0.8, 0))), m = c.marco(T); c.poner('bisturi', q(o[i][1]).lerp(q(o[i + 1][1]), f), m.oc.clone().addScaledVector(m.ves, 0.55).normalize(), m, visita(c, 0.5, c.D - 1.2)) }
    }
  },
  // Cubre una raíz a la vista con encía del paladar
  injertoEncia: ({ T, pon }) => {
    const p0 = borde(T, T.ves, -1.2).addScaledVector(T.ves, 0.5), inj = pon(new THREE.Mesh(new THREE.SphereGeometry(1, 30, 20).scale(T.ancho * 1.25, 4.1, 1), std({ color: '#f0a3a2', roughness: 0.45 })), T.grupo); inj.quaternion.copy(giro(T)); const s = pon(new THREE.Group(), T.grupo), ms = std({ color: '#26324a', roughness: 0.6 }); for (const [x, y] of [[-1, 0.7], [1, 0.7], [-1, -2.6], [1, -2.6], [0, -4.4]]) { const c = p0.clone().addScaledVector(T.mes, x * T.ancho * 0.98).add(new V(0, T.oc * (y + 0.6), 0)).addScaledVector(T.ves, 0.75 - Math.abs(x) * 0.5); s.add(new THREE.Mesh(hilo([c.clone().add(new V(0, 0.8, 0)), c.clone().addScaledVector(T.ves, 0.5), c.clone().add(new V(0, -0.8, 0))], 0.15, 12), ms)) }
    return c => {
      const lejos = c.k < 1 ? 1 : c.k === 1 ? claves(c.t, [[0.6, 1], [2.4, 0.08], [3.2, 0]]) : 0, sana = pasa(c, [0, 0, 1, 1], 0.6, 2.8); inj.position.copy(p0).addScaledVector(T.ves, lejos * 34 - sana * 1.1).add(new V(0, T.oc * (-0.4 + lejos * 6), 0)); opaco(inj, lejos >= 1 ? 0 : 1 - sana); s.visible = (c.k === 1 && c.t > 3.6) || (c.k === 2 && c.t < 0.8)
      c.tejidos({ [T.d]: { encia: -3.6 + 3.5 * sana } }); if (c.k === 1 && c.anda) { const m = c.marco(T); c.poner('pinza', c.enEscena(T, inj.position.clone().addScaledVector(T.ves, 0.9)), m.ves.clone().addScaledVector(m.oc, 0.5).normalize(), m, Math.min(entre(c.t, 0.3, 0.5), 1 - entre(c.t, 3.3, 0.7))) }
    }
  },
  // Infección con pus: se abre y drena
  absceso: ({ T, pon }) => {
    const b = pon(bulto('#c93a44', true), T.grupo), pus = pon(bulto('#f0df9a'), T.grupo), p0 = T.ves.clone().multiplyScalar(T.fondo + 2.2).add(new V(0, -T.oc * 3.4, 0)); b.quaternion.copy(giro(T)); pus.quaternion.copy(b.quaternion); const gotas = Array.from({ length: 16 }, () => pon(new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10).scale(1, 1.5, 0.7), std({ color: '#ead58a', roughness: 0.12 })), T.grupo)), suelo = T.fondo + 3.1
    { const g = b.geometry, p = g.getAttribute('position'), c = new Float32Array(p.count * 3), base = lin('#c93a44'), e = new THREE.Color(1.55, 2.7, 2.35); void base; for (let i = 0; i < p.count; i++) { const h = 1 - suave((p.getZ(i) - 0.15) / 0.75), v = 1 + 0.12 * Math.sin(p.getX(i) * 9 + p.getY(i) * 5) * Math.sin(p.getY(i) * 11); c[i * 3] = (1 + (e.r - 1) * h * 0.28) * v; c[i * 3 + 1] = (1 + (e.g - 1) * h * 0.5) * v; c[i * 3 + 2] = (1 + (e.b - 1) * h * 0.5) * v } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); (b.material as THREE.MeshStandardMaterial).vertexColors = true } // más roja al centro y del color de la encía en el borde
    return c => {
      const s = c.k === 0 ? 0.25 + 0.75 * entre(c.t, 0.6, 2) : c.k === 1 ? 1 - 0.75 * entre(c.t, 2.6, 2.6) : c.k === 2 ? 0.25 * (1 - entre(c.t, 0.6, 1.8)) : 0; b.visible = pus.visible = s > 0.02; b.position.copy(p0); b.scale.set(6.4 * s, 4.8 * s, 2.5 * s); pus.position.copy(p0).addScaledVector(T.ves, 1.75 * s); pus.scale.set(1.5 * s, 1.3 * s, 1 * s); pus.visible = s > 0.45; const infl = b.material as THREE.MeshStandardMaterial; infl.color.copy(INFLAMADA).lerp(ENCIA, c.k < 2 ? 0.45 : 0.45 + 0.55 * entre(c.t, 0.6, 1.8))
      gotas.forEach((o, i) => { const f = c.k === 1 ? (c.t - 2.5 - i * 0.17) / 1.9 : -1; o.visible = f > 0 && f < 1; const y = f ** 1.5 * 9; o.position.copy(T.ves).multiplyScalar(suelo + 1.6 * Math.max(0, 1 - f * 1.6) + (azar(i, 1) - 0.5) * 0.3).addScaledVector(T.mes, (azar(i, 2) - 0.5) * 1.3 + Math.sin(f * 3 + i) * 0.25).add(new V(0, -T.oc * 3.4 - y * (T.oc > 0 ? 1 : -1) * T.oc, 0)); o.scale.setScalar((0.5 + azar(i, 4) * 0.6) * Math.min(1, f * 5, (1 - f) * 4)) })
      if (c.k === 1 && c.anda) { const m = c.marco(T); c.poner('bisturi', c.enEscena(T, p0.clone().addScaledVector(T.ves, 3.5).add(new V(0, T.oc * Math.sin(c.t * 4) * 0.8, 0))), m.ves.clone().addScaledVector(m.oc, 0.5).normalize(), m, visita(c, 0.5, 2.3)) }
    }
  },
  // Frenillo: tira de tejido entre los dientes de adelante
  frenillo: ({ ds, T, pon, arco }) => {
    const [a, b] = T.arriba ? [11, 21] : [41, 31], A = ds.get(a)!, B = ds.get(b)!, q = (y: number, z: number) => alArco(A, new V(0, A.oc * y, 0).addScaledVector(A.ves, A.fondo * 0.8 + z)).lerp(alArco(B, new V(0, B.oc * y, 0).addScaledVector(B.ves, B.fondo * 0.8 + z)), 0.5), hoja = pon(new THREE.Mesh(new THREE.BufferGeometry(), std({ color: '#e0787c', roughness: 0.4, side: THREE.DoubleSide })), arco(T)); let antes = NaN
    const armar = (x: number) => { const pos: number[] = [], idx: number[] = [], n = 22, m = 8; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const u = i / n, v = j / m, bajo = -0.2 - 8.2 * x, y = bajo + (-11.5 - bajo) * u, saca = 1.5 + 1.4 * u + (1.2 + 6.5 * u ** 1.4) * v * Math.sqrt(Math.min(1, u * 5)), p = q(y, saca - 0.6), g = (0.7 + 2.2 * u * u) * (1 - v * 0.7) + 0.15; pos.push(p.x + g, p.y, p.z, p.x - g, p.y, p.z) } const w = (m + 1) * 2; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const s of [0, 1]) { const k = i * w + j * 2 + s; idx.push(k, k + 2, k + w, k + 2, k + w + 2, k + w) } for (let i = 0; i < n; i++) { const k = i * w + m * 2; idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); hoja.geometry.dispose(); hoja.geometry = g }
    const s = pon(new THREE.Group(), arco(T)), ms = std({ color: '#26324a', roughness: 0.6 }); for (const y of [-2.6, -4.8, -7]) { const p = q(y, 2.6); s.add(new THREE.Mesh(hilo([p.clone().add(new V(-1.7, 0, -0.6)), p.clone().add(new V(0, 0, 0.5)), p.clone().add(new V(1.7, 0, -0.6))], 0.17, 16), ms)) }
    return c => { const x = pasa(c, [0, 1, 1, 1], 1.5, 2.2); if (x !== antes) { antes = x; armar(x) } s.visible = c.k === 2 ? c.t > 1 : false; if (c.anda && c.k === 1) { const m = c.marco(T); m.c.x = 0; c.poner('bisturi', q(-1 - 7.5 * x, 4.6).applyMatrix4(arco(T).matrix), m.ves.clone().addScaledVector(m.oc, 0.7).normalize(), m, visita(c, 0.6, 3.6)) } if (c.anda && c.k === 2) { const m = c.marco(T); c.poner('pinza', q(-4.8 + Math.sin(c.t * 2) * 2, 3.4).applyMatrix4(arco(T).matrix), m.ves.clone().addScaledVector(m.oc, 0.5).normalize(), m, visita(c, 0.4, c.D - 1.2)) } }
  },
  // Extracción por partes: la muela se divide y sale en dos trozos
  exoCompleja: ({ T, pon }) => {
    const top = T.alto * (1 - 0.78 * 0.62), baja = (v: V3) => { if (v.y * T.oc > top) v.y = T.oc * (top + 0.25 * Math.sin(v.x * 1.9)) }, mit = [1, -1].map(s => pon(new THREE.Mesh(cortar(T, v => s * v.dot(T.mes) - 0.12, { cambia: baja }), matDiente()), T.grupo)), sut = pon(puntos(T, [-0.55, 0.05, 0.6]), T.grupo)
    return c => {
      const partido = c.k > 1 || (c.k === 1 && c.t > 3.5), sale = (i: number) => c.k < 2 ? 0 : c.k === 2 ? claves(c.t, [[0.7 + i * 2.2, 0], [1.6 + i * 2.2, 5], [2.7 + i * 2.2, 62]]) : 62; if (partido) T.p.ver = 0; else T.p.ver = 1
      mit.forEach((o, i) => { const y = sale(i), s = i ? -1 : 1; o.visible = partido && y < 60; o.position.copy(T.mes).multiplyScalar(s * (0.25 + Math.min(1, y / 6) * 0.9)).add(new V(0, T.oc * y, 0)); o.quaternion.setFromAxisAngle(T.ves, s * Math.min(0.3, y * 0.05) * T.oc * -1 + (c.k === 2 && y < 5 && y > 0 ? Math.sin(c.t * 9) * 0.05 : 0)) })
      T.p.sangre = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 1.4, 1) : c.k === 3 ? 1 : 1 - entre(c.t, 0.8, 1.6); T.p.cicatriz = c.k < 3 ? 0 : c.k === 3 ? entre(c.t, 0.8, 1.4) * 0.8 : 1; sut.visible = (c.k === 3 && c.t > 2) || (c.k === 4 && c.t < 1.2)
      if (!c.anda) return; const m = c.marco(T); if (c.k === 1) { const u = Math.sin(c.t * 3.4) * T.fondo * 0.75, h = claves(c.t, [[1.3, top + 0.6], [3.5, -1.2]]), p = c.enEscena(T, T.ves.clone().multiplyScalar(u).add(new V(0, T.oc * h, 0))); c.poner('diamante', p, m.oc, m, visita(c, 0.5, 3.7)).getObjectByName('punta')!.rotation.y = c.t * 50; if (c.t > 1.3 && c.t < 3.6) c.agua(p, m.oc, c.t) }
      if (c.k === 2) { const i = c.t < 2.9 ? 0 : 1, o = mit[i], g = c.poner('forceps', c.enEscena(T, new V(0, T.oc * top * 0.6, 0).addScaledVector(T.mes, (i ? -1 : 1) * T.ancho * 0.45).applyQuaternion(o.quaternion).add(o.position)), m.oc, m, entre(c.t, 0.1 + i * 2.8, 0.55), T.fondo * 0.95); g.getObjectByName('a')!.rotation.x = g.getObjectByName('b')!.rotation.x = 0 }
      if (c.k === 3) c.poner('pinza', c.enEscena(T, new V(Math.sin(c.t * 2) * 2, T.oc * 3, 0)), m.oc, m, visita(c, 0.9, c.D - 1))
    }
  },
  // Muela del juicio acostada bajo la encía
  juicio: ({ T, pon }) => {
    const G = pon(new THREE.Group(), T.grupo), eje = new V(0, T.oc, 0).cross(T.mes).normalize(), partes = [1, -1].map(s => { const o = new THREE.Mesh(cortar(T, v => s * (v.y * T.oc - 0.4)), matDiente()); G.add(o); return o }), sut = pon(puntos(T, [-0.5, 0.05, 0.6], 1.1), T.grupo), flecha = pon(new THREE.Group(), T.grupo), mf = std({ color: '#e5484d', roughness: 0.5, emissive: '#7a1014' })
    const f1 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5, 14).translate(0, 2.5, 0), mf), f2 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.6, 20).translate(0, 6.2, 0), mf); flecha.add(f1, f2); flecha.quaternion.setFromUnitVectors(new V(0, 1, 0), T.mes)
    const q0 = new THREE.Quaternion().setFromAxisAngle(eje, 1.05), p0 = T.mes.clone().multiplyScalar(-1.6).add(new V(0, -T.oc * 7.4, 0)), haciaMes = new V(0, T.oc, 0).applyQuaternion(q0)
    return c => {
      T.p.ver = 0; T.p.cicatriz = c.k < 4 ? 0 : c.k === 4 ? entre(c.t, 0.8, 1.4) : 1; T.p.sangre = c.k < 3 ? 0 : c.k === 3 ? entre(c.t, 3.6, 1) : c.k === 4 ? 1 - entre(c.t, 1, 1.4) : 0
      const late = c.k === 0 ? Math.max(0, Math.sin(c.t * 2.6)) * 0.35 : 0; G.position.copy(p0).addScaledVector(haciaMes, late); G.quaternion.copy(q0); flecha.visible = c.k === 0; flecha.position.copy(p0).addScaledVector(T.mes, 1 + late * 3).addScaledVector(T.ves, T.fondo + 1.5).add(new V(0, T.oc * 2.2, 0))
      const abre = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 3.2, 0.7) : 1, inv = q0.clone().invert()
      partes.forEach((o, i) => { const y = c.k < 3 ? 0 : c.k === 3 ? claves(c.t, i ? [[2.7, 0], [3.6, 7], [4.7, 66]] : [[0.6, 0], [1.5, 7], [2.6, 66]]) : 66; o.visible = y < 64; o.position.copy(new V(0, T.oc * y, 0).addScaledVector(T.mes, i ? Math.min(y, 5) * 0.5 : -Math.min(y, 4) * 0.4).applyQuaternion(inv)).add(new V(0, T.oc * (i ? -0.35 : 0.35) * abre, 0)) }); sut.visible = (c.k === 4 && c.t > 2.2) || (c.k === 5 && c.t < 1)
      if (!c.anda) return; const m = c.marco(T), arriba = (h: number, x = 0) => c.enEscena(T, new V(0, T.oc * h, 0).addScaledVector(T.mes, x))
      if (c.k === 1) { c.poner('bisturi', arriba(1.2, claves(c.t, [[1.2, -5], [2.6, 5]])), m.oc, m, visita(c, 0.4, 2.7)); if (c.t > 3) { const p = arriba(-1.4 + Math.sin(c.t * 2) * 0.6, Math.sin(c.t * 3) * 3); c.poner('turbina', p, m.oc, m, visita(c, 3, c.D - 0.9)).getObjectByName('punta')!.rotation.y = c.t * 50; c.agua(p, m.oc, c.t) } }
      if (c.k === 2) { const p = c.enEscena(T, new V(0, T.oc * 0.4, 0).applyQuaternion(q0).add(p0).add(new V(0, T.oc * claves(c.t, [[1.2, 5.5], [3.2, -2.5]]), 0)).addScaledVector(T.ves, Math.sin(c.t * 3.6) * 3)); c.poner('diamante', p, m.oc, m, visita(c, 0.5, 3.4)).getObjectByName('punta')!.rotation.y = c.t * 50; if (c.t > 1.2 && c.t < 3.4) c.agua(p, m.oc, c.t) }
      if (c.k === 3) { const o = partes[c.t < 2.6 ? 0 : 1], g = c.poner('forceps', c.enEscena(T, o.position.clone().add(new V(0, T.oc * (c.t < 2.6 ? 3 : -4), 0)).applyQuaternion(q0).add(p0)), m.oc, m, entre(c.t, c.t < 2.6 ? 0.1 : 2.4, 0.5), 3.4); g.getObjectByName('a')!.rotation.x = g.getObjectByName('b')!.rotation.x = 0 }
      if (c.k === 4) c.poner('pinza', arriba(2.6, Math.sin(c.t * 2) * 2), m.oc, m, visita(c, 1, c.D - 1))
    }
  },
  // Injerto de hueso con membrana
  injertoHueso: ({ ds, T, pon }) => {
    const al = vecinas(T.d).map(d => ds.get(d)).filter(Boolean) as Diente[], gr = pon(granos(150, i => { const a = azar(i, 1) * 6.28, r = Math.sqrt(azar(i, 2)), y = -8 + (i / 150) * 8.2; return T.mes.clone().multiplyScalar(Math.cos(a) * r * T.ancho * 1.02).addScaledVector(T.ves, Math.sin(a) * r * T.fondo * (0.75 + 0.3 * (i / 150))).add(new V(0, T.oc * y, 0)) }), T.grupo)
    const mg = new THREE.SphereGeometry(1, 36, 16, 0, 6.3, 0, 1.25).scale(T.ancho * 1.5, 4.6, T.fondo * 1.62), mem = pon(new THREE.Mesh(mg, std({ color: '#fbfaf5', roughness: 0.7, side: THREE.DoubleSide })), T.grupo); mem.quaternion.copy(giro(T)); if (T.oc < 0) mem.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI)); const sut = pon(puntos(T, [-0.55, 0.05, 0.6], 1.2), T.grupo)
    return c => {
      const h = pasa(c, [-4.5, -4.5, -4.5, -4.5, -0.6], 1.2, 2.6); c.tejidos({ [T.d]: { hueso: h, encia: -1.6 }, ...Object.fromEntries(al.map(t => [t.d, { hueso: h * 0.25 }])) }); T.p.ver = 0; T.p.cicatriz = c.k < 3 ? 0 : c.k === 3 ? entre(c.t, 0.8, 1.4) : 1
      gr.userData.caer(c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 0.9, 3.4) : 1, T.oc); opaco(gr, c.k === 4 ? 1 - entre(c.t, 1.4, 2.2) : 1); if (c.k < 1) gr.visible = false; const f = c.k < 2 ? 1 : c.k === 2 ? claves(c.t, [[0.6, 1], [2.2, 0.08], [3, 0]]) : 0; opaco(mem, f >= 1 ? 0 : c.k > 3 ? 0 : c.k === 3 ? 1 - entre(c.t, 0.8, 1) : 1); mem.position.y = T.oc * (-3.2 + f * 34); sut.visible = (c.k === 3 && c.t > 2) || (c.k === 4 && c.t < 1)
      if (!c.anda) return; const m = c.marco(T); if (c.k === 1) c.poner('aplicador', c.enEscena(T, new V(Math.sin(c.t * 3) * 1.6, T.oc * 5.5, 0)), m.oc, m, visita(c, 0.3, 4.4)); if (c.k === 2) c.poner('pinza', c.enEscena(T, new V(0, mem.position.y + T.oc * 4.8, 0)), m.oc, m, Math.min(entre(c.t, 0.3, 0.4), 1 - entre(c.t, 3, 0.7))); if (c.k === 3) c.poner('pinza', c.enEscena(T, new V(Math.sin(c.t * 2) * 2, T.oc * 3.4, 0)), m.oc, m, visita(c, 1, c.D - 1))
    }
  },
  // Levanta el piso del seno maxilar para hacer espacio a un implante
  seno: ({ T, pon }) => {
    const piso = -6, R = 11, n = 26, g = new THREE.PlaneGeometry(2, 2, n, n), base = (g.getAttribute('position').array as Float32Array).slice(), mem = pon(new THREE.Mesh(g, std({ color: '#4f9fdc', roughness: 0.35, transparent: true, opacity: 0.72, side: THREE.DoubleSide })), T.grupo), aire = pon(new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24, 0, 6.3, 0, Math.PI / 2).scale(R, 15, R), std({ color: '#a9d8f5', roughness: 0.4, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })), T.grupo)
    aire.position.y = T.oc * (piso + 0.2); if (T.oc > 0) aire.rotation.x = Math.PI; mem.renderOrder = 3; aire.renderOrder = 4; let antes = NaN
    const gr = pon(granos(190, i => { const a = azar(i, 1) * 6.28, r = Math.sqrt(azar(i, 2)), u = i / 190, y = piso - u * 5.8 * (1 - r * r); return new V(Math.cos(a) * r * 5.6, T.oc * y, Math.sin(a) * r * 5.6) }, 0.6), T.grupo)
    return c => {
      const x = pasa(c, [0, 1, 1, 1], 1.4, 2.6); if (x !== antes) { antes = x; const p = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { let a = base[i * 3], b = base[i * 3 + 1]; const k = Math.max(Math.abs(a), Math.abs(b)), l = Math.hypot(a, b) || 1; a = a / l * k * R; b = b / l * k * R; const r = Math.min(1, Math.hypot(a, b) / 7.6); p.setXYZ(i, a, T.oc * (piso - 0.2 - x * 7 * (1 - r * r) ** 1.6), b) } p.needsUpdate = true; g.computeVertexNormals() }
      T.p.ver = 0; T.p.cicatriz = c.k < 1 ? 1 : c.k === 1 ? 1 - entre(c.t, 0.4, 0.8) : c.k < 3 ? 0 : entre(c.t, 3.6, 0.9); T.p.lecho = c.k < 1 ? 0 : c.k === 1 ? 4.2 * entre(c.t, 0.8, 0.8) : c.k === 2 ? 4.2 : 0; gr.userData.caer(c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 0.9, 3) : 1, T.oc); if (c.k < 2) gr.visible = false
      if (!c.anda) return; const m = c.marco(T); if (c.k === 1 || c.k === 2) c.poner(c.k === 1 ? 'llave' : 'aplicador', c.enEscena(T, new V(0, T.oc * (c.k === 1 ? claves(c.t, [[1, 3], [2, -4.5], [4, -4.5]]) : 2 + Math.sin(c.t * 5)), 0)), m.oc, m, visita(c, 0.4, c.D - 1.2))
    }
  },
  // Limpieza alrededor de un implante con infección
  periimplante: ({ T, pon }) => {
    const m0 = std({ color: '#6d5a36', roughness: 0.9 }), pie = Array.from({ length: 26 }, (_, i) => { const a = azar(i, 1) * Math.PI - Math.PI / 2, d = T.ves.clone().multiplyScalar(Math.cos(a)).addScaledVector(T.mes, Math.sin(a)), o = pon(new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + azar(i, 3) * 0.4, 1), m0), T.grupo); o.position.copy(d.multiplyScalar(2.3)).add(new V(0, T.oc * (-0.6 - azar(i, 2) * 3.6), 0)); o.userData.x = Math.sin(a); return o })
    return c => { const q = c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 1.4, c.D - 2.8) : 1; for (const o of pie) o.visible = q < 0.02 || (o.userData.x + 1) / 2 > q * 1.05; c.tejidos({ [T.d]: { encia: pasa(c, [-0.4, -0.4, -1.4], 0.6, 1.8), hueso: -4.8 } }); if (c.k === 1 && c.anda) { const m = c.marco(T), u = -0.95 + 1.9 * q, p = c.enEscena(T, T.ves.clone().multiplyScalar(2.7 * Math.sqrt(1 - u * u * 0.9)).addScaledVector(T.mes, u * 2.7).add(new V(0, T.oc * (-1.6 + Math.sin(c.t * 7) * 1.2), 0))); c.poner('ultrasonido', p, m.oc.clone().addScaledVector(m.ves, 0.4).normalize(), m, visita(c, 0.5, c.D - 1.3)); c.agua(p, m.ves, c.t) } }
  },
  // Alveolitis: la herida perdió el coágulo; se lava y se deja una curación
  alveolitis: ({ T, pon }) => {
    const pozo = pon(bulto('#d8cba6'), T.grupo), cura = pon(bulto('#f2dfa0'), T.grupo); pozo.quaternion.copy(giro(T)); cura.quaternion.copy(giro(T))
    return c => { T.p.ver = 0; T.p.cicatriz = c.k < 3 ? 0 : entre(c.t, 0.8, 2); const s = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 1.4, 1.6) : 1 - entre(c.t, 0.6, 1.4); pozo.visible = c.k < 3; pozo.position.y = -T.oc * 3.4; pozo.scale.set(T.ancho * 0.8, 1.2, T.fondo * 0.8); cura.visible = s > 0.02; cura.position.y = -T.oc * 1.6; cura.scale.set(T.ancho * 0.86 * s, 2.3 * s, T.fondo * 0.86 * s); if (!c.anda) return; const m = c.marco(T), p = c.enEscena(T, new V(Math.sin(c.t * 3) * 1.6, T.oc * 1.4, 0)); if (c.k === 1) { c.poner('jeringa', p, m.oc, m, visita(c, 0.5, c.D - 1.2)); if (c.t > 1.3 && c.t < c.D - 1.1) c.agua(p, m.oc, c.t) } if (c.k === 2) c.poner('aplicador', p, m.oc, m, visita(c, 0.5, c.D - 1.4)) }
  },
  // Puente pegado por detrás a los dientes vecinos
  maryland: ({ ds, T, pon, tramo }) => {
    // Aletas finas en los dos dientes sanos que quedan a cada lado, y un diente nuevo por cada uno que falta
    const { ausentes, lados } = tramo, en = (t: Diente) => new V().setFromMatrixPosition(t.grupo.matrix), nuevos = ausentes.map(d => ds.get(d)!), cara = (t: Diente, x: Diente) => (en(x).sub(en(t)).dot(t.mes.clone().transformDirection(t.grupo.matrix)) > 0 ? 1 : -1)
    const metal = () => std({ color: '#e9edf0', roughness: 0.3, side: THREE.DoubleSide }), piezas: { o: THREE.Object3D; t: Diente | null }[] = []
    for (const d of lados) { const t = ds.get(d)!, junto = nuevos.reduce((a, x) => en(x).distanceTo(en(t)) < en(a).distanceTo(en(t)) ? x : a), s = cara(t, junto), g = cortar(t, v => { const x = v.dot(t.mes) * s / t.ancho, y = v.y * t.oc / t.alto, z = -v.dot(t.ves) / t.fondo; return Math.min((z - 0.05) * 3.4, 1.25 - Math.hypot((y - 0.5) / 0.31, Math.min(0, x + 0.12) / 0.62) ** 2 * 1.1) }, { infla: 0.34, tapa: false }); g.deleteAttribute('color'); piezas.push({ o: pon(new THREE.Mesh(g, metal()), t.grupo), t })
      // Unión entre la aleta y el diente nuevo, por detrás
      const p = alArco(t, borde(t, t.mes.clone().multiplyScalar(s * 0.86).addScaledVector(t.ves, -0.5).setY(0).normalize(), t.alto * 0.45)), u = cara(junto, t), q = alArco(junto, borde(junto, junto.mes.clone().multiplyScalar(u * 0.8).addScaledVector(junto.ves, -0.6).setY(0).normalize(), junto.alto * 0.45)), l = p.distanceTo(q), n = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, l + 0.6, 8, 16).scale(1, 1, 0.62), metal()); n.position.copy(p).lerp(q, 0.5); n.quaternion.setFromUnitVectors(new V(0, 1, 0), q.clone().sub(p).normalize()); const c = pon(new THREE.Group(), T.arriba === t.arriba ? t.grupo.parent as THREE.Group : t.grupo); c.add(n); piezas.push({ o: c, t: null }) }
    return c => {
      const f = c.k < 2 ? 1 : c.k === 2 ? claves(c.t, [[0.4, 44], [2, 5], [2.5, 3.4], [3.4, 0]]) : 0, r = f > 0 && c.k >= 2 ? viaje(T.grupo.matrix, T.oc, T.mes, T.ves.clone().negate(), f) : null
      for (const t of nuevos) { t.p.ver = 0; t.p.corona = c.k >= 2 ? 1 : 0; t.p.coronaLejos = 0; t.unida = r } for (const { o, t } of piezas) { o.visible = c.k >= 2; unir(o, t ? t.grupo.matrix : new THREE.Matrix4(), r) }
      if (!c.anda || c.k !== 2) return; const m = c.marco(T), p = new V(0, T.oc * T.alto * 0.9, 0).applyMatrix4(T.grupo.matrix); if (r) p.applyMatrix4(r); c.poner('pinza', c.enEscena(T, p.applyMatrix4(T.grupo.matrix.clone().invert())), m.oc, m, 1 - entre(c.t, 3.5, 0.7))
      const t = ds.get(lados[0])!; lampara(c, c.enEscena(t, borde(t, atras(t), t.alto * 0.5)), m, m.oc.clone().addScaledVector(m.ves, -0.7).normalize(), 4, 5.8, t)
    }
  },
  // Incrustación: reemplaza la parte de arriba de la muela
  incrustacion: ({ T, pon }) => {
    const top = T.alto * (1 - 0.78 * 0.5), o = pon(new THREE.Mesh(cortar(T, v => v.y * T.oc - top, { infla: 0.07 }), ceramica()), T.grupo)
    return c => { const f = c.k < 3 ? 1 : c.k === 3 ? claves(c.t, [[0.5, 1], [1.9, 0.12], [2.3, 0.1], [3.1, 0]]) : 0; o.visible = f < 1; llevar(o, T.oc, T.mes, T.ves, f * 42); if (c.anda && c.k === 3) { const m = c.marco(T); c.poner('pinza', c.enEscena(T, new V(0, T.oc * T.alto * 0.98, 0).applyQuaternion(o.quaternion).add(o.position)), m.oc, m, 1 - entre(c.t, 3.1, 0.7)) } }
  },
  // Perno y muñón: ancla una reconstrucción dentro de la raíz
  perno: ({ T, mat, pon }) => {
    T.armarLimas(mat); const p = T.puntas[0] || new V(0, -T.oc * 12, 0), sup = new V(p.x * 0.3, T.oc * T.alto * 0.62, p.z * 0.3), ini = p.clone().lerp(sup, 0.38), eje = sup.clone().sub(ini), L = eje.length(); const g = pon(new THREE.Group(), T.grupo), cu = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.6, L, 20), std({ color: '#f4f8ff', roughness: 0.25, emissive: '#7fb4ff', emissiveIntensity: 0.3, transparent: true, depthTest: false })); g.add(cu); cu.renderOrder = 8; cu.quaternion.setFromUnitVectors(new V(0, 1, 0), eje.clone().normalize())
    const mu = pon(new THREE.Mesh(T.corona.geometry, std({ color: '#f1dfb4', roughness: 0.35, transparent: true })), T.grupo)
    return c => { const f = c.k < 1 ? 1 : c.k === 1 ? claves(c.t, [[0.6, 1], [2, 0.3], [3.4, 0]]) : 0; g.visible = f < 1 && (c.k < 2 || (c.k === 2 && c.t < 2.4)); g.position.copy(ini).lerp(sup, 0.5).addScaledVector(eje.clone().normalize(), f * 40); const s = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 1.4, 1.8) : 1; mu.visible = s > 0.02; mu.scale.set(0.76, 0.8 * Math.max(0.05, s), 0.76); (mu.material as THREE.MeshStandardMaterial).opacity = c.k === 2 ? 0.55 + 0.45 * entre(c.t, 5.4, 0.8) : 1
      if (c.anda && c.k === 1) { const m = c.marco(T); c.poner('pinza', c.enEscena(T, g.position.clone().addScaledVector(eje.clone().normalize(), L / 2)), m.oc, m, Math.min(entre(c.t, 0.3, 0.5), 1 - entre(c.t, 3.4, 0.7))) }
      if (c.anda && c.k === 2) { const m = c.marco(T), q = c.enEscena(T, new V(0, T.oc * T.alto * 0.85, 0)); c.poner('aplicador', q, m.oc, m, visita(c, 0.5, 2.9)); lampara(c, q, m, m.oc, 3.3, 5.2, T) } }
  },
  // Cierra el espacio entre los dos dientes de adelante con resina
  diastema: ({ ds, T, pon }) => {
    const l = (T.arriba ? [11, 21] : [41, 31]).map(d => ds.get(d)!), hueco = 1.05, r = l.map(t => { const g = t.corona.geometry.clone(), p = new Float32Array(t.base.length); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return { t, g, p, o: pon(new THREE.Mesh(g, std({ color: '#f8f3e7', roughness: 0.2 })), t.grupo) } }); let antes = NaN
    return c => {
      c.correr(Object.fromEntries(l.map(t => [t.d, { mes: -hueco }]))); const a = [0, 1].map(i => c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 1.3 + i * 2.6, 1.2) : 1), h = a[0] * 10 + a[1]
      if (h !== antes) { antes = h; r.forEach(({ t, g, p }, j) => { for (let i = 0; i < p.length; i += 3) { const x = (t.base[i] * t.mes.x + t.base[i + 1] * t.mes.y + t.base[i + 2] * t.mes.z) / t.ancho, s = suave((x + 0.15) / 1.05) * a[j], e = suave((x + 0.35) / 0.3) * 0.07; for (let k = 0; k < 3; k++) p[i + k] = t.base[i + k] + t.nor[i + k] * e + [t.mes.x, t.mes.y, t.mes.z][k] * s * hueco * 1.0 } g.getAttribute('position').needsUpdate = true; g.computeVertexNormals() }) }
      r.forEach(({ o }, j) => { o.visible = a[j] > 0.01 }); if (!c.anda) return; const m = c.marco(T); if (c.k === 1) for (const j of [0, 1]) { const t = l[j], q = c.enEscena(t, t.mes.clone().multiplyScalar(t.ancho).addScaledVector(t.ves, t.fondo * 0.5).add(new V(0, t.oc * t.alto * (0.55 + 0.25 * Math.sin(c.t * 4)), 0))), e = m.ves.clone().addScaledVector(m.oc, 0.4).normalize(); if (c.t > 0.3 + j * 2.6 && c.t < 3 + j * 2.6) { c.poner('aplicador', q, e, m, visita(c, 0.4 + j * 2.6, 2.1 + j * 2.6)) } if (j) lampara(c, q, m, m.ves, 5.2, 6.8) }
      if (c.k === 2) c.poner('copa', c.enEscena(T, T.puntoFrente().clone().addScaledVector(T.mes, Math.sin(c.t * 2) * 5 + 2)), m.ves.clone().addScaledVector(m.oc, 0.4).normalize(), m, visita(c, 0.4, c.D - 1.2)).getObjectByName('punta')!.rotation.y = c.t * 26
    }
  },
  // Carillas en los seis dientes de adelante
  sonrisa: ({ ds, T }) => {
    const l = fila(T, 3).map(d => ds.get(d)!); return c => l.forEach((t, i) => {
      t.p.holo = c.k === 1 ? entre(c.t, 0.6 + i * 0.3, 0.8) : c.k === 2 ? 1 - entre(c.t, 0, 0.6) : 0; t.p.frente = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 0.8 + i * 0.55, 0.9) : 1; const a = 0.5 + i * 0.5; if (c.k >= 3) { t.p.carilla = c.k > 3 || c.t > a ? 1 : 0; t.p.carillaLejos = c.k > 3 ? 0 : claves(c.t, [[a, 40], [a + 1, 4], [a + 1.5, 0]]) }
      if (c.k === 2 && c.anda) { const m = c.marco(T), u = Math.max(0, Math.min(5, (c.t - 1.1) / 0.55)), j = Math.floor(u), A = l[j], B = l[Math.min(5, j + 1)], q = (x: Diente) => c.enEscena(x, x.ves.clone().multiplyScalar(x.fondo * 0.9 + 0.5).add(new V(0, x.oc * (2 + 2 * Math.sin(c.t * 7)), 0))); if (!i) c.poner('diamante', q(A).lerp(q(B), u % 1), m.oc.clone().addScaledVector(m.ves, 0.15).normalize(), m, visita(c, 0.4, c.D - 1.2)).getObjectByName('punta')!.rotation.y = c.t * 50 }
    })
  },
  // Radiografía: sensor por dentro, equipo por fuera
  radiografia: ({ T, pon }) => {
    const s = pon(new THREE.Group(), T.grupo), cu = new THREE.Mesh(new THREE.BoxGeometry(30, 22, 3.4), std({ color: '#2f3b45', roughness: 0.4 })), act = new THREE.Mesh(new THREE.BoxGeometry(27, 19, 0.3), std({ color: '#5b7383', roughness: 0.35, emissive: '#2bd4ff', emissiveIntensity: 0 })); act.position.z = 1.8; s.add(cu, act); s.quaternion.copy(giro(T)); const q = borde(T, atras(T), 3).addScaledVector(T.ves, -5)
    const tu = pon(new THREE.Group(), T.grupo), blanco = std({ color: '#f3f5f6', roughness: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide }); tu.add(new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 34, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, 17), blanco), new THREE.Mesh(new THREE.TorusGeometry(12, 0.9, 12, 48), std({ color: '#0596af', roughness: 0.4 }))); tu.quaternion.copy(giro(T))
    const haz = pon(new THREE.Mesh(new THREE.CylinderGeometry(11, 13, 26, 48, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8fe3ff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })), T.grupo); haz.quaternion.copy(giro(T)); haz.position.copy(T.ves).multiplyScalar(10)
    return c => { const a = c.k === 0 ? claves(c.t, [[0.6, 1], [2.4, 0]]) : c.k === 1 ? 0 : entre(c.t, 0.4, 1.2), b = c.k === 1 ? claves(c.t, [[0.5, 1], [2, 0]]) : c.k < 1 ? 1 : entre(c.t, 0.2, 1), toma = c.k === 1 && c.t < c.D ? entre(c.t, 2.6, 0.15) * (1 - entre(c.t, 3.2, 0.3)) : 0; s.visible = a < 0.99; s.position.copy(q).add(new V(0, T.oc * (a * 60 - 1.5), 0)); tu.visible = b < 0.99; tu.position.copy(T.ves).multiplyScalar(22 + b * 90); (act.material as THREE.MeshStandardMaterial).emissiveIntensity = toma * 1.4; (haz.material as THREE.MeshBasicMaterial).opacity = toma * 0.4; haz.visible = toma > 0.01 }
  },
  // Protege el nervio cuando la caries llegó muy cerca
  recubrimiento: ({ T, pon }) => {
    const o = pon(bulto('#ffffff'), T.grupo); o.position.copy(T.foco).addScaledVector(T.dir, -2.9); return c => { const s = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 1.6, 1.2) : 1; o.visible = s > 0.02 && T.p.vidrio > 0.05; o.scale.set(2 * s, 1 * s, 2 * s); if (c.k === 2 && c.anda) { const m = c.marco(T), e = T.d % 10 <= 3 ? m.ves : m.oc; c.poner('aplicador', c.enEscena(T, T.foco.clone().addScaledVector(T.dir, -1.6)), e, m, visita(c, 0.5, c.D - 1.3)) } }
  },
  // Blanqueamiento por dentro de un diente que cambió de color
  blancoInterno: ({ T, pon }) => {
    const p = borde(T, atras(T), T.alto * 0.42), hoyo = pon(bulto('#6b4a2c'), T.grupo), gel = pon(bulto('#58b0f0'), T.grupo), tapa = pon(bulto('#fffaf0'), T.grupo); for (const o of [hoyo, gel, tapa]) { o.quaternion.copy(giro(T)); o.position.copy(p).addScaledVector(T.ves, 0.35) }
    return c => { const a = c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 1.8, 1.8) : 1, b = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 1.2, 1.4) : 1, d = c.k < 2 ? 0 : c.k === 2 ? entre(c.t, 3.8, 0.9) : 1; hoyo.visible = a > 0.02 && c.k < 3; hoyo.scale.set(1.7 * a, 2 * a, 0.7); gel.visible = b > 0.02 && c.k < 3; gel.scale.set(1.6 * b, 1.9 * b, 0.95 * b); tapa.visible = d > 0.02; tapa.scale.set(1.85 * d, 2.15 * d, 1.1 * d); if (!c.anda) return; const m = c.marco(T), q = c.enEscena(T, p), e = m.oc.clone().addScaledVector(m.ves, -0.9).normalize(); if (c.k === 1) c.poner('turbina', q.addScaledVector(e, 0.4), e, m, visita(c, 0.5, c.D - 1.1)).getObjectByName('punta')!.rotation.y = c.t * 50; if (c.k === 2) c.poner(c.t < 3 ? 'jeringa' : 'aplicador', q.addScaledVector(e, 0.8), e, m, c.t < 3 ? visita(c, 0.4, 2.2) : visita(c, 3, 4.8)) }
  },
  // Infección en la punta de la raíz (retratamiento)
  lesion: ({ T, mat, pon }) => { T.armarLimas(mat); const l = T.puntas.map(p => { const o = pon(bulto('#8e2430'), T.grupo); o.position.copy(p).add(new V(0, -T.oc * 0.9, 0)); (o.material as THREE.MeshStandardMaterial).transparent = true; (o.material as THREE.MeshStandardMaterial).opacity = 0.6; o.renderOrder = 2; return o }); return c => { const s = pasa(c, [1, 1, 1, 0.75, 0.2], 0.8, 2.4); l.forEach((o, i) => { const f = c.k === 0 ? entre(c.t, 1 + i * 0.3, 1.6) : 1; o.visible = s * f > 0.05; o.scale.setScalar(Math.max(0.01, 2 * s * f)) }) } },
  // Cirugía apical: se saca la punta de la raíz con la infección
  apical: ({ T, mat, pon }) => {
    T.armarLimas(mat); const p = T.puntas[0] || new V(0, -T.oc * 14, 0), yc = p.y * T.oc + 3.2, cuerpo = pon(new THREE.Mesh(cortar(T, v => v.y * T.oc - yc), matDiente()), T.grupo), punta = pon(new THREE.Mesh(cortar(T, v => yc - v.y * T.oc), matDiente()), T.grupo), les = pon(bulto('#8e2430'), T.grupo), sello = pon(new THREE.Mesh(new THREE.CylinderGeometry(1, 0.8, 1.4, 20), std({ color: '#ffffff', roughness: 0.4 })), T.grupo); les.position.copy(p).addScaledVector(T.ves, 0.6); sello.position.set(p.x * 0.8, T.oc * (yc + 0.3), p.z * 0.8)
    const ven = pon(new THREE.Mesh(new THREE.TorusGeometry(4, 0.35, 10, 40), std({ color: '#a3262f', roughness: 0.5 })), T.grupo); ven.quaternion.copy(giro(T)); ven.position.copy(p).addScaledVector(T.ves, 3.4)
    return c => { T.p.ver = 0; const f = c.k < 2 ? 0 : c.k === 2 ? claves(c.t, [[3.2, 0], [5, 1]]) : 1, l = c.k === 0 ? 0.3 + 0.7 * entre(c.t, 0.8, 1.8) : c.k < 2 ? 1 : c.k === 2 ? 1 - entre(c.t, 3.4, 1.4) : 0, v = c.k < 1 ? 0 : c.k === 1 ? entre(c.t, 1.4, 1.8) : c.k < 4 ? 1 : 1 - entre(c.t, 0.6, 1.4); cuerpo.visible = true; punta.visible = f < 0.98; punta.position.copy(T.ves).multiplyScalar(f * 40); les.visible = l > 0.03; les.scale.setScalar(Math.max(0.01, 3.1 * l)); sello.visible = c.k > 3 || (c.k === 3 && c.t > 1.8); ven.visible = v > 0.02; ven.scale.setScalar(Math.max(0.01, v))
      if (!c.anda) return; const m = c.marco(T), q = c.enEscena(T, p.clone().addScaledVector(T.ves, T.fondo + 1)), e = m.ves.clone().addScaledVector(m.oc, 0.25).normalize(); if (c.k === 1) { const a = c.t * 3; c.poner('bisturi', q.clone().add(new V(Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0)), e, m, visita(c, 0.5, c.D - 1.2)) } if (c.k === 2) { const x = c.enEscena(T, new V(p.x, T.oc * yc, p.z).addScaledVector(T.ves, 2.6 - 1.6 * entre(c.t, 1.4, 1.8)).addScaledVector(T.mes, Math.sin(c.t * 5) * 1.8)); c.poner('turbina', x, e, m, visita(c, 0.5, 3.2)).getObjectByName('punta')!.rotation.y = c.t * 50; if (c.t > 1.3 && c.t < 3.3) c.agua(x, m.ves, c.t) } if (c.k === 3) c.poner('aplicador', c.enEscena(T, sello.position.clone().addScaledVector(T.ves, 1.4)), e, m, visita(c, 0.5, 2.4)) }
  },
  // Encía que bajó y dejó a la vista el cuello
  cuello: ({ T }) => c => { c.tejidos({ [T.d]: { encia: -1.3 } }) },
  // Cepillo interdental entre los dientes de adelante
  higiene: ({ ds, T }) => c => {
    if (c.k !== 2 || !c.anda) return; const l = T.d > 50 ? [83, 82, 81, 71, 72, 73] : T.arriba ? [13, 12, 11, 21, 22, 23] : [43, 42, 41, 31, 32, 33], u = Math.max(0, Math.min(2.999, (c.t - 0.9) / 1.6)), i = Math.floor(u), f = u - i, A = ds.get(l[i + 1])!, B = ds.get(l[i + 2])!, q = (t: Diente, z: number) => c.enEscena(t, t.ves.clone().multiplyScalar(z).add(new V(0, t.oc * 1.6, 0))), mete = Math.sin(Math.min(1, f / 0.85) * Math.PI) * 6, p = q(A, 7 - mete).lerp(q(B, 7 - mete), 0.5), m = c.marco(A), n = m.ves.clone().add(c.marco(B).ves).normalize()
    c.poner('interdental', p, n, { ...m, ves: m.oc }, visita(c, 0.3, c.D - 1.1)).getObjectByName('punta')!.rotation.y = c.t * 6
  },
}
export function crearExtra(id: string, w: Taller): Extra {
  const objetos: THREE.Object3D[] = [], cuadro = EXTRAS[id]({ ...w, pon: (o, padre) => { padre.add(o); objetos.push(o); return o } }); return { cuadro, objetos }
}
