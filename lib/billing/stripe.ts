import Stripe from 'stripe'
import { PLANES_PAGADOS, type PlanPagado } from '@/config/plans'
import { ErrorDePago, FirmaInvalida, type BillingProvider, type SuscripcionPasarela } from './provider'

const PRECIOS: Record<PlanPagado, string> = { basic: 'STRIPE_PRICE_BASIC', pro: 'STRIPE_PRICE_PRO', enterprise: 'STRIPE_PRICE_ENTERPRISE' }
const precioDe = (plan: PlanPagado) => {
  const id = process.env[PRECIOS[plan]]
  if (!id) throw new Error(`Falta la variable ${PRECIOS[plan]}`)
  return id
}
const planDePrecio = (precio?: string) => PLANES_PAGADOS.find(p => precio && process.env[PRECIOS[p]] === precio) ?? null
const fecha = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null)
const idDe = (x: string | { id: string } | null | undefined) => (typeof x === 'string' ? x : x?.id ?? null)

const ESTADOS: Record<string, SuscripcionPasarela['estado']> = {
  active: 'active', trialing: 'active', past_due: 'past_due', unpaid: 'past_due',
  canceled: 'canceled', incomplete_expired: 'canceled', paused: 'canceled', incomplete: 'incompleta',
}
export function leerSuscripcion(s: Stripe.Subscription): SuscripcionPasarela {
  const item = s.items.data[0]
  const plan = planDePrecio(item?.price.id)
  if (!plan) console.error('Facturación: el precio', item?.price.id, 'no corresponde a ningún plan (STRIPE_PRICE_*)')
  return {
    id: s.id, clienteId: idDe(s.customer)!, clinicId: s.metadata?.clinic_id || null,
    estado: ESTADOS[s.status] ?? 'incompleta', plan,
    proximoCobro: fecha(s.cancel_at ?? item?.current_period_end), cancelaAlFinal: !!(s.cancel_at_period_end || s.cancel_at),
  }
}

// Avisos que se atienden → suscripción a la que se refieren
function suscripcionDelAviso(e: Stripe.Event): string | null {
  switch (e.type) {
    case 'checkout.session.completed': return idDe(e.data.object.subscription)
    case 'invoice.paid':
    case 'invoice.payment_failed': return idDe(e.data.object.parent?.subscription_details?.subscription)
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': return e.data.object.id
    default: return null
  }
}

let cliente: Stripe | null = null
function api() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('Falta la variable STRIPE_SECRET_KEY')
  return cliente ??= new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 20000 })
}

export const stripe: BillingProvider = {
  nombre: 'stripe',

  async crearCliente({ clinicId, nombre, email }) {
    const c = await api().customers.create({ name: nombre, email: email || undefined, metadata: { clinic_id: clinicId } }, { idempotencyKey: `cliente-${clinicId}` })
    return c.id
  },

  async crearPago({ clinicId, clienteId, plan, pruebaHasta, volverOk, volverCancelado }) {
    // Una página de pago abierta en otra pestaña podría terminar en dos suscripciones
    const abiertas = await api().checkout.sessions.list({ customer: clienteId, status: 'open', limit: 10 })
    await Promise.all(abiertas.data.map(s => api().checkout.sessions.expire(s.id).catch(() => null)))
    // Stripe exige que el término de la prueba esté al menos a 48 horas
    const conPrueba = pruebaHasta && pruebaHasta.getTime() - Date.now() > 49 * 3_600_000
    const s = await api().checkout.sessions.create({
      mode: 'subscription', customer: clienteId, client_reference_id: clinicId, locale: 'es-419',
      line_items: [{ price: precioDe(plan), quantity: 1 }],
      subscription_data: { metadata: { clinic_id: clinicId }, ...(conPrueba ? { trial_end: Math.floor(pruebaHasta.getTime() / 1000) } : {}) },
      allow_promotion_codes: true, success_url: volverOk, cancel_url: volverCancelado,
    })
    if (!s.url) throw new Error('Stripe no entregó la página de pago')
    return s.url
  },

  async cambiarPlan({ suscripcionId, plan, sube }) {
    const s = await api().subscriptions.retrieve(suscripcionId)
    if (!s.items.data[0]) throw new Error('La suscripción no tiene un plan')
    try {
      return leerSuscripcion(await api().subscriptions.update(suscripcionId, {
        items: [{ id: s.items.data[0].id, price: precioDe(plan) }],
        // Al subir se cobra la diferencia en el momento, y si la tarjeta falla el plan no cambia. Al bajar queda a favor.
        proration_behavior: sube ? 'always_invoice' : 'create_prorations',
        ...(sube ? { payment_behavior: 'error_if_incomplete' as const } : {}),
      }))
    } catch (e) {
      if (e instanceof Stripe.errors.StripeCardError) throw new ErrorDePago('Tu banco rechazó el cobro. Revisa tu medio de pago e intenta de nuevo.')
      throw e
    }
  },

  async suscripcionVigente(clienteId) {
    const { data } = await api().subscriptions.list({ customer: clienteId, status: 'all', limit: 20 })
    const s = data.find(x => ['active', 'past_due'].includes(ESTADOS[x.status]))
    return s ? leerSuscripcion(s) : null
  },

  async crearPortal({ clienteId, suscripcionId, cancelar, volver }) {
    const s = await api().billingPortal.sessions.create({
      customer: clienteId, return_url: volver, locale: 'es-419',
      ...(cancelar && suscripcionId ? { flow_data: { type: 'subscription_cancel' as const, subscription_cancel: { subscription: suscripcionId } } } : {}),
    })
    return s.url
  },

  async leerAviso(cuerpo, cabeceras) {
    const secreto = process.env.STRIPE_WEBHOOK_SECRET
    if (!secreto) throw new Error('Falta la variable STRIPE_WEBHOOK_SECRET')
    let e: Stripe.Event
    try { e = await api().webhooks.constructEventAsync(cuerpo, cabeceras.get('stripe-signature') || '', secreto) }
    catch { throw new FirmaInvalida('Firma no válida') }
    const id = suscripcionDelAviso(e)
    return { id: e.id, tipo: e.type, fecha: fecha(e.created)!, suscripcion: id ? leerSuscripcion(await api().subscriptions.retrieve(id)) : null }
  },
}
