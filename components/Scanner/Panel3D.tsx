'use client'
// Vista 3D del scanner. Se arrastra para girar; la rueda acerca.
import { useEffect, useRef, useState } from 'react'
import { Loader2, Maximize2, Minimize2 } from 'lucide-react'
import type { Volumen } from '@/lib/scanner/dicom'
import { textoMm } from './PanelCorte'
import type { Malla } from '@/lib/scanner/marcas'
import { Render3D, ejesDeVista, proyectar, tocar, type Ajustes3D, type Punto3D, type Vista3D } from '@/lib/scanner/render3d'
import type { Borrado } from '@/lib/scanner/volumen3d'

export type Medida3D = { id: number; a: Punto3D; b: Punto3D; mm: number }

const maxLado = () => window.innerWidth < 768 ? 192 : 400
const EJES: [string, string, number[], string][] = [['I', 'D', [1, 0, 0], '#FACC15'], ['P', 'A', [0, 1, 0], '#4ADE80'], ['S', 'Inf', [0, 0, 1], '#38BDF8']]

export default function Panel3D({ vol, vista, alVista, mover, medir, medidas, alMedir, mallas, grande, alAgrandar, ajustes, alTocar, lazo, alLazo, alEncerrar }: { ajustes: Ajustes3D; alTocar?: (p: Punto3D) => void; lazo: { fuera: boolean } | null; alLazo: (l: { fuera: boolean } | null) => void; alEncerrar: (b: Borrado) => void; mallas: Malla[]; medir: boolean; medidas: Medida3D[]; alMedir: (m: Omit<Medida3D, 'id'>) => void; vol: Volumen; vista: Vista3D; alVista: (v: Vista3D) => void; mover: boolean; grande: boolean; alAgrandar: () => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null), caja = useRef<HTMLDivElement>(null), motor = useRef<Render3D | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'no'>('cargando')
  const [tam, setTam] = useState<[number, number]>([0, 0])
  const gesto = useRef<any>(null), dedos = useRef(new Map<number, [number, number]>()), nitido = useRef<any>(null), vistaRef = useRef(vista)
  vistaRef.current = vista
  const ajustesRef = useRef(ajustes); ajustesRef.current = ajustes
  const [lista, setLista] = useState(0), [trabajando, setTrabajando] = useState(false), [trazo, setTrazo] = useState<[number, number][]>([]), trazoRef = useRef<[number, number][]>([]), antes = useRef<{ clave: string } | null>(null), mallasAntes = useRef(mallas)
  const [primero, setPrimero] = useState<Punto3D | null>(null), [aviso, setAviso] = useState('')
  useEffect(() => { setPrimero(null); setAviso('') }, [medir, vol])
  const sinSuperficie = vista.modo === 'transparente' || vista.modo === 'aire'
  const marcar = (e: React.PointerEvent) => {
    if (estado !== 'listo' || !motor.current) return
    if (sinSuperficie) { if (medir) setAviso('Para medir, cambia la vista 3D a “Hueso”.'); return }
    const r = caja.current!.getBoundingClientRect(), t = tocar(vol, motor.current.caja, vista, r.width, r.height, e.clientX - r.left, e.clientY - r.top, motor.current)
    if (!medir) { if (t) alTocar?.(t.p); return }
    if (!t) { setAviso('Ahí no hay hueso. Toca sobre lo que se ve.'); return }
    setAviso('')
    if (!primero) { setPrimero(t.p); return }
    const mm = Math.hypot(...t.p.map((x, i) => x - primero[i]))
    if (mm > 0.3) { alMedir({ a: primero, b: t.p, mm }); setPrimero(null) }
  }

  useEffect(() => {
    // El lienzo se crea aquí porque un contexto 3D cerrado no se puede volver a usar en el mismo lienzo
    const c = document.createElement('canvas'); c.className = 'absolute inset-0 h-full w-full'
    caja.current!.prepend(c); (lienzo as any).current = c
    const espera = setTimeout(() => {
      try {
        const m = new Render3D(c); motor.current = m
        m.preparar(vol, maxLado(), ajustesRef.current, vistaRef.current); antes.current = null; setEstado('listo')
      } catch (e) { console.warn('Vista 3D no disponible', e); setEstado('no') }
    }, 30)
    const perdido = (e: Event) => { e.preventDefault(); if (motor.current) setEstado('no') }
    c.addEventListener('webglcontextlost', perdido)
    const ob = new ResizeObserver(([e]) => setTam([e.contentRect.width, e.contentRect.height])); ob.observe(caja.current!)
    return () => { clearTimeout(espera); clearTimeout(nitido.current); ob.disconnect(); const m = motor.current; motor.current = null; m?.soltar(); c.remove(); setEstado('cargando') }
  }, [vol])

  // Rehace la copia del 3D cuando cambia la zona, lo borrado o el nivel. El nivel espera a que se suelte la barra.
  const base = ajustes.zona && ajustes.zona.cual !== 'cuadro' ? JSON.stringify(vista.base) : '', previo = useRef<any>(null)
  useEffect(() => {
    if (estado !== 'listo') { previo.current = null; return }
    const p = previo.current; previo.current = { ajustes, modo: vista.modo, base }
    if (!p) return // recién cargado
    const soloNivel = p.ajustes === ajustes && p.modo === vista.modo && p.base === base
    if (!soloNivel) setTrabajando(true)
    const t = setTimeout(() => { try { motor.current?.preparar(vol, maxLado(), ajustesRef.current, vistaRef.current); setLista(n => n + 1) } catch (e) { console.warn('Vista 3D no disponible', e); setEstado('no') } setTrabajando(false) }, soloNivel ? 350 : 120)
    return () => clearTimeout(t)
  }, [estado, vol, ajustes, vista.modo, vista.nivel, base])

  useEffect(() => {
    if (estado !== 'listo') return
    const r = Math.min(window.devicePixelRatio || 1, 1.5), pinta = (rapido: boolean) => motor.current?.dibujar(vistaRef.current, tam[0] * r, tam[1] * r, rapido, mallas)
    // Si solo se movió la cruz de los cortes, basta con el dibujo nítido: así recorrer cortes no se pone lento
    const { cruz: _, ...resto } = vista, clave = JSON.stringify([resto, tam, lista]), soloCruz = antes.current?.clave === clave && mallasAntes.current === mallas
    antes.current = { clave }; mallasAntes.current = mallas
    const cuadro = soloCruz ? 0 : requestAnimationFrame(() => pinta(true)) // rápido al mover; nítido al soltar
    clearTimeout(nitido.current); nitido.current = setTimeout(() => pinta(false), 160)
    return () => cancelAnimationFrame(cuadro)
  }, [estado, vista, tam, mallas, lista])

  useEffect(() => {
    const c = caja.current!, f = (e: WheelEvent) => { e.preventDefault(); const v = vistaRef.current; alVista({ ...v, zoom: Math.min(8, Math.max(0.4, v.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) }) }
    c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f)
  }, [alVista])

  const abajo = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId); dedos.current.set(e.pointerId, [e.clientX, e.clientY])
    const d = [...dedos.current.values()]
    if (lazo && e.button === 0 && d.length === 1) { const r = caja.current!.getBoundingClientRect(); trazoRef.current = [[e.clientX - r.left, e.clientY - r.top]]; setTrazo(trazoRef.current); gesto.current = { que: 'lazo' }; return }
    if (gesto.current?.que === 'lazo') { trazoRef.current = []; setTrazo([]) }
    gesto.current = d.length === 2 ? { que: 'pellizco', d: Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]), vista } : { que: e.button === 1 || mover ? 'mover' : e.button === 2 ? 'acercar' : 'girar', x: e.clientX, y: e.clientY, vista, toque: (medir || !!alTocar) && e.button === 0 && !mover }
  }
  const mueve = (e: React.PointerEvent) => {
    const g = gesto.current; if (!g || !dedos.current.has(e.pointerId)) return
    dedos.current.set(e.pointerId, [e.clientX, e.clientY])
    if (g.que === 'lazo') { const r = caja.current!.getBoundingClientRect(), p: [number, number] = [e.clientX - r.left, e.clientY - r.top], u = trazoRef.current[trazoRef.current.length - 1]; if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 3) { trazoRef.current = [...trazoRef.current, p]; setTrazo(trazoRef.current) } return }
    if (g.toque && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return // todavía es un toque, no un giro
    g.toque = false
    const dx = e.clientX - g.x, dy = e.clientY - g.y, v = g.vista as Vista3D, zoom = (z: number) => alVista({ ...v, zoom: Math.min(8, Math.max(0.4, z)) })
    if (g.que === 'pellizco') { const d = [...dedos.current.values()]; if (d[1]) zoom(v.zoom * Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]) / Math.max(20, g.d)) }
    else if (g.que === 'girar') alVista({ ...v, giro: v.giro - dx * 0.008, inclinacion: Math.max(-1.5708, Math.min(1.5708, v.inclinacion + dy * 0.008)) })
    else if (g.que === 'acercar') zoom(v.zoom * Math.exp(-dy / 150))
    else alVista({ ...v, dx: v.dx + dx / Math.max(1, tam[0]), dy: v.dy + dy / Math.max(1, tam[1]) })
  }
  const terminarLazo = () => {
    const l = trazoRef.current; trazoRef.current = []; setTrazo([])
    let area = 0; l.forEach(([x, y], i) => { const [a, b] = l[(i + 1) % l.length]; area += x * b - a * y })
    if (!lazo || !motor.current || Math.abs(area) < 300) return
    const cada = Math.ceil(l.length / 160); alEncerrar(motor.current.encerrar(vista, tam[0], tam[1], l.filter((_, i) => i % cada === 0), lazo.fuera))
  }
  const suelta = (e: React.PointerEvent) => { if (gesto.current?.que === 'lazo') { if (e.type === 'pointerup') terminarLazo(); else { trazoRef.current = []; setTrazo([]) } } else if (gesto.current?.toque && e.type === 'pointerup') marcar(e); dedos.current.delete(e.pointerId); gesto.current = null }

  const { der, arr, fre } = ejesDeVista(vista.giro, vista.inclinacion), dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const puntas = EJES.flatMap(([mas, menos, v, color]) => [[mas, 1], [menos, -1]].map(([t, s]) => ({ t: t as string, color, x: 40 + dot(v, der) * (s as number) * 27, y: 40 - dot(v, arr) * (s as number) * 27, z: dot(v, fre) * (s as number) }))).sort((a, b) => b.z - a.z)
  // Mediciones: más tenues cuando el punto queda detrás del hueso
  const enPantalla = (p: Punto3D) => { const c = motor.current!.caja, q = proyectar(c, vista, tam[0], tam[1], p), t = tocar(vol, c, vista, tam[0], tam[1], q.x, q.y, motor.current); return { ...q, tapado: !!t && t.fondo < q.fondo - 1.5 } }
  const lineas = estado === 'listo' && tam[0] ? medidas.map(m => ({ id: m.id, mm: m.mm, a: enPantalla(m.a), b: enPantalla(m.b) })) : []
  const inicio = estado === 'listo' && primero ? enPantalla(primero) : null
  return (
    <div ref={caja} data-plano="3d" data-captura="3D" onPointerDown={abajo} onPointerMove={mueve} onPointerUp={suelta} onPointerCancel={suelta} onContextMenu={e => e.preventDefault()} className={`relative h-full min-h-0 w-full touch-none select-none overflow-hidden bg-[#05070d] ${medir || lazo ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 bg-gradient-to-b from-black/80 to-transparent py-1 pl-3 pr-1 text-white">
        <span className="h-4 w-1 rounded-full bg-[#A78BFA]" /><b className="ml-1.5 text-sm">3D</b><span className="ml-1.5 text-xs text-white/80">{medir ? (primero ? 'Toca el segundo punto' : 'Toca dos puntos · arrastra para girar') : alTocar ? 'Arrastra para girar · toca para ir a ese punto' : 'Arrastra para girar'}</span>
        <button type="button" onClick={alAgrandar} aria-label={grande ? 'Volver a las 4 vistas' : 'Agrandar 3D'} className="pointer-events-auto ml-auto hidden h-9 w-9 place-items-center rounded-lg hover:bg-white/15 md:grid">{grande ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
      </div>
      {estado === 'cargando' && <div className="absolute inset-0 grid place-items-center text-white/80"><Loader2 className="animate-spin" /></div>}
      {estado === 'no' && <p className="absolute inset-0 grid place-items-center p-8 text-center text-sm text-white/80">Este equipo no puede mostrar la vista 3D. Los cortes funcionan igual.</p>}
      <svg width="100%" height="100%" className="pointer-events-none absolute inset-0" aria-hidden="true">
        {lineas.map(l => { const tapado = l.a.tapado || l.b.tapado, t = `≈ ${textoMm(l.mm)}`, tx = Math.min(Math.max(l.a.x, l.b.x) + 10, tam[0] - 82), ty = Math.max(56, Math.min(tam[1] - 12, l.a.x > l.b.x ? l.a.y : l.b.y)); return (
          <g key={l.id}><line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#000" strokeOpacity=".6" strokeWidth="4" /><line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#FCB62C" strokeWidth="2" strokeDasharray={tapado ? '5 4' : undefined} />
            {[l.a, l.b].map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="4" fill="#FCB62C" stroke="#000" strokeOpacity=".6" opacity={p.tapado ? 0.5 : 1} />)}
            <rect x={tx - 5} y={ty - 13} width="80" height="20" rx="4" fill="#071B39" fillOpacity=".92" /><text x={tx} y={ty + 2} fontSize="13" fontWeight="700" fill="#fff">{t}</text></g>) })}
        {trazo.length > 1 && <polygon points={trazo.map(p => p.join()).join(' ')} fill={lazo?.fuera ? 'rgba(74,222,128,.18)' : 'rgba(248,113,113,.25)'} stroke={lazo?.fuera ? '#4ADE80' : '#F87171'} strokeWidth="2" strokeDasharray="6 4" />}
        {inicio && <circle cx={inicio.x} cy={inicio.y} r="5" fill="#FCB62C" stroke="#000" strokeWidth="1.5" />}
      </svg>
      {trabajando && <p role="status" className="pointer-events-none absolute inset-x-0 top-12 mx-auto flex w-fit items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-800"><Loader2 size={15} className="animate-spin" /> Preparando el 3D</p>}
      {lazo && <div className="absolute inset-x-0 bottom-3 z-10 mx-auto flex w-fit max-w-[94%] flex-wrap items-center justify-center gap-2 rounded-2xl bg-white p-2 pl-3 shadow-xl" onPointerDown={e => e.stopPropagation()}><p className="text-sm font-semibold text-slate-700">Encierra {lazo.fuera ? 'lo que quieres dejar' : 'lo que quieres borrar'}</p>
        <button type="button" className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700" onClick={() => alLazo({ fuera: !lazo.fuera })}>{lazo.fuera ? 'Mejor borrar lo encerrado' : 'Mejor dejar solo lo encerrado'}</button><button type="button" className="min-h-11 rounded-xl px-3 text-sm font-bold text-slate-600" onClick={() => alLazo(null)}>Cancelar</button></div>}
      {medir && aviso && <p role="status" className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[80%] rounded-lg bg-white px-3 py-2 text-center text-sm font-semibold text-slate-800">{aviso}</p>}
      {estado === 'listo' && vol.conLados && (
        <svg width="80" height="80" className="pointer-events-none absolute bottom-2 right-2" aria-hidden="true">
          {puntas.map(p => <g key={p.t} opacity={p.z > 0.2 ? 0.45 : 1}><line x1="40" y1="40" x2={p.x} y2={p.y} stroke={p.color} strokeWidth="1.5" /><circle cx={p.x} cy={p.y} r="9" fill={p.color} /><text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#071B39">{p.t}</text></g>)}
        </svg>
      )}
    </div>
  )
}
