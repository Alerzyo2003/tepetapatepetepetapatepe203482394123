// Convenios que pagan sus tratamientos en cuotas (ej: sindicatos de buses, máximo 6 cuotas).
// A los pacientes de estos convenios cada cuota entra a la liquidación del doctor en el mes en que se paga,
// sin esperar a que el tratamiento esté pagado al 100%.
import { supabase } from '@/lib/supabase'

export const normConvenio = (s?: string | null) => (s || '').trim().toLowerCase()

// Nombres (normalizados) de los convenios marcados "pago en cuotas". Los pacientes guardan el convenio en `prevision`.
export async function conveniosEnCuotas(): Promise<Set<string>> {
  const { data } = await supabase.from('convenios').select('nombre_convenio').eq('pago_en_cuotas', true)
  return new Set((data || []).map((c: any) => normConvenio(c.nombre_convenio)))
}

export const esConvenioEnCuotas = (prevision: string | null | undefined, set: Set<string>) =>
  !!prevision && set.has(normConvenio(prevision))

// Convenios con pólizas (ej: Dental Assist): a sus pacientes se les piden estos tres datos.
export type DatosServicio = { poliza: string; tipo_urgencia: string; id_servicio: string }
export const SIN_SERVICIO: DatosServicio = { poliza: '', tipo_urgencia: '', id_servicio: '' }

export async function polizasDelConvenio(prevision?: string | null): Promise<string[]> {
  const n = normConvenio(prevision)
  if (!n || n === 'sin convenio') return []
  const { data, error } = await supabase.from('convenios').select('nombre_convenio, polizas')
  if (error) throw error
  return data?.find((c: any) => normConvenio(c.nombre_convenio) === n)?.polizas || []
}

// Lo que se guarda en el paciente: si su convenio no tiene pólizas, los tres datos quedan vacíos.
export async function servicioParaGuardar(prevision: string | null | undefined, d: Partial<DatosServicio>) {
  const pide = (await polizasDelConvenio(prevision)).length > 0
  const v = (t?: string | null) => (pide && t?.trim()) || null
  return { poliza: v(d.poliza), tipo_urgencia: v(d.tipo_urgencia), id_servicio: v(d.id_servicio) }
}
