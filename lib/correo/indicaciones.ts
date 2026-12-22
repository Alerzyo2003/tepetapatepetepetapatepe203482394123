// Indicaciones después de la atención (servidor). Se mandan el mismo día a los pacientes con correo a los que se les
// evolucionó una cirugía/extracción, endodoncia, instalación de ortodoncia, blanqueamiento, tratamiento de encías o prótesis.
// Un solo correo por paciente y día (con todas las secciones que correspondan); nunca se repite lo ya enviado.
import { supabaseAdmin } from '@/lib/admin'
import { destinoPermitido, emailValido, enviarCorreo } from './enviar'
import { plantillaIndicaciones, type CategoriaIndicaciones } from './plantillas'
import { registrarCorreo } from './citas'

export const indicacionesActivas = () => process.env.CORREOS_INDICACIONES === '1'

const norm = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

// Reglas por tipo de atención (sobre el nombre de la prestación, sin tildes y en mayúsculas)
const REGLAS: { cat: CategoriaIndicaciones; si: RegExp; no?: RegExp; soloTerminada?: boolean }[] = [
  { cat: 'cirugia', si: /(EXODONCIA|EXTRACCION|CORONECTOMIA|CIRUGIA|INJERTO|FRENECTOMIA|GINGIVECTOMIA|APICECTOMIA|SENO MAXILAR|ALARGAMIENTO CORONARIO|IMPLANTE TITANIO|INSTALACION DE IMPLANTE|ETAPA QUIRURGICA)/, no: /(CONTROL|INSUMO|EVALUACION|ESTUDIO|PROTESICA|REHABILITACION|RETIRO DE PUNTOS|CONSULTA)/ },
  { cat: 'endodoncia', si: /(ENDODONCIA|RETRATAMIENTO|PULPECTOMIA|PULPOTOMIA|TREPANACION|INTRACONDUCTO)/, no: /(RECONSTRUCCION|TEST|CONTROL|EVALUACION)/ },
  { cat: 'ortodoncia', si: /(INSTALACION.*(ORTODONCIA|BRACKET)|DISYUNTOR|QUAD ?HELIX)/, no: /(CONTROL|RETIRO|REPOSICION|EVALUACION)/ },
  { cat: 'blanqueamiento', si: /BLANQUEAMIENTO/, no: /CUBETA/ },
  { cat: 'periodoncia', si: /(PULIDO RADICULAR|SUBGINGIVAL)/ },
  { cat: 'protesis', si: /PROTESIS/, no: /(REPARACION|REBASADO|ACRILIZADO|ENFILADO|LABORATORIO|CUBETA|PLANO|FIJA|PUENTE|IMPLANTO|HIBRIDA|PROVISORI|CAJA|CONTROL|DESMONTAJE|REFUERZO|BARRA|ARTIFICIO|MONTAJE|AJUSTE)/, soloTerminada: true },
]
const ORDEN: CategoriaIndicaciones[] = ['cirugia', 'endodoncia', 'ortodoncia', 'protesis', 'periodoncia', 'blanqueamiento']

export function categoriasDe(nombre: string, terminada: boolean): CategoriaIndicaciones[] {
  const n = norm(nombre)
  return REGLAS.filter(r => r.si.test(n) && !(r.no && r.no.test(n)) && (!r.soloTerminada || terminada)).map(r => r.cat)
}

// Fecha (YYYY-MM-DD) en Chile de un instante
const fechaCL = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

