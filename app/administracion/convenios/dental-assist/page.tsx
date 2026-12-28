'use client'
// Dental Assist: atenciones de sus pacientes, qué falta cobrarle y registro de sus pagos (uno por paciente o varios juntos).
// Entran las prestaciones de las carpetas que llevan el nombre de una póliza del convenio (ej: "LIDER BCI" y "CLINICA LIDER BCI").
// Cada pago queda como pago normal del paciente: el doctor cobra según la regla general de la liquidación.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, Clock, Download, Loader2, Pencil, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'
import { asegurarMiCaja } from '@/lib/cajas'
import { descargarExcel } from '@/lib/excel'
import { xmlServicios } from '@/lib/servicioExcel'
import { normConvenio, type DatosServicio } from '@/lib/convenios'

const CONVENIO = 'Dental Assist'
const clp = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CL')}`
const METODOS = ['Transferencia', 'Efectivo', 'Tarjeta de Débito', 'Tarjeta de Crédito']
const REALIZADO = ['realizado', 'atendido', 'terminado', 'finalizado', 'completado']
const campo = 'mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#0596AF]'
const etiqueta = 'block min-w-0 text-left text-xs font-bold text-slate-600'
const nuevaClave = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
const limpio = (s: any) => String(s || '').split(' | ')[0].trim()
const pieza = (d: any) => (/^[1-8][1-8]$/.test(String(d ?? '')) ? `${String(d)[0]}.${String(d)[1]}` : d ? String(d) : '')
const dia = (f: string | null) => (f ? new Date(f).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) : '')
const mesDe = (f: string | null) => (f ? new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }).slice(0, 7) : '')
const nombreMes = (m: string) => { const t = new Date(`${m}-15T12:00:00`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1) }

type Item = { id: string; nombre: string; pieza: any; valor: number; abonado: number; deuda: number; realizada: boolean; fecha: string | null; doctor: string | null }
type Atencion = DatosServicio & { id: string; plan: string; paciente: any; items: Item[]; porCobrar: number; porRealizar: number; pagado: number; atrasado: number; dias: number; repetido: boolean }
type Filtro = 'cobrar' | 'atrasadas' | 'realizar' | 'pagadas' | 'todas'
const PLAZO = 30 // días desde la atención para avisar que Dental Assist no ha pagado
const diasDesde = (f: string) => Math.floor((Date.now() - new Date(f).getTime()) / 86400000)

