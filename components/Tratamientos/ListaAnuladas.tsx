'use client'
// Prestaciones anuladas de un plan: quedan a la vista con el motivo y quién las anuló, sin sumar en los totales.
import { useEffect, useState } from 'react'
import { Ban, ChevronDown } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const pesos = (n: any) => `$${Math.round(Number(n || 0)).toLocaleString('es-CL')}`
const fecha = (f: any) => new Date(f).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })

export default function ListaAnuladas({ presupuestoId, version, verDinero }: { presupuestoId: string; version: number; verDinero: boolean }) {
  const [filas, setFilas] = useState<any[]>([])
  const [abierta, setAbierta] = useState(false)

  useEffect(() => {
    let vigente = true
    supabase.from('prestaciones_anuladas')
      .select('id, creado_en, prestacion, prestacion_nueva, diente_id, precio, avance, tipo, motivo, monto_movido, monto_aplicado, abono_sin_pago, anulada_por_nombre')
      .eq('presupuesto_id', presupuestoId).order('creado_en', { ascending: false })
      .then(({ data }) => { if (vigente) setFilas(data || []) })
    return () => { vigente = false }
  }, [presupuestoId, version])

  if (!filas.length) return null

  return (
    <section className="bg-white border border-slate-200 shadow-sm rounded-[1.25rem] sm:rounded-3xl overflow-hidden ocultar-en-impresion mt-4 text-left">
      <button type="button" onClick={() => setAbierta(a => !a)} aria-expanded={abierta} className="w-full flex items-center justify-between gap-3 px-5 sm:px-8 py-4 hover:bg-slate-50 transition-colors">
        <span className="flex items-center gap-2.5 text-sm font-bold text-slate-600"><Ban size={16} className="text-slate-400" /> Anuladas ({filas.length})</span>
        <ChevronDown size={18} className={`text-slate-400 transition-transform ${abierta ? 'rotate-180' : ''}`} />
      </button>
      {abierta && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {filas.map(f => {
            const quedo = Number(f.monto_movido) - Number(f.monto_aplicado)
            const plata = [
              Number(f.monto_aplicado) > 0 && `${pesos(f.monto_aplicado)} pasaron a "${f.prestacion_nueva}"`,
              quedo > 0 && `${pesos(quedo)} quedaron como saldo a favor`,
              Number(f.abono_sin_pago) > 0 && `tenía ${pesos(f.abono_sin_pago)} abonados sin pago en la app`,
            ].filter(Boolean).join(' · ')
            return (
              <li key={f.id} className="px-5 sm:px-8 py-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm font-bold text-slate-500"><span className="line-through">{f.prestacion}</span>{f.diente_id ? ` · pieza ${f.diente_id}` : ''}{Number(f.avance) > 0 ? ` · estaba al ${f.avance}%` : ''}</p>
                  {f.tipo === 'cambio' && f.prestacion_nueva && <p className="text-xs font-semibold text-[#047C91] mt-0.5">Cambiada por {f.prestacion_nueva}</p>}
                  {f.motivo && <p className="text-xs font-medium text-slate-600 mt-0.5">{f.motivo}</p>}
                  {verDinero && plata && <p className="text-xs font-medium text-slate-600 mt-0.5 first-letter:uppercase">{plata}</p>}
                </div>
                <div className="text-right text-xs font-semibold text-slate-500 shrink-0">
                  {verDinero && <p className="line-through">{pesos(f.precio)}</p>}
                  <p>{fecha(f.creado_en)}</p>
                  {f.anulada_por_nombre && <p>{f.anulada_por_nombre}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
