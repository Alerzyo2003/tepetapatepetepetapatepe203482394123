// Página de la pasarela para cambiar la tarjeta, ver cobros o cancelar. POST { flujo?: 'general' | 'cancelar' } → { url }. Solo CLINIC_ADMIN.
import { proveedor, rutaDePago } from '@/lib/billing'
import { ErrorDePago } from '@/lib/billing/provider'

export const POST = (request: Request) => rutaDePago(request, async (c, { flujo }, urlBase) => {
  if (!c.stripe_customer_id) throw new ErrorDePago('Aún no tienes una suscripción. Elige un plan primero.')
  return { url: await proveedor().crearPortal({
    clienteId: c.stripe_customer_id, suscripcionId: c.stripe_subscription_id,
    cancelar: flujo === 'cancelar' && !c.cancel_at_period_end && c.subscription_status !== 'canceled',
    volver: `${urlBase}/administracion/configuracion/facturacion`,
  }) }
})
