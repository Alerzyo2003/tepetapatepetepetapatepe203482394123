'use client'
// Un corte del scanner (axial, coronal o sagital) con cruz, contraste, zoom y mediciones.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Maximize2, Minimize2 } from 'lucide-react'
import type { Volumen } from '@/lib/scanner/dicom'
import { dibujarMarcas, suavizar, type Malla, type Marcas, type PlanoLibre, type Seleccion, type V3 } from '@/lib/scanner/marcas'
import { aEnderezado, aOriginal } from '@/lib/scanner/arco'
import { SIN_GIRO, matriz, mismos, type Angulos } from '@/lib/scanner/alinear'

export type Plano = 'axial' | 'coronal' | 'sagital'
export type Herramienta = 'cruz' | 'contraste' | 'mover' | 'acercar' | 'medir' | 'enderezar' | 'angulo' | 'nota' | 'nervio' | 'implante' | 'arco'
// Herramientas que marcan puntos sobre el paciente: las maneja el visor
export const DE_PUNTOS: Herramienta[] = ['angulo', 'nota', 'nervio', 'implante', 'arco']
export type AlPuntero = (fase: 'abajo' | 'mueve' | 'arriba', p: V3, tol: number, pl: PlanoLibre, donde: Plano | 'transversal') => void
export type P3 = [number, number, number]
export type Medida = { id: number; plano: Plano; corte: number; a: [number, number]; b: [number, number]; mm: number; ang: Angulos }

