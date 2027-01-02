// Contrato con la pasarela de pago. Para sumar Mercado Pago o Reveniu: implementar BillingProvider en un archivo nuevo
// (como stripe.ts) y agregarlo en index.ts. El resto de la app solo conoce estos tipos.
// Las columnas clinics.stripe_customer_id y stripe_subscription_id guardan los ids de la pasarela en uso.
import type { PlanPagado } from '@/config/plans'
import type { Clinica } from '@/lib/saas/suscripcion'

export interface SuscripcionPasarela {
  id: string
  clienteId: string
  clinicId: string | null                      // lo escribe nuestro servidor al crear la suscripción
  // 'incompleta' = el primer pago todavía no se concreta: no cambia nada en la clínica
  estado: 'active' | 'past_due' | 'canceled' | 'incompleta'
  plan: PlanPagado | null                      // null = precio que no está en las variables de entorno
  proximoCobro: string | null
  cancelaAlFinal: boolean
}
export interface EventoPasarela {
  id: string
  tipo: string
  fecha: string
  suscripcion: SuscripcionPasarela | null      // estado ACTUAL en la pasarela, no el del aviso: los avisos pueden llegar desordenados
}
export class FirmaInvalida extends Error {}
// Mensaje pensado para la persona (tarjeta rechazada, etc.)
export class ErrorDePago extends Error {}

export interface BillingProvider {
  nombre: string
  crearCliente(d: { clinicId: string; nombre: string; email: string | null }): Promise<string>
  // Página de pago. pruebaHasta: si aún le quedan días gratis, el primer cobro es al terminarlos.
  crearPago(d: { clinicId: string; clienteId: string; plan: PlanPagado; pruebaHasta: Date | null; volverOk: string; volverCancelado: string }): Promise<string>
  cambiarPlan(d: { suscripcionId: string; plan: PlanPagado; sube: boolean }): Promise<SuscripcionPasarela>
  suscripcionVigente(clienteId: string): Promise<SuscripcionPasarela | null>
  crearPortal(d: { clienteId: string; suscripcionId: string | null; cancelar: boolean; volver: string }): Promise<string>
  leerAviso(cuerpo: string, cabeceras: Headers): Promise<EventoPasarela>
}

type DatosPago = Pick<Clinica, 'subscription_status' | 'past_due_since'> & { stripe_customer_id: string | null; stripe_subscription_id: string | null }

// Qué cambia en la clínica según el estado de su suscripción en la pasarela. null = nada.
export function cambiosDeSuscripcion(c: DatosPago, s: SuscripcionPasarela, fecha: string): Record<string, unknown> | null {
  if (c.subscription_status === 'lifetime') return null                                   // la piloto no depende de pagos
  if (s.estado === 'incompleta') return null
  if (c.stripe_customer_id && c.stripe_customer_id !== s.clienteId) return null           // es de otro cliente
  // Un aviso atrasado de una suscripción anterior no toca la actual
  if (c.stripe_subscription_id && c.stripe_subscription_id !== s.id && s.estado !== 'active') return null
  return {
    stripe_customer_id: s.clienteId,
    stripe_subscription_id: s.id,
    subscription_status: s.estado,
    ...(s.plan ? { plan_id: s.plan } : {}),
    current_period_end: s.proximoCobro,
    cancel_at_period_end: s.estado !== 'canceled' && s.cancelaAlFinal,
    // Los 3 días de gracia corren desde el PRIMER rechazo, aunque la pasarela reintente varias veces
    past_due_since: s.estado === 'past_due' ? (c.past_due_since ?? fecha) : null,
  }
}
