// Estado de la suscripción de una clínica. Funciones puras: las usan el navegador, el servidor y las pruebas.
// La base aplica la misma regla en saas.puede_escribir() (01_create_clinics_and_plans.sql).
import { DIAS_GRACIA, type PlanId } from '@/config/plans'

export type EstadoSuscripcion = 'trialing' | 'active' | 'past_due' | 'canceled' | 'lifetime'

export interface MarcaClinica {
  razon_social?: string; lema?: string; comuna?: string; telefono_2?: string
  logo_url?: string; simbolo_url?: string; portal_url?: string; resena_url?: string; mapa_url?: string
}
export interface Clinica {
  id: string
  name: string
  slug: string
  tax_id: string | null
  email: string | null
  phone: string | null
  address: string | null
  plan_id: PlanId
  subscription_status: EstadoSuscripcion
  trial_ends_at: string | null
  current_period_end: string | null
  past_due_since: string | null
  cancel_at_period_end: boolean
  onboarding_completed: boolean
  settings: { marca?: MarcaClinica; horario?: Record<string, { abre: string; cierra: string } | null>; [k: string]: unknown }
  created_at: string
}
// Columnas que puede leer el navegador (las de la pasarela de pago, stripe_*, no)
export const COLUMNAS_CLINICA = 'id, name, slug, tax_id, email, phone, address, plan_id, subscription_status, trial_ends_at, current_period_end, past_due_since, cancel_at_period_end, onboarding_completed, settings, created_at'

type Datos = Pick<Clinica, 'subscription_status' | 'trial_ends_at' | 'past_due_since'>
const DIA = 86400000

// Días que quedan de prueba, redondeados hacia arriba (queda medio día → 1). null si no está en prueba.
export function diasDePrueba(c: Datos, ahora = Date.now()): number | null {
  if (c.subscription_status !== 'trialing') return null
  const fin = c.trial_ends_at ? Date.parse(c.trial_ends_at) : NaN
  return Number.isNaN(fin) ? 0 : Math.max(0, Math.ceil((fin - ahora) / DIA))
}

export const finDeGracia = (c: Datos, ahora = Date.now()) => (c.past_due_since ? Date.parse(c.past_due_since) : ahora) + DIAS_GRACIA * DIA

export function puedeEscribir(c: Datos, ahora = Date.now()): boolean {
  switch (c.subscription_status) {
    case 'lifetime': case 'active': return true
    case 'trialing': return !!c.trial_ends_at && Date.parse(c.trial_ends_at) > ahora
    case 'past_due': return finDeGracia(c, ahora) > ahora
    default: return false
  }
}

export type Aviso = { tono: 'info' | 'alerta' | 'bloqueo'; texto: string; boton: string } | null

// Lo que dice la franja superior. null = no hay nada que avisar.
export function avisoSuscripcion(c: Clinica, ahora = Date.now()): Aviso {
  if (!puedeEscribir(c, ahora)) {
    const motivo = c.subscription_status === 'trialing' ? 'Tu prueba gratuita terminó.'
      : c.subscription_status === 'past_due' ? 'No pudimos cobrar tu suscripción.' : 'Tu suscripción está cancelada.'
    return { tono: 'bloqueo', texto: `${motivo} Puedes ver y descargar todo, pero no crear ni editar.`, boton: c.subscription_status === 'past_due' ? 'Actualizar pago' : 'Elegir Plan' }
  }
  const dias = diasDePrueba(c, ahora)
  if (dias !== null) {
    return { tono: dias <= 3 ? 'alerta' : 'info', texto: dias <= 1 ? 'Hoy termina tu prueba gratuita del Plan Profesional' : `Te quedan ${dias} días de prueba gratuita del Plan Profesional`, boton: 'Elegir Plan' }
  }
  if (c.subscription_status === 'past_due') {
    const d = Math.max(1, Math.ceil((finDeGracia(c, ahora) - ahora) / DIA))
    return { tono: 'alerta', texto: `No pudimos cobrar tu suscripción. Tienes ${d} ${d === 1 ? 'día' : 'días'} para actualizar tu medio de pago.`, boton: 'Actualizar pago' }
  }
  return null
}

export const ETIQUETA_ESTADO: Record<EstadoSuscripcion, string> = {
  trialing: 'En prueba', active: 'Activa', past_due: 'Pago pendiente', canceled: 'Cancelada', lifetime: 'Permanente',
}
