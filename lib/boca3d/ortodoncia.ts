// Simulación de ortodoncia: cómo parte cada diente en los casos más comunes. Es un ejemplo para explicar, no el plan del paciente.
// mm hacia mesial, hacia afuera y hacia el borde; grados de giro y de inclinación
export type Corrido = { mes?: number; ves?: number; oc?: number; giro?: number; inclina?: number }
export type CasoOrto = 'apinados' | 'separados' | 'salidos' | 'abierta'
export const MESES = 18
export const CASOS: { id: CasoOrto; nombre: string; texto: string }[] = [
  { id: 'apinados', nombre: 'Apiñados', texto: 'Falta espacio: los dientes se montan o se giran y cuesta limpiarlos.' },
  { id: 'separados', nombre: 'Separados', texto: 'Hay espacios entre los dientes.' },
  { id: 'salidos', nombre: 'Salidos', texto: 'Los dientes de arriba están muy hacia adelante.' },
  { id: 'abierta', nombre: 'Mordida abierta', texto: 'Los dientes de adelante no se tocan al cerrar.' },
]
export const ETAPAS: { hasta: number; titulo: string; texto: string }[] = [
  { hasta: 0.02, titulo: 'Antes', texto: 'Se toman fotos, radiografías y un escaneo para planificar.' },
  { hasta: 0.4, titulo: 'Alinear', texto: 'Los brackets se pegan a los dientes y un arco delgado los va girando y ordenando de a poco.' },
  { hasta: 0.75, titulo: 'Cerrar espacios', texto: 'Con arcos más firmes y elásticos se cierran los espacios y se corrige la mordida.' },
  { hasta: 0.99, titulo: 'Detalles finales', texto: 'Se hacen los últimos ajustes para que los dientes calcen bien.' },
  { hasta: 1, titulo: 'Resultado y contención', texto: 'Se retiran los brackets. La contención es clave: sin ella los dientes pueden volver a moverse.' },
]
const T: Record<CasoOrto, (d: number) => Corrido> = {
  apinados: d => { const q = Math.floor(d / 10), n = d % 10, s = q === 1 || q === 4 ? 1 : 0.7
    return ((q <= 2 ? { 1: { giro: 17 * s, ves: q === 1 ? 0.7 : -0.2 }, 2: { ves: -2.1 * s, giro: -20 }, 3: { ves: 1.5, oc: -1.7 * s, giro: 9 }, 4: { giro: -11, ves: -0.4 } } : { 1: { giro: q === 4 ? -20 : 14, ves: q === 4 ? 0.8 : -0.9 }, 2: { ves: q === 4 ? -1.5 : 0.9, giro: 18 * s }, 3: { ves: 1.1 * s, giro: -13 }, 4: { giro: 9, ves: -0.4 } }) as Record<number, Corrido>)[n] || {} },
  separados: d => ({ mes: -([0, 1, 1.7, 2.2, 2.6, 2.7, 2.7, 2.7, 2.7][d % 10]) * (d < 30 ? 1 : 0.6) }),
  salidos: d => d < 30 ? (({ 1: { ves: 2.4, inclina: 6 }, 2: { ves: 2, inclina: 5 }, 3: { ves: 0.9, inclina: 2 } }) as Record<number, Corrido>)[d % 10] || {} : {},
  abierta: d => ({ oc: -([0, 2.6, 2.3, 1.4, 0.6, 0.2, 0, 0, 0][d % 10]) * (d < 30 ? 1 : 0.7), inclina: d % 10 <= 2 ? 6 : 0 }),
}
const suave = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
// k: 0 antes, 1 terminado. Primero se corrigen giros y desorden; al final, espacios y altura.
export function corridoEn(caso: CasoOrto, d: number, k: number): Required<Corrido> {
  const c = T[caso](d), a = 1 - suave(k / 0.62), b = 1 - suave((k - 0.12) / 0.85)
  return { mes: (c.mes || 0) * b, ves: (c.ves || 0) * a, oc: (c.oc || 0) * b, giro: (c.giro || 0) * a, inclina: (c.inclina || 0) * b }
}
