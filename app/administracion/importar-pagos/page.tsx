'use client'
// Carga del historial de pagos de Dentalink a una tabla de solo consulta (pagos_dentalink). Nunca escribe en "pagos".
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Pause, Upload } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'
import { leerXlsx, leerZip } from '@/lib/zip'
import { cruzarPagos, filaPago, leerPagos, type CrucePago, type FichaPago, type PagoAntiguo, type PlanDentalink } from '@/lib/importarPagos'

type Tarea = { pago: PagoAntiguo; paciente: string }
const POR_TANDA = 300
const num = (n: number) => n.toLocaleString('es-CL'), plata = (n: number) => `$${num(n)}`, dia = (f: string) => f.split('-').reverse().join('-')
const nombreFicha = (f: FichaPago) => `${f.nombre || ''} ${f.apellido || ''}`.trim()
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms))
const suma = (l: { monto: number }[]) => l.reduce((s, p) => s + p.monto, 0)

async function todas<T>(tabla: string, columnas: string, orden = 'id'): Promise<T[]> {
  const r: T[] = []
  for (let d = 0; ; d += 1000) { const { data, error } = await supabase.from(tabla).select(columnas).order(orden).range(d, d + 999); if (error) throw error; r.push(...((data || []) as T[])); if ((data || []).length < 1000) return r }
}

