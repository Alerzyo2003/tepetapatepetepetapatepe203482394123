// Pasa el periodontograma al modelo 3D: cuánto bajó la encía, qué tan hondo es cada saco y dónde sangra
export type Sitio = { cara: 'V' | 'L'; lado: -1 | 0 | 1; margen: number; saco: number | null; sale: 0 | 1 | 2 } // lado: 1 mesial, 0 centro, -1 distal · sale: 1 sangre, 2 pus
export type PiezaPerio = { sitios: Sitio[]; ausente: boolean; implante: boolean; movilidad: number | null; furca: number | null }
export type Perio = Record<string, PiezaPerio>
export const VERDE = '#16a34a', AMARILLO = '#e08a00', ROJO = '#c81e2c'
export const colorSaco = (mm: number) => mm >= 6 ? ROJO : mm >= 4 ? AMARILLO : VERDE

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : null
export function leerPerio(datos: Record<string, any>): Perio {
  const r: Perio = {}
  for (const [k, x] of Object.entries(datos || {})) {
    if (!/^[1-4][1-8]$/.test(k) || !x) continue
    const izquierda = k[0] === '2' || k[0] === '3', sitios: Sitio[] = [] // en la planilla, el lado derecho del paciente parte por distal y el izquierdo por mesial
    for (const [cara, nombre] of [['V', 'vestibular'], ['L', Number(k[0]) <= 2 ? 'palatino' : 'lingual']] as const) for (let i = 0; i < 3; i++) {
      const c = x[nombre] || {}, margen = num(c.margen?.[i]), saco = num(c.profundidad?.[i]), sale = (Number(c.sangrado?.[i]) || 0) as 0 | 1 | 2
      sitios.push({ cara, lado: (izquierda ? 1 - i : i - 1) as -1 | 0 | 1, margen: margen ?? 0, saco, sale })
    }
    const p: PiezaPerio = { sitios, ausente: x.estado === 'ausente', implante: x.estado === 'implante', movilidad: num(x.movilidad), furca: num(x.furca) }
    if (p.ausente || p.implante || p.movilidad || p.furca || sitios.some(s => s.saco !== null || s.margen || s.sale)) r[k] = p
  }
  return r
}
export const peorSaco = (p?: PiezaPerio) => p && !p.ausente ? Math.max(0, ...p.sitios.map(s => s.saco ?? 0)) : 0
export const recesion = (p?: PiezaPerio) => p && !p.ausente ? Math.max(0, ...p.sitios.map(s => -s.margen)) : 0
export const conProblema = (p: PiezaPerio) => !p.ausente && (peorSaco(p) >= 4 || recesion(p) > 0 || p.sitios.some(s => s.sale) || !!p.movilidad || !!p.furca)
export function resumenPerio(perio: Perio) {
  const l = Object.values(perio).filter(p => !p.ausente).flatMap(p => p.sitios), medidos = l.filter(s => s.saco !== null)
  return { medidos: medidos.length, medios: medidos.filter(s => s.saco! >= 4 && s.saco! < 6).length, hondos: medidos.filter(s => s.saco! >= 6).length, sangran: medidos.length ? Math.round(medidos.filter(s => s.sale === 1).length / medidos.length * 100) : 0, peor: Math.max(0, ...medidos.map(s => s.saco!)), baja: Math.max(0, ...l.map(s => -s.margen)) }
}
// Valor de la encía en un punto alrededor del diente. u: distal -1 a mesial 1 · v: cuánto es del lado de afuera (0 a 1)
export function valorEn(p: PiezaPerio, u: number, v: number, de: (s: Sitio) => number) {
  const cara = (i: number) => { const s = p.sitios, o = (l: number) => de(s.slice(i, i + 3).find(x => x.lado === l)!); return u > 0 ? o(0) + (o(1) - o(0)) * u : o(0) + (o(-1) - o(0)) * -u }
  return cara(0) * v + cara(3) * (1 - v)
}
