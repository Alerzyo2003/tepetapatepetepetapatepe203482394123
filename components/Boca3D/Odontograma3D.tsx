'use client'
// Odontograma en 3D: muestra la boca del paciente y explica procedimientos paso a paso. Es un modelo general, no la anatomía real.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, Loader2, Play, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Capas, EscenaBoca, VistaBoca } from '@/lib/boca3d/escena'
import { CARA, COLOR, NOMBRE, type BocaPaciente, type Condicion, type Marca } from '@/lib/boca3d/estado'
import { punto as pieza } from '@/lib/prestaciones/agregar'
import { LogosPieza, LogoLista } from '@/components/DienteDibujo'
import PanelAgregar, { type Agregar } from './PanelAgregar'
import PanelEncias from './PanelEncias'
import PanelOrtodoncia, { type Orto } from './PanelOrtodoncia'
import PanelEscaneo, { type Escaneo } from './PanelEscaneo'
import type { EscenaReal, Piezas } from '@/lib/boca3d/real'
import { colorSaco, conProblema, peorSaco, recesion, type Perio } from '@/lib/boca3d/encias'
import { PROCEDIMIENTOS, dondeMostrar, type Procedimiento } from '@/lib/boca3d/procedimientos'

const VISTAS: [VistaBoca, string][] = [['frente', 'Frente'], ['derecha', 'Derecha'], ['izquierda', 'Izquierda'], ['superior', 'Superior'], ['inferior', 'Inferior']]
const CONDICIONES: Condicion[] = ['lesion', 'pendiente', 'realizado', 'previo']
const arriba = (d: number) => [1, 2, 5, 6].includes(Math.floor(d / 10))
const Logo = ({ m }: { m: Marca }) => <LogoLista nombre={m.nombre} icono={m.icono} color={COLOR[m.condicion]} />

// Mueve lo justo los logos que se tapan entre sí
function separar(l: { x: number; y: number; w: number; h: number }[]) {
  for (let v = 0; v < 12; v++) { let toca = false
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j], sx = (a.w + b.w) / 2 + 2 - Math.abs(a.x - b.x), sy = (a.h + b.h) / 2 + 2 - Math.abs(a.y - b.y); if (sx <= 0 || sy <= 0) continue
      toca = true; if (sx < sy) { const k = (a.x <= b.x ? sx : -sx) / 2; a.x -= k; b.x += k } else { const k = (a.y <= b.y ? sy : -sy) / 2; a.y -= k; b.y += k } }
    if (!toca) break }
}