export default function ImportarPagosPage() {
  const { user } = useRole() as any
  const [cruces, setCruces] = useState<CrucePago[]>([]), [cargados, setCargados] = useState<Set<number>>(new Set()), [ocupado, setOcupado] = useState('')
  const [elegidas, setElegidas] = useState<Record<number, string>>({}) // paciente dudoso → ficha confirmada
  const [corriendo, setCorriendo] = useState(false), [avance, setAvance] = useState({ listos: 0, total: 0 }), [prueba, setPrueba] = useState<{ id: string; nombre: string; n: number }[]>([])
  const parar = useRef(false)
  useEffect(() => { if (!corriendo) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f) }, [corriendo])

  async function abrir(l: FileList | null) {
    if (!l?.length) return
    const archivos = Array.from(l); setOcupado('Leyendo los Excel…'); await dormir(50); let paso = 'No se pudo leer el archivo'
    try {
      const hojas: string[][][] = [], esPagos = (n: string) => /(^|\/)pagos[^/]*\.xlsx$/i.test(n)
      for (const f of archivos) {
        // Se copia completo a la memoria primero: si el archivo está abierto en Excel o solo en la nube, se avisa aquí
        const datos = await f.arrayBuffer().then(b => new Uint8Array(b), () => { throw new Error(`El computador no dejó leer "${f.name}". Ciérralo si está abierto en Excel, cópialo al Escritorio y elígelo de nuevo.`) })
        if (/\.zip$/i.test(f.name)) { const e = (await leerZip(datos)).filter(x => esPagos(x.ruta)); if (!e.length) throw new Error('En el ZIP no hay archivos de pagos (pagos_0.xlsx, pagos_1.xlsx…)'); for (const x of e) hojas.push(await leerXlsx(await x.bytes())) }
        else hojas.push(await leerXlsx(datos))
      }
      const { pagos, ruts } = leerPagos(hojas); if (!pagos.length) throw new Error('No se encontraron pagos en el archivo')
      setOcupado('Cruzando con las fichas…'); paso = 'No se pudieron consultar las fichas'
      const [fichas, planes, ya] = await Promise.all([todas<FichaPago>('pacientes', 'id, rut, nombre, apellido'), todas<PlanDentalink>('presupuestos', 'id, id_dentalink, paciente_id'), todas<{ numero: number }>('pagos_dentalink', 'numero', 'numero')])
      setCargados(new Set(ya.map(x => x.numero))); setCruces(cruzarPagos(pagos, ruts, fichas, planes.filter(p => p.id_dentalink != null))); setElegidas({}); setPrueba([])
    } catch (e: any) { toast.error(paso, { description: e?.message, duration: 12000 }) } finally { setOcupado('') }
  }

  const r = useMemo(() => {
    const tareas: Tarea[] = [], todos = cruces.flatMap(c => c.pagos), de = (e: CrucePago['estado']) => cruces.filter(c => c.estado === e); let ya = 0
    for (const c of cruces) {
      const id = c.estado === 'seguro' ? c.opciones[0].id : elegidas[c.nr]
      for (const pago of c.pagos) if (cargados.has(pago.numero)) ya++; else if (id) tareas.push({ pago, paciente: id })
    }
    const fechas = todos.map(p => p.fecha).sort()
    return { tareas, ya, todos, desde: fechas[0], hasta: fechas[fechas.length - 1], seguros: de('seguro'), dudosos: de('dudoso').filter(c => c.pagos.some(p => !cargados.has(p.numero))), sinFicha: de('sin_ficha') }
  }, [cruces, elegidas, cargados])

  async function correr(tareas: Tarea[], esPrueba: boolean) {
    if (!tareas.length) return
    parar.current = false; setCorriendo(true); setAvance({ listos: 0, total: tareas.length }); const hechos: Tarea[] = []; let falla = ''
    for (let i = 0; i < tareas.length && !parar.current && !falla; i += POR_TANDA) {
      const tanda = tareas.slice(i, i + POR_TANDA)
      for (let intento = 0; ; intento++) {
        // Si una tanda quedó a medias o se repite, los que ya están (mismo N° de pago) se saltan
        const { error } = await supabase.from('pagos_dentalink').upsert(tanda.map(t => filaPago(t.pago, t.paciente)), { onConflict: 'numero', ignoreDuplicates: true })
        if (!error) { hechos.push(...tanda); break }
        if (intento >= 3 || /^(42|23|22|PGRST)/.test(error.code || '')) { falla = error.message; break }
        await dormir(1500 * 2 ** intento)
      }
      setAvance({ listos: hechos.length, total: tareas.length })
    }
    setCargados(s => new Set([...s, ...hechos.map(t => t.pago.numero)])); setCorriendo(false)
    if (esPrueba) { const m = new Map<string, { id: string; nombre: string; n: number }>(); for (const t of hechos) { const x = m.get(t.paciente) || { id: t.paciente, nombre: t.pago.nombre_dentalink, n: 0 }; x.n++; m.set(t.paciente, x) } setPrueba([...m.values()]) }
    if (hechos.length) {
      const { error } = await supabase.from('auditoria_clinica').insert([{ usuario_id: user?.id || null, accion: 'INSERT / IMPORTAR PAGOS DENTALINK', tabla: 'pagos_dentalink', detalles: `Cargó ${hechos.length} pagos antiguos de Dentalink (${plata(suma(hechos.map(t => t.pago)))}) de ${new Set(hechos.map(t => t.paciente)).size} pacientes. Solo consulta.` }]); if (error) console.error(error)
      toast.success(`${num(hechos.length)} pagos cargados`)
    }
    if (falla) toast.error('La carga se detuvo', { description: `${falla}. Puedes seguir donde quedó.`, duration: 20000 })
  }
  const cincoPacientes = () => { const p = [...new Set(r.tareas.map(t => t.paciente))].slice(0, 5); return r.tareas.filter(t => p.includes(t.paciente)) }

  const caja = 'rounded-2xl border border-slate-200 bg-white p-4 md:p-5', boton = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50'
  const quieto = !!ocupado || corriendo, pct = avance.total ? Math.round((avance.listos / avance.total) * 100) : 0
  const pagosDe = (n: number) => `${num(n)} ${n === 1 ? 'pago' : 'pagos'}`
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-28 text-left md:p-8">
      <header><h1 className="text-2xl font-bold text-slate-900">Importar pagos de Dentalink</h1><p className="mt-1 text-sm font-medium text-slate-600">Quedan en la ficha de cada paciente, en Pagos, solo para consultar. No cambian saldos a favor, deudas, cajas ni liquidaciones.</p></header>

      <section className={caja}>
        <h2 className="text-base font-bold text-slate-900">1. Archivo de Dentalink</h2>
        <p className="mt-1 text-sm font-medium text-slate-600">Elige el ZIP completo o los Excel de pagos (pagos_0, pagos_1). Hazlo desde un computador: son archivos grandes.</p>
        <label className={`${boton} mt-3 border border-slate-300 text-slate-700 ${quieto ? 'pointer-events-none opacity-50' : ''}`}><FileSpreadsheet size={18} /> {cruces.length ? 'Cambiar archivo' : 'Elegir archivo'}<input type="file" accept=".zip,.xlsx" multiple className="sr-only" disabled={quieto} onChange={e => { const l = e.target.files; abrir(l).finally(() => { e.target.value = '' }) }} /></label>
        {ocupado && <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-600"><Loader2 size={18} className="animate-spin" /> {ocupado}</p>}
        {cruces.length > 0 && <>
          <p className="mt-4 text-sm font-medium text-slate-600"><strong className="text-slate-900">{pagosDe(r.todos.length)}</strong> por <strong className="text-slate-900">{plata(suma(r.todos))}</strong>, del {dia(r.desde)} al {dia(r.hasta)}.</p>
          <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">{([['Pacientes que calzan', r.seguros, 'text-emerald-700'], ['Por confirmar', r.dudosos.filter(c => !elegidas[c.nr]), 'text-amber-700'], ['Sin ficha en el sistema', r.sinFicha, 'text-slate-700']] as const).map(([t, l, c]) => <div key={t} className="rounded-xl bg-slate-50 p-3"><dt className="text-xs font-semibold text-slate-600">{t}</dt><dd className={`text-xl font-bold ${c}`}>{num(l.length)} <span className="text-xs font-semibold">· {pagosDe(l.reduce((s, x) => s + x.pagos.length, 0))}</span></dd></div>)}</dl>
        </>}
      </section>

      {cruces.length > 0 && <section className={caja}>
        <h2 className="text-base font-bold text-slate-900">2. Cargar</h2>
        <p className="mt-1 text-sm font-medium text-slate-600"><strong className="text-slate-900">{num(r.tareas.length)}</strong> listos para cargar · {num(r.ya)} ya estaban</p>
        {corriendo ? <div className="mt-4" role="status">
          <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#047C91]" style={{ width: `${pct}%` }} /></div>
          <p className="mt-2 text-sm font-semibold text-slate-700">{num(avance.listos)} de {num(avance.total)} ({pct}%)</p>
          <button onClick={() => { parar.current = true }} className={`${boton} mt-3 border border-slate-300 text-slate-700`}><Pause size={18} /> Detener</button>
        </div> : <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={!r.tareas.length || quieto} onClick={() => correr(cincoPacientes(), true)} className={`${boton} border border-[#047C91] text-[#036477]`}>Probar con 5 pacientes</button>
          <button disabled={!r.tareas.length || quieto} onClick={() => { if (window.confirm(`Se cargarán ${num(r.tareas.length)} pagos antiguos, solo para consultar. ¿Continuar?`)) correr(r.tareas, false) }} className={`${boton} bg-[#047C91] text-white`}><Upload size={18} /> Cargar todos</button>
        </div>}
        {prueba.length > 0 && <div className="mt-4 rounded-xl bg-emerald-50 p-3"><p className="flex items-center gap-2 text-sm font-bold text-emerald-800"><CheckCircle2 size={18} /> Revisa estas fichas antes de cargar el resto</p><ul className="mt-2 space-y-1">{prueba.map(p => <li key={p.id}><Link target="_blank" href={`/pacientes/${p.id}/pagos`} className="inline-flex min-h-9 items-center text-sm font-semibold text-emerald-900 underline">{p.nombre} ({p.n})</Link></li>)}</ul></div>}
      </section>}

      {r.dudosos.length > 0 && <section className={caja}>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><AlertTriangle size={18} className="text-amber-600" /> Por confirmar</h2>
        <p className="mt-1 text-sm font-medium text-slate-600">No se cargan a menos que elijas la ficha correcta.</p>
        <ul className="mt-3 divide-y divide-slate-100">{r.dudosos.map(c => <li key={c.nr} className="grid gap-2 py-3 md:grid-cols-2 md:items-center">
          <div className="min-w-0"><p className="font-bold text-slate-900">{c.nombre}</p><p className="text-xs font-semibold text-slate-600">{c.rut || 'sin RUT'} · {pagosDe(c.pagos.length)} · {plata(c.total)} · {dia(c.pagos[0].fecha)}</p><p className="text-xs font-semibold text-amber-700">{c.motivo}</p></div>
          <label className="text-xs font-bold text-slate-600">Ficha<select disabled={corriendo} value={elegidas[c.nr] || ''} onChange={e => setElegidas(s => ({ ...s, [c.nr]: e.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold text-slate-900 md:text-sm"><option value="">No cargar</option>{c.opciones.map(o => <option key={o.id} value={o.id}>{nombreFicha(o)} · {o.rut || 'sin RUT'}</option>)}</select></label>
        </li>)}</ul>
      </section>}
      {r.sinFicha.length > 0 && <details className={caja}><summary className="cursor-pointer text-base font-bold text-slate-900">Sin ficha en el sistema ({r.sinFicha.length})</summary><p className="mt-1 text-sm font-medium text-slate-600">Si creas la ficha con el mismo nombre y vuelves a elegir el archivo, se pueden cargar.</p><ul className="mt-2 space-y-1 text-sm font-medium text-slate-700">{r.sinFicha.map(c => <li key={c.nr}>{c.nombre} · {c.rut || 'sin RUT'} · {pagosDe(c.pagos.length)} · {plata(c.total)}</li>)}</ul></details>}
    </div>
  )
}
