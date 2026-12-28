'use client'
// Visor de scanner dental (CBCT en DICOM). El archivo se abre en este computador y solo se sube al apretar "Guardar en la ficha".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Box, Camera, Check, Drill, FlipVertical2, MessageSquareText, Save, Spline, Triangle, Waves, Contrast, Crosshair, FileArchive, FolderOpen, Loader2, Move, RotateCw, RotateCcw, Ruler, SlidersHorizontal, Trash2, X, ZoomIn } from 'lucide-react'
import { abrirZip, armarVolumen, leerEstudio, type Archivo, type Serie, type Volumen } from '@/lib/scanner/dicom'
import { SIN_GIRO, desgirar, girar, matriz, mismos, nivelar, type Angulos } from '@/lib/scanner/alinear'
import { borrarScanner, descargarScanner, esSoloStl, bajarModelo, guardarCaptura, guardarScanner, guardarVista, subirModelo, listarScanners, type ScannerGuardado } from '@/lib/scanner/guardar'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import type { Vista3D } from '@/lib/scanner/render3d'
import type { Borrado } from '@/lib/scanner/volumen3d'
import Controles3D, { AJUSTES_INICIALES, type AjustesVista } from './Controles3D'
import { SIN_MARCAS, distanciaNervio, enPlano, grados, largo, leerStl, mallaCache, mover, nuevoId, puntaImplante, resta, suma, unidad, cortarMalla, type Implante, type Linea, type Malla, type Marcas, type Modelo, type Nervio, type V3 } from '@/lib/scanner/marcas'
import { aEnderezado, aOriginal, enPanoramica, hacerCurva, puntoDeCurva } from '@/lib/scanner/arco'
import { Panoramica, Transversal } from './VistaPanoramica'
import UnirModelo from './UnirModelo'
import VisorModelos, { type ModeloAbierto } from './VisorModelos'
import { componerCaptura } from '@/lib/scanner/captura'
import PanelCorte, { type AlPuntero, PLANOS, textoMm, type Herramienta, type Medida, type P3, type Plano } from './PanelCorte'
import Panel3D, { type Medida3D } from './Panel3D'

const HERRAMIENTAS: [Herramienta, string, typeof Move][] = [['cruz', 'Recorrer', Crosshair], ['contraste', 'Contraste', Contrast], ['mover', 'Desplazar', Move], ['acercar', 'Acercar', ZoomIn], ['medir', 'Medir', Ruler], ['angulo', 'Ángulo', Triangle], ['nota', 'Nota', MessageSquareText], ['nervio', 'Nervio', Waves], ['implante', 'Implante', Drill], ['enderezar', 'Enderezar', RotateCw]]
const CON_ESCALA: Herramienta[] = ['medir', 'angulo', 'nervio', 'implante']
const DIAMETROS = [3, 3.3, 3.5, 3.75, 4, 4.3, 4.5, 5, 6], LARGOS = [6, 8, 10, 11.5, 13, 15]
const COLORES: V3[] = [[0.62, 0.85, 0.55], [0.95, 0.72, 0.45], [0.75, 0.62, 0.95]]
const mm1 = (n: number) => n.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
// Todo lo que se guarda junto al scanner, siempre con la misma forma
const paraFicha = (v: any) => ({ medidas: v?.medidas || [], medidas3d: v?.medidas3d || [], ang: v?.ang || SIN_GIRO, marcas: { ...SIN_MARCAS, ...(v?.marcas || {}) } as Marcas, arco: (v?.arco || []) as V3[], borrados: (v?.borrados || []) as Borrado[], modelos: ((v?.modelos || []) as Modelo[]).map(({ id, nombre, m, mover: mo, visible, error }) => ({ id, nombre, m, mover: mo, visible, error })) })
const R = Math.PI / 2
const LADOS: [string, number, number][] = [['Frontal', 0, 0], ['Posterior', 2 * R, 0], ['Superior', 0, R], ['Derecha', -R, 0], ['Izquierda', R, 0], ['Inferior', 0, -R]]
const VISTA_INICIAL: Vista3D = { giro: -0.45, inclinacion: 0.2, zoom: 1, dx: 0, dy: 0, modo: 'hueso', nivel: 0.42 }
type Cual = Plano | '3d' | 'pano'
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

