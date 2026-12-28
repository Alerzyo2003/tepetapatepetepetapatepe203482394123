// Marcas del scanner (notas, ángulos, nervio, implantes, modelos). Todo va en mm del estudio ORIGINAL,
// así cada marca queda sobre el mismo punto del paciente aunque se enderece la imagen.
export type V3 = [number, number, number]
export type Nota = { id: string; p: V3; texto: string }
export type Angulo = { id: string; p: [V3, V3, V3] }
export type Nervio = { id: string; lado: 'Derecho' | 'Izquierdo'; p: V3[] }
export type Implante = { id: string; p: V3; dir: V3; largo: number; diam: number }
export type Linea = { id: string; a: V3; b: V3 }
export type Marcas = { notas: Nota[]; angulos: Angulo[]; nervios: Nervio[]; implantes: Implante[]; lineas: Linea[] }
export const SIN_MARCAS: Marcas = { notas: [], angulos: [], nervios: [], implantes: [], lineas: [] }
export type Modelo = { id: string; nombre: string; m: number[]; mover: V3; visible: boolean; subido: boolean; error: number }
export type Malla = { tris: Float32Array; color: V3; clave: string; cortar?: boolean } // cortar: el corte del 3D también lo rebana
export type PlanoLibre = { o: V3; u: V3; v: V3; n: V3 } // o: esquina u origen; u y v: ejes de la imagen; n: hacia afuera

