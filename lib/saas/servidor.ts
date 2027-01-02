// Contexto de clínica en el servidor. SOLO servidor (node:async_hooks no existe en el navegador: importarlo allá rompe el build).
// La llave de servicio (supabaseAdmin) se salta RLS: por eso toda consulta necesita saber para qué clínica es.
//   enMiClinica(fn)        → acciones y rutas de un usuario conectado: la clínica sale de su cuenta, nunca del navegador
//   porCadaClinica(f, fn)  → tareas programadas: una vuelta por cada clínica con suscripción al día y la función en su plan
//   enClinica(clinica, fn) → casos puntuales (avisos de pago)
// Fuera de un contexto, supabaseAdmin lanza un error al tocar una tabla de clínica.
import { AsyncLocalStorage } from 'node:async_hooks'
import { cookies } from 'next/headers'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { Funcion, Recurso } from '@/config/plans'
import { checkPlanLimit, planIncluye } from './limites'
import { SLUG_PILOTO, fuenteDeMarca } from './marca'
import { rolSaas, type RolSaas } from './roles'
import { puedeEscribir, type Clinica } from './suscripcion'
import { ErrorAislamiento, TABLAS_CLINICA, TABLAS_SAAS, faltaMigracion, limitarAClinica, tablaDeUrl, textoBloqueo } from './tenant'

export type ClinicaServidor = Clinica & { stripe_customer_id: string | null; stripe_subscription_id: string | null }
// clinica null = modo de una sola clínica: los .sql todavía no se ejecutan en esta base
type Contexto = { clinica: ClinicaServidor | null; usuario?: User | null; sb?: SupabaseClient }
const contexto = new AsyncLocalStorage<Contexto>()

fuenteDeMarca(() => contexto.getStore()?.clinica)

export const clinicaActual = () => contexto.getStore()?.clinica ?? null
export const enClinica = <T>(clinica: ClinicaServidor | null, fn: () => Promise<T>) => contexto.run({ clinica }, fn)

// ── Cliente de servicio ──
const fetchServicio: typeof fetch = (entrada, opciones) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  const tabla = tablaDeUrl(url)
  if (!tabla || TABLAS_SAAS.has(tabla)) return fetch(entrada, opciones)
  const ctx = contexto.getStore()
  if (!ctx) throw new ErrorAislamiento(`Consulta a "${tabla}" sin indicar la clínica`)
  if (!ctx.clinica) return fetch(entrada, opciones)
  if (!TABLAS_CLINICA.has(tabla)) throw new ErrorAislamiento(`"${tabla}" no está en TABLAS_CLINICA (lib/saas/tenant.ts)`)
  const p = limitarAClinica(url, opciones?.method || 'GET', opciones?.body, ctx.clinica.id)
  return fetch(p.url, { ...opciones, body: p.cuerpo as BodyInit | null | undefined })
}

let servicio: SupabaseClient | null = null
function clienteServicio() {
  if (servicio) return servicio
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, llave = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !llave) throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY')
  return servicio = createClient(url, llave, { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: fetchServicio } })
}
// Se crea al primer uso (antes se creaba al cargar el archivo y el build fallaba sin variables de entorno)
export const supabaseAdmin = new Proxy({} as SupabaseClient, {
  get(_, clave) { const c = clienteServicio(), v = Reflect.get(c, clave); return typeof v === 'function' ? v.bind(c) : v },
})

// ── Clínicas ──
let haySaas = false                                            // una vez que existe, existe: no se vuelve a preguntar
export async function saasInstalado() {
  if (haySaas) return true
  const { data, error } = await supabaseAdmin.from('clinics').select('id').limit(1)
  if (error && !faltaMigracion(error)) throw new Error(`No se pudo leer la clínica: ${error.message}`)
  return haySaas = !!data?.length                              // tabla creada pero aún vacía (entre 01 y 04): todavía una sola clínica
}
export async function leerClinica(filtro: Partial<Record<'id' | 'slug' | 'stripe_customer_id', string>>) {
  const { data, error } = await supabaseAdmin.from('clinics').select('*').match(filtro).maybeSingle()
  if (error) throw new Error(`No se pudo leer la clínica: ${error.message}`)
  return data as ClinicaServidor | null
}

// Procesos propios de la clínica piloto (campañas que dispara su base de datos)
export async function enPiloto<T>(fn: () => Promise<T>) {
  const clinica = (await saasInstalado()) ? await leerClinica({ slug: SLUG_PILOTO }) : null
  if (haySaas && !clinica) throw new Error('No se encontró la clínica piloto')
  return enClinica(clinica, fn)
}

// ── Usuario conectado ──
export async function clienteUsuario() {
  const c = await cookies()
  // En algunas etapas Next.js no deja escribir cookies: la sesión se renueva igual en la próxima visita (proxy.ts)
  const escribir = (n: string, v: string, o: CookieOptions) => { try { c.set(n, v, o) } catch { /* solo lectura */ } }
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { get: (n: string) => c.get(n)?.value, set: escribir, remove: (n: string, o: CookieOptions) => escribir(n, '', o) },
  })
}

