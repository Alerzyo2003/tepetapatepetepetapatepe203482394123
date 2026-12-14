'use client'
// PRUEBA: dictar al presupuesto. Se puede dictar aquí mismo (con el micrófono del celular o del PC)
// o desde otro celular conectado (QR o entrando a /voz con la misma cuenta).
// La orden se interpreta gratis contra el arancel; solo lo dudoso va a la IA económica.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { Check, Loader2, Mic, MicOff, QrCode, Send, X } from 'lucide-react'
import { interpretarOrden, type Accion, type Candidato } from '@/lib/voz/interpretar'
import { interpretarConIA } from '@/app/voz/actions'
import { textoAccion, useDictado } from './comun'

type Orden = { id: string; texto: string; estado: string; interpretacion: any; mensaje: string | null; creado_en: string }

export default function PanelVozPC({ presupuestoId, pacienteId, candidatos, plantillas = [], aplicar, esConvenio = false }: {
  presupuestoId: string
  pacienteId: string
  esConvenio?: boolean
  candidatos: Candidato[]
  plantillas?: Candidato[]
  aplicar: (acciones: Accion[]) => Promise<string | null> // null = todo bien; texto = qué falló
}) {
  const [sesion, setSesion] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [verQr, setVerQr] = useState(false)
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [ordenes, setOrdenes] = useState<Orden[]>([])
  const enProceso = useRef(new Set<string>())
  const refCand = useRef(candidatos); refCand.current = candidatos
  const refPlant = useRef(plantillas); refPlant.current = plantillas
  const refAplicar = useRef(aplicar); refAplicar.current = aplicar
  const sesionRef = useRef<string | null>(null)

  const asegurarSesion = async () => {
    if (sesionRef.current) return sesionRef.current
    const { data, error } = await supabase.from('voz_sesiones').insert({ presupuesto_id: presupuestoId, paciente_id: pacienteId }).select('id').single()
    if (error || !data) { toast.error('No se pudo iniciar el dictado', { description: error?.message }); return null }
    sesionRef.current = data.id
    setSesion(data.id)
    setQr(await QRCode.toDataURL(`${window.location.origin}/voz/${data.id}`, { margin: 1, width: 220 }))
    return data.id as string
  }

  const enviar = async (t: string) => {
    const limpio = t.trim()
    if (!limpio) return
    const id = await asegurarSesion()
    if (!id) return
    setTexto('')
    const { error } = await supabase.from('voz_ordenes').insert({ sesion_id: id, texto: limpio })
    if (error) toast.error('No se pudo enviar', { description: error.message })
  }
  const dictado = useDictado(t => setTexto(t), t => enviar(t))

  // Interpretar una orden nueva (una frase puede traer varias acciones)
  const interpretar = async (o: Orden) => {
    if (enProceso.current.has(`i${o.id}`)) return
    enProceso.current.add(`i${o.id}`)
    const { acciones, dudosas } = interpretarOrden(o.texto, refCand.current, esConvenio, refPlant.current)
    const noEntendidas: string[] = []
    for (const d of dudosas) {
      if (!d.top.length) { noEntendidas.push(d.segmento); continue }
      const r = await interpretarConIA(d.segmento, d.top.map(c => ({ id: c.id, nombre: c.nombre })), esConvenio)
      const c = r.ok && r.id ? d.top.find(x => x.id === r.id) : null
      if (c && r.ok && d.de === 'plantilla') acciones.push({ tipo: 'plantilla', plantilla_id: c.id, plantilla: c.nombre, piezas: d.piezas.length ? d.piezas : r.piezas, via: 'ia' })
      else if (c && r.ok) acciones.push({ tipo: 'prestacion', prestacion_id: c.id, prestacion: c.nombre, precio: c.precio ?? null, piezas: d.piezas.length ? d.piezas : r.piezas, cara: d.cara || r.cara, via: 'ia' })
      else noEntendidas.push(d.segmento)
    }
    const mensaje = noEntendidas.length ? `No entendí: “${noEntendidas.join('”, “')}”. Repítelo con otras palabras.` : null
    await supabase.from('voz_ordenes').update(acciones.length
      ? { estado: 'propuesta', interpretacion: { acciones }, mensaje }
      : { estado: 'error', interpretacion: { acciones }, mensaje: mensaje || 'No encontré esa prestación en el arancel. Repítela con otras palabras.' })
      .eq('id', o.id).eq('estado', 'nueva')
  }

  // Aplicar una orden confirmada (una sola vez)
  const aplicarOrden = async (o: Orden) => {
    if (enProceso.current.has(`a${o.id}`)) return
    enProceso.current.add(`a${o.id}`)
    const { data } = await supabase.from('voz_ordenes').update({ estado: 'aplicando' }).eq('id', o.id).eq('estado', 'confirmada').select('id')
    if (!data?.length) return
    const fallo = await refAplicar.current(o.interpretacion?.acciones || [])
    await supabase.from('voz_ordenes').update(fallo ? { estado: 'error', mensaje: fallo } : { estado: 'aplicada', mensaje: null }).eq('id', o.id)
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

  return (
    <>
      <button type="button" onClick={async () => { setAbierto(v => !v); await asegurarSesion() }}
        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 flex items-center gap-1.5" title="Dictar prestaciones y hallazgos (prueba)">
        <Mic size={14} /> Dictar
      </button>

      {abierto && (
        <div className="fixed bottom-4 right-4 z-[200] w-[360px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-[#0A111F] text-white flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-widest flex items-center gap-2"><Mic size={14} /> Dictado · prueba</p>
            <div className="flex items-center gap-3">
              <button onClick={() => setVerQr(v => !v)} title="Conectar otro celular"><QrCode size={16} /></button>
              <button onClick={() => setAbierto(false)}><X size={16} /></button>
            </div>
          </div>

          <div className="p-3 border-b border-slate-100 space-y-2">
            {dictado.soportado && (
              <button onClick={dictado.alternar}
                className={`w-full py-3 rounded-xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 text-white ${dictado.escuchando ? 'bg-rose-600' : 'bg-[#0A111F]'}`}>
                {dictado.escuchando ? <><MicOff size={16} /> Escuchando… toca para terminar</> : <><Mic size={16} /> Toca y habla</>}
              </button>
            )}
            <form onSubmit={e => { e.preventDefault(); enviar(texto) }} className="flex gap-2">
              <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej: exodoncia compleja pieza 51"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#C9A24B]" />
              <button className="px-3 rounded-xl bg-[#C9A24B] text-[#0A111F]"><Send size={15} /></button>
            </form>
          </div>

          {verQr && qr && (
            <div className="p-4 text-center border-b border-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR para conectar otro celular" className="mx-auto w-[160px] h-[160px]" />
              <p className="mt-2 text-[11px] font-semibold text-slate-600">Escanéalo con otro celular, o en el celular entra a <b>/voz</b> con tu misma cuenta y elige este paciente.</p>
            </div>
          )}

          <div className="max-h-[300px] overflow-y-auto divide-y divide-slate-100">
            {ordenes.length === 0 && <p className="p-4 text-[11px] text-slate-400">Dicta, por ejemplo: “endodoncia premolar fonasa en la 23 24 y preexistencia de caries en la 33” o “plantilla prótesis total acrílica”.</p>}
            {ordenes.map(o => <FilaOrden key={o.id} o={o} cambiar={cambiar} />)}
          </div>
        </div>
      )}
    </>
  )
}

export function FilaOrden({ o, cambiar }: { o: Orden; cambiar: (id: string, e: 'confirmada' | 'descartada') => any }) {
  const acciones: Accion[] = o.interpretacion?.acciones || []
  return (
    <div className="px-4 py-3 text-xs">
      <p className="text-[10px] text-slate-400 italic">“{o.texto}”</p>
      {acciones.map((a, i) => <p key={i} className="font-bold text-slate-800 mt-0.5">• {textoAccion(a)}</p>)}
      {o.estado === 'nueva' && <p className="text-slate-400 flex items-center gap-1 mt-1"><Loader2 size={12} className="animate-spin" /> Interpretando…</p>}
      {o.estado === 'propuesta' && o.mensaje && <p className="text-amber-600 font-semibold mt-1">{o.mensaje}</p>}
      {o.estado === 'propuesta' && (
        <div className="flex gap-2 mt-2">
          <button onClick={() => cambiar(o.id, 'confirmada')} className="flex-1 py-2 rounded-lg bg-emerald-600 text-white font-black text-[10px] uppercase flex items-center justify-center gap-1"><Check size={12} /> Agregar{acciones.length > 1 ? ` (${acciones.length})` : ''}</button>
          <button onClick={() => cambiar(o.id, 'descartada')} className="px-3 py-2 rounded-lg border border-slate-200 font-black text-[10px] uppercase text-slate-500">No</button>
        </div>
      )}
      {(o.estado === 'confirmada' || o.estado === 'aplicando') && <p className="text-slate-400 mt-1">Agregando…</p>}
      {o.estado === 'aplicada' && <p className="text-emerald-600 font-bold mt-1">✓ Agregado</p>}
      {o.estado === 'descartada' && <p className="text-slate-400 mt-1">Descartada</p>}
      {o.estado === 'error' && <p className="text-rose-600 font-semibold mt-1">{o.mensaje}</p>}
    </div>
  )
}
