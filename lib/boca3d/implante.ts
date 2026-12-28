// Implante genérico (cuerpo con hilo, pilar y tornillo), en mm. y=0 es el borde del implante y hacia arriba sale del hueso.
export type P = [number, number, number]
export type Perfil = (a: number) => P[]

const vuelta = (r: number, y: number, a: number): P => [r * Math.cos(a), y, r * Math.sin(a)]
const suave = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
// Hilo: diente de sierra suavizado que sube una vuelta por paso
const hilo = (y: number, a: number, paso: number) => { const f = (((y / paso - a / (2 * Math.PI)) % 1) + 1) % 1; return f < 0.5 ? suave(f / 0.38) : 1 - suave((f - 0.5) / 0.38) }
const hexagono = (a: number, r: number) => { const s = Math.PI / 3, k = ((a % s) + s) % s - s / 2; return r * Math.cos(s / 2) / Math.cos(k) }


export const RADIO_CANAL = 0.95

export function cuerpo(diam: number, largo: number): Perfil {
  const R = diam / 2, n = Math.round(largo * 14)
  return a => {
    const p: P[] = [[0, -largo, 0]]
    for (let i = 0; i <= n; i++) {
      const y = -largo + (i / n) * largo, t = i / n
      const nucleo = R * (0.52 + 0.33 * Math.min(1, t * 1.25)) * Math.min(1, 0.45 + t * 9), roscado = suave((t - 0.03) / 0.06) * (1 - suave((y + 1.5) / 0.4))
      const cuello = suave((y + 1.5) / 0.5), r = nucleo + (R * (0.8 + 0.2 * Math.min(1, t * 2)) - nucleo) * hilo(y, a, 0.9) * roscado
      p.push(vuelta(r * (1 - cuello) + R * cuello, y, a))
    }
    const rs = RADIO_CANAL, rc = Math.min(R - 0.35, 1.45)
    p.push(vuelta(rc, 0, a), vuelta(hexagono(a, rc - 0.05), -0.5, a), vuelta(hexagono(a, rc - 0.12), -2.1, a), vuelta(rs, -2.2, a), vuelta(rs, -largo * 0.68, a), [0, -largo * 0.68 - 0.5, 0])
    return p
  }
}

export function pilar(diam: number): Perfil {
  const R = diam / 2, rc = Math.min(R - 0.35, 1.45)
  return a => {
    const p = ([[0.78, -2.05], [hexagono(a, rc - 0.17), -2.05], [hexagono(a, rc - 0.1), -0.5], [rc - 0.06, -0.02], [R * 0.94, 0.02], [R * 1.02, 0.5], [R * 1.16, 1.5], [R * 1.14, 1.75], [1.78, 1.95], [1.68, 3.4], [1.5, 5.3], [1.42, 5.4], [1.16, 5.4], [1.16, 1.35], [0.78, 1.0]] as [number, number][]).map(([r, y]) => vuelta(r, y, a))
    return p
  }
}

export function tornillo(largo: number): Perfil {
  const fin = -largo * 0.62, n = 120
  return a => {
    const p: P[] = [[0, fin, 0]]
    for (let i = 0; i <= n; i++) { const y = fin + (i / n) * (-2.4 - fin), t = i / n; p.push(vuelta((0.62 + 0.27 * hilo(y, a, 0.45) * (1 - suave((t - 0.92) / 0.08))) * Math.min(1, 0.6 + t * 8), y, a)) }
    p.push(vuelta(0.6, -2.3, a), vuelta(0.6, 0.95, a), vuelta(1.06, 1.32, a), vuelta(1.06, 3.0, a), vuelta(0.96, 3.12, a), vuelta(hexagono(a, 0.66), 3.12, a), vuelta(hexagono(a, 0.62), 1.75, a), [0, 1.65, 0])
    return p
  }
}

// Triángulos sueltos de la pieza entre dos ángulos
export function triangulos(f: Perfil, desde = 0, hasta = 2 * Math.PI, pasos = 72): Float32Array {
  const aros = Array.from({ length: pasos + 1 }, (_, i) => f(desde + (hasta - desde) * i / pasos)), n = aros[0].length, t: number[] = []
  for (let i = 0; i < pasos; i++) for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, a = aros[i][j], b = aros[i][k], c = aros[i + 1][j], d = aros[i + 1][k]
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9 && Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]) < 1e-9) continue
    t.push(...a, ...b, ...c, ...b, ...d, ...c)
  }
  return new Float32Array(t)
}