export const resta = (a: number[], b: number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const suma = (a: number[], b: number[], k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const por = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cruz = (a: number[], b: number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const largo = (a: number[]) => Math.hypot(a[0], a[1], a[2])
export const unidad = (a: number[]): V3 => { const l = largo(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const grados = ([a, b, c]: V3[]) => Math.acos(Math.max(-1, Math.min(1, por(unidad(resta(a, b)), unidad(resta(c, b)))))) * 180 / Math.PI
export const enPlano = (pl: PlanoLibre, p: V3): V3 => { const d = resta(p, pl.o); return [por(d, pl.u), por(d, pl.v), por(d, pl.n)] }
export const nuevoId = () => crypto.randomUUID()

// Curva suave que pasa por los puntos marcados, con un punto cada `paso` mm
export function suavizar(p: V3[], paso = 0.4): V3[] {
  if (p.length < 2) return p.slice()
  const r: V3[] = []
  for (let i = 0; i < p.length - 1; i++) {
    const b = p[i], c = p[i + 1], a = p[i - 1] || suma(b, resta(b, c)), d = p[i + 2] || suma(c, resta(c, b))
    // Tangentes según la distancia entre puntos: evita rulos si quedaron desparejos
    const t01 = Math.sqrt(largo(resta(b, a))) || 1e-3, t12 = Math.sqrt(largo(resta(c, b))) || 1e-3, t23 = Math.sqrt(largo(resta(d, c))) || 1e-3
    const tang = (x: V3, y: V3, z: V3, u: number, v: number) => [0, 1, 2].map(k => ((y[k] - x[k]) / u - (z[k] - x[k]) / (u + v) + (z[k] - y[k]) / v) * t12)
    const m1 = tang(a, b, c, t01, t12), m2 = tang(b, c, d, t12, t23), n = Math.max(1, Math.ceil(largo(resta(c, b)) / paso))
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; r.push([0, 1, 2].map(j => (2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m1[j] + (3 * t2 - 2 * t3) * c[j] + (t3 - t2) * m2[j]) as V3) }
  }
  r.push(p[p.length - 1]); return r
}

// ---------- Mallas ----------
const RADIO_NERVIO = 1
const base = (d: V3): [V3, V3] => { const u = unidad(cruz(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return [u, cruz(d, u)] }
function tubo(ejes: V3[], radio: (i: number) => number, lados: number): Float32Array {
  const aros = ejes.map((c, i) => { const [u, w] = base(unidad(resta(ejes[Math.min(i + 1, ejes.length - 1)], ejes[Math.max(i - 1, 0)]))); return Array.from({ length: lados }, (_, k) => { const a = k / lados * 2 * Math.PI, r = radio(i); return suma(suma(c, u, Math.cos(a) * r), w, Math.sin(a) * r) }) })
  const t: number[] = []
  // El aro siguiente puede venir girado: se une cada lado con el más cercano
  for (let i = 0; i + 1 < aros.length; i++) {
    let g = 0, mejor = Infinity
    for (let k = 0; k < lados; k++) { const d = largo(resta(aros[i][0], aros[i + 1][k])); if (d < mejor) { mejor = d; g = k } }
    aros[i + 1] = aros[i + 1].map((_, k) => aros[i + 1][(k + g) % lados])
    for (let k = 0; k < lados; k++) { const a = aros[i][k], b = aros[i][(k + 1) % lados], c = aros[i + 1][k], d = aros[i + 1][(k + 1) % lados]; t.push(...a, ...b, ...c, ...b, ...d, ...c) }
  }
  for (const [aro, c] of [[aros[0], ejes[0]], [aros[aros.length - 1], ejes[ejes.length - 1]]] as [V3[], V3][]) for (let k = 0; k < lados; k++) t.push(...c, ...aro[k], ...aro[(k + 1) % lados])
  return new Float32Array(t)
}
export const puntaImplante = (i: Implante) => suma(i.p, i.dir, i.largo)
export const mallaImplante = (i: Implante) => tubo([i.p, puntaImplante(i)], () => i.diam / 2, 28)
export const mallaNervio = (n: Nervio) => n.p.length > 1 ? tubo(suavizar(n.p, 1), () => RADIO_NERVIO, 10) : new Float32Array()

// Contorno que deja una malla al cruzar un plano: segmentos [h1,v1,h2,v2,...] en mm
const cache = new WeakMap<Float32Array, Map<string, Float32Array>>()
export function cortarMalla(t: Float32Array, pl: PlanoLibre): Float32Array {
  const clave = [...pl.o, ...pl.u, ...pl.v].map(x => x.toFixed(3)).join(), m = cache.get(t) || new Map<string, Float32Array>(), ya = m.get(clave)
  if (ya) return ya
  const s: number[] = [], [nx, ny, nz] = pl.n, k = por(pl.o, pl.n), h = [0, 0, 0]
  for (let i = 0; i < t.length; i += 9) {
    h[0] = t[i] * nx + t[i + 1] * ny + t[i + 2] * nz - k; h[1] = t[i + 3] * nx + t[i + 4] * ny + t[i + 5] * nz - k; h[2] = t[i + 6] * nx + t[i + 7] * ny + t[i + 8] * nz - k
    if ((h[0] >= 0) === (h[1] >= 0) && (h[1] >= 0) === (h[2] >= 0)) continue
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3
      if ((h[e] >= 0) === (h[f] >= 0)) continue
      const w = h[e] / (h[e] - h[f]), a = i + e * 3, b = i + f * 3, p: V3 = [t[a] + (t[b] - t[a]) * w, t[a + 1] + (t[b + 1] - t[a + 1]) * w, t[a + 2] + (t[b + 2] - t[a + 2]) * w], q = enPlano(pl, p)
      s.push(q[0], q[1])
    }
  }
  const r = new Float32Array(s)
  if (m.size > 24) m.clear()
  m.set(clave, r); cache.set(t, m); return r
}

// Distancia libre entre el implante y el nervio trazado (mm). Negativa si se tocan.
export function distanciaNervio(i: Implante, nervios: Nervio[]): number | null {
  let min = Infinity
  for (const n of nervios) for (const p of n.p.length > 1 ? suavizar(n.p, 0.3) : []) {
    const d = resta(p, i.p), a = por(d, i.dir), r = Math.sqrt(Math.max(0, por(d, d) - a * a)) - i.diam / 2, fuera = Math.max(-a, a - i.largo)
    min = Math.min(min, (fuera > 0 && r > 0 ? Math.hypot(fuera, r) : Math.max(fuera, r)) - RADIO_NERVIO)
  }
  return min === Infinity ? null : min
}

// ---------- Dibujo sobre un corte ----------
const COLOR = { linea: '#FCB62C', nota: '#F472B6', nervio: '#FB923C', implante: '#7DD3FC' }
const num = (n: number, d = 1) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d })
export function cartel(g: CanvasRenderingContext2D, t: string, x: number, y: number, ancho: number, alto: number, color = '#fff') {
  g.font = '700 13px system-ui, sans-serif'
  const w = g.measureText(t).width, tx = Math.min(Math.max(4, x), Math.max(4, ancho - w - 10)), ty = Math.min(Math.max(50, y), alto - 14)
  g.fillStyle = 'rgba(7,27,57,.92)'; g.fillRect(tx - 4, ty - 11, w + 8, 20); g.fillStyle = color; g.fillText(t, tx, ty + 4)
}
function trazo(g: CanvasRenderingContext2D, pts: [number, number][], color: string, ancho = 2) {
  for (const [c, w] of [['rgba(0,0,0,.65)', ancho + 2], [color, ancho]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke() }
}
const punto = (g: CanvasRenderingContext2D, [x, y]: [number, number], c: string, r = 4) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke() }

export type Seleccion = { implante?: string; pendientes: V3[]; lineaActual?: Linea | null }
export function dibujarMarcas(g: CanvasRenderingContext2D, pl: PlanoLibre, aPx: (h: number, v: number) => [number, number], tol: number, m: Marcas, modelos: Malla[], sel: Seleccion, ancho: number, alto: number) {
  const q = (p: V3) => enPlano(pl, p), px = (p: V3) => { const c = q(p); return aPx(c[0], c[1]) }, cerca = (p: V3) => Math.abs(q(p)[2]) <= tol
  const contorno = (t: Float32Array, color: string, relleno?: string) => {
    const s = cortarMalla(t, pl); if (!s.length) return false
    if (relleno) { // sección convexa del implante
      const pts: [number, number][] = []; for (let i = 0; i < s.length; i += 2) pts.push(aPx(s[i], s[i + 1]))
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length
      pts.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx))
      g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = relleno; g.fill()
    }
    g.strokeStyle = color; g.lineWidth = 1.8; g.beginPath()
    for (let i = 0; i + 3 < s.length; i += 4) { g.moveTo(...aPx(s[i], s[i + 1])); g.lineTo(...aPx(s[i + 2], s[i + 3])) }
    g.stroke(); return true
  }
  for (const x of modelos) contorno(x.tris, `rgb(${x.color.map(c => Math.round(c * 255)).join()})`)
  for (const n of m.nervios) {
    const c = n.p.length > 1 ? suavizar(n.p, 0.3) : n.p, um = Math.hypot(...resta2(aPx(1, 0), aPx(0, 0)))
    let tramo: [number, number][] = []; const cierra = () => { if (tramo.length > 3) trazo(g, tramo, COLOR.nervio, 2.5); tramo = [] }
    for (const p of c) { if (Math.abs(q(p)[2]) < RADIO_NERVIO) tramo.push(px(p)); else cierra() }
    cierra()
    for (let i = 0; i + 1 < c.length; i++) { // donde el nervio atraviesa el corte
      const a = q(c[i]), b = q(c[i + 1]); if ((a[2] >= 0) === (b[2] >= 0)) continue
      const w = a[2] / (a[2] - b[2]), [x, y] = aPx(a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w)
      g.beginPath(); g.arc(x, y, Math.max(4, RADIO_NERVIO * um), 0, 7); g.fillStyle = 'rgba(251,146,60,.35)'; g.fill(); g.strokeStyle = COLOR.nervio; g.lineWidth = 2; g.stroke()
    }
    for (const p of n.p) if (cerca(p)) punto(g, px(p), COLOR.nervio, 3)
  }
  for (const i of m.implantes) {
    if (!contorno(mallaCache(i), COLOR.implante, 'rgba(125,211,252,.3)')) continue
    const a = px(i.p), b = px(puntaImplante(i))
    g.setLineDash([5, 4]); g.strokeStyle = COLOR.implante; g.lineWidth = 1; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.setLineDash([])
    if (sel.implante === i.id) { punto(g, a, '#fff', 5); punto(g, b, COLOR.implante, 5); cartel(g, `${num(i.diam)} × ${num(i.largo)} mm`, Math.max(a[0], b[0]) + 14, (a[1] + b[1]) / 2, ancho, alto, COLOR.implante) }
  }
  for (const l of [...m.lineas, ...(sel.lineaActual ? [sel.lineaActual] : [])]) if (cerca(l.a) && cerca(l.b)) {
    const a = px(l.a), b = px(l.b); trazo(g, [a, b], COLOR.linea); punto(g, a, COLOR.linea, 3.5); punto(g, b, COLOR.linea, 3.5); cartel(g, `${num(largo(resta(l.a, l.b)))} mm`, Math.max(a[0], b[0]) + 8, a[0] > b[0] ? a[1] : b[1], ancho, alto)
  }
  for (const a of m.angulos) if (a.p.every(cerca)) { const p = a.p.map(px); trazo(g, p, COLOR.linea); p.forEach(x => punto(g, x, COLOR.linea, 3.5)); cartel(g, `${num(grados(a.p))}°`, p[1][0] + 12, p[1][1] - 14, ancho, alto) }
  if (sel.pendientes.length && sel.pendientes.every(cerca)) { const p = sel.pendientes.map(px); if (p.length > 1) trazo(g, p, COLOR.linea); p.forEach(x => punto(g, x, COLOR.linea)) }
  for (const n of m.notas) if (cerca(n.p)) {
    const [x, y] = px(n.p), lado = x > ancho * 0.6 ? -1 : 1, ex = x + 34 * lado, ey = y - 30, an = Math.atan2(y - ey, x - ex)
    trazo(g, [[ex, ey], [x, y]], COLOR.nota); trazo(g, [[x - 9 * Math.cos(an - 0.5), y - 9 * Math.sin(an - 0.5)], [x, y], [x - 9 * Math.cos(an + 0.5), y - 9 * Math.sin(an + 0.5)]], COLOR.nota)
    g.font = '700 13px system-ui, sans-serif'; cartel(g, n.texto, lado > 0 ? ex + 4 : ex - g.measureText(n.texto).width - 4, ey - 6, ancho, alto, '#FBCFE8')
  }
}
const resta2 = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1]]
const mallas = new WeakMap<object, Float32Array>()
export const mallaCache = (x: Implante | Nervio) => { let t = mallas.get(x); if (!t) { t = 'dir' in x ? mallaImplante(x) : mallaNervio(x); mallas.set(x, t) } return t }

