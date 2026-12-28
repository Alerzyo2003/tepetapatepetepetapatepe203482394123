// Prepara la copia del scanner que usa la vista 3D: recorte por zona, partes borradas, ruido, metal, sombras y vía aérea.
// Trabaja sobre una copia: el estudio y los cortes no cambian.
import type { Volumen } from './dicom'

type V3 = [number, number, number]
export type Plano3D = { n: V3; d: number } // se ve donde n·q >= d, con q en mm desde el centro del estudio
export type Caja3D = { min: V3; max: V3 } // mm desde la esquina del estudio
// Zona encerrada en pantalla: se borra lo de adentro (o lo de afuera), solo donde se estaba viendo
export type Borrado = { der: V3; arr: V3; pts: [number, number][]; fuera: boolean; planos: Plano3D[]; zona: Caja3D | null }
export type Copia = { b: Uint8Array; w: number; h: number; d: number; origen: V3; tam: V3; f: V3 }

export const TOPE = 245 // de 0 a 245 va la densidad normal; sobre eso, metal
export const centroVol = (vol: Volumen): V3 => vol.dims.map((n, i) => n * vol.mm[i] / 2) as V3

const niveles = new WeakMap<Volumen, { metal: number; piel: number }>()
// Desde qué valor es metal y dónde termina el aire, a partir de una muestra del estudio
export function umbrales(vol: Volumen) {
  const ya = niveles.get(vol); if (ya) return ya
  const d = vol.datos, [lo, hi] = vol.rango, N = 512, k = N / ((hi - lo) * 1.02), h = new Float64Array(N), salta = Math.max(1, Math.floor(d.length / 2e6))
  let total = 0
  for (let i = 0; i < d.length; i += salta) { const c = Math.floor((d[i] - lo) * k); if (c >= 0) { h[Math.min(N - 1, c)]++; total++ } }
  let a = 0, p997 = hi
  for (let i = N - 1; i > 0; i--) { a += h[i]; if (a > total * 0.003) { p997 = lo + i / k; break } }
  // Otsu de tres grupos (aire, tejido blando, hueso): el primer corte es donde termina el aire
  const W = new Float64Array(N + 1), S = new Float64Array(N + 1); for (let i = 0; i < N; i++) { W[i + 1] = W[i] + h[i]; S[i + 1] = S[i] + i * h[i] }
  let mejor = -1, corte = N * 0.15
  const g = (x: number, y: number) => { const w = W[y] - W[x], q = S[y] - S[x]; return w ? q * q / w : 0 }
  for (let x = 1; x < N - 2; x += 2) for (let y = x + 1; y < N; y += 2) { const q = g(0, x) + g(x, y) + g(y, N); if (q > mejor) { mejor = q; corte = x } }
  const r = { metal: Math.max(lo + 1.1 * (p997 - lo), Math.min(lo + 1.25 * (hi - lo), lo + 1.6 * (p997 - lo))), piel: Math.min(0.5, Math.max(0.06, corte / N)) }
  niveles.set(vol, r); return r
}

