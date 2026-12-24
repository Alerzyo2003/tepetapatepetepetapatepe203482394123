'use client'
// Visor de scanner dental (CBCT en DICOM). El archivo se abre en este computador y solo se sube al apretar "Guardar en la ficha".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Box, Check, Save, Contrast, Crosshair, FileArchive, FolderOpen, Loader2, Move, RotateCw, RotateCcw, Ruler, SlidersHorizontal, Trash2, X, ZoomIn } from 'lucide-react'
import { abrirZip, armarVolumen, leerEstudio, type Archivo, type Serie, type Volumen } from '@/lib/scanner/dicom'
import { SIN_GIRO, desgirar, girar, matriz, mismos, nivelar, type Angulos } from '@/lib/scanner/alinear'
import { borrarScanner, descargarScanner, guardarScanner, guardarVista, listarScanners, type ScannerGuardado } from '@/lib/scanner/guardar'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import type { Modo3D, Vista3D } from '@/lib/scanner/render3d'
import PanelCorte, { PLANOS, textoMm, type Herramienta, type Medida, type P3, type Plano } from './PanelCorte'
import Panel3D, { type Medida3D } from './Panel3D'

const HERRAMIENTAS: [Herramienta, string, typeof Move][] = [['cruz', 'Recorrer', Crosshair], ['contraste', 'Contraste', Contrast], ['mover', 'Desplazar', Move], ['acercar', 'Acercar', ZoomIn], ['medir', 'Medir', Ruler], ['enderezar', 'Enderezar', RotateCw]]
const R = Math.PI / 2
const LADOS: [string, number, number][] = [['Frontal', 0, 0], ['Posterior', 2 * R, 0], ['Superior', 0, R], ['Derecha', -R, 0], ['Izquierda', R, 0], ['Inferior', 0, -R]]
const VISTA_INICIAL: Vista3D = { giro: -0.45, inclinacion: 0.2, zoom: 1, dx: 0, dy: 0, modo: 'hueso', nivel: 0.42 }
type Cual = Plano | '3d'
const fechaDicom = (f: string) => /^\d{8}$/.test(f) ? `${f.slice(6)}-${f.slice(4, 6)}-${f.slice(0, 4)}` : ''
const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

async function archivosDeCarpeta(items: DataTransferItemList): Promise<File[]> {
  const salida: File[] = []
  const recorrer = async (e: any): Promise<void> => {
    if (!e) return
    if (e.isFile) { salida.push(await new Promise<File>((ok, mal) => e.file(ok, mal))); return }
    const lector = e.createReader()
    for (;;) { const lote: any[] = await new Promise((ok, mal) => lector.readEntries(ok, mal)); if (!lote.length) break; for (const x of lote) await recorrer(x) }
  }
  const entradas = Array.from(items).map(i => i.webkitGetAsEntry?.())
  for (const e of entradas) await recorrer(e)
  return salida
}

