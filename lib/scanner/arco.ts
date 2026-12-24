// Panorámica y cortes transversales a partir de la curva del arco dentario.
import type { Volumen } from './dicom'
import { desgirar, girar } from './alinear'
import { largo, resta, suavizar, suma, type PlanoLibre, type V3 } from './marcas'

export type Curva = { x: Float32Array; y: Float32Array; tx: Float32Array; ty: Float32Array; largo: number; paso: number; adentro: 1 | -1 }
export const medio = (vol: Volumen): V3 => vol.dims.map((n, i) => n * vol.mm[i] / 2) as V3
export const aEnderezado = (vol: Volumen, m: number[], p: V3): V3 => { const c = medio(vol); return suma(desgirar(m, resta(p, c)), c) }
export const aOriginal = (vol: Volumen, m: number[], p: V3): V3 => { const c = medio(vol); return suma(girar(m, resta(p, c)), c) }

// Valor del estudio en un punto (mm), calculado entre los puntos vecinos
export function lector(vol: Volumen) {
  const d = vol.datos, [nx, ny, nz] = vol.dims, [mx, my, mz] = vol.mm, nxy = nx * ny, vacio = vol.rango[0]
  return (x: number, y: number, z: number) => {
    const a = x / mx - 0.5, b = y / my - 0.5, c = z / mz - 0.5, i = Math.floor(a), j = Math.floor(b), k = Math.floor(c)
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return vacio
    const f = a - i, g = b - j, h = c - k, o = i + nx * j + nxy * k, q = o + nxy
    return ((d[o] * (1 - f) + d[o + 1] * f) * (1 - g) + (d[o + nx] * (1 - f) + d[o + nx + 1] * f) * g) * (1 - h) + ((d[q] * (1 - f) + d[q + 1] * f) * (1 - g) + (d[q + nx] * (1 - f) + d[q + nx + 1] * f) * g) * h
  }
}

// La curva va siempre de la derecha del paciente a su izquierda, como una panorámica
export function hacerCurva(vol: Volumen, m: number[], puntos: V3[]): Curva | null {
  if (puntos.length < 3) return null
  let p = puntos.map(x => { const a = aEnderezado(vol, m, x); return [a[0], a[1], 0] as V3 })
  if (p[0][0] > p[p.length - 1][0]) p = p.reverse()
  const f = suavizar(p, 0.2), ac = [0]
  for (let i = 1; i < f.length; i++) ac.push(ac[i - 1] + largo(resta(f[i], f[i - 1])))
  const L = ac[ac.length - 1], paso = Math.max(0.2, Math.min(...vol.mm)), n = Math.floor(L / paso) + 1
  if (L < 10) return null
  const x = new Float32Array(n), y = new Float32Array(n), tx = new Float32Array(n), ty = new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++) { const s = i * paso; while (j < ac.length - 2 && ac[j + 1] < s) j++; const w = (s - ac[j]) / (ac[j + 1] - ac[j] || 1); x[i] = f[j][0] + (f[j + 1][0] - f[j][0]) * w; y[i] = f[j][1] + (f[j + 1][1] - f[j][1]) * w }
  const r = Math.max(1, Math.round(1.5 / paso)) // dirección suavizada
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - r), b = Math.min(n - 1, i + r), l = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1; tx[i] = (x[b] - x[a]) / l; ty[i] = (y[b] - y[a]) / l }
  // Hacia adentro del arco: el lado donde queda la cuerda entre los extremos
  const c = n >> 1, dx = (x[0] + x[n - 1]) / 2 - x[c], dy = (y[0] + y[n - 1]) / 2 - y[c]
  return { x, y, tx, ty, largo: (n - 1) * paso, paso, adentro: -ty[c] * dx + tx[c] * dy >= 0 ? 1 : -1 }
}