type Pestana = 'boca' | 'agregar' | 'encias' | 'procedimientos' | 'escaneo'
export default function Odontograma3D({ paciente, boca, temporal, onCerrar, agregar, alAbrirAgregar, inicial = 'boca', perio, pacienteId }: { pacienteId?: string; perio?: Perio; agregar?: Agregar; alAbrirAgregar?: () => void; inicial?: Pestana; paciente?: string; boca: BocaPaciente; temporal: boolean; onCerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null), raiz = useRef<HTMLDivElement>(null), escena = useRef<EscenaBoca | null>(null), chapas = useRef(new Map<number, HTMLButtonElement>())
  const [armado, setArmado] = useState(0), listo = armado > 0, [falla, setFalla] = useState(''), [intento, setIntento] = useState(0), [ninos, setNinos] = useState(temporal), [vista, setVista] = useState<VistaBoca | null>('frente'), [capas, setCapas] = useState<Capas>({ encia: true, hueso: true, transparente: false, abierta: true }), [numeros, setNumeros] = useState(false)
  const [pestana, setPestana] = useState<Pestana>(inicial), [elegidas, setElegidas] = useState<number[]>([]), [activo, setActivo] = useState<{ p: Procedimiento; d: number; paso: number } | null>(null), [orto, setOrto] = useState<Orto | null>(null)
  // Para agregar se pueden elegir varios dientes; para mirar, uno
  const elegida = elegidas.length === 1 ? elegidas[0] : null, pestanaRef = useRef(pestana); pestanaRef.current = pestana
  const tocar = useCallback((d: number | null) => setElegidas(l => d === null ? (pestanaRef.current === 'agregar' ? l : []) : l.includes(d) ? l.filter(x => x !== d) : pestanaRef.current === 'agregar' ? [...l, d] : [d]), [])
  useEffect(() => { if (pestana === 'agregar') alAbrirAgregar?.() }, [pestana, alAbrirAgregar])
  // La boca real: el escaneo STL del paciente en vez del modelo general
  const [real, setReal] = useState<Escaneo | null>(null), [piezasReales, setPiezasReales] = useState<Piezas>({}), [ubicando, setUbicando] = useState(false)
  const abrirReal = useCallback((e: Escaneo | null) => { setReal(e); setPiezasReales(e?.piezas || {}); setElegidas([]); setVista('frente'); if (e && Object.keys(e.piezas).length) setPestana(agregarRef.current ? 'agregar' : 'boca'); else if (!e) setPestana('boca') }, []), agregarRef = useRef(!!agregar); agregarRef.current = !!agregar
  const armados = useRef(0)
  const activoRef = useRef<unknown>(null); activoRef.current = activo || orto

  useEffect(() => {
    let vivo = true; setArmado(0); setFalla('')
    const crear = real ? import('@/lib/boca3d/real').then(m => m.EscenaReal.crear(caja.current!, real.mallas) as unknown as Promise<EscenaBoca>) : import('@/lib/boca3d/escena').then(m => m.EscenaBoca.crear(caja.current!, ninos))
    crear.then(e => {
      if (!vivo) { e.soltar(); return }
      escena.current = e; if (process.env.NODE_ENV !== 'production') (window as any).__boca = e; e.alTocar = d => { if (!activoRef.current) tocar(d) }
      e.alEtiquetas = l => { const hay = new Set<number>(), vistas: { b: HTMLButtonElement; x: number; y: number; w: number; h: number }[] = []; for (const q of l) { hay.add(q.d); const b = chapas.current.get(q.d); if (!b) continue; b.style.opacity = q.atras ? '0' : '1'; b.style.pointerEvents = q.atras ? 'none' : 'auto'; if (q.atras) continue; const w = b.offsetWidth, h = b.offsetHeight; vistas.push({ b, w, h, x: q.x, y: q.y + (h > 30 ? (arriba(q.d) ? -h / 2 : h / 2) : 0) }) }
        // Que no queden detrás de los botones de arriba ni fuera de la pantalla
        const W = caja.current?.clientWidth || 0, H = caja.current?.clientHeight || 0, dentro = vistas.filter(v => v.x > 0 && v.x < W && v.y > 0 && v.y < H), acotar = () => { for (const v of dentro) { v.x = Math.min(W - v.w / 2 - 4, Math.max(v.w / 2 + 4, v.x)); v.y = Math.min(H - v.h / 2 - 4, Math.max(v.h / 2 + 62, v.y)) } }
        acotar(); separar(vistas); acotar(); for (const { b, x, y } of vistas) b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; for (const [d, b] of chapas.current) if (!hay.has(d)) { b.style.opacity = '0'; b.style.pointerEvents = 'none' } }
      setArmado(++armados.current) // un número distinto por modelo: al cambiar de dentición el nuevo siempre recibe los datos del paciente
    }).catch(e => { console.warn(e); if (vivo) setFalla(/webgl|context/i.test(String(e?.message)) ? 'Este equipo no puede mostrar el modelo 3D.' : 'No se pudo cargar el modelo 3D. Revisa el internet e intenta de nuevo.') })
    return () => { vivo = false; escena.current?.soltar(); escena.current = null }
  }, [ninos, intento, tocar, real])
  const escenaReal = real && listo && escena.current && 'ubicar' in escena.current ? escena.current as unknown as EscenaReal : null // al cambiar, por un momento todavía está la anterior
  useEffect(() => { escenaReal?.ponerPiezas(piezasReales) }, [armado, escenaReal, piezasReales])
  useEffect(() => { if (escena.current) { escena.current.conEtiqueta = d => chapas.current.has(d); escena.current.refrescar() } })
  useEffect(() => { raiz.current?.focus(); const a = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = a } }, [])
  useEffect(() => { if (listo) escena.current?.ponerBoca(boca) }, [armado, boca])
  useEffect(() => { if (listo) escena.current?.capasA(capas) }, [armado, capas])
  useEffect(() => { if (listo && !activo) escena.current?.elegir(elegidas) }, [armado, elegidas, activo])
  const habia = useRef(false)
  useEffect(() => { if (!listo) return; if (activo) { habia.current = true; escena.current?.paso(activo.p, activo.d, activo.paso) } else if (habia.current) { habia.current = false; escena.current?.salir(); setVista('frente') } }, [armado, activo])
  const habiaOrto = useRef(false)
  useEffect(() => { if (!listo) return; if (orto) { habiaOrto.current = true; escena.current?.ortodoncia(orto) } else if (habiaOrto.current) { habiaOrto.current = false; escena.current?.ortodoncia(null); setVista('frente') } }, [armado, orto])
  const cambiarOrto = useCallback((f: (o: Orto) => Orto) => setOrto(o => o && f(o)), [])
  // Encías: solo en su pestaña y si no se está explicando otra cosa
  const enEncias = !!perio && pestana === 'encias' && !activo && !orto
  useEffect(() => { if (listo) escena.current?.ponerPerio(enEncias ? perio! : null) }, [armado, enEncias, perio])
  const mover = useCallback((k: number) => setActivo(a => a && { ...a, paso: Math.max(0, Math.min(a.p.pasos.length - 1, a.paso + k)) }), [])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (activoRef.current) { setActivo(null); setOrto(null) } else onCerrar() } else if (e.key === 'ArrowRight') mover(1); else if (e.key === 'ArrowLeft') mover(-1) }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f)
  }, [onCerrar, mover])

  const piezas = useMemo(() => Object.entries(boca).filter(([d]) => Number(d) > 10 && Number(d) > 50 === ninos).map(([d, l]) => [d, l.filter(m => !m.zona)] as const).filter(([, l]) => l.length).sort((a, b) => Number(a[0]) - Number(b[0])), [boca, ninos])
  // Lo que va en una zona o en toda la boca se muestra una sola vez
  const zonas = useMemo(() => { const v = new Map<string, Marca>(); for (const [d, l] of Object.entries(boca)) if (Number(d) === 0) l.forEach((m, i) => v.set(`g${i}`, m)); else if (Number(d) > 50 === ninos) for (const m of l) if (m.zona) v.set(`${m.zona}|${m.nombre}|${m.condicion}`, m); return [...v.entries()] }, [boca, ninos])
  const cuenta = useMemo(() => Object.fromEntries(CONDICIONES.map(c => [c, piezas.reduce((s, [, l]) => s + l.filter(m => m.condicion === c).length, 0) + zonas.filter(([, m]) => m.condicion === c).length])), [piezas, zonas])
  const todas = useMemo(() => (ninos ? [5, 6, 7, 8] : [1, 2, 3, 4]).flatMap(q => Array.from({ length: ninos ? 5 : 8 }, (_, i) => q * 10 + i + 1)), [ninos])
  const peor = (d: number) => { const l = (boca[String(d)] || []).filter(m => !m.zona); return CONDICIONES.find(c => l.some(m => m.condicion === c)) }
  const lista = piezas.filter(([d]) => !elegida || Number(d) === elegida)
  const verEncia = (d: number | null) => { const n = d === null || elegidas.includes(d) ? null : d; setElegidas(n ? [n] : []); const s = n ? perio?.[String(n)]?.sitios : null, hondo = (c: 'V' | 'L') => Math.max(0, ...(s || []).filter(x => x.cara === c).map(x => (x.saco || 0) - x.margen)); escena.current?.irA(n, hondo('L') > hondo('V') + 1); setVista(null) }
  const boton = (si: boolean) => `min-h-10 shrink-0 rounded-xl border px-3 text-sm font-bold ${si ? 'border-[#0596AF] bg-[#E6F6F9] text-[#036477]' : 'border-slate-200 bg-white text-slate-700 hover:border-[#0596AF]'}`

  return createPortal(
    <div ref={raiz} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Odontograma 3D" className="fixed inset-0 z-[100000] flex flex-col bg-white text-left outline-none">
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-2">
        <div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold text-slate-800">{perio ? 'Periodontograma 3D' : real ? 'Boca del paciente' : 'Odontograma 3D'}{paciente ? ` · ${paciente}` : ''}</h2><p className="hidden text-xs font-medium text-slate-600 sm:block">{real ? 'Escaneo real del paciente. Las marcas son de referencia.' : 'Modelo para explicar. No es la forma real de los dientes del paciente.'}</p></div>
        {!activo && !orto && !perio && !real && <div className="flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Dentición">{([[false, 'Permanente'], [true, 'Temporal']] as const).map(([t, n]) => <button key={n} type="button" aria-pressed={ninos === t} onClick={() => { setElegidas([]); setVista('frente'); setNinos(t) }} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${ninos === t ? 'bg-white text-[#036477] shadow-sm' : 'text-slate-600'}`}>{n}</button>)}</div>}
        <button type="button" onClick={onCerrar} aria-label="Cerrar odontograma 3D" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"><X size={20} /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#ffffff,#dbe9ee)]">
          <div ref={caja} data-boca className="absolute inset-0 cursor-grab active:cursor-grabbing" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {!activo && !orto && listo && todas.map(d => { if (enEncias) { const x = perio![String(d)], mm = peorSaco(x); if (!(x && conProblema(x)) && !numeros && !elegidas.includes(d)) return null; return <button key={d} type="button" ref={e => { if (e) chapas.current.set(d, e); else chapas.current.delete(d) }} onClick={() => verEncia(d)} aria-label={`Pieza ${pieza(d)}`} style={{ opacity: 0 }} className={`absolute left-0 top-0 rounded-xl border bg-white px-1.5 py-0.5 text-center text-xs font-bold leading-tight text-slate-800 shadow-sm ${elegidas.includes(d) ? 'border-[#0596AF] ring-2 ring-[#0596AF]/40' : 'border-slate-200'}`}>{pieza(d)}{mm >= 4 ? <span className="block" style={{ color: colorSaco(mm) }}>{mm} mm</span> : recesion(x) > 0 && <span className="block text-slate-600">bajó {recesion(x)}</span>}</button> }
              const c = peor(d), marcas = (boca[String(d)] || []).filter(m => !m.zona); if (real && !piezasReales[String(d)]) return null; if (!c && !numeros && !ubicando && !(real && pestana === 'escaneo') && !elegidas.includes(d)) return null; return (
              <button key={d} type="button" ref={e => { if (e) chapas.current.set(d, e); else chapas.current.delete(d) }} onClick={() => tocar(d)} aria-label={`Pieza ${pieza(d)}`} title={marcas.map(m => m.nombre).join(', ') || undefined} style={{ opacity: 0 }} className={`absolute left-0 top-0 flex flex-col items-center border bg-white ${c ? 'gap-0.5 rounded-xl px-1.5 pb-0.5 pt-1' : 'rounded-full px-2 py-0.5'} text-xs font-bold text-slate-800 shadow-sm ${elegidas.includes(d) ? 'border-[#0596AF] ring-2 ring-[#0596AF]/40' : 'border-slate-200'}`}>{c && <LogosPieza id={d} elementos={marcas.map(m => ({ nombre: m.nombre, icono: m.icono, color: COLOR[m.condicion] }))} />}{pieza(d)}</button>) })}
          </div>
          {!activo && !orto && <div className="absolute inset-x-0 top-0 flex gap-2 overflow-x-auto p-3 lg:flex-wrap">
            {VISTAS.map(([v, n]) => <button key={v} type="button" aria-pressed={vista === v} onClick={() => { setVista(v); escena.current?.mirar(v) }} className={boton(vista === v)}>{n}</button>)}
            <span className="w-px shrink-0 bg-slate-300 lg:hidden" />
            {!real && ([['abierta', 'Boca abierta'], ['encia', 'Encía'], ['hueso', 'Hueso'], ['transparente', 'Ver raíces']] as [keyof Capas, string][]).map(([k, n]) => <button key={k} type="button" aria-pressed={capas[k]} onClick={() => setCapas(c => ({ ...c, [k]: !c[k] }))} className={boton(capas[k])}>{n}</button>)}
            <button type="button" aria-pressed={numeros} onClick={() => setNumeros(x => !x)} className={boton(numeros)}>Números</button></div>}
          {!activo && !orto && listo && zonas.length > 0 && <ul aria-label="Tratamientos de una zona o de toda la boca" className="pointer-events-none absolute bottom-3 left-3 right-28 flex flex-wrap gap-1.5">{zonas.slice(0, 4).map(([k, m]) => <li key={k} className="flex min-w-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 text-xs font-bold text-slate-800 shadow-sm"><Logo m={m} /><span className="min-w-0"><span className="block truncate">{m.zona || 'General'}</span><span className="hidden max-w-40 truncate font-medium text-slate-600 sm:block">{m.nombre}</span></span></li>)}{zonas.length > 4 && <li className="rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-slate-700 shadow-sm">+{zonas.length - 4}</li>}</ul>}
          <div className="absolute bottom-3 right-3 flex gap-2">{([[ZoomOut, 'Alejar', 0.8], [ZoomIn, 'Acercar', 1.25]] as const).map(([I, n, k]) => <button key={n} type="button" aria-label={n} title={n} onClick={() => escena.current?.zoom(k)} className="grid h-11 w-11 place-items-center rounded-xl bg-white text-slate-700 shadow-sm hover:text-[#036477]"><I size={18} /></button>)}</div>
          {!listo && <div className="absolute inset-0 grid place-items-center p-8 text-center">{falla ? <div role="alert"><p className="text-sm font-semibold text-slate-700">{falla}</p><button type="button" onClick={() => setIntento(n => n + 1)} className="mt-3 min-h-11 rounded-xl bg-[#047C91] px-5 text-sm font-bold text-white">Reintentar</button></div> : <p role="status" className="flex items-center gap-2 text-sm font-bold text-slate-700"><Loader2 className="animate-spin text-[#0596AF]" /> Cargando el modelo</p>}</div>}
        </div>

        <aside className="flex h-[46%] shrink-0 flex-col border-t border-slate-200 bg-white lg:h-auto lg:w-96 lg:border-l lg:border-t-0">
          {orto ? <PanelOrtodoncia orto={orto} cambiar={cambiarOrto} volver={() => setOrto(null)} /> : activo ? <>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <button type="button" onClick={() => setActivo(null)} className="-ml-2 mb-1 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-[#036477] hover:bg-[#E6F6F9]"><ArrowLeft size={16} /> Volver a la boca</button>
              <h3 className="text-lg font-bold text-slate-900">{activo.p.nombre}</h3>{!activo.p.sinPieza && <p className="text-sm font-semibold text-slate-600">Pieza {pieza(activo.d)}</p>}
              <div aria-live="polite" className="my-4 rounded-2xl bg-[#E6F6F9] p-4"><p className="text-xs font-bold text-[#036477]">Paso {activo.paso + 1} de {activo.p.pasos.length}</p><p className="mt-1 text-lg font-bold text-slate-900">{activo.p.pasos[activo.paso].titulo}</p><p className="mt-1 text-base font-medium leading-snug text-slate-700">{activo.p.pasos[activo.paso].texto}</p><button type="button" onClick={() => escena.current?.repetir()} className="-mb-2 -ml-2 mt-1 flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-[#036477] hover:bg-white/70"><RotateCcw size={16} /> Repetir animación</button></div>
              <ol>{activo.p.pasos.map((x, i) => <li key={x.titulo}><button type="button" aria-current={i === activo.paso ? 'step' : undefined} onClick={() => setActivo(a => a && { ...a, paso: i })} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left text-sm font-bold hover:bg-slate-50 ${i > activo.paso ? 'text-slate-500' : 'text-slate-800'}`}><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${i <= activo.paso ? 'bg-[#047C91] text-white' : 'bg-slate-200 text-slate-600'}`}>{i < activo.paso ? <Check size={13} strokeWidth={3} /> : i + 1}</span>{x.titulo}</button></li>)}</ol>
            </div>
            <div className="flex gap-2 border-t border-slate-200 p-3"><button type="button" disabled={activo.paso === 0} onClick={() => mover(-1)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 disabled:opacity-40"><ArrowLeft size={16} /> Anterior</button>
              {activo.paso < activo.p.pasos.length - 1 ? <button type="button" onClick={() => mover(1)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#047C91] text-sm font-bold text-white hover:bg-[#036477]">Siguiente <ArrowRight size={16} /></button> : <button type="button" onClick={() => setActivo(null)} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#047C91] text-sm font-bold text-white hover:bg-[#036477]">Terminar</button>}</div>
          </> : <>
            <div role="tablist" className="flex border-b border-slate-200">{([perio ? ['encias', 'Encías'] as const : ['boca', 'Boca'] as const, ...(agregar ? [['agregar', 'Agregar'] as const] : []), ['procedimientos', 'Procedimientos'], ...(pacienteId && !ninos ? [['escaneo', 'Escaneo'] as const] : [])] as const).map(([k, n]) => <button key={k} role="tab" type="button" aria-selected={pestana === k} onClick={() => { setPestana(k); if (k !== 'agregar') setElegidas(l => l.slice(-1)) }} className={`min-h-12 flex-1 border-b-2 text-sm font-bold ${pestana === k ? 'border-[#0596AF] text-[#036477]' : 'border-transparent text-slate-600'}`}>{n}</button>)}</div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {pestana !== 'agregar' && !enEncias && elegida && <p className="mb-3 flex items-center justify-between rounded-xl bg-[#E6F6F9] py-1 pl-3 text-sm font-bold text-[#036477]">Pieza {pieza(elegida)} elegida<button type="button" onClick={() => setElegidas([])} className="min-h-10 px-3 underline">Quitar</button></p>}
              {pestana === 'escaneo' && pacienteId ? <PanelEscaneo pacienteId={pacienteId} abierto={real} abrir={abrirReal} piezas={piezasReales} ponerPiezas={setPiezasReales} escena={escenaReal} alUbicar={setUbicando} />
                : real && pestana === 'procedimientos' ? <div className="rounded-2xl border border-slate-200 p-4"><p className="text-sm font-medium text-slate-700">Los procedimientos se explican en el modelo general.</p><button type="button" onClick={() => { abrirReal(null); setPestana('procedimientos') }} className="mt-3 min-h-11 w-full rounded-xl bg-[#047C91] text-sm font-bold text-white">Ir al modelo general</button></div>
                : enEncias ? <PanelEncias perio={perio!} elegida={elegida} alElegir={verEncia} dentro={capas.transparente} alDentro={x => setCapas(c => ({ ...c, transparente: x }))} /> : pestana === 'agregar' && agregar ? <PanelAgregar a={agregar} elegidas={elegidas} alElegidas={setElegidas} /> : pestana === 'boca' ? <>
                <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1">{CONDICIONES.map(c => <li key={c} className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[c] }} />{NOMBRE[c]}: {cuenta[c]}</li>)}</ul>
                {!elegida && zonas.length > 0 && <ul className="mb-2 space-y-2">{zonas.map(([k, m]) => <li key={k} className="rounded-2xl border border-slate-200 p-3"><b className="text-sm text-slate-900">{m.zona || 'General'}</b><span className="mt-1.5 flex items-center gap-2 text-sm font-medium text-slate-700"><Logo m={m} /><span className="min-w-0 break-words">{m.nombre}<span className="block text-xs text-slate-600">{NOMBRE[m.condicion]}</span></span></span></li>)}</ul>}
                {lista.length === 0 && zonas.length > 0 && !elegida ? null : lista.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm font-medium text-slate-600">{elegida ? 'Esta pieza no tiene nada registrado.' : 'El odontograma no tiene nada registrado en estas piezas.'}</p>
                  : <ul className="space-y-2">{lista.map(([d, l]) => <li key={d}><button type="button" onClick={() => tocar(Number(d))} className={`w-full rounded-2xl border p-3 text-left ${elegida === Number(d) ? 'border-[#0596AF]' : 'border-slate-200 hover:border-[#0596AF]'}`}><b className="text-sm text-slate-900">Pieza {pieza(d)}</b>{l.map((m, i) => <span key={i} className="mt-1.5 flex items-center gap-2 text-sm font-medium text-slate-700"><Logo m={m} /><span className="min-w-0 break-words">{m.nombre}<span className="block text-xs text-slate-600">{NOMBRE[m.condicion]}{m.caras.length ? ` · cara ${m.caras.map(c => CARA[c]).join(', ')}` : ''}</span></span></span>)}</button></li>)}</ul>}
              </> : <>
                <p className="mb-3 text-sm font-medium text-slate-600">Toca un diente en el modelo para elegir dónde mostrarlo.</p>
                <ul className="space-y-2">{!ninos && <li className="rounded-2xl border border-slate-200 p-3"><b className="text-sm text-slate-900">Ortodoncia (brackets)</b><p className="mt-0.5 text-sm font-medium text-slate-600">Mira mes a mes cómo se ordenan los dientes.</p><button type="button" disabled={!listo} onClick={() => { setElegidas([]); setOrto({ caso: 'apinados', k: 0, brackets: true }) }} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl bg-[#E6F6F9] px-4 text-sm font-bold text-[#036477] hover:bg-[#d3eff4] disabled:opacity-50"><Play size={15} /> Ver simulación</button></li>}{PROCEDIMIENTOS.map(p => { const d = dondeMostrar(p, boca, elegida, ninos); return <li key={p.id} className="rounded-2xl border border-slate-200 p-3"><b className="text-sm text-slate-900">{p.nombre}</b><p className="mt-0.5 text-sm font-medium text-slate-600">{p.resumen}</p>
                  {d ? <button type="button" disabled={!listo} onClick={() => setActivo({ p, d, paso: 0 })} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl bg-[#E6F6F9] px-4 text-sm font-bold text-[#036477] hover:bg-[#d3eff4] disabled:opacity-50"><Play size={15} /> {p.sinPieza ? 'Ver paso a paso' : `Ver en pieza ${pieza(d)}`}</button> : <p className="mt-2 text-xs font-semibold text-slate-600">No se muestra en dientes temporales.</p>}</li> })}</ul></>}
              <p className="mt-5 border-t border-slate-200 pt-3 text-xs font-medium text-slate-600">Modelos 3D adaptados: <a className="underline" href="https://github.com/ClassPick-AI/dental-anatomy-models" target="_blank" rel="noreferrer">ClassPick</a> y <a className="underline" href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">BodyParts3D, © DBCLS</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
            </div></>}
        </aside>
      </div>
    </div>, document.body)
}
