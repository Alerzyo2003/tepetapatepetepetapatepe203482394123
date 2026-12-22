// Recordatorio de presupuestos sin comenzar (servidor): a los 7 y a los 30 días de entregado un presupuesto que
// no se aprobó ni se empezó. Solo presupuestos hechos en esta app (no los traídos de Dentalink), de $50.000 o más,
// a pacientes con correo, sin hora agendada y sin otro tratamiento aprobado después. Cada aviso sale una sola vez.
import { supabaseAdmin } from '@/lib/admin'
import { destinoPermitido, emailValido, enviarCorreo } from './enviar'
import { plantillaRecordatorioPresupuesto } from './plantillas'
import { registrarCorreo } from './citas'

export const presupuestosActivos = () => process.env.CORREOS_PRESUPUESTOS === '1'

export const REGLAS_PRESUPUESTO = { montoMinimo: 50000, etapas: [{ etapa: 1 as const, desde: 7, hasta: 13 }, { etapa: 2 as const, desde: 30, hasta: 36 }], diasEntreAvisos: 6 }
const DIA = 86400000
const GENERICO = /^(\[DL-\d+\]\s*)?(nuevo )?plan( de tratamiento)?$/i

export type CandidatoPresupuesto = { pacienteId: string; nombre: string; apellido: string; email: string; presupuestos: { id: string; titulo: string; total: number; etapa: 1 | 2; dias: number }[] }

export async function candidatosPresupuesto(ahora = Date.now()): Promise<CandidatoPresupuesto[]> {
  const ultima = REGLAS_PRESUPUESTO.etapas[REGLAS_PRESUPUESTO.etapas.length - 1].hasta
  const { data: pres, error } = await supabaseAdmin.from('presupuestos')
    .select('id, paciente_id, nombre_tratamiento, created_at, aprobado, id_dentalink')
    .or('aprobado.is.null,aprobado.eq.false').is('id_dentalink', null)
    .gte('created_at', new Date(ahora - (ultima + 1) * DIA).toISOString())
    .lte('created_at', new Date(ahora - REGLAS_PRESUPUESTO.etapas[0].desde * DIA).toISOString())
  if (error) throw error
  const enEtapa = (pres || []).map((p: any) => {
    const dias = Math.floor((ahora - new Date(p.created_at).getTime()) / DIA)
    const e = REGLAS_PRESUPUESTO.etapas.find(x => dias >= x.desde && dias <= x.hasta)
    return e ? { ...p, dias, etapa: e.etapa } : null
  }).filter(Boolean) as any[]
  if (!enEtapa.length) return []

  const ids = enEtapa.map(p => p.id)
  const pacIds = Array.from(new Set(enEtapa.map(p => p.paciente_id)))
  const [{ data: items }, { data: pacs }, { data: futuras }, { data: aprobados }, { data: previos }] = await Promise.all([
    supabaseAdmin.from('presupuesto_items').select('presupuesto_id, nombre_prestacion, precio_pactado, cantidad, estado, progreso, abonado').in('presupuesto_id', ids),
    supabaseAdmin.from('pacientes').select('id, nombre, apellido, email, activo, no_recibir_avisos').in('id', pacIds),
    supabaseAdmin.from('citas').select('paciente_id, estado').in('paciente_id', pacIds).gte('inicio', new Date(ahora).toISOString()),
    supabaseAdmin.from('presupuestos').select('paciente_id, created_at').in('paciente_id', pacIds).eq('aprobado', true),
    supabaseAdmin.from('correos_enviados').select('paciente_id, referencia_id, creado_en').eq('tipo', 'presupuesto_recordatorio').eq('estado', 'enviado').in('paciente_id', pacIds),
  ])
  const porPres = new Map<string, any[]>()
  for (const i of (items || []) as any[]) { const l = porPres.get(i.presupuesto_id) || []; l.push(i); porPres.set(i.presupuesto_id, l) }
  const conHora = new Set((futuras || []).filter((c: any) => !/(cancel|asiste|anulad|reprogram|cambio)/i.test(String(c.estado || ''))).map((c: any) => c.paciente_id))
  const yaAvisado = new Set((previos || []).map((r: any) => String(r.referencia_id)))
  const avisoReciente = new Set((previos || []).filter((r: any) => ahora - new Date(r.creado_en).getTime() < REGLAS_PRESUPUESTO.diasEntreAvisos * DIA).map((r: any) => r.paciente_id))
  const pacientes = new Map((pacs || []).map((p: any) => [p.id, p]))

  const out = new Map<string, CandidatoPresupuesto>()
  for (const p of enEtapa) {
    const pac: any = pacientes.get(p.paciente_id)
    if (!pac || pac.activo === false || pac.no_recibir_avisos || !emailValido(pac.email)) continue
    if (conHora.has(p.paciente_id) || avisoReciente.has(p.paciente_id)) continue
    if (yaAvisado.has(`${p.id}:${p.etapa}`)) continue
    // Ya comenzó otro tratamiento después de este presupuesto
    if ((aprobados || []).some((a: any) => a.paciente_id === p.paciente_id && a.created_at > p.created_at)) continue
    const its = (porPres.get(p.id) || []).filter(i => String(i.estado || '').toLowerCase() !== 'cancelada')
    if (its.some(i => String(i.estado || '').toLowerCase() === 'realizado' || Number(i.progreso) > 0 || Number(i.abonado) > 0)) continue
    const total = its.reduce((a, i) => a + Number(i.precio_pactado || 0) * Number(i.cantidad || 1), 0)
    if (total < REGLAS_PRESUPUESTO.montoMinimo) continue
    const nombres = Array.from(new Set(its.map(i => String(i.nombre_prestacion || '').split(' | ')[0].trim()).filter(Boolean)))
    const nt = String(p.nombre_tratamiento || '').trim()
    const titulo = nt && !GENERICO.test(nt) ? nt : (nombres.slice(0, 2).join(', ') + (nombres.length > 2 ? ` y ${nombres.length - 2} más` : '')) || 'Plan de tratamiento'
    const c: CandidatoPresupuesto = out.get(p.paciente_id) || { pacienteId: p.paciente_id, nombre: pac.nombre, apellido: pac.apellido, email: String(pac.email).trim(), presupuestos: [] }
    c.presupuestos.push({ id: p.id, titulo, total, etapa: p.etapa, dias: p.dias })
    out.set(p.paciente_id, c)
  }
  return Array.from(out.values())
}

