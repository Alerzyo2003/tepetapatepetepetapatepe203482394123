'use client'
// Panorámica armada desde el scanner y cortes transversales al arco.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Volumen } from '@/lib/scanner/dicom'
import { cortar, enPanoramica, panoramica, pintar, planoTransversal, puntoDeCurva, type Curva } from '@/lib/scanner/arco'
import { cartel, dibujarMarcas, puntaImplante, suavizar, type Malla, type Marcas, type PlanoLibre, type Seleccion, type V3 } from '@/lib/scanner/marcas'
import { DE_PUNTOS, type AlPuntero, type Herramienta } from './PanelCorte'

type Comun = { vol: Volumen; m: number[]; curva: Curva; marcas: Marcas; modelos: Malla[]; sel: Seleccion }
const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
function useTam() {
  const caja = useRef<HTMLDivElement>(null), [tam, setTam] = useState<[number, number]>([0, 0])
  useEffect(() => { const ob = new ResizeObserver(([e]) => setTam([e.contentRect.width, e.contentRect.height])); ob.observe(caja.current!); return () => ob.disconnect() }, [])
  return { caja, tam }
}
function preparar(c: HTMLCanvasElement, tam: [number, number]) {
  const r = Math.min(window.devicePixelRatio || 1, 2), g = c.getContext('2d')!
  c.width = Math.max(1, Math.round(tam[0] * r)); c.height = Math.max(1, Math.round(tam[1] * r)); g.setTransform(r, 0, 0, r, 0, 0); g.imageSmoothingQuality = 'high'; return g
}
const letra = 'pointer-events-none absolute text-xs font-bold text-white/80 [text-shadow:0_1px_3px_#000]'
const cabeza = 'pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent px-3 py-2 text-white'

export function Panoramica({ vol, m, curva, marcas, grosor, s, z, separacion, cuantos, centro, alMover }: Comun & { centro: number; grosor: number; s: number; z: number; separacion: number; cuantos: number; alMover: (s: number, z: number) => void }) {
  const { caja, tam } = useTam(), lienzo = useRef<HTMLCanvasElement>(null), [img, setImg] = useState<HTMLCanvasElement | null>(null), arrastra = useRef(false)
  useEffect(() => { // espera un momento: al mover puntos de la curva no recalcula en cada paso
    const t = setTimeout(() => { const p = panoramica(vol, m, curva, grosor); setImg(pintar(p, p.ventana, false)) }, 60); return () => clearTimeout(t)
  }, [vol, m, curva, grosor])
  const alto = vol.dims[2] * vol.mm[2], visible = Math.min(alto, 80), esc = Math.min(tam[0] / curva.largo, tam[1] / visible) * 0.98 || 1, x0 = (tam[0] - curva.largo * esc) / 2
  // Centrada en los dientes; no deja borde vacío si la imagen alcanza a cubrir el alto
  const y0 = alto * esc <= tam[1] ? (tam[1] - alto * esc) / 2 : limitar(tam[1] / 2 - (alto - centro) * esc, tam[1] - alto * esc, 0)
  const px = (a: number, b: number): [number, number] => [x0 + a * esc, y0 + (alto - b) * esc]
  useEffect(() => {
    const g = preparar(lienzo.current!, tam); if (!img) return
    g.drawImage(img, x0, y0, curva.largo * esc, alto * esc)
    for (const n of marcas.nervios) if (n.p.length > 1) { g.strokeStyle = '#FB923C'; g.lineWidth = 3; g.beginPath(); suavizar(n.p, 1).forEach((p, i) => { const q = px(...enPanoramica(vol, m, curva, p)); if (i) g.lineTo(...q); else g.moveTo(...q) }); g.stroke() }
    for (const i of marcas.implantes) { g.strokeStyle = 'rgba(125,211,252,.75)'; g.lineWidth = Math.max(3, i.diam * esc); g.beginPath(); g.moveTo(...px(...enPanoramica(vol, m, curva, i.p))); g.lineTo(...px(...enPanoramica(vol, m, curva, puntaImplante(i)))); g.stroke() }
    for (const n of marcas.notas) { const [a, b] = px(...enPanoramica(vol, m, curva, n.p)); g.fillStyle = '#F472B6'; g.beginPath(); g.arc(a, b, 4, 0, 7); g.fill(); cartel(g, n.texto, a + 10, b - 12, tam[0], tam[1], '#FBCFE8') }
    for (let k = 0; k < cuantos; k++) { const d = k - (cuantos - 1) / 2, [x] = px(limitar(s + d * separacion, 0, curva.largo), 0); g.strokeStyle = d === 0 ? '#A78BFA' : 'rgba(167,139,250,.55)'; g.lineWidth = d === 0 ? 2 : 1; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + alto * esc); g.stroke() }
    const [, y] = px(0, z); g.strokeStyle = 'rgba(56,189,248,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + curva.largo * esc, y); g.stroke()
  })
  const ir = (e: React.PointerEvent) => { const r = caja.current!.getBoundingClientRect(); alMover(limitar((e.clientX - r.left - x0) / esc, 0, curva.largo), limitar(alto - (e.clientY - r.top - y0) / esc, 0, alto)) }
  return (
    <div ref={caja} data-plano="panoramica" data-captura="Panorámica" data-bordes={vol.conLados ? 'D,I,,' : ''} className="relative h-full min-h-0 w-full cursor-crosshair touch-none select-none overflow-hidden bg-black"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); arrastra.current = true; ir(e) }} onPointerMove={e => { if (arrastra.current) ir(e) }} onPointerUp={() => { arrastra.current = false }} onPointerCancel={() => { arrastra.current = false }}>
      <canvas ref={lienzo} className="absolute inset-0 h-full w-full" aria-label="Panorámica" />
      <div className={cabeza}><b className="text-sm">Panorámica</b><span className="ml-2 text-xs text-white/80">Toca un diente para ver sus cortes transversales</span></div>
      {vol.conLados && <><span className={`${letra} left-2 top-1/2`}>D</span><span className={`${letra} right-2 top-1/2`}>I</span></>}
    </div>
  )
}

