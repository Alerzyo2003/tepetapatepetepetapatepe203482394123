'use client'
// Proyección del mes: lo real hasta hoy + lo estimado para los días que faltan.
// Días cercanos (hasta 3 días): se estima con la agenda. Días más lejanos: el mayor entre lo agendado y el
// promedio histórico de ese día de la semana (la agenda lejana todavía no está llena).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Target, TrendingUp, Wallet, CalendarRange } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const clp = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CL')}`
const fechaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const FUERA = ['cancelada', 'anulado', 'cambio de fecha']
const DIAS_SOLO_AGENDA = 3   // hasta acá se confía solo en la agenda
const DIAS_AGENDA_LLENA = 14 // si en este plazo no hay citas, se asume día cerrado (feriado, sin atención)

export interface ParamsDoctor { asistencia: number; ticket: number }

export default function VistaMes({ paramsDoctor, promedios }: {
  paramsDoctor: (profesionalId: string) => ParamsDoctor
  promedios: { cajaPorAtendida: number }
}) {
  const hoyD = new Date()
  const hoy = fechaLocal(hoyD)
  const [anio, setAnio] = useState(hoyD.getFullYear())
  const [mes, setMes] = useState(hoyD.getMonth()) // 0-11
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [real, setReal] = useState<Record<string, { venta: number; caja: number }>>({})
  const [prev, setPrev] = useState<{ venta: number; caja: number } | null>(null)
  const [hist, setHist] = useState<Record<number, { venta: number; caja: number }>>({})
  const [agenda, setAgenda] = useState<Record<string, { venta: number; esperados: number; citas: number }>>({})

  const desde = fechaLocal(new Date(anio, mes, 1))
  const hasta = fechaLocal(new Date(anio, mes + 1, 0))
  const prevDesde = fechaLocal(new Date(anio, mes - 1, 1))
  const prevHasta = fechaLocal(new Date(anio, mes, 0))

  const cargar = useCallback(async () => {
    setCargando(true); setError(null)
    const [r, p, h] = await Promise.all([
      supabase.rpc('proyeccion_real_por_dia', { p_desde: desde, p_hasta: hasta }),
      supabase.rpc('proyeccion_real_por_dia', { p_desde: prevDesde, p_hasta: prevHasta }),
      supabase.rpc('proyeccion_promedio_dia_semana', { p_dias: 60 }),
    ])
    const err = r.error || p.error || h.error
    if (err) { setError(err.message); setCargando(false); return }
    const mr: Record<string, { venta: number; caja: number }> = {}
    ;(r.data || []).forEach((x: any) => { mr[x.dia] = { venta: Number(x.venta), caja: Number(x.caja) } })
    setReal(mr)
    setPrev((p.data || []).reduce((a: any, x: any) => ({ venta: a.venta + Number(x.venta), caja: a.caja + Number(x.caja) }), { venta: 0, caja: 0 }))
    const mh: Record<number, { venta: number; caja: number }> = {}
    ;(h.data || []).forEach((x: any) => { mh[x.dow] = { venta: Number(x.venta), caja: Number(x.caja) } })
    setHist(mh)

    // Citas agendadas desde hoy hasta fin de mes
    const ini = desde > hoy ? desde : hoy
    const ag: Record<string, { venta: number; esperados: number; citas: number }> = {}
    if (ini <= hasta) {
      for (let a = 0; ; a += 1000) {
        const { data, error: e } = await supabase.from('citas').select('inicio, estado, estado_confirmacion, motivo, profesional_id')
          .gte('inicio', `${ini}T00:00:00`).lte('inicio', `${hasta}T23:59:59`).order('id').range(a, a + 999)
        if (e) { setError(e.message); break }
        ;(data || []).forEach((c: any) => {
          if (FUERA.includes(String(c.estado || '').toLowerCase())) return
          if (c.estado_confirmacion === 'pendiente' && String(c.motivo || '').includes('Online')) return
          const d = String(c.inicio).slice(0, 10)
          const pd = paramsDoctor(c.profesional_id)
          if (!ag[d]) ag[d] = { venta: 0, esperados: 0, citas: 0 }
          ag[d].citas++; ag[d].esperados += pd.asistencia; ag[d].venta += pd.asistencia * pd.ticket
        })
        if (!data || data.length < 1000) break
      }
    }
    setAgenda(ag)
    setCargando(false)
  }, [desde, hasta, prevDesde, prevHasta, hoy, paramsDoctor])
  useEffect(() => { cargar() }, [cargar])

  const dias = useMemo(() => {
    const out: { fecha: string; dow: number; tipo: 'real' | 'hoy' | 'estimado' | 'cerrado'; venta: number; caja: number; realVenta: number; realCaja: number; citas: number; base: string }[] = []
    const n = new Date(anio, mes + 1, 0).getDate()
    for (let i = 1; i <= n; i++) {
      const f = fechaLocal(new Date(anio, mes, i))
      const dow = new Date(anio, mes, i).getDay()
      const rv = real[f]?.venta || 0, rc = real[f]?.caja || 0
      const a = agenda[f]
      const distancia = Math.round((new Date(`${f}T12:00:00`).getTime() - new Date(`${hoy}T12:00:00`).getTime()) / 86400000)
      if (f < hoy) { out.push({ fecha: f, dow, tipo: rv || rc ? 'real' : 'cerrado', venta: rv, caja: rc, realVenta: rv, realCaja: rc, citas: 0, base: 'Real' }); continue }
      const agVenta = a?.venta || 0, agCaja = (a?.esperados || 0) * promedios.cajaPorAtendida
      let venta = agVenta, caja = agCaja, base = 'Agenda'
      if (!a?.citas && distancia <= DIAS_AGENDA_LLENA) { venta = 0; caja = 0; base = 'Sin citas' }
      else if (distancia > DIAS_SOLO_AGENDA) {
        const h = hist[dow]
        if (h && h.venta > venta) { venta = h.venta; base = 'Promedio histórico' }
        if (h && h.caja > caja) caja = h.caja
      }
      if (f === hoy) { venta = Math.max(venta, rv); caja = Math.max(caja, rc) }
      out.push({ fecha: f, dow, tipo: f === hoy ? 'hoy' : venta || caja ? 'estimado' : 'cerrado', venta, caja, realVenta: rv, realCaja: rc, citas: a?.citas || 0, base })
    }
    return out
  }, [anio, mes, real, agenda, hist, hoy, promedios])

  const tot = useMemo(() => {
    const realV = dias.reduce((a, d) => a + d.realVenta, 0), realC = dias.reduce((a, d) => a + d.realCaja, 0)
    const proyV = dias.reduce((a, d) => a + d.venta, 0), proyC = dias.reduce((a, d) => a + d.caja, 0)
    const restantes = dias.filter(d => d.fecha >= hoy && d.tipo !== 'cerrado').length
    return { realV, realC, proyV, proyC, restantes }
  }, [dias, hoy])

  const maxBarra = Math.max(1, ...dias.map(d => Math.max(d.venta, d.realVenta)))
  const variacion = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)
  const vV = variacion(tot.proyV, prev?.venta || 0), vC = variacion(tot.proyC, prev?.caja || 0)
  const mover = (d: number) => { const x = new Date(anio, mes + d, 1); setAnio(x.getFullYear()); setMes(x.getMonth()) }
  const mesPasado = hasta < hoy

  return (
    <div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button onClick={() => mover(-1)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:border-[#C9A24B]"><ChevronLeft size={16} /></button>
        <p className="min-w-[160px] text-center text-[14px] font-black capitalize text-[#0A111F]"><CalendarRange size={14} className="mr-1 inline text-[#C9A24B]" />{MESES[mes]} {anio}</p>
        <button onClick={() => mover(1)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:border-[#C9A24B]"><ChevronRight size={16} /></button>
        {(anio !== hoyD.getFullYear() || mes !== hoyD.getMonth()) && <button onClick={() => { setAnio(hoyD.getFullYear()); setMes(hoyD.getMonth()) }} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-black uppercase tracking-widest text-slate-500">Este mes</button>}
      </div>

      {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-600">{error}</p>}
      {cargando ? <p className="mt-8 flex items-center gap-2 text-sm font-semibold text-slate-400"><Loader2 size={16} className="animate-spin" /> Calculando…</p> : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon={Target} destacado label={mesPasado ? 'Venta del mes' : 'Venta proyectada del mes'} valor={clp(tot.proyV)} nota={vV === null ? 'Cobrado en prestaciones' : `${vV >= 0 ? '+' : ''}${vV}% vs. mes anterior (${clp(prev?.venta || 0)})`} />
            <Kpi icon={Wallet} label={mesPasado ? 'Ingreso a caja del mes' : 'Ingreso a caja proyectado'} valor={clp(tot.proyC)} nota={vC === null ? 'Plata nueva, sin saldo a favor' : `${vC >= 0 ? '+' : ''}${vC}% vs. mes anterior (${clp(prev?.caja || 0)})`} />
            <Kpi icon={TrendingUp} label="Venta real hasta hoy" valor={clp(tot.realV)} nota={`Caja real: ${clp(tot.realC)}`} />
            <Kpi icon={CalendarRange} label="Días hábiles que faltan" valor={String(tot.restantes)} nota={tot.restantes ? `Faltan ${clp(Math.max(0, tot.proyV - tot.realV))} por vender` : 'Mes cerrado'} />
          </div>

          {!mesPasado && (
            <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-5">
              <div className="flex items-baseline justify-between text-[12px] font-bold text-slate-600">
                <span>Avance del mes (venta)</span>
                <span className="tabular-nums"><b className="text-[#0A111F]">{clp(tot.realV)}</b> de {clp(tot.proyV)} proyectado</span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-[#C9A24B]" style={{ width: `${Math.min(100, tot.proyV ? (tot.realV / tot.proyV) * 100 : 0)}%` }} />
              </div>
            </div>
          )}

          {/* Día a día */}
          <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Venta por día</p>
              <div className="flex gap-3 text-[10px] font-bold text-slate-500">
                <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#0A111F]" /> Real</span>
                <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#C9A24B]/50" /> Estimado</span>
              </div>
            </div>
            <div className="mt-4 flex h-44 items-end gap-[3px] overflow-x-auto">
              {dias.map(d => {
                const v = d.tipo === 'real' ? d.realVenta : d.venta
                return (
                  <div key={d.fecha} className="flex min-w-[14px] flex-1 flex-col items-center justify-end" title={`${d.fecha} · ${d.tipo === 'real' ? 'Real' : d.base}: ${clp(v)}${d.citas ? ` · ${d.citas} citas` : ''}`}>
                    <div className={`w-full rounded-t ${d.tipo === 'real' ? 'bg-[#0A111F]' : d.tipo === 'hoy' ? 'bg-[#C9A24B]' : 'bg-[#C9A24B]/40'}`} style={{ height: `${Math.max(v ? 2 : 0, (v / maxBarra) * 100)}%` }} />
                    <span className={`mt-1 text-[8px] font-bold ${d.fecha === hoy ? 'text-[#C9A24B]' : 'text-slate-400'}`}>{Number(d.fecha.slice(8))}</span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[560px] text-left">
              <thead><tr className="border-b border-slate-100 text-[9px] font-black uppercase tracking-widest text-slate-400">
                <th className="px-5 py-2">Día</th><th>Base</th><th className="text-right">Citas</th><th className="text-right">Venta</th><th className="px-5 text-right">Caja</th>
              </tr></thead>
              <tbody>
                {dias.filter(d => d.tipo !== 'cerrado').map(d => (
                  <tr key={d.fecha} className={`border-b border-slate-50 text-[12px] font-semibold ${d.tipo === 'real' ? 'text-slate-600' : 'text-slate-400'} ${d.fecha === hoy ? 'bg-amber-50/60' : ''}`}>
                    <td className="px-5 py-2 capitalize">{DIAS_CORTOS[d.dow]} {Number(d.fecha.slice(8))}</td>
                    <td>{d.tipo === 'real' ? 'Real' : d.tipo === 'hoy' ? `Hoy (${d.base.toLowerCase()})` : d.base}</td>
                    <td className="text-right">{d.tipo === 'real' ? '—' : d.citas}</td>
                    <td className="text-right font-black tabular-nums text-[#0A111F]">{clp(d.tipo === 'real' ? d.realVenta : d.venta)}</td>
                    <td className="px-5 text-right tabular-nums">{clp(d.tipo === 'real' ? d.realCaja : d.caja)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-[11px] font-semibold text-slate-400">
            Cómo se calcula: los días que ya pasaron son lo real. Para hoy y los próximos {DIAS_SOLO_AGENDA} días se usa la agenda (citas × asistencia × ticket de cada doctor).
            Para los días siguientes se usa el mayor entre lo agendado y el promedio de ese día de la semana en los últimos 60 días, porque la agenda lejana todavía no está llena.
            Un día sin citas dentro de las próximas 2 semanas se toma como cerrado (feriado o sin atención).
          </p>
        </>
      )}
    </div>
  )
}

function Kpi({ icon: Icon, label, valor, nota, destacado }: any) {
  return (
    <div className={`rounded-2xl border p-4 ${destacado ? 'border-[#0A111F] bg-[#0A111F] text-white' : 'border-slate-100 bg-white'}`}>
      <p className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest ${destacado ? 'text-[#C9A24B]' : 'text-slate-400'}`}><Icon size={12} /> {label}</p>
      <p className={`mt-1 text-2xl font-black tabular-nums ${destacado ? 'text-white' : 'text-[#0A111F]'}`}>{valor}</p>
      <p className={`mt-0.5 text-[10px] font-semibold ${destacado ? 'text-slate-300' : 'text-slate-400'}`}>{nota}</p>
    </div>
  )
}
