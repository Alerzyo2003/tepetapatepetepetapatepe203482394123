'use client'
// "Ingresar abono a tratamiento/s": se eligen uno o varios tratamientos, dentro de cada uno las prestaciones,
// y a cada prestación se le abona lo que se quiera (desde $1 hasta lo que le falta), aunque no esté realizada.
import { useEffect, useMemo, useState } from 'react'
import { BotonTuu, esTarjeta } from './CobroTuu'
import { Loader2, X, ClipboardList, ChevronDown, CheckCircle2 } from 'lucide-react'

export type PrestacionPorPagar = {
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
}
export type TratamientoPorPagar = { id: string; nombre: string; detalle?: string; prestaciones: PrestacionPorPagar[] }
export type MedioAbono = { metodo: string; boleta: string; transferencia: string; banco: string; nota: string }

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`
const iniciada = (p: PrestacionPorPagar) => String(p.estado || '').toLowerCase() === 'realizado' || Number(p.progreso || 0) > 0
const input = 'w-full p-3.5 bg-slate-50/80 hover:bg-white border rounded-2xl font-bold text-xs outline-none focus:ring-4 transition-all shadow-sm'

export default function ModalAbonoTratamientos({ abierto, tratamientos, saldoAFavor, bancos, cargando, onClose, onConfirmar, tuu }: {
  abierto: boolean
  tratamientos: TratamientoPorPagar[]
  saldoAFavor: number
  bancos: { nombre: string }[]
  cargando: boolean
  onClose: () => void
  onConfirmar: (abonos: { prestacion: PrestacionPorPagar; monto: number }[], medio: MedioAbono, porTuu?: boolean) => void
  tuu?: boolean
}) {
  const [elegidos, setElegidos] = useState<string[]>([])          // tratamientos abiertos
  const [montos, setMontos] = useState<Record<string, number>>({}) // prestación → monto
  const [medio, setMedio] = useState<MedioAbono>({ metodo: 'Transferencia', boleta: '', transferencia: '', banco: '', nota: '' })
  useEffect(() => {
    if (abierto) { setElegidos(tratamientos.length === 1 ? [tratamientos[0].id] : []); setMontos({}); setMedio({ metodo: 'Transferencia', boleta: '', transferencia: '', banco: '', nota: '' }) }
  }, [abierto]) // eslint-disable-line react-hooks/exhaustive-deps

  const todas = useMemo(() => tratamientos.flatMap(t => t.prestaciones), [tratamientos])
  const total = Object.values(montos).reduce((a, b) => a + b, 0)
  const esSaldo = medio.metodo === 'Saldo a Favor'
  const faltaDato = esSaldo ? total > saldoAFavor
    : !medio.boleta.trim() || (medio.metodo === 'Transferencia' && (!medio.transferencia.trim() || !medio.banco))

  const alternarTratamiento = (t: TratamientoPorPagar) => {
    if (elegidos.includes(t.id)) {
      setElegidos(elegidos.filter(x => x !== t.id))
      setMontos(m => Object.fromEntries(Object.entries(m).filter(([k]) => !t.prestaciones.some(p => p.id === k))))
    } else setElegidos([...elegidos, t.id])
  }
  const fijar = (p: PrestacionPorPagar, valor: number) => setMontos(m => {
    const v = Math.max(0, Math.min(Math.round(valor) || 0, p.deuda))
    const n = { ...m }
    if (v > 0) n[p.id] = v; else delete n[p.id]
    return n
  })
  const marcar = (p: PrestacionPorPagar) => (montos[p.id] ? fijar(p, 0) : fijar(p, p.deuda))

  if (!abierto) return null
  return (
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-slate-950/40 backdrop-blur-md sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-2xl max-h-[94vh] rounded-t-[1.25rem] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-left" onClick={e => e.stopPropagation()}>
        <div className="p-5 sm:p-7 border-b border-blue-100 bg-blue-50/80 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-600 text-white rounded-2xl shadow-sm"><ClipboardList size={22} /></div>
            <div>
              <h2 className="font-bold text-lg uppercase tracking-tight text-blue-950 leading-none">Abono a tratamiento/s</h2>
              <p className="text-[11px] text-blue-800/60 font-bold tracking-wide mt-1">Elige tratamientos y prestaciones</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2.5 text-blue-500 hover:bg-blue-100 rounded-2xl"><X size={20} /></button>
        </div>

        <div className="p-4 sm:p-7 space-y-5 overflow-y-auto">
          {tratamientos.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-10">El paciente no tiene tratamientos con prestaciones por pagar.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide pl-1">1. Tratamientos</p>
              {tratamientos.map(t => {
                const abierto = elegidos.includes(t.id)
                const deudaT = t.prestaciones.reduce((a, p) => a + p.deuda, 0)
                const abonoT = t.prestaciones.reduce((a, p) => a + (montos[p.id] || 0), 0)
                return (
                  <div key={t.id} className={`rounded-3xl border-2 transition-colors ${abierto ? 'border-blue-300 bg-blue-50/30' : 'border-slate-200'}`}>
                    <button type="button" onClick={() => alternarTratamiento(t)} className="w-full flex items-center gap-3 p-4 text-left">
                      <input type="checkbox" readOnly checked={abierto} className="w-5 h-5 accent-blue-600 shrink-0 pointer-events-none" />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[13px] text-slate-800 uppercase leading-tight [overflow-wrap:anywhere]">{t.nombre}</p>
                        {t.detalle && <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wide mt-0.5">{t.detalle}</p>}
                        <p className="text-[11px] text-slate-400 font-bold mt-0.5">{t.prestaciones.length} prestación(es) · Falta {pesos(deudaT)}{abonoT > 0 && <span className="text-blue-600"> · Abonar {pesos(abonoT)}</span>}</p>
                      </div>
                      <ChevronDown size={18} className={`text-slate-400 transition-transform ${abierto ? 'rotate-180' : ''}`} />
                    </button>
                    {abierto && (
                      <div className="px-3 pb-3 space-y-1.5">
                        {t.prestaciones.map(p => {
                          const sel = !!montos[p.id]
                          return (
                            <div key={p.id} className={`flex items-center gap-2.5 p-2.5 rounded-2xl border bg-white transition-colors ${sel ? 'border-blue-300' : 'border-slate-200'}`}>
                              <input type="checkbox" checked={sel} onChange={() => marcar(p)} className="w-5 h-5 accent-blue-600 shrink-0" />
                              <div className="flex-1 min-w-0" onClick={() => marcar(p)}>
                                <p className="text-[11px] font-bold text-slate-700 leading-tight [overflow-wrap:anywhere]">
                                  {p.nombreDisplay}{p.diente_id ? <span className="text-slate-400 font-semibold"> · Pza {p.diente_id}</span> : null}
                                </p>
                                <p className="text-[11px] text-slate-400 mt-0.5">{iniciada(p) ? <span className="text-emerald-600 font-bold">Iniciada</span> : 'Por realizar'} · {p.doctor} · Falta {pesos(p.deuda)}</p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-slate-400 text-xs font-bold">$</span>
                                <input type="number" inputMode="numeric" min={1} max={p.deuda} value={montos[p.id] || ''} placeholder="0"
                                  onChange={e => fijar(p, Number(e.target.value))}
                                  className="w-24 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-right outline-none focus:border-blue-400" />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {total > 0 && (
            <div className="space-y-3">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide pl-1">2. Pago</p>
              <select className={input + ' uppercase'} value={medio.metodo} onChange={e => setMedio({ ...medio, metodo: e.target.value })}>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                <option value="Efectivo">Efectivo</option>
                {saldoAFavor > 0 && <option value="Saldo a Favor">Saldo a Favor ({pesos(saldoAFavor)})</option>}
              </select>
              {!esSaldo && (
                <input type="text" placeholder="N° Boleta SII (obligatorio)" className={input} value={medio.boleta} onChange={e => setMedio({ ...medio, boleta: e.target.value })} />
              )}
              {medio.metodo === 'Transferencia' && (
                <div className="grid grid-cols-2 gap-3">
                  <input type="text" placeholder="N° Transferencia" className={input} value={medio.transferencia} onChange={e => setMedio({ ...medio, transferencia: e.target.value })} />
                  <select className={input} value={medio.banco} onChange={e => setMedio({ ...medio, banco: e.target.value })}>
                    <option value="" disabled>Banco</option>
                    {bancos.map((b, i) => <option key={i} value={b.nombre}>{b.nombre}</option>)}
                  </select>
                </div>
              )}
              {tuu && esTarjeta(medio.metodo) && <BotonTuu monto={total} cargando={cargando} onClick={() => onConfirmar(todas.filter(p => (montos[p.id] || 0) > 0).map(p => ({ prestacion: p, monto: montos[p.id] })), medio, true)} />}
              {esSaldo && total > saldoAFavor && <p className="text-[11px] font-bold text-red-500 pl-1">El saldo a favor ({pesos(saldoAFavor)}) no alcanza.</p>}
              <textarea rows={2} maxLength={500} placeholder="Comentario (opcional)" className={input + ' font-medium resize-none'} value={medio.nota} onChange={e => setMedio({ ...medio, nota: e.target.value })} />
            </div>
          )}
        </div>

        <div className="p-4 pr-24 sm:p-7 border-t border-slate-100 shrink-0 flex items-center gap-3">
          <div className="flex-1">
            <p className="text-[11px] font-bold text-slate-400">Total a abonar</p>
            <p className="font-bold text-xl text-blue-700">{pesos(total)}</p>
          </div>
          <button disabled={cargando || total <= 0 || faltaDato}
            onClick={() => onConfirmar(todas.filter(p => (montos[p.id] || 0) > 0).map(p => ({ prestacion: p, monto: montos[p.id] })), medio)}
            className="px-6 py-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-2xl font-bold text-xs uppercase tracking-wide shadow-xl disabled:opacity-40 flex items-center gap-2">
            {cargando ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Abonar
          </button>
        </div>
      </div>
    </div>
  )
}
