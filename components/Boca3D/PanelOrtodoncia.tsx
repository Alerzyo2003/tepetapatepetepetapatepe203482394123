'use client'
import { useEffect, useState } from 'react'
import { ArrowLeft, Pause, Play } from 'lucide-react'
import { CASOS, ETAPAS, MESES, type CasoOrto } from '@/lib/boca3d/ortodoncia'

export type Orto = { caso: CasoOrto; k: number; brackets: boolean }
export default function PanelOrtodoncia({ orto, cambiar, volver }: { orto: Orto; cambiar: (f: (o: Orto) => Orto) => void; volver: () => void }) {
  const [anda, setAnda] = useState(false), etapa = ETAPAS.findIndex(e => orto.k <= e.hasta), mes = Math.round(orto.k * MESES)
  useEffect(() => { // avanza solo, de principio a fin en 9 segundos
    if (!anda) return
    let vivo = true, antes = performance.now(), id = 0
    const f = (t: number) => { if (!vivo) return; const dt = Math.min(0.1, (t - antes) / 1000); antes = t; cambiar(o => ({ ...o, k: Math.min(1, o.k + dt / 9) })); id = requestAnimationFrame(f) }
    id = requestAnimationFrame(f); return () => { vivo = false; cancelAnimationFrame(id) }
  }, [anda, cambiar])
  useEffect(() => { if (orto.k >= 1) setAnda(false) }, [orto.k])
  return <><div className="min-h-0 flex-1 overflow-y-auto p-4">
    <button type="button" onClick={volver} className="-ml-2 mb-1 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-[#036477] hover:bg-[#E6F6F9]"><ArrowLeft size={16} /> Volver a la boca</button>
    <h3 className="text-lg font-bold text-slate-900">Ortodoncia</h3><p className="text-sm font-medium text-slate-600">{CASOS.find(c => c.id === orto.caso)!.texto}</p>
    <div aria-live="polite" className="my-3 rounded-2xl bg-[#E6F6F9] p-4"><p className="text-lg font-bold text-slate-900">{ETAPAS[etapa].titulo}</p><p className="mt-1 text-base font-medium leading-snug text-slate-700">{ETAPAS[etapa].texto}</p></div>
    <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Cómo parten los dientes">{CASOS.map(c => <button key={c.id} type="button" aria-pressed={orto.caso === c.id} onClick={() => { setAnda(false); cambiar(o => ({ ...o, caso: c.id, k: 0 })) }} className={`min-h-11 rounded-xl border px-2 text-sm font-bold ${orto.caso === c.id ? 'border-[#0596AF] bg-[#E6F6F9] text-[#036477]' : 'border-slate-200 text-slate-700 hover:border-[#0596AF]'}`}>{c.nombre}</button>)}</div>
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-slate-800"><input type="checkbox" checked={orto.brackets} onChange={e => { const x = e.target.checked; cambiar(o => ({ ...o, brackets: x })) }} className="h-5 w-5 accent-[#047C91]" /> Mostrar brackets</label>
    <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Es un ejemplo para explicar. No son los dientes del paciente ni promete un resultado o un plazo: eso lo define el ortodoncista.</p>
  </div>
  <div className="border-t border-slate-200 p-4"><div className="flex items-center justify-between text-sm font-bold text-slate-800"><span>Mes {mes} de {MESES}</span><span className="font-medium text-slate-600">ejemplo</span></div>
    <div className="mt-1 flex items-center gap-3"><button type="button" onClick={() => { if (orto.k >= 1) cambiar(o => ({ ...o, k: 0 })); setAnda(x => !x) }} aria-label={anda ? 'Pausar' : 'Reproducir'} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#047C91] text-white hover:bg-[#036477]">{anda ? <Pause size={20} /> : <Play size={20} />}</button>
      <input type="range" min={0} max={100} value={Math.round(orto.k * 100)} onChange={e => { const k = Number(e.target.value) / 100; setAnda(false); cambiar(o => ({ ...o, k })) }} aria-label="Avance del tratamiento" aria-valuetext={`Mes ${mes}, ${ETAPAS[etapa].titulo}`} className="h-11 w-full accent-[#047C91]" /></div></div></>
}
