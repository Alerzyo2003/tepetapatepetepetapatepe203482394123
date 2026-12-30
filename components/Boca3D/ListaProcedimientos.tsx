'use client'
// Procedimientos que se pueden explicar en 3D: primero los del plan del paciente y después todos, por grupo
import { useMemo, useState } from 'react'
import { ChevronDown, Play, Search } from 'lucide-react'
import type { BocaPaciente } from '@/lib/boca3d/estado'
import { dondeMostrar, type Procedimiento } from '@/lib/boca3d/procedimientos'
import { GRUPOS, ORTODONCIA, delPlan, idPara, procedimiento, simple } from '@/lib/boca3d/catalogo'

const pieza = (d: number) => `${Math.floor(d / 10)}.${d % 10}`
const BRACKETS = { nombre: 'Ortodoncia (brackets)', resumen: 'Mira mes a mes cómo se ordenan los dientes.' }
export default function ListaProcedimientos({ boca, elegida, ninos, listo, abrir, ortodoncia, abierto, setAbierto }: { abierto: string; setAbierto: (g: string) => void; boca: BocaPaciente; elegida: number | null; ninos: boolean; listo: boolean; abrir: (p: Procedimiento, d: number) => void; ortodoncia: () => void }) {
  const [busca, setBusca] = useState(''), plan = useMemo(() => delPlan(boca), [boca])
  // Se puede buscar por el nombre del procedimiento o por el de la prestación del arancel
  const hallados = useMemo(() => { const b = simple(busca); if (b.length < 2) return null; const l = b.split(' '), directo = b.length > 3 ? idPara(busca) : null, ids = GRUPOS.flatMap(g => g.ids).filter(id => { const p = id === ORTODONCIA ? BRACKETS : procedimiento(id)!, t = simple(`${p.nombre} ${p.resumen}`); return l.every(x => t.includes(x)) }); return [...new Set([...(directo ? [directo] : []), ...ids])] }, [busca])
  const donde = (id: string) => { const p = id === ORTODONCIA ? null : procedimiento(id)!; return p ? dondeMostrar(p, boca, elegida, ninos, m => p.busca(m) || idPara(m.nombre) === id) : ninos ? null : 1 }
  const grupos = GRUPOS.map(g => ({ ...g, ids: g.ids.filter(donde) })).filter(g => g.ids.length), enPlan = plan.filter(donde) // al buscar sí aparecen los que son de la otra dentición
  const fila = (id: string) => {
    const p = id === ORTODONCIA ? null : procedimiento(id)!, x = p || BRACKETS, d = donde(id)
    return <li key={id}><button type="button" disabled={!listo || !d} onClick={() => p ? abrir(p, d!) : ortodoncia()} className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 p-3 text-left hover:border-[#0596AF] disabled:opacity-60 disabled:hover:border-slate-200">
      <span className="min-w-0 flex-1"><b className="block text-sm text-slate-900">{x.nombre}</b><span className="mt-0.5 block text-sm font-medium text-slate-600">{x.resumen}</span>
        {!d ? <span className="mt-1 block text-xs font-semibold text-slate-600">{id === 'mantenedor' ? 'Se muestra en dientes temporales.' : 'No se muestra en dientes temporales.'}</span> : p && !p.sinPieza && <span className="mt-1 block text-xs font-bold text-[#036477]">Se muestra en la pieza {pieza(d)}</span>}</span>
      {!!d && <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#E6F6F9] text-[#036477]"><Play size={16} /></span>}</button></li>
  }
  return <>
    <label className="relative block"><span className="sr-only">Buscar procedimiento o prestación</span><Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar procedimiento o prestación" className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base font-medium text-slate-900 placeholder:text-slate-500" /></label>
    <p className="mb-3 mt-2 text-sm font-medium text-slate-600">Toca un diente en el modelo para elegir dónde mostrarlo.</p>
    {hallados ? hallados.length ? <ul className="space-y-2">{hallados.map(fila)}</ul> : <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm font-medium text-slate-600">No hay un modelo 3D con ese nombre.</p> : <>
      {enPlan.length > 0 && <section className="mb-4"><h4 className="mb-2 text-sm font-bold text-slate-900">En el plan de este paciente</h4><ul className="space-y-2">{enPlan.map(fila)}</ul></section>}
      <ul className="space-y-2">{grupos.map(g => { const si = abierto === g.nombre; return <li key={g.nombre}><button type="button" aria-expanded={si} onClick={() => setAbierto(si ? '' : g.nombre)} className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 text-left text-sm font-bold text-slate-800 hover:bg-slate-200"><span>{g.nombre} <span className="font-medium text-slate-600">({g.ids.length})</span></span><ChevronDown size={18} className={`shrink-0 text-slate-600 transition-transform ${si ? 'rotate-180' : ''}`} /></button>
        {si && <ul className="mb-3 mt-2 space-y-2">{g.ids.map(fila)}</ul>}</li> })}</ul></>}
  </>
}