export function Transversal({ vol, m, curva, marcas, modelos, sel, s, z, numero, principal, ventana, invertir, herramienta, medir, alPuntero, alRueda, zoom, alZoom }: Comun & {
  s: number; z: number; numero: string; principal: boolean; ventana: [number, number]; invertir: boolean; herramienta: Herramienta; medir: boolean; alPuntero: AlPuntero; alRueda: (d: number) => void; zoom: number; alZoom: (z: number) => void
}) {
  const { caja, tam } = useTam(), lienzo = useRef<HTMLCanvasElement>(null), activo = useRef(false)
  // 46 mm de alto alrededor de la altura elegida; el ancho sigue la forma del recuadro
  const altoMm = 46 / zoom, esc = tam[1] / altoMm || 1, anchoMm = Math.max(6, tam[0] / esc)
  const pl = useMemo<PlanoLibre>(() => planoTransversal(vol, m, curva, s, z), [vol, m, curva, s, z])
  const datos = useMemo(() => tam[0] ? cortar(vol, pl, anchoMm, altoMm, Math.max(0.15, Math.min(...vol.mm) * 0.8)) : null, [vol, pl, anchoMm, altoMm, tam])
  const img = useMemo(() => datos && pintar(datos, ventana, invertir), [datos, ventana, invertir])
  useEffect(() => {
    const g = preparar(lienzo.current!, tam); if (!img) return
    g.drawImage(img, 0, 0, tam[0], tam[1])
    dibujarMarcas(g, pl, (h, v) => [tam[0] / 2 + h * esc, tam[1] / 2 - v * esc], 0.6, marcas, modelos, sel, tam[0], tam[1])
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, tam[1] - 10); g.lineTo(10 + 10 * esc, tam[1] - 10); g.stroke(); g.fillStyle = '#fff'; g.font = '600 11px system-ui, sans-serif'; g.fillText('10 mm', 12, tam[1] - 16)
  })
  const rueda = useRef<(e: WheelEvent) => void>(() => {})
  rueda.current = e => { e.preventDefault(); if (e.ctrlKey) alZoom(limitar(zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.4, 5)); else alRueda(e.deltaY > 0 ? 1 : -1) }
  useEffect(() => { const c = caja.current!, f = (e: WheelEvent) => rueda.current(e); c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f) }, [caja])
  const p = (e: React.PointerEvent): V3 => { const r = caja.current!.getBoundingClientRect(), h = (e.clientX - r.left - tam[0] / 2) / esc, v = (tam[1] / 2 - (e.clientY - r.top)) / esc; return [0, 1, 2].map(i => pl.o[i] + pl.u[i] * h + pl.v[i] * v) as V3 }
  const manda = medir || (DE_PUNTOS.includes(herramienta) && herramienta !== 'arco')
  const suelta = (e: React.PointerEvent) => { if (activo.current && e.type === 'pointerup') alPuntero('arriba', p(e), 14 / esc, pl, 'transversal'); activo.current = false }
  return (
    <div ref={caja} data-plano="transversal" data-captura={`Transversal ${numero}`} data-bordes="V,L/P,," className={`relative h-full min-h-0 w-full touch-none select-none overflow-hidden bg-black ${manda ? 'cursor-crosshair' : ''} ${principal ? 'ring-2 ring-inset ring-[#A78BFA]' : ''}`}
      onPointerDown={e => { if (!manda || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); activo.current = true; alPuntero('abajo', p(e), 14 / esc, pl, 'transversal') }}
      onPointerMove={e => { if (activo.current) alPuntero('mueve', p(e), 14 / esc, pl, 'transversal') }} onPointerUp={suelta} onPointerCancel={suelta}>
      <canvas ref={lienzo} className="absolute inset-0 h-full w-full" aria-label={`Corte transversal ${numero}`} />
      <div className={cabeza}><b className="text-sm">Transversal</b><span className="ml-2 text-xs text-white/80">{numero}</span></div>
      <span className={`${letra} left-2 top-1/2`} title="Vestibular">V</span><span className={`${letra} right-2 top-1/2`} title="Lingual o palatino">L/P</span>
    </div>
  )
}
export { puntoDeCurva }
