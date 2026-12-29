'use client'
// Carga masiva de radiografías antiguas: Excel (carpeta → paciente) + ZIP de Google Drive o carpeta del PC.
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FolderOpen, Loader2, Pause, Upload } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'
import { procesarImagen, tipoDeArchivo, tipoPermitido, ES_IMAGEN } from '@/lib/imagenes'
import { leerXlsx, leerZip } from '@/lib/zip'
import { cruzar, idDeImagen, leerFilas, type Cruce, type Ficha, type FilaRx } from '@/lib/importarRx'

type Fuente = { peso: number; leer: () => Promise<Blob> }
type Tarea = { fila: FilaRx; paciente: string; nombre: string; fuente: Fuente }
type Fallo = { imagen: string; carpeta: string; nombre: string; motivo: string }
const BUCKET = 'pacientes_docs', A_LA_VEZ = 4
const num = (n: number) => n.toLocaleString('es-CL')
const clave = (carpeta: string, imagen: string) => `${carpeta}/${imagen}`.toLowerCase()
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms))
const nombreFicha = (f: Ficha) => `${f.nombre || ''} ${f.apellido || ''}`.trim()

async function todas<T>(tabla: string, columnas: string): Promise<T[]> {
  const r: T[] = []
  for (let d = 0; ; d += 1000) { const { data, error } = await supabase.from(tabla).select(columnas).order('id').range(d, d + 999); if (error) throw error; r.push(...((data || []) as T[])); if ((data || []).length < 1000) return r }
}