// Corre fn con la clínica del usuario conectado. Sin sesión, o con una cuenta sin clínica, fn corre SIN contexto
// y por lo tanto no puede leer datos: cada acción ya responde "No autenticado" o "Sin permisos".
export async function enMiClinica<T>(fn: () => Promise<T>): Promise<T> {
  const sb = await clienteUsuario()
  const { data: { user } } = await sb.auth.getUser()          // se valida contra Supabase Auth, no solo la cookie
  if (!user) return fn()
  const id = user.app_metadata?.clinic_id
  if (!id && !(await saasInstalado())) return contexto.run({ clinica: null, usuario: user, sb }, fn)
  const clinica = typeof id === 'string' && id ? await leerClinica({ id }) : null
  return clinica ? contexto.run({ clinica, usuario: user, sb }, fn) : fn()
}

// Quién está conectado, con su rol vigente. get_my_rol no entrega el rol si falta el código de dos pasos.
export async function exigirRol(...roles: RolSaas[]) {
  const ctx = contexto.getStore()
  if (!ctx?.usuario || !ctx.sb) throw new Error((await cookies()).getAll().some(c => c.name.includes('auth-token')) ? 'Tu cuenta no está asociada a una clínica' : 'No autenticado')
  const { data } = await ctx.sb.rpc('get_my_rol')
  const rol = rolSaas(data as string)
  if (!rol || (roles.length && !roles.includes(rol))) throw new Error('Sin permisos')
  return { id: ctx.usuario.id, email: ctx.usuario.email || null, rol }
}

// ── Plan ──
export function exigirSuscripcion() {
  const c = clinicaActual()
  if (c && !puedeEscribir(c)) throw new Error(textoBloqueo({ tipo: 'suscripcion' }))
}
export function exigirFuncion(funcion: Funcion) {
  const c = clinicaActual()
  if (c && !planIncluye(c.plan_id, funcion)) throw new Error('Tu plan no incluye esta función. Mejora tu plan en Facturación para activarla.')
}
export async function usoActual(recurso: Recurso): Promise<number> {
  const { count, error } = await supabaseAdmin.from(recurso).select('id', { count: 'exact', head: true }).eq(recurso === 'profesionales' ? 'activo' : 'activa', true)
  if (error) throw new Error(`No se pudo revisar el plan: ${error.message}`)
  return count || 0
}
export async function exigirLimite(recurso: Recurso) {
  const c = clinicaActual()
  if (!c) return
  const r = checkPlanLimit({ plan: c.plan_id, recurso, usados: await usoActual(recurso) })
  if (!r.permitido) throw new Error(`${r.mensaje} Mejora tu plan en Facturación para agregar más.`)
}

// Filas que entregó una función de la base (las rpc con llave de servicio ven todas las clínicas): deja las de pacientes propios
export async function soloDeMiClinica<T>(filas: T[], idPaciente: (f: T) => string): Promise<T[]> {
  if (!clinicaActual() || !filas.length) return filas
  const ids = [...new Set(filas.map(idPaciente).filter(Boolean))], propios = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('pacientes').select('id').in('id', ids.slice(i, i + 200))
    if (error) throw error
    for (const p of data || []) propios.add(p.id)
  }
  return filas.filter(f => propios.has(idPaciente(f)))
}

// ── Tareas programadas ──
// Vercel corta la tarea a los 5 minutos: no se empieza otra clínica pasado este tiempo. Las que falten van primero en
// la próxima vuelta porque el orden rota con la hora.
const TIEMPO_MAX = 200_000
export async function porCadaClinica<T>(funcion: Funcion | null, fn: () => Promise<T>) {
  if (!(await saasInstalado())) return { ok: true, resultados: [{ clinica: 'única', resultado: await contexto.run({ clinica: null }, fn) }], sinAlcanzar: [] as string[] }
  const inicio = Date.now()
  const { data, error } = await supabaseAdmin.from('clinics').select('*').order('created_at').range(0, 999)
  if (error) throw error
  const aptas = ((data || []) as ClinicaServidor[]).filter(c => puedeEscribir(c) && (!funcion || planIncluye(c.plan_id, funcion)))
  const giro = aptas.length ? Math.floor(inicio / 3_600_000) % aptas.length : 0
  const resultados: { clinica: string; resultado?: T; error?: string }[] = [], sinAlcanzar: string[] = []
  for (const c of [...aptas.slice(giro), ...aptas.slice(0, giro)]) {
    if (Date.now() - inicio > TIEMPO_MAX) { sinAlcanzar.push(c.slug); continue }
    // Un problema en una clínica no deja a las demás sin su tarea
    try { resultados.push({ clinica: c.slug, resultado: await enClinica(c, fn) }) }
    catch (e) { console.error('Tarea programada', c.slug, e); resultados.push({ clinica: c.slug, error: e instanceof Error ? e.message : String(e) }) }
  }
  if (sinAlcanzar.length) console.warn('Tarea programada: sin tiempo para', sinAlcanzar)
  return { ok: !resultados.some(r => r.error), resultados, sinAlcanzar }
}
