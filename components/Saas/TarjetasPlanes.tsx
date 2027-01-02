'use client'
import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { PLANES, PLANES_PAGADOS, precioVisible, type PlanPagado, type Recurso } from '@/config/plans'
import { impedimentosParaPlan } from '@/lib/saas/limites'
import type { Clinica } from '@/lib/saas/suscripcion'
import { elegirPlan } from './pagos'

// Las tres tarjetas comparativas: ventana de planes y página de facturación
export default function TarjetasPlanes({ clinica, sugerido, uso, puedeElegir, onCambio }: {
  clinica: Clinica
  sugerido?: PlanPagado | null
  uso?: Record<Recurso, number> | null          // para avisar antes si un plan más chico no alcanza
  puedeElegir: boolean
  onCambio?: () => void
}) {
  const [eligiendo, setEligiendo] = useState<PlanPagado | null>(null)
  const pagando = clinica.subscription_status === 'active' || clinica.subscription_status === 'past_due'
  const permanente = clinica.subscription_status === 'lifetime'
  const orden = (p: string) => PLANES_PAGADOS.indexOf(p as PlanPagado)

  const elegir = async (p: PlanPagado) => {
    setEligiendo(p)
    if (await elegirPlan(p)) onCambio?.()
    setEligiendo(null)
  }

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {PLANES_PAGADOS.map(id => {
        const plan = PLANES[id], actual = (pagando || permanente) && clinica.plan_id === id, precio = precioVisible(id)
        const destacar = sugerido ? sugerido === id : id === 'pro'
        const impide = uso ? impedimentosParaPlan(id, uso) : []
        const texto = !pagando ? 'Elegir este plan' : orden(id) > orden(clinica.plan_id) ? `Subir a ${plan.nombre}` : `Bajar a ${plan.nombre}`
        return (
          <section key={id} className={`flex flex-col rounded-2xl border p-5 ${actual ? 'border-[#0596AF] bg-[#E6F6F9]/50' : destacar ? 'border-[#FCB62C] shadow-lg shadow-[#FCB62C]/15' : 'border-[#E3E8EF]'}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-[#071B39]">{plan.nombre}</h3>
              {actual ? <span className="rounded-full bg-[#0596AF] px-2.5 py-1 text-[11px] font-bold text-white">Tu plan</span>
                : destacar && <span className="rounded-full bg-[#FCB62C]/20 px-2.5 py-1 text-[11px] font-bold text-[#7A5200]">Recomendado</span>}
            </div>
            <p className="mt-1 text-[13px] text-slate-500">{plan.descripcion}</p>
            {precio && <p className="mt-3 text-xl font-extrabold text-[#071B39]">{precio}</p>}
            <ul className="mt-4 mb-5 flex-1 space-y-2 text-sm text-slate-600">
              {plan.puntos.map(p => <li key={p} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-[#66932D]" />{p}</li>)}
            </ul>
            {!actual && impide.length > 0 && <p className="mb-3 text-xs font-medium text-amber-700">{impide.join(' ')}</p>}
            {puedeElegir && !permanente && !actual && (
              <button type="button" disabled={!!eligiendo || impide.length > 0} onClick={() => elegir(id)}
                className={`flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${destacar ? 'bg-[#FCB62C] text-[#071B39] hover:bg-[#F2A817]' : 'bg-[#071B39] text-white hover:bg-[#0B2448]'}`}>
                {eligiendo === id && <Loader2 size={16} className="animate-spin" />}{texto}
              </button>
            )}
          </section>
        )
      })}
    </div>
  )
}
