'use client'
// Radiografía a pantalla completa: la IA propone hallazgos y el doctor los confirma, corrige, borra o agrega.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Eye, EyeOff, Loader2, Maximize, Plus, Save, Sparkles, Trash2, X as Equis, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'
import { CLASES, MODELOS, juntar, leerRadiografia, nuevoId, soltarLector, tipoProbable, type Avance, type Clase, type Hallazgo, type TipoRx } from '@/lib/ia/rx'

type Caja = Hallazgo['caja']
type Guardado = { tipo_rx: TipoRx; modelo: string | null; ia: Hallazgo[] | null; hallazgos: Hallazgo[]; revisada: boolean; actualizado_nombre: string | null; actualizado_en: string | null }
type Gesto = { modo: 'mover-vista'; x: number; y: number; cx: number; cy: number } | { modo: 'caja'; id: string; x: number; y: number; caja: Caja; esq: string | null } | { modo: 'dibujar'; x: number; y: number }
const PIEZAS = [1, 2, 3, 4].flatMap(q => Array.from({ length: 8 }, (_, i) => `${q}.${i + 1}`)).concat([5, 6, 7, 8].flatMap(q => Array.from({ length: 5 }, (_, i) => `${q}.${i + 1}`)))
const limitar = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))

export default function EditorRx({ documento, paciente, onCerrar }: { documento: { id: string; signedUrl: string; titulo?: string; nombre_archivo?: string }; paciente?: string; onCerrar: () => void }) {
  const { rol, cargando: viendoRol } = useRole(), puede = rol === 'ADMIN' || rol === 'DENTISTA'
  const area = useRef<HTMLDivElement>(null), raiz = useRef<HTMLDivElement>(null)
  const [imagen, setImagen] = useState<{ bmp: ImageBitmap; url: string } | null>(null), [falla, setFalla] = useState(''), [tam, setTam] = useState({ w: 0, h: 0 }), [vista, setVista] = useState({ k: 1, cx: 0.5, cy: 0.5 })
  const [tipo, setTipo] = useState<TipoRx>('periapical'), [lista, setLista] = useState<Hallazgo[]>([]), [ia, setIa] = useState<{ modelo: string; lista: Hallazgo[] } | null>(null), [previo, setPrevio] = useState<Guardado | null>(null), [cargado, setCargado] = useState(false)
  const [sel, setSel] = useState<string | null>(null), [marcas, setMarcas] = useState(true), [dibujar, setDibujar] = useState(false), [trazo, setTrazo] = useState<Caja | null>(null), [avance, setAvance] = useState<Avance | null>(null), [leida, setLeida] = useState(false), [sucio, setSucio] = useState(false), [guardando, setGuardando] = useState(false)
  const dudas = lista.filter(h => h.estado === 'duda').length, vivos = lista.filter(h => h.estado !== 'no'), descartados = lista.length - vivos.length

  // La imagen y lo que ya estaba guardado
  useEffect(() => {
    let vivo = true, url = ''
    ;(async () => {
      try {
        const [r, g] = await Promise.all([fetch(documento.signedUrl), supabase.from('rx_hallazgos').select('tipo_rx, modelo, ia, hallazgos, revisada, actualizado_nombre, actualizado_en').eq('documento_id', documento.id).maybeSingle()])
        if (!r.ok) throw new Error('imagen'); if (g.error) throw new Error('hallazgos')
        const b = await r.blob(), bmp = await createImageBitmap(b); if (!vivo) return
        url = URL.createObjectURL(b); setImagen({ bmp, url }); const d = g.data as Guardado | null
        setTipo(d?.tipo_rx || tipoProbable(bmp.width, bmp.height)); if (d) { setPrevio(d); setLista(d.hallazgos || []); setLeida(!!d.ia); if (d.ia && d.modelo) setIa({ modelo: d.modelo, lista: d.ia }) }
        setCargado(true)
      } catch (e: any) { console.warn(e); if (vivo) setFalla(e?.message === 'hallazgos' ? 'No se pudieron leer los hallazgos guardados. Cierra y vuelve a abrir.' : 'No se pudo abrir la radiografía. Recarga la página e intenta de nuevo.') }
    })()
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [documento.id, documento.signedUrl])
  useEffect(() => { raiz.current?.focus(); const a = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = a; soltarLector() } }, [])
  useLayoutEffect(() => { const e = area.current; if (!e) return; const o = new ResizeObserver(() => setTam({ w: e.clientWidth, h: e.clientHeight })); o.observe(e); return () => o.disconnect() }, [])
  const cerrar = useCallback(() => { if (sucio && !window.confirm('Hay cambios sin guardar. ¿Salir igual?')) return; onCerrar() }, [sucio, onCerrar])

  // Dónde cae la imagen en la pantalla
  const iw = imagen?.bmp.width || 1, ih = imagen?.bmp.height || 1, ajuste = Math.min((tam.w - 24) / iw, (tam.h - 24) / ih) || 1, W = iw * ajuste * vista.k, H = ih * ajuste * vista.k, X = tam.w / 2 - vista.cx * W, Y = tam.h / 2 - vista.cy * H
  const acercar = useCallback((f: number, px?: number, py?: number) => setVista(v => { const k = limitar(v.k * f, 1, 12); if (k === 1) return { k, cx: 0.5, cy: 0.5 }; if (px === undefined || py === undefined) return { ...v, k }
    const w0 = iw * ajuste * v.k, h0 = ih * ajuste * v.k, u = v.cx + (px - tam.w / 2) / w0, w = v.cy + (py - tam.h / 2) / h0; return { k, cx: limitar(u - (px - tam.w / 2) / (iw * ajuste * k)), cy: limitar(w - (py - tam.h / 2) / (ih * ajuste * k)) } }), [iw, ih, ajuste, tam])
  useEffect(() => { const e = area.current; if (!e) return; const f = (x: WheelEvent) => { x.preventDefault(); const r = e.getBoundingClientRect(); acercar(Math.exp(-x.deltaY * 0.0015), x.clientX - r.left, x.clientY - r.top) }; e.addEventListener('wheel', f, { passive: false }); return () => e.removeEventListener('wheel', f) }, [acercar])

  const cambiar = (id: string, c: Partial<Hallazgo>) => { setSucio(true); setLista(l => l.map(h => h.id === id ? { ...h, ...c } : h)) }
  // Lo de la IA no se borra: queda como descartado, porque enseña en qué se equivocó
  const quitar = (h: Hallazgo) => { setSucio(true); setSel(null); setLista(l => h.origen === 'ia' ? l.map(x => x.id === h.id ? { ...x, estado: 'no' as const } : x) : l.filter(x => x.id !== h.id)) }
  const siguiente = (l: Hallazgo[], id: string) => { const i = l.findIndex(h => h.id === id), r = [...l.slice(i + 1), ...l.slice(0, i)].find(h => h.estado === 'duda'); return r?.id || null }
  const decidir = (h: Hallazgo, estado: 'si' | 'no') => { cambiar(h.id, { estado }); setSel(siguiente(lista, h.id)) }

  const punteros = useRef(new Map<number, { x: number; y: number }>()), gesto = useRef<Gesto | null>(null), pinza = useRef(0)
  const lugar = (e: React.PointerEvent) => { const r = area.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const bajar = (e: React.PointerEvent) => {
    if (!imagen || (e.pointerType === 'mouse' && e.button !== 0)) return
    const p = lugar(e); area.current!.setPointerCapture(e.pointerId); punteros.current.set(e.pointerId, p)
    if (punteros.current.size === 2) { const [a, b] = [...punteros.current.values()]; pinza.current = Math.hypot(a.x - b.x, a.y - b.y); gesto.current = null; setTrazo(null); return }
    if (punteros.current.size > 2) return
    if (dibujar) { gesto.current = { modo: 'dibujar', ...p }; return }
    const o = e.target as HTMLElement, esq = o.dataset.esq || null, id = o.dataset.caja || null, h = lista.find(x => x.id === id)
    if (h && puede && sel === h.id) gesto.current = { modo: 'caja', id: h.id, ...p, caja: h.caja, esq }
    else { if (h) setSel(h.id); gesto.current = { modo: 'mover-vista', ...p, cx: vista.cx, cy: vista.cy } }
  }
  const mover = (e: React.PointerEvent) => {
    if (!punteros.current.has(e.pointerId)) return; const p = lugar(e); punteros.current.set(e.pointerId, p)
    if (punteros.current.size === 2) { const [a, b] = [...punteros.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinza.current > 0) acercar(d / pinza.current, (a.x + b.x) / 2, (a.y + b.y) / 2); pinza.current = d; return }
    const g = gesto.current; if (!g) return
    if (g.modo === 'mover-vista') { if (vista.k > 1) setVista(v => ({ ...v, cx: limitar(g.cx - (p.x - g.x) / W), cy: limitar(g.cy - (p.y - g.y) / H) })) }
    else if (g.modo === 'dibujar') { const x0 = limitar((Math.min(p.x, g.x) - X) / W), y0 = limitar((Math.min(p.y, g.y) - Y) / H); setTrazo([x0, y0, limitar((Math.max(p.x, g.x) - X) / W) - x0, limitar((Math.max(p.y, g.y) - Y) / H) - y0]) }
    else { const dx = (p.x - g.x) / W, dy = (p.y - g.y) / H; if (Math.hypot(p.x - g.x, p.y - g.y) < 3) return; const [x, y, w, h] = g.caja; let c: Caja
      if (!g.esq) c = [limitar(x + dx, 0, 1 - w), limitar(y + dy, 0, 1 - h), w, h]
      else { const m = 12, mw = m / W, mh = m / H, x0 = g.esq.includes('o') ? limitar(x + dx, 0, x + w - mw) : x, x1 = g.esq.includes('e') ? limitar(x + w + dx, x + mw, 1) : x + w, y0 = g.esq.includes('n') ? limitar(y + dy, 0, y + h - mh) : y, y1 = g.esq.includes('s') ? limitar(y + h + dy, y + mh, 1) : y + h; c = [x0, y0, x1 - x0, y1 - y0] }
      cambiar(g.id, { caja: c }) }
  }
  const soltar = (e: React.PointerEvent) => {
    punteros.current.delete(e.pointerId); pinza.current = 0; const g = gesto.current; gesto.current = null
    if (g?.modo !== 'dibujar') return
    if (trazo && trazo[2] * W > 8 && trazo[3] * H > 8) { const h: Hallazgo = { id: nuevoId(), tipo: 'caries', caja: trazo, estado: 'si', origen: 'doctor' }; setLista(l => [...l, h]); setSel(h.id); setSucio(true); setDibujar(false) }
    setTrazo(null)
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (dibujar) setDibujar(false); else if (sel) setSel(null); else cerrar() } }
    window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true)
  }, [dibujar, sel, cerrar])
  // Al elegir uno de la lista, que se vea en el panel
  useEffect(() => { if (sel) raiz.current?.querySelector(`[data-fila="${sel}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [sel])

  const analizar = async () => {
    if (!imagen || avance) return
    setAvance({ leyendo: true })
    try { const r = await leerRadiografia(imagen.bmp, tipo, setAvance); setIa({ modelo: MODELOS[tipo].version, lista: r }); const l = juntar(lista, r); setLista(l); setLeida(true); setSucio(true); setSel(l.find(h => h.estado === 'duda')?.id || null) }
    catch (e: any) { console.warn('IA', e); toast.error('No se pudo leer la radiografía', { description: /descarga|fetch|network/i.test(e?.message) ? 'Revisa el internet e intenta de nuevo.' : 'Este equipo puede tener poca memoria. Cierra otras pestañas e intenta de nuevo.' }) }
    finally { setAvance(null) }
  }
  const guardar = async () => {
    setGuardando(true); const revisada = dudas === 0
    const { data, error } = await supabase.from('rx_hallazgos').upsert({ documento_id: documento.id, tipo_rx: tipo, modelo: ia?.modelo || null, ia: ia?.lista || null, hallazgos: lista, revisada }, { onConflict: 'documento_id' }).select('tipo_rx, modelo, ia, hallazgos, revisada, actualizado_nombre, actualizado_en').single()
    setGuardando(false); if (error) { console.warn(error); toast.error('No se pudo guardar. Intenta de nuevo.'); return }
    setPrevio(data as Guardado); setSucio(false); toast.success(revisada ? 'Radiografía revisada' : 'Guardado. Queda sin terminar de revisar.')
  }

  const boton = 'flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50', icono = 'grid h-11 w-11 place-items-center rounded-xl bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-40'
  const numero = new Map(vivos.map((h, i) => [h.id, i + 1])), textoAvance = avance && ('bajando' in avance ? `Descargando el modelo${avance.bajando >= 0 ? ` ${avance.bajando}%` : ''}. Solo la primera vez.` : 'Leyendo la radiografía…')

  return createPortal(
    <div ref={raiz} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Hallazgos de la radiografía" className="fixed inset-0 z-[100001] flex flex-col bg-white text-left outline-none">
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-2">
        <div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold text-slate-800">{documento.titulo || documento.nombre_archivo || 'Radiografía'}{paciente ? ` · ${paciente}` : ''}</h2>
          <p className="truncate text-xs font-medium text-slate-600">{previo ? `${previo.revisada ? 'Revisada' : 'Sin terminar de revisar'} · ${previo.actualizado_nombre || 'Sin nombre'}${previo.actualizado_en ? `, ${new Date(previo.actualizado_en).toLocaleDateString('es-CL')}` : ''}` : 'Sin revisar'}</p></div>
        <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"><Equis size={20} /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1 bg-black">
          <div ref={area} data-area onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} className={`absolute inset-0 touch-none select-none overflow-hidden ${dibujar ? 'cursor-crosshair' : vista.k > 1 ? 'cursor-grab' : ''}`}>
            {imagen && <img src={imagen.url} alt="Radiografía" draggable={false} className="pointer-events-none absolute max-w-none" style={{ left: X, top: Y, width: W, height: H }} />}
            {marcas && vivos.map(h => { const c = CLASES[h.tipo], si = sel === h.id, [x, y, w, a] = h.caja, borde = `${si ? 3 : 2}px ${h.estado === 'duda' ? 'dashed' : 'solid'} ${c.color}`
              return <div key={h.id} data-caja={h.id} className={`absolute ${dibujar ? 'pointer-events-none' : ''} ${si && puede ? 'cursor-move' : 'cursor-pointer'}`} style={{ left: X + x * W, top: Y + y * H, width: w * W, height: a * H, border: borde, borderRadius: 4, zIndex: si ? 30 : 10, background: si ? `${c.color}1f` : undefined, boxShadow: '0 0 0 1px rgba(0,0,0,.55)' }}>
                <span className="pointer-events-none absolute left-[-2px] whitespace-nowrap rounded px-1 text-xs font-bold leading-[18px] text-slate-950" style={{ background: c.color, ...(Y + y * H < 22 ? { top: 0 } : { bottom: '100%' }) }}>{numero.get(h.id)}{si ? ` ${c.nombre}` : ''}</span>
                {si && puede && ['no', 'ne', 'so', 'se'].map(q => <span key={q} data-caja={h.id} data-esq={q} className="absolute grid h-7 w-7 place-items-center" style={{ [q[0] === 'n' ? 'top' : 'bottom']: -15, [q[1] === 'o' ? 'left' : 'right']: -15, cursor: q === 'no' || q === 'se' ? 'nwse-resize' : 'nesw-resize' }}><span className="pointer-events-none h-3 w-3 rounded-sm border-2 border-slate-950" style={{ background: c.color }} /></span>)}
              </div> })}
            {trazo && <div className="pointer-events-none absolute border-2 border-white bg-white/10" style={{ left: X + trazo[0] * W, top: Y + trazo[1] * H, width: trazo[2] * W, height: trazo[3] * H }} />}
          </div>
          {!cargado && <div className="absolute inset-0 grid place-items-center p-8 text-center text-sm font-bold text-white">{falla ? <p role="alert">{falla}</p> : <p role="status" className="flex items-center gap-2"><Loader2 className="animate-spin" /> Abriendo la radiografía</p>}</div>}
          {textoAvance && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/50 p-8"><p role="status" className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white"><Loader2 size={18} className="animate-spin" /> {textoAvance}</p></div>}
          {dibujar && <p className="pointer-events-none absolute left-1/2 top-3 w-max max-w-[90%] -translate-x-1/2 rounded-xl bg-white px-3 py-2 text-center text-sm font-bold text-slate-900">Arrastra sobre la zona para marcarla</p>}
          <div className="absolute bottom-3 left-3 flex gap-2">
            <button type="button" className={icono} aria-label="Alejar" title="Alejar" disabled={vista.k <= 1} onClick={() => acercar(1 / 1.4)}><ZoomOut size={18} /></button>
            <button type="button" className={icono} aria-label="Acercar" title="Acercar" onClick={() => acercar(1.4)}><ZoomIn size={18} /></button>
            {vista.k > 1 && <button type="button" className={icono} aria-label="Ver completa" title="Ver completa" onClick={() => setVista({ k: 1, cx: 0.5, cy: 0.5 })}><Maximize size={18} /></button>}
            {vivos.length > 0 && <button type="button" className={icono} aria-pressed={!marcas} aria-label={marcas ? 'Ocultar marcas' : 'Mostrar marcas'} title={marcas ? 'Ocultar marcas' : 'Mostrar marcas'} onClick={() => setMarcas(m => !m)}>{marcas ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
          </div>
        </div>

        <aside className="flex h-[48%] shrink-0 flex-col border-t border-slate-200 bg-white lg:h-auto lg:w-96 lg:border-l lg:border-t-0">
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {cargado && puede && <div className={leida ? 'mb-3' : 'mb-4'}>
              <div className="flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Tipo de radiografía">{([['panoramica', 'Panorámica'], ['periapical', 'Periapical o bitewing']] as const).map(([t, n]) => <button key={t} type="button" aria-pressed={tipo === t} disabled={!!avance} onClick={() => setTipo(t)} className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-bold ${tipo === t ? 'bg-white text-[#036477] shadow-sm' : 'text-slate-600'}`}>{n}</button>)}</div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={analizar} disabled={!!avance} className={`${boton} flex-1 ${leida ? 'border border-slate-200 text-slate-700 hover:border-[#0596AF]' : 'bg-[#047C91] text-white hover:bg-[#036477]'}`}><Sparkles size={16} /> {leida ? 'Volver a analizar' : 'Analizar con IA'}</button>
                <button type="button" aria-pressed={dibujar} disabled={!!avance} onClick={() => { setMarcas(true); setSel(null); setDibujar(d => !d) }} className={`${boton} border ${dibujar ? 'border-[#0596AF] bg-[#E6F6F9] text-[#036477]' : 'border-slate-200 text-slate-700 hover:border-[#0596AF]'}`}><Plus size={16} /> Agregar</button>
              </div>
            </div>}
            {cargado && !leida && !vivos.length && <p className="text-sm font-medium text-slate-600">{puede ? `La IA marca lo que ve y tú decides qué es correcto. La primera vez descarga ${MODELOS[tipo].mb + 15} MB en este equipo.` : viendoRol ? '' : 'Esta radiografía todavía no tiene hallazgos revisados por un doctor.'}</p>}
            {leida && !vivos.length && <p className="rounded-2xl border border-dashed border-slate-300 p-4 text-sm font-medium text-slate-600">{descartados ? 'No quedan hallazgos.' : 'La IA no encontró nada. Eso no significa que esté sana: mírala y agrega lo que veas.'}</p>}
            <ul className="space-y-2">{vivos.map(h => { const si = sel === h.id, c = CLASES[h.tipo]
              return <li key={h.id} data-fila={h.id} className={`rounded-2xl border ${si ? 'border-[#0596AF] ring-2 ring-[#0596AF]/20' : 'border-slate-200'}`}>
                <div className="flex items-center gap-1 p-1.5">
                  <button type="button" aria-expanded={si} onClick={() => setSel(si ? null : h.id)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 text-left hover:bg-slate-50">
                    <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-lg px-1 text-xs font-bold text-slate-950" style={{ background: c.color }}>{numero.get(h.id)}</span>
                    <span className="min-w-0"><span className="block text-sm font-bold leading-tight text-slate-900">{c.nombre}{h.pieza ? ` · ${h.pieza}` : ''}</span><span className="block text-xs font-medium text-slate-600">{h.estado === 'duda' ? `Por revisar · IA ${Math.round((h.seguridad || 0) * 100)}% segura` : h.origen === 'ia' ? 'Confirmado por el doctor' : 'Agregado por el doctor'}</span></span></button>
                  {puede && h.estado === 'duda' && <><button type="button" onClick={() => decidir(h, 'si')} aria-label={`Hallazgo ${numero.get(h.id)}: es correcto`} title="Es correcto" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100"><Check size={18} strokeWidth={3} /></button><button type="button" onClick={() => decidir(h, 'no')} aria-label={`Hallazgo ${numero.get(h.id)}: no es`} title="No es" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700 hover:bg-red-100"><Equis size={18} strokeWidth={3} /></button></>}
                </div>
                {si && h.nota && !puede && <p className="border-t border-slate-200 p-3 text-sm font-medium text-slate-700">{h.nota}</p>}
                {si && puede && <div className="grid grid-cols-[1fr_6.5rem] gap-2 border-t border-slate-200 p-3">
                  <label className="text-xs font-bold text-slate-600">Qué es<select value={h.tipo} onChange={e => cambiar(h.id, { tipo: e.target.value as Clase, estado: 'si' })} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-900">{(Object.keys(CLASES) as Clase[]).map(t => <option key={t} value={t}>{CLASES[t].nombre}</option>)}</select></label>
                  <label className="text-xs font-bold text-slate-600">Pieza<select value={h.pieza || ''} onChange={e => cambiar(h.id, { pieza: e.target.value || undefined })} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-900"><option value="">Sin pieza</option>{PIEZAS.map(p => <option key={p}>{p}</option>)}</select></label>
                  <label className="col-span-2 text-xs font-bold text-slate-600">Nota<input value={h.nota || ''} maxLength={300} onChange={e => cambiar(h.id, { nota: e.target.value || undefined })} className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-900" /></label>
                  <p className="col-span-2 flex items-center justify-between gap-2 text-xs font-medium text-slate-600">Mueve el cuadro o tira de sus esquinas.{h.estado !== 'duda' && <button type="button" onClick={() => quitar(h)} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-red-700 hover:bg-red-50"><Trash2 size={15} /> Quitar</button>}</p>
                </div>}
              </li> })}</ul>
            {puede && descartados > 0 && <details className="mt-3"><summary className="cursor-pointer py-2 text-sm font-bold text-slate-600">Descartados ({descartados})</summary><ul>{lista.filter(h => h.estado === 'no').map(h => <li key={h.id} className="flex items-center justify-between text-sm font-medium text-slate-600">{CLASES[h.tipo].nombre}<button type="button" onClick={() => { cambiar(h.id, { estado: 'duda' }); setSel(h.id) }} className="min-h-11 px-2 font-bold text-[#036477] underline">Recuperar</button></li>)}</ul></details>}
            <p className="mt-4 border-t border-slate-200 pt-3 text-xs font-medium text-slate-600">La IA es una ayuda y se equivoca: puede no ver una caries o marcar algo sano. El diagnóstico es del doctor. <a className="underline" href="/ia/LICENCIAS.txt" target="_blank" rel="noreferrer">Modelos y licencias</a></p>
          </div>
          {puede && <div className="border-t border-slate-200 p-3">
            {dudas > 0 && <p className="mb-2 text-center text-sm font-semibold text-slate-700">{dudas === 1 ? 'Falta 1 por revisar' : `Faltan ${dudas} por revisar`}</p>}
            <button type="button" onClick={guardar} disabled={guardando || !sucio || !!avance} className={`${boton} min-h-12 w-full bg-[#047C91] text-white hover:bg-[#036477]`}>{guardando ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {dudas > 0 ? 'Guardar para después' : 'Guardar como revisada'}</button>
          </div>}
        </aside>
      </div>
    </div>, document.body)
}
