// Enderezar el scanner: un giro que lleva de la vista enderezada al estudio original. El archivo no se modifica.
// Los ángulos van por plano: [axial, coronal, sagital], en radianes.
export type Angulos = [number, number, number]
export const SIN_GIRO: Angulos = [0, 0, 0]
type V = [number, number, number]

export function matriz([a, c, s]: Angulos): number[] {
  const ca = Math.cos(a), sa = Math.sin(a), cc = Math.cos(c), sc = Math.sin(c), cs = Math.cos(s), ss = Math.sin(s)
  return [ca * cc, -ca * sc * ss - sa * cs, -ca * sc * cs + sa * ss, sa * cc, -sa * sc * ss + ca * cs, -sa * sc * cs - ca * ss, sc, cc * ss, cc * cs]
}
export const girar = (m: number[], v: number[]): V => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
export const desgirar = (m: number[], v: number[]): V => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]

// Deja horizontal o vertical (lo más cercano) una línea trazada en el plano de los ejes h y v
export function nivelar(ang: Angulos, h: number, v: number, dh: number, dv: number): Angulos {
  let t = Math.atan2(dv, dh)
  t -= Math.round(t / (Math.PI / 2)) * (Math.PI / 2)
  const m = matriz(ang), q = [1, 0, 0, 0, 1, 0, 0, 0, 1], c = Math.cos(t), s = Math.sin(t)
  q[h * 3 + h] = c; q[v * 3 + h] = s; q[h * 3 + v] = -s; q[v * 3 + v] = c
  const r = q.map((_, i) => { const f = Math.floor(i / 3), k = i % 3; return m[f * 3] * q[k] + m[f * 3 + 1] * q[3 + k] + m[f * 3 + 2] * q[6 + k] })
  return [Math.atan2(r[3], r[0]), Math.asin(Math.max(-1, Math.min(1, r[6]))), Math.atan2(r[7], r[8])]
}
export const mismos = (a: Angulos, b: Angulos) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6)
