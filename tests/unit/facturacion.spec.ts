import { expect, test } from '@playwright/test'
import Stripe from 'stripe'
import { FirmaInvalida, cambiosDeSuscripcion, type SuscripcionPasarela } from '@/lib/billing/provider'
import { leerSuscripcion, stripe } from '@/lib/billing/stripe'

const FECHA = '2027-03-10T12:00:00.000Z', ANTES = '2027-03-09T12:00:00.000Z'
const sus = (x: Partial<SuscripcionPasarela> = {}): SuscripcionPasarela => ({ id: 'sub_1', clienteId: 'cus_1', clinicId: 'a', estado: 'active', plan: 'pro', proximoCobro: '2027-04-10T00:00:00.000Z', cancelaAlFinal: false, ...x })
const clinica = (x = {}) => ({ subscription_status: 'trialing' as const, past_due_since: null, stripe_customer_id: 'cus_1', stripe_subscription_id: null, ...x })

test.describe('cambios en la clínica', () => {
  test('pago completado activa el plan', () => expect(cambiosDeSuscripcion(clinica(), sus(), FECHA)).toMatchObject({ subscription_status: 'active', plan_id: 'pro', stripe_subscription_id: 'sub_1', past_due_since: null, current_period_end: '2027-04-10T00:00:00.000Z' }))
  test('pago rechazado parte los 3 días de gracia, y otro rechazo no los reinicia', () => {
    expect(cambiosDeSuscripcion(clinica({ subscription_status: 'active' }), sus({ estado: 'past_due' }), FECHA)).toMatchObject({ subscription_status: 'past_due', past_due_since: FECHA })
    expect(cambiosDeSuscripcion(clinica({ subscription_status: 'past_due', past_due_since: ANTES }), sus({ estado: 'past_due' }), FECHA)).toMatchObject({ past_due_since: ANTES })
  })
  test('pagar lo pendiente levanta el bloqueo', () => expect(cambiosDeSuscripcion(clinica({ subscription_status: 'past_due', past_due_since: ANTES }), sus(), FECHA)).toMatchObject({ subscription_status: 'active', past_due_since: null }))
  test('suscripción eliminada', () => expect(cambiosDeSuscripcion(clinica({ subscription_status: 'active', stripe_subscription_id: 'sub_1' }), sus({ estado: 'canceled' }), FECHA)).toMatchObject({ subscription_status: 'canceled' }))
  test('no toca nada si…', () => {
    expect(cambiosDeSuscripcion(clinica({ subscription_status: 'lifetime' }), sus({ estado: 'canceled' }), FECHA)).toBeNull()                    // la piloto
    expect(cambiosDeSuscripcion(clinica(), sus({ estado: 'incompleta' }), FECHA)).toBeNull()                                                     // primer pago sin terminar
    expect(cambiosDeSuscripcion(clinica(), sus({ clienteId: 'cus_otro' }), FECHA)).toBeNull()
    expect(cambiosDeSuscripcion(clinica({ subscription_status: 'active', stripe_subscription_id: 'sub_2' }), sus({ estado: 'canceled' }), FECHA)).toBeNull() // aviso atrasado de la anterior
  })
  test('un precio desconocido no cambia el plan', () => expect(cambiosDeSuscripcion(clinica(), sus({ plan: null }), FECHA)).not.toHaveProperty('plan_id'))
})

test.describe('Stripe', () => {
  const secreto = 'whsec_prueba'
  const s = { id: 'sub_1', customer: 'cus_1', metadata: { clinic_id: 'a' }, status: 'past_due', cancel_at_period_end: false, cancel_at: null, items: { data: [{ price: { id: 'price_pro' }, current_period_end: 1775000000 }] } }
  test.beforeAll(() => { Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: secreto, STRIPE_PRICE_BASIC: 'price_basic', STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_ENTERPRISE: 'price_ent' }) })

  test('lee la suscripción', () => expect(leerSuscripcion(s as never)).toEqual({ id: 'sub_1', clienteId: 'cus_1', clinicId: 'a', estado: 'past_due', plan: 'pro', proximoCobro: new Date(1775000000000).toISOString(), cancelaAlFinal: false }))
  test('firma', async () => {
    const cuerpo = JSON.stringify({ id: 'evt_1', object: 'event', type: 'customer.created', created: 1775000000, data: { object: {} } })
    const firma = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload: cuerpo, secret: secreto })
    expect(await stripe.leerAviso(cuerpo, new Headers({ 'stripe-signature': firma }))).toMatchObject({ id: 'evt_1', suscripcion: null })
    await expect(stripe.leerAviso(cuerpo.replace('evt_1', 'evt_2'), new Headers({ 'stripe-signature': firma }))).rejects.toThrow(FirmaInvalida)
    await expect(stripe.leerAviso(cuerpo, new Headers())).rejects.toThrow(FirmaInvalida)
  })
})
