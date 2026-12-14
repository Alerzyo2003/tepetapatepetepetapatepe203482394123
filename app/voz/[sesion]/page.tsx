'use client'
// PRUEBA: el celular como micrófono de un presupuesto abierto en el PC. Se dicta aquí; el PC interpreta y se confirma aquí o allá.
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { Loader2, Mic, MicOff, Send } from 'lucide-react'
import { FilaOrden } from '@/components/Voz/PanelVozPC'
import { useDictado } from '@/components/Voz/comun'

export default function VozCelular() {
  const { sesion } = useParams() as { sesion: string }
  const [info, setInfo] = useState<any>(undefined)
  const [texto, setTexto] = useState('')
  const [ordenes, setOrdenes] = useState<any[]>([])

  useEffect(() => {
    supabase.from('voz_sesiones').select('id, expira_en, pacientes(nombre, apellido)').eq('id', sesion).maybeSingle()
      .then(({ data }) => setInfo(data && new Date(data.expira_en) > new Date() ? data : null))
    supabase.from('voz_ordenes').select('*').eq('sesion_id', sesion).order('creado_en', { ascending: false }).limit(8)
      .then(({ data }) => setOrdenes(data || []))
    const canal = supabase.channel(`voz-cel-${sesion}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'voz_ordenes', filter: `sesion_id=eq.${sesion}` },
        (p: any) => { if (p.new?.id) setOrdenes(prev => [p.new, ...prev.filter(x => x.id !== p.new.id)].slice(0, 8)) })
      .subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [sesion])

  const enviar = async (t: string) => {
    const limpio = t.trim()
    if (!limpio) return
    setTexto('')
    await supabase.from('voz_ordenes').insert({ sesion_id: sesion, texto: limpio })
  }
  const dictado = useDictado(setTexto, enviar)
  const cambiar = (id: string, estado: 'confirmada' | 'descartada') =>
    supabase.from('voz_ordenes').update({ estado }).eq('id', id).eq('estado', 'propuesta').then()

  if (info === null) return <div className="p-8 text-center text-sm font-bold text-slate-500">Esta conexión venció o no es tuya. <Link href="/voz" className="underline">Ver mis presupuestos abiertos</Link></div>
  if (info === undefined) return <div className="p-8 flex justify-center"><Loader2 className="animate-spin text-slate-400" /></div>
  const pac = Array.isArray(info.pacientes) ? info.pacientes[0] : info.pacientes

  return (
    <div className="max-w-md mx-auto p-5 space-y-4">
      <div className="text-center">
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Dictado al presupuesto · prueba</p>
        <p className="text-sm font-black text-slate-800">{pac ? `${pac.nombre} ${pac.apellido}` : ''}</p>
      </div>
      <button onClick={dictado.alternar} disabled={!dictado.soportado}
        className={`w-full aspect-square max-w-[220px] mx-auto rounded-full flex flex-col items-center justify-center gap-2 shadow-xl transition-all ${dictado.escuchando ? 'bg-rose-600 scale-105' : 'bg-[#0A111F]'} text-white disabled:opacity-40`}>
        {dictado.escuchando ? <MicOff size={52} /> : <Mic size={52} />}
        <span className="text-[11px] font-black uppercase tracking-widest px-4 text-center">{dictado.escuchando ? 'Escuchando… toca para terminar' : 'Toca y habla'}</span>
      </button>
      {!dictado.soportado && <p className="text-xs text-center text-slate-500">Este navegador no transcribe voz. Usa el micrófono del teclado en la caja de abajo.</p>}
      <form onSubmit={e => { e.preventDefault(); enviar(texto) }} className="flex gap-2">
        <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej: exodoncia compleja pieza 51"
          className="flex-1 px-4 py-3 rounded-xl border border-slate-200 text-sm font-semibold outline-none focus:border-[#C9A24B]" />
        <button className="px-4 rounded-xl bg-[#C9A24B] text-[#0A111F]"><Send size={18} /></button>
      </form>
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {ordenes.length === 0 && <p className="p-4 text-xs text-slate-400">Ej: “endodoncia premolar fonasa en la 23 24 25 y preexistencia de caries en la 33 34”.</p>}
        {ordenes.map(o => <FilaOrden key={o.id} o={o} cambiar={cambiar} />)}
      </div>
    </div>
  )
}
