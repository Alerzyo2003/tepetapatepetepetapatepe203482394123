// Correo con el enlace para elegir otra hora (solicitud web rechazada o inasistencia). Solo servidor.
// Quien llama ya comprobó permisos; aquí se valida que el enlace sea de esa cita y esté activo.
import { createHash } from 'node:crypto'
import { supabaseAdmin } from '@/lib/admin'
import { marca } from '@/lib/saas/marca'
import { destinoPermitido, emailValido, enviarCorreo } from './enviar'
import { plantillaReagendarInasistencia, plantillaReagendarRechazada } from './plantillas'
import { fechaChile, registrarCorreo } from './citas'

export type MotivoEnlace = 'rechazada' | 'inasistencia'
export type ResultadoEnlace = { enviado: true; para: string } | { enviado: false; motivo: string; error?: string }

export async function enviarCorreoEnlace(citaId: string, token: string, motivoEnlace: MotivoEnlace, enviadoPor: string | null): Promise<ResultadoEnlace> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return { enviado: false, motivo: 'error', error: 'Enlace no válido' }
  const hash = createHash('sha256').update(token).digest('hex')
  const { data: enlace } = await supabaseAdmin.from('reagendamiento_enlaces').select('id')
    .eq('token_hash', hash).eq('cita_id', citaId).eq('estado', 'activo').maybeSingle()
  if (!enlace) return { enviado: false, motivo: 'error', error: 'Enlace no válido' }
  const { data: cita, error } = await supabaseAdmin.from('citas')
    .select('id, inicio, estado, paciente_id, profesional_id, pacientes(id, nombre, email, activo, no_recibir_avisos)').eq('id', citaId).single()
  if (error || !cita) return { enviado: false, motivo: 'error', error: error?.message || 'Cita no encontrada' }
  if (motivoEnlace === 'inasistencia' && cita.estado !== 'no_asiste') return { enviado: false, motivo: 'error', error: 'La cita no está marcada como No asiste' }
  const pac: any = Array.isArray(cita.pacientes) ? cita.pacientes[0] : cita.pacientes
  const email = String(pac?.email || '').trim()
  if (pac?.no_recibir_avisos) return { enviado: false, motivo: 'sin_avisos' }
  if (!emailValido(email)) return { enviado: false, motivo: 'sin_email' }
  if (!destinoPermitido(email)) return { enviado: false, motivo: 'modo_prueba' }
  const { data: prof } = await supabaseAdmin.from('profesionales').select('nombre, apellido').eq('user_id', cita.profesional_id).maybeSingle()
  const doctor = prof ? `Dr(a). ${prof.nombre || ''} ${prof.apellido || ''}`.replace(/\s+/g, ' ').trim() : 'nuestro especialista'
  const n = String(pac?.nombre || '').trim().split(/\s+/)[0] || ''
  const nombre = n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : 'paciente'
  const portal = marca().portal
  if (!portal) return { enviado: false, motivo: 'error', error: 'La clínica no tiene página para reagendar' }
  const url = `${portal}/reagendar/${token}`
  const datos = { id: cita.id, inicio: cita.inicio, doctor }
  const { asunto, html, texto } = motivoEnlace === 'inasistencia'
    ? plantillaReagendarInasistencia(nombre, datos, url)
    : plantillaReagendarRechazada(nombre, datos, url)
  const tipo = motivoEnlace === 'inasistencia' ? 'reagendar_inasistencia' : 'reagendar'
  const base = { tipo, paciente_id: cita.paciente_id, cita_id: cita.id, para: email, asunto, ...(enviadoPor ? { enviado_por: enviadoPor } : {}) }
  try {
    await enviarCorreo({ para: email, asunto, html, texto })
    await registrarCorreo({ ...base, estado: 'enviado' })
  } catch (e: any) {
    await registrarCorreo({ ...base, estado: 'error', error: String(e?.message || e).slice(0, 500) })
    return { enviado: false, motivo: 'error', error: String(e?.message || e) }
  }
  if (motivoEnlace === 'inasistencia') {
    const { error: errSeg } = await supabaseAdmin.from('seguimiento_contactos').insert([{
      paciente_id: cita.paciente_id, lista: 'no_asistio', resultado: 'correo', volver_a_contactar: fechaChile(5),
      usuario_id: enviadoPor, nota: `${enviadoPor ? '' : 'Automático: '}enlace para reagendar a ${email}`,
    }])
    if (errSeg) console.error('No se pudo guardar el contacto en el historial', errSeg)
  }
  return { enviado: true, para: email }
}

