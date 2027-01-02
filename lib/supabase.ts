import { createBrowserClient } from '@supabase/ssr'
import { bloqueoDeError, clinicaDelToken, limitarAClinica, tablaDeUrl, textoBloqueo, type Bloqueo } from '@/lib/saas/tenant'

// Avisa a la pantalla (components/Saas/ClinicContext.tsx) que la base rechazó algo por el plan o la suscripción
export const EVENTO_BLOQUEO = 'aureodent:bloqueo'
const sinColumna = new Set<string>()

const fetchClinica: typeof fetch = async (entrada, opciones) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : null
  const tabla = url && tablaDeUrl(url)
  let pedido: [RequestInfo | URL, RequestInit | undefined] = [entrada, opciones], limitado = false
  if (url && tabla && !sinColumna.has(tabla)) {
    const clinica = clinicaDelToken(new Headers(opciones?.headers).get('authorization'))
    if (clinica) {
      const p = limitarAClinica(url, opciones?.method || 'GET', opciones?.body, clinica)
      limitado = p.url !== url || p.cuerpo !== opciones?.body
      pedido = [p.url, { ...opciones, body: p.cuerpo as BodyInit | null | undefined }]
    }
  }
  const r = await fetch(...pedido)
  if (r.ok || !url?.includes('/rest/v1/')) return r

  const e = await r.clone().json().catch(() => null)
  // La tabla no tiene clinic_id (p. ej. se creó después de las migraciones): se repite la petición original; RLS sigue mandando
  if (limitado && tabla && ['42703', 'PGRST204'].includes(e?.code) && String(e?.message).includes('clinic_id')) { sinColumna.add(tabla); return fetch(entrada, opciones) }
  const b = bloqueoDeError(e?.message)
  if (!b) return r
  window.dispatchEvent(new CustomEvent<Bloqueo>(EVENTO_BLOQUEO, { detail: b }))
  // Las pantallas muestran error.message: que digan algo entendible
  return new Response(JSON.stringify({ ...e, message: textoBloqueo(b) }), { status: r.status, headers: { 'content-type': 'application/json' } })
}

// Los valores de relleno permiten compilar sin variables de entorno; sin las reales, la app avisa al iniciar sesión
export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sin-configurar',
  { global: { fetch: fetchClinica } },
)
