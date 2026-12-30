// Prótesis del arco de abajo: removible de acrílico, flexible (Valplast) y sobre implantes. Se modelan calzadas sobre la encía.
// Todo queda en las coordenadas del arco (mm), así que la pieza completa se puede levantar, ladear o doblar.
import * as THREE from 'three'
import type { Diente } from './diente'
import { mucosa, suave } from './ritmo'

export type TipoProtesis = 'acrilico' | 'flexible' | 'implantes' | 'total' | 'metalica' | 'cucharita' | 'hibrida'
type V3 = THREE.Vector3
const V = THREE.Vector3
export const ORDEN = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38], N = 170, M = 56, LIM = 1.98, HONDO = 3.2 // M ángulos entre -LIM (por fuera) y LIM (por la lengua)

type Arco = { c: V3[]; arr: V3[]; fuera: V3[]; s: number[]; de: Map<number, number> }
// El camino que siguen los dientes, con sus direcciones: hacia arriba y hacia la mejilla
function arco(ds: Map<number, Diente>, orden = ORDEN): Arco {
  const l = orden.map(d => ds.get(d)!), p = l.map(t => new V().setFromMatrixPosition(t.grupo.matrix)), up = l.map(t => new V(0, t.oc, 0).transformDirection(t.grupo.matrix))
  p.unshift(p[0].clone().multiplyScalar(2).sub(p[1])); p.push(p[p.length - 1].clone().multiplyScalar(2).sub(p[p.length - 2])); up.unshift(up[0]); up.push(up[up.length - 1])
  const k = new THREE.CatmullRomCurve3(p, false, 'centripetal'), kU = new THREE.CatmullRomCurve3(up, false, 'centripetal')
  let c = Array.from({ length: N }, (_, i) => k.getPoint(i / (N - 1))), arr = Array.from({ length: N }, (_, i) => kU.getPoint(i / (N - 1)))
  const lisa = (a: V3[]) => a.map((x, i) => i && i < N - 1 ? x.clone().multiplyScalar(2).add(a[i - 1]).add(a[i + 1]).multiplyScalar(0.25) : x.clone())
  for (let v = 0; v < 14; v++) { c = lisa(c); arr = lisa(arr) }
  const fuera = c.map((_, i) => { const t = c[Math.min(N - 1, i + 1)].clone().sub(c[Math.max(0, i - 1)]).normalize(), u = arr[i]; u.addScaledVector(t, -u.dot(t)).normalize(); return t.cross(u).normalize() }), medio = N >> 1
  if (fuera[medio].z < 0) for (const x of fuera) x.negate()
  const s = [0]; for (let i = 1; i < N; i++) s.push(s[i - 1] + c[i].distanceTo(c[i - 1]))
  const de = new Map(l.map(t => { const q = new V().setFromMatrixPosition(t.grupo.matrix); let m = 0; for (let i = 1; i < N; i++) if (c[i].distanceToSquared(q) < c[m].distanceToSquared(q)) m = i; return [t.d, s[m]] as const }))
  return { c, arr, fuera, s, de }
}
const ang = (j: number) => -LIM + 2 * LIM * j / (M - 1), centro = (A: Arco, i: number) => A.c[i].clone().addScaledVector(A.arr[i], -HONDO)
const dir = (A: Arco, i: number, a: number) => A.arr[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(A.fuera[i], -Math.sin(a) * 1)

// Hasta dónde llega la superficie de la encía (y de los dientes que quedan) en cada dirección
function medir(A: Arco, encia: THREE.BufferGeometry, quedan: Diente[] | null) {
  const tri: number[][] = [], v = new V(), junta = (g: THREE.BufferGeometry, m: THREE.Matrix4 | null, vale: (i: number) => boolean) => { const p = g.getAttribute('position'), ix = g.index!.array, q = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); v.toArray(q, i * 3) } for (let i = 0; i < ix.length; i += 3) { if (!vale(ix[i])) continue; const t: number[] = []; for (let k = 0; k < 3; k++) t.push(q[ix[i + k] * 3], q[ix[i + k] * 3 + 1], q[ix[i + k] * 3 + 2]); tri.push(t) } }
  const leer = () => {
    const R = new Float32Array(N * M).fill(NaN), rayo = new THREE.Ray(), a = new V(), b = new V(), c = new V(), h = new V()
    for (let i = 0; i < N; i++) { const o = centro(A, i), tan = new V().crossVectors(A.arr[i], A.fuera[i]), cerca = tri.filter(t => { const d0 = (t[0] - o.x) * tan.x + (t[1] - o.y) * tan.y + (t[2] - o.z) * tan.z, d1 = (t[3] - o.x) * tan.x + (t[4] - o.y) * tan.y + (t[5] - o.z) * tan.z, d2 = (t[6] - o.x) * tan.x + (t[7] - o.y) * tan.y + (t[8] - o.z) * tan.z; return Math.min(d0, d1, d2) <= 0 && Math.max(d0, d1, d2) >= 0 && Math.hypot(t[0] - o.x, t[1] - o.y, t[2] - o.z) < 16 })
      for (let j = 0; j < M; j++) { rayo.origin.copy(o); rayo.direction.copy(dir(A, i, ang(j))); let r = NaN; for (const t of cerca) { a.fromArray(t, 0); b.fromArray(t, 3); c.fromArray(t, 6); if (rayo.intersectTriangle(a, b, c, false, h)) { const d = h.distanceTo(o); if (d < 11.5 && !(d <= r)) r = d } } R[i * M + j] = r } }
    return R
  }
  junta(encia, null, () => true); const solo = leer(); tri.length = 0; if (!quedan) return { solo, diente: solo }
  for (const t of quedan) junta(t.fuera.geometry, t.grupo.matrix, i => !!t.esCorona[i]); const diente = leer()
  return { solo, diente }
}
// Rellena lo que no tocó nada (los huecos de los dientes) y alisa
function alisar(R: Float32Array, vueltas: number) {
  let r = R.slice(); const at = (i: number, j: number) => r[Math.max(0, Math.min(N - 1, i)) * M + Math.max(0, Math.min(M - 1, j))]
  for (let v = 0; v < 60 && r.some(Number.isNaN); v++) { const n = r.slice(); for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) if (Number.isNaN(r[i * M + j])) { let s = 0, k = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = at(i + a, j + b); if (!Number.isNaN(x)) { s += x; k++ } } if (k) n[i * M + j] = s / k } r = n }
  for (let v = 0; v < vueltas; v++) { const n = r.slice(); for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) n[i * M + j] = (at(i, j) * 4 + at(i - 1, j) * 2 + at(i + 1, j) * 2 + at(i, j - 1) + at(i, j + 1)) / 10; r = n }
  return r
}
// Tapa los pozos que dejan las raíces: primero sube a lo más alto de alrededor y después vuelve a bajar
function taparPozos(R: Float32Array, a = 7, b = 12) {
  const pasa = (T: Float32Array, di: number, dj: number, f: (a: number, b: number) => number) => { const n = T.slice(); for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { let x = T[i * M + j]; for (let k = -Math.max(di, dj); k <= Math.max(di, dj); k++) { const a = i + (di ? k : 0), b = j + (dj ? k : 0); if (a >= 0 && a < N && b >= 0 && b < M) x = f(x, T[a * M + b]) } n[i * M + j] = x } return n }
  return pasa(pasa(pasa(pasa(R, 0, b, Math.max), a, 0, Math.max), a, 0, Math.min), 0, b, Math.min)
}
type Zona = [number, number, number, number, number?] // desde y hasta (mm a lo largo del arco), desde y hasta (ángulo), radio de las esquinas
// Qué tan adentro de las zonas está cada punto (mm); negativo es fuera
function campo(A: Arco, zonas: Zona[]) {
  const F = new Float32Array(N * M)
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { let m = -99; for (const [s0, s1, a0, a1, r = 3] of zonas) { const qx = Math.abs(A.s[i] - (s0 + s1) / 2) - (s1 - s0) / 2 + r, qy = Math.abs(ang(j) - (a0 + a1) / 2) * 6 - (a1 - a0) * 3 + r, d = r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0); const k = Math.max(0, 1 - Math.abs(d - m) / 2.2); m = Math.max(m, d) + k * k * 0.55 } F[i * M + j] = m }
  return F
}
// Lámina que sigue la superficie: cara de afuera redondeada hacia los bordes y cara de adentro que calza en la encía
function lamina(A: Arco, R: Float32Array, F: Float32Array, grosor: number, borde: number, dentro: number | null, vuelta = false, filo = 0.12) {
  const pos: number[] = [], idx: number[] = [], orilla: number[] = []
  const cara = (extra: (i: number, j: number, f: number) => number, rev: boolean) => {
    const ya = new Map<string, number>(), punto = (x: number, y: number) => { const clave = `${x.toFixed(4)},${y.toFixed(4)}`; let k = ya.get(clave); if (k !== undefined) return k
      const i = Math.floor(Math.min(N - 1.0001, x)), j = Math.floor(Math.min(M - 1.0001, y)), u = x - i, w = y - j, mez = (T: Float32Array) => (T[i * M + j] * (1 - w) + T[i * M + j + 1] * w) * (1 - u) + (T[(i + 1) * M + j] * (1 - w) + T[(i + 1) * M + j + 1] * w) * u, a = -LIM + 2 * LIM * y / (M - 1)
      const r = mez(R) + extra(x, y, mez(F)), p = centro(A, i).lerp(centro(A, i + 1), u).addScaledVector(dir(A, i, a).lerp(dir(A, i + 1, a), u).normalize(), r); k = pos.length / 3; pos.push(p.x, p.y, p.z); orilla.push(mez(F)); ya.set(clave, k); return k }
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < M - 1; j++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], f = q.map(([a, b]) => F[a * M + b]); if (f.every(x => x <= 0)) continue
      const l: number[] = []; for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4], fa = f[k], fb = f[(k + 1) % 4]; if (fa > 0) l.push(punto(a[0], a[1])); if (fa > 0 !== fb > 0) { const t = fa / (fa - fb); l.push(punto(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) } }
      for (let k = 1; k < l.length - 1; k++) if (rev !== vuelta) idx.push(l[0], l[k + 1], l[k]); else idx.push(l[0], l[k], l[k + 1])
    }
  }
  const curva = (f: number) => { const x = 1 - Math.max(0, Math.min(1, f / borde)); return Math.sqrt(Math.max(0, 1 - x * x)) }
  cara((_i, _j, f) => grosor * curva(f) + filo, false); if (dentro !== null) cara(() => dentro, true)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.userData.orilla = orilla; return g
}
// Deja solo el pedazo más grande: los restos de los pozos de las raíces se verían al hacer transparente la encía
function mayor(ix: number[], P: Float32Array) {
  const n = P.length / 3, de = Int32Array.from({ length: n }, (_, i) => i), raiz = (i: number) => { while (de[i] !== i) { de[i] = de[de[i]]; i = de[i] } return i }, ya = new Map<string, number>()
  for (const i of new Set(ix)) { const k = `${P[i * 3].toFixed(2)},${P[i * 3 + 1].toFixed(2)},${P[i * 3 + 2].toFixed(2)}`, j = ya.get(k); if (j === undefined) ya.set(k, i); else de[raiz(i)] = raiz(j) }
  for (let i = 0; i < ix.length; i += 3) { const a = raiz(ix[i]); de[raiz(ix[i + 1])] = a; de[raiz(ix[i + 2])] = a }
  const c = new Map<number, number>(); for (let i = 0; i < ix.length; i += 3) { const a = raiz(ix[i]); c.set(a, (c.get(a) || 0) + 1) } const m = [...c].sort((a, b) => b[1] - a[1])[0][0]; const r: number[] = []; for (let i = 0; i < ix.length; i += 3) if (raiz(ix[i]) === m || c.get(raiz(ix[i]))! > c.get(m)! * 0.3) r.push(ix[i], ix[i + 1], ix[i + 2]); return r
}
// Donde falta un diente la encía queda como un lomo liso, sin los pozos de las raíces
function cerrar(A: Arco, solo: Float32Array, zonas: Zona[], vuelta = false, fino = false) {
  const suelo = alisar(solo, 4), tope = HONDO + 0.3, Ff = campo(A, zonas), tapado = taparPozos(suelo), plano = suelo.map((x, k) => { const w = suave((1.2 - Math.abs(ang(k % M))) / 0.45); return x + (tapado[k] - x) * w }), cerrada = plano.slice()
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const k = i * M + j, c = Math.cos(ang(j)), z = Math.sin(ang(j)) ** 2 / 13, h = z < 1e-4 ? tope / c : (Math.sqrt(c * c + 4 * z * tope) - c) / (2 * z), w = suave(Ff[k] / 2.5 + 0.4); if (h < plano[k]) plano[k] += (h - plano[k]) * w } // lomo redondeado
  if (fino) { const al = (a: number) => Math.round((a + LIM) / (2 * LIM) * (M - 1)); for (let i = 0; i < N; i++) for (const s of [-1, 1]) { let ancho = 0; for (let q = -2; q <= 2; q++) ancho += suelo[Math.max(0, Math.min(N - 1, i + q)) * M + al(s * 1.62)] / 5; for (let j = 0; j < M; j++) { const a = ang(j) * s; if (a > 0.05 && a < 1.62) { const k = i * M + j, max = ancho / Math.sin(a); if (plano[k] > max) plano[k] = max; if (cerrada[k] > max) cerrada[k] = max } } } } // no más ancho que la pared de la encía
  const liso = alisar(plano, 10); for (let k = 0; k < liso.length; k++) { const b = suelo[k] + (cerrada[k] - suelo[k]) * suave(Ff[k] + 0.5); liso[k] += (b - liso[k]) * (1 - (fino ? suave((Ff[k] + 0.2) / 3) : suave(Ff[k] / 5 + 0.5))) }
  // La encía y el hueso del modelo se bajan en esos espacios para que no asomen, y se quita lo que queda debajo
  const ajustar = (g: THREE.BufferGeometry, bajo: number, sacar: boolean): Ajuste => {
    const P0 = g.getAttribute('position').array as Float32Array, pos = P0.slice(), fuera = new Uint8Array(P0.length / 3), q = new V(), e = new V()
    for (let i = 0; i < P0.length; i += 3) { q.fromArray(P0, i); let n = 0, m = 1e9; for (let k = 0; k < N; k++) { const d = A.c[k].distanceToSquared(q); if (d < m) { m = d; n = k } } if (m > (fino && sacar ? 420 : 170)) continue
      const o = centro(A, n); e.copy(q).sub(o); const a = Math.atan2(-e.dot(A.fuera[n]), e.dot(A.arr[n])), j0 = Math.round((a + LIM) / (2 * LIM) * (M - 1)), j = Math.max(0, Math.min(M - 1, j0)), k = n * M + j, r = e.length()
      if (sacar && (Ff[k] > 1.6 || (Ff[n * M + (M >> 1)] > 0.5 && r < suelo[k] * 0.78))) fuera[i / 3] = 1; if (sacar && fino && Ff[k] > 1 && Math.abs(ang(j)) < 1.65 && j === j0 && r < liso[k] - 1) fuera[i / 3] = 2
      if (sacar && fino && j !== j0 && Ff[n * M + (M >> 1)] > 1 && Math.abs(e.dot(A.fuera[n])) < suelo[k] * 0.55) fuera[i / 3] = 2 // fondo de los pozos
      const w = suave(Ff[k] / 3 + (sacar ? 0.8 : 0.45)) * (sacar ? 1 : 1 - suave((r - 8) / 4)), max = liso[k] - bajo; if (j === j0 && w > 0 && r > max && r < 12.5) q.copy(o).addScaledVector(e, (r + (max - r) * w) / r).toArray(pos, i) }
    const ix = g.index!.array, idx: number[] = []; for (let i = 0; i < ix.length; i += 3) if (!(fuera[ix[i]] && fuera[ix[i + 1]] && fuera[ix[i + 2]]) && Math.max(fuera[ix[i]], fuera[ix[i + 1]], fuera[ix[i + 2]]) < 2) idx.push(ix[i], ix[i + 1], ix[i + 2])
    if (sacar && fino) { const l = mayor(idx, pos); return { pos, indice: new THREE.BufferAttribute(new Uint16Array(l), 1) } }
    return { pos, indice: new THREE.BufferAttribute(new Uint16Array(idx), 1) }
  }
  const geo = lamina(A, liso, Ff, fino ? 0.32 : 0.45, fino ? 3 : 2.4, null, vuelta, fino ? 0.03 : 0.12), n = geo.getAttribute('position').count; geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3))
  return { liso, geo, ajustar }
}
// Lo mismo para los dientes que le faltan al paciente, arriba o abajo. La medición del arco se hace una sola vez.
export type Cerrador = (faltan: number[]) => { geo: THREE.BufferGeometry; ajustar: (g: THREE.BufferGeometry, bajo: number, sacar: boolean) => Ajuste }
export function cerrador(ds: Map<number, Diente>, encia: THREE.BufferGeometry, orden: number[]): Cerrador {
  const p0 = (encia.getAttribute('position').array as Float32Array).slice(), n0 = (encia.getAttribute('normal').array as Float32Array).slice(), c0 = (encia.getAttribute('color').array as Float32Array).slice(), A = arco(ds, orden), { solo } = medir(A, encia, null), arriba = ds.get(orden[0])!.arriba, fin = A.s[N - 1], s = (i: number) => A.de.get(orden[i])!
  return faltan => {
    const zonas: Zona[] = []; for (let i = 0; i < orden.length; i++) { if (!faltan.includes(orden[i])) continue; let j = i; while (j + 1 < orden.length && faltan.includes(orden[j + 1])) j++; const a = i ? (s(i - 1) + s(i)) / 2 - 0.1 : 1, b = j < orden.length - 1 ? (s(j) + s(j + 1)) / 2 + 0.1 : fin - 1; zonas.push([a, b, -1.7, 1.7, Math.min(3.6, (b - a) * 0.36)]); i = j }
    // En la orilla toma la luz y el color de la encía que toca, para que no se note la unión
    const r = cerrar(A, solo, zonas, arriba, true), g = r.geo, P = g.getAttribute('position'), Q = g.getAttribute('normal') as THREE.BufferAttribute, C = g.getAttribute('color') as THREE.BufferAttribute, f = g.userData.orilla as number[], a = new V(), b = new V()
    for (let i = 0; i < P.count; i++) { if (f[i] > 2) continue; let m = 1e9, n = 0; const x = P.getX(i), y = P.getY(i), z = P.getZ(i); for (let k = 0; k < p0.length; k += 3) { const d = (p0[k] - x) ** 2 + (p0[k + 1] - y) ** 2 + (p0[k + 2] - z) ** 2; if (d < m) { m = d; n = k } } const w = suave(f[i] / 2); a.fromArray(n0, n).lerp(b.fromBufferAttribute(Q, i), w).normalize(); Q.setXYZ(i, a.x, a.y, a.z); C.setXYZ(i, c0[n] + (1 - c0[n]) * w, c0[n + 1] + (1 - c0[n + 1]) * w, c0[n + 2] + (1 - c0[n + 2]) * w) }
    return r
  }
}