export async function enviarIndicacionesPostAtencion(opciones: { max?: number; pausaMs?: number; horas?: number } = {}) {
  const max = opciones.max ?? 30
  const pausaMs = opciones.pausaMs ?? 6000
  const horas = opciones.horas ?? 26
  const ahora = Date.now()
  const desde = ahora - horas * 3600000
  // Prestaciones evolucionadas en las últimas horas (la fecha de la evolución queda en la observación: "EvoFec: <ISO>")
  const dias = Array.from(new Set([new Date(desde), new Date(ahora)].map(d => d.toISOString().slice(0, 10))))
  const { data, error } = await supabaseAdmin.from('presupuesto_items')
    .select('id, nombre_prestacion, observacion, estado, progreso, diente_id, presupuestos!inner(paciente_id)')
    .or(dias.map(d => `observacion.ilike."*EvoFec: ${d}*"`).join(','))
    .limit(2000)
  if (error) throw error

  type Grupo = { pacienteId: string; fecha: string; cats: Set<CategoriaIndicaciones>; prestaciones: string[] }
  const grupos = new Map<string, Grupo>()
  for (const it of (data || []) as any[]) {
    const m = String(it.observacion || '').match(/EvoFec: ([0-9T:.\-]+Z?)/)
    const evo = m ? new Date(m[1]) : null
    if (!evo || isNaN(evo.getTime()) || evo.getTime() < desde || evo.getTime() > ahora) continue
    const terminada = String(it.estado || '').toLowerCase() === 'realizado'
    if (!terminada && !(Number(it.progreso) > 0)) continue
    const nombre = String(it.nombre_prestacion || '').split(' | ')[0].trim()
    const cats = categoriasDe(nombre, terminada)
    if (!cats.length) continue
    const pac = Array.isArray(it.presupuestos) ? it.presupuestos[0]?.paciente_id : it.presupuestos?.paciente_id
    if (!pac) continue
    const fecha = fechaCL(evo)
    const k = `${pac}|${fecha}`
    const g: Grupo = grupos.get(k) || { pacienteId: pac, fecha, cats: new Set<CategoriaIndicaciones>(), prestaciones: [] }
    cats.forEach(c => g.cats.add(c))
    const texto = it.diente_id ? `${nombre} (pieza ${it.diente_id})` : nombre
    if (!g.prestaciones.includes(texto)) g.prestaciones.push(texto)
    grupos.set(k, g)
  }

  const resumen = { candidatos: grupos.size, enviados: 0, sinEmail: 0, yaEnviados: 0, omitidosPrueba: 0, errores: 0, pendientes: 0 }
  if (!grupos.size) return resumen
  const pacIds = Array.from(new Set([...grupos.values()].map(g => g.pacienteId)))
  const [{ data: pacs }, { data: previos }] = await Promise.all([
    supabaseAdmin.from('pacientes').select('id, nombre, email, activo, no_recibir_avisos').in('id', pacIds),
    supabaseAdmin.from('correos_enviados').select('paciente_id, referencia_id').eq('tipo', 'indicaciones').eq('estado', 'enviado')
      .in('paciente_id', pacIds).gte('creado_en', new Date(ahora - 3 * 86400000).toISOString()),
  ])
  const pacientes = new Map((pacs || []).map((p: any) => [p.id, p]))
  // Lo ya enviado: "paciente|fecha|categoría" (referencia_id = "fecha|cat1,cat2")
  const enviado = new Set<string>()
  for (const r of (previos || []) as any[]) {
    const [f, cs] = String(r.referencia_id || '').split('|')
    for (const c of (cs || '').split(',')) enviado.add(`${r.paciente_id}|${f}|${c}`)
  }

  let intentos = 0
  for (const g of grupos.values()) {
    const p: any = pacientes.get(g.pacienteId)
    if (!p || p.activo === false || p.no_recibir_avisos) continue
    const cats = ORDEN.filter(c => g.cats.has(c) && !enviado.has(`${g.pacienteId}|${g.fecha}|${c}`))
    if (!cats.length) { resumen.yaEnviados++; continue }
    const email = String(p.email || '').trim()
    if (!emailValido(email)) { resumen.sinEmail++; continue }
    if (!destinoPermitido(email)) { resumen.omitidosPrueba++; continue }
    if (intentos >= max) { resumen.pendientes++; continue }
    if (intentos > 0) await new Promise(r => setTimeout(r, pausaMs))
    intentos++
    const n = String(p.nombre || '').trim().split(/\s+/)[0] || ''
    const nombre = n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : 'paciente'
    const { asunto, html, texto } = plantillaIndicaciones(nombre, cats, g.prestaciones)
    const base = { tipo: 'indicaciones', paciente_id: g.pacienteId, para: email, asunto, referencia_id: `${g.fecha}|${cats.join(',')}` }
    try {
      await enviarCorreo({ para: email, asunto, html, texto })
      resumen.enviados++
      await registrarCorreo({ ...base, estado: 'enviado' })
    } catch (e: any) {
      resumen.errores++
      await registrarCorreo({ ...base, estado: 'error', error: String(e?.message || e).slice(0, 500) })
    }
  }
  return resumen
}
