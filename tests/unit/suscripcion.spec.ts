import { expect, test } from '@playwright/test'
import { DIAS_GRACIA, DIAS_PRUEBA } from '@/config/plans'
import { avisoSuscripcion, diasDePrueba, puedeEscribir, type Clinica } from '@/lib/saas/suscripcion'

const AHORA = Date.parse('2027-03-10T12:00:00Z'), DIA = 86400000
const en = (dias: number) => new Date(AHORA + dias * DIA).toISOString()
const clinica = (x: Partial<Clinica>): Clinica => ({
  id: 'a', name: 'A', slug: 'a', tax_id: null, email: null, phone: null, address: null, plan_id: 'pro', subscription_status: 'trialing', trial_ends_at: en(DIAS_PRUEBA),
  current_period_end: null, past_due_since: null, cancel_at_period_end: false, onboarding_completed: true, settings: {}, created_at: en(0), ...x,
})

test.describe('días de prueba', () => {
  for (const [queda, dias] of [[14, 14], [10.2, 11], [1, 1], [0.01, 1], [0, 0], [-5, 0]] as const) {
    test(`quedan ${queda} días → ${dias}`, () => expect(diasDePrueba(clinica({ trial_ends_at: en(queda) }), AHORA)).toBe(dias))
  }
  test('fuera de la prueba no hay cuenta de días', () => expect(diasDePrueba(clinica({ subscription_status: 'active' }), AHORA)).toBeNull())
  test('sin fecha de término no regala días', () => expect(diasDePrueba(clinica({ trial_ends_at: null }), AHORA)).toBe(0))
  test('la franja dice cuántos quedan', () => {
    const a = avisoSuscripcion(clinica({ trial_ends_at: en(10.5) }), AHORA)
    expect(a).toEqual({ tono: 'info', texto: 'Te quedan 11 días de prueba gratuita del Plan Profesional', boton: 'Elegir Plan' })
  })
})

test.describe('bloqueo suave', () => {
  const casos: [string, Partial<Clinica>, boolean][] = [
    ['prueba vigente', { trial_ends_at: en(0.01) }, true],
    ['prueba vencida', { trial_ends_at: en(-0.01) }, false],
    ['activa', { subscription_status: 'active', trial_ends_at: en(-90) }, true],
    ['permanente (piloto), aunque su prueba diga vencida', { subscription_status: 'lifetime', trial_ends_at: en(-900) }, true],
    ['pago rechazado, dentro de la gracia', { subscription_status: 'past_due', past_due_since: en(-DIAS_GRACIA + 0.01) }, true],
    ['pago rechazado, gracia terminada', { subscription_status: 'past_due', past_due_since: en(-DIAS_GRACIA - 0.01) }, false],
    ['cancelada', { subscription_status: 'canceled' }, false],
    ['estado desconocido', { subscription_status: 'otro' as never }, false],
  ]
  for (const [nombre, x, puede] of casos) test(`${nombre} → ${puede ? 'puede editar' : 'solo lectura'}`, () => {
    expect(puedeEscribir(clinica(x), AHORA)).toBe(puede)
    expect(avisoSuscripcion(clinica(x), AHORA)?.tono === 'bloqueo').toBe(!puede)
  })
  test('activa y permanente no muestran franja', () => {
    expect(avisoSuscripcion(clinica({ subscription_status: 'active' }), AHORA)).toBeNull()
    expect(avisoSuscripcion(clinica({ subscription_status: 'lifetime' }), AHORA)).toBeNull()
  })
})
