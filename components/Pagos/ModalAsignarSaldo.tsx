'use client'
// Asigna el saldo a favor del paciente a prestaciones de sus tratamientos aprobados,
// aunque todavía no se hayan realizado. Queda como pago con medio "Saldo a Favor" en cada prestación.
// El doctor que la realice la cobra en su liquidación cuando esté pagada y realizada.
import { useEffect, useMemo, useState } from 'react'
import { Loader2, Wallet, X, CheckCircle2 } from 'lucide-react'

export type PendienteSaldo = {
  id: string
  nombreDisplay: string
  diente_id?: number | null
  deuda: number
  precio_pactado: number
  abonado: number
  estado?: string | null
  progreso?: number | null
  doctor: string
  presupuesto_id: string
  presupuestoNombre: string
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`
const realizada = (i: PendienteSaldo) => String(i.estado || '').toLowerCase() === 'realizado' || Number(i.progreso || 0) > 0

export default function ModalAsignarSaldo({ abierto, saldo, items, cargando, onClose, onConfirmar }: {
  abierto: boolean
  saldo: number
  items: PendienteSaldo[]
  cargando: boolean
  onClose: () => void
  onConfirmar: (asignaciones: { item: PendienteSaldo; monto: number }[]) => void
}) {
  const [montos, setMontos] = useState<Record<string, number>>({})
  useEffect(() => { if (abierto) setMontos({}) }, [abierto])

  // Primero las ya iniciadas/realizadas (son deuda exigible), luego el resto, por tratamiento
  const ordenados = useMemo(() => [...items].sort((a, b) =>
    Number(realizada(b)) - Number(realizada(a)) || a.presupuestoNombre.localeCompare(b.presupuestoNombre)), [items])
  const grupos = useMemo(() => {
    const m = new Map<string, { nombre: string; items: PendienteSaldo[] }>()
    for (const i of ordenados) {
      const g = m.get(i.presupuesto_id) || { nombre: i.presupuestoNombre, items: [] }
      g.items.push(i); m.set(i.presupuesto_id, g)
    }
    return [...m.values()]
  }, [ordenados])

  const total = Object.values(montos).reduce((a, b) => a + b, 0)
  const queda = saldo - total

  const fijar = (i: PendienteSaldo, valor: number) => setMontos(prev => {
    const otros = Object.entries(prev).filter(([k]) => k !== i.id).reduce((a, [, v]) => a + v, 0)
    const v = Math.max(0, Math.min(Math.round(valor) || 0, i.deuda, saldo - otros))
    const n = { ...prev }
    if (v > 0) n[i.id] = v; else delete n[i.id]
    return n
  })
  const alternar = (i: PendienteSaldo) => montos[i.id] ? fijar(i, 0) : fijar(i, i.deuda)
  const repartir = () => {
    let resto = saldo; const n: Record<string, number> = {}
    for (const i of ordenados) { if (resto <= 0) break; const v = Math.min(i.deuda, resto); n[i.id] = v; resto -= v }
    setMontos(n)
  }

  if (!abierto) return null
  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-5 sm:p-6 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-emerald-50 text-emerald-600 p-3 rounded-2xl"><Wallet size={20} /></div>
            <div>
              <h3 className="font-black text-slate-800 uppercase text-sm tracking-wide">Asignar saldo a favor</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">Elige a qué prestaciones va la plata. Pueden ser prestaciones que aún no se realizan.</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {items.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-10">El paciente no tiene prestaciones pendientes de pago en tratamientos aprobados.</p>
          ) : (
            <>
              <button onClick={repartir} className="w-full sm:w-auto text-[10px] font-black uppercase tracking-widest px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
                Repartir en orden
              </button>
              {grupos.map(g => (
                <div key={g.nombre + g.items[0].presupuesto_id}>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">{g.nombre}</p>
                  <div className="space-y-2">
                    {g.items.map(i => {
                      const sel = !!montos[i.id]
                      return (
                        <div key={i.id} className={`flex flex-wrap sm:flex-nowrap items-center gap-3 p-3 rounded-2xl border transition-colors ${sel ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'}`}>
                          <input type="checkbox" checked={sel} onChange={() => alternar(i)} className="w-5 h-5 accent-emerald-600 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-[12px] font-bold text-slate-700 leading-tight [overflow-wrap:anywhere]">
                              {i.nombreDisplay}{i.diente_id ? <span className="text-slate-400 font-semibold"> · Pza {i.diente_id}</span> : null}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {realizada(i) ? <span className="text-blue-600 font-bold">Iniciada/realizada</span> : 'Por realizar'} · {i.doctor} · Falta {pesos(i.deuda)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 w-full sm:w-36 shrink-0">
                            <span className="text-slate-400 text-sm font-bold">$</span>
                            <input type="number" inputMode="numeric" min={0} value={montos[i.id] || ''} placeholder="0"
                              onChange={e => fijar(i, Number(e.target.value))}
                              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-right outline-none focus:border-emerald-400" />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="p-4 sm:p-6 border-t border-slate-100 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div><p className="text-[9px] font-black uppercase text-slate-400">Saldo</p><p className="font-black text-slate-700">{pesos(saldo)}</p></div>
            <div><p className="text-[9px] font-black uppercase text-slate-400">A asignar</p><p className="font-black text-emerald-600">{pesos(total)}</p></div>
            <div><p className="text-[9px] font-black uppercase text-slate-400">Queda a favor</p><p className="font-black text-slate-700">{pesos(queda)}</p></div>
          </div>
          <button disabled={cargando || total <= 0 || queda < 0}
            onClick={() => onConfirmar(ordenados.filter(i => montos[i.id] > 0).map(i => ({ item: i, monto: montos[i.id] })))}
            className="w-full bg-emerald-600 text-white py-3.5 rounded-2xl text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-emerald-700 disabled:opacity-40">
            {cargando ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Asignar {pesos(total)}
          </button>
        </div>
      </div>
    </div>
  )
}
