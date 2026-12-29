'use client'
// Cobro con la máquina TUU: ventana de espera, registro del pago al aprobarse y aviso de cobros a medias.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, CreditCard, Loader2, X, XCircle } from 'lucide-react'
import { crearCobroTuu, descartarCobroTuu, estadoCobroTuu, pendientesTuu, registrarCobroTuu, tuuDisponible, type CobroTuu } from '@/app/tuu/actions'

// 'pendiente' = quedó en la máquina o aprobado sin registrar: no hay que volver a cobrarlo
export type ResultadoTuu = { ids: string[]; boleta: string; ref: string; metodo: string }
type Final = ResultadoTuu | 'pendiente' | null
type Pedido = { pacienteId: string; metodo: string; lineas: any[]; saldoUsado: number }
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`
export const esTarjeta = (m: string) => m === 'Tarjeta de Débito' || m === 'Tarjeta de Crédito'
const FIN = ['cancelado', 'rechazado', 'no_enviado', 'descartado']

export function useCobroTuu() {
  const [listo, setListo] = useState(false), [cobro, setCobro] = useState<Partial<CobroTuu> | null>(null), [vuelta, setVuelta] = useState(0)
  const resolver = useRef<((r: Final) => void) | null>(null)
  useEffect(() => { tuuDisponible().then(setListo).catch(() => {}) }, [])
  const cerrar = useCallback((r: Final) => { resolver.current?.(r); resolver.current = null; setCobro(null); setVuelta(v => v + 1) }, [])
  const esperar = () => new Promise<Final>(ok => { resolver.current = ok })
  const cobrar = (p: Pedido) => {
    const id = crypto.randomUUID(), monto = p.lineas.filter(l => l.metodo_pago === p.metodo).reduce((s, l) => s + l.monto, 0), base = { id, monto, metodo: p.metodo, estado: 'enviado' as const }
    setCobro(base)
    crearCobroTuu({ id, ...p }).then(r => setCobro(c => (c?.id !== id ? c : r.ok ? r.dato : { ...base, estado: 'no_enviado', error: r.error }))).catch(() => { /* se cortó internet: la consulta dirá qué pasó */ })
    return esperar()
  }
  const retomar = (c: CobroTuu) => { setCobro(c); return esperar() }
  return { listo, cobrar, retomar, vuelta, ventana: cobro ? <Ventana key={cobro.id} cobro={cobro} cambiar={setCobro} cerrar={cerrar} /> : null }
}

function Ventana({ cobro, cambiar, cerrar }: { cobro: Partial<CobroTuu>; cambiar: (c: Partial<CobroTuu>) => void; cerrar: (r: Final) => void }) {
  const [boleta, setBoleta] = useState(cobro.boleta || cobro.operacion || ''), [guardando, setGuardando] = useState(false), [error, setError] = useState(''), [aviso, setAviso] = useState('')
  const espera = cobro.estado === 'enviado' || cobro.estado === 'sin_confirmar', id = cobro.id!
  useEffect(() => {
    if (!espera) return
    let vivo = true, t: any; const inicio = Date.now()
    const mirar = async () => {
      try {
        const r = await estadoCobroTuu(id); if (!vivo) return
        if (!r.ok) setAviso(r.error)
        else if (r.dato) { setAviso(''); cambiar(r.dato) }
        else if (Date.now() - inicio > 25000) return cambiar({ ...cobro, estado: 'no_enviado', error: 'El cobro no se alcanzó a enviar.' })
      } catch { if (vivo) setAviso('Sin internet. Sigo intentando…') }
      if (vivo) t = setTimeout(mirar, 3000)
    }
    t = setTimeout(mirar, 3000)
    return () => { vivo = false; clearTimeout(t) }
  }, [espera, id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const n = cobro.boleta || cobro.operacion; if (n) setBoleta(b => b || n) }, [cobro.boleta, cobro.operacion])

  const registrar = async () => {
    if (!boleta.trim()) return setError('Escribe el N° de boleta o de comprobante.')
    setGuardando(true); setError('')
    try { const r = await registrarCobroTuu(id, boleta); if (r.ok) return cerrar(r.dato); setError(r.error) } catch { setError('Se cortó internet. Aprieta de nuevo: el pago no se duplica.') }
    setGuardando(false)
  }
  const e = cobro.estado, fin = FIN.includes(e!), boton = 'min-h-12 w-full rounded-xl px-4 text-sm font-bold disabled:opacity-50'
  return (
    <div className="fixed inset-0 z-[1100] flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="tuu-t" className="w-full rounded-t-3xl bg-white p-6 text-center shadow-2xl sm:max-w-md sm:rounded-3xl">
        <p className="text-sm font-semibold text-slate-600">{cobro.metodo}</p>
        <p className="text-4xl font-bold tabular-nums text-slate-900">{pesos(cobro.monto || 0)}</p>
        <div aria-live="polite" className="mt-5">
          {espera && <><Loader2 size={40} className="mx-auto animate-spin text-[#047C91]" /><h2 id="tuu-t" className="mt-3 text-lg font-bold text-slate-900">Esperando el pago en la máquina</h2><p className="mt-1 text-sm font-medium text-slate-600">{aviso || (e === 'sin_confirmar' ? 'TUU todavía no confirma. Mira en la máquina si se cobró antes de intentar de nuevo.' : 'Elige débito o crédito en la máquina. Para cancelar, también hazlo ahí. No vuelvas a cobrar por otro lado mientras esperas.')}</p></>}
          {e === 'aprobado' && <><CheckCircle2 size={40} className="mx-auto text-emerald-600" /><h2 id="tuu-t" className="mt-3 text-lg font-bold text-slate-900">Pago aprobado</h2></>}
          {e === 'revisar' && <><AlertTriangle size={40} className="mx-auto text-amber-600" /><h2 id="tuu-t" className="mt-3 text-lg font-bold text-slate-900">Hay que revisarlo</h2><p className="mt-1 text-sm font-medium text-slate-600">{cobro.error} Avisa a administración antes de registrarlo.</p></>}
          {fin && <><XCircle size={40} className="mx-auto text-red-600" /><h2 id="tuu-t" className="mt-3 text-lg font-bold text-slate-900">{e === 'cancelado' ? 'Cobro cancelado' : e === 'rechazado' ? 'Pago rechazado' : 'No se envió el cobro'}</h2><p className="mt-1 text-sm font-medium text-slate-600">{cobro.error || 'No se registró ningún pago.'}</p></>}
        </div>
        {e === 'aprobado' ? <form className="mt-5 text-left" onSubmit={x => { x.preventDefault(); registrar() }}>
          <label className="block text-sm font-bold text-slate-700">N° de boleta o comprobante<span className="block font-medium text-slate-600">Es el que sale con # en el comprobante. Si además emites una boleta con número, cámbialo por ese.</span><input autoFocus inputMode="numeric" value={boleta} onChange={x => setBoleta(x.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold text-slate-900 outline-none focus:border-[#047C91]" /></label>
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
          <button disabled={guardando} className={`${boton} mt-4 bg-[#047C91] text-white`}>{guardando ? 'Registrando…' : 'Registrar pago'}</button>
          <button type="button" disabled={guardando} onClick={() => cerrar('pendiente')} className={`${boton} mt-1 text-slate-600`}>Terminar después</button>
        </form> : <button onClick={() => cerrar(fin ? null : 'pendiente')} className={`${boton} mt-6 border border-slate-300 text-slate-700`}>{espera ? 'Seguir después' : 'Cerrar'}</button>}
      </div>
    </div>
  )
}

