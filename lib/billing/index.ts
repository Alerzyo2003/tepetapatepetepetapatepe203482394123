// Facturación. SOLO servidor.
import { PLANES_PAGADOS, type PlanPagado } from '@/config/plans'
import { impedimentosParaPlan } from '@/lib/saas/limites'
import { clinicaActual, enMiClinica, exigirRol, leerClinica, supabaseAdmin, usoActual, type ClinicaServidor } from '@/lib/saas/servidor'
import { ErrorDePago, cambiosDeSuscripcion, type BillingProvider, type EventoPasarela, type SuscripcionPasarela } from './provider'
import { stripe } from './stripe'

const PROVEEDORES: Record<string, BillingProvider> = { stripe }     // agregar aquí: mercadopago, reveniu
export function proveedor(): BillingProvider {
  const p = PROVEEDORES[process.env.BILLING_PROVIDER || 'stripe']
  if (!p) throw new Error(`BILLING_PROVIDER no reconocido: ${process.env.BILLING_PROVIDER}`)
  return p
}

async function guardar(c: ClinicaServidor, s: SuscripcionPasarela, fecha = new Date().toISOString()) {
  const cambios = cambiosDeSuscripcion(c, s, fecha)
  if (!cambios) return false
  const { error } = await supabaseAdmin.from('clinics').update(cambios).eq('id', c.id)
  if (error) throw new Error(`No se pudo guardar la suscripción: ${error.message}`)
  return true
}

async function clienteDe(c: ClinicaServidor): Promise<string> {
  if (c.stripe_customer_id) return c.stripe_customer_id
  const id = await proveedor().crearCliente({ clinicId: c.id, nombre: c.name, email: c.email })
  const { error } = await supabaseAdmin.from('clinics').update({ stripe_customer_id: id }).eq('id', c.id).is('stripe_customer_id', null)
  if (error) throw new Error(`No se pudo guardar el cliente: ${error.message}`)
  return id
}

// Elegir plan: la primera vez lleva a pagar; si ya hay una suscripción, la cambia
export async function elegirPlan(c: ClinicaServidor, plan: PlanPagado, urlBase: string): Promise<{ url: string } | { cambiado: true }> {
  const impide = impedimentosParaPlan(plan, { profesionales: await usoActual('profesionales'), sucursales: await usoActual('sucursales') })
  if (impide.length) throw new ErrorDePago(`${impide.join(' ')} Desactiva los que sobran y vuelve a intentar.`)

  const clienteId = await clienteDe(c)
  // Se le pregunta a la pasarela y no a nuestra base: si el aviso del pago viene en camino, no se cobra dos veces
  const vigente = await proveedor().suscripcionVigente(clienteId)
  if (vigente?.estado === 'past_due') throw new ErrorDePago('Tienes un pago pendiente. Actualiza tu medio de pago antes de cambiar de plan.')
  if (vigente) {
    const s = vigente.plan === plan ? vigente
      : await proveedor().cambiarPlan({ suscripcionId: vigente.id, plan, sube: !vigente.plan || PLANES_PAGADOS.indexOf(plan) > PLANES_PAGADOS.indexOf(vigente.plan) })
    await guardar({ ...c, stripe_customer_id: clienteId }, s)
    return { cambiado: true }
  }
  const pagina = `${urlBase}/administracion/configuracion/facturacion`
  return { url: await proveedor().crearPago({
    clinicId: c.id, clienteId, plan, volverOk: `${pagina}?pago=ok`, volverCancelado: pagina,
    pruebaHasta: c.subscription_status === 'trialing' && c.trial_ends_at ? new Date(c.trial_ends_at) : null,
  }) }
}

// Aviso de la pasarela. Repetirlo no cambia el resultado: siempre se guarda el estado actual.
export async function procesarAviso(e: EventoPasarela) {
  if (!e.suscripcion) return 'ignorado'
  const { data: visto, error } = await supabaseAdmin.from('billing_events').select('id').eq('id', e.id).maybeSingle()
  if (error) throw new Error(error.message)
  if (visto) return 'repetido'
  const s = e.suscripcion
  const c = s.clinicId ? await leerClinica({ id: s.clinicId }) : await leerClinica({ stripe_customer_id: s.clienteId })
  const cambio = c ? await guardar(c, s, e.fecha) : false
  if (!c) console.error('Facturación: aviso de una suscripción sin clínica', e.id, s.id)
  // Se anota al final: si algo falló antes, la pasarela vuelve a enviarlo y se procesa
  const { error: errNota } = await supabaseAdmin.from('billing_events').upsert({ id: e.id, provider: proveedor().nombre, type: e.tipo, clinic_id: c?.id ?? null }, { onConflict: 'id', ignoreDuplicates: true })
  if (errNota) console.error('Facturación: no se pudo anotar el aviso', e.id, errNota.message)
  return cambio ? 'guardado' : 'sin cambios'
}

const json = (cuerpo: object, status = 200) => Response.json(cuerpo, { status, headers: { 'cache-control': 'no-store' } })

// Envoltura de las rutas de pago: misma página de origen, sesión de administración y clínica que paga
export async function rutaDePago(request: Request, fn: (c: ClinicaServidor, cuerpo: Record<string, unknown>, urlBase: string) => Promise<object>) {
  const origen = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (!origen || !URL.canParse(origen) || new URL(origen).host !== host) return json({ error: 'Origen no permitido' }, 403)
  try {
    return await enMiClinica(async () => {
      await exigirRol('CLINIC_ADMIN')
      const c = clinicaActual()
      if (!c) return json({ error: 'La facturación todavía no está activada.' }, 409)
      if (c.subscription_status === 'lifetime') return json({ error: 'Tu clínica tiene un plan permanente: no necesita pagar.' }, 409)
      const cuerpo = await request.json().catch(() => ({}))
      return json(await fn(c, cuerpo && typeof cuerpo === 'object' ? cuerpo : {}, (process.env.NEXT_PUBLIC_APP_URL || origen).replace(/\/+$/, '')))
    })
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : ''
    if (e instanceof ErrorDePago) return json({ error: mensaje }, 409)
    if (mensaje === 'No autenticado') return json({ error: mensaje }, 401)
    if (mensaje === 'Sin permisos' || mensaje.startsWith('Tu cuenta no')) return json({ error: mensaje }, 403)
    console.error('Facturación', e)
    return json({ error: mensaje.startsWith('Falta la variable') ? 'El pago en línea aún no está configurado.' : 'No se pudo conectar con el sistema de pagos. Intenta de nuevo.' }, mensaje.startsWith('Falta la variable') ? 503 : 502)
  }
}
