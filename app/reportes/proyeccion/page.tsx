'use client'
// Proyección del día: cuánto se espera vender con las citas agendadas, por doctor, y qué tratamientos
// presupuestados (y deudas) tienen los pacientes que vienen. Al terminar el día compara con lo real.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Loader2, Target, TrendingUp, Users, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'
import { RUTA_SIN_PERMISO } from '@/lib/permisos'
import VistaMes from './_components/VistaMes'

const clp = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CL')}`
const pct = (n: number) => `${Math.round((n || 0) * 100)}%`
const DIAS_HISTORIA = 60
const MIN_ATENCIONES = 15 // con menos atenciones se usa el promedio de la clínica
// Citas que no cuentan como agendadas (incluye nombres antiguos de Dentalink)
const FUERA = ['cancelada', 'anulado', 'cambio de fecha']
const ESTADOS_REALIZADO = ['realizado', 'atendido', 'terminado', 'finalizado', 'completado']

const fechaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const sumarDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return fechaLocal(d) }
const nombreDia = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })
const limpio = (s: string) => String(s || '').split(' | ')[0]

type Stat = { profesional_id: string; atendidas: number; no_asiste: number; produccion: number; caja: number }

export default function ProyeccionPage() {
  const router = useRouter()
  const { rol } = useRole() as any
  useEffect(() => { if (rol && rol !== 'ADMIN') router.replace(RUTA_SIN_PERMISO) }, [rol, router])

  const hoy = fechaLocal(new Date())
  const [fecha, setFecha] = useState(hoy)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [citas, setCitas] = useState<any[]>([])
  const [stats, setStats] = useState<Record<string, Stat>>({})
  const [clinica, setClinica] = useState<{ atendidas: number; caja: number } | null>(null)
  const [profes, setProfes] = useState<Record<string, string>>({})
  const [items, setItems] = useState<any[]>([])
  const [real, setReal] = useState<{ caja: number; venta: number } | null>(null)
  const [verOportunidades, setVerOportunidades] = useState<'pendientes' | 'por_aprobar'>('pendientes')
  const [vista, setVista] = useState<'dia' | 'mes'>('dia')

  // Datos que no dependen del día (historia de los últimos 60 días)
  useEffect(() => {
    if (rol !== 'ADMIN') return
    ;(async () => {
      const [s, c, p] = await Promise.all([
        supabase.rpc('proyeccion_estadisticas', { p_dias: DIAS_HISTORIA }),
        supabase.rpc('proyeccion_caja_clinica', { p_dias: DIAS_HISTORIA }),
        supabase.from('profesionales').select('user_id, nombre, apellido'),
      ])
      if (s.error || c.error) { setError((s.error || c.error)!.message); return }
      const m: Record<string, Stat> = {}
      ;(s.data || []).forEach((r: any) => { if (r.profesional_id) m[r.profesional_id] = { ...r, produccion: Number(r.produccion), caja: Number(r.caja) } })
      setStats(m)
      const fila = (c.data || [])[0]
      setClinica(fila ? { atendidas: Number(fila.atendidas), caja: Number(fila.caja) } : null)
      const n: Record<string, string> = {}
      ;(p.data || []).forEach((x: any) => { n[x.user_id] = `${x.nombre || ''} ${x.apellido || ''}`.replace(/\s+/g, ' ').trim() })
      setProfes(n)
    })()
  }, [rol])

  // Datos del día elegido
  const cargarDia = useCallback(async () => {
    if (rol !== 'ADMIN') return
    setCargando(true); setError(null)
    const desde = `${fecha}T00:00:00`, hasta = `${fecha}T23:59:59`
    const { data: cs, error: e1 } = await supabase.from('citas')
      .select('id, inicio, estado, estado_confirmacion, motivo, profesional_id, paciente_id, pacientes(nombre, apellido)')
      .gte('inicio', desde).lte('inicio', hasta).order('inicio')
    if (e1) { setError(e1.message); setCargando(false); return }
    const vigentes = (cs || []).filter((c: any) =>
      !FUERA.includes(String(c.estado || '').toLowerCase())
      && !(c.estado_confirmacion === 'pendiente' && String(c.motivo || '').includes('Online')))
    setCitas(vigentes)

    // Presupuestos de los pacientes que vienen ese día
    const ids = Array.from(new Set(vigentes.map((c: any) => c.paciente_id).filter(Boolean)))
    const its: any[] = []
    for (let k = 0; k < ids.length; k += 100) {
      const { data } = await supabase.from('presupuesto_items')
        .select('id, nombre_prestacion, precio_pactado, abonado, estado, progreso, profesional_id, deuda_morosos, presupuestos!inner(id, paciente_id, aprobado, estado, nombre_tratamiento)')
        .in('presupuestos.paciente_id', ids.slice(k, k + 100))
      its.push(...(data || []))
    }
    setItems(its.filter((i: any) => Number(i.precio_pactado || 0) - Number(i.abonado || 0) > 0
      && !i.deuda_morosos // deudas antiguas de Dentalink: solo en la ficha
      && String(i.estado || '').toLowerCase() !== 'cancelada'
      && !String(i.presupuestos?.estado || '').toLowerCase().includes('anul')))

    // Lo real (solo si el día ya empezó)
    if (fecha <= hoy) {
      const ini = new Date(`${fecha}T00:00:00`).toISOString(), fin = new Date(`${sumarDias(fecha, 1)}T00:00:00`).toISOString()
      const { data: pg } = await supabase.from('pagos').select('monto, metodo_pago, item_id')
        .gte('fecha_pago', ini).lt('fecha_pago', fin).or('estado.is.null,estado.neq.Anulado')
      let caja = 0, venta = 0
      ;(pg || []).forEach((p: any) => {
        const m = Number(p.monto || 0); if (m <= 0) return
        if (!String(p.metodo_pago || '').toLowerCase().includes('saldo')) caja += m
        if (p.item_id) venta += m
      })
      setReal({ caja, venta })
    } else setReal(null)
    setCargando(false)
  }, [fecha, hoy, rol])
  useEffect(() => { cargarDia() }, [cargarDia])

  // Promedios de la clínica (respaldo para doctores con poca historia)
  const prom = useMemo(() => {
    const v = Object.values(stats)
    const at = v.reduce((a, s) => a + s.atendidas, 0), na = v.reduce((a, s) => a + s.no_asiste, 0)
    const prod = v.reduce((a, s) => a + s.produccion, 0)
    return {
      asistencia: at + na ? at / (at + na) : 0.8,
      ticket: at ? prod / at : 0,
      cajaPorAtendida: clinica && clinica.atendidas ? clinica.caja / clinica.atendidas : 0,
    }
  }, [stats, clinica])

  // Asistencia y ticket de un doctor (o el promedio de la clínica si tiene poca historia)
  const paramsDoctor = useCallback((id: string) => {
    const s = stats[id]
    return s && s.atendidas >= MIN_ATENCIONES
      ? { asistencia: s.atendidas / (s.atendidas + s.no_asiste), ticket: s.produccion / s.atendidas }
      : { asistencia: prom.asistencia, ticket: prom.ticket }
  }, [stats, prom])
  const historiaLista = Object.keys(stats).length > 0 && !!clinica

  // Proyección por doctor
  const porDoctor = useMemo(() => {
    const g: Record<string, { id: string; nombre: string; citas: number; asistencia: number; ticket: number; esperadas: number; venta: number; estimadoGeneral: boolean }> = {}
    for (const c of citas) {
      const id = c.profesional_id || 'sin'
      if (!g[id]) {
        const s = stats[id]
        const suficiente = !!s && s.atendidas >= MIN_ATENCIONES
        g[id] = {
          id, nombre: profes[id] || 'Sin doctor', citas: 0,
          asistencia: suficiente ? s!.atendidas / (s!.atendidas + s!.no_asiste) : prom.asistencia,
          ticket: suficiente ? s!.produccion / s!.atendidas : prom.ticket,
          esperadas: 0, venta: 0, estimadoGeneral: !suficiente,
        }
      }
      g[id].citas++
    }
    return Object.values(g).map(d => ({ ...d, esperadas: d.citas * d.asistencia, venta: d.citas * d.asistencia * d.ticket }))
      .sort((a, b) => b.venta - a.venta)
  }, [citas, stats, profes, prom])

  const totales = useMemo(() => {
    const esperadas = porDoctor.reduce((a, d) => a + d.esperadas, 0)
    return { citas: citas.length, esperadas, venta: porDoctor.reduce((a, d) => a + d.venta, 0), caja: esperadas * prom.cajaPorAtendida }
  }, [porDoctor, citas, prom])

  // Oportunidades: tratamientos presupuestados sin hacer, y deudas cobrables
  const pacientesDia = useMemo(() => {
    const m: Record<string, { id: string; nombre: string; hora: string; doctor: string }> = {}
    citas.forEach(c => { if (c.paciente_id && !m[c.paciente_id]) m[c.paciente_id] = { id: c.paciente_id, nombre: `${c.pacientes?.nombre || ''} ${c.pacientes?.apellido || ''}`.trim(), hora: String(c.inicio).replace(' ', 'T').slice(11, 16), doctor: profes[c.profesional_id] || '' } })
    return m
  }, [citas, profes])

  const oportunidades = useMemo(() => {
    const iniciada = (i: any) => { const e = String(i.estado || 'pendiente').toLowerCase(); return ESTADOS_REALIZADO.includes(e) || e !== 'pendiente' || Number(i.progreso || 0) > 0 }
    const grupo = (filtro: (i: any) => boolean) => {
      const m: Record<string, { paciente: any; items: any[]; total: number }> = {}
      items.filter(filtro).forEach(i => {
        const pid = i.presupuestos?.paciente_id
        if (!pacientesDia[pid]) return
        if (!m[pid]) m[pid] = { paciente: pacientesDia[pid], items: [], total: 0 }
        const saldo = Number(i.precio_pactado || 0) - Number(i.abonado || 0)
        m[pid].items.push({ ...i, saldo }); m[pid].total += saldo
      })
      return Object.values(m).sort((a, b) => a.paciente.hora.localeCompare(b.paciente.hora))
    }
    return {
      pendientes: grupo(i => i.presupuestos?.aprobado && !iniciada(i)),
      porAprobar: grupo(i => !i.presupuestos?.aprobado && !iniciada(i)),
      deudas: grupo(i => iniciada(i)),
    }
  }, [items, pacientesDia])

  const suma = (g: { total: number }[]) => g.reduce((a, x) => a + x.total, 0)
  const listaOp = verOportunidades === 'pendientes' ? oportunidades.pendientes : oportunidades.porAprobar

  if (rol && rol !== 'ADMIN') return null

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-10">
      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#C9A24B]">Reportes</p>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-black text-[#0A111F]">{vista === 'dia' ? 'Proyección del día' : 'Proyección del mes'}</h1>
          <p className="mt-1 max-w-2xl text-[12px] font-semibold text-slate-500">
            {vista === 'dia' ? `Estimación con las citas agendadas, la asistencia y el ticket promedio de cada doctor en los últimos ${DIAS_HISTORIA} días.` : 'Lo real hasta hoy más lo estimado para los días que faltan del mes.'}
          </p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1 text-[11px] font-black uppercase tracking-widest">
          <button onClick={() => setVista('dia')} className={`rounded-lg px-4 py-2 ${vista === 'dia' ? 'bg-white text-[#0A111F] shadow-sm' : 'text-slate-400'}`}>Día</button>
          <button onClick={() => setVista('mes')} className={`rounded-lg px-4 py-2 ${vista === 'mes' ? 'bg-white text-[#0A111F] shadow-sm' : 'text-slate-400'}`}>Mes</button>
        </div>
      </div>
      {vista === 'mes' ? (historiaLista ? <VistaMes paramsDoctor={paramsDoctor} promedios={{ cajaPorAtendida: prom.cajaPorAtendida }} /> : <p className="mt-8 flex items-center gap-2 text-sm font-semibold text-slate-400"><Loader2 size={16} className="animate-spin" /> Calculando…</p>) : (<>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <div className="flex items-center gap-2">
          <button onClick={() => setFecha(sumarDias(fecha, -1))} className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:border-[#C9A24B]"><ChevronLeft size={16} /></button>
          <input type="date" value={fecha} onChange={e => e.target.value && setFecha(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-bold text-slate-700 outline-none focus:border-[#C9A24B]" />
          <button onClick={() => setFecha(sumarDias(fecha, 1))} className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:border-[#C9A24B]"><ChevronRight size={16} /></button>
          <button onClick={() => setFecha(hoy)} className={`rounded-xl px-3 py-2.5 text-[11px] font-black uppercase tracking-widest ${fecha === hoy ? 'bg-[#0A111F] text-white' : 'border border-slate-200 bg-white text-slate-500'}`}>Hoy</button>
          <button onClick={() => setFecha(sumarDias(hoy, 1))} className={`rounded-xl px-3 py-2.5 text-[11px] font-black uppercase tracking-widest ${fecha === sumarDias(hoy, 1) ? 'bg-[#0A111F] text-white' : 'border border-slate-200 bg-white text-slate-500'}`}>Mañana</button>
        </div>
      </div>
      <p className="mt-3 flex items-center gap-2 text-[13px] font-black capitalize text-[#0A111F]"><CalendarDays size={15} className="text-[#C9A24B]" /> {nombreDia(fecha)}</p>

      {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-600">{error}</p>}
      {cargando ? <p className="mt-8 flex items-center gap-2 text-sm font-semibold text-slate-400"><Loader2 size={16} className="animate-spin" /> Calculando…</p> : (
        <>
          {/* Indicadores */}
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon={Target} label="Venta estimada" valor={clp(totales.venta)} nota="Lo que se cobraría en prestaciones" destacado />
            <Kpi icon={Wallet} label="Ingreso a caja estimado" valor={clp(totales.caja)} nota="Plata nueva (sin saldo a favor)" />
            <Kpi icon={Users} label="Pacientes esperados" valor={`${Math.round(totales.esperadas)} de ${totales.citas}`} nota={`Asistencia promedio ${pct(totales.citas ? totales.esperadas / totales.citas : 0)}`} />
            <Kpi icon={TrendingUp} label="Por cobrar hoy (deudas)" valor={clp(suma(oportunidades.deudas))} nota={`${oportunidades.deudas.length} paciente(s) con tratamientos iniciados sin pagar`} />
          </div>

          {/* Real vs estimado */}
          {real && (
            <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-5">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{fecha === hoy ? 'Lo real hasta ahora' : 'Lo real del día'}</p>
              <div className="mt-3 grid gap-4 md:grid-cols-2">
                <Barra label="Venta (cobrado en prestaciones)" real={real.venta} meta={totales.venta} />
                <Barra label="Ingreso a caja" real={real.caja} meta={totales.caja} />
              </div>
            </div>
          )}

          {/* Por doctor */}
          <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <p className="px-5 pt-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Por doctor</p>
            <table className="mt-2 w-full min-w-[640px] text-left">
              <thead><tr className="border-b border-slate-100 text-[9px] font-black uppercase tracking-widest text-slate-400">
                <th className="px-5 py-2">Doctor</th><th className="text-right">Citas</th><th className="text-right">Asistencia</th><th className="text-right">Esperados</th><th className="text-right">Ticket prom.</th><th className="px-5 text-right">Venta estimada</th>
              </tr></thead>
              <tbody>
                {porDoctor.length === 0 && <tr><td colSpan={6} className="px-5 py-6 text-sm font-semibold text-slate-400">No hay citas agendadas para este día.</td></tr>}
                {porDoctor.map(d => (
                  <tr key={d.id} className="border-b border-slate-50 text-[12px] font-semibold text-slate-600">
                    <td className="px-5 py-2.5 font-black uppercase text-[#0A111F]">{d.nombre}{d.estimadoGeneral && <span className="ml-2 text-[9px] font-bold normal-case text-amber-600" title="Tiene poca historia: se usa el promedio de la clínica">(promedio clínica)</span>}</td>
                    <td className="text-right">{d.citas}</td>
                    <td className="text-right">{pct(d.asistencia)}</td>
                    <td className="text-right">{d.esperadas.toFixed(1)}</td>
                    <td className="text-right">{clp(d.ticket)}</td>
                    <td className="px-5 text-right font-black text-[#0A111F]">{clp(d.venta)}</td>
                  </tr>
                ))}
              </tbody>
              {porDoctor.length > 0 && <tfoot><tr className="text-[12px] font-black text-[#0A111F]">
                <td className="px-5 py-3">Total</td><td className="text-right">{totales.citas}</td><td /><td className="text-right">{totales.esperadas.toFixed(1)}</td><td /><td className="px-5 text-right">{clp(totales.venta)}</td>
              </tr></tfoot>}
            </table>
          </div>

          {/* Oportunidades */}
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-100 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400"><ClipboardList size={13} /> Tratamientos presupuestados de quienes vienen</p>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-[10px] font-black uppercase tracking-wider">
                  <button onClick={() => setVerOportunidades('pendientes')} className={`rounded-md px-2.5 py-1 ${verOportunidades === 'pendientes' ? 'bg-white text-[#0A111F] shadow-sm' : 'text-slate-400'}`}>Aprobados ({clp(suma(oportunidades.pendientes))})</button>
                  <button onClick={() => setVerOportunidades('por_aprobar')} className={`rounded-md px-2.5 py-1 ${verOportunidades === 'por_aprobar' ? 'bg-white text-[#0A111F] shadow-sm' : 'text-slate-400'}`}>Por aprobar ({clp(suma(oportunidades.porAprobar))})</button>
                </div>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-slate-400">{verOportunidades === 'pendientes' ? 'Aprobados pero aún sin realizar: se pueden avanzar en la cita.' : 'Presupuestos aún no aprobados: oportunidad para que el doctor los proponga.'}</p>
              <ListaPacientes grupos={listaOp} />
            </div>
            <div className="rounded-2xl border border-slate-100 bg-white p-5">
              <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400"><Wallet size={13} /> Deudas para cobrar en la cita</p>
              <p className="mt-1 text-[11px] font-semibold text-slate-400">Tratamientos ya iniciados que no están pagados.</p>
              <ListaPacientes grupos={oportunidades.deudas} />
            </div>
          </div>

          <p className="mt-6 text-[11px] font-semibold text-slate-400">
            Cómo se calcula: para cada doctor, citas del día × su asistencia × lo que cobra en promedio por paciente atendido (últimos {DIAS_HISTORIA} días).
            Si un doctor tiene menos de {MIN_ATENCIONES} atenciones en ese período se usa el promedio de la clínica. El ingreso a caja usa lo que entra en promedio por paciente atendido, sin contar el saldo a favor.
          </p>
        </>
      )}
      </>)}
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

function Barra({ label, real, meta }: { label: string; real: number; meta: number }) {
  const r = meta > 0 ? real / meta : 0
  return (
    <div>
      <div className="flex items-baseline justify-between text-[12px] font-bold text-slate-600">
        <span>{label}</span>
        <span className="tabular-nums"><b className="text-[#0A111F]">{clp(real)}</b> de {clp(meta)} · {pct(r)}</span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${r >= 1 ? 'bg-emerald-500' : r >= 0.7 ? 'bg-[#C9A24B]' : 'bg-rose-400'}`} style={{ width: `${Math.min(100, r * 100)}%` }} />
      </div>
    </div>
  )
}

function ListaPacientes({ grupos }: { grupos: { paciente: any; items: any[]; total: number }[] }) {
  if (!grupos.length) return <p className="mt-4 text-[12px] font-semibold text-slate-400">Nada para este día.</p>
  return (
    <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
      {grupos.map(g => (
        <div key={g.paciente.id} className="rounded-xl border border-slate-100 p-3">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/pacientes/${g.paciente.id}/tratamientos`} className="text-[12px] font-black uppercase text-[#0A111F] hover:text-[#C9A24B]">
              {g.paciente.hora} · {g.paciente.nombre}
            </Link>
            <span className="shrink-0 text-[13px] font-black tabular-nums text-[#0A111F]">{clp(g.total)}</span>
          </div>
          <p className="text-[10px] font-semibold text-slate-400">{g.paciente.doctor}</p>
          <ul className="mt-1.5 space-y-0.5">
            {g.items.slice(0, 6).map((i: any) => (
              <li key={i.id} className="flex justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span className="truncate">{limpio(i.nombre_prestacion)}</span><span className="shrink-0 tabular-nums">{clp(i.saldo)}</span>
              </li>
            ))}
            {g.items.length > 6 && <li className="text-[10px] font-bold text-slate-400">y {g.items.length - 6} más…</li>}
          </ul>
        </div>
      ))}
    </div>
  )
}