export function BotonTuu({ monto, cargando, onClick }: { monto: number; cargando: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} disabled={cargando || monto < 100} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#047C91] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><CreditCard size={16} /> Cobrar {pesos(monto)} en la máquina TUU</button>
}

export function PendientesTuu({ pacienteId, esAdmin, vuelta, alRetomar }: { pacienteId?: string; esAdmin: boolean; vuelta?: number; alRetomar?: (c: CobroTuu) => void }) {
  const [l, setL] = useState<CobroTuu[]>([]), [quitar, setQuitar] = useState<string | null>(null), [motivo, setMotivo] = useState(''), [error, setError] = useState('')
  const cargar = useCallback(() => { pendientesTuu().then(setL).catch(() => {}) }, [])
  useEffect(cargar, [cargar, vuelta])
  if (!l.length) return null
  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-left">
      <h2 className="flex items-center gap-2 text-sm font-bold text-amber-900"><AlertTriangle size={18} className="shrink-0" /> Cobros de la máquina TUU sin terminar</h2>
      <ul className="mt-2 divide-y divide-amber-200">{l.map(c => <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
        <p className="min-w-0 flex-1 basis-52 text-sm font-medium text-amber-950"><strong>{pesos(c.monto)}</strong> · {c.pacientes?.nombre} {c.pacientes?.apellido}<br />{c.estado === 'aprobado' ? 'Pagado en la máquina, falta registrarlo' : c.estado === 'revisar' ? c.error : 'Sin confirmar si se pagó'} · {new Date(c.creado_en).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
        {c.paciente_id === pacienteId && alRetomar ? c.estado !== 'revisar' && <button onClick={() => alRetomar(c)} className="min-h-11 rounded-lg bg-amber-900 px-4 text-sm font-semibold text-white">Terminar</button> : <Link href={`/pacientes/${c.paciente_id}/pagos`} className="inline-flex min-h-11 items-center rounded-lg border border-amber-400 px-4 text-sm font-semibold text-amber-950">Ver paciente</Link>}
        {esAdmin && c.estado !== 'enviado' && <button onClick={() => { setQuitar(c.id); setMotivo(''); setError('') }} aria-label={`Descartar cobro de ${pesos(c.monto)}`} className="grid size-11 place-items-center rounded-lg text-amber-900"><X size={18} /></button>}
        {quitar === c.id && <form className="basis-full" onSubmit={async e => { e.preventDefault(); const r = await descartarCobroTuu(c.id, motivo).catch(() => ({ ok: false as const, error: 'Se cortó internet. Intenta de nuevo.' })); if (r.ok) { setQuitar(null); cargar() } else setError(r.error) }}>
          <label className="text-sm font-semibold text-amber-950">¿Por qué no se registra? Descartarlo no devuelve el dinero.<input autoFocus value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej: se anuló en la máquina" className="mt-1 h-11 w-full rounded-lg border border-amber-400 bg-white px-3 text-base text-slate-900" /></label>
          {error && <p role="alert" className="mt-1 text-sm font-semibold text-red-700">{error}</p>}
          <div className="mt-2 flex gap-2"><button className="min-h-11 rounded-lg bg-amber-900 px-4 text-sm font-semibold text-white">Descartar</button><button type="button" onClick={() => setQuitar(null)} className="min-h-11 px-4 text-sm font-semibold text-amber-950">Volver</button></div>
        </form>}
      </li>)}</ul>
    </section>
  )
}