export function panoramica(vol: Volumen, m: number[], c: Curva, grosor: number) {
  const v = lector(vol), w = c.x.length, h = Math.floor(vol.dims[2] * vol.mm[2] / c.paso), datos = new Float32Array(w * h), k = Math.max(1, Math.round(grosor / 0.7)), ce = medio(vol)
  for (let i = 0; i < w; i++) {
    const nx = -c.ty[i], ny = c.tx[i]
    for (let j = 0; j < h; j++) {
      const z = (h - j - 0.5) * c.paso - ce[2]; let s = 0
      for (let t = 0; t < k; t++) {
        const e = k === 1 ? 0 : (t / (k - 1) - 0.5) * grosor, a = c.x[i] + nx * e - ce[0], b = c.y[i] + ny * e - ce[1]
        s += v(m[0] * a + m[1] * b + m[2] * z + ce[0], m[3] * a + m[4] * b + m[5] * z + ce[1], m[6] * a + m[7] * b + m[8] * z + ce[2])
      }
      datos[i + j * w] = s / k
    }
  }
  const o = datos.slice().sort(), lo = o[Math.floor(o.length * 0.03)], hi = o[Math.floor(o.length * 0.995)]
  return { datos, w, h, ventana: [(lo + hi) / 2, Math.max(1, hi - lo)] as [number, number] }
}

const indice = (c: Curva, s: number) => Math.max(0, Math.min(c.x.length - 1, Math.round(s / c.paso)))
export const puntoDeCurva = (c: Curva, s: number): [number, number] => { const i = indice(c, s); return [c.x[i], c.y[i]] }
// Corte perpendicular al arco: lo vestibular queda a la izquierda. o = centro de la imagen, v = hacia arriba.
export function planoTransversal(vol: Volumen, m: number[], c: Curva, s: number, z: number): PlanoLibre {
  const i = indice(c, s), u = girar(m, [-c.ty[i] * c.adentro, c.tx[i] * c.adentro, 0]), v = girar(m, [0, 0, 1]), n = girar(m, [c.tx[i], c.ty[i], 0])
  return { o: aOriginal(vol, m, [c.x[i], c.y[i], z]), u, v, n }
}
export function cortar(vol: Volumen, pl: PlanoLibre, ancho: number, alto: number, paso: number) {
  const v = lector(vol), w = Math.round(ancho / paso), h = Math.round(alto / paso), datos = new Float32Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = (i + 0.5) * paso - ancho / 2, b = alto / 2 - (j + 0.5) * paso; datos[i + j * w] = v(pl.o[0] + pl.u[0] * a + pl.v[0] * b, pl.o[1] + pl.u[1] * a + pl.v[1] * b, pl.o[2] + pl.u[2] * a + pl.v[2] * b) }
  return { datos, w, h }
}
// Dónde cae un punto del paciente en la panorámica: [mm a lo largo del arco, altura]
export function enPanoramica(vol: Volumen, m: number[], c: Curva, p: V3): [number, number] {
  const a = aEnderezado(vol, m, p); let k = 0, mejor = Infinity
  for (let i = 0; i < c.x.length; i++) { const d = (c.x[i] - a[0]) ** 2 + (c.y[i] - a[1]) ** 2; if (d < mejor) { mejor = d; k = i } }
  return [k * c.paso, a[2]]
}
export function pintar(d: { datos: Float32Array; w: number; h: number }, ventana: [number, number], invertir: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = d.w; c.height = d.h
  const g = c.getContext('2d')!, im = g.createImageData(d.w, d.h), px = new Uint32Array(im.data.buffer), lo = ventana[0] - ventana[1] / 2, k = 255 / Math.max(1, ventana[1])
  for (let i = 0; i < px.length; i++) { let v = (d.datos[i] - lo) * k; v = v < 0 ? 0 : v > 255 ? 255 : v | 0; if (invertir) v = 255 - v; px[i] = 0xff000000 | (v << 16) | (v << 8) | v }
  g.putImageData(im, 0, 0); return c
}