// Correo automático a los que no asistieron (cron). Faltas de los últimos 3 días (hasta 1 hora atrás), una por paciente,
// sin otra hora después, con correo válido y sin correo de inasistencia ya enviado para esa cita.
// Si la cita ya tiene un enlace activo (p. ej. se lo mandaron por WhatsApp), no se envía.
export async function enviarCorreosInasistencia(opciones: { max?: number; pausaMs?: number } = {}) {
  if (!marca().portal) return { candidatos: 0, enviados: 0, yaEnviados: 0, conHora: 0, conEnlace: 0, omitidosPrueba: 0, errores: 0, pendientes: 0 }
  const max = opciones.max ?? 35
  const pausaMs = opciones.pausaMs ?? 6000
  const ahoraChile = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .format(new Date(Date.now() - 3600000)).replace(' ', 'T')
  const desde = `${fechaChile(-3)}T00:00:00`

  const { data: faltas, error } = await supabaseAdmin.from('citas')
    .select('id, inicio, paciente_id, pacientes(email, activo, no_recibir_avisos)')
    .eq('estado', 'no_asiste').gte('inicio', desde).lte('inicio', ahoraChile)
    .order('inicio', { ascending: false }).range(0, 1999)
  if (error) throw error

  // Una por paciente (la última falta), solo con correo válido y ficha activa
  const porPaciente = new Map<string, any>()
  for (const c of faltas || []) {
    const pac: any = Array.isArray(c.pacientes) ? c.pacientes[0] : c.pacientes
    if (!c.paciente_id || porPaciente.has(c.paciente_id) || pac?.activo === false || pac?.no_recibir_avisos || !emailValido(pac?.email)) continue
    porPaciente.set(c.paciente_id, c)
  }
  const candidatos = [...porPaciente.values()]
  const resumen = { candidatos: candidatos.length, enviados: 0, yaEnviados: 0, conHora: 0, conEnlace: 0, omitidosPrueba: 0, errores: 0, pendientes: 0 }
  if (!candidatos.length) return resumen

  const ids = candidatos.map(c => c.id)
  const pacs = candidatos.map(c => c.paciente_id)
  const [{ data: yaEnv }, { data: despues }] = await Promise.all([
    supabaseAdmin.from('correos_enviados').select('cita_id').eq('tipo', 'reagendar_inasistencia').eq('estado', 'enviado').in('cita_id', ids),
    supabaseAdmin.from('citas').select('paciente_id, inicio').in('paciente_id', pacs).gte('inicio', desde).not('estado', 'in', '(cancelada,no_asiste)'),
  ])
  const enviados = new Set((yaEnv || []).map((r: any) => r.cita_id))

  let intentos = 0
  for (const c of candidatos) {
    if (enviados.has(c.id)) { resumen.yaEnviados++; continue }
    if ((despues || []).some((d: any) => d.paciente_id === c.paciente_id && String(d.inicio) > String(c.inicio))) { resumen.conHora++; continue }
    const pac: any = Array.isArray(c.pacientes) ? c.pacientes[0] : c.pacientes
    if (!destinoPermitido(String(pac?.email || ''))) { resumen.omitidosPrueba++; continue }
    if (intentos >= max) { resumen.pendientes++; continue }
    const { data: enlace, error: errEnlace } = await supabaseAdmin.rpc('generar_enlace_reagendamiento_sistema', { p_cita_id: c.id })
    if (errEnlace || !enlace?.ok) {
      if (enlace?.codigo === 'ya_tiene_enlace') resumen.conEnlace++
      else { resumen.errores++; console.error('Enlace automático por inasistencia', c.id, errEnlace || enlace) }
      continue
    }
    if (intentos > 0) await new Promise(r => setTimeout(r, pausaMs))
    intentos++
    const r = await enviarCorreoEnlace(c.id, enlace.token, 'inasistencia', null)
    if (r.enviado) resumen.enviados++
    else resumen.errores++
  }
  return resumen
}
