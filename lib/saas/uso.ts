// Cuánto usa hoy la clínica (navegador). Son conteos: no traen filas. RLS los limita a la clínica de la sesión.
import { supabase } from '@/lib/supabase'
import type { Recurso } from '@/config/plans'

export async function contarUso(): Promise<Record<Recurso, number>> {
  const [p, s] = await Promise.all([
    supabase.from('profesionales').select('id', { count: 'exact', head: true }).eq('activo', true),
    supabase.from('sucursales').select('id', { count: 'exact', head: true }).eq('activa', true),
  ])
  if (p.error || s.error) throw new Error('No se pudo revisar el uso del plan')
  return { profesionales: p.count || 0, sucursales: s.count || 0 }
}
