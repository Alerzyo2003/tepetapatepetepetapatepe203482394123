'use client'
// PRUEBA: dictar prestaciones desde el celular. El PC muestra un QR, el celular envía lo dictado,
// el PC lo interpreta (gratis si es claro, IA económica si no), y se confirma en el celular o en el PC.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { Check, Loader2, Mic, Smartphone, X } from 'lucide-react'
import { interpretarLocal, type Candidato } from '@/lib/voz/interpretar'
import { interpretarConIA } from '@/app/voz/actions'

type Orden = { id: string; texto: string; estado: string; interpretacion: any; mensaje: string | null; creado_en: string }

export default function PanelVozPC({ presupuestoId, pacienteId, candidatos, aplicar, esConvenio = false }: {
  presupuestoId: string
  pacienteId: string
  esConvenio?: boolean
  candidatos: Candidato[]
  aplicar: (prestacionId: string, piezas: number[], cara: string) => Promise<boolean>
}) {
  const [sesion, setSesion] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [ordenes, setOrdenes] = useState<Orden[]>([])
  const enProceso = useRef(new Set<string>())
  const refCand = useRef(candidatos); refCand.current = candidatos
  const refAplicar = useRef(aplicar); refAplicar.current = aplicar

  const iniciar = async () => {
    const { data, error } = await supabase.from('voz_sesiones').insert({ presupuesto_id: presupuestoId, paciente_id: pacienteId }).select('id').single()
    if (error || !data) return toast.error('No se pudo iniciar', { description: error?.message })
    const url = `${window.location.origin}/voz/${data.id}`
    setQr(await QRCode.toDataURL(url, { margin: 1, width: 220 }))
    setSesion(data.id); setAbierto(true)
  }

  // Interpretar una orden nueva
  const interpretar = async (o: Orden) => {
    if (enProceso.current.has(`i${o.id}`)) return
    enProceso.current.add(`i${o.id}`)
    const { interp, top } = interpretarLocal(o.texto, refCand.current, esConvenio)
    let final = interp
    if (!interp.prestacion_id && top.length) {
      const r = await interpretarConIA(o.texto, top.map(c => ({ id: c.id, nombre: c.nombre })), esConvenio)
      if (r.ok && r.id) {
        const c = top.find(x => x.id === r.id)!
        final = { ...interp, prestacion_id: c.id, prestacion: c.nombre, precio: c.precio ?? null, piezas: interp.piezas.length ? interp.piezas : r.piezas, cara: interp.cara || r.cara, via: 'ia' }
      }
    }
    await supabase.from('voz_ordenes').update(final.prestacion_id
      ? { estado: 'propuesta', interpretacion: final, mensaje: null }
      : { estado: 'error', interpretacion: final, mensaje: 'No encontré esa prestación en el arancel. Repítela con otras palabras.' })
      .eq('id', o.id).eq('estado', 'nueva')
  }

  // Aplicar una orden confirmada (una sola vez)
  const aplicarOrden = async (o: Orden) => {
    if (enProceso.current.has(`a${o.id}`)) return
    enProceso.current.add(`a${o.id}`)
    const { data } = await supabase.from('voz_ordenes').update({ estado: 'aplicando' }).eq('id', o.id).eq('estado', 'confirmada').select('id')
    if (!data?.length) return
    const it = o.interpretacion || {}
    const ok = await refAplicar.current(it.prestacion_id, it.piezas || [], it.cara || '')
    await supabase.from('voz_ordenes').update(ok ? { estado: 'aplicada', mensaje: null } : { estado: 'error', mensaje: 'No se pudo agregar (revisa el doctor responsable y la fase en el panel).' }).eq('id', o.id)
  }

  const procesar = (o: Orden) => {
    setOrdenes(prev => [o, ...prev.filter(x => x.id !== o.id)].slice(0, 8))
    if (o.estado === 'nueva') interpretar(o)
    if (o.estado === 'confirmada') aplicarOrden(o)
  }

  useEffect(() => {
    if (!sesion) return
    const canal = supabase.channel(`voz-${sesion}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'voz_ordenes', filter: `sesion_id=eq.${sesion}` }, (p: any) => { if (p.new?.id) procesar(p.new) })
      .subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [sesion])

  const cambiar = (id: string, estado: 'confirmada' | 'descartada') =>
    supabase.from('voz_ordenes').update({ estado }).eq('id', id).eq('estado', 'propuesta').then()

  const etiqueta = (o: Orden) => {
    const it = o.interpretacion
    if (!it?.prestacion) return o.texto
    return `${it.prestacion}${it.piezas?.length ? ` · pieza${it.piezas.length > 1 ? 's' : ''} ${it.piezas.join(', ')}` : ''}${it.cara ? ` · cara ${it.cara}` : ''}`
  }

  return (
    <>
      <button type="button" onClick={() => (sesion ? setAbierto(v => !v) : iniciar())}
        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 flex items-center gap-1.5" title="Dictar prestaciones desde el celular (prueba)">
        <Smartphone size={14} /> {sesion ? 'Celular conectado' : 'Dictar con celular'}
      </button>

      {abierto && sesion && (
        <div className="fixed bottom-4 right-4 z-[200] w-[340px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-[#0A111F] text-white flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-widest flex items-center gap-2"><Mic size={14} /> Dictado por celular · prueba</p>
            <button onClick={() => setAbierto(false)}><X size={16} /></button>
          </div>
          {qr && ordenes.length === 0 && (
            <div className="p-4 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR para conectar el celular" className="mx-auto w-[180px] h-[180px]" />
              <p className="mt-2 text-xs font-semibold text-slate-600">Escanéalo con el celular (con tu misma cuenta iniciada) y dicta, por ejemplo: <b>“exodoncia compleja pieza 51”</b>.</p>
            </div>
          )}
          <div className="max-h-[320px] overflow-y-auto divide-y divide-slate-100">
            {ordenes.map(o => (
              <div key={o.id} className="px-4 py-3 text-xs">
                <p className="text-[10px] text-slate-400 italic">“{o.texto}”</p>
                <p className="font-bold text-slate-800 mt-0.5">{etiqueta(o)}</p>
                {o.estado === 'nueva' && <p className="text-slate-400 flex items-center gap-1 mt-1"><Loader2 size={12} className="animate-spin" /> Interpretando…</p>}
                {o.estado === 'propuesta' && (
                  <div className="flex gap-2 mt-2">
                    <button onClick={() => cambiar(o.id, 'confirmada')} className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white font-black text-[10px] uppercase flex items-center justify-center gap-1"><Check size={12} /> Agregar</button>
                    <button onClick={() => cambiar(o.id, 'descartada')} className="px-3 py-1.5 rounded-lg border border-slate-200 font-black text-[10px] uppercase text-slate-500">Descartar</button>
                  </div>
                )}
                {(o.estado === 'confirmada' || o.estado === 'aplicando') && <p className="text-slate-400 mt-1">Agregando…</p>}
                {o.estado === 'aplicada' && <p className="text-emerald-600 font-bold mt-1">✓ Agregada al presupuesto</p>}
                {o.estado === 'descartada' && <p className="text-slate-400 mt-1">Descartada</p>}
                {o.estado === 'error' && <p className="text-rose-600 font-semibold mt-1">{o.mensaje}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
