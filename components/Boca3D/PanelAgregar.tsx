'use client'
// Agregar prestaciones o marcar hallazgos sobre los dientes elegidos en el modelo 3D
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Loader2, Plus, Search } from 'lucide-react'
import { LogoLista } from '@/components/DienteDibujo'
import { ZONAS, punto, type Donde } from '@/lib/prestaciones/agregar'

export type Agregar = {
  catalogo: Record<string, any[]> | null // null: cargando
  profesionales: { user_id: string; nombre: string; apellido: string }[]; profesional: string; alProfesional: (id: string) => void
  secciones: string[]; seccion: string; alSeccion: (s: string) => void
  planes?: { id: string; nombre: string }[]; plan?: string; alPlan?: (id: string) => void; crearPlan?: string // desde la ficha hay que decir en qué plan va
  verPrecios?: boolean; lesiones: string[]; previos: string[]
  agregar: (prestacion: any, donde: Donde) => Promise<boolean>; marcar: (tipo: string, dientes: number[], caras: string[]) => Promise<boolean>
}
const CARAS: [string, string][] = [['O', 'Oclusal o borde'], ['V', 'Vestibular'], ['L', 'Lingual o palatina'], ['M', 'Mesial'], ['D', 'Distal']]
const pesos = (n: unknown) => `$${Number(n || 0).toLocaleString('es-CL')}`
const simple = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function PanelAgregar({ a, elegidas, alElegidas }: { a: Agregar; elegidas: number[]; alElegidas: (d: number[]) => void }) {
  const [que, setQue] = useState<'prestacion' | 'lesion' | 'previo'>('prestacion'), [zona, setZona] = useState(''), [caras, setCaras] = useState<string[]>([]), [busca, setBusca] = useState(''), [abierta, setAbierta] = useState(''), [elegida, setElegida] = useState<any>(null), [ocupado, setOcupado] = useState(false)
  const general = zona === 'general', enZona = !!zona && !general, conPiezas = !zona, listas = [...elegidas].sort((x, y) => x - y)
  const lugar = enZona ? zona : general ? 'toda la boca (general)' : listas.map(punto).join(', '), falta = conPiezas && !listas.length ? 'Toca en el modelo el diente o los dientes.' : que === 'prestacion' && !a.profesional ? 'Elige el doctor.' : que === 'prestacion' && a.planes && !a.plan ? 'Elige el plan.' : ''
  const grupos = useMemo(() => {
    const b = simple(busca).split(/\s+/).filter(Boolean)
    return Object.keys(a.catalogo || {}).sort((x, y) => x.localeCompare(y)).map(c => [c, b.length ? a.catalogo![c].filter(p => { const t = simple(`${p.display_nombre} ${c}`); return b.every(x => t.includes(x)) }) : a.catalogo![c]] as const).filter(([, l]) => l.length)
  }, [a.catalogo, busca])
  const veces = conPiezas ? listas.length : 1
  const hacer = async (f: () => Promise<boolean>) => { if (ocupado) return; setOcupado(true); try { if (await f()) { setElegida(null); setCaras([]) } } finally { setOcupado(false) } }
  const campo = 'mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-slate-900', etiqueta = 'block min-w-0 text-sm font-semibold text-slate-700'
  const chip = (si: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-bold ${si ? 'border-[#0596AF] bg-[#E6F6F9] text-[#036477]' : 'border-slate-200 bg-white text-slate-700 hover:border-[#0596AF]'}`

  return <div className="space-y-4">
    <div className="flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Qué quieres agregar">{([['prestacion', 'Prestación'], ['lesion', 'Lesión'], ['previo', 'Preexistencia']] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={que === k} onClick={() => { setQue(k); setElegida(null); if (k !== 'prestacion' && zona) setZona('') }} className={`min-h-10 flex-1 rounded-lg px-1 text-sm font-bold ${que === k ? 'bg-white text-[#036477] shadow-sm' : 'text-slate-600'}`}>{n}</button>)}</div>

    {que === 'prestacion' && a.planes && (a.planes.length ? <label className={etiqueta}>Plan de tratamiento<select className={campo} value={a.plan || ''} onChange={e => a.alPlan?.(e.target.value)}><option value="">Elegir plan</option>{a.planes.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
      : <div className="rounded-xl bg-[#FFF4DB] p-3 text-sm font-semibold text-[#6B4500]">Este paciente no tiene un plan de tratamiento abierto. {a.crearPlan && <Link href={a.crearPlan} className="underline">Crear uno en Tratamientos</Link>}</div>)}
    {que === 'prestacion' && <div className="grid grid-cols-2 gap-3"><label className={etiqueta}>Doctor<select className={campo} value={a.profesional} onChange={e => a.alProfesional(e.target.value)}><option value="">Elegir</option>{a.profesionales.map(p => <option key={p.user_id} value={p.user_id}>{p.nombre} {p.apellido}</option>)}</select></label>
      <label className={etiqueta}>Fase<select className={campo} value={a.seccion} onChange={e => a.alSeccion(e.target.value)}>{a.secciones.map(s => <option key={s} value={s}>{s}</option>)}</select></label></div>}

    <div>{que === 'prestacion' && <label className={etiqueta}>Dónde<select className={campo} value={zona} onChange={e => { setZona(e.target.value); setCaras([]) }}><option value="">Dientes elegidos en el modelo</option>{ZONAS.map(z => <option key={z} value={z}>{z}</option>)}<option value="general">Toda la boca (general)</option></select></label>}
      {conPiezas && (listas.length ? <div className="mt-2 flex flex-wrap items-center gap-2">{listas.map(d => <button key={d} type="button" onClick={() => alElegidas(elegidas.filter(x => x !== d))} aria-label={`Quitar pieza ${punto(d)}`} className="flex min-h-10 items-center gap-1.5 rounded-full bg-[#047C91] px-3 text-sm font-bold text-white">{punto(d)} <span aria-hidden>×</span></button>)}{listas.length > 1 && <button type="button" onClick={() => alElegidas([])} className="min-h-10 px-2 text-sm font-bold text-slate-600 underline">Quitar todos</button>}</div>
        : <p className="mt-2 rounded-xl border border-dashed border-slate-300 p-3 text-sm font-medium text-slate-600">Toca en el modelo el diente o los dientes.</p>)}
      {conPiezas && <div className="mt-3"><p className="text-sm font-semibold text-slate-700">Cara</p><div className="mt-1 flex flex-wrap gap-1.5"><button type="button" aria-pressed={!caras.length} onClick={() => setCaras([])} className={chip(!caras.length)}>Completa</button>{CARAS.map(([c, n]) => <button key={c} type="button" title={n} aria-label={n} aria-pressed={caras.includes(c)} onClick={() => setCaras(l => l.includes(c) ? l.filter(x => x !== c) : [...l, c])} className={`${chip(caras.includes(c))} min-w-11`}>{c}</button>)}</div></div>}</div>

    {que !== 'prestacion' ? <div><div className="grid grid-cols-2 gap-2">{(que === 'lesion' ? a.lesiones : a.previos).map(t => <button key={t} type="button" disabled={!!falta || ocupado} onClick={() => hacer(() => a.marcar(t, listas, caras))} className={`${chip(false)} flex items-center gap-2 text-left disabled:opacity-50`}><LogoLista nombre={t} color={que === 'lesion' ? '#0f172a' : '#2563eb'} /><span className="min-w-0 break-words">{t}</span></button>)}</div>
      <button type="button" disabled={!!falta || ocupado} onClick={() => { if (window.confirm(`¿Borrar las lesiones y preexistencias de ${lugar}? Los tratamientos no se tocan.`)) hacer(() => a.marcar('Sano', listas, [])) }} className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 text-sm font-bold text-slate-700 disabled:opacity-50">Marcar como sano</button></div>
      : <div>
        <label className="relative block"><span className="sr-only">Buscar prestación</span><Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar prestación" className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base font-medium text-slate-900" /></label>
        {!a.catalogo ? <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm font-semibold text-slate-600"><Loader2 size={18} className="animate-spin" /> Cargando prestaciones</p>
          : !grupos.length ? <p className="p-6 text-center text-sm font-medium text-slate-600">No hay prestaciones con ese nombre.</p>
          : <ul className="mt-2 space-y-2">{grupos.map(([c, l]) => { const ver = !!busca.trim() || abierta === c; return <li key={c}><button type="button" aria-expanded={ver} onClick={() => setAbierta(x => x === c ? '' : c)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 text-left text-sm font-bold text-slate-800"><span className="min-w-0 break-words">{c}</span><span className="text-slate-600">{l.length}</span></button>
            {ver && <ul className="mt-1 space-y-1">{l.map(p => <li key={p.id}><button type="button" aria-pressed={elegida?.id === p.id} onClick={() => setElegida(p)} className={`flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 py-2 text-left ${elegida?.id === p.id ? 'border-[#0596AF] bg-[#E6F6F9]' : 'border-slate-200 hover:border-[#0596AF]'}`}><LogoLista nombre={p.display_nombre} icono={p.icono_tipo} color="#dc2626" /><span className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800">{p.display_nombre}</span>{a.verPrecios && <span className="shrink-0 text-sm font-bold text-slate-600">{pesos(p.Precio)}</span>}</button></li>)}</ul>}</li> })}</ul>}
        {elegida && <div className="sticky bottom-0 -mx-4 mt-3 border-t border-slate-200 bg-white p-4"><p className="break-words text-sm font-bold text-slate-900">{elegida.display_nombre}</p>
          <p className="text-sm font-medium text-slate-600">{falta || `${lugar}${caras.length ? ` · cara ${caras.join('')}` : ''}`}{!falta && a.verPrecios && ` · ${veces > 1 ? `${veces} × ${pesos(elegida.Precio)} = ${pesos(veces * Number(elegida.Precio || 0))}` : pesos(elegida.Precio)}`}</p>
          <button type="button" disabled={!!falta || ocupado} onClick={() => hacer(() => a.agregar(elegida, { dientes: conPiezas ? listas : [], cara: conPiezas ? caras.join('') : '', zona: enZona ? zona : '' }))} className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#047C91] font-bold text-white hover:bg-[#036477] disabled:opacity-50">{ocupado ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />} Agregar al plan</button></div>}
      </div>}
  </div>
}
