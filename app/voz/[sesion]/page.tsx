'use client'
// PRUEBA: el celular como micrófono. Dicta una orden; el PC la interpreta y aquí se confirma.
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Check, Loader2, Mic, MicOff, Send } from 'lucide-react'

type Orden = { id: string; texto: string; estado: string; interpretacion: any; mensaje: string | null; creado_en: string }

export default function VozCelular() {
  const { sesion } = useParams() as { sesion: string }
  const [valida, setValida] = useState<boolean | null>(null)
  const [escuchando, setEscuchando] = useState(false)
  const [texto, setTexto] = useState('')
  const [ordenes, setOrdenes] = useState<Orden[]>([])
  const reco = useRef<any>(null)
  const soportaVoz = typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)

  useEffect(() => {
    supabase.from('voz_sesiones').select('id, expira_en').eq('id', sesion).maybeSingle().then(({ data }) => {
      setValida(!!data && new Date(data.expira_en) > new Date())
    })
    supabase.from('voz_ordenes').select('*').eq('sesion_id', sesion).order('creado_en', { ascending: false }).limit(8)
      .then(({ data }) => setOrdenes((data as Orden[]) || []))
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

  const escuchar = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return
    if (escuchando) { reco.current?.stop(); return }
    const r = new SR()
    r.lang = 'es-CL'; r.interimResults = true; r.continuous = false
    let final = ''
    r.onresult = (e: any) => {
      let parcial = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript
        else parcial += e.results[i][0].transcript
      }
      setTexto(final || parcial)
    }
    r.onend = () => { setEscuchando(false); if (final) enviar(final) }
    r.onerror = () => setEscuchando(false)
    reco.current = r
    setEscuchando(true)
    r.start()
  }

  const cambiar = (id: string, estado: 'confirmada' | 'descartada') =>
    supabase.from('voz_ordenes').update({ estado }).eq('id', id).eq('estado', 'propuesta').then()

  if (valida === false) return <div className="p-8 text-center text-sm font-bold text-slate-500">Esta conexión venció o no es tuya. Vuelve a escanear el QR desde el PC.</div>
  if (valida === null) return <div className="p-8 flex justify-center"><Loader2 className="animate-spin text-slate-400" /></div>

  return (
    <div className="max-w-md mx-auto p-5 space-y-5">
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-center">Dictado al presupuesto · prueba</p>
      <button onClick={escuchar} disabled={!soportaVoz}
        className={`w-full aspect-square max-w-[240px] mx-auto rounded-full flex flex-col items-center justify-center gap-2 shadow-xl transition-all ${escuchando ? 'bg-rose-600 scale-105' : 'bg-[#0A111F]'} text-white disabled:opacity-40`}>
        {escuchando ? <MicOff size={56} /> : <Mic size={56} />}
        <span className="text-xs font-black uppercase tracking-widest">{escuchando ? 'Escuchando… toca para terminar' : 'Toca y habla'}</span>
      </button>
      {!soportaVoz && <p className="text-xs text-center text-slate-500">Este navegador no transcribe voz. Usa el micrófono del teclado para dictar en la caja de abajo.</p>}
      <form onSubmit={e => { e.preventDefault(); enviar(texto) }} className="flex gap-2">
        <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej: exodoncia compleja pieza 51"
          className="flex-1 px-4 py-3 rounded-xl border border-slate-200 text-sm font-semibold outline-none focus:border-[#C9A24B]" />
        <button className="px-4 rounded-xl bg-[#C9A24B] text-[#0A111F]"><Send size={18} /></button>
      </form>
      <div className="space-y-2">
        {ordenes.map(o => {
          const it = o.interpretacion
          return (
            <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-3 text-sm">
              <p className="text-[11px] italic text-slate-400">“{o.texto}”</p>
              {it?.prestacion && <p className="font-bold text-slate-800">{it.prestacion}{it.piezas?.length ? ` · pieza ${it.piezas.join(', ')}` : ''}{it.cara ? ` · cara ${it.cara}` : ''}</p>}
              {o.estado === 'nueva' && <p className="text-xs text-slate-400 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> El PC la está interpretando…</p>}
              {o.estado === 'propuesta' && (
                <div className="flex gap-2 mt-2">
                  <button onClick={() => cambiar(o.id, 'confirmada')} className="flex-1 py-2.5 rounded-lg bg-emerald-600 text-white font-black text-xs uppercase flex items-center justify-center gap-1"><Check size={14} /> Agregar</button>
                  <button onClick={() => cambiar(o.id, 'descartada')} className="px-4 py-2.5 rounded-lg border border-slate-200 font-black text-xs uppercase text-slate-500">No</button>
                </div>
              )}
              {o.estado === 'aplicada' && <p className="text-xs font-bold text-emerald-600">✓ Agregada</p>}
              {o.estado === 'descartada' && <p className="text-xs text-slate-400">Descartada</p>}
              {o.estado === 'error' && <p className="text-xs font-semibold text-rose-600">{o.mensaje}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