// Copia en 8 bits, reducida si no cabe. Con una zona chica se conserva todo el detalle.
export function copiar(vol: Volumen, maxLado: number, zona: Caja3D | null): Copia {
  const nx = vol.dims[0], ny = vol.dims[1], dat = vol.datos, [lo, hi] = vol.rango, k = TOPE / (hi - lo), { metal } = umbrales(vol)
  const a = vol.dims.map((n, i) => zona ? Math.max(0, Math.min(n - 2, Math.floor(zona.min[i] / vol.mm[i]))) : 0), z = vol.dims.map((n, i) => zona ? Math.max(a[i] + 2, Math.min(n, Math.ceil(zona.max[i] / vol.mm[i]))) : n)
  const f = a.map((x, i) => Math.max(1, Math.ceil((z[i] - x) / maxLado))) as V3, [fx, fy, fz] = f, [w, h, d] = a.map((x, i) => Math.max(1, Math.floor((z[i] - x) / f[i]))), n = fx * fy * fz, b = new Uint8Array(w * h * d)
  let o = 0
  for (let q = 0; q < d; q++) for (let y = 0; y < h; y++) {
    let i0 = a[0] + nx * (a[1] + y * fy + ny * (a[2] + q * fz))
    for (let x = 0; x < w; x++, i0 += fx) {
      let s = 0, m = false
      if (n === 1) { s = dat[i0]; m = s > metal }
      else for (let c = 0; c < fz; c++) for (let e = 0; e < fy; e++) { let i = i0 + nx * (e + ny * c); for (let g = 0; g < fx; g++) { const v = dat[i++]; s += v; if (v > metal) m = true } }
      const v = (s / n - lo) * k
      b[o++] = m && v > TOPE * 0.8 ? 255 : v < 0 ? 0 : v > TOPE ? TOPE : v
    }
  }
  return { b, w, h, d, f, origen: a.map((x, i) => x * vol.mm[i]) as V3, tam: [w * fx * vol.mm[0], h * fy * vol.mm[1], d * fz * vol.mm[2]] }
}

// Desenfoque de caja en un eje (para mapas chicos)
function difuminar(a: Float32Array, [w, h, d]: number[], eje: 0 | 1 | 2, r: number) {
  const paso = [1, w, w * h][eje], n = [w, h, d][eje], t = new Float32Array(n), otros = [[w, h, d][(eje + 1) % 3], [w, h, d][(eje + 2) % 3]], pasos = [[1, w, w * h][(eje + 1) % 3], [1, w, w * h][(eje + 2) % 3]]
  for (let j = 0; j < otros[1]; j++) for (let i = 0; i < otros[0]; i++) {
    const o = i * pasos[0] + j * pasos[1]; let s = 0
    for (let k = 0; k < n; k++) t[k] = a[o + k * paso]
    for (let k = -r; k <= r; k++) s += t[Math.min(n - 1, Math.max(0, k))]
    for (let k = 0; k < n; k++) { a[o + k * paso] = s / (2 * r + 1); s += t[Math.min(n - 1, k + r + 1)] - t[Math.max(0, k - r)] }
  }
}
type Bloques = { w: number; h: number; d: number; s: number }
const enBloques = (c: Copia, s: number): Bloques => ({ w: Math.ceil(c.w / s), h: Math.ceil(c.h / s), d: Math.ceil(c.d / s), s })
function maximos(c: Copia, q: Bloques): Uint8Array {
  const m = new Uint8Array(q.w * q.h * q.d), { b, w, h, d } = c, s = q.s
  let i = 0
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) { const o = q.w * (((y / s) | 0) + q.h * ((z / s) | 0)); for (let x = 0; x < w; x++, i++) { const k = o + ((x / s) | 0); if (b[i] > m[k]) m[k] = b[i] } }
  return m
}
const porBloque = (c: Copia, q: Bloques, f: (bloque: number, desde: number, hasta: number) => void) => {
  for (let z = 0; z < c.d; z++) for (let y = 0; y < c.h; y++) { const o = q.w * (((y / q.s) | 0) + q.h * ((z / q.s) | 0)), l = c.w * (y + c.h * z); for (let x = 0; x < q.w; x++) f(o + x, l + x * q.s, l + Math.min(c.w, (x + 1) * q.s)) }
}

