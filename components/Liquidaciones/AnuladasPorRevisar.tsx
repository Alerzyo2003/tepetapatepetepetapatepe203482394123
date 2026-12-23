'use client'
// Prestaciones anuladas cuando el doctor ya las había cobrado. No se descuenta nada solo: administración decide y la marca como revisada.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'

const pesos = (n: any) => `$${Math.round(Number(n || 0)).toLocaleString('es-CL')}`
const fecha = (f: any) => new Date(f).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })

export default function AnuladasPorRevisar() {
  const [filas, setFilas] = useState<any[]>([])
  const [verRevisadas, setVerRevisadas] = useState(false)
  const [notas, setNotas] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('anuladas_por_revisar', { p_revisadas: true })
    if (error) console.error('anuladas_por_revisar', error)
    setFilas(data || [])
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const revisar = async (f: any) => {
    setGuardando(f.id)
    const { error } = await supabase.rpc('revisar_anulada', { p_id: f.id, p_nota: notas[f.id]?.trim() || null })
    setGuardando(null)
    if (error) return toast.error('No se pudo guardar', { description: error.message })
    toast.success('Marcada como revisada')
    cargar()
  }

  const pendientes = filas.filter(f => !f.revisada)
  const revisadas = filas.filter(f => f.revisada)
  if (!filas.length) return null
  const lista = verRevisadas ? filas : pendientes

  return (
    <section className={`rounded-3xl border shadow-sm text-left overflow-hidden bg-white ${pendientes.length ? 'border-amber-200' : 'border-slate-100'}`}>
      <div className={`flex flex-wrap items-center justify-between gap-3 px-5 md:px-8 py-4 ${pendientes.length ? 'bg-amber-50' : 'bg-slate-50'}`}>
        <div className="flex items-start gap-3">
          <AlertTriangle size={18} className={`mt-0.5 shrink-0 ${pendientes.length ? 'text-amber-600' : 'text-slate-400'}`} />
          <div>
            <h2 className="text-sm font-bold text-[#071B39]">Anuladas después de pagarle al doctor{pendientes.length ? ` (${pendientes.length} por revisar)` : ''}</h2>
            <p className="text-xs font-medium text-slate-600 mt-0.5">No se descontó nada. Decide si lo dejas así o lo conversas con el doctor.</p>
          </div>
        </div>
        {revisadas.length > 0 && (
          <button type="button" onClick={() => setVerRevisadas(v => !v)} className="text-xs font-bold text-[#047C91] hover:underline">
            {verRevisadas ? 'Ocultar revisadas' : `Ver revisadas (${revisadas.length})`}
          </button>
        )}
      </div>
      {lista.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {lista.map(f => (
            <li key={f.id} className="px-5 md:px-8 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1 basis-72">
                <p className="text-sm font-bold text-[#071B39] capitalize">{String(f.doctor || 'Sin doctor').toLowerCase()} <span className="normal-case">cobró {pesos(f.honorario)}{f.liquidada_en ? ` el ${fecha(f.liquidada_en)}` : ''}</span></p>
                <p className="text-xs font-medium text-slate-600 mt-0.5">
                  {f.presupuesto_id
                    ? <Link href={`/pacientes/${f.paciente_id}/tratamientos/${f.presupuesto_id}`} className="font-bold text-[#047C91] hover:underline">{f.prestacion}{f.diente_id ? `, pieza ${f.diente_id}` : ''}</Link>
                    : <b>{f.prestacion}</b>} de {pesos(f.precio)} · {f.paciente}
                </p>
                <p className="text-xs font-medium text-slate-500 mt-0.5">{f.motivo}{f.prestacion_nueva && f.tipo === 'cambio' ? `, ahora "${f.prestacion_nueva}" (también entra en su liquidación)` : ''}. Anulada el {fecha(f.creado_en)}{f.anulada_por_nombre ? ` por ${f.anulada_por_nombre}` : ''}.</p>
                {f.revisada && <p className="text-xs font-semibold text-emerald-700 mt-1">Revisada el {fecha(f.revisada_en)} por {f.revisada_por_nombre}{f.revision_nota ? `: ${f.revision_nota}` : ''}</p>}
              </div>
              {!f.revisada && (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <input value={notas[f.id] || ''} onChange={e => setNotas(n => ({ ...n, [f.id]: e.target.value }))} placeholder="Qué se decidió (opcional)" aria-label="Qué se decidió"
                    className="flex-1 sm:w-56 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#0596AF]" />
                  <button type="button" onClick={() => revisar(f)} disabled={guardando === f.id} className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#071B39] hover:bg-[#12294F] disabled:opacity-60">
                    {guardando === f.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Revisada
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