// h/v: qué eje del volumen va en horizontal y vertical. Radiológico: la DERECHA del paciente queda a la izquierda de la pantalla.
export const PLANOS: Record<Plano, { nombre: string; ayuda: string; color: string; h: 0 | 1; v: 1 | 2; n: 0 | 1 | 2; bordes: [string, string, string, string] }> = {
  axial: { nombre: 'Axial', ayuda: 'Desde abajo', color: '#38BDF8', h: 0, v: 1, n: 2, bordes: ['D', 'I', 'Ant', 'Post'] },
  coronal: { nombre: 'Coronal', ayuda: 'De frente', color: '#4ADE80', h: 0, v: 2, n: 1, bordes: ['D', 'I', 'Sup', 'Inf'] },
  sagital: { nombre: 'Sagital', ayuda: 'De lado', color: '#FACC15', h: 1, v: 2, n: 0, bordes: ['Ant', 'Post', 'Sup', 'Inf'] },
}
const COLOR_EJE = [PLANOS.sagital.color, PLANOS.coronal.color, PLANOS.axial.color]
const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export default function PanelCorte({ vol, plano, cursor, alCursor, ventana, alVentana, invertir, herramienta, medidas, alMedir, grande, alAgrandar, version, ang, alNivelar, marcas, modelos, sel, alPuntero, arco }: {
  marcas: Marcas; modelos: Malla[]; sel: Seleccion; alPuntero: AlPuntero; arco: V3[]
  ang: Angulos; alNivelar: (h: number, v: number, dh: number, dv: number) => void
  vol: Volumen; plano: Plano; cursor: P3; alCursor: (c: P3) => void
  ventana: [number, number]; alVentana: (v: [number, number]) => void; invertir: boolean
  herramienta: Herramienta; medidas: Medida[]; alMedir: (m: Omit<Medida, 'id' | 'ang'>) => void
  grande: boolean; alAgrandar: () => void; version: number // cambia al restablecer la vista
}) {
  const P = PLANOS[plano], W = vol.dims[P.h], H = vol.dims[P.v], N = vol.dims[P.n], mh = vol.mm[P.h], mv = vol.mm[P.v], corte = cursor[P.n]
  const arriba = P.v === 2 // el eje "arriba" crece hacia abajo en la pantalla si no se da vuelta
  const lienzo = useRef<HTMLCanvasElement>(null), caja = useRef<HTMLDivElement>(null), imagen = useRef<HTMLCanvasElement | null>(null)
  const [tam, setTam] = useState<[number, number]>([0, 0])
  const [vista, setVista] = useState({ zoom: 1, dx: 0, dy: 0 })
  const [enCurso, setEnCurso] = useState<{ a: [number, number]; b: [number, number] } | null>(null)
  const gesto = useRef<any>(null), dedos = useRef(new Map<number, [number, number]>())

  useEffect(() => { setVista({ zoom: 1, dx: 0, dy: 0 }) }, [version, vol])
  useEffect(() => {
    const ob = new ResizeObserver(([e]) => setTam([e.contentRect.width, e.contentRect.height]))
    ob.observe(caja.current!); return () => ob.disconnect()
  }, [])

  // De mm del estudio a píxeles de pantalla
  const escala = Math.min(tam[0] / (W * mh), tam[1] / (H * mv)) * 0.96 * vista.zoom || 1
  const x0 = tam[0] / 2 + vista.dx - (W * mh * escala) / 2, y0 = tam[1] / 2 + vista.dy - (H * mv * escala) / 2
  const aPantalla = useCallback((h: number, v: number): [number, number] => [x0 + h * mh * escala, y0 + (arriba ? H - v : v) * mv * escala], [x0, y0, mh, mv, escala, arriba, H])
  const aVolumen = (px: number, py: number): [number, number] => { const v = (py - y0) / (mv * escala); return [limitar((px - x0) / (mh * escala), 0, W), limitar(arriba ? H - v : v, 0, H)] }

  // Este corte dentro del estudio original
  const m = matriz(ang), centro = [0, 0, 0] as V3; centro[P.n] = (corte + 0.5) * vol.mm[P.n]
  const pl: PlanoLibre = { o: aOriginal(vol, m, centro), u: [m[P.h], m[3 + P.h], m[6 + P.h]], v: [m[P.v], m[3 + P.v], m[6 + P.v]], n: [m[P.n], m[3 + P.n], m[6 + P.n]] }
  const aPaciente = (x: number, y: number): V3 => { const [h, v] = aVolumen(x, y), q = centro.slice() as V3; q[P.h] = h * mh; q[P.v] = v * mv; return aOriginal(vol, m, q) }

  // Imagen del corte (solo cambia con el corte o el contraste)
  useEffect(() => {
    const c = imagen.current ||= document.createElement('canvas')
    c.width = W; c.height = H
    const ctx = c.getContext('2d')!, im = ctx.createImageData(W, H), px = new Uint32Array(im.data.buffer), d = vol.datos
    const [nx, ny] = vol.dims, salto = [1, nx, nx * ny], sh = salto[P.h], sv = salto[P.v]
    const lo = ventana[0] - ventana[1] / 2, k = 255 / Math.max(1, ventana[1])
    if (!mismos(ang, SIN_GIRO)) {
      // Corte enderezado: se calcula entre los puntos del estudio original
      const m = matriz(ang), nz = vol.dims[2], q = [0, 0, 0], ph = P.h, pv = P.v, medio = vol.dims.map((n, i) => n * vol.mm[i] / 2)
      const paso = [0, 1, 2].map(i => m[i * 3 + ph] * vol.mm[ph] / vol.mm[i])
      q[P.n] = (corte + 0.5) * vol.mm[P.n] - medio[P.n]; q[ph] = 0.5 * vol.mm[ph] - medio[ph]
      const nxy = nx * ny
      for (let y = 0, o = 0; y < H; y++) {
        q[pv] = ((arriba ? H - 1 - y : y) + 0.5) * vol.mm[pv] - medio[pv]
        let [a, b, e] = [0, 1, 2].map(i => (m[i * 3] * q[0] + m[i * 3 + 1] * q[1] + m[i * 3 + 2] * q[2] + medio[i]) / vol.mm[i] - 0.5)
        for (let x = 0; x < W; x++, a += paso[0], b += paso[1], e += paso[2]) {
          let g = 0
          const ia = Math.floor(a), ib = Math.floor(b), ie = Math.floor(e)
          if (ia >= 0 && ib >= 0 && ie >= 0 && ia < nx - 1 && ib < ny - 1 && ie < nz - 1) {
            const fa = a - ia, fb = b - ib, fe = e - ie, i = ia + nx * ib + nxy * ie, j = i + nxy
            const u = (d[i] * (1 - fa) + d[i + 1] * fa) * (1 - fb) + (d[i + nx] * (1 - fa) + d[i + nx + 1] * fa) * fb
            const w = (d[j] * (1 - fa) + d[j + 1] * fa) * (1 - fb) + (d[j + nx] * (1 - fa) + d[j + nx + 1] * fa) * fb
            g = (u * (1 - fe) + w * fe - lo) * k; g = g < 0 ? 0 : g > 255 ? 255 : g | 0
            if (invertir) g = 255 - g
          }
          px[o++] = 0xff000000 | (g << 16) | (g << 8) | g
        }
      }
    } else for (let y = 0, o = 0; y < H; y++) {
      let i = corte * salto[P.n] + (arriba ? H - 1 - y : y) * sv
      for (let x = 0; x < W; x++, i += sh) {
        let g = (d[i] - lo) * k; g = g < 0 ? 0 : g > 255 ? 255 : g | 0
        if (invertir) g = 255 - g
        px[o++] = 0xff000000 | (g << 16) | (g << 8) | g
      }
    }
    ctx.putImageData(im, 0, 0)
  }, [vol, corte, ventana, invertir, P, W, H, arriba, ang])

  useEffect(() => {
    const c = lienzo.current!, r = Math.min(window.devicePixelRatio || 1, 2)
    c.width = Math.max(1, Math.round(tam[0] * r)); c.height = Math.max(1, Math.round(tam[1] * r))
    const g = c.getContext('2d')!
    g.setTransform(r, 0, 0, r, 0, 0); g.imageSmoothingQuality = 'high'
    if (imagen.current) g.drawImage(imagen.current, x0, y0, W * mh * escala, H * mv * escala)
    // Cruz: cada línea tiene el color del plano que representa
    const [cx, cy] = aPantalla(cursor[P.h] + 0.5, cursor[P.v] + 0.5), hueco = 14
    g.lineWidth = 1; g.globalAlpha = 0.85
    g.strokeStyle = COLOR_EJE[P.h]; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, cy - hueco); g.moveTo(cx, cy + hueco); g.lineTo(cx, tam[1]); g.stroke()
    g.strokeStyle = COLOR_EJE[P.v]; g.beginPath(); g.moveTo(0, cy); g.lineTo(cx - hueco, cy); g.moveTo(cx + hueco, cy); g.lineTo(tam[0], cy); g.stroke()
    g.globalAlpha = 1
    if (herramienta === 'enderezar') { // cuadrícula de guía
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.beginPath()
      for (let i = 1; i < 8; i++) { g.moveTo(tam[0] * i / 8, 0); g.lineTo(tam[0] * i / 8, tam[1]); g.moveTo(0, tam[1] * i / 8); g.lineTo(tam[0], tam[1] * i / 8) }
      g.stroke()
    }
    const linea = (a: [number, number], b: [number, number], t: string) => {
      const [ax, ay] = aPantalla(...a), [bx, by] = aPantalla(...b)
      for (const [col, an] of [['rgba(0,0,0,.7)', 4], ['#FCB62C', 2]] as const) { g.strokeStyle = col; g.lineWidth = an; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke() }
      g.fillStyle = '#FCB62C'; for (const [x, y] of [[ax, ay], [bx, by]]) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill() }
      g.font = '700 13px system-ui, sans-serif'; const an = g.measureText(t).width, tx = limitar(Math.max(ax, bx) + 8, 4, tam[0] - an - 12), ty = limitar((ax > bx ? ay : by), 50, tam[1] - 14)
      g.fillStyle = 'rgba(7,27,57,.9)'; g.fillRect(tx - 4, ty - 11, an + 8, 20); g.fillStyle = '#fff'; g.fillText(t, tx, ty + 4)
    }
    for (const m of medidas) if (m.plano === plano && m.corte === corte && mismos(m.ang, ang)) linea(m.a, m.b, textoMm(m.mm))
    dibujarMarcas(g, pl, (h, v) => aPantalla(h / mh, v / mv), Math.max(0.6, vol.mm[P.n] * 0.6), marcas, modelos, sel, tam[0], tam[1])
    if (plano === 'axial' && arco.length && herramienta === 'arco') {
      const q = arco.map(p => aEnderezado(vol, m, p)), px = (p: V3) => aPantalla(p[0] / mh, p[1] / mv)
      g.strokeStyle = '#A78BFA'; g.lineWidth = 2.5; g.beginPath(); suavizar(q.map(p => [p[0], p[1], 0] as V3), 1).forEach((p, i) => i ? g.lineTo(...px(p)) : g.moveTo(...px(p))); g.stroke()
      for (const p of q) { g.beginPath(); g.arc(...px(p), 5.5, 0, 7); g.fillStyle = '#A78BFA'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke() }
    }
    if (enCurso) linea(enCurso.a, enCurso.b, herramienta === 'enderezar' ? 'Suelta para nivelar' : textoMm(largo(enCurso.a, enCurso.b, mh, mv)))
  })

  const pasar = (d: number) => { const c = [...cursor] as P3; c[P.n] = limitar(c[P.n] + d, 0, N - 1); alCursor(c) }
  const pasarRef = useRef<(e: WheelEvent) => void>(() => {})
  pasarRef.current = e => {
    e.preventDefault()
    if (e.ctrlKey) setVista(v => ({ ...v, zoom: limitar(v.zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.5, 12) }))
    else pasar(e.deltaY > 0 ? -1 : 1)
  }
  useEffect(() => { // React registra la rueda como pasiva: así se evita que se mueva la página
    const c = caja.current!, f = (e: WheelEvent) => pasarRef.current(e)
    c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f)
  }, [])

  const lugar = (e: React.PointerEvent): [number, number] => { const r = caja.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const llevarCruz = (x: number, y: number) => {
    const [h, v] = aVolumen(x, y), c = [...cursor] as P3
    c[P.h] = limitar(Math.floor(h), 0, W - 1); c[P.v] = limitar(Math.floor(v), 0, H - 1); alCursor(c)
  }
  const abajo = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = lugar(e); dedos.current.set(e.pointerId, [x, y])
    if (dedos.current.size === 2) { // pellizco en celular o tablet
      const [a, b] = [...dedos.current.values()]
      setEnCurso(null); gesto.current = { que: 'pellizco', d: Math.hypot(a[0] - b[0], a[1] - b[1]), vista }; return
    }
    const que = e.button === 1 ? 'mover' : e.button === 2 ? 'acercar' : herramienta
    gesto.current = { que, x, y, vista, ventana }
    if (DE_PUNTOS.includes(que)) { if (que === 'arco' && plano !== 'axial') { gesto.current = null; return } alPuntero('abajo', aPaciente(x, y), 14 / escala, pl, plano); return }
    if (que === 'cruz') llevarCruz(x, y)
    if (que === 'medir' || que === 'enderezar') { const a = aVolumen(x, y); setEnCurso({ a, b: a }) }
  }
  const mueve = (e: React.PointerEvent) => {
    const g = gesto.current; if (!g || !dedos.current.has(e.pointerId)) return
    const [x, y] = lugar(e); dedos.current.set(e.pointerId, [x, y])
    if (g.que === 'pellizco') { const [a, b] = [...dedos.current.values()]; if (b) setVista({ ...g.vista, zoom: limitar(g.vista.zoom * Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(20, g.d), 0.5, 12) }); return }
    if (DE_PUNTOS.includes(g.que)) { alPuntero('mueve', aPaciente(x, y), 14 / escala, pl, plano); return }
    const dx = x - g.x, dy = y - g.y
    if (g.que === 'cruz') llevarCruz(x, y)
    else if (g.que === 'mover') setVista({ ...g.vista, dx: g.vista.dx + dx, dy: g.vista.dy + dy })
    else if (g.que === 'acercar') setVista({ ...g.vista, zoom: limitar(g.vista.zoom * Math.exp(-dy / 150), 0.5, 12) })
    else if (g.que === 'contraste') { const r = (vol.rango[1] - vol.rango[0]) / 400; alVentana([g.ventana[0] + dy * r, Math.max(r * 4, g.ventana[1] + dx * r)]) }
    else if (g.que === 'medir' || g.que === 'enderezar') setEnCurso(m => m && { ...m, b: aVolumen(x, y) })
  }
  const suelta = (e: React.PointerEvent) => {
    dedos.current.delete(e.pointerId)
    if (e.type === 'pointerup' && DE_PUNTOS.includes(gesto.current?.que)) { const [x, y] = lugar(e); alPuntero('arriba', aPaciente(x, y), 14 / escala, pl, plano) }
    if (gesto.current?.que === 'medir' && enCurso && e.type === 'pointerup') {
      const mm = largo(enCurso.a, enCurso.b, mh, mv)
      if (mm * escala > 6) alMedir({ plano, corte, ...enCurso, mm })
    }
    if (gesto.current?.que === 'enderezar' && enCurso && e.type === 'pointerup') {
      const dh = (enCurso.b[0] - enCurso.a[0]) * mh, dv = (enCurso.b[1] - enCurso.a[1]) * mv
      if (Math.hypot(dh, dv) * escala > 25) alNivelar(P.h, P.v, dh, dv)
    }
    setEnCurso(null); gesto.current = null
  }

  const boton = 'grid h-9 w-9 place-items-center rounded-lg text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'
  const letra = 'pointer-events-none absolute text-xs font-bold text-white/80 [text-shadow:0_1px_3px_#000]'
  return (
    <div ref={caja} data-plano={plano} data-captura={`${P.nombre} · corte ${corte + 1}`} data-bordes={vol.conLados ? P.bordes.join() : ''} onPointerDown={abajo} onPointerMove={mueve} onPointerUp={suelta} onPointerCancel={suelta} onContextMenu={e => e.preventDefault()}
      className={`relative h-full min-h-0 w-full touch-none select-none overflow-hidden bg-black ${{ cruz: 'cursor-crosshair', medir: 'cursor-crosshair', enderezar: 'cursor-crosshair', angulo: 'cursor-crosshair', nota: 'cursor-crosshair', nervio: 'cursor-crosshair', implante: 'cursor-crosshair', arco: plano === 'axial' ? 'cursor-crosshair' : 'cursor-not-allowed', mover: 'cursor-move', acercar: 'cursor-zoom-in', contraste: 'cursor-ns-resize' }[herramienta]}`}>
      <canvas ref={lienzo} className="absolute inset-0 h-full w-full" aria-label={`Corte ${P.nombre} ${corte + 1} de ${N}`} />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 bg-gradient-to-b from-black/80 to-transparent py-1 pl-3 pr-1 text-white">
        <span className="h-4 w-1 rounded-full" style={{ background: P.color }} />
        <b className="ml-1.5 text-sm">{P.nombre}</b>
        <span className="ml-1.5 truncate text-xs text-white/80">{P.ayuda} · Corte {corte + 1} de {N}</span>
        <span className="pointer-events-auto ml-auto flex">
          <button type="button" className={boton} onClick={() => pasar(1)} aria-label={`${P.nombre}: corte siguiente`}><ChevronUp size={18} /></button>
          <button type="button" className={boton} onClick={() => pasar(-1)} aria-label={`${P.nombre}: corte anterior`}><ChevronDown size={18} /></button>
          <button type="button" className={`${boton} hidden md:grid`} onClick={alAgrandar} aria-label={grande ? 'Volver a las 4 vistas' : `Agrandar ${P.nombre}`}>{grande ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        </span>
      </div>
      {vol.conLados && <>
        <span className={`${letra} left-2 top-1/2`}>{P.bordes[0]}</span><span className={`${letra} right-2 top-1/2`}>{P.bordes[1]}</span>
        <span className={`${letra} left-1/2 top-11`}>{P.bordes[2]}</span><span className={`${letra} bottom-2 left-1/2`}>{P.bordes[3]}</span>
      </>}
    </div>
  )
}

const largo = (a: [number, number], b: [number, number], mh: number, mv: number) => Math.hypot((a[0] - b[0]) * mh, (a[1] - b[1]) * mv)
export const textoMm = (mm: number) => `${mm.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mm`