export default function VisorScanner({ pacienteId, paciente, onCerrar }: { pacienteId: string; paciente?: string; onCerrar: () => void }) {
  const [lista, setLista] = useState<ScannerGuardado[]>([]), [guardado, setGuardado] = useState<ScannerGuardado | null>(null), [guardando, setGuardando] = useState(''), [esAdmin, setEsAdmin] = useState(false), [vistaGuardada, setVistaGuardada] = useState('')
  const [series, setSeries] = useState<Serie[]>([]), [serie, setSerie] = useState<Serie | null>(null), [vol, setVol] = useState<Volumen | null>(null)
  const [avance, setAvance] = useState(''), [error, setError] = useState(''), [encima, setEncima] = useState(false)
  const [cursor, setCursor] = useState<P3>([0, 0, 0]), [ventana, setVentana] = useState<[number, number]>([0, 1]), [preset, setPreset] = useState('auto'), [invertir, setInvertir] = useState(false)
  const [herramienta, setHerramienta] = useState<Herramienta>('cruz'), [medidas, setMedidas] = useState<Medida[]>([]), [medidas3d, setMedidas3d] = useState<Medida3D[]>([]), [vista, setVista] = useState<Vista3D>(VISTA_INICIAL)
  const [solo, setSolo] = useState<Cual | null>(null), [movil, setMovil] = useState(false), [panel, setPanel] = useState(true), [version, setVersion] = useState(0)
  const [ang, setAng] = useState<Angulos>(SIN_GIRO)
  const turno = useRef(0), carpeta = useRef<HTMLInputElement>(null), raiz = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const q = window.matchMedia('(max-width: 767px)'), f = () => { setMovil(q.matches); if (q.matches) { setPanel(false); setSolo(s => s || 'axial') } else setSolo(null) }
    f(); q.addEventListener('change', f)
    carpeta.current?.setAttribute('webkitdirectory', '')
    const antes = document.body.style.overflow; document.body.style.overflow = 'hidden'; raiz.current?.focus()
    return () => { q.removeEventListener('change', f); document.body.style.overflow = antes; turno.current++ }
  }, [])
  useEffect(() => {
    listarScanners(pacienteId).then(setLista).catch(e => toast.error(e.message))
    supabase.rpc('get_my_rol').then(({ data }) => setEsAdmin(data === 'ADMIN'))
  }, [pacienteId])
  // Lo que se guarda junto al scanner: mediciones y enderezado
  const paraGuardar = { medidas, medidas3d, ang }, firma = JSON.stringify(paraGuardar), conCambios = !!guardado && !!vol && firma !== vistaGuardada
  const salirDe = () => guardando ? window.confirm('El scanner se está guardando. Si sales ahora, no quedará en la ficha. ¿Salir igual?') : !conCambios || window.confirm('Hay cambios sin guardar en las mediciones o el enderezado. ¿Salir igual?')
  const cerrar = () => { if (salirDe()) onCerrar() }
  const cerrarRef = useRef(cerrar); cerrarRef.current = cerrar
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrarRef.current() }
    window.addEventListener('keydown', t); return () => window.removeEventListener('keydown', t)
  }, [])
  useEffect(() => {
    if (!guardando) return
    const f = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f)
  }, [guardando])

  const cargarSerie = async (s: Serie, t: number, g: ScannerGuardado | null = lista.find(x => x.serie === s.id && !s.id.startsWith('sin-serie')) || null) => {
    setGuardado(null); setSerie(s); setVol(null); setMedidas([]); setMedidas3d([]); setError('')
    const di = (x: string) => { if (turno.current === t) setAvance(x) }
    di('Armando el volumen'); await new Promise(r => setTimeout(r, 30))
    const v = await armarVolumen(s, di, window.innerWidth < 768 ? 64e6 : 160e6)
    if (turno.current !== t) return
    setCursor(v.dims.map(n => n >> 1) as P3); setVentana(v.ventanaEstudio || v.ventanaAuto); setPreset(v.ventanaEstudio ? 'estudio' : 'auto')
    setInvertir(false); setVista(VISTA_INICIAL); 
    const de = g?.vista || {}, m2 = de.medidas || [], m3 = de.medidas3d || [], a = de.ang || SIN_GIRO
    setMedidas(m2); setMedidas3d(m3); setAng(a); setGuardado(g); setVistaGuardada(JSON.stringify({ medidas: m2, medidas3d: m3, ang: a })); setVol(v); setAvance('')
  }
  const intentar = async (f: (t: number) => Promise<void>) => {
    const t = ++turno.current
    try { await f(t) } catch (e: any) {
      if (turno.current !== t) return
      setAvance(''); setError(e instanceof RangeError ? 'No hay memoria suficiente en este equipo para abrir el scanner.' : e?.message || 'No se pudo abrir el scanner.')
    }
  }
  const abrir = (files: File[]) => files.length && intentar(async t => {
    setError(''); setVol(null); setSerie(null); setSeries([]); setAvance('Leyendo archivos')
    const di = (x: string) => { if (turno.current === t) setAvance(x) }
    const lista: Archivo[] = []
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) lista.push(...await abrirZip(f, di))
      else lista.push({ nombre: f.name, blob: f })
    }
    const s = await leerEstudio(lista, di)
    if (turno.current !== t) return
    if (!s.length) throw new Error(files.some(f => /\.(rar|7z)$/i.test(f.name))
      ? 'Ese archivo está en RAR o 7z. Descomprímelo y elige la carpeta.'
      : 'No encontré un scanner en formato DICOM en esos archivos. Si el centro lo entregó como proyecto de su programa, pídeles el estudio "en DICOM".')
    setSeries(s); await cargarSerie(s[0], t)
  })

  const abrirGuardado = (g: ScannerGuardado) => intentar(async t => {
    setError(''); setVol(null); setSerie(null); setSeries([]); setAvance('Descargando')
    const di = (x: string) => { if (turno.current === t) setAvance(x) }
    const s = await leerEstudio(await descargarScanner(g, di), di)
    if (turno.current !== t) return
    if (!s.length) throw new Error('El scanner guardado no se pudo leer.')
    setSeries(s); await cargarSerie(s[0], t, g)
  })
  const guardar = async () => {
    if (!serie || !vol || guardando) return
    const t = turno.current, vista = paraGuardar, f = firma
    try {
      if (guardado) { setGuardando('Guardando'); await guardarVista(guardado, vista); setLista(l => l.map(x => x.id === guardado.id ? { ...x, vista } : x)); toast.success('Mediciones guardadas en la ficha') }
      else {
        if (otraPersona && !window.confirm(`El archivo dice “${serie.paciente}” y esta ficha es de ${paciente}.\n\n¿Guardarlo igual en esta ficha?`)) return
        const nombre = window.prompt('Nombre para el scanner', `Scanner ${fechaDicom(serie.fecha)}`.trim())
        if (nombre === null) return
        setGuardando('Guardando')
        const g = await guardarScanner(pacienteId, serie, nombre, vista, setGuardando, () => turno.current === t)
        setLista(l => [g, ...l]); setGuardado(g); toast.success('Scanner guardado en la ficha')
      }
      setVistaGuardada(f)
    } catch (e: any) { toast.error(e?.message || 'No se pudo guardar.') } finally { setGuardando('') }
  }
  const eliminar = async (g: ScannerGuardado) => {
    if (!window.confirm(`¿Eliminar “${g.nombre}” de la ficha? No se puede recuperar.`)) return
    try { await borrarScanner(g); setLista(l => l.filter(x => x.id !== g.id)); toast.success('Scanner eliminado') } catch (e: any) { toast.error(e.message) }
  }

  const elegirPreset = (p: string) => {
    if (!vol) return
    setPreset(p)
    const [lo, hi] = vol.rango, r = hi - lo
    setVentana(p === 'estudio' && vol.ventanaEstudio ? vol.ventanaEstudio : p === 'hueso' ? [lo + r * 0.55, r * 0.7] : p === 'dientes' ? [lo + r * 0.7, r * 0.6] : p === 'suave' ? [lo + r * 0.35, r * 0.7] : vol.ventanaAuto)
  }
  const alVentana = useCallback((v: [number, number]) => { setVentana(v); setPreset('manual') }, [])
  const medir = (m: Omit<Medida, 'id' | 'ang'>) => setMedidas(l => [...l, { ...m, ang, id: Date.now() }])
  const vista3d = useMemo(() => ({ ...vista, base: matriz(ang) }), [vista, ang])
  // Al enderezar, la cruz sigue sobre el mismo punto del paciente
  const enderezar = (nuevo: Angulos) => {
    if (!vol) return
    const medio = vol.dims.map((n, i) => n * vol.mm[i] / 2), p = cursor.map((x, i) => (x + 0.5) * vol.mm[i] - medio[i]), q = desgirar(matriz(nuevo), girar(matriz(ang), p))
    setAng(nuevo); setCursor(q.map((x, i) => Math.min(vol.dims[i] - 1, Math.max(0, Math.round((x + medio[i]) / vol.mm[i] - 0.5)))) as P3)
  }
  const irA = (m: Medida) => { const c = [...cursor] as P3; c[PLANOS[m.plano].n] = m.corte; setAng(m.ang); setCursor(c); if (solo && solo !== m.plano) setSolo(m.plano) }
  const restablecer = () => { if (!vol) return; setCursor(vol.dims.map(n => n >> 1) as P3); elegirPreset(vol.ventanaEstudio ? 'estudio' : 'auto'); setInvertir(false); setVista(VISTA_INICIAL); setAng(SIN_GIRO); setVersion(v => v + 1) }

  // Aviso si el nombre del scanner no se parece al de la ficha
  const palabras = (s: string) => sinTildes(s).split(/[^a-z]+/).filter(p => p.length > 2)
  const otraPersona = !!(vol && paciente && serie?.paciente && palabras(serie.paciente).length && !palabras(serie.paciente).some(p => palabras(paciente).includes(p)))

  const planos: Plano[] = ['axial', 'coronal', 'sagital']
  const corte = (p: Plano) => <PanelCorte key={p} vol={vol!} plano={p} cursor={cursor} alCursor={setCursor} ventana={ventana} alVentana={alVentana} invertir={invertir} herramienta={herramienta} medidas={medidas} alMedir={medir} grande={solo === p} alAgrandar={() => setSolo(solo === p ? null : p)} version={version} ang={ang} alNivelar={(h, v, dh, dv) => enderezar(nivelar(ang, h, v, dh, dv))} />
  const titulo = 'mb-2 text-sm font-bold text-slate-800', selector = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-[#0596AF]'
  const chico = (activo: boolean) => `min-h-10 rounded-xl border px-2 text-xs font-bold transition-colors ${activo ? 'border-[#0596AF] bg-[#E6F6F9] text-[#036477]' : 'border-slate-200 bg-white text-slate-700 hover:border-[#0596AF]'}`

  const selectores = (
    <div className="flex flex-wrap justify-center gap-3">
      <button type="button" onClick={() => carpeta.current?.click()} className="flex min-h-12 items-center gap-2 rounded-xl bg-[#047C91] px-5 text-sm font-bold text-white hover:bg-[#036477]"><FolderOpen size={18} /> Elegir carpeta</button>
      <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:border-[#0596AF]"><FileArchive size={18} /> Elegir ZIP o archivos
        <input type="file" multiple className="sr-only" data-zip onChange={e => { abrir(Array.from(e.target.files || [])); e.target.value = '' }} /></label>
    </div>
  )

  return createPortal(
    <div ref={raiz} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Visor de scanner" className="fixed inset-0 z-[100000] flex flex-col bg-white text-left outline-none"
      onDragOver={e => { e.preventDefault(); setEncima(true) }} onDragLeave={() => setEncima(false)} onDrop={async e => { e.preventDefault(); setEncima(false); if (salirDe()) abrir(await archivosDeCarpeta(e.dataTransfer.items)) }}>
      <input ref={carpeta} type="file" multiple className="hidden" data-carpeta onChange={e => { abrir(Array.from(e.target.files || [])); e.target.value = '' }} />
      <header className="flex items-center gap-3 border-b border-slate-200 px-3 py-2 sm:px-4">
        <div className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F6F9] text-[#047C91] sm:grid"><Box size={20} /></div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold text-slate-800">Scanner{paciente ? ` · ${paciente}` : ''}</h2>
          <p className="truncate text-xs font-medium text-slate-600">{vol && serie ? [serie.paciente && `En el archivo: ${serie.paciente}`, fechaDicom(serie.fecha), vol.conMedidas && `Detalle ${Math.max(...vol.mm).toLocaleString('es-CL', { maximumFractionDigits: 2 })} mm`].filter(Boolean).join(' · ') : 'Se abre en este computador. Solo se sube si lo guardas en la ficha.'}</p>
        </div>
        {vol && (guardando || conCambios || !guardado
          ? <button type="button" onClick={guardar} disabled={!!guardando} className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#047C91] px-3 text-sm font-bold text-white hover:bg-[#036477] disabled:opacity-80">{guardando ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}<span className={guardando ? '' : 'hidden sm:inline'}>{guardando || (guardado ? 'Guardar cambios' : 'Guardar en la ficha')}</span></button>
          : <span className="flex min-h-11 shrink-0 items-center gap-2 px-2 text-sm font-bold text-emerald-700"><Check size={17} /><span className="hidden sm:inline">Guardado</span></span>)}
        {vol && <button type="button" onClick={() => { if (!salirDe()) return; turno.current++; setVol(null); setSerie(null); setSeries([]); setGuardado(null) }} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700 hover:border-[#0596AF]"><FolderOpen size={17} /><span className="hidden sm:inline">Abrir otro</span></button>}
        <button type="button" onClick={cerrar} aria-label="Cerrar visor" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"><X size={20} /></button>
      </header>

      {!vol ? (
        <div className={`grid flex-1 place-items-center overflow-y-auto p-6 ${encima ? 'bg-[#E6F6F9]' : 'bg-slate-50'}`}>
          {avance ? (
            <div className="text-center" role="status"><Loader2 className="mx-auto mb-4 animate-spin text-[#0596AF]" size={36} /><p className="text-sm font-bold text-slate-700">{avance}</p></div>
          ) : (
            <div className="w-full max-w-xl">
              {lista.length > 0 && <section className="mb-5 overflow-hidden rounded-3xl border border-slate-200 bg-white"><h3 className="border-b border-slate-200 px-5 py-3 text-sm font-bold text-slate-800">Guardados en esta ficha</h3>
                <ul className="divide-y divide-slate-100">{lista.map(g => (
                  <li key={g.id} className="flex items-center pr-2"><button type="button" onClick={() => abrirGuardado(g)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-5 py-2 text-left hover:bg-slate-50"><Box size={20} className="shrink-0 text-[#047C91]" />
                    <span className="min-w-0"><b className="block truncate text-sm text-slate-800">{g.nombre}</b><span className="block text-xs font-medium text-slate-600">{[`${g.cortes} cortes`, `${Math.max(1, Math.round(g.bytes / 1048576))} MB`, `Guardado el ${new Date(g.creado_en).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}${g.subido_por_nombre ? ` por ${g.subido_por_nombre}` : ''}`].join(' · ')}</span></span></button>
                    {esAdmin && <button type="button" onClick={() => eliminar(g)} aria-label={`Eliminar ${g.nombre}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>}</li>))}</ul></section>}
            <div className="rounded-3xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
              <Box className="mx-auto mb-4 text-[#0596AF]" size={40} />
              <h3 className="text-lg font-bold text-slate-800">Abre el scanner del paciente</h3>
              <p className="mx-auto mb-6 mt-2 max-w-md text-sm font-medium text-slate-600">Elige la carpeta completa del CD o pendrive, o el ZIP que envió el centro. También puedes arrastrarlo aquí.</p>
              {selectores}
              {error && <p role="alert" className="mt-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-left text-sm font-semibold text-red-700"><AlertTriangle size={18} className="mt-0.5 shrink-0" />{error}</p>}
            </div></div>
          )}
        </div>
      ) : (<>
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 px-3 py-1.5" role="toolbar" aria-label="Herramientas">
          <button type="button" aria-pressed={panel} onClick={() => setPanel(p => !p)} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold ${panel ? 'bg-slate-100 text-slate-800' : 'text-slate-600 hover:bg-slate-100'}`}><SlidersHorizontal size={17} /> Ajustes</button>
          <span className="mx-1 h-7 w-px shrink-0 bg-slate-200" />
          {HERRAMIENTAS.map(([h, nombre, Icono]) => (
            <button key={h} type="button" aria-pressed={herramienta === h} disabled={h === 'medir' && !vol.conMedidas} onClick={() => setHerramienta(h)} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold disabled:opacity-40 ${herramienta === h ? 'bg-[#E6F6F9] text-[#036477]' : 'text-slate-600 hover:bg-slate-100'}`}><Icono size={17} /> {nombre}</button>
          ))}
          <span className="mx-1 h-7 w-px shrink-0 bg-slate-200" />
          <button type="button" onClick={restablecer} className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold text-slate-600 hover:bg-slate-100"><RotateCcw size={17} /> Restablecer</button>
        </div>
        {(otraPersona || vol.avisos.length > 0) && (
          <div className="space-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900" role="alert">
            {otraPersona && <p className="flex items-center gap-2"><AlertTriangle size={16} className="shrink-0" />El archivo dice “{serie?.paciente}” y esta ficha es de {paciente}. Revisa que sea el paciente correcto.</p>}
            {vol.avisos.map(a => <p key={a} className="flex items-center gap-2"><AlertTriangle size={16} className="shrink-0" />{a}</p>)}
          </div>
        )}
        <div className="relative flex min-h-0 flex-1">
          {panel && (
            <aside className="absolute inset-y-0 left-0 z-10 w-72 space-y-6 overflow-y-auto border-r border-slate-200 bg-white p-4 shadow-xl md:static md:shrink-0 md:shadow-none">
              {series.length > 1 && <div><label htmlFor="sc-serie" className={`block ${titulo}`}>Serie del estudio</label>
                <select id="sc-serie" disabled={!!guardando} className={selector} value={serie?.id} onChange={e => { const s = series.find(x => x.id === e.target.value); if (s && salirDe()) intentar(t => cargarSerie(s, t)) }}>
                  {series.map(s => <option key={s.id} value={s.id}>{s.descripcion || s.modalidad || 'Serie'} · {s.total} cortes</option>)}</select></div>}
              <div><label htmlFor="sc-contraste" className={`block ${titulo}`}>Contraste de los cortes</label>
                <select id="sc-contraste" className={selector} value={preset} onChange={e => elegirPreset(e.target.value)}>
                  {vol.ventanaEstudio && <option value="estudio">Original del estudio</option>}<option value="auto">Automático</option><option value="hueso">Hueso</option><option value="dientes">Dientes</option><option value="suave">Más claro</option>{preset === 'manual' && <option value="manual">Manual</option>}</select>
                <label className="mt-3 flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="h-4 w-4 accent-[#0596AF]" checked={invertir} onChange={e => setInvertir(e.target.checked)} /> Invertir colores</label></div>
              {(herramienta === 'enderezar' || !mismos(ang, SIN_GIRO)) && <div><h3 className={titulo}>Enderezar</h3>
                <p className="mb-2 text-xs font-medium text-slate-600">Traza una línea sobre lo que debe quedar derecho, o ajusta con las barras. No cambia el archivo.</p>
                {(['axial', 'coronal', 'sagital'] as Plano[]).map((p, i) => { const s = i === 0 ? -1 : 1, g = ang[i] * s * 180 / Math.PI + 0; return (
                  <label key={p} className="mt-2 block text-xs font-semibold text-slate-600"><span className="flex justify-between"><span>{PLANOS[p].nombre}</span><span className="tabular-nums text-slate-800">{g.toLocaleString('es-CL', { maximumFractionDigits: 1 }).replace(/^-0$/, '0')}°</span></span>
                    <input type="range" aria-label={`Girar ${PLANOS[p].nombre}`} min={-45} max={45} step={0.5} value={g} onChange={e => { const n = [...ang] as Angulos; n[i] = Number(e.target.value) * s * Math.PI / 180; enderezar(n) }} className="h-8 w-full accent-[#0596AF]" /></label>) })}
                <button type="button" disabled={mismos(ang, SIN_GIRO)} onClick={() => enderezar(SIN_GIRO)} className={`mt-2 w-full disabled:opacity-40 ${chico(false)}`}>Volver al original</button></div>}
              <div><h3 className={titulo}>Vista 3D</h3>
                <div className="grid grid-cols-3 gap-2">{([['hueso', 'Hueso'], ['tejidos', 'Con tejidos'], ['transparente', 'Rayos X']] as [Modo3D, string][]).map(([m, n]) => <button key={m} type="button" aria-pressed={vista.modo === m} className={chico(vista.modo === m)} onClick={() => setVista(v => ({ ...v, modo: m }))}>{n}</button>)}</div>
                <label htmlFor="sc-nivel" className="mt-4 flex justify-between text-xs font-semibold text-slate-600"><span>Más tejido</span><span>Solo lo más duro</span></label>
                <input id="sc-nivel" aria-label="Qué se ve en el 3D" type="range" min={0.1} max={0.9} step={0.01} value={vista.nivel} onChange={e => setVista(v => ({ ...v, nivel: Number(e.target.value) }))} className="mt-1 h-8 w-full accent-[#0596AF]" /></div>
              {vol.conLados && <div><h3 className={titulo}>Mirar desde</h3>
                <div className="grid grid-cols-3 gap-2">{LADOS.map(([n, giro, inclinacion]) => <button key={n} type="button" className={chico(vista.giro === giro && vista.inclinacion === inclinacion)} onClick={() => setVista(v => ({ ...v, giro, inclinacion, dx: 0, dy: 0 }))}>{n}</button>)}</div></div>}
              {vol.conMedidas && <div><h3 className={titulo}>Mediciones</h3>
                {medidas.length + medidas3d.length === 0 ? <p className="text-sm font-medium text-slate-600">Elige “Medir” y arrastra sobre un corte, o toca dos puntos en el 3D.</p> : (
                  <ul className="space-y-1.5">{medidas.map(m => (
                    <li key={m.id} className="flex items-center rounded-xl border border-slate-200 pl-3"><button type="button" onClick={() => irA(m)} className="min-h-11 flex-1 text-left text-sm font-bold text-slate-800">{textoMm(m.mm)} <span className="text-xs font-medium text-slate-600">{PLANOS[m.plano].nombre} {m.corte + 1}</span></button>
                      <button type="button" aria-label={`Borrar medición de ${textoMm(m.mm)}`} onClick={() => setMedidas(l => l.filter(x => x.id !== m.id))} className="grid h-11 w-11 place-items-center text-slate-500 hover:text-red-600"><Trash2 size={15} /></button></li>))}
                    {medidas3d.map(m => (
                    <li key={m.id} className="flex items-center rounded-xl border border-slate-200 pl-3"><button type="button" onClick={() => solo && setSolo('3d')} className="min-h-11 flex-1 text-left text-sm font-bold text-slate-800">≈ {textoMm(m.mm)} <span className="text-xs font-medium text-slate-600">3D, aproximada</span></button>
                      <button type="button" aria-label={`Borrar medición 3D de ${textoMm(m.mm)}`} onClick={() => setMedidas3d(l => l.filter(x => x.id !== m.id))} className="grid h-11 w-11 place-items-center text-slate-500 hover:text-red-600"><Trash2 size={15} /></button></li>))}</ul>)}
                {medidas3d.length > 0 && <p className="mt-2 text-xs font-medium text-slate-600">La medida en 3D es en línea recta y depende de cuánto hueso se muestra. Para decidir, mide en los cortes.</p>}</div>}
              <p className="border-t border-slate-200 pt-4 text-xs font-medium text-slate-600">Para revisar y mostrar al paciente. No reemplaza el informe ni el programa del centro para planificar implantes.</p>
            </aside>
          )}
          <div className="flex min-w-0 flex-1 flex-col bg-[#1e293b]">
            {movil && <div className="flex shrink-0 gap-1 bg-[#071B39] p-1" role="group" aria-label="Vista">{([...planos, '3d'] as Cual[]).map(c => <button key={c} type="button" aria-pressed={solo === c} onClick={() => setSolo(c)} className={`min-h-11 flex-1 rounded-lg text-xs font-bold ${solo === c ? 'bg-white text-[#071B39]' : 'text-white'}`}>{c === '3d' ? '3D' : PLANOS[c].nombre}</button>)}</div>}
            <div className={`grid min-h-0 flex-1 gap-px ${solo ? 'grid-cols-1 grid-rows-1' : 'grid-cols-2 grid-rows-2'}`}>
              {planos.filter(p => !solo || solo === p).map(corte)}
              {(!solo || solo === '3d') && <Panel3D vol={vol} vista={vista3d} alVista={setVista} mover={herramienta === 'mover'} medir={herramienta === 'medir'} medidas={medidas3d} alMedir={m => setMedidas3d(l => [...l, { ...m, id: Date.now() }])} grande={solo === '3d'} alAgrandar={() => setSolo(solo === '3d' ? null : '3d')} />}
            </div>
            <p className="hidden shrink-0 bg-[#071B39] px-4 py-2 text-xs font-medium text-white/90 md:block"><b>Rueda</b> recorrer cortes (3D: acercar) <b className="ml-4">Botón derecho</b> acercar <b className="ml-4">Botón central</b> desplazar</p>
          </div>
        </div>
      </>)}
    </div>, document.body)
}