// Baja las rayas que deja el metal: atenúa lo menos denso cerca de coronas, tapaduras y brackets
export function bajarMetal(c: Copia): boolean {
  const q = enBloques(c, 4), m = maximos(c, q), a = new Float32Array(m.length)
  let hay = 0
  for (let i = 0; i < m.length; i++) if (m[i] === 255) { a[i] = 1; hay++ }
  if (!hay) return false
  const mm = c.tam[0] / c.w * 4, r = Math.max(1, Math.round(6 / mm)), dim = [q.w, q.h, q.d] // las rayas van en el plano axial
  for (let k = 0; k < 2; k++) { difuminar(a, dim, 0, r); difuminar(a, dim, 1, r); difuminar(a, dim, 2, 1) }
  // El hueso es macizo y las rayas son delgadas: se protege lo que está rodeado de hueso
  const o = new Float32Array(a.length), n = new Uint16Array(a.length), b = c.b
  porBloque(c, q, (k, desde, hasta) => { for (let i = desde; i < hasta; i++) if (b[i] > TOPE * 0.36) o[k]++; n[k] += hasta - desde })
  for (let i = 0; i < o.length; i++) o[i] /= n[i] || 1
  for (const e of [0, 1, 2] as const) difuminar(o, dim, e, 1)
  // Valor suave entre bloques, para que no se noten los bordes
  const fuerza = new Float32Array(a.length); for (let i = 0; i < a.length; i++) fuerza[i] = Math.min(1, a[i] * 10) * Math.min(1, Math.max(0, (0.62 - o[i]) / 0.3))
  const wh = q.w * q.h
  let i = 0
  for (let z = 0; z < c.d; z++) { const gz = Math.max(0, Math.min(q.d - 1.001, (z + 0.5) / 4 - 0.5)), z0 = gz | 0, tz = gz - z0, dz = z0 + 1 < q.d ? wh : 0
    for (let y = 0; y < c.h; y++) { const gy = Math.max(0, Math.min(q.h - 1.001, (y + 0.5) / 4 - 0.5)), y0 = gy | 0, ty = gy - y0, dy = y0 + 1 < q.h ? q.w : 0, l = z0 * wh + y0 * q.w
      for (let x = 0; x < c.w; x++, i++) {
        const v = b[i]; if (v < 40 || v >= 215) continue
        const gx = Math.max(0, Math.min(q.w - 1.001, (x + 0.5) / 4 - 0.5)), x0 = gx | 0, tx = gx - x0, k = l + x0, dx = x0 + 1 < q.w ? 1 : 0
        const f = ((fuerza[k] * (1 - tx) + fuerza[k + dx] * tx) * (1 - ty) + (fuerza[k + dy] * (1 - tx) + fuerza[k + dy + dx] * tx) * ty) * (1 - tz) + ((fuerza[k + dz] * (1 - tx) + fuerza[k + dz + dx] * tx) * (1 - ty) + (fuerza[k + dz + dy] * (1 - tx) + fuerza[k + dz + dy + dx] * tx) * ty) * tz
        if (f > 0.02) b[i] = v * (1 - 0.6 * f * Math.min(1, (215 - v) / 60))
      } } }
  return true
}