// ---------- Modelos STL ----------
export function leerStl(buf: ArrayBuffer): Float32Array {
  const v = new DataView(buf), n = buf.byteLength > 84 ? v.getUint32(80, true) : 0
  let t: Float32Array
  if (n && buf.byteLength >= 84 + n * 50) {
    t = new Float32Array(n * 9)
    for (let i = 0, o = 84; i < n; i++, o += 50) for (let k = 0; k < 9; k++) t[i * 9 + k] = v.getFloat32(o + 12 + k * 4, true)
  } else {
    const texto = new TextDecoder().decode(buf); if (!/^\s*solid/.test(texto)) throw new Error('El archivo STL está dañado.')
    const r: number[] = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; let m; while ((m = re.exec(texto))) r.push(+m[1], +m[2], +m[3])
    t = new Float32Array(r.slice(0, r.length - (r.length % 9)))
  }
  if (t.length < 90 || t.some(x => !Number.isFinite(x))) throw new Error('El archivo STL está dañado o vacío.')
  if (t.length > 9 * 2e6) throw new Error('El modelo es demasiado detallado. Expórtalo con menos resolución.')
  return t
}
export function mover(t: Float32Array, m: number[], extra: V3 = [0, 0, 0]): Float32Array {
  const r = new Float32Array(t.length)
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) r[i + k] = m[k * 4] * t[i] + m[k * 4 + 1] * t[i + 1] + m[k * 4 + 2] * t[i + 2] + m[k * 4 + 3] + extra[k]
  return r
}
// Giro y traslado que mejor calza los puntos a sobre los b (método de Horn). m: 3 filas de 4.
export function calzar(a: V3[], b: V3[]): { m: number[]; error: number } {
  const c = (p: V3[]) => p.reduce((s, x) => suma(s, x, 1 / p.length), [0, 0, 0] as V3), ca = c(a), cb = c(b), S = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  a.forEach((p, i) => { const x = resta(p, ca), y = resta(b[i], cb); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) S[r * 3 + k] += x[r] * y[k] })
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]], V = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => +(i === j)))
  for (let it = 0; it < 60; it++) for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) {
    if (Math.abs(N[p][q]) < 1e-12) continue
    const th = (N[q][q] - N[p][p]) / (2 * N[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), co = 1 / Math.sqrt(t * t + 1), se = t * co
    for (let k = 0; k < 4; k++) { const x = N[k][p], y = N[k][q]; N[k][p] = co * x - se * y; N[k][q] = se * x + co * y }
    for (let k = 0; k < 4; k++) { const x = N[p][k], y = N[q][k]; N[p][k] = co * x - se * y; N[q][k] = se * x + co * y }
    for (let k = 0; k < 4; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = co * x - se * y; V[k][q] = se * x + co * y }
  }
  const j = [0, 1, 2, 3].reduce((m, i) => N[i][i] > N[m][m] ? i : m, 0), [w, x, y, z] = V.map(f => f[j])
  const R = [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z]
  const m = [0, 1, 2].flatMap(k => { const f = R.slice(k * 3, k * 3 + 3); return [...f, cb[k] - por(f, ca)] })
  const error = Math.sqrt(a.reduce((s, p, i) => { const d = resta([0, 1, 2].map(k => por(m.slice(k * 4, k * 4 + 3), p) + m[k * 4 + 3]), b[i]); return s + por(d, d) }, 0) / a.length)
  return { m, error }
}
// Primer triángulo que toca un rayo (o + d·t)
export function tocarMalla(t: Float32Array, o: V3, d: V3): V3 | null {
  let mejor = Infinity
  const [dx, dy, dz] = d
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i], ay = t[i + 1], az = t[i + 2], e1x = t[i + 3] - ax, e1y = t[i + 4] - ay, e1z = t[i + 5] - az, e2x = t[i + 6] - ax, e2y = t[i + 7] - ay, e2z = t[i + 8] - az
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz
    if (Math.abs(det) < 1e-12) continue
    const f = 1 / det, tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = f * (tx * px + ty * py + tz * pz); if (u < 0 || u > 1) continue
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue
    const k = f * (e2x * qx + e2y * qy + e2z * qz); if (k > 0 && k < mejor) mejor = k
  }
  return mejor < Infinity ? suma(o, d, mejor) : null
}
