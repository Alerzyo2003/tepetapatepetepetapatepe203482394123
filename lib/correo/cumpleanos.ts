// Saludo de cumpleaños por correo (servidor). Los pacientes salen de la función SQL pacientes_cumpleanos:
// activos, con correo, que cumplen años ese día (el 29/2 se saluda el 28/2 en años no bisiestos) y sin saludo ese año.
import { supabaseAdmin } from '@/lib/admin'
import { destinoPermitido, emailValido, enviarCorreo } from './enviar'
import { plantillaCumpleanos } from './plantillas'
import { fechaChile, registrarCorreo } from './citas'
import { soloDeMiClinica } from '@/lib/saas/servidor'

export async function enviarSaludosCumpleanos(fechaISO = fechaChile(0), opciones: { max?: number; pausaMs?: number } = {}) {
  const max = opciones.max ?? 35
  const pausaMs = opciones.pausaMs ?? 6000
  // La función de la base corre con la llave de servicio y mira todas las clínicas: aquí se deja solo la actual
  const { data: todos, error } = await supabaseAdmin.rpc('pacientes_cumpleanos', { p_fecha: fechaISO })
  if (error) throw error
  const data = await soloDeMiClinica((todos || []) as any[], p => p.id)
  const resumen = { fecha: fechaISO, candidatos: (data || []).length, enviados: 0, omitidosPrueba: 0, errores: 0, pendientes: 0 }
  let intentos = 0
  for (const p of (data || []) as any[]) {
    const email = String(p.email || '').trim()
    if (!emailValido(email)) continue
    if (!destinoPermitido(email)) { resumen.omitidosPrueba++; continue }
    if (intentos >= max) { resumen.pendientes++; continue }
    if (intentos > 0) await new Promise(r => setTimeout(r, pausaMs))
    intentos++
    const n = String(p.nombre || '').trim().split(/\s+/)[0] || ''
    const nombre = n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : 'paciente'
    const { asunto, html, texto } = plantillaCumpleanos(nombre)
    try {
      await enviarCorreo({ para: email, asunto, html, texto })
      resumen.enviados++
      await registrarCorreo({ tipo: 'cumpleanos', paciente_id: p.id, para: email, asunto, estado: 'enviado', referencia_id: fechaISO.slice(0, 4) })
    } catch (e: any) {
      resumen.errores++
      await registrarCorreo({ tipo: 'cumpleanos', paciente_id: p.id, para: email, asunto, estado: 'error', error: String(e?.message || e).slice(0, 500), referencia_id: fechaISO.slice(0, 4) })
    }
  }
  return resumen
}