const dentro = (p: number[], planos: Plano3D[]) => planos.every(x => x.n[0] * p[0] + x.n[1] * p[1] + x.n[2] * p[2] >= x.d)
export function borrar(c: Copia, vol: Volumen, l: Borrado) {
  if (l.pts.length < 3) return
  // El contorno se pinta en una grilla y cada punto del scanner solo consulta su casilla
  const xs = l.pts.map(p => p[0]), ys = l.pts.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), G = 512, e = G / Math.max(1e-3, Math.max(...xs) - x0, Math.max(...ys) - y0), g = new Uint8Array(G * G), n = l.pts.length
  for (let j = 0; j < G; j++) {
    const y = y0 + (j + 0.5) / e, cr: number[] = []
    for (let i = 0; i < n; i++) { const a = l.pts[i], b = l.pts[(i + 1) % n]; if ((a[1] > y) !== (b[1] > y)) cr.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) }
    cr.sort((a, b) => a - b)
    for (let i = 0; i + 1 < cr.length; i += 2) for (let x = Math.max(0, Math.ceil((cr[i] - x0) * e - 0.5)); x < G && x + 0.5 <= (cr[i + 1] - x0) * e; x++) g[x + G * j] = 1
  }
  const m = centroVol(vol), v = [c.tam[0] / c.w, c.tam[1] / c.h, c.tam[2] / c.d], q = [0, 0, 0], { b, w, h, d } = c, z = l.zona
  let i = 0
  for (let k = 0; k < d; k++) {
    q[2] = c.origen[2] + (k + 0.5) * v[2] - m[2]
    for (let j = 0; j < h; j++) {
      q[1] = c.origen[1] + (j + 0.5) * v[1] - m[1]
      const qx = c.origen[0] + 0.5 * v[0] - m[0], du = l.der[0] * v[0] * e, dv = l.arr[0] * v[0] * e
      let u = (l.der[0] * qx + l.der[1] * q[1] + l.der[2] * q[2] - x0) * e, t = (l.arr[0] * qx + l.arr[1] * q[1] + l.arr[2] * q[2] - y0) * e
      for (let x = 0; x < w; x++, i++, u += du, t += dv) {
        if (!b[i]) continue
        const adentro = u >= 0 && t >= 0 && u < G && t < G && g[(u | 0) + G * (t | 0)] === 1
        if (adentro === l.fuera) continue
        if (l.planos.length || z) { q[0] = qx + x * v[0]; if (!dentro(q, l.planos)) continue; if (z && q.some((s, r) => s + m[r] < z.min[r] || s + m[r] > z.max[r])) continue }
        b[i] = 0
      }
    }
  }
}

// Quita los pedacitos sueltos de menos de `mm3` que no tocan nada más
export function limpiar(c: Copia, umbral: number, mm3: number): number {
  const q = enBloques(c, 2), m = maximos(c, q), n = m.length, vox = c.tam[0] * c.tam[1] * c.tam[2] / (c.w * c.h * c.d) * 8, minimo = Math.max(3, mm3 / vox), pila = new Int32Array(n), wh = q.w * q.h
  let quitados = 0 // 0: vacío o visto; 1: por ver; 2: borrar
  for (let i = 0; i < n; i++) m[i] = m[i] > umbral ? 1 : 0
  for (let s = 0; s < n; s++) {
    if (m[s] !== 1) continue
    let fin = 1, k = 0; pila[0] = s; m[s] = 0
    while (k < fin) {
      const i = pila[k++], x = i % q.w, y = ((i / q.w) | 0) % q.h
      if (x > 0 && m[i - 1] === 1) { m[i - 1] = 0; pila[fin++] = i - 1 } if (x < q.w - 1 && m[i + 1] === 1) { m[i + 1] = 0; pila[fin++] = i + 1 }
      if (y > 0 && m[i - q.w] === 1) { m[i - q.w] = 0; pila[fin++] = i - q.w } if (y < q.h - 1 && m[i + q.w] === 1) { m[i + q.w] = 0; pila[fin++] = i + q.w }
      if (i >= wh && m[i - wh] === 1) { m[i - wh] = 0; pila[fin++] = i - wh } if (i < n - wh && m[i + wh] === 1) { m[i + wh] = 0; pila[fin++] = i + wh }
    }
    if (fin < minimo) { for (let j = 0; j < fin; j++) m[pila[j]] = 2; quitados++ }
  }
  if (quitados) porBloque(c, q, (k, desde, hasta) => { if (m[k] === 2) for (let i = desde; i < hasta; i++) if (c.b[i] > umbral * 0.8) c.b[i] = umbral * 0.8 })
  return quitados
}

