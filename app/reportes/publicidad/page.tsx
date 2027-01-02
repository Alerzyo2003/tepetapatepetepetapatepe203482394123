'use client'
// Publicidad: qué horas pedidas por la web llegaron desde un anuncio y cuánto dinero trajeron.
// El origen lo guarda la agenda online en citas.origen; el cálculo lo hace resumen_origen_web en la base.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarCheck2, Loader2, TrendingUp, UserPlus, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'
import { RUTA_SIN_PERMISO } from '@/lib/permisos'
import { marca } from '@/lib/saas/marca'

type Fila = {
  origen: string; solicitudes: number; por_aprobar: number; personas: number
  asistieron: number; nuevos: number; pagaron: number; pagado: number; pagado_nuevos: number
}

const ORIGENES: { clave: string; nombre: string; detalle: string }[] = [
  { clave: 'fonasa_meta', nombre: 'Fonasa · anuncio de Meta', detalle: 'Llegó con el link del anuncio' },
  { clave: 'fonasa_directo', nombre: 'Fonasa · directo', detalle: 'Entró a /fonasa sin el link del anuncio' },
  { clave: 'agendar_meta', nombre: 'Agendar · anuncio de Meta', detalle: 'Llegó con el link del anuncio' },
  { clave: 'agendar', nombre: 'Agendar normal', detalle: 'Agenda online de siempre' },
]
const VACIA = { solicitudes: 0, por_aprobar: 0, personas: 0, asistieron: 0, nuevos: 0, pagaron: 0, pagado: 0, pagado_nuevos: 0 }
const linkAnuncio = () => `${marca().portal || 'https://tu-pagina-de-agenda.cl'}/fonasa?utm_source=meta&utm_campaign=endodoncia`

const clp = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CL')}`
const fechaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hace = (dias: number) => { const d = new Date(); d.setDate(d.getDate() - dias); return fechaLocal(d) }

