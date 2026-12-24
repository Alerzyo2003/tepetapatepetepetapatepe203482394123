'use client'
// Vista 3D del scanner. Se arrastra para girar; la rueda acerca.
import { useEffect, useRef, useState } from 'react'
import { Loader2, Maximize2, Minimize2 } from 'lucide-react'
import type { Volumen } from '@/lib/scanner/dicom'
import { Render3D, ejesDeVista, type Vista3D } from '@/lib/scanner/render3d'

const EJES: [string, string, number[], string][] = [['I', 'D', [1, 0, 0], '#FACC15'], ['P', 'A', [0, 1, 0], '#4ADE80'], ['S', 'Inf', [0, 0, 1], '#38BDF8']]

export default function Panel3D({ vol, vista, alVista, mover, grande, alAgrandar }: { vol: Volumen; vista: Vista3D; alVista: (v: Vista3D) => void; mover: boolean; grande: boolean; alAgrandar: () => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null), caja = useRef<HTMLDivElement>(null), motor = useRef<Render3D | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'no'>('cargando')
  const [tam, setTam] = useState<[number, number]>([0, 0])
  const gesto = useRef<any>(null), dedos = useRef(new Map<number, [number, number]>()), nitido = useRef<any>(null), vistaRef = useRef(vista)
  vistaRef.current = vista

  useEffect(() => {
    // El lienzo se crea aquí porque un contexto 3D cerrado no se puede volver a usar en el mismo lienzo
    const c = document.createElement('canvas'); c.className = 'absolute inset-0 h-full w-full'
    caja.current!.prepend(c); (lienzo as any).current = c
    const espera = setTimeout(() => {
      try {
        const m = new Render3D(c); motor.current = m
        m.cargar(vol, window.innerWidth < 768 ? 192 : 400); setEstado('listo')
      } catch (e) { console.warn('Vista 3D no disponible', e); setEstado('no') }
    }, 30)
    const perdido = (e: Event) => { e.preventDefault(); if (motor.current) setEstado('no') }
    c.addEventListener('webglcontextlost', perdido)
    const ob = new ResizeObserver(([e]) => setTam([e.contentRect.width, e.contentRect.height])); ob.observe(caja.current!)
    return () => { clearTimeout(espera); clearTimeout(nitido.current); ob.disconnect(); const m = motor.current; motor.current = null; m?.soltar(); c.remove(); setEstado('cargando') }
  }, [vol])

  useEffect(() => {
    if (estado !== 'listo') return
    const r = Math.min(window.devicePixelRatio || 1, 1.5), pinta = (rapido: boolean) => motor.current?.dibujar(vistaRef.current, tam[0] * r, tam[1] * r, rapido)
    const cuadro = requestAnimationFrame(() => pinta(true)) // rápido al mover; nítido al soltar
    clearTimeout(nitido.current); nitido.current = setTimeout(() => pinta(false), 160)
    return () => cancelAnimationFrame(cuadro)
  }, [estado, vista, tam])

  useEffect(() => {
    const c = caja.current!, f = (e: WheelEvent) => { e.preventDefault(); const v = vistaRef.current; alVista({ ...v, zoom: Math.min(8, Math.max(0.4, v.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) }) }
    c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f)
  }, [alVista])

  const abajo = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId); dedos.current.set(e.pointerId, [e.clientX, e.clientY])
    const d = [...dedos.current.values()]
    gesto.current = d.length === 2 ? { que: 'pellizco', d: Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]), vista } : { que: e.button === 1 || mover ? 'mover' : e.button === 2 ? 'acercar' : 'girar', x: e.clientX, y: e.clientY, vista }
  }
  const mueve = (e: React.PointerEvent) => {
    const g = gesto.current; if (!g || !dedos.current.has(e.pointerId)) return
    dedos.current.set(e.pointerId, [e.clientX, e.clientY])
    const dx = e.clientX - g.x, dy = e.clientY - g.y, v = g.vista as Vista3D, zoom = (z: number) => alVista({ ...v, zoom: Math.min(8, Math.max(0.4, z)) })
    if (g.que === 'pellizco') { const d = [...dedos.current.values()]; if (d[1]) zoom(v.zoom * Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]) / Math.max(20, g.d)) }
    else if (g.que === 'girar') alVista({ ...v, giro: v.giro - dx * 0.008, inclinacion: Math.max(-1.5708, Math.min(1.5708, v.inclinacion + dy * 0.008)) })
    else if (g.que === 'acercar') zoom(v.zoom * Math.exp(-dy / 150))
    else alVista({ ...v, dx: v.dx + dx / Math.max(1, tam[0]), dy: v.dy + dy / Math.max(1, tam[1]) })
  }
  const suelta = (e: React.PointerEvent) => { dedos.current.delete(e.pointerId); gesto.current = null }

  const { der, arr, fre } = ejesDeVista(vista.giro, vista.inclinacion), dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const puntas = EJES.flatMap(([mas, menos, v, color]) => [[mas, 1], [menos, -1]].map(([t, s]) => ({ t: t as string, color, x: 40 + dot(v, der) * (s as number) * 27, y: 40 - dot(v, arr) * (s as number) * 27, z: dot(v, fre) * (s as number) }))).sort((a, b) => b.z - a.z)
  return (
    <div ref={caja} data-plano="3d" onPointerDown={abajo} onPointerMove={mueve} onPointerUp={suelta} onPointerCancel={suelta} onContextMenu={e => e.preventDefault()} className="relative h-full min-h-0 w-full cursor-grab touch-none select-none overflow-hidden bg-[#05070d] active:cursor-grabbing">
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 bg-gradient-to-b from-black/80 to-transparent py-1 pl-3 pr-1 text-white">
        <span className="h-4 w-1 rounded-full bg-[#A78BFA]" /><b className="ml-1.5 text-sm">3D</b><span className="ml-1.5 text-xs text-white/80">Arrastra para girar</span>
        <button type="button" onClick={alAgrandar} aria-label={grande ? 'Volver a las 4 vistas' : 'Agrandar 3D'} className="pointer-events-auto ml-auto hidden h-9 w-9 place-items-center rounded-lg hover:bg-white/15 md:grid">{grande ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
      </div>
      {estado === 'cargando' && <div className="absolute inset-0 grid place-items-center text-white/80"><Loader2 className="animate-spin" /></div>}
      {estado === 'no' && <p className="absolute inset-0 grid place-items-center p-8 text-center text-sm text-white/80">Este equipo no puede mostrar la vista 3D. Los cortes funcionan igual.</p>}
      {estado === 'listo' && vol.conLados && (
        <svg width="80" height="80" className="pointer-events-none absolute bottom-2 right-2" aria-hidden="true">
          {puntas.map(p => <g key={p.t} opacity={p.z > 0.2 ? 0.45 : 1}><line x1="40" y1="40" x2={p.x} y2={p.y} stroke={p.color} strokeWidth="1.5" /><circle cx={p.x} cy={p.y} r="9" fill={p.color} /><text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#071B39">{p.t}</text></g>)}
        </svg>
      )}
    </div>
  )
}
