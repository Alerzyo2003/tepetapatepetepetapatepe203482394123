// Elegir un plan. POST { plan: 'basic' | 'pro' | 'enterprise' } → { url } para ir a pagar, o { cambiado: true }. Solo CLINIC_ADMIN.
import { esPlanPagado } from '@/config/plans'
import { elegirPlan, rutaDePago } from '@/lib/billing'
import { ErrorDePago } from '@/lib/billing/provider'

export const POST = (request: Request) => rutaDePago(request, async (clinica, { plan }, urlBase) => {
  if (!esPlanPagado(plan)) throw new ErrorDePago('Elige uno de los tres planes.')
  return elegirPlan(clinica, plan, urlBase)
})
