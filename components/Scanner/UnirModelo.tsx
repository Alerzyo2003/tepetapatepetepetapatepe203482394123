'use client'
// Une un modelo STL (escáner intraoral) con el hueso: se marcan los mismos dientes en ambos.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Undo2 } from 'lucide-react'
import type { Volumen } from '@/lib/scanner/dicom'
import { Render3D, proyectar, tocar, tocarModelo, type Punto3D, type Vista3D } from '@/lib/scanner/render3d'
import { calzar, cruz, largo, mover, resta, type Malla, type V3 } from '@/lib/scanner/marcas'

const INICIAL: Vista3D = { giro: 0, inclinacion: 0.1, zoom: 1.4, dx: 0, dy: 0, modo: 'hueso', nivel: 0.42 }

function Lienzo({ titulo, vol, tris, caja, puntos, nivel, alTocar }: { titulo: string; vol?: Volumen; tris?: Float32Array; caja: number[]; puntos: V3[]; nivel: number; alTocar: (p: V3) => void }) {
  const ref = useRef<HTMLDivElement>(null), motor = useRef<Render3D | null>(null), [tam, setTam] = useState<[number, number]>([0, 0]), [v, setV] = useState<Vista3D>({ ...INICIAL, zoom: vol ? 1.4 : 0.95 }), [listo, setListo] = useState(false), g = useRef<any>(null), nitido = useRef<any>(null)
  const vista = useMemo(() => ({ ...v, nivel }), [v, nivel]), mallas = useMemo<Malla[]>(() => tris ? [{ tris, color: [0.93, 0.87, 0.78], clave: 'm' }] : [], [tris])
  useEffect(() => {
    const c = document.createElement('canvas'); c.className = 'absolute inset-0 h-full w-full'; ref.current!.prepend(c)
    const t = setTimeout(() => { try { const m = new Render3D(c); if (vol) m.cargar(vol, 320); else m.soloModelo(caja); motor.current = m; setListo(true) } catch (e) { console.warn(e) } }, 30)
    const ob = new ResizeObserver(([e]) => setTam([e.contentRect.width, e.contentRect.height])); ob.observe(ref.current!)
    return () => { clearTimeout(t); clearTimeout(nitido.current); ob.disconnect(); motor.current?.soltar(); motor.current = null; c.remove() }
  }, [vol, caja])
  useEffect(() => {
    if (!listo) return
    const f = requestAnimationFrame(() => motor.current?.dibujar(vista, tam[0], tam[1], true, mallas)); clearTimeout(nitido.current); nitido.current = setTimeout(() => motor.current?.dibujar(vista, tam[0], tam[1], false, mallas), 160)
    return () => cancelAnimationFrame(f)
  }, [listo, vista, tam, mallas])
  useEffect(() => { const c = ref.current!, f = (e: WheelEvent) => { e.preventDefault(); setV(x => ({ ...x, zoom: Math.min(8, Math.max(0.4, x.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) })) }; c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f) }, [])
  return (
    <div className="flex min-h-0 flex-col"><p className="bg-[#071B39] px-3 py-2 text-sm font-bold text-white">{titulo}</p>
      <div ref={ref} data-unir={vol ? 'hueso' : 'modelo'} className="relative min-h-0 flex-1 cursor-crosshair touch-none select-none overflow-hidden bg-[#05070d]" onContextMenu={e => e.preventDefault()}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); g.current = { x: e.clientX, y: e.clientY, v, toque: e.button === 0, mueve: e.button !== 0 } }}
        onPointerMove={e => { const a = g.current; if (!a) return; const dx = e.clientX - a.x, dy = e.clientY - a.y; if (a.toque && Math.hypot(dx, dy) < 5) return; a.toque = false; setV(a.mueve ? { ...a.v, dx: a.v.dx + dx / tam[0], dy: a.v.dy + dy / tam[1] } : { ...a.v, giro: a.v.giro - dx * 0.008, inclinacion: Math.max(-1.57, Math.min(1.57, a.v.inclinacion + dy * 0.008)) }) }}
        onPointerCancel={() => { g.current = null }}
        onPointerUp={e => { const a = g.current; g.current = null; if (!a?.toque || !motor.current) return; const r = ref.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, p = vol ? tocar(vol, motor.current.caja, vista, r.width, r.height, x, y)?.p : tocarModelo(tris!, caja, vista, r.width, r.height, x, y); if (p) alTocar(p) }}>
        {!listo && <Loader2 className="absolute left-1/2 top-1/2 animate-spin text-white" />}
        {listo && <svg width="100%" height="100%" className="pointer-events-none absolute inset-0" aria-hidden="true">{puntos.map((p, i) => { const q = proyectar(motor.current?.caja || caja, vista, tam[0], tam[1], p as Punto3D); return <g key={i}><circle cx={q.x} cy={q.y} r="10" fill="#FCB62C" stroke="#000" strokeWidth="1.5" /><text x={q.x} y={q.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#071B39">{i + 1}</text></g> })}</svg>}
      </div></div>
  )
}

export default function UnirModelo({ vol, tris, nivel, alListo, alCancelar }: { vol: Volumen; tris: Float32Array; nivel: number; alListo: (m: number[], error: number) => void; alCancelar: () => void }) {
  const [a, setA] = useState<V3[]>([]), [b, setB] = useState<V3[]>([]), [corte, setCorte] = useState(Math.max(0.5, nivel)), [aviso, setAviso] = useState('')
  // El modelo se corre para que parta en cero, como el scanner
  const { local, caja, min } = useMemo(() => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < tris.length; i++) { const k = i % 3; if (tris[i] < lo[k]) lo[k] = tris[i]; if (tris[i] > hi[k]) hi[k] = tris[i] }
    return { local: mover(tris, [1, 0, 0, -lo[0], 0, 1, 0, -lo[1], 0, 0, 1, -lo[2]]), caja: hi.map((x, i) => Math.max(1, x - lo[i])), min: lo as V3 }
  }, [tris])
  const pares = Math.min(a.length, b.length), turno = a.length <= b.length ? 'modelo' : 'hueso'
  const unir = () => {
    const p = a.slice(0, pares).map(x => [x[0] + min[0], x[1] + min[1], x[2] + min[2]] as V3), q = b.slice(0, pares)
    let ancho = 0; for (const x of p) for (const y of p) for (const z of p) ancho = Math.max(ancho, largo(cruz(resta(y, x), resta(z, x))))
    if (ancho < 120) { setAviso('Los puntos están muy juntos o en línea. Marca dientes separados: por ejemplo un molar de cada lado y un incisivo.'); return }
    const r = calzar(p, q)
    if (r.error > 3) { setAviso(`Los puntos no calzan entre sí (${r.error.toLocaleString('es-CL', { maximumFractionDigits: 1 })} mm de diferencia). Revisa que sean los mismos dientes y en el mismo orden.`); return }
    alListo(r.m, r.error)
  }
  const boton = 'min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-40'
  return (
    <div role="dialog" aria-label="Unir modelo con el hueso" className="absolute inset-0 z-20 flex flex-col bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-2">
        <p className="min-w-60 flex-1 text-sm font-semibold text-slate-700">Marca el mismo punto en ambos, en el mismo orden (mínimo 3, ojalá 4 o más). <b className="text-[#036477]">Ahora toca el punto {turno === 'modelo' ? a.length + 1 : b.length + 1} en el {turno}.</b></p>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">Solo lo más duro <input type="range" min={0.2} max={0.95} step={0.01} value={corte} onChange={e => setCorte(Number(e.target.value))} className="accent-[#0596AF]" /></label>
        <button type="button" disabled={!a.length} onClick={() => { setAviso(''); if (a.length > b.length) setA(x => x.slice(0, -1)); else { setB(x => x.slice(0, -1)) } }} className={`${boton} flex items-center gap-2 border border-slate-200 text-slate-700`}><Undo2 size={16} /> Quitar último</button>
        <button type="button" onClick={alCancelar} className={`${boton} text-slate-600`}>Cancelar</button>
        <button type="button" disabled={pares < 3 || a.length !== b.length} onClick={unir} className={`${boton} bg-[#047C91] text-white`}>Unir</button>
      </div>
      {aviso && <p role="alert" className="bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">{aviso}</p>}
      <div className="grid min-h-0 flex-1 grid-rows-2 gap-px bg-slate-600 md:grid-cols-2 md:grid-rows-1">
        <Lienzo titulo="Modelo" tris={local} caja={caja} puntos={a} nivel={corte} alTocar={p => { if (turno === 'modelo') { setAviso(''); setA(x => [...x, p]) } }} />
        <Lienzo titulo="Hueso" vol={vol} caja={caja} puntos={b} nivel={corte} alTocar={p => { if (turno === 'hueso') { setAviso(''); setB(x => [...x, p]) } }} />
      </div>
    </div>
  )
}