export async function enviarRecordatoriosPresupuesto(opciones: { max?: number; pausaMs?: number } = {}) {
  const max = opciones.max ?? 30
  const pausaMs = opciones.pausaMs ?? 6000
  const candidatos = await candidatosPresupuesto()
  const resumen = { candidatos: candidatos.length, enviados: 0, omitidosPrueba: 0, errores: 0, pendientes: 0 }
  let intentos = 0
  for (const c of candidatos) {
    if (!destinoPermitido(c.email)) { resumen.omitidosPrueba++; continue }
    if (intentos >= max) { resumen.pendientes++; continue }
    if (intentos > 0) await new Promise(r => setTimeout(r, pausaMs))
    intentos++
    const n = String(c.nombre || '').trim().split(/\s+/)[0] || ''
    const nombre = n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : 'paciente'
    const etapa = c.presupuestos.some(p => p.etapa === 2) ? 2 : 1
    const { asunto, html, texto } = plantillaRecordatorioPresupuesto(nombre, c.presupuestos, etapa)
    try {
      await enviarCorreo({ para: c.email, asunto, html, texto })
      resumen.enviados++
      for (const p of c.presupuestos) await registrarCorreo({ tipo: 'presupuesto_recordatorio', paciente_id: c.pacienteId, para: c.email, asunto, estado: 'enviado', referencia_id: `${p.id}:${p.etapa}` })
    } catch (e: any) {
      resumen.errores++
      await registrarCorreo({ tipo: 'presupuesto_recordatorio', paciente_id: c.pacienteId, para: c.email, asunto, estado: 'error', error: String(e?.message || e).slice(0, 500), referencia_id: c.presupuestos.map(p => `${p.id}:${p.etapa}`).join(',') })
    }
  }
  return resumen
}
