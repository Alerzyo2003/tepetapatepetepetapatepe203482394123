'use client'
// Lista para elegir a qué prestaciones va un abono (aunque todavía no se hayan realizado).
// Lo que no se asigna queda como saldo a favor.
import { useMemo } from 'react'

export type PendientePago = {
  id: string
  nombreDisplay: string
  diente_id?: number | null
  deuda: number
  precio_pactado: number
  estado?: string | null
  progreso?: number | null
  doctor: string
  profesional_id?: string | null
  presupuesto_id: string
  presupuestoNombre: string
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`
const iniciada = (i: PendientePago) => String(i.estado || '').toLowerCase() === 'realizado' || Number(i.progreso || 0) > 0
// Primero las ya iniciadas/realizadas, después el resto, agrupadas por tratamiento
export const ordenarPendientes = (items: PendientePago[]) => [...items].sort((a, b) =>
  Number(iniciada(b)) - Number(iniciada(a)) || a.presupuestoNombre.localeCompare(b.presupuestoNombre))

export default function AsignarPrestaciones({ items, total, montos, onChange }: {
  items: PendientePago[]
  total: number                       // dinero que entra
  montos: Record<string, number>      // item_id → monto asignado
  onChange: (m: Record<string, number>) => void
}) {
  const ordenados = useMemo(() => ordenarPendientes(items), [items])
  const grupos = useMemo(() => {
    const m = new Map<string, { nombre: string; items: PendientePago[] }>()
    for (const i of ordenados) {
      const g = m.get(i.presupuesto_id) || { nombre: i.presupuestoNombre, items: [] }
      g.items.push(i); m.set(i.presupuesto_id, g)
    }
    return [...m.values()]
  }, [ordenados])

  const asignado = Object.values(montos).reduce((a, b) => a + b, 0)
  const queda = Math.max(0, total - asignado)

  const fijar = (i: PendientePago, valor: number) => {
    const otros = Object.entries(montos).filter(([k]) => k !== i.id).reduce((a, [, v]) => a + v, 0)
    const v = Math.max(0, Math.min(Math.round(valor) || 0, i.deuda, total - otros))
    const n = { ...montos }
    if (v > 0) n[i.id] = v; else delete n[i.id]
    onChange(n)
  }
  const repartir = () => {
    let resto = total; const n: Record<string, number> = {}
    for (const i of ordenados) { if (resto <= 0) break; const v = Math.min(i.deuda, resto); n[i.id] = v; resto -= v }
    onChange(n)
  }

  if (!items.length) return null
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest pl-1">¿A qué prestación va? (opcional)</label>
        <div className="flex gap-2">
          {asignado > 0 && <button type="button" onClick={() => onChange({})} className="text-[9px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50">Quitar</button>}
          <button type="button" disabled={!(total > 0)} onClick={repartir} className="text-[9px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40">Repartir en orden</button>
        </div>
      </div>
      {!(total > 0) && <p className="text-[11px] text-slate-400 pl-1">Primero escribe el monto.</p>}
      <div className="space-y-3 max-h-[38vh] overflow-y-auto pr-1">
        {grupos.map(g => (
          <div key={g.items[0].presupuesto_id}>
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1.5 pl-1">{g.nombre}</p>
            <div className="space-y-1.5">
              {g.items.map(i => {
                const sel = !!montos[i.id]
                return (
                  <div key={i.id} className={`flex items-center gap-2.5 p-2.5 rounded-2xl border transition-colors ${sel ? 'border-emerald-300 bg-emerald-50/60' : 'border-slate-200 bg-white'}`}>
                    <input type="checkbox" checked={sel} disabled={!(total > 0)} onChange={() => sel ? fijar(i, 0) : fijar(i, i.deuda)} className="w-5 h-5 accent-emerald-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-bold text-slate-700 leading-tight [overflow-wrap:anywhere]">
                        {i.nombreDisplay}{i.diente_id ? <span className="text-slate-400 font-semibold"> · Pza {i.diente_id}</span> : null}
                      </p>
                      <p className="text-[9px] text-slate-400 mt-0.5">{iniciada(i) ? <span className="text-blue-600 font-bold">Iniciada</span> : 'Por realizar'} · Falta {pesos(i.deuda)}</p>
                    </div>
                    <input type="number" inputMode="numeric" min={0} value={montos[i.id] || ''} placeholder="$0" disabled={!(total > 0)}
                      onChange={e => fijar(i, Number(e.target.value))}
                      className="w-24 shrink-0 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-right outline-none focus:border-emerald-400 disabled:bg-slate-50" />
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {total > 0 && (
        <div className="grid grid-cols-2 gap-2 text-center bg-slate-50 rounded-2xl p-3">
          <div><p className="text-[9px] font-black uppercase text-slate-400">A prestaciones</p><p className="font-black text-emerald-600">{pesos(asignado)}</p></div>
          <div><p className="text-[9px] font-black uppercase text-slate-400">Queda a favor</p><p className="font-black text-slate-700">{pesos(queda)}</p></div>
        </div>
      )}
    </div>
  )
}
