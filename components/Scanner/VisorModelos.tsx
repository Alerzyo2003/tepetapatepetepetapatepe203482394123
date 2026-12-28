'use client'
// Visor de modelos STL sin scanner (escaneos intraorales, ortodoncia, coronas).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Camera, Check, FolderOpen, Loader2, Plus, RotateCcw, RotateCw, Ruler, Save, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { matriz } from '@/lib/scanner/alinear'
import { componerCaptura } from '@/lib/scanner/captura'
import { guardarCaptura, guardarScanner, guardarVista, type ScannerGuardado } from '@/lib/scanner/guardar'
import { largo, leerStl, mover, nuevoId, por, resta, type Linea, type Malla, type V3 } from '@/lib/scanner/marcas'
import { Render3D, proyectar, tocarModelo, type Punto3D, type Vista3D } from '@/lib/scanner/render3d'
import { textoMm } from './PanelCorte'

export type ModeloAbierto = { nombre: string; tris: Float32Array; blob: Blob }
const COLORES: V3[] = [[0.93, 0.87, 0.78], [0.72, 0.84, 0.9], [0.88, 0.76, 0.86], [0.78, 0.88, 0.72]]
const R = Math.PI / 2
const LADOS: [string, [number, number, number]][] = [['Frente', [0, 0, 0]], ['Atrás', [2 * R, 0, 0]], ['Arriba', [0, 0, -R]], ['Un lado', [-R, 0, 0]], ['Otro lado', [R, 0, 0]], ['Abajo', [0, 0, R]]]
const mult = (a: number[], b: number[]) => a.map((_, i) => { const f = Math.floor(i / 3) * 3, c = i % 3; return a[f] * b[c] + a[f + 1] * b[3 + c] + a[f + 2] * b[6 + c] })
const INICIAL: Vista3D = { giro: 0, inclinacion: 0, zoom: 1.1, dx: 0, dy: 0, modo: 'hueso', nivel: 0.5, base: matriz([-0.4, 0, -0.35]) }

