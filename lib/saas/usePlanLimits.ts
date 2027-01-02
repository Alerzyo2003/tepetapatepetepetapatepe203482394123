'use client'
// Límites y funciones del plan en pantalla. El servidor y la base vuelven a revisar lo mismo.
//   const { verificar, incluye } = usePlanLimits()
//   if (!(await verificar('profesionales'))) return      // ya se abrió la ventana para mejorar el plan
import { useCallback } from 'react'
import type { Funcion, Recurso } from '@/config/plans'
import { planDe } from '@/config/plans'
import { useClinica } from '@/components/Saas/ClinicContext'
import { checkPlanLimit, planIncluye } from './limites'
import { contarUso } from './uso'

export function usePlanLimits() {
  const { clinica, bloqueada, abrirPlanes, abrirBloqueo } = useClinica()
  const verificar = useCallback(async (recurso: Recurso): Promise<boolean> => {
    if (!clinica) return true                            // una sola clínica: sin límites
    if (bloqueada) { abrirBloqueo(); return false }
    const uso = await contarUso().catch(() => null)
    if (!uso) return true                                // sin conexión para contar: decide el servidor
    const r = checkPlanLimit({ plan: clinica.plan_id, recurso, usados: uso[recurso] })
    if (!r.permitido) abrirPlanes({ recurso, texto: `${r.mensaje} Mejora tu plan para agregar más.`, sugerido: r.planSugerido ?? undefined })
    return r.permitido
  }, [clinica, bloqueada, abrirPlanes, abrirBloqueo])
  const incluye = useCallback((f: Funcion) => !clinica || planIncluye(clinica.plan_id, f), [clinica])
  return { plan: clinica ? planDe(clinica.plan_id) : null, verificar, incluye }
}