// Alambre que rodea el diente por fuera, desde la base
function gancho(t: Diente, haciaAtras: number) {
  const mes = t.mes, ves = t.ves, P = t.base, radio = (x: number, z: number, y: number) => { let r = 0; for (let i = 0; i < P.length; i += 3) { if (!t.esCorona[i / 3] || Math.abs(P[i + 1] * t.oc - y) > 0.9) continue; const a = P[i] * mes.x + P[i + 1] * mes.y + P[i + 2] * mes.z, b = P[i] * ves.x + P[i + 1] * ves.y + P[i + 2] * ves.z, h = Math.hypot(a, b); if (h > r && (a * x + b * z) / (h || 1) > 0.965) r = h } return r }
  const l: V3[] = [], pon = (x: number, z: number, y: number, r: number) => l.push(mes.clone().multiplyScalar(x * r).addScaledVector(ves, z * r).add(new V(0, y * t.oc, 0)))
  const a0 = Math.PI * 1.08, a1 = 0.32, cola = Math.max(t.ancho, 3) + 3.2 // del lado de la base hacia el lado libre, por la cara de afuera
  pon(-1, 0.18, -0.6, cola); pon(-1, 0.2, 1.4, cola - 1.6)
  for (let k = 0; k <= 12; k++) { const a = a0 - (a0 - a1) * k / 12, x = Math.cos(a), z = Math.sin(a), y = 2.9 - 0.9 * suave(k / 12) + 0.5 * Math.sin(k / 12 * Math.PI); pon(x, z, y, (radio(x, z, y) || t.ancho) + 0.35) }
  if (haciaAtras < 0) { /* siempre parte por distal */ }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l, false, 'centripetal'), 90, 0.46, 10), punta = new THREE.SphereGeometry(0.56, 14, 10); punta.translate(l[l.length - 1].x, l[l.length - 1].y, l[l.length - 1].z)
  return [g, punta].map(x => { x.applyMatrix4(t.grupo.matrix); return voltear(x, t.grupo.matrix) })
}
// Los dientes del lado izquierdo son un espejo: se invierte el orden para que no queden al revés
function voltear(g: THREE.BufferGeometry, m: THREE.Matrix4) { if (m.determinant() < 0) { const ix = g.index!.array as Uint16Array; for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a } } return g }