// Cuánto hueso rodea cada punto: con eso se oscurecen los huecos
export function mapaSombra(c: Copia, umbral: number) {
  const q = enBloques(c, 4), a = new Float32Array(q.w * q.h * q.d), n = new Uint16Array(a.length), { b, w, h, d } = c
  for (let z = 0; z < d; z += 2) for (let y = 0; y < h; y += 2) { const l = w * (y + h * z), o = q.w * ((y >> 2) + q.h * (z >> 2)); for (let x = 0; x < w; x += 2) { const k = o + (x >> 2); n[k]++; if (b[l + x] > umbral) a[k]++ } }
  for (let i = 0; i < a.length; i++) a[i] /= n[i] || 1
  const r = Math.max(1, Math.round(2.5 / (c.tam[0] / q.w)))
  for (let k = 0; k < 2; k++) for (const e of [0, 1, 2] as const) difuminar(a, [q.w, q.h, q.d], e, r)
  const s = new Uint8Array(a.length); for (let i = 0; i < s.length; i++) s[i] = a[i] * 255
  return { s, w: q.w, h: q.h, d: q.d, escala: [c.w / (q.w * 4), c.h / (q.h * 4), c.d / (q.d * 4)] as V3 }
}

// Aire que queda dentro de la cabeza en cada corte axial (nariz, senos, faringe). El de afuera se descarta.
export function mapaAire(c: Copia, umbral: number) {
  const s = Math.max(1, Math.round(0.8 / (c.tam[0] / c.w))), q = enBloques(c, s), { w, h, d } = q, N = w * h, suma = new Uint32Array(N * d), cuenta = new Uint16Array(N * d), v = c.tam[0] / c.w * s, cierre = Math.max(1, Math.round(5 / v))
  let i = 0
  for (let z = 0; z < c.d; z++) for (let y = 0; y < c.h; y++) { const o = w * (((y / s) | 0) + h * ((z / s) | 0)); for (let x = 0; x < c.w; x++, i++) { const k = o + ((x / s) | 0); suma[k] += c.b[i]; cuenta[k]++ } }
  const r = new Uint8Array(N * d), pila = new Int32Array(N), afuera = new Uint8Array(N), t = new Float32Array(N)
  for (let z = 0; z < d; z++) {
    const o = z * N
    for (let k = 0; k < N; k++) t[k] = suma[o + k] / (cuenta[o + k] || 1) > umbral ? 1 : 0
    const tejido = t.slice(); difuminar(t, [w, h, 1], 0, cierre); difuminar(t, [w, h, 1], 1, cierre) // cierra narinas y boca
    afuera.fill(0); let fin = 0
    const entra = (k: number) => { if (!afuera[k] && t[k] < 0.06) { afuera[k] = 1; pila[fin++] = k } }
    for (let x = 0; x < w; x++) { entra(x); entra(x + w * (h - 1)) } for (let y = 0; y < h; y++) { entra(w * y); entra(w * y + w - 1) }
    for (let k = 0; k < fin; k++) { const p = pila[k], x = p % w; if (x > 0) entra(p - 1); if (x < w - 1) entra(p + 1); if (p >= w) entra(p - w); if (p < N - w) entra(p + w) }
    // Lo de afuera crece de vuelta hasta tocar la piel
    let desde = 0, hasta = fin
    for (let k = 0; k < cierre * 2 + 2; k++) { for (let j = desde; j < hasta; j++) { const p = pila[j], x = p % w; for (const n of [x > 0 ? p - 1 : p, x < w - 1 ? p + 1 : p, p >= w ? p - w : p, p < N - w ? p + w : p]) if (!afuera[n] && !tejido[n]) { afuera[n] = 1; pila[fin++] = n } } desde = hasta; hasta = fin }
    for (let k = 0; k < N; k++) if (!afuera[k]) { const m = suma[o + k] / (cuenta[o + k] || 1); r[o + k] = Math.max(0, Math.min(255, 128 + (umbral - m) / umbral * 160)) }
  }
  // Fuera burbujas chicas
  limpiar({ b: r, w, h, d, origen: c.origen, tam: c.tam, f: [1, 1, 1] }, 127, 250)
  return { a: r, w, h, d, escala: [c.w / (w * s), c.h / (h * s), c.d / (d * s)] as V3 }
}
