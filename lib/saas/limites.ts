// Límites de cada plan. La misma función se usa en pantalla (usePlanLimits) y en el servidor (exigirLimite).
import { PLANES, PLANES_PAGADOS, planDe, type Funcion, type PlanPagado, type Recurso } from '@/config/plans'

const NOMBRES: Record<Recurso, [string, string]> = { profesionales: ['profesional activo', 'profesionales activos'], sucursales: ['sucursal', 'sucursales'] }

export interface ResultadoLimite {
  permitido: boolean
  recurso: Recurso
  usados: number
  limite: number | null
  planSugerido: PlanPagado | null              // el más económico donde sí cabe
  mensaje: string
}

// ¿Cabe uno más? (agregar = 0 sirve para saber si lo que ya hay cabe en un plan, p. ej. antes de bajar de plan)
export function checkPlanLimit({ plan, recurso, usados, agregar = 1 }: { plan?: string | null; recurso: Recurso; usados: number; agregar?: number }): ResultadoLimite {
  const p = planDe(plan), limite = p.limites[recurso]
  const cabe = (max: number | null) => max === null || usados + agregar <= max
  const permitido = cabe(limite)
  const planSugerido = permitido ? null : PLANES_PAGADOS.find(x => cabe(PLANES[x].limites[recurso])) ?? null
  return {
    permitido, recurso, usados, limite, planSugerido,
    mensaje: permitido ? '' : `Tu plan ${p.nombre} permite ${limite} ${NOMBRES[recurso][limite === 1 ? 0 : 1]}.`,
  }
}

// Qué impide pasar a un plan más chico. Lista vacía = se puede.
export function impedimentosParaPlan(plan: PlanPagado, uso: Record<Recurso, number>): string[] {
  return (Object.keys(uso) as Recurso[]).flatMap(recurso => {
    const r = checkPlanLimit({ plan, recurso, usados: uso[recurso], agregar: 0 })
    return r.permitido ? [] : [`El plan ${PLANES[plan].nombre} permite ${r.limite} ${NOMBRES[recurso][r.limite === 1 ? 0 : 1]} y hoy tienes ${uso[recurso]}.`]
  })
}

export const planIncluye = (plan: string | null | undefined, funcion: Funcion) => planDe(plan).funciones[funcion]
