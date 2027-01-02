// Aviso amable de deuda por correo (servidor). Los pacientes salen de la función SQL cobranza_candidatos:
// deuda de tratamientos iniciados >= $5.000, sin pagos en 30 días, sin aviso en 30 días y sin cita en los próximos 7 días.
import { supabaseAdmin } from '@/lib/admin'
import { destinoPermitido, emailValido, enviarCorreo } from './enviar'
import { plantillaCobranza } from './plantillas'
import { registrarCorreo } from './citas'
import { soloDeMiClinica } from '@/lib/saas/servidor'

export const cobranzaActiva = () => process.env.CORREOS_COBRANZA === '1'

export async function enviarAvisosDeuda(opciones: { max?: number; pausaMs?: number } = {}) {
  const max = opciones.max ?? 25
  const pausaMs = opciones.pausaMs ?? 6000
  // La función de la base corre con la llave de servicio y mira todas las clínicas: aquí se deja solo la actual
  const { data: todos, error } = await supabaseAdmin.rpc('cobranza_candidatos', { p_minimo: 5000, p_dias_sin_pago: 30, p_dias_entre_avisos: 30 })
  if (error) throw error
  const data = await soloDeMiClinica((todos || []) as any[], c => c.paciente_id)
  const resumen = { candidatos: (data || []).length, enviados: 0, omitidosPrueba: 0, errores: 0, pendientes: 0 }
  let intentos = 0
  for (const c of (data || []) as any[]) {
    const email = String(c.email || '').trim()
    if (!emailValido(email)) continue
    if (!destinoPermitido(email)) { resumen.omitidosPrueba++; continue }
    if (intentos >= max) { resumen.pendientes++; continue }
    if (intentos > 0) await new Promise(r => setTimeout(r, pausaMs))
    intentos++
    const nombre = String(c.nombre || '').trim().split(/\s+/)[0] || 'paciente'
    const items = (c.items || []).map((i: any) => ({ prestacion: String(i.prestacion || ''), saldo: Number(i.saldo || 0) }))
    const { asunto, html, texto } = plantillaCobranza(nombre, Number(c.deuda), items)
    try {
      await enviarCorreo({ para: email, asunto, html, texto })
      resumen.enviados++
      await registrarCorreo({ tipo: 'cobranza', paciente_id: c.paciente_id, para: email, asunto, estado: 'enviado', referencia_id: String(Math.round(Number(c.deuda))) })
    } catch (e: any) {
      resumen.errores++
      await registrarCorreo({ tipo: 'cobranza', paciente_id: c.paciente_id, para: email, asunto, estado: 'error', error: String(e?.message || e).slice(0, 500) })
    }
  }
  return resumen
}