export default function DentalAssistPage() {
  const { rol, user } = useRole() as any
  const [atenciones, setAtenciones] = useState<Atencion[]>([])
  const [polizas, setPolizas] = useState<string[]>([])
  const [doctores, setDoctores] = useState<Record<string, string>>({})
  const [bancos, setBancos] = useState<string[]>([])
  const [cargando, setCargando] = useState(true), [error, setError] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('cobrar'), [mes, setMes] = useState(''), [poliza, setPoliza] = useState(''), [buscar, setBuscar] = useState('')
  const [abierto, setAbierto] = useState<string | null>(null), [editando, setEditando] = useState<string | null>(null), [marcados, setMarcados] = useState<Set<string>>(new Set()), [exportando, setExportando] = useState(false)

  useEffect(() => {
    supabase.from('perfiles').select('id, nombre_completo').then(({ data }) => setDoctores(Object.fromEntries((data || []).map((p: any) => [p.id, p.nombre_completo]))))
    supabase.from('bancos').select('nombre').eq('activo', true).order('nombre').then(({ data }) => setBancos((data || []).map((b: any) => b.nombre)))
  }, [])

  const cargar = useCallback(async () => {
    setCargando(true); setError('')
    try {
      const { data: convs, error: e0 } = await supabase.from('convenios').select('nombre_convenio, polizas'); if (e0) throw e0
      const pol: string[] = convs?.find((c: any) => normConvenio(c.nombre_convenio) === normConvenio(CONVENIO))?.polizas || []
      setPolizas(pol)
      const prest: string[] = []
      for (const p of pol) { const { data, error } = await supabase.from('prestaciones').select('id').ilike('Nombre Categoria', `%${p}%`); if (error) throw error; prest.push(...(data || []).map((x: any) => x.id)) }
      const ids = [...new Set(prest)], filas: any[] = []
      for (let k = 0; k < ids.length; k += 100) for (let desde = 0; ; desde += 1000) {
        const { data, error } = await supabase.from('presupuesto_items')
          .select('id, presupuesto_id, nombre_prestacion, observacion, diente_id, precio_pactado, abonado, estado, profesional_id, presupuestos!inner(id, paciente_id, nombre_tratamiento, estado, created_at, poliza, tipo_urgencia, id_servicio)')
          .in('prestacion_id', ids.slice(k, k + 100)).order('id').range(desde, desde + 999)
        if (error) throw error
        filas.push(...(data || [])); if ((data || []).length < 1000) break
      }
      const validas = filas.filter(i => Number(i.precio_pactado || 0) > 0 && String(i.estado || '').toLowerCase() !== 'cancelada' && !String(i.presupuestos?.estado || '').toLowerCase().includes('anul'))
      const pids = [...new Set(validas.map(i => i.presupuestos.paciente_id).filter(Boolean))], pacs = new Map<string, any>()
      for (let k = 0; k < pids.length; k += 150) { const { data, error } = await supabase.from('pacientes').select('id, nombre, apellido, rut, prevision, poliza, tipo_urgencia, id_servicio').in('id', pids.slice(k, k + 150)); if (error) throw error; (data || []).forEach((p: any) => pacs.set(p.id, p)) }
      const m = new Map<string, Atencion>()
      for (const i of validas) {
        const pl = i.presupuestos, pa = pacs.get(pl.paciente_id); if (!pa) continue
        const a: Atencion = m.get(pl.id) || { id: pl.id, plan: pl.nombre_tratamiento || 'Plan de tratamiento', paciente: pa, poliza: pl.poliza || pa.poliza || '', tipo_urgencia: pl.tipo_urgencia || pa.tipo_urgencia || '', id_servicio: pl.id_servicio || pa.id_servicio || '', items: [], porCobrar: 0, porRealizar: 0, pagado: 0, atrasado: 0, dias: 0, repetido: false }
        const fecha: string | null = String(i.observacion || '').match(/EvoFec: *([^|]+)/)?.[1]?.trim() || null
        const valor = Number(i.precio_pactado || 0), abonado = Number(i.abonado || 0), realizada = REALIZADO.includes(String(i.estado || '').toLowerCase()), deuda = Math.max(0, valor - abonado)
        a.items.push({ id: i.id, nombre: limpio(i.nombre_prestacion), pieza: i.diente_id, valor, abonado, deuda, realizada, doctor: i.profesional_id, fecha })
        if (realizada && deuda > 0 && fecha) { const n = diasDesde(fecha); a.dias = Math.max(a.dias, n); if (n > PLAZO) a.atrasado += deuda }
        a.pagado += abonado; if (realizada) a.porCobrar += deuda; else a.porRealizar += deuda
        m.set(pl.id, a)
      }
      const lista = [...m.values()], veces = new Map<string, number>()
      for (const a of lista) if (a.id_servicio) veces.set(a.id_servicio.toLowerCase(), (veces.get(a.id_servicio.toLowerCase()) || 0) + 1)
      for (const a of lista) a.repetido = (veces.get(a.id_servicio.toLowerCase()) || 0) > 1
      const ultima = (a: Atencion) => a.items.map(i => i.fecha || '').sort().at(-1) || ''
      setAtenciones(lista.sort((a, b) => ultima(b).localeCompare(ultima(a)) || String(a.paciente.apellido).localeCompare(String(b.paciente.apellido))))
      // Lo que ya no se debe deja de estar marcado
      const deben = new Set(lista.flatMap(a => a.items.filter(i => i.deuda > 0).map(i => i.id))); setMarcados(s => new Set([...s].filter(x => deben.has(x))))
    } catch (e: any) { console.error(e); setError(e?.message || 'Error de conexión') } finally { setCargando(false) }
  }, [])
  useEffect(() => { if (rol === 'ADMIN') cargar() }, [cargar, rol])

  const meses = useMemo(() => [...new Set(atenciones.flatMap(a => a.items.map(i => mesDe(i.fecha))).filter(Boolean))].sort().reverse(), [atenciones])
  // El mes, la póliza y la búsqueda cambian los totales; las pestañas solo eligen qué ver
  const base = useMemo(() => { const t = buscar.trim().toLowerCase(); return atenciones.filter(a => (!mes || a.items.some(i => mesDe(i.fecha) === mes)) && (!poliza || a.poliza === poliza) && (!t || `${a.paciente.nombre} ${a.paciente.apellido} ${a.paciente.rut || ''} ${a.id_servicio}`.toLowerCase().includes(t))) }, [atenciones, mes, poliza, buscar])
  const es: Record<Filtro, (a: Atencion) => boolean> = { cobrar: a => a.porCobrar > 0, atrasadas: a => a.atrasado > 0, realizar: a => a.porRealizar > 0, pagadas: a => a.porCobrar + a.porRealizar === 0, todas: () => true }
  const vista = base.filter(es[filtro]).sort((a, b) => filtro === 'atrasadas' ? b.dias - a.dias : 0), atrasadas = base.filter(es.atrasadas), suma = (k: 'porCobrar' | 'porRealizar' | 'pagado' | 'atrasado') => base.reduce((s, a) => s + a[k], 0), sinId = base.filter(a => !a.id_servicio).length
  const elegidas = atenciones.map(a => ({ a, items: a.items.filter(i => marcados.has(i.id) && i.deuda > 0) })).filter(x => x.items.length)
  const marcar = (ids: string[], si: boolean) => setMarcados(s => { const n = new Set(s); ids.forEach(x => si ? n.add(x) : n.delete(x)); return n })
  const cobrables = (a: Atencion) => a.items.filter(i => i.realizada && i.deuda > 0).map(i => i.id), todos = vista.flatMap(cobrables)

  const exportar = async () => {
    setExportando(true)
    try {
      const ids = vista.flatMap(a => a.items.map(i => i.id)), bol = new Map<string, Set<string>>()
      for (let k = 0; k < ids.length; k += 150) { const { data, error } = await supabase.from('pagos').select('item_id, numero_boleta').in('item_id', ids.slice(k, k + 150)).or('estado.is.null,estado.neq.Anulado'); if (error) throw error; for (const p of data || []) if (p.numero_boleta) (bol.get(p.item_id) || bol.set(p.item_id, new Set()).get(p.item_id)!).add(p.numero_boleta) }
      // Con "Por cobrar" van solo las prestaciones que se cobran; en las otras pestañas, todas
      const filas = vista.flatMap(a => a.items.filter(i => (filtro === 'cobrar' ? i.realizada && i.deuda > 0 : filtro === 'atrasadas' ? i.realizada && i.deuda > 0 && !!i.fecha && diasDesde(i.fecha) > PLAZO : filtro === 'realizar' ? !i.realizada && i.deuda > 0 : true) && (!mes || mesDe(i.fecha) === mes)).map(i => ({
        fecha: dia(i.fecha), paciente: `${a.paciente.nombre} ${a.paciente.apellido}`.trim(), rut: a.paciente.rut || '', poliza: a.poliza, urgencia: a.tipo_urgencia, servicio: a.id_servicio, prestacion: i.nombre, pieza: pieza(i.pieza), dias: i.realizada && i.deuda > 0 && i.fecha ? diasDesde(i.fecha) : null,
        doctor: (i.doctor && doctores[i.doctor]) || '', valor: i.valor, pagado: i.abonado, boleta: [...(bol.get(i.id) || [])].join(', '), estado: i.deuda <= 0 ? 'Pagada' : i.realizada ? 'Por cobrar' : 'Por realizar' })))
      const nombre = { cobrar: 'Por cobrar', atrasadas: 'Atrasadas', realizar: 'Por realizar', pagadas: 'Pagadas', todas: 'Todas' }[filtro]
      descargarExcel(xmlServicios({ convenio: CONVENIO, detalle: `${nombre}${mes ? ` · ${nombreMes(mes)}` : ''}${poliza ? ` · ${poliza}` : ''} · al ${new Date().toLocaleDateString('es-CL')}`, filas }), `Dental_Assist_${nombre.replace(' ', '_')}_${mes || new Date().toLocaleDateString('en-CA')}`)
    } catch (e: any) { toast.error('No se pudo generar el Excel', { description: e?.message }) } finally { setExportando(false) }
  }

  if (rol && rol !== 'ADMIN') return <div className="p-10 text-sm font-bold text-slate-600">Solo administración puede ver esta página.</div>
  const dato = (t: string, v: string, n: string, c = 'text-[#071B39]') => <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold text-slate-600">{t}</p><p className={`mt-1 text-xl font-bold sm:text-2xl ${c}`}>{v}</p><p className="text-xs font-medium text-slate-600">{n}</p></div>
  const cuantas = (n: number) => `${n} ${n === 1 ? 'atención' : 'atenciones'}`

  return (
    <div className="mx-auto max-w-5xl p-4 pb-28 text-left md:p-6 md:pb-28">
      <Link href="/administracion/convenios" className="mb-3 inline-flex min-h-10 items-center gap-1 text-xs font-bold text-slate-600 hover:text-[#047C91]"><ChevronLeft size={14} /> Convenios</Link>
      <h1 className="text-2xl font-bold text-[#071B39] md:text-3xl">Dental Assist</h1>
      <p className="mt-1 max-w-2xl text-sm font-medium text-slate-600">Lo que Dental Assist debe pagar por sus pacientes. Al registrar un pago queda en la ficha del paciente y en tu caja. El doctor lo recibe en su liquidación cuando la prestación está realizada y pagada al 100%.</p>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {dato('Por cobrar', clp(suma('porCobrar')), cuantas(base.filter(es.cobrar).length), 'text-rose-700')}
        {dato('Por realizar', clp(suma('porRealizar')), cuantas(base.filter(es.realizar).length))}
        {dato('Pagado', clp(suma('pagado')), cuantas(base.filter(a => a.pagado > 0).length), 'text-emerald-700')}
        {dato('Sin ID de servicio', String(sinId), sinId ? 'Complétalos antes de cobrar' : 'Todo completo', sinId ? 'text-amber-700' : 'text-[#071B39]')}
      </div>

      {atrasadas.length > 0 && filtro !== 'atrasadas' && <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4"><AlertTriangle size={20} className="shrink-0 text-rose-700" /><p className="min-w-0 flex-1 text-sm font-semibold text-rose-900"><b>{clp(suma('atrasado'))} atrasados.</b> {atrasadas.length === 1 ? '1 atención lleva' : `${atrasadas.length} atenciones llevan`} más de {PLAZO} días sin pagarse; la más antigua, {Math.max(...atrasadas.map(a => a.dias))} días.</p><button type="button" onClick={() => setFiltro('atrasadas')} className="min-h-11 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800">Ver atrasadas</button></div>}

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="relative min-w-[220px] flex-1"><span className="sr-only">Buscar</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Paciente, RUT o ID de servicio" className={`${campo} !mt-0 pl-9`} /></label>
        <select aria-label="Mes de atención" value={mes} onChange={e => setMes(e.target.value)} className={`${campo} !mt-0 !w-auto`}><option value="">Todos los meses</option>{meses.map(m => <option key={m} value={m}>{nombreMes(m)}</option>)}</select>
        {polizas.length > 1 && <select aria-label="Póliza" value={poliza} onChange={e => setPoliza(e.target.value)} className={`${campo} !mt-0 !w-auto`}><option value="">Todas las pólizas</option>{polizas.map(p => <option key={p}>{p}</option>)}</select>}
        <button type="button" onClick={exportar} disabled={exportando || cargando || !vista.length} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FCB62C] px-4 text-sm font-bold text-[#071B39] hover:bg-[#F2A817] disabled:opacity-50">{exportando ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Descargar Excel</button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 sm:grid-cols-5" role="group" aria-label="Qué ver">{([['cobrar', 'Por cobrar'], ['atrasadas', 'Atrasadas'], ['realizar', 'Por realizar'], ['pagadas', 'Pagadas'], ['todas', 'Todas']] as [Filtro, string][]).map(([k, n]) => <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)} className={`min-h-10 rounded-lg px-2 text-sm font-bold ${filtro === k ? 'bg-white text-[#036477] shadow-sm' : 'text-slate-700'}`}>{n} ({base.filter(es[k]).length})</button>)}</div>
      {(filtro === 'cobrar' || filtro === 'atrasadas') && todos.length > 0 && <label className="mt-3 flex min-h-11 w-fit cursor-pointer items-center gap-3 px-1 text-sm font-bold text-slate-700"><input type="checkbox" className="h-5 w-5 accent-[#047C91]" checked={todos.every(x => marcados.has(x))} onChange={e => marcar(todos, e.target.checked)} /> Marcar todas para registrar su pago</label>}

      <div className="mt-3 space-y-3">
        {cargando && !atenciones.length ? <p role="status" className="flex items-center gap-2 p-6 text-sm font-semibold text-slate-600"><Loader2 size={16} className="animate-spin" /> Cargando</p>
          : error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-semibold text-rose-800">No se pudieron cargar las atenciones. {error} <button type="button" onClick={cargar} className="ml-2 min-h-10 underline">Reintentar</button></div>
          : !vista.length && <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm font-medium text-slate-600">{!polizas.length ? 'Dental Assist no tiene pólizas. Agrégalas en Administración, Convenios.' : atenciones.length ? 'No hay atenciones con estos filtros.' : `Todavía no hay atenciones. Aparecen solas al agregar a un paciente prestaciones de las carpetas de ${polizas.join(', ')}.`}</p>}
        {vista.map(a => { const c = cobrables(a), ver = abierto === a.id; return (
          <div key={a.id} className="rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-start gap-3 p-4">
              {c.length > 0 && <input type="checkbox" aria-label={`Marcar a ${a.paciente.nombre} ${a.paciente.apellido}`} className="mt-1 h-5 w-5 shrink-0 accent-[#047C91]" checked={c.every(x => marcados.has(x))} onChange={e => marcar(c, e.target.checked)} />}
              <button type="button" aria-expanded={ver} onClick={() => setAbierto(ver ? null : a.id)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                <span className="min-w-0 flex-1"><b className="block break-words text-sm text-[#071B39]">{a.paciente.nombre} {a.paciente.apellido}</b>
                  <span className="block text-xs font-medium text-slate-600">{[a.paciente.rut || 'Sin RUT', a.poliza || 'Sin póliza', a.tipo_urgencia].filter(Boolean).join(' · ')}</span>
                  <span className={`mt-1 flex items-center gap-1 text-xs font-bold ${a.id_servicio && !a.repetido ? 'text-slate-700' : 'text-amber-800'}`}>{(!a.id_servicio || a.repetido) && <AlertTriangle size={13} className="shrink-0" />}{a.id_servicio ? `ID ${a.id_servicio}${a.repetido ? ' (repetido en otra atención)' : ''}` : 'Falta el ID de servicio'}</span>
                  {normConvenio(a.paciente.prevision) !== normConvenio(CONVENIO) && <span className="mt-1 flex items-center gap-1 text-xs font-bold text-amber-800"><AlertTriangle size={13} className="shrink-0" /> Su perfil no tiene el convenio Dental Assist</span>}</span>
                <span className="shrink-0 text-right"><b className={`block text-base ${a.porCobrar > 0 ? 'text-rose-700' : a.porRealizar > 0 ? 'text-slate-800' : 'text-emerald-700'}`}>{clp(a.porCobrar || a.porRealizar || a.pagado)}</b><span className="block text-xs font-medium text-slate-600">{a.porCobrar > 0 ? 'por cobrar' : a.porRealizar > 0 ? 'por realizar' : 'pagado'}</span>{a.atrasado > 0 && <span className="mt-1 inline-block rounded-md bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-800">{a.dias} días</span>}</span>
                <ChevronDown size={18} className={`mt-1 shrink-0 text-slate-500 transition ${ver ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {ver && <div className="border-t border-slate-200 bg-slate-50 p-4">
              <ul className="space-y-2">{a.items.map(i => <li key={i.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                {i.deuda > 0 && <input type="checkbox" aria-label={`Marcar ${i.nombre}`} className="mt-0.5 h-5 w-5 shrink-0 accent-[#047C91]" checked={marcados.has(i.id)} onChange={e => marcar([i.id], e.target.checked)} />}
                <div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-slate-900">{i.nombre}{i.pieza ? ` (${pieza(i.pieza)})` : ''}</p><p className="text-xs font-medium text-slate-600">{[(i.doctor && doctores[i.doctor]) || 'Sin doctor', dia(i.fecha)].filter(Boolean).join(' · ')}</p>
                  <p className={`mt-0.5 flex items-center gap-1 text-xs font-bold ${i.deuda <= 0 ? 'text-emerald-700' : i.realizada ? 'text-rose-700' : 'text-slate-700'}`}>{i.deuda <= 0 ? <CheckCircle2 size={13} /> : <Clock size={13} />}{i.deuda <= 0 ? (i.realizada ? 'Pagada' : 'Pagada, falta realizar') : i.realizada ? 'Realizada, por cobrar' : 'Por realizar'}</p></div>
                <div className="shrink-0 text-right"><b className="text-sm text-slate-900">{clp(i.valor)}</b>{i.abonado > 0 && i.deuda > 0 && <p className="text-xs font-medium text-slate-600">falta {clp(i.deuda)}</p>}</div></li>)}</ul>
              {editando === a.id ? <EditarServicio a={a} polizas={polizas} user={user} onListo={() => { setEditando(null); cargar() }} onCancelar={() => setEditando(null)} />
                : <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => setEditando(a.id)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:border-[#0596AF]"><Pencil size={15} /> Cambiar póliza, urgencia o ID</button><Link href={`/pacientes/${a.paciente.id}/tratamientos/${a.id}`} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-bold text-[#036477] underline">Ver el plan</Link></div>}
            </div>}
          </div>) })}
      </div>
      {elegidas.length > 0 && <Pago elegidas={elegidas} doctores={doctores} bancos={bancos} user={user} onListo={cargar} onQuitar={() => setMarcados(new Set())} />}
    </div>
  )
}

function EditarServicio({ a, polizas, user, onListo, onCancelar }: { a: Atencion; polizas: string[]; user: any; onListo: () => void; onCancelar: () => void }) {
  const [d, setD] = useState<DatosServicio>({ poliza: a.poliza, tipo_urgencia: a.tipo_urgencia, id_servicio: a.id_servicio }), [guardando, setGuardando] = useState(false)
  const opciones = d.poliza && !polizas.includes(d.poliza) ? [...polizas, d.poliza] : polizas
  const guardar = async () => {
    setGuardando(true)
    const nuevo = { poliza: d.poliza || null, tipo_urgencia: d.tipo_urgencia.trim() || null, id_servicio: d.id_servicio.trim() || null }
    const { error } = await supabase.from('presupuestos').update(nuevo).eq('id', a.id)
    if (error) { setGuardando(false); return toast.error('No se pudo guardar', { description: error.message }) }
    await supabase.from('auditoria_clinica').insert([{ usuario_id: user?.id, accion: 'UPDATE / SERVICIO CONVENIO', tabla: 'presupuestos', registro_afectado_id: a.id, paciente_id: a.paciente.id, detalles: `Cambió los datos de Dental Assist de una atención de ${a.paciente.nombre} ${a.paciente.apellido}.`, datos_anteriores: { poliza: a.poliza, tipo_urgencia: a.tipo_urgencia, id_servicio: a.id_servicio }, datos_nuevos: nuevo }])
    toast.success('Datos guardados'); onListo()
  }
  return <form onSubmit={e => { e.preventDefault(); guardar() }} className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={etiqueta}>Póliza<select className={campo} value={d.poliza} onChange={e => setD({ ...d, poliza: e.target.value })}><option value="">Elegir póliza</option>{opciones.map(p => <option key={p}>{p}</option>)}</select></label>
      <label className={etiqueta}>Tipo de urgencia<input className={campo} value={d.tipo_urgencia} onChange={e => setD({ ...d, tipo_urgencia: e.target.value })} /></label>
      <label className={etiqueta}>ID de servicio<input className={campo} value={d.id_servicio} onChange={e => setD({ ...d, id_servicio: e.target.value })} /></label></div>
    <p className="mt-2 text-xs font-medium text-slate-600">Cambia solo esta atención, no el perfil del paciente.</p>
    <div className="mt-3 flex gap-2"><button type="submit" disabled={guardando} className="min-h-11 rounded-xl bg-[#047C91] px-5 text-sm font-bold text-white disabled:opacity-50">{guardando ? 'Guardando' : 'Guardar'}</button><button type="button" onClick={onCancelar} className="min-h-11 px-3 text-sm font-bold text-slate-700">Cancelar</button></div>
  </form>
}

function Pago({ elegidas, doctores, bancos, user, onListo, onQuitar }: { elegidas: { a: Atencion; items: Item[] }[]; doctores: Record<string, string>; bancos: string[]; user: any; onListo: () => Promise<void>; onQuitar: () => void }) {
  const [metodo, setMetodo] = useState('Transferencia'), [banco, setBanco] = useState(''), [ref, setRef] = useState(''), [boleta, setBoleta] = useState(''), [nota, setNota] = useState(''), [guardando, setGuardando] = useState(false)
  const claves = useRef(new Map<string, string>()) // la clave evita pagar dos veces si se corta internet y se reintenta
  const items = elegidas.flatMap(x => x.items), total = items.reduce((s, i) => s + i.deuda, 0), sinId = elegidas.filter(x => !x.a.id_servicio).length, pacientes = new Set(elegidas.map(x => x.a.paciente.id)).size, faltan = items.filter(i => !i.realizada).length

  const registrar = async () => {
    if (guardando) return
    if (!boleta.trim()) return toast.error('Ingresa el N° de boleta o factura')
    if (metodo === 'Transferencia' && (!banco || !ref.trim())) return toast.error('Ingresa el banco y el N° de transferencia')
    if (!user?.id) return toast.error('Sesión no válida')
    setGuardando(true)
    let listos = 0; const grupos = new Map<string, { a: Atencion; i: Item }[]>()
    for (const { a, items } of elegidas) for (const i of items) (grupos.get(a.paciente.id) || grupos.set(a.paciente.id, []).get(a.paciente.id)!).push({ a, i })
    try {
      const { caja, recienAbierta } = await asegurarMiCaja(user.id, user.email || 'Administración')
      if (recienAbierta) toast.info(`Se abrió tu caja #${caja.numero_caja}. El pago quedará en ella.`)
      const fecha = new Date().toISOString()
      for (const [paciente, l] of grupos) {
        const lineas = l.map(({ a, i }) => ({ paciente_id: paciente, monto: Math.round(i.deuda), metodo_pago: metodo, numero_boleta: boleta.trim(), numero_referencia: metodo === 'Transferencia' ? `${banco} - Ref: ${ref.trim()}` : null, profesional_id: i.doctor, item_id: i.id, fecha_pago: fecha,
          comentario: JSON.stringify([{ id: i.id, prestacion: i.nombre, diente: i.pieza, precio: i.valor, doctor: (i.doctor && doctores[i.doctor]) || '-', abonado_ahora: Math.round(i.deuda) }]), nota: `Pago ${CONVENIO}${a.id_servicio ? ` · ID ${a.id_servicio}` : ''}${nota.trim() ? ` · ${nota.trim()}` : ''}`, caja_id: caja.id }))
        const huella = JSON.stringify(lineas.map(({ fecha_pago, ...r }) => r)); if (!claves.current.has(huella)) claves.current.set(huella, nuevaClave())
        const { error } = await supabase.rpc('registrar_pago', { p_lineas: lineas, p_saldo_usado: 0, p_clave: claves.current.get(huella) })
        if (error) throw error
        claves.current.delete(huella); listos++
      }
      toast.success(`Pago registrado: ${clp(total)}`, { description: `${items.length} prestaciones de ${pacientes} ${pacientes === 1 ? 'paciente' : 'pacientes'}` })
      setRef(''); setBoleta(''); setNota('')
    } catch (e: any) {
      toast.error(listos ? `Se registró el pago de ${listos} de ${grupos.size} pacientes` : 'No se pudo registrar el pago', { description: `${listos ? 'Los que faltan siguen marcados: vuelve a apretar Registrar pago. ' : ''}${e?.message || ''}`, duration: 10000 })
    } finally { await onListo(); setGuardando(false) }
  }
  return <section aria-label="Registrar pago" className="mt-5 rounded-2xl border-2 border-[#0596AF] bg-white p-4 md:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold text-[#071B39]">Registrar pago de Dental Assist</h2><button type="button" onClick={onQuitar} className="min-h-10 text-sm font-bold text-slate-700 underline">Desmarcar todo</button></div>
    <p className="text-sm font-medium text-slate-600">{items.length} {items.length === 1 ? 'prestación' : 'prestaciones'} de {pacientes} {pacientes === 1 ? 'paciente' : 'pacientes'}. Cada una queda pagada completa; si no pagaron alguna, desmárcala.</p>
    {(sinId > 0 || faltan > 0) && <p className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> {[sinId > 0 && `${sinId} sin ID de servicio.`, faltan > 0 && `${faltan} todavía sin realizar.`].filter(Boolean).join(' ')}</p>}
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className={etiqueta}>Forma de pago<select className={campo} value={metodo} onChange={e => setMetodo(e.target.value)}>{METODOS.map(m => <option key={m}>{m}</option>)}</select></label>
      {metodo === 'Transferencia' && <><label className={etiqueta}>Banco<select className={campo} value={banco} onChange={e => setBanco(e.target.value)}><option value="">Elegir banco</option>{bancos.map(b => <option key={b}>{b}</option>)}</select></label><label className={etiqueta}>N° de transferencia<input className={campo} value={ref} onChange={e => setRef(e.target.value)} /></label></>}
      <label className={etiqueta}>N° de boleta o factura<input className={campo} value={boleta} onChange={e => setBoleta(e.target.value)} /></label>
      <label className={etiqueta}>Nota (opcional)<input className={campo} value={nota} onChange={e => setNota(e.target.value)} /></label></div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-bold text-slate-700">Total <span className="text-xl text-[#071B39]">{clp(total)}</span></p><button type="button" onClick={registrar} disabled={guardando} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#071B39] px-6 sm:w-auto text-sm font-bold text-white disabled:opacity-50">{guardando && <Loader2 size={16} className="animate-spin" />} Registrar pago</button></div>
  </section>
}