export type Ajuste = { pos: Float32Array; indice: THREE.BufferAttribute }
export type Protesis = { pieza: THREE.Group; reborde: THREE.Mesh; lisos: Ajuste[]; anclas: THREE.Group[]; cubeta: THREE.Group; capa: THREE.Mesh; tornillos: THREE.Group[]; centro: V3; doblar: { value: number }; soltar: () => void }
export const CASOS: Record<TipoProtesis, { faltan: number[]; lleva: number[]; pilares: number[] }> = {
  acrilico: { faltan: [36, 37, 38, 46, 47, 48], lleva: [36, 37, 46, 47], pilares: [] },
  flexible: { faltan: [35, 36, 45, 46, 38, 48], lleva: [35, 36, 45, 46], pilares: [] },
  implantes: { faltan: ORDEN, lleva: [36, 35, 34, 33, 32, 31, 41, 42, 43, 44, 45, 46], pilares: [44, 42, 32, 34] },
  total: { faltan: ORDEN, lleva: [37, 36, 35, 34, 33, 32, 31, 41, 42, 43, 44, 45, 46, 47], pilares: [] },
  metalica: { faltan: [36, 37, 38, 46, 47, 48], lleva: [36, 37, 46, 47], pilares: [] },
  cucharita: { faltan: [41], lleva: [41], pilares: [] },
  hibrida: { faltan: ORDEN, lleva: [36, 35, 34, 33, 32, 31, 41, 42, 43, 44, 45, 46], pilares: [45, 42, 32, 35] },
}
export function crearProtesis(tipo: TipoProtesis, ds: Map<number, Diente>, encia: THREE.Mesh, hueso: THREE.Mesh): Protesis {
  const caso = CASOS[tipo], completa = caso.faltan === ORDEN, parcial = tipo === 'acrilico' || tipo === 'metalica', A = arco(ds), quedan = ORDEN.filter(d => !caso.faltan.includes(d)).map(d => ds.get(d)!), { solo, diente } = medir(A, encia.geometry, quedan), s = (d: number) => A.de.get(d)!, fin = A.s[N - 1]
  const zonasFalta: Zona[] = completa ? [[4, fin - 4, -1.75, 1.75, 4]] : tipo === 'cucharita' ? [[(s(42) + s(41)) / 2 + 0.2, (s(41) + s(31)) / 2 - 0.2, -1.3, 1.3, 1.6]] : parcial ? [[1, (s(46) + s(45)) / 2 - 0.4, -1.5, 1.5, 4], [(s(35) + s(36)) / 2 + 0.4, fin - 1, -1.5, 1.5, 4]] : [[(s(47) + s(46)) / 2 + 0.4, (s(45) + s(44)) / 2 - 0.4, -1.5, 1.5, 4], [(s(34) + s(35)) / 2 + 0.4, (s(36) + s(37)) / 2 - 0.4, -1.5, 1.5, 4], [0.5, (s(48) + s(47)) / 2 - 0.3, -1.5, 1.5, 3], [(s(37) + s(38)) / 2 + 0.3, fin - 0.5, -1.5, 1.5, 3]]
  const { liso, geo, ajustar } = cerrar(A, solo, zonasFalta), reborde = new THREE.Mesh(geo, mucosa((encia.material as THREE.MeshStandardMaterial).clone())), lisos = [ajustar(encia.geometry, 0.1, true), ajustar(hueso.geometry, 1.1, false)]

  // Base de la prótesis: sobre la encía y, donde quedan dientes, apoyada en ellos por el lado de la lengua
  const conDientes = liso.slice(); for (let k = 0; k < conDientes.length; k++) if (diente[k] > conDientes[k]) conDientes[k] = diente[k]
  const calce = alisar(taparPozos(conDientes, 5, 2), 5); for (let k = 0; k < calce.length; k++) calce[k] = Math.max(calce[k], conDientes[k])
  const R = alisar(calce, 4), zonas: Zona[] = tipo === 'total' ? [[s(48) + 1, s(38) - 1, -1.66, 1.6, 4]] : tipo === 'hibrida' ? [[s(46) - 5, s(36) + 5, -1.12, 1.05, 3.4]] : completa ? [[s(47) - 1, s(37) + 1, -1.62, 1.55, 4]]
    : tipo === 'cucharita' ? [[s(43) - 1, s(33) + 1, 0.62, 1.7, 3], [(s(42) + s(41)) / 2 - 0.1, (s(41) + s(31)) / 2 + 0.1, -0.5, 1.2, 1.5]] : tipo === 'metalica' ? [[s(48) + 2, (s(46) + s(45)) / 2 + 0.2, -1.5, 1.6, 4], [(s(35) + s(36)) / 2 - 0.2, s(38) - 2, -1.5, 1.6, 4]] : tipo === 'acrilico'
    ? [[s(48) + 2, (s(46) + s(45)) / 2 + 0.2, -1.4, 1.6, 4], [(s(35) + s(36)) / 2 - 0.2, s(38) - 2, -1.4, 1.6, 4], [s(46), s(36), 0.7, 1.78, 3]]
    : [[(s(47) + s(46)) / 2 - 0.2, (s(45) + s(44)) / 2 + 0.2, -1.45, 1.6, 3], [(s(34) + s(35)) / 2 - 0.2, (s(36) + s(37)) / 2 + 0.2, -1.45, 1.6, 3], [s(45), s(35), 0.7, 1.78, 3], // y los ganchos: la misma resina abraza por fuera a los vecinos
      [s(47) - 2.6, s(46), -1.42, -0.8, 1.6], [s(45), s(44) + 2.2, -1.42, -0.8, 1.6], [s(34) - 2.2, s(35), -1.42, -0.8, 1.6], [s(36), s(37) + 2.6, -1.42, -0.8, 1.6]]
  const doblar = { value: 0 }, eje = new V(0, 1, 0), cen = new V(); for (const d of [46, 43, 41, 31, 33, 36]) cen.add(new V().setFromMatrixPosition(ds.get(d)!.grupo.matrix)); cen.divideScalar(6)
  // Doblar: los costados suben o bajan respecto del centro
  const flexible = <T extends THREE.Material>(m: T) => { m.onBeforeCompile = x => { x.uniforms.uDobla = doblar; x.vertexShader = 'uniform float uDobla;\n' + x.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += uDobla * position.x * position.x / 60.0; transformed.x *= 1.0 - abs(uDobla) * 0.05;') }; return m }
  const base = flexible(new THREE.MeshStandardMaterial(tipo === 'flexible' ? { color: '#e58f8c', roughness: 0.2, transparent: true, opacity: 0.93 } : { color: '#e0707a', roughness: 0.22 })), loza = flexible(new THREE.MeshStandardMaterial({ color: '#f7f2e6', roughness: 0.2, side: THREE.DoubleSide })), metal = flexible(new THREE.MeshStandardMaterial({ color: '#dfe5ea', roughness: 0.25, metalness: 0.9 })), broche = new THREE.MeshStandardMaterial({ color: '#d9b45a', roughness: 0.3, metalness: 0.85 }), goma = new THREE.MeshStandardMaterial({ color: '#4aa3df', roughness: 0.5 })
  const pieza = new THREE.Group(), pon = (g: THREE.BufferGeometry, m: THREE.Material, a: THREE.Object3D = pieza) => { const o = new THREE.Mesh(g, m); a.add(o); return o }
  pon(lamina(A, R, campo(A, zonas), tipo === 'flexible' ? 1.3 : 1.5, tipo === 'flexible' ? 1.6 : 2.2, 0.02), base)
  for (const d of caso.lleva) { const t = ds.get(d)!, g = t.corona.geometry.clone(), P = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) if (P.getY(i) * t.oc < 1) P.setY(i, t.oc); g.applyMatrix4(t.grupo.matrix); pon(voltear(g, t.grupo.matrix), loza) }
  if (tipo === 'metalica') { const F = campo(A, [[s(46) - 3, s(36) + 3, 1.12, 1.62, 1.4], [s(45) - 1.5, s(45) + 1.5, 0.5, 1.4, 1.2], [s(35) - 1.5, s(35) + 1.5, 0.5, 1.4, 1.2]]); pon(lamina(A, R, F, 1.5, 1.2, 0.02), metal) } // barra colada
  if (parcial) for (const d of [35, 45]) for (const g of gancho(ds.get(d)!, 1)) pon(g, metal)

  // Anclajes que se atornillan en los implantes, y los broches que lleva la prótesis por debajo
  const anclas = caso.pilares.map(d => { const t = ds.get(d)!, g = new THREE.Group(), q = new THREE.Group(); g.applyMatrix4(t.grupo.matrix); g.matrixAutoUpdate = false; g.matrix.copy(t.grupo.matrix); q.name = 'sube'; g.add(q)
    pon(new THREE.LatheGeometry([[0, -2.2], [1.5, -2.2], [1.75, -0.6], [1.95, 0.5], [1.95, 1.1], [1.6, 1.35], [1.6, 1.8], [1.95, 2.1], [1.95, 2.7], [1.7, 2.95], [0.8, 2.95], [0.7, 1.9], [0, 1.9]].map(([a, b]) => new THREE.Vector2(a, b)), 36), broche, q)
    const c = new THREE.Group(); c.matrixAutoUpdate = false; c.matrix.copy(t.grupo.matrix); pieza.add(c); pon(new THREE.LatheGeometry([[2.1, 0.1], [2.95, -0.15], [2.95, 2.2]].map(([a, b]) => new THREE.Vector2(a, b)), 32), metal, c); (c.children[0] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: '#cfd6dd', roughness: 0.3, metalness: 0.8, side: THREE.DoubleSide }); pon(new THREE.CylinderGeometry(2.12, 2.12, 0.4, 32).translate(0, 0.25, 0), goma, c); return g })

  // Material nuevo por dentro (rebasado) y tornillos que fijan la prótesis a los implantes
  const capa = new THREE.Mesh(lamina(A, R, campo(A, zonas.map(([a, b, c, d, r]) => [a + 0.6, b - 0.6, c + 0.06, d - 0.06, r] as Zona)), 0.3, 1, -0.25), flexible(new THREE.MeshStandardMaterial({ color: '#ffe680', emissive: '#6b5200', roughness: 0.45, side: THREE.DoubleSide }))); capa.visible = false; if (tipo === 'total') pieza.add(capa)
  const tornillos = tipo !== 'hibrida' ? [] : caso.pilares.map(d => { const t = ds.get(d)!, g = new THREE.Group(), q = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(t.grupo.matrix); g.add(q); pieza.add(g); pon(new THREE.CylinderGeometry(1.25, 1.25, 1.6, 6), broche, q).position.y = t.alto - 3.4; pon(new THREE.CylinderGeometry(0.6, 0.6, 7, 16), broche, q).position.y = t.alto - 7; const tapa = pon(new THREE.SphereGeometry(1.15, 24, 12).scale(1, 0.35, 1), new THREE.MeshStandardMaterial({ color: '#fffdf6', roughness: 0.25 }), g); tapa.name = 'tapa'; tapa.position.copy(t.foco).add(new V(0, 0.15, 0)); if (d % 10 <= 3) tapa.scale.setScalar(0.001); return g })

  // Cubeta con pasta para tomar el molde: baja sobre todo el arco
  const cubeta = new THREE.Group(), barrer = (perfil: [number, number][], m: THREE.Material) => { const i0 = 12, i1 = N - 13, pos: number[] = [], idx: number[] = [], n = perfil.length; for (let i = i0; i <= i1; i++) for (const [x, y] of perfil) { const p = A.c[i].clone().addScaledVector(A.fuera[i], x).add(eje.clone().multiplyScalar(y)); pos.push(p.x, p.y, p.z) } for (let i = 0; i < i1 - i0; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; idx.push(a, b, a + n, b, b + n, a + n) } for (const [o, r] of [[0, 1], [(i1 - i0) * n, 0]]) for (const t of THREE.ShapeUtils.triangulateShape(perfil.map(([x, y]) => new THREE.Vector2(x, y)), [])) idx.push(o + t[0], o + t[r ? 1 : 2], o + t[r ? 2 : 1]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); pon(g, m, cubeta) }
  const acero = new THREE.MeshStandardMaterial({ color: '#c3ccd3', roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }), pasta = new THREE.MeshStandardMaterial({ color: '#a9d8e6', roughness: 0.55, side: THREE.DoubleSide })
  barrer([[-8.6, 1.5], [-9.4, 11.5], [-7.4, 14.2], [8.6, 14.2], [11, 11.5], [9.8, -1], [9, -1], [10.1, 11], [8, 13.4], [-6.8, 13.4], [-8.5, 11], [-7.9, 1.5]], acero); barrer([[-7.8, 1.6], [-8.3, 11], [-6.7, 13.2], [7.9, 13.2], [9.9, 11], [8.9, -0.4], [5, -1], [-4.5, 0.6]], pasta)
  const mango = new THREE.CapsuleGeometry(4.5, 20, 6, 24).rotateX(Math.PI / 2).scale(1, 0.18, 1), mz = A.c[N >> 1]; mango.translate(mz.x, mz.y + 13.2, mz.z + 18); pon(mango, acero, cubeta)
  // Giran alrededor del centro del arco
  for (const g of [pieza, cubeta]) { const dentroG = new THREE.Group(); dentroG.add(...g.children); dentroG.position.copy(cen).negate(); g.add(dentroG) }
  return { pieza, reborde, lisos, anclas, cubeta, capa, tornillos, centro: cen, doblar, soltar: () => { for (const g of [pieza, reborde, cubeta, ...anclas]) { g.removeFromParent(); g.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }) } } }
}