export default function VisorModelos({ pacienteId, paciente, iniciales, guardado: inicial, alGuardar, alCapturar, alVolver, onCerrar }: {
  pacienteId: string; paciente?: string; iniciales: ModeloAbierto[]; guardado: ScannerGuardado | null
  alGuardar: (g: ScannerGuardado) => void; alCapturar?: () => void; alVolver: () => void; onCerrar: () => void
}) {
  const [modelos, setModelos] = useState(() => iniciales.map((m, i) => ({ ...m, visible: inicial?.vista?.modelos?.[i]?.visible ?? true })))
  const [lineas, setLineas] = useState<Linea[]>(inicial?.vista?.lineas || []), [guardado, setGuardado] = useState(inicial), [ocupado, setOcupado] = useState(''), [capturando, setCapturando] = useState(false)
  const [vista, setVista] = useState(INICIAL), [medir, setMedir] = useState(false), [primero, setPrimero] = useState<V3 | null>(null), [estado, setEstado] = useState<'cargando' | 'listo' | 'no'>('cargando'), [tam, setTam] = useState<[number, number]>([0, 0])
  const caja3 = useRef<HTMLDivElement>(null), zona = useRef<HTMLDivElement>(null), raiz = useRef<HTMLDivElement>(null), motor = useRef<Render3D | null>(null), nitido = useRef<any>(null), gesto = useRef<any>(null), dedos = useRef(new Map<number, [number, number]>()), vivo = useRef(true)

  // Todos los modelos comparten origen: superior e inferior exportados juntos quedan en oclusión
  const { min, caja } = useMemo(() => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (const { tris: t } of modelos) for (let i = 0; i < t.length; i++) { const k = i % 3; if (t[i] < lo[k]) lo[k] = t[i]; if (t[i] > hi[k]) hi[k] = t[i] }
    return { min: lo as V3, caja: hi.map((x, i) => Math.max(1, x - lo[i])) }
  }, [modelos.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const locales = useMemo(() => modelos.map(m => mover(m.tris, [1, 0, 0, -min[0], 0, 1, 0, -min[1], 0, 0, 1, -min[2]])), [min]) // eslint-disable-line react-hooks/exhaustive-deps
  const visibles = modelos.map(m => m.visible).join()
  const mallas = useMemo<Malla[]>(() => locales.flatMap((tris, i) => modelos[i]?.visible ? [{ tris, color: COLORES[i % 4], clave: String(i) }] : []), [locales, visibles]) // eslint-disable-line react-hooks/exhaustive-deps
  const tamano = Math.max(...caja), raro = tamano < 4 || tamano > 300

  const paraGuardar = { ...(inicial?.vista?.piezas ? { piezas: inicial.vista.piezas } : {}), modelos: modelos.map(m => ({ nombre: m.nombre, visible: m.visible })), lineas }, firma = JSON.stringify(paraGuardar), [firmaGuardada, setFirmaGuardada] = useState(inicial ? firma : '')
  const conCambios = !!guardado && firma !== firmaGuardada
  const salirDe = () => ocupado ? window.confirm('Los modelos se están guardando. Si sales ahora, no quedarán en la ficha. ¿Salir igual?') : !conCambios || window.confirm('Hay cambios sin guardar. ¿Salir igual?')
  const cerrarRef = useRef(() => {}); cerrarRef.current = () => { if (salirDe()) onCerrar() }

  useEffect(() => {
    vivo.current = true; raiz.current?.focus()
    const c = document.createElement('canvas'); c.className = 'absolute inset-0 h-full w-full'; caja3.current!.prepend(c)
    try { motor.current = new Render3D(c); setEstado('listo') } catch (e) { console.warn(e); setEstado('no') }
    const ob = new ResizeObserver(([e]) => setTam([e.contentRect.width, e.contentRect.height])); ob.observe(caja3.current!)
    const rueda = (e: WheelEvent) => { e.preventDefault(); setVista(v => ({ ...v, zoom: Math.min(12, Math.max(0.3, v.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) })) }, div = caja3.current!
    div.addEventListener('wheel', rueda, { passive: false })
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrarRef.current() }; window.addEventListener('keydown', tecla)
    return () => { vivo.current = false; window.removeEventListener('keydown', tecla); div.removeEventListener('wheel', rueda); ob.disconnect(); clearTimeout(nitido.current); motor.current?.soltar(); motor.current = null; c.remove() }
  }, [])
  useEffect(() => {
    if (estado !== 'listo' || !motor.current) return
    motor.current.soloModelo(caja)
    const r = Math.min(window.devicePixelRatio || 1, 2), f = requestAnimationFrame(() => motor.current?.dibujar(vista, tam[0] * r, tam[1] * r, false, mallas))
    return () => cancelAnimationFrame(f)
  }, [estado, vista, tam, mallas, caja])

  const girarVista = (b: number[], a: number, s: number) => mult(b, matriz([a, 0, s]))
  const abajo = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId); dedos.current.set(e.pointerId, [e.clientX, e.clientY]); const d = [...dedos.current.values()]
    gesto.current = d.length === 2 ? { que: 'pellizco', d: Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]), v: vista } : { que: e.button === 0 ? 'girar' : 'mover', x: e.clientX, y: e.clientY, v: vista, toque: medir && e.button === 0 }
  }
  const mueve = (e: React.PointerEvent) => {
    const g = gesto.current; if (!g || !dedos.current.has(e.pointerId)) return
    dedos.current.set(e.pointerId, [e.clientX, e.clientY])
    if (g.que === 'pellizco') { const d = [...dedos.current.values()]; if (d[1]) setVista({ ...g.v, zoom: Math.min(12, Math.max(0.3, g.v.zoom * Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]) / Math.max(20, g.d))) }); return }
    const dx = e.clientX - g.x, dy = e.clientY - g.y
    if (g.toque && Math.hypot(dx, dy) < 5) return
    g.toque = false
    setVista(g.que === 'girar' ? { ...g.v, base: girarVista(g.v.base, -dx * 0.008, -dy * 0.008) } : { ...g.v, dx: g.v.dx + dx / Math.max(1, tam[0]), dy: g.v.dy + dy / Math.max(1, tam[1]) })
  }
  const suelta = (e: React.PointerEvent) => {
    const g = gesto.current; dedos.current.delete(e.pointerId); gesto.current = null
    if (!g?.toque || e.type !== 'pointerup') return
    const r = caja3.current!.getBoundingClientRect(), fre = [vista.base![1], vista.base![4], vista.base![7]]
    let p: Punto3D | null = null
    for (const m of mallas) { const q = tocarModelo(m.tris, caja, vista, r.width, r.height, e.clientX - r.left, e.clientY - r.top); if (q && (!p || por(q, fre) < por(p, fre))) p = q }
    if (!p) return
    if (!primero) setPrimero(p)
    else if (largo(resta(p, primero)) > 0.1) { setLineas(l => [...l, { id: nuevoId(), a: primero, b: p! }]); setPrimero(null) }
  }

  const agregar = async (files: File[]) => {
    try {
      const l: ModeloAbierto[] = []
      for (const f of files) { if (!/\.stl$/i.test(f.name)) throw new Error('El modelo debe estar en formato STL.'); if (f.size > 150 * 1024 * 1024) throw new Error('El modelo es demasiado grande. Expórtalo con menos resolución.'); l.push({ nombre: f.name.replace(/\.stl$/i, '').slice(0, 60), tris: leerStl(await f.arrayBuffer()), blob: f }) }
      if (modelos.length + l.length > 8) throw new Error('Abre hasta 8 modelos a la vez.')
      // El origen puede cambiar: las medidas se corren para seguir sobre el mismo punto
      const nuevo = [...min] as V3; for (const { tris: t } of l) for (let i = 0; i < t.length; i++) if (t[i] < nuevo[i % 3]) nuevo[i % 3] = t[i]
      const d = resta(min, nuevo), corre = (p: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]
      setLineas(x => x.map(y => ({ ...y, a: corre(y.a), b: corre(y.b) }))); setPrimero(null); setModelos(m => [...m, ...l.map(x => ({ ...x, visible: true }))])
    } catch (e: any) { toast.error(e.message) }
  }
  const guardar = async () => {
    if (ocupado) return
    const v = paraGuardar, f = firma
    try {
      if (guardado) { setOcupado('Guardando'); await guardarVista(guardado, v); alGuardar({ ...guardado, vista: v }); toast.success('Cambios guardados en la ficha') }
      else {
        const nombre = window.prompt('Nombre para guardar', modelos.length === 1 ? modelos[0].nombre : 'Modelos STL'); if (nombre === null) return
        setOcupado('Guardando')
        const g = await guardarScanner(pacienteId, { id: `sin-serie-stl|${nuevoId()}`, paciente: '', fecha: '', total: 0, extension: 'stl', cortes: modelos.map(m => ({ blob: m.blob, sintaxis: '1.2.840.10008.1.2' })) }, nombre.trim() || 'Modelos STL', v, t => { if (vivo.current) setOcupado(t) }, () => vivo.current)
        alGuardar(g); setGuardado(g); toast.success('Modelos guardados en la ficha')
      }
      setFirmaGuardada(f)
    } catch (e: any) { toast.error(e?.message || 'No se pudo guardar.') } finally { setOcupado('') }
  }
  const capturar = async () => {
    if (!zona.current || capturando) return
    setCapturando(true)
    try { await guardarCaptura(pacienteId, await componerCaptura(zona.current, [paciente, guardado?.nombre || modelos.map(m => m.nombre).join(', '), 'Imagen de referencia'].filter(Boolean).join('  ·  ')), 'Captura modelo STL'); toast.success('Captura guardada en RX y Multimedia'); alCapturar?.() }
    catch (e: any) { toast.error(e?.message || 'No se pudo guardar la captura.') } finally { setCapturando(false) }
  }

  const px = (p: V3) => proyectar(caja, vista, tam[0], tam[1], p)
  const herr = (a: boolean) => `flex min-h-12 min-w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-bold disabled:opacity-40 ${a ? 'bg-[#E6F6F9] text-[#036477]' : 'text-slate-600 hover:bg-slate-100'}`
  const chico = 'min-h-10 rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 hover:border-[#0596AF]', titulo = 'mb-2 text-sm font-bold text-slate-800'
  return (
    <div ref={raiz} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Visor de modelos STL" className="fixed inset-0 z-[100000] flex flex-col bg-white text-left outline-none">
      <header className="flex items-center gap-3 border-b border-slate-200 px-3 py-2 sm:px-4">
        <div className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F6F9] text-[#047C91] sm:grid"><Box size={20} /></div>
        <div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold text-slate-800">Modelo STL{paciente ? ` · ${paciente}` : ''}</h2>
          <p className="truncate text-xs font-medium text-slate-600">{guardado ? guardado.nombre : 'Revisa que sea de este paciente: el STL no trae nombre. Solo se sube si lo guardas.'}</p></div>
        {ocupado || conCambios || !guardado ? <button type="button" onClick={guardar} disabled={!!ocupado} className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#047C91] px-3 text-sm font-bold text-white hover:bg-[#036477] disabled:opacity-80">{ocupado ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}<span className={ocupado ? '' : 'hidden sm:inline'}>{ocupado || (guardado ? 'Guardar cambios' : 'Guardar en la ficha')}</span></button>
          : <span className="flex min-h-11 shrink-0 items-center gap-2 px-2 text-sm font-bold text-emerald-700"><Check size={17} /><span className="hidden sm:inline">Guardado</span></span>}
        <button type="button" onClick={() => { if (salirDe()) alVolver() }} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700 hover:border-[#0596AF]"><FolderOpen size={17} /><span className="hidden sm:inline">Abrir otro</span></button>
        <button type="button" onClick={() => cerrarRef.current()} aria-label="Cerrar visor" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"><X size={20} /></button>
      </header>
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 px-3 py-1.5" role="toolbar" aria-label="Herramientas">
        <button type="button" aria-pressed={!medir} onClick={() => { setMedir(false); setPrimero(null) }} className={herr(!medir)}><RotateCw size={18} /> Girar</button>
        <button type="button" aria-pressed={medir} onClick={() => setMedir(true)} className={herr(medir)}><Ruler size={18} /> Medir</button>
        {!guardado && <label className={`${herr(false)} cursor-pointer`}><Plus size={18} /> Agregar STL<input type="file" multiple accept=".stl" className="sr-only" data-agregar onChange={e => { agregar(Array.from(e.target.files || [])); e.target.value = '' }} /></label>}
        <button type="button" onClick={capturar} disabled={capturando} className={herr(false)}>{capturando ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />} Captura</button>
        <button type="button" onClick={() => setVista(INICIAL)} className={herr(false)}><RotateCcw size={18} /> Restablecer</button>
      </div>
      {raro && <p role="alert" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">El modelo mide {textoMm(tamano)} de lado a lado. Puede que no esté en milímetros: las mediciones podrían no ser reales.</p>}
      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <aside className="max-h-[38%] shrink-0 space-y-5 overflow-y-auto border-t border-slate-200 bg-white p-4 md:max-h-none md:w-72 md:border-r md:border-t-0">
          <div><h3 className={titulo}>Modelos</h3>{modelos.map((m, i) => <label key={i} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" className="h-4 w-4 accent-[#0596AF]" checked={m.visible} onChange={e => setModelos(l => l.map((x, k) => k === i ? { ...x, visible: e.target.checked } : x))} /><span className="h-3 w-3 shrink-0 rounded-full border border-slate-300" style={{ background: `rgb(${COLORES[i % 4].map(c => c * 255).join()})` }} /><span className="truncate">{m.nombre}</span></label>)}</div>
          <div><h3 className={titulo}>Mirar desde</h3><div className="grid grid-cols-3 gap-2">{LADOS.map(([n, a]) => <button key={n} type="button" className={chico} onClick={() => setVista(v => ({ ...v, base: matriz(a), dx: 0, dy: 0 }))}>{n}</button>)}</div>
            <button type="button" className={`${chico} mt-2 w-full`} onClick={() => setVista(v => ({ ...v, base: mult(v.base!, matriz([0, R, 0])) }))}>Girar la imagen 90°</button></div>
          <div><h3 className={titulo}>Mediciones</h3>{lineas.length === 0 ? <p className="text-sm font-medium text-slate-600">Elige “Medir” y toca dos puntos sobre el modelo.</p> : <ul className="space-y-1.5">{lineas.map(l => <li key={l.id} className="flex items-center rounded-xl border border-slate-200 pl-3 text-sm font-bold text-slate-800"><span className="flex-1">{textoMm(largo(resta(l.a, l.b)))}</span><button type="button" aria-label={`Borrar medición de ${textoMm(largo(resta(l.a, l.b)))}`} onClick={() => setLineas(x => x.filter(y => y.id !== l.id))} className="grid h-11 w-11 place-items-center text-slate-500 hover:text-red-600"><Trash2 size={15} /></button></li>)}</ul>}
            <p className="mt-2 text-xs font-medium text-slate-600">Distancia en línea recta entre los dos puntos.</p></div>
        </aside>
        <div ref={zona} className="min-h-0 min-w-0 flex-1">
          <div ref={caja3} data-plano="stl" data-captura="Modelo STL" onPointerDown={abajo} onPointerMove={mueve} onPointerUp={suelta} onPointerCancel={suelta} onContextMenu={e => e.preventDefault()} className={`relative h-full w-full touch-none select-none overflow-hidden bg-[#0b1220] ${medir ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}>
            {estado === 'no' && <p className="absolute inset-0 grid place-items-center p-8 text-center text-sm text-white/80">Este equipo no puede mostrar modelos 3D.</p>}
            <svg width="100%" height="100%" className="pointer-events-none absolute inset-0" aria-hidden="true">
              {tam[0] > 0 && lineas.map(l => { const a = px(l.a), b = px(l.b), t = textoMm(largo(resta(l.a, l.b))), x = Math.min(Math.max(a.x, b.x) + 10, tam[0] - 74), y = Math.max(40, Math.min(tam[1] - 12, a.x > b.x ? a.y : b.y)); return <g key={l.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#000" strokeOpacity=".6" strokeWidth="4" /><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#FCB62C" strokeWidth="2" />{[a, b].map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="4" fill="#FCB62C" stroke="#000" />)}<rect x={x - 5} y={y - 13} width="72" height="20" rx="4" fill="#071B39" /><text x={x} y={y + 2} fontSize="13" fontWeight="700" fill="#fff">{t}</text></g> })}
              {primero && tam[0] > 0 && <circle cx={px(primero).x} cy={px(primero).y} r="5" fill="#FCB62C" stroke="#000" strokeWidth="1.5" />}
            </svg>
            <p className="pointer-events-none absolute bottom-3 left-3 text-xs font-medium text-white/80">{medir ? (primero ? 'Toca el segundo punto' : 'Toca dos puntos · arrastra para girar') : 'Arrastra para girar · rueda para acercar · botón derecho para mover'}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