export default function VisorScanner({ pacienteId, paciente, onCerrar, alCapturar }: { alCapturar?: () => void; pacienteId: string; paciente?: string; onCerrar: () => void }) {
  const [lista, setLista] = useState<ScannerGuardado[]>([]), [guardado, setGuardado] = useState<ScannerGuardado | null>(null), [guardando, setGuardando] = useState(''), [esAdmin, setEsAdmin] = useState(false), [vistaGuardada, setVistaGuardada] = useState('')
  const [series, setSeries] = useState<Serie[]>([]), [serie, setSerie] = useState<Serie | null>(null), [vol, setVol] = useState<Volumen | null>(null)
  const [avance, setAvance] = useState(''), [error, setError] = useState(''), [encima, setEncima] = useState(false)
  const [cursor, setCursor] = useState<P3>([0, 0, 0]), [ventana, setVentana] = useState<[number, number]>([0, 1]), [preset, setPreset] = useState('auto'), [invertir, setInvertir] = useState(false)
  const [herramienta, setHerramienta] = useState<Herramienta>('cruz'), [medidas, setMedidas] = useState<Medida[]>([]), [medidas3d, setMedidas3d] = useState<Medida3D[]>([]), [vista, setVista] = useState<Vista3D>(VISTA_INICIAL)
  const [solo, setSolo] = useState<Cual | null>(null), [movil, setMovil] = useState(false), [panel, setPanel] = useState(true), [version, setVersion] = useState(0)
  const [ang, setAng] = useState<Angulos>(SIN_GIRO)
  const [marcas, setMarcas] = useState<Marcas>(SIN_MARCAS), [arco, setArco] = useState<V3[]>([]), [modelos, setModelos] = useState<Modelo[]>([]), [tris, setTris] = useState<Record<string, Float32Array>>({})
  const [pano, setPano] = useState(false), [sitio, setSitio] = useState({ s: 0, z: 0 }), [grosor, setGrosor] = useState(10), [separacion, setSeparacion] = useState(2), [zoomT, setZoomT] = useState(1)
  const [elegido, setElegido] = useState<string>(), [pendientes, setPendientes] = useState<V3[]>([]), [lineaActual, setLineaActual] = useState<Linea | null>(null), [lado, setLado] = useState<Nervio['lado']>('Derecho')
  const [soloStl, setSoloStl] = useState<{ lista: ModeloAbierto[]; guardado: ScannerGuardado | null } | null>(null)
  const [ajustes, setAjustes] = useState<AjustesVista>(AJUSTES_INICIALES), [borrados, setBorrados] = useState<Borrado[]>([]), [lazo, setLazo] = useState<{ fuera: boolean } | null>(null), [lineas, setLineas] = useState(true)
  const [uniendo, setUniendo] = useState<{ nombre: string; tris: Float32Array; archivo: Blob } | null>(null), [capturando, setCapturando] = useState(false)
  const agarre = useRef<any>(null), archivosStl = useRef(new Map<string, Blob>()), zona = useRef<HTMLDivElement>(null)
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
  const paraGuardar = paraFicha({ medidas, medidas3d, ang, marcas, arco, borrados, modelos }), firma = JSON.stringify(paraGuardar), conCambios = !!guardado && !!vol && firma !== vistaGuardada
  const salirDe = () => guardando ? window.confirm('El scanner se está guardando. Si sales ahora, no quedará en la ficha. ¿Salir igual?') : !conCambios || window.confirm('Hay marcas o mediciones sin guardar. ¿Salir igual?')
  const cerrar = () => { if (lazo) setLazo(null); else if (uniendo) setUniendo(null); else if (salirDe()) onCerrar() }
  const conStl = useRef(false); conStl.current = !!soloStl // ese visor maneja su propio cierre
  const cerrarRef = useRef(cerrar); cerrarRef.current = cerrar
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape' && !conStl.current) cerrarRef.current() }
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
    const de = paraFicha(g?.vista)
    setMedidas(de.medidas); setMedidas3d(de.medidas3d); setAng(de.ang); setMarcas(de.marcas); setArco(de.arco); setBorrados(de.borrados); setAjustes(AJUSTES_INICIALES); setLazo(null); setModelos(de.modelos.map(x => ({ ...x, subido: true }))); setTris({}); setPano(false); setPendientes([]); setElegido(undefined); archivosStl.current.clear()
    setGuardado(g); setVistaGuardada(JSON.stringify(de)); setVol(v); setAvance('')
    for (const x of de.modelos) bajarModelo(g!, x.id).then(b => { if (turno.current === t) setTris(r => ({ ...r, [x.id]: leerStl(b) })) }).catch(e => toast.error(e.message))
  }
  const intentar = async (f: (t: number) => Promise<void>) => {
    const t = ++turno.current
    try { await f(t) } catch (e: any) {
      if (turno.current !== t) return
      setAvance(''); setError(e instanceof RangeError ? 'No hay memoria suficiente en este equipo para abrir el scanner.' : e?.message || 'No se pudo abrir el scanner.')
    }
  }
  // STL sin scanner: escaneos intraorales, modelos de ortodoncia, coronas
  const verModelos = async (lista: Archivo[], t: number, g: ScannerGuardado | null = null) => {
    if (lista.length > 8) throw new Error('Abre hasta 8 modelos a la vez.')
    const l: ModeloAbierto[] = []
    for (const [i, a] of lista.entries()) {
      if (a.blob.size > 150 * 1024 * 1024) throw new Error(`“${a.nombre}” es demasiado grande. Expórtalo con menos resolución.`)
      if (turno.current === t) setAvance(`Abriendo modelo ${i + 1} de ${lista.length}`)
      l.push({ nombre: g?.vista?.modelos?.[i]?.nombre || a.nombre.split('/').pop()!.replace(/\.stl$/i, '').slice(0, 60), tris: leerStl(await a.blob.arrayBuffer()), blob: a.blob })
    }
    if (turno.current !== t) return
    setAvance(''); setSoloStl({ lista: l, guardado: g })
  }
  const abrir = (files: File[]) => files.length && intentar(async t => {
    setError(''); setVol(null); setSerie(null); setSeries([]); setAvance('Leyendo archivos')
    const di = (x: string) => { if (turno.current === t) setAvance(x) }
    const stl = files.filter(f => /\.stl$/i.test(f.name))
    if (stl.length === files.length) { await verModelos(stl.map(f => ({ nombre: f.name, blob: f })), t); return }
    const lista: Archivo[] = []
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) lista.push(...await abrirZip(f, di))
      else lista.push({ nombre: f.name, blob: f })
    }
    const s = await leerEstudio(lista, di)
    if (turno.current !== t) return
    if (!s.length && lista.some(a => /\.stl$/i.test(a.nombre))) { await verModelos(lista.filter(a => /\.stl$/i.test(a.nombre)), t); return }
    if (!s.length) throw new Error(files.some(f => /\.(rar|7z)$/i.test(f.name))
      ? 'Ese archivo está en RAR o 7z. Descomprímelo y elige la carpeta.'
      : 'No encontré un scanner en formato DICOM en esos archivos. Si el centro lo entregó como proyecto de su programa, pídeles el estudio "en DICOM".')
    setSeries(s); await cargarSerie(s[0], t)
  })

  const abrirGuardado = (g: ScannerGuardado) => intentar(async t => {
    setError(''); setVol(null); setSerie(null); setSeries([]); setAvance('Descargando')
    const di = (x: string) => { if (turno.current === t) setAvance(x) }
    const partes = await descargarScanner(g, di)
    if (esSoloStl(g)) { await verModelos(partes, t, g); return }
    const s = await leerEstudio(partes, di)
    if (turno.current !== t) return
    if (!s.length) throw new Error('El scanner guardado no se pudo leer.')
    setSeries(s); await cargarSerie(s[0], t, g)
  })
  const guardar = async () => {
    if (!serie || !vol || guardando) return
    const t = turno.current, vista = paraGuardar, f = firma
    try {
      let destino = guardado
      if (!destino) {
        if (otraPersona && !window.confirm(`El archivo dice “${serie.paciente}” y esta ficha es de ${paciente}.\n\n¿Guardarlo igual en esta ficha?`)) return
        const nombre = window.prompt('Nombre para el scanner', `Scanner ${fechaDicom(serie.fecha)}`.trim())
        if (nombre === null) return
        setGuardando('Guardando')
        const g = await guardarScanner(pacienteId, serie, nombre, { ...vista, modelos: [] }, setGuardando, () => turno.current === t)
        setLista(l => [g, ...l]); setGuardado(g); setVistaGuardada(JSON.stringify({ ...vista, modelos: [] })); destino = g
        if (!vista.modelos.length) { toast.success('Scanner guardado en la ficha'); return }
      }
      setGuardando('Guardando')
      for (const x of modelos) if (!x.subido) { await subirModelo(destino, x.id, archivosStl.current.get(x.id)!); setModelos(l => l.map(y => y.id === x.id ? { ...y, subido: true } : y)) }
      const d = destino; await guardarVista(d, vista); setLista(l => l.map(x => x.id === d.id ? { ...x, vista } : x)); toast.success(guardado ? 'Cambios guardados en la ficha' : 'Scanner guardado en la ficha')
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
  // Punto del paciente donde está la cruz de los cortes, en mm del estudio
  const cruz3d = useMemo<V3>(() => vol ? aOriginal(vol, matriz(ang), cursor.map((x, i) => (x + 0.5) * vol.mm[i]) as V3) : [0, 0, 0], [vol, ang, cursor])
  const vista3d = useMemo(() => ({ ...vista, base: matriz(ang), cruz: lineas ? cruz3d : undefined }), [vista, ang, lineas, cruz3d]), ajustes3d = useMemo(() => ({ ...ajustes, borrados }), [ajustes, borrados])
  // El panel 3D devuelve la vista completa: la base y la cruz se calculan aquí
  const alVista3d = useCallback((v: Vista3D) => setVista({ ...v, base: undefined, cruz: undefined }), [])
  const encerrar = (b: Borrado) => { setBorrados(l => [...l, b]); setLazo(null); toast.success('Listo. El archivo no cambió.', { action: { label: 'Deshacer', onClick: () => setBorrados(l => l.filter(x => x !== b)) } }) }
  // Al enderezar, la cruz sigue sobre el mismo punto del paciente
  const enderezar = (nuevo: Angulos) => {
    if (!vol) return
    const medio = vol.dims.map((n, i) => n * vol.mm[i] / 2), p = cursor.map((x, i) => (x + 0.5) * vol.mm[i] - medio[i]), q = desgirar(matriz(nuevo), girar(matriz(ang), p))
    setAng(nuevo); setCursor(q.map((x, i) => Math.min(vol.dims[i] - 1, Math.max(0, Math.round((x + medio[i]) / vol.mm[i] - 0.5)))) as P3)
  }
  const irA = (m: Medida) => { const c = [...cursor] as P3; c[PLANOS[m.plano].n] = m.corte; setAng(m.ang); setCursor(c); if (solo && solo !== m.plano) setSolo(m.plano) }
  const restablecer = () => { if (!vol) return; setCursor(vol.dims.map(n => n >> 1) as P3); elegirPreset(vol.ventanaEstudio ? 'estudio' : 'auto'); setInvertir(false); setVista(VISTA_INICIAL); setAjustes(AJUSTES_INICIALES); setLazo(null); setAng(SIN_GIRO); setVersion(v => v + 1) }

  // ---------- Marcas sobre el paciente ----------
  const giro = useMemo(() => matriz(ang), [ang]), curva = useMemo(() => vol && hacerCurva(vol, giro, arco), [vol, giro, arco])
  const irAPunto = (p: V3) => {
    if (!vol) return
    const a = aEnderezado(vol, giro, p); setCursor(a.map((x, i) => Math.min(vol.dims[i] - 1, Math.max(0, Math.floor(x / vol.mm[i])))) as P3)
    if (curva) { const [s, z] = enPanoramica(vol, giro, curva, p); setSitio({ s, z }) }
  }
  const moverPano = (s: number, z: number) => { if (!vol || !curva) return; const [x, y] = puntoDeCurva(curva, s); setSitio({ s, z }); setCursor([x, y, z].map((q, i) => Math.min(vol.dims[i] - 1, Math.max(0, Math.floor(q / vol.mm[i])))) as P3) }
  const habiaCurva = useRef(false)
  useEffect(() => { // primera curva: parte en el centro del arco
    if (curva && !habiaCurva.current && vol) setSitio({ s: curva.largo / 2, z: arco.reduce((a, p) => a + aEnderezado(vol, giro, p)[2], 0) / arco.length })
    habiaCurva.current = !!curva
  }, [curva, vol, giro, arco])
  const usar = (h: Herramienta) => { setHerramienta(h); setPendientes([]); if (h !== 'arco' && !movil && ['nervio', 'implante'].includes(h)) setPanel(true) }
  const verPano = (si: boolean) => { setPano(si); if (movil) setSolo(si ? (curva ? 'pano' : 'axial') : 'axial'); else setSolo(null); if (si && !curva) usar('arco'); else if (herramienta === 'arco') usar('cruz') }
  const cambiarImplante = (id: string, f: (i: Implante) => Partial<Implante>) => setMarcas(m => ({ ...m, implantes: m.implantes.map(i => i.id === id ? { ...i, ...f(i) } : i) }))
  const quitar = (k: keyof Marcas, id: string) => setMarcas(m => ({ ...m, [k]: (m[k] as any[]).filter(x => x.id !== id) }))

  const alPuntero: AlPuntero = (fase, p, tol, pl) => {
    if (!vol) return
    const plana = (q: V3) => { const a = enPlano(pl, q), b = enPlano(pl, p); return Math.hypot(a[0] - b[0], a[1] - b[1]) }
    if (herramienta === 'medir') {
      if (fase === 'abajo') setLineaActual({ id: nuevoId(), a: p, b: p })
      else if (fase === 'mueve') setLineaActual(l => l && { ...l, b: p })
      else { if (lineaActual && largo(resta(lineaActual.a, p)) > tol / 2) setMarcas(m => ({ ...m, lineas: [...m.lineas, { ...lineaActual, b: p }] })); setLineaActual(null) }
    } else if (herramienta === 'arco') {
      if (fase === 'abajo') { let i = arco.findIndex(q => plana(q) < tol); if (i < 0) { i = arco.length; setArco(a => [...a, p]) } agarre.current = i }
      else if (fase === 'mueve') { const i = agarre.current; if (i != null) setArco(a => a.map((q, k) => k === i ? p : q)) } else agarre.current = null
    } else if (herramienta === 'implante') {
      if (fase === 'abajo') {
        for (const i of [...marcas.implantes].reverse()) {
          if (!cortarMalla(mallaCache(i), pl).length) continue
          const punta = puntaImplante(i), a = enPlano(pl, i.p), b = enPlano(pl, punta), q = enPlano(pl, p), dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
          const que = plana(punta) < tol && plana(punta) < plana(i.p) ? 'punta' : plana(i.p) < tol || Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t) < i.diam / 2 + tol * 0.2 ? 'mover' : ''
          if (que) { setElegido(i.id); agarre.current = { id: i.id, que, delta: resta(que === 'punta' ? punta : i.p, p) }; return }
        }
        // Nuevo: apunta hacia el hueso según esté arriba o abajo del plano de la curva o del centro
        const alt = aEnderezado(vol, giro, p)[2], ref = arco.length ? arco.reduce((s, q) => s + aEnderezado(vol, giro, q)[2], 0) / arco.length : vol.dims[2] * vol.mm[2] / 2
        const i: Implante = { id: nuevoId(), p, dir: girar(giro, [0, 0, alt >= ref ? 1 : -1]), largo: 10, diam: 4 }
        setMarcas(m => ({ ...m, implantes: [...m.implantes, i] })); setElegido(i.id); agarre.current = { id: i.id, que: 'mover', delta: [0, 0, 0] }
      } else if (fase === 'mueve' && agarre.current?.id) { const g = agarre.current, q = suma(p, g.delta); cambiarImplante(g.id, i => g.que === 'mover' ? { p: q } : largo(resta(q, i.p)) > 1 ? { dir: unidad(resta(q, i.p)) } : {}) }
      else if (fase === 'arriba') agarre.current = null
    } else if (fase === 'arriba') {
      if (herramienta === 'nota') { const texto = window.prompt('Texto de la nota (ej.: lesión apical 2.6)')?.trim(); if (texto) setMarcas(m => ({ ...m, notas: [...m.notas, { id: nuevoId(), p, texto: texto.slice(0, 80) }] })) }
      else if (herramienta === 'angulo') { const l = [...pendientes, p]; if (l.length === 3) { setMarcas(m => ({ ...m, angulos: [...m.angulos, { id: nuevoId(), p: l as [V3, V3, V3] }] })); setPendientes([]) } else setPendientes(l) }
      else if (herramienta === 'nervio') setMarcas(m => ({ ...m, nervios: m.nervios.some(n => n.lado === lado) ? m.nervios.map(n => n.lado === lado ? { ...n, p: [...n.p, p] } : n) : [...m.nervios, { id: nuevoId(), lado, p: [p] }] }))
    }
  }

  // ---------- Modelos STL ----------
  const mallasModelos = useMemo<Malla[]>(() => modelos.flatMap((x, i) => x.visible && tris[x.id] ? [{ clave: x.id, cortar: true, color: COLORES[i % 3], tris: mover(tris[x.id], x.m, girar(giro, x.mover)) }] : []), [modelos, tris, giro])
  const mallas = useMemo<Malla[]>(() => [...mallasModelos, ...marcas.implantes.map(i => ({ clave: i.id, color: [0.45, 0.78, 0.98] as V3, tris: mallaCache(i) })), ...marcas.nervios.filter(n => n.p.length > 1).map(n => ({ clave: n.id, color: [0.98, 0.55, 0.2] as V3, tris: mallaCache(n) }))], [mallasModelos, marcas.implantes, marcas.nervios])
  const abrirStl = async (f?: File) => {
    if (!f) return
    try {
      if (!/\.stl$/i.test(f.name)) throw new Error('El modelo debe estar en formato STL. En el escáner intraoral elige exportar como STL.')
      if (f.size > 150 * 1024 * 1024) throw new Error('El modelo es demasiado grande. Expórtalo con menos resolución.')
      setUniendo({ nombre: f.name.replace(/\.stl$/i, '').slice(0, 60), tris: leerStl(await f.arrayBuffer()), archivo: f })
    } catch (e: any) { toast.error(e.message) }
  }

  // ---------- Captura a la ficha ----------
  const capturar = async () => {
    if (!zona.current || !serie || capturando) return
    if (otraPersona && !window.confirm(`El archivo dice “${serie.paciente}” y esta ficha es de ${paciente}.\n\n¿Guardar la captura igual en esta ficha?`)) return
    setCapturando(true)
    try {
      const c = await componerCaptura(zona.current, [paciente, serie.fecha && `Scanner del ${fechaDicom(serie.fecha)}`, 'Imagen de referencia'].filter(Boolean).join('  ·  '))
      await guardarCaptura(pacienteId, c, `Captura scanner ${fechaDicom(serie.fecha)}`.trim()); toast.success('Captura guardada en RX y Multimedia'); alCapturar?.()
    } catch (e: any) { toast.error(e?.message || 'No se pudo guardar la captura.') } finally { setCapturando(false) }
  }

  // Aviso si el nombre del scanner no se parece al de la ficha
  const palabras = (s: string) => sinTildes(s).split(/[^a-z]+/).filter(p => p.length > 2)
  const otraPersona = !!(vol && paciente && serie?.paciente && palabras(serie.paciente).length && !palabras(serie.paciente).some(p => palabras(paciente).includes(p)))

  const sel = { implante: elegido, pendientes, lineaActual }
  const planos: Plano[] = ['axial', 'coronal', 'sagital']
  const corte = (p: Plano) => <PanelCorte key={p} vol={vol!} plano={p} cursor={cursor} alCursor={setCursor} ventana={ventana} alVentana={alVentana} invertir={invertir} herramienta={herramienta} medidas={medidas} alMedir={medir} grande={solo === p} alAgrandar={() => setSolo(solo === p ? null : p)} version={version} ang={ang} alNivelar={(h, v, dh, dv) => enderezar(nivelar(ang, h, v, dh, dv))} marcas={marcas} modelos={mallasModelos} sel={sel} alPuntero={alPuntero} arco={arco} />
  const titulo = 'mb-2 text-sm font-bold text-slate-800', selector = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-[#0596AF]'
  const chico = (activo: boolean) => `min-h-10 rounded-xl border px-2 text-xs font-bold transition-colors ${activo ? 'border-[#0596AF] bg-[#E6F6F9] text-[#036477]' : 'border-slate-200 bg-white text-slate-700 hover:border-[#0596AF]'}`

  const herr = (activo: boolean) => `flex min-h-12 min-w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-bold disabled:opacity-40 ${activo ? 'bg-[#E6F6F9] text-[#036477]' : 'text-slate-600 hover:bg-slate-100'}`

  const selectores = (
    <div className="flex flex-wrap justify-center gap-3">
      <button type="button" onClick={() => carpeta.current?.click()} className="flex min-h-12 items-center gap-2 rounded-xl bg-[#047C91] px-5 text-sm font-bold text-white hover:bg-[#036477]"><FolderOpen size={18} /> Elegir carpeta</button>
      <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:border-[#0596AF]"><FileArchive size={18} /> Elegir ZIP o STL
        <input type="file" multiple className="sr-only" data-zip onChange={e => { abrir(Array.from(e.target.files || [])); e.target.value = '' }} /></label>
    </div>
  )

  if (soloStl) return createPortal(<VisorModelos pacienteId={pacienteId} paciente={paciente} iniciales={soloStl.lista} guardado={soloStl.guardado} alCapturar={alCapturar} onCerrar={onCerrar}
    alGuardar={g => setLista(l => l.some(x => x.id === g.id) ? l.map(x => x.id === g.id ? g : x) : [g, ...l])} alVolver={() => setSoloStl(null)} />, document.body)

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
                    <span className="min-w-0"><b className="block truncate text-sm text-slate-800">{g.nombre}</b><span className="block text-xs font-medium text-slate-600">{[esSoloStl(g) ? 'Modelo STL' : `${g.cortes} cortes`, `${Math.max(1, Math.round(g.bytes / 1048576))} MB`, `Guardado el ${new Date(g.creado_en).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}${g.subido_por_nombre ? ` por ${g.subido_por_nombre}` : ''}`].join(' · ')}</span></span></button>
                    {esAdmin && <button type="button" onClick={() => eliminar(g)} aria-label={`Eliminar ${g.nombre}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>}</li>))}</ul></section>}
            <div className="rounded-3xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
              <Box className="mx-auto mb-4 text-[#0596AF]" size={40} />
              <h3 className="text-lg font-bold text-slate-800">Abre un scanner o un modelo STL</h3>
              <p className="mx-auto mb-6 mt-2 max-w-md text-sm font-medium text-slate-600">Elige la carpeta completa del CD o pendrive, o el ZIP que envió el centro. También puedes abrir uno o varios modelos STL, o arrastrar los archivos aquí.</p>
              {selectores}
              {error && <p role="alert" className="mt-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-left text-sm font-semibold text-red-700"><AlertTriangle size={18} className="mt-0.5 shrink-0" />{error}</p>}
            </div></div>
          )}
        </div>
      ) : (<>
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 px-3 py-1.5" role="toolbar" aria-label="Herramientas">
          <button type="button" aria-pressed={panel} onClick={() => setPanel(p => !p)} className={herr(panel)}><SlidersHorizontal size={18} /> Ajustes</button>
          <span className="mx-1 h-7 w-px shrink-0 bg-slate-200" />
          {HERRAMIENTAS.map(([h, nombre, Icono]) => <button key={h} type="button" aria-pressed={herramienta === h} disabled={CON_ESCALA.includes(h) && !vol.conMedidas} onClick={() => usar(h)} className={herr(herramienta === h)}><Icono size={18} /> {nombre}</button>)}
          <span className="mx-1 h-9 w-px shrink-0 bg-slate-200" />
          <button type="button" aria-pressed={pano} disabled={!vol.conMedidas} onClick={() => verPano(!pano)} className={herr(pano)}><Spline size={18} /> Panorámica</button>
          <label className={`${herr(false)} cursor-pointer`}><Box size={18} /> Modelo STL<input type="file" accept=".stl" className="sr-only" data-stl onChange={e => { abrirStl(e.target.files?.[0]); e.target.value = '' }} /></label>
          <button type="button" onClick={capturar} disabled={capturando} className={herr(false)}>{capturando ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />} Captura</button>
          <span className="mx-1 h-7 w-px shrink-0 bg-slate-200" />
          <button type="button" onClick={restablecer} className={herr(false)}><RotateCcw size={18} /> Restablecer</button>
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
              {pano && <div><h3 className={titulo}>Panorámica</h3>
                {!curva ? <p className="text-sm font-medium text-slate-600">En el corte axial, recorre con la rueda hasta ver bien los dientes. Luego toca de 5 a 7 puntos siguiendo el arco, de un lado al otro.</p> : <>
                  <label className="block text-xs font-semibold text-slate-600"><span className="flex justify-between"><span>Grosor</span><span className="text-slate-800">{grosor} mm</span></span><input type="range" aria-label="Grosor de la panorámica" min={1} max={25} value={grosor} onChange={e => setGrosor(Number(e.target.value))} className="h-8 w-full accent-[#0596AF]" /></label>
                  <p className="mb-1 text-xs font-semibold text-slate-600">Distancia entre transversales</p><div className="grid grid-cols-4 gap-2">{[1, 2, 3, 5].map(n => <button key={n} type="button" aria-pressed={separacion === n} className={chico(separacion === n)} onClick={() => setSeparacion(n)}>{n} mm</button>)}</div></>}
                <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" aria-pressed={herramienta === 'arco'} className={chico(herramienta === 'arco')} onClick={() => { usar('arco'); if (movil) { setSolo('axial'); setPanel(false) } }}>{arco.length ? 'Editar curva' : 'Marcar curva'}</button><button type="button" disabled={!arco.length} className={`${chico(false)} disabled:opacity-40`} onClick={() => { setArco([]); usar('arco'); if (movil) setSolo('axial') }}>Borrar curva</button></div></div>}
              {herramienta === 'angulo' && <p className="rounded-xl bg-[#E6F6F9] p-3 text-sm font-semibold text-[#036477]">Toca 3 puntos en un corte. El segundo es la esquina del ángulo.</p>}
              {herramienta === 'nota' && <p className="rounded-xl bg-[#E6F6F9] p-3 text-sm font-semibold text-[#036477]">Toca el lugar en un corte y escribe la nota.</p>}
              {(herramienta === 'nervio' || marcas.nervios.length > 0) && <div><h3 className={titulo}>Nervio dentario</h3>
                <p className="mb-2 text-xs font-medium text-slate-600">Elige el lado y toca el conducto en varios cortes, en orden. Lo más cómodo es en los transversales.</p>
                <div className="grid grid-cols-2 gap-2">{(['Derecho', 'Izquierdo'] as const).map(l => <button key={l} type="button" aria-pressed={lado === l} className={chico(lado === l)} onClick={() => { setLado(l); usar('nervio') }}>{l} ({marcas.nervios.find(n => n.lado === l)?.p.length || 0})</button>)}</div>
                <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" disabled={!marcas.nervios.some(n => n.lado === lado)} className={`${chico(false)} disabled:opacity-40`} onClick={() => setMarcas(m => ({ ...m, nervios: m.nervios.map(n => n.lado === lado ? { ...n, p: n.p.slice(0, -1) } : n).filter(n => n.p.length) }))}>Quitar último punto</button><button type="button" disabled={!marcas.nervios.some(n => n.lado === lado)} className={`${chico(false)} disabled:opacity-40`} onClick={() => setMarcas(m => ({ ...m, nervios: m.nervios.filter(n => n.lado !== lado) }))}>Borrar {lado.toLowerCase()}</button></div></div>}
              {(herramienta === 'implante' || marcas.implantes.length > 0) && <div><h3 className={titulo}>Implante simulado</h3>
                {marcas.implantes.length === 0 ? <p className="text-sm font-medium text-slate-600">Toca un corte para ponerlo. Arrastra el cuerpo para moverlo y la punta para inclinarlo.</p> : <ul className="space-y-2">{marcas.implantes.map((i, k) => { const d = distanciaNervio(i, marcas.nervios); return (
                  <li key={i.id} className={`rounded-xl border p-2 ${elegido === i.id ? 'border-[#0596AF]' : 'border-slate-200'}`}>
                    <div className="flex items-center"><button type="button" className="min-h-10 flex-1 text-left text-sm font-bold text-slate-800" onClick={() => { setElegido(i.id); irAPunto(suma(i.p, i.dir, i.largo / 2)) }}>Implante {k + 1} <span className="text-xs font-medium text-slate-600">{mm1(i.diam)} × {mm1(i.largo)} mm</span></button>
                      <button type="button" aria-label={`Dar vuelta implante ${k + 1}`} title="Dar vuelta" className="grid h-10 w-10 place-items-center text-slate-500 hover:text-[#036477]" onClick={() => cambiarImplante(i.id, x => ({ dir: [-x.dir[0], -x.dir[1], -x.dir[2]] }))}><FlipVertical2 size={15} /></button><button type="button" aria-label={`Borrar implante ${k + 1}`} className="grid h-10 w-10 place-items-center text-slate-500 hover:text-red-600" onClick={() => quitar('implantes', i.id)}><Trash2 size={15} /></button></div>
                    {elegido === i.id && <div className="mt-1 grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-slate-600">Diámetro<select aria-label="Diámetro" className={selector} value={i.diam} onChange={e => cambiarImplante(i.id, () => ({ diam: Number(e.target.value) }))}>{DIAMETROS.map(x => <option key={x} value={x}>{x.toLocaleString('es-CL')} mm</option>)}</select></label><label className="text-xs font-semibold text-slate-600">Largo<select aria-label="Largo" className={selector} value={i.largo} onChange={e => cambiarImplante(i.id, () => ({ largo: Number(e.target.value) }))}>{LARGOS.map(x => <option key={x} value={x}>{x.toLocaleString('es-CL')} mm</option>)}</select></label></div>}
                    {d !== null && <p className={`mt-2 text-xs font-bold ${d < 2 ? 'text-red-700' : 'text-slate-700'}`}>{d <= 0 ? 'Toca el nervio trazado' : `A ${mm1(d)} mm del nervio trazado${d < 2 ? ': muy cerca' : ''}`}</p>}</li>) })}</ul>}
                <p className="mt-2 text-xs font-medium text-slate-600">Solo referencia visual. No sirve para planificar la cirugía ni para hacer una guía quirúrgica.</p></div>}
              {modelos.length > 0 && <div><h3 className={titulo}>Modelos STL</h3><ul className="space-y-2">{modelos.map((x, k) => (
                <li key={x.id} className="rounded-xl border border-slate-200 p-2"><div className="flex items-center"><label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm font-bold text-slate-800"><input type="checkbox" className="h-4 w-4 accent-[#0596AF]" checked={x.visible} onChange={e => setModelos(l => l.map(y => y.id === x.id ? { ...y, visible: e.target.checked } : y))} /><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: `rgb(${COLORES[k % 3].map(c => c * 255).join()})` }} /><span className="truncate">{x.nombre}</span></label>
                  <button type="button" aria-label={`Quitar ${x.nombre}`} className="grid h-10 w-10 place-items-center text-slate-500 hover:text-red-600" onClick={() => { if (window.confirm(`¿Quitar el modelo “${x.nombre}”?`)) setModelos(l => l.filter(y => y.id !== x.id)) }}><Trash2 size={15} /></button></div>
                  <p className="text-xs font-medium text-slate-600">{tris[x.id] ? `Diferencia entre los puntos marcados: ${mm1(x.error)} mm` : 'Descargando…'}</p>
                  <details className="mt-1"><summary className="cursor-pointer text-xs font-bold text-[#036477]">Ajuste fino</summary>{['Hacia la izquierda', 'Hacia atrás', 'Hacia arriba'].map((n, j) => <label key={n} className="mt-1 block text-xs font-semibold text-slate-600"><span className="flex justify-between"><span>{n}</span><span className="text-slate-800">{mm1(x.mover[j])} mm</span></span><input type="range" aria-label={`${n} ${x.nombre}`} min={-5} max={5} step={0.1} value={x.mover[j]} onChange={e => setModelos(l => l.map(y => y.id === x.id ? { ...y, mover: y.mover.map((q, i) => i === j ? Number(e.target.value) : q) as V3 } : y))} className="h-7 w-full accent-[#0596AF]" /></label>)}</details></li>))}</ul>
                <p className="mt-2 text-xs font-medium text-slate-600">Revisa en los cortes que el contorno de color siga el borde de los dientes.</p></div>}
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
              <Controles3D vol={vol} vista={vista} alVista={setVista} ajustes={ajustes} alAjustes={setAjustes} borrados={borrados} alBorrados={setBorrados} borrando={!!lazo} cruz={cruz3d} lineas={lineas} alLineas={setLineas} conMallas={mallas.length > 0} titulo={titulo} chico={chico}
                alBorrar={() => { if (lazo) { setLazo(null); return } setLazo({ fuera: false }); if (pano) verPano(false); if (movil) { setSolo('3d'); setPanel(false) } else if (solo && solo !== '3d') setSolo(null) }} />
              {vol.conLados && <div><h3 className={titulo}>Mirar desde</h3>
                <div className="grid grid-cols-3 gap-2">{LADOS.map(([n, giro, inclinacion]) => <button key={n} type="button" className={chico(vista.giro === giro && vista.inclinacion === inclinacion)} onClick={() => setVista(v => ({ ...v, giro, inclinacion, dx: 0, dy: 0 }))}>{n}</button>)}</div></div>}
              {vol.conMedidas && <div><h3 className={titulo}>Mediciones y notas</h3>
                {marcas.lineas.length + marcas.angulos.length + marcas.notas.length > 0 && <ul className="mb-1.5 space-y-1.5">{[...marcas.notas.map(n => ['notas', n.id, n.texto, 'Nota', n.p] as const), ...marcas.angulos.map(a => ['angulos', a.id, `${mm1(grados(a.p))}°`, 'Ángulo', a.p[1]] as const), ...marcas.lineas.map(l => ['lineas', l.id, textoMm(largo(resta(l.a, l.b))), 'Transversal', l.a] as const)].map(([k, id, t, tipo, p]) => (
                  <li key={id} className="flex items-center rounded-xl border border-slate-200 pl-3"><button type="button" onClick={() => irAPunto(p)} className="min-h-11 min-w-0 flex-1 text-left text-sm font-bold text-slate-800"><span className="break-words">{t}</span> <span className="text-xs font-medium text-slate-600">{tipo}</span></button><button type="button" aria-label={`Borrar ${tipo.toLowerCase()} ${t}`} onClick={() => quitar(k, id)} className="grid h-11 w-11 shrink-0 place-items-center text-slate-500 hover:text-red-600"><Trash2 size={15} /></button></li>))}</ul>}
                {medidas.length + medidas3d.length + marcas.lineas.length + marcas.angulos.length + marcas.notas.length === 0 ? <p className="text-sm font-medium text-slate-600">Elige “Medir” y arrastra sobre un corte, o toca dos puntos en el 3D.</p> : (
                  medidas.length + medidas3d.length > 0 && <ul className="space-y-1.5">{medidas.map(m => (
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
            {movil && <div className="flex shrink-0 gap-1 bg-[#071B39] p-1" role="group" aria-label="Vista">{([...planos, '3d', ...(curva && pano ? ['pano'] : [])] as Cual[]).map(c => <button key={c} type="button" aria-pressed={solo === c} onClick={() => setSolo(c)} className={`min-h-11 flex-1 rounded-lg text-xs font-bold ${solo === c ? 'bg-white text-[#071B39]' : 'text-white'}`}>{c === '3d' ? '3D' : c === 'pano' ? 'Panor.' : PLANOS[c].nombre}</button>)}</div>}
            <div ref={zona} className="relative flex min-h-0 flex-1 flex-col">
            {pano && herramienta === 'arco' && <div className="absolute inset-x-0 bottom-4 z-10 mx-auto flex w-fit max-w-[94%] flex-wrap items-center justify-center gap-3 rounded-2xl bg-white p-2 pl-4 shadow-xl"><p className="text-sm font-semibold text-slate-700">{arco.length === 0 ? 'Toca los dientes siguiendo el arco, de un lado al otro' : `${arco.length} ${arco.length === 1 ? 'punto' : 'puntos'} · arrastra uno para corregirlo`}</p>{arco.length > 0 && <button type="button" className={chico(false)} onClick={() => setArco(a => a.slice(0, -1))}>Quitar último</button>}<button type="button" disabled={!curva} onClick={() => { usar('cruz'); if (movil) setSolo('pano') }} className="min-h-11 rounded-xl bg-[#047C91] px-4 text-sm font-bold text-white disabled:opacity-40">Ver panorámica</button></div>}
            {pano && (movil ? solo === 'pano' : !solo) ? (!curva || herramienta === 'arco' ? <div className="grid min-h-0 flex-1 grid-cols-1">{corte('axial')}</div> : (
              <div className="grid min-h-0 flex-1 grid-rows-2 gap-px">
                <Panoramica vol={vol} m={giro} curva={curva} marcas={marcas} modelos={mallasModelos} sel={sel} grosor={grosor} s={sitio.s} z={sitio.z} separacion={separacion} centro={arco.reduce((a, p) => a + aEnderezado(vol, giro, p)[2], 0) / arco.length} cuantos={movil ? 1 : 3} alMover={moverPano} />
                <div className={`grid min-h-0 gap-px ${movil ? 'grid-cols-1' : 'grid-cols-4'}`}>{!movil && corte('axial')}
                  {(movil ? [0] : [-1, 0, 1]).map(d => { const s = Math.max(0, Math.min(curva.largo, sitio.s + d * separacion)); return <Transversal key={d} vol={vol} m={giro} curva={curva} marcas={marcas} modelos={mallasModelos} sel={sel} s={s} z={sitio.z} numero={`a ${mm1(s)} mm`} principal={d === 0} ventana={ventana} invertir={invertir} herramienta={herramienta} medir={herramienta === 'medir'} alPuntero={alPuntero} alRueda={k => moverPano(Math.max(0, Math.min(curva.largo, sitio.s + k)), sitio.z)} zoom={zoomT} alZoom={setZoomT} /> })}</div>
              </div>)) :
            <div className={`grid min-h-0 flex-1 gap-px ${solo ? 'grid-cols-1 grid-rows-1' : 'grid-cols-2 grid-rows-2'}`}>
              {planos.filter(p => !solo || solo === p).map(corte)}
              {(!solo || solo === '3d') && <Panel3D vol={vol} vista={vista3d} alVista={alVista3d} ajustes={ajustes3d} alTocar={herramienta === 'cruz' ? irAPunto : undefined} lazo={lazo} alLazo={setLazo} alEncerrar={encerrar} mallas={mallas} mover={herramienta === 'mover'} medir={herramienta === 'medir'} medidas={medidas3d} alMedir={m => setMedidas3d(l => [...l, { ...m, id: Date.now() }])} grande={solo === '3d'} alAgrandar={() => setSolo(solo === '3d' ? null : '3d')} />}
            </div>}
            </div>
            <p className="hidden shrink-0 bg-[#071B39] px-4 py-2 text-xs font-medium text-white/90 md:block"><b>Rueda</b> recorrer cortes (3D: acercar) <b className="ml-4">Botón derecho</b> acercar <b className="ml-4">Botón central</b> desplazar</p>
          </div>
          {uniendo && <UnirModelo vol={vol} tris={uniendo.tris} nivel={vista.nivel} alCancelar={() => setUniendo(null)} alListo={(m, error) => { const id = nuevoId(); archivosStl.current.set(id, uniendo.archivo); setTris(r => ({ ...r, [id]: uniendo.tris })); setModelos(l => [...l, { id, nombre: uniendo.nombre, m, mover: [0, 0, 0], visible: true, subido: false, error }]); setUniendo(null); toast.success('Modelo unido. Revisa el contorno en los cortes.') }} />}
        </div>
      </>)}
    </div>, document.body)
}