export default function ImportarRxPage() {
  const { user } = useRole() as any
  const [cruces, setCruces] = useState<Cruce[]>([]), [subidas, setSubidas] = useState<Set<string>>(new Set())
  const [archivos, setArchivos] = useState<Map<string, Fuente>>(new Map()), [ocupado, setOcupado] = useState('')
  const [elegidas, setElegidas] = useState<Record<string, string>>({}) // carpeta dudosa → ficha confirmada
  const [corriendo, setCorriendo] = useState(false), [avance, setAvance] = useState({ listas: 0, total: 0, inicio: 0 }), [fallos, setFallos] = useState<Fallo[]>([]), [prueba, setPrueba] = useState<{ id: string; nombre: string; n: number }[]>([])
  const parar = useRef(false)

  useEffect(() => { if (!corriendo) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f) }, [corriendo])

  async function abrirExcel(f?: File) {
    if (!f) return
    setOcupado('Cruzando el Excel con las fichas…')
    try {
      const filas = leerFilas(await leerXlsx(f))
      const [fichas, docs] = await Promise.all([todas<Ficha>('pacientes', 'id, rut, nombre, apellido, fecha_nacimiento'), todas<any>('documentos_pacientes', 'id, paciente_id, nombre_archivo')])
      setSubidas(new Set(docs.map(d => clave(d.paciente_id, d.nombre_archivo || '')))); setCruces(cruzar(filas, fichas)); setElegidas({}); setPrueba([]); setFallos([])
    } catch (e: any) { toast.error('No se pudo leer el Excel', { description: e?.message }) } finally { setOcupado('') }
  }
  async function abrirImagenes(l: FileList | null) {
    if (!l?.length) return
    setOcupado('Leyendo los archivos…')
    const m = new Map(archivos)
    const poner = (ruta: string, x: Fuente) => { const p = ruta.split('/').filter(Boolean); if (p.length >= 2 && !p[p.length - 1].startsWith('.')) m.set(clave(p[p.length - 2], p[p.length - 1]), x) }
    for (const f of Array.from(l)) {
      try {
        if (/\.zip$/i.test(f.name)) for (const e of await leerZip(f)) poner(e.ruta, e)
        else poner((f as any).webkitRelativePath || f.name, { peso: f.size, leer: async () => f })
      } catch (e: any) { toast.error(f.name, { description: e?.message, duration: 10000 }) }
    }
    setArchivos(m); setOcupado('')
  }

  const r = useMemo(() => {
    const seguras: Tarea[] = [], cuenta = { pacientes: 0, ya: 0, sinArchivo: 0, noSirve: 0, faltan: 0 }
    for (const c of cruces) {
      const id = c.estado === 'seguro' ? c.opciones[0].id : elegidas[c.carpeta]; if (!id) continue
      cuenta.pacientes++; const ficha = c.opciones.find(o => o.id === id)!
      for (const fila of c.filas) {
        if (subidas.has(clave(id, fila.imagen))) { cuenta.ya++; continue }
        if (!tipoPermitido(new File([], fila.imagen))) { cuenta.noSirve++; continue }
        cuenta.faltan++; const fuente = archivos.get(clave(c.carpeta, fila.imagen))
        if (fuente) seguras.push({ fila, paciente: id, nombre: nombreFicha(ficha), fuente }); else cuenta.sinArchivo++
      }
    }
    const de = (e: Cruce['estado']) => cruces.filter(c => c.estado === e)
    return { tareas: seguras, ...cuenta, dudosos: de('dudoso'), sinFicha: de('sin_ficha'), seguros: de('seguro').length, total: cruces.reduce((s, c) => s + c.filas.length, 0) }
  }, [cruces, elegidas, subidas, archivos])

  async function subirUna(t: Tarea) {
    const { fila, paciente } = t, id = await idDeImagen(paciente, fila.imagen)
    const crudo = new File([await t.fuente.leer()], fila.imagen), file = new File([crudo], fila.imagen, { type: tipoDeArchivo(crudo) })
    if (!file.size) throw new Error('El archivo está vacío')
    const img = await procesarImagen(file)
    if (ES_IMAGEN(file.type) && !img.miniatura) throw new Error('La imagen está dañada')
    const base = `${paciente}/rx_${fila.imagen.replace(/\.[^.]+$/, '').replace(/[^\w-]/g, '_')}_${id.slice(0, 6)}`, ruta = `${base}.${img.extension}`, mini = img.miniatura ? `${base}_mini.webp` : null
    const guardar = async (r: string, b: Blob, tipo: string) => { const { error } = await supabase.storage.from(BUCKET).upload(r, b, { contentType: tipo, cacheControl: '31536000' }); if (error && !/exists|duplicate/i.test(error.message)) throw error } // si ya existe, quedó de un intento anterior
    await guardar(ruta, img.archivo, img.tipo); if (mini) await guardar(mini, img.miniatura!, img.miniatura!.type || 'image/webp')
    const { error } = await supabase.from('documentos_pacientes').insert([{ id, paciente_id: paciente, nombre_archivo: fila.imagen, url_archivo: ruta, url_miniatura: mini, tipo_archivo: img.tipo, titulo: fila.titulo || `Imagen ${fila.imagen.replace(/\.[^.]+$/, '')}`, descripcion: fila.nota || null, ...(fila.fecha ? { fecha_subida: `${fila.fecha}T15:00:00Z` } : {}) }])
    if (error && error.code !== '23505') throw error
  }

  async function correr(tareas: Tarea[], esPrueba: boolean) {
    if (!tareas.length) return
    parar.current = false; setCorriendo(true); setFallos([]); setAvance({ listas: 0, total: tareas.length, inicio: Date.now() })
    let candado: any = null; try { candado = await (navigator as any).wakeLock?.request('screen') } catch { /* el PC puede no permitirlo */ }
    const hechas: string[] = [], malas: Fallo[] = []; let i = 0, n = 0, seguidas = 0
    const obrero = async () => {
      while (!parar.current && i < tareas.length) {
        const t = tareas[i++]
        for (let intento = 0; ; intento++) {
          try { await subirUna(t); hechas.push(clave(t.paciente, t.fila.imagen)); seguidas = 0; break } catch (e: any) {
            const propio = /dañad|vacío/i.test(e?.message || '')
            if (!propio && intento < 5 && !parar.current) { await dormir(2000 * 2 ** intento); continue }
            malas.push({ imagen: t.fila.imagen, carpeta: t.fila.carpeta, nombre: t.nombre, motivo: e?.message || 'No se pudo subir' })
            if (!propio && ++seguidas >= 8 && !parar.current) { parar.current = true; toast.error('Se detuvo la carga: revisa el internet y tu sesión', { description: 'Puedes seguir donde quedó.', duration: 20000 }) }
            break
          }
        }
        n++; if (n % 5 === 0 || n === tareas.length) setAvance(a => ({ ...a, listas: n }))
      }
    }
    await Promise.all(Array.from({ length: A_LA_VEZ }, obrero))
    candado?.release?.().catch(() => {})
    setSubidas(s => new Set([...s, ...hechas])); setFallos(malas); setCorriendo(false)
    if (esPrueba) { const m = new Map<string, { id: string; nombre: string; n: number }>(); for (const t of tareas) if (hechas.includes(clave(t.paciente, t.fila.imagen))) { const x = m.get(t.paciente) || { id: t.paciente, nombre: t.nombre, n: 0 }; x.n++; m.set(t.paciente, x) } setPrueba([...m.values()]) }
    const { error } = await supabase.from('auditoria_clinica').insert([{ usuario_id: user?.id || null, accion: 'INSERT / IMPORTAR RADIOGRAFÍAS', tabla: 'documentos_pacientes', detalles: `Importó ${hechas.length} radiografías antiguas de ${new Set(hechas.map(h => h.split('/')[0])).size} pacientes. No se pudieron subir: ${malas.length}.` }]); if (error) console.error(error)
    if (hechas.length) toast.success(`${num(hechas.length)} radiografías subidas`)
  }
  const cincoPacientes = () => { const p = [...new Set(r.tareas.map(t => t.paciente))].slice(0, 5); return r.tareas.filter(t => p.includes(t.paciente)) }

  const caja = 'rounded-2xl border border-slate-200 bg-white p-4 md:p-5', boton = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50'
  const pct = avance.total ? Math.round((avance.listas / avance.total) * 100) : 0, min = avance.listas ? Math.ceil(((Date.now() - avance.inicio) / avance.listas) * (avance.total - avance.listas) / 60000) : 0
  const quieto = !!ocupado || corriendo
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-28 text-left md:p-8">
      <header><h1 className="text-2xl font-bold text-slate-900">Importar radiografías</h1><p className="mt-1 text-sm font-medium text-slate-600">Sube de una vez las radiografías antiguas. Nada se sube hasta que aprietes el botón.</p></header>

      <section className={caja}>
        <h2 className="text-base font-bold text-slate-900">1. Excel con los pacientes</h2>
        <label className={`${boton} mt-3 border border-slate-300 text-slate-700 ${quieto ? 'pointer-events-none opacity-50' : ''}`}><FileSpreadsheet size={18} /> {cruces.length ? 'Cambiar Excel' : 'Elegir Excel'}<input type="file" accept=".xlsx" className="sr-only" disabled={quieto} onChange={e => { abrirExcel(e.target.files?.[0]); e.target.value = '' }} /></label>
        {cruces.length > 0 && <dl className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">{([['Calzan por RUT y nombre', r.seguros, 'text-emerald-700'], ['Por confirmar', r.dudosos.filter(c => !elegidas[c.carpeta]).length, 'text-amber-700'], ['Sin ficha en el sistema', r.sinFicha.length, 'text-slate-700']] as const).map(([t, n, c]) => <div key={t} className="rounded-xl bg-slate-50 p-3"><dt className="text-xs font-semibold text-slate-600">{t}</dt><dd className={`text-xl font-bold ${c}`}>{num(n)} <span className="text-xs font-semibold">{n === 1 ? 'paciente' : 'pacientes'}</span></dd></div>)}</dl>}
      </section>

      <section className={caja}>
        <h2 className="text-base font-bold text-slate-900">2. Radiografías</h2>
        <p className="mt-1 text-sm font-medium text-slate-600">Elige todos los ZIP que bajó Google Drive, sin descomprimirlos. Si ya los descomprimiste, elige la carpeta “imagenes”.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className={`${boton} border border-slate-300 text-slate-700 ${quieto ? 'pointer-events-none opacity-50' : ''}`}><Upload size={18} /> Elegir ZIP<input type="file" accept=".zip" multiple className="sr-only" disabled={quieto} onChange={e => { abrirImagenes(e.target.files).finally(() => {}); }} /></label>
          <label className={`${boton} border border-slate-300 text-slate-700 ${quieto ? 'pointer-events-none opacity-50' : ''}`}><FolderOpen size={18} /> Elegir carpeta<input type="file" multiple className="sr-only" disabled={quieto} {...({ webkitdirectory: '' } as any)} onChange={e => abrirImagenes(e.target.files)} /></label>
        </div>
        {archivos.size > 0 && <p className="mt-3 text-sm font-semibold text-slate-700">{num(archivos.size)} archivos encontrados.</p>}
      </section>
      {ocupado && <p role="status" className="flex items-center gap-2 text-sm font-semibold text-slate-600"><Loader2 size={18} className="animate-spin" /> {ocupado}</p>}

      {cruces.length > 0 && archivos.size > 0 && <section className={caja}>
        <h2 className="text-base font-bold text-slate-900">3. Subir</h2>
        <p className="mt-1 text-sm font-medium text-slate-600"><strong className="text-slate-900">{num(r.tareas.length)}</strong> listas para subir · {num(r.ya)} ya estaban{r.sinArchivo > 0 && <> · <span className="font-bold text-amber-700">{num(r.sinArchivo)} no están en los archivos que elegiste</span></>}{r.noSirve > 0 && <> · {num(r.noSirve)} no son imagen ni PDF</>}</p>
        {corriendo ? <div className="mt-4" role="status">
          <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#047C91]" style={{ width: `${pct}%` }} /></div>
          <p className="mt-2 text-sm font-semibold text-slate-700">{num(avance.listas)} de {num(avance.total)} ({pct}%){min > 0 && ` · faltan unos ${min >= 90 ? `${(min / 60).toFixed(1).replace('.', ',')} horas` : `${min} min`}`}</p>
          <p className="mt-1 text-xs font-medium text-slate-600">Deja esta pestaña abierta y el PC sin suspender. Si se corta, vuelve a elegir los mismos archivos y sigue donde quedó.</p>
          <button onClick={() => { parar.current = true }} className={`${boton} mt-3 border border-slate-300 text-slate-700`}><Pause size={18} /> Detener</button>
        </div> : <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={!r.tareas.length || quieto} onClick={() => correr(cincoPacientes(), true)} className={`${boton} border border-[#047C91] text-[#036477]`}>Probar con 5 pacientes</button>
          <button disabled={!r.tareas.length || quieto} onClick={() => { if (window.confirm(`Se subirán ${num(r.tareas.length)} radiografías a las fichas. ¿Continuar?`)) correr(r.tareas, false) }} className={`${boton} bg-[#047C91] text-white`}><Upload size={18} /> Subir todas</button>
        </div>}
        {prueba.length > 0 && <div className="mt-4 rounded-xl bg-emerald-50 p-3"><p className="flex items-center gap-2 text-sm font-bold text-emerald-800"><CheckCircle2 size={18} /> Revisa estas fichas antes de subir el resto</p><ul className="mt-2 space-y-1">{prueba.map(p => <li key={p.id}><Link target="_blank" href={`/pacientes/${p.id}/rx-documentos`} className="inline-flex min-h-9 items-center text-sm font-semibold text-emerald-900 underline">{p.nombre} ({p.n})</Link></li>)}</ul></div>}
        {fallos.length > 0 && !corriendo && <details className="mt-4 rounded-xl bg-amber-50 p-3"><summary className="cursor-pointer text-sm font-bold text-amber-900">{num(fallos.length)} no se pudieron subir</summary><ul className="mt-2 max-h-64 space-y-1 overflow-auto text-sm font-medium text-amber-900">{fallos.map(f => <li key={f.carpeta + f.imagen}>{f.carpeta}/{f.imagen} · {f.nombre}: {f.motivo}</li>)}</ul></details>}
      </section>}

      {r.dudosos.length > 0 && <section className={caja}>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><AlertTriangle size={18} className="text-amber-600" /> Por confirmar</h2>
        <p className="mt-1 text-sm font-medium text-slate-600">No se suben a menos que elijas la ficha correcta.</p>
        <ul className="mt-3 divide-y divide-slate-100">{r.dudosos.map(c => <li key={c.carpeta} className="grid gap-2 py-3 md:grid-cols-2 md:items-center">
          <div className="min-w-0"><p className="font-bold text-slate-900">{c.nombre}</p><p className="text-xs font-semibold text-slate-600">Carpeta {c.carpeta} · {c.rut || 'sin RUT'} · nació {c.filas[0].nacimiento.split('-').reverse().join('-') || 's/f'} · {c.filas.length} imágenes</p><p className="text-xs font-semibold text-amber-700">{c.motivo}</p></div>
          <label className="text-xs font-bold text-slate-600">Ficha<select disabled={corriendo} value={elegidas[c.carpeta] || ''} onChange={e => setElegidas(s => ({ ...s, [c.carpeta]: e.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold text-slate-900 md:text-sm"><option value="">No subir</option>{c.opciones.map(o => <option key={o.id} value={o.id}>{nombreFicha(o)} · {o.rut || 'sin RUT'} · {o.fecha_nacimiento?.split('-').reverse().join('-') || 's/f'}</option>)}</select></label>
        </li>)}</ul>
      </section>}
      {r.sinFicha.length > 0 && <details className={caja}><summary className="cursor-pointer text-base font-bold text-slate-900">Sin ficha en el sistema ({r.sinFicha.length})</summary><p className="mt-1 text-sm font-medium text-slate-600">Crea la ficha y vuelve a elegir el Excel para incluirlos.</p><ul className="mt-2 space-y-1 text-sm font-medium text-slate-700">{r.sinFicha.map(c => <li key={c.carpeta}>{c.nombre} · carpeta {c.carpeta} · {c.rut || 'sin RUT'} · {c.filas.length} imágenes</li>)}</ul></details>}
    </div>
  )
}