export default function PublicidadPage() {
  const router = useRouter()
  const { rol } = useRole() as any
  useEffect(() => { if (rol && rol !== 'ADMIN') router.replace(RUTA_SIN_PERMISO) }, [rol, router])

  const [desde, setDesde] = useState(() => hace(29))
  const [hasta, setHasta] = useState(() => fechaLocal(new Date()))
  const [gasto, setGasto] = useState('')
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (rol !== 'ADMIN') return
    let vigente = true // si cambian las fechas antes de que responda, se ignora la respuesta anterior
    setFilas(null); setError(null)
    supabase.rpc('resumen_origen_web', { p_desde: desde, p_hasta: hasta }).then(({ data, error: e }: any) => {
      if (!vigente) return
      if (e) { setError(e.message); setFilas([]); return }
      setFilas((data || []).map((f: any) => ({ ...f, pagado: Number(f.pagado), pagado_nuevos: Number(f.pagado_nuevos) })))
    })
    return () => { vigente = false }
  }, [rol, desde, hasta])

  const porOrigen = useMemo(() => ORIGENES.map(o => ({ ...o, ...VACIA, ...(filas || []).find(f => f.origen === o.clave) })), [filas])
  const meta = useMemo(() => porOrigen.filter(o => o.clave.endsWith('_meta')).reduce((a, o) => ({
    solicitudes: a.solicitudes + o.solicitudes, por_aprobar: a.por_aprobar + o.por_aprobar, personas: a.personas + o.personas,
    asistieron: a.asistieron + o.asistieron, nuevos: a.nuevos + o.nuevos, pagaron: a.pagaron + o.pagaron,
    pagado: a.pagado + o.pagado, pagado_nuevos: a.pagado_nuevos + o.pagado_nuevos,
  }), VACIA), [porOrigen])

  const gastado = Number(gasto || 0)
  const boton = (activo: boolean) => `rounded-xl px-3 py-2.5 text-[11px] font-bold tracking-wide ${activo ? 'bg-[#071B39] text-white' : 'border border-slate-200 bg-white text-slate-500'}`
  const hoy = fechaLocal(new Date())
  const inicioMes = `${hoy.slice(0, 8)}01`

  if (rol && rol !== 'ADMIN') return null

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-10">
      <p className="text-[11px] font-bold tracking-wide text-[#0596AF]">Reportes</p>
      <h1 className="text-2xl md:text-3xl font-bold text-[#071B39]">Publicidad</h1>
      <p className="mt-1 max-w-2xl text-[12px] font-semibold text-slate-500">Horas pedidas por la web según de dónde llegó el paciente, y lo que pagó después.</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button onClick={() => { setDesde(hace(29)); setHasta(hoy) }} className={boton(desde === hace(29) && hasta === hoy)}>Últimos 30 días</button>
        <button onClick={() => { setDesde(inicioMes); setHasta(hoy) }} className={boton(desde === inicioMes && hasta === hoy)}>Este mes</button>
        <label className="flex items-center gap-2 text-[12px] font-bold text-slate-500">Desde
          <input type="date" value={desde} max={hasta} onChange={e => e.target.value && setDesde(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-bold text-slate-700 outline-none focus:border-[#0596AF]" />
        </label>
        <label className="flex items-center gap-2 text-[12px] font-bold text-slate-500">hasta
          <input type="date" value={hasta} min={desde} onChange={e => e.target.value && setHasta(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-bold text-slate-700 outline-none focus:border-[#0596AF]" />
        </label>
      </div>

      {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-600">{error}</p>}
      {!filas ? <p className="mt-8 flex items-center gap-2 text-sm font-semibold text-slate-400"><Loader2 size={16} className="animate-spin" /> Calculando…</p> : !error && (
        <>
          <p className="mt-6 text-[13px] font-bold text-[#071B39]">Lo que trajeron los anuncios de Meta</p>
          <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon={Wallet} label="Pagado" valor={clp(meta.pagado)} nota={`${meta.pagaron} paciente(s) pagaron`} destacado />
            <Kpi icon={CalendarCheck2} label="Horas pedidas" valor={String(meta.solicitudes)} nota={`${meta.por_aprobar} por aprobar`} />
            <Kpi icon={TrendingUp} label="Asistieron" valor={`${meta.asistieron} de ${meta.personas}`} nota="Pacientes que pidieron hora" />
            <Kpi icon={UserPlus} label="Pacientes nuevos" valor={String(meta.nuevos)} nota={`Pagaron ${clp(meta.pagado_nuevos)}`} />
          </div>

          <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-5">
            <label className="flex flex-wrap items-center gap-3 text-[13px] font-bold text-[#071B39]">¿Cuánto gastaste en Meta en estas fechas?
              <span className="flex items-center rounded-xl border border-slate-200 px-3 focus-within:border-[#0596AF]">$
                <input inputMode="numeric" placeholder="0" value={gasto ? Number(gasto).toLocaleString('es-CL') : ''} onChange={e => setGasto(e.target.value.replace(/\D/g, '').slice(0, 10))} className="w-32 bg-transparent px-1 py-2 text-[13px] font-bold text-slate-700 !outline-none !ring-0 !shadow-none" />
              </span>
            </label>
            {gastado > 0 ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Dato label="Costo por hora pedida" valor={meta.solicitudes ? clp(gastado / meta.solicitudes) : 'Sin horas aún'} />
                <Dato label="Costo por paciente que asistió" valor={meta.asistieron ? clp(gastado / meta.asistieron) : 'Nadie ha asistido aún'} />
                <Dato label="Por cada $1.000 gastados entraron" valor={clp((meta.pagado / gastado) * 1000)} />
              </div>
            ) : <p className="mt-2 text-[12px] font-semibold text-slate-400">Copia el monto desde el Administrador de anuncios para ver el costo por paciente. No se guarda.</p>}
          </div>

          <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <p className="px-5 pt-4 text-[11px] font-bold tracking-wide text-slate-400">Por origen</p>
            <table className="mt-2 w-full min-w-[680px] text-left">
              <thead><tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                <th className="px-5 py-2">Origen</th><th className="text-right">Horas pedidas</th><th className="text-right">Asistieron</th><th className="text-right">Nuevos</th><th className="text-right">Pagaron</th><th className="px-5 text-right">Pagado</th>
              </tr></thead>
              <tbody>
                {porOrigen.map(o => (
                  <tr key={o.clave} className="border-b border-slate-50 text-[12px] font-semibold tabular-nums text-slate-600">
                    <td className="px-5 py-2.5"><span className="font-bold text-[#071B39]">{o.nombre}</span><span className="block text-[11px] text-slate-400">{o.detalle}</span></td>
                    <td className="text-right">{o.solicitudes}</td>
                    <td className="text-right">{o.asistieron}</td>
                    <td className="text-right">{o.nuevos}</td>
                    <td className="text-right">{o.pagaron}</td>
                    <td className="px-5 text-right font-bold text-[#071B39]">{clp(o.pagado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 space-y-1.5 text-[11px] font-semibold text-slate-400">
            <p>Se cuentan las horas pedidas entre las fechas elegidas y todo lo que esos pacientes han pagado desde ese día hasta hoy, por cualquier tratamiento. No incluye pagos anulados ni saldo a favor.</p>
            <p>Un paciente antiguo también suma si pidió hora desde el anuncio: para ver solo lo que trajo de nuevo, mira Pacientes nuevos.</p>
            <p>No aparece quien vio el anuncio y después llamó o escribió por WhatsApp. El origen se guarda desde el 31-12-2026.</p>
            <p>El anuncio debe usar este link: <span className="select-all break-all font-bold text-slate-600">{linkAnuncio()}</span></p>
          </div>
        </>
      )}
    </div>
  )
}

function Kpi({ icon: Icon, label, valor, nota, destacado }: any) {
  return (
    <div className={`rounded-2xl border p-4 ${destacado ? 'border-[#071B39] bg-[#071B39] text-white' : 'border-slate-100 bg-white'}`}>
      <p className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide ${destacado ? 'text-[#0596AF]' : 'text-slate-400'}`}><Icon size={12} /> {label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${destacado ? 'text-white' : 'text-[#071B39]'}`}>{valor}</p>
      <p className={`mt-0.5 text-[11px] font-semibold ${destacado ? 'text-slate-300' : 'text-slate-400'}`}>{nota}</p>
    </div>
  )
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-[11px] font-bold text-slate-400">{label}</p>
      <p className="text-lg font-bold tabular-nums text-[#071B39]">{valor}</p>
    </div>
  )
}
