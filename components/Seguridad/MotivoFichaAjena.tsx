'use client'
// Un doctor abre la ficha de un paciente que no ha atendido ni tiene agendado: se le pide el motivo, como exige la ley.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2, Scale } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const MOTIVOS = ['Reemplazo a otro doctor', 'Urgencia', 'Me pidieron una segunda opinión', 'Voy a atenderlo ahora', 'Otro']

export default function MotivoFichaAjena({ pacienteId, onAbrir }: { pacienteId: string; onAbrir: (motivo: string) => Promise<string | null> }) {
  const router = useRouter()
  const [nombre, setNombre] = useState('')
  const [motivo, setMotivo] = useState('')
  const [detalle, setDetalle] = useState('')
  const [abriendo, setAbriendo] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('pacientes').select('nombre, apellido').eq('id', pacienteId).maybeSingle()
      .then(({ data }) => setNombre(`${data?.nombre || ''} ${data?.apellido || ''}`.trim()))
  }, [pacienteId])

  const falta = !motivo || (motivo === 'Otro' && detalle.trim().length < 4)

  const abrir = async (e: React.FormEvent) => {
    e.preventDefault()
    if (falta || abriendo) return
    setAbriendo(true)
    setError('')
    const texto = motivo === 'Otro' ? detalle.trim() : [motivo, detalle.trim()].filter(Boolean).join(': ')
    const err = await onAbrir(texto)
    if (err) { setError(err); setAbriendo(false) }
  }

  return (
    <div className="min-h-full w-full flex p-4 pb-24 sm:p-8 bg-[#F4F6F9]">
      <form onSubmit={abrir} className="m-auto w-full max-w-lg bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5 text-left">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 shrink-0 rounded-2xl bg-[#0596AF]/10 text-[#047C91] flex items-center justify-center"><Scale size={22} /></div>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-tight text-[#071B39] leading-tight">¿Por qué necesitas ver esta ficha?</h1>
            {nombre && <p className="mt-1 text-sm font-semibold text-slate-600">{nombre}</p>}
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-600 bg-[#0596AF]/[0.06] border border-[#0596AF]/20 rounded-2xl p-4">
          Este paciente no tiene atenciones ni horas contigo. La <b className="text-[#071B39]">Ley 20.584</b>, de derechos del paciente, permite ver la ficha solo a quienes participan en su atención. Por eso te pedimos el motivo, que queda registrado con tu nombre y la hora.
        </p>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold text-[#071B39] mb-2">Motivo</legend>
          {MOTIVOS.map(m => (
            <label key={m} className={`flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer text-sm font-semibold transition-colors ${motivo === m ? 'border-[#0596AF] bg-[#0596AF]/[0.06] text-[#071B39]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              <input type="radio" name="motivo-ficha" value={m} checked={motivo === m} onChange={() => { setMotivo(m); setError('') }} className="accent-[#0596AF] w-4 h-4" />
              {m}
            </label>
          ))}
        </fieldset>

        {motivo && (
          <div>
            <label htmlFor="detalle-ficha" className="text-sm font-bold text-[#071B39]">{motivo === 'Otro' ? 'Escribe el motivo' : 'Detalle (opcional)'}</label>
            <input id="detalle-ficha" type="text" maxLength={200} autoFocus={motivo === 'Otro'} value={detalle} onChange={e => setDetalle(e.target.value)}
              className="mt-1.5 w-full px-4 py-3 rounded-xl border border-slate-200 text-sm text-slate-800 outline-none focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15" />
          </div>
        )}

        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}

        <div className="flex gap-3">
          <button type="button" onClick={() => router.back()} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-bold hover:bg-slate-200 flex items-center justify-center gap-2"><ArrowLeft size={16} /> Volver</button>
          <button type="submit" disabled={falta || abriendo} className="flex-[2] py-3 rounded-xl bg-[#FCB62C] text-[#071B39] text-sm font-extrabold hover:bg-[#F2A817] disabled:opacity-50 flex items-center justify-center gap-2">
            {abriendo && <Loader2 className="animate-spin" size={16} />} Abrir la ficha
          </button>
        </div>
      </form>
    </div>
  )
}
