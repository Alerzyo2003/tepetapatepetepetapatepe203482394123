// Cobros de punta a punta en el servidor, con la pasarela y la base simuladas
import { expect, test } from '@playwright/test'
import { elegirPlan, procesarAviso } from '@/lib/billing'
import type { SuscripcionPasarela } from '@/lib/billing/provider'
import { stripe } from '@/lib/billing/stripe'
import { enClinica, type ClinicaServidor } from '@/lib/saas/servidor'

const ID = '11111111-1111-4111-8111-111111111111'
const sus = (x: Partial<SuscripcionPasarela> = {}): SuscripcionPasarela => ({ id: 'sub_1', clienteId: 'cus_1', clinicId: ID, estado: 'active', plan: 'basic', proximoCobro: null, cancelaAlFinal: false, ...x })
const base = { id: ID, slug: 'a', name: 'A', email: null, plan_id: 'pro', subscription_status: 'trialing', trial_ends_at: '2099-01-01T00:00:00Z', past_due_since: null, stripe_customer_id: 'cus_1', stripe_subscription_id: null, settings: {} } as unknown as ClinicaServidor

const original = { fetch: globalThis.fetch, stripe: { ...stripe } }
let guardado: Record<string, unknown>[], llamadas: string[], profesionales: number, eventos: Set<string>, falla: boolean
test.beforeEach(() => {
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' })
  guardado = []; llamadas = []; profesionales = 1; eventos = new Set(); falla = false
  globalThis.fetch = (async (u: string, o: RequestInit = {}) => {
    const url = new URL(String(u)), t = url.pathname.split('/').pop(), json = (x: unknown, h = {}) => new Response(x === null ? null : JSON.stringify(x), { headers: { 'content-type': 'application/json', ...h } })
    if (o.method === 'HEAD') return json(null, { 'content-range': `*/${t === 'profesionales' ? profesionales : 1}` })
    if (t === 'billing_events') { if (o.method === 'POST') { eventos.add(JSON.parse(String(o.body)).id); return json([]) } return json(eventos.has(url.searchParams.get('id')!.slice(3)) ? [{ id: 1 }] : []) }
    if (o.method === 'PATCH') { if (falla) return new Response('{"message":"caída"}', { status: 500 }); guardado.push(JSON.parse(String(o.body))); return json([]) }
    return json([base])
  }) as typeof fetch
  stripe.suscripcionVigente = async () => null
  stripe.crearPago = async d => { llamadas.push(`pagar ${d.plan} prueba:${!!d.pruebaHasta}`); return 'https://pago' }
  stripe.cambiarPlan = async d => { llamadas.push(`cambiar ${d.plan} sube:${d.sube}`); return sus({ plan: d.plan }) }
})
test.afterAll(() => { globalThis.fetch = original.fetch; Object.assign(stripe, original.stripe) })
const elegir = (plan: 'basic' | 'pro' | 'enterprise', c = base) => enClinica(c, () => elegirPlan(c, plan, 'https://app'))

test('la primera vez lleva a pagar y respeta los días de prueba que quedan', async () => {
  expect(await elegir('pro')).toEqual({ url: 'https://pago' })
  expect(llamadas).toEqual(['pagar pro prueba:true'])
})
test('con una suscripción vigente cambia el plan: nunca crea una segunda', async () => {
  stripe.suscripcionVigente = async () => sus()
  expect(await elegir('pro')).toEqual({ cambiado: true })
  expect(llamadas).toEqual(['cambiar pro sube:true'])
  expect(guardado).toEqual([expect.objectContaining({ plan_id: 'pro', subscription_status: 'active' })])
})
test('pagó y el aviso viene en camino: elegir el mismo plan no cobra de nuevo', async () => {
  stripe.suscripcionVigente = async () => sus({ plan: 'pro' })
  expect(await elegir('pro')).toEqual({ cambiado: true })
  expect(llamadas).toEqual([])
})
test('no deja elegir un plan donde no cabe el equipo', async () => {
  profesionales = 3
  await expect(elegir('basic')).rejects.toThrow('permite 2 profesionales')
  expect(llamadas).toEqual([])
})
test('con un pago pendiente no cambia de plan', async () => {
  stripe.suscripcionVigente = async () => sus({ estado: 'past_due' })
  await expect(elegir('enterprise')).rejects.toThrow('pago pendiente')
})
test('un aviso repetido se procesa una vez, y uno que falló se puede reintentar', async () => {
  const aviso = { id: 'evt_1', tipo: 'invoice.paid', fecha: '2027-01-01T00:00:00Z', suscripcion: sus({ plan: 'pro' }) }
  falla = true
  await expect(procesarAviso(aviso)).rejects.toThrow()
  expect(eventos.size).toBe(0)
  falla = false
  expect(await procesarAviso(aviso)).toBe('guardado')
  expect(await procesarAviso(aviso)).toBe('repetido')
  expect(guardado).toHaveLength(1)
})
