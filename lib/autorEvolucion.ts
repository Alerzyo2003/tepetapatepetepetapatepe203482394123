// Quién escribió una evolución: un doctor, o alguien de administración / recepción / asistente.
// Se usa en la pestaña Evoluciones y en el Historial de la ficha para que se distingan a simple vista.
//
// Datos que pueden venir en una evolución:
// - creado_por: usuario que la guardó (perfiles.id)
// - especialista_id: profesionales.id del doctor
// - profesional_id: user_id del doctor (las guardadas desde el presupuesto)
// - "[REGISTRADO POR: Nombre]" al inicio del texto (registros antiguos de usuarios sin perfil de doctor)
// - observaciones "… | Profesional: Nombre" (importadas de Dentalink)

export type TipoAutor = 'doctor' | 'administracion' | 'recepcion' | 'asistente' | 'sistema'

export interface AutorEvolucion {
  tipo: TipoAutor
  etiqueta: string          // "Doctor(a)", "Administración", …
  nombre: string            // quién la escribió
  aNombreDe: string | null  // doctor a cuyo nombre quedó (cuando la escribió administración/recepción)
  importada: boolean        // viene de Dentalink
}

export interface DatosAutores {
  profsPorId: Record<string, { nombre: string; apellido: string }>
  profsPorUser: Record<string, { nombre: string; apellido: string }>
  perfilesPorId: Record<string, { nombre_completo: string | null; rol: string | null }>
}

export const ESTILO_AUTOR: Record<TipoAutor, { etiqueta: string; chip: string; borde: string; icono: string; fondoIcono: string }> = {
  doctor:         { etiqueta: 'Doctor(a)',      chip: 'bg-blue-100 text-blue-700 border-blue-200',       borde: 'bg-blue-600',    icono: 'text-blue-600',    fondoIcono: 'bg-blue-50' },
  administracion: { etiqueta: 'Administración', chip: 'bg-amber-100 text-amber-800 border-amber-200',    borde: 'bg-amber-500',   icono: 'text-amber-600',   fondoIcono: 'bg-amber-50' },
  recepcion:      { etiqueta: 'Recepción',      chip: 'bg-violet-100 text-violet-700 border-violet-200', borde: 'bg-violet-500',  icono: 'text-violet-600',  fondoIcono: 'bg-violet-50' },
  asistente:      { etiqueta: 'Asistente',      chip: 'bg-cyan-100 text-cyan-800 border-cyan-200',       borde: 'bg-cyan-500',    icono: 'text-cyan-600',    fondoIcono: 'bg-cyan-50' },
  sistema:        { etiqueta: 'Sistema',        chip: 'bg-slate-100 text-slate-600 border-slate-200',    borde: 'bg-slate-400',   icono: 'text-slate-500',   fondoIcono: 'bg-slate-100' },
}

const TIPO_POR_ROL: Record<string, TipoAutor> = { ADMIN: 'administracion', RECEPCIONISTA: 'recepcion', ASISTENTE: 'asistente', DENTISTA: 'doctor' }
const RE_REGISTRADO = /\[REGISTRADO POR: (.*?)\]/
const RE_DENTALINK = /Profesional:\s*([^|]+?)\s*$/

const nombreDr = (p?: { nombre: string; apellido: string } | null) =>
  p ? `${p.nombre || ''} ${p.apellido || ''}`.replace(/\s+/g, ' ').trim() : null

export async function cargarDatosAutores(supabase: any): Promise<DatosAutores> {
  const [{ data: profs }, { data: perfiles }] = await Promise.all([
    supabase.from('profesionales').select('id, user_id, nombre, apellido'),
    supabase.from('perfiles').select('id, nombre_completo, rol'),
  ])
  return {
    profsPorId: Object.fromEntries((profs || []).map((p: any) => [p.id, p])),
    profsPorUser: Object.fromEntries((profs || []).filter((p: any) => p.user_id).map((p: any) => [p.user_id, p])),
    perfilesPorId: Object.fromEntries((perfiles || []).map((p: any) => [p.id, p])),
  }
}

export function autorEvolucion(ev: any, d: DatosAutores): AutorEvolucion {
  const doctor = nombreDr(d.profsPorId[ev.especialista_id]) || nombreDr(d.profsPorUser[ev.profesional_id]) || nombreDr(d.profsPorUser[ev.dentista_id])
  const creadorEsDoctor = !!(ev.creado_por && d.profsPorUser[ev.creado_por])
  const perfil = ev.creado_por ? d.perfilesPorId[ev.creado_por] : null
  const tipoRol = perfil?.rol ? TIPO_POR_ROL[perfil.rol] : undefined
  const armar = (tipo: TipoAutor, nombre: string, aNombreDe: string | null = null, importada = false): AutorEvolucion =>
    ({ tipo, etiqueta: ESTILO_AUTOR[tipo].etiqueta, nombre, aNombreDe, importada })

  // 1. La guardó alguien que no es doctor (administración, recepción, asistente)
  if (ev.creado_por && !creadorEsDoctor && tipoRol && tipoRol !== 'doctor') {
    const nombre = perfil?.nombre_completo?.trim() || 'Usuario'
    return armar(tipoRol, nombre, doctor && doctor !== nombre ? doctor : null)
  }
  // 2. Registro antiguo con la marca "[REGISTRADO POR: …]"
  const marca = String(ev.descripcion_procedimiento || '').match(RE_REGISTRADO)
  if (marca && !doctor) return armar(tipoRol && tipoRol !== 'doctor' ? tipoRol : 'administracion', marca[1].trim())
  // 3. Doctor
  if (creadorEsDoctor) return armar('doctor', nombreDr(d.profsPorUser[ev.creado_por])!)
  if (doctor) return armar('doctor', doctor)
  // 4. Importada de Dentalink: el doctor viene en las observaciones
  const dl = String(ev.observaciones || '').match(RE_DENTALINK)
  if (dl) return armar('doctor', dl[1].replace(/\s+/g, ' ').trim(), null, true)
  return armar('sistema', 'Sistema')
}

// Quita la marca "[REGISTRADO POR: …]" del texto (el autor ya se muestra aparte)
export const sinMarcaRegistrado = (html: string | null | undefined) =>
  String(html || '')
    .replace(/<p><strong>\[REGISTRADO POR: .*?\]<\/strong><\/p>(<br\/?>)?/, '')
    .replace(/^\[REGISTRADO POR: .*?\]\n\n/, '')
