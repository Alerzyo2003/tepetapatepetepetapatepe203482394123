'use client'
// Anular una prestación en un paso: motivo, qué pasa con el dinero, la evolución y el pago del doctor.
// Todo se guarda junto en la base de datos (función anular_prestacion): si algo falla, no queda a medias.
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Ban, FileText, Loader2, RefreshCcw, Search, Stethoscope, Wallet, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { asegurarMiCaja } from '@/lib/cajas'

type Tipo = 'error' | 'cambio' | 'desiste' | 'hecha' | 'otro'
type Datos = {
  pagos: number; abono_sin_pago: number; puede: boolean; evoluciones: number
  doctor?: string | null; honorario_pagado?: number; honorario_fecha?: string | null; honorario_por_pagar?: number; honorario_completo?: number
}
export type ResultadoAnular = { movido: number; aplicado: number; quedaEnSaldo: number; abonoSinPago: number; pedirDevolucion: boolean; doctorYaPagado: boolean; cambiadaPor: string | null }

const pesos = (n: any) => `$${Math.round(Number(n || 0)).toLocaleString('es-CL')}`
const sinTildes = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const campo = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 outline-none focus:border-[#0596AF]'

export default function ModalAnular({ item, vigentes, catalogo, esAdmin, usuario, onCerrar, onListo }: {
  item: any
  vigentes: any[]            // prestaciones vigentes del mismo plan
  catalogo: any[]            // prestaciones habilitadas
  esAdmin: boolean
  usuario: any
  onCerrar: () => void
  onListo: (r: ResultadoAnular) => void
}) {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [tipo, setTipo] = useState<Tipo | ''>('')
  const [detalle, setDetalle] = useState('')
  const [destino, setDestino] = useState<'saldo' | 'otra' | 'devolucion'>('saldo')
  const [itemDestino, setItemDestino] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [nueva, setNueva] = useState<any>(null)
  const [precio, setPrecio] = useState('')
  const [doctorCobra, setDoctorCobra] = useState(false)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    supabase.rpc('datos_para_anular', { p_item: item.id }).then(({ data, error: err }) => {
      if (err) setError(err.message)
      else setDatos(data as Datos)
    })
  }, [item.id])

  useEffect(() => {
    const cerrar = (e: KeyboardEvent) => { if (e.key === 'Escape' && !guardando) onCerrar() }
    window.addEventListener('keydown', cerrar)
    return () => window.removeEventListener('keydown', cerrar)
  }, [guardando, onCerrar])

  const pagos = Number(datos?.pagos || 0)
  const sinPago = Number(datos?.abono_sin_pago || 0)
  const realizada = item.estado === 'realizado'
  const evolucionada = Number(datos?.evoluciones || 0) > 0
  const yaPagado = Number(datos?.honorario_pagado || 0)
  const otras = vigentes.filter(a => a.id !== item.id && a.presupuesto_id && Number(a.display_saldo) > 0)
  const puedeCobrarIgual = esAdmin && realizada && !yaPagado && Number(datos?.honorario_completo || 0) > 0 && !!tipo && tipo !== 'error' && tipo !== 'cambio'

  const opciones: { v: Tipo; t: string }[] = [
    { v: 'error', t: 'Se marcó por error, no se hizo' },
    { v: 'cambio', t: 'Se cambia por otra prestación' },
    { v: 'desiste', t: 'El paciente no sigue con el tratamiento' },
    ...(realizada && pagos > 0 ? [{ v: 'hecha' as Tipo, t: 'Sí se hizo, pero se devuelve el dinero' }] : []),
    { v: 'otro', t: 'Otro motivo' },
  ]

  const encontradas = useMemo(() => {
    const palabras = sinTildes(busqueda).split(/\s+/).filter(Boolean)
    if (!palabras.length) return []
    return catalogo.filter(p => p.id !== item.prestacion_id && palabras.every(w => sinTildes(p.display_nombre).includes(w))).slice(0, 8)
  }, [busqueda, catalogo, item.prestacion_id])

  const precioNuevo = Number(String(precio).replace(/\D/g, ''))
  const abonado = pagos + sinPago
  const diferencia = precioNuevo - abonado
  const destinoItem = otras.find(o => o.id === itemDestino)
  const pasa = destinoItem ? Math.min(pagos, Number(destinoItem.display_saldo)) : 0

  const falta = !tipo ? 'Elige qué pasó'
    : tipo === 'otro' && detalle.trim().length < 4 ? 'Escribe el motivo'
    : tipo === 'cambio' && !nueva ? 'Elige la prestación nueva'
    : tipo !== 'cambio' && pagos > 0 && destino === 'otra' && !destinoItem ? 'Elige la prestación que recibe el dinero'
    : ''

  // Lo que va a pasar, en palabras
  const dinero = tipo === 'cambio' && nueva
    ? abonado === 0 ? `Queda por cobrar ${pesos(precioNuevo)}.`
      : diferencia > 0 ? `Los ${pesos(abonado)} pasan a la nueva y quedan ${pesos(diferencia)} por cobrar.`
      : diferencia < 0 && pagos > 0 ? `Pasan ${pesos(precioNuevo)} a la nueva y ${pesos(Math.min(pagos, -diferencia))} quedan como saldo a favor.`
      : diferencia < 0 ? `Pasan ${pesos(precioNuevo)} a la nueva.` : 'El pago pasa completo a la nueva.'
    : pagos <= 0 ? 'No tiene pagos en la app.'
    : destino === 'otra' && destinoItem ? `${pesos(pasa)} pasan a "${destinoItem.display_nombre}"${pagos > pasa ? ` y ${pesos(pagos - pasa)} quedan como saldo a favor` : ''}.`
    : destino === 'devolucion' ? `${pesos(pagos)} quedan como saldo a favor y se abre la solicitud de devolución.`
    : `${pesos(pagos)} quedan como saldo a favor del paciente.`
  const ficha = !evolucionada ? (item.avance > 0 ? 'La evolución se mantiene en la ficha.' : '')
    : tipo === 'error' ? 'La evolución queda anulada en la ficha, con el motivo.'
    : tipo === 'cambio' ? 'La evolución queda a nombre de la prestación nueva.'
    : 'La evolución se mantiene en la ficha.'

  const anular = async (e: React.FormEvent) => {
    e.preventDefault()
    if (falta || guardando || !datos?.puede) return
    setGuardando(true)
    setError('')
    try {
      const usaSaldo = pagos > 0 && (tipo === 'cambio' || destino === 'otra')
      // El paso del dinero a otra prestación queda como un pago con saldo a favor en la caja de quien lo hace
      const caja = usaSaldo ? (await asegurarMiCaja(usuario.id, usuario.nombre || usuario.email || 'Usuario')).caja : null
      const { data, error: err } = await supabase.rpc('anular_prestacion', {
        p_item: item.id,
        p_tipo: tipo,
        p_detalle: detalle.trim() || null,
        p_item_destino: tipo !== 'cambio' && destino === 'otra' && pagos > 0 ? itemDestino : null,
        p_doctor_cobra: puedeCobrarIgual && doctorCobra,
        p_prestacion_nueva: tipo === 'cambio' ? nueva.id : null,
        p_precio_nuevo: tipo === 'cambio' ? precioNuevo : null,
        p_caja: caja?.id || null,
      })
      if (err) throw err
      const r = data as any
      onListo({
        movido: Number(r.pasado_a_saldo || 0), aplicado: Number(r.aplicado || 0), quedaEnSaldo: Number(r.queda_en_saldo || 0), abonoSinPago: Number(r.abono_sin_pago || 0),
        pedirDevolucion: tipo !== 'cambio' && destino === 'devolucion' && pagos > 0, doctorYaPagado: Boolean(r.doctor_ya_pagado), cambiadaPor: tipo === 'cambio' ? nueva.display_nombre : null,
      })
    } catch (err: any) {
      setError(err?.message || 'No se pudo anular. Intenta de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100000] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={() => !guardando && onCerrar()}>
      <form onSubmit={anular} role="dialog" aria-modal="true" aria-labelledby="titulo-anular" onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl text-left flex flex-col max-h-[92vh]">
        <div className="flex items-start justify-between gap-4 p-5 sm:px-6 border-b border-slate-100">
          <div className="min-w-0">
            <h2 id="titulo-anular" className="text-lg font-extrabold tracking-tight text-[#071B39]">Anular prestación</h2>
            <p className="text-sm font-semibold text-slate-600 mt-0.5">{item.display_nombre}{item.diente_id ? `, pieza ${item.diente_id}` : ''}</p>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">{pesos(item.display_pactado)}{datos && (abonado > 0 ? ` · ${pesos(abonado)} abonados` : ' · sin abonos')}{item.avance > 0 ? ` · ${item.avance}% de avance` : ''}</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="p-2 -m-1 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"><X size={20} /></button>
        </div>

        <div className="p-5 sm:px-6 space-y-4 overflow-y-auto">
          {!datos && !error && <div className="py-10 flex justify-center text-slate-400"><Loader2 className="animate-spin" size={24} /></div>}

          {datos && !datos.puede && (
            <p className="flex gap-3 text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" /> Esta prestación tiene abonos. Solo administración puede anularla.
            </p>
          )}

          {datos?.puede && (
            <>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-bold text-[#071B39] mb-2">¿Qué pasó?</legend>
                {opciones.map(o => (
                  <label key={o.v} className={`flex items-center gap-3 px-4 py-2 rounded-xl border cursor-pointer text-sm font-semibold transition-colors ${tipo === o.v ? 'border-[#0596AF] bg-[#0596AF]/[0.06] text-[#071B39]' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                    <input type="radio" name="motivo-anular" checked={tipo === o.v} onChange={() => { setTipo(o.v); setError('') }} className="accent-[#0596AF] w-4 h-4" />
                    {o.t}
                  </label>
                ))}
              </fieldset>

              {yaPagado > 0 && (
                <p className="flex gap-3 text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-2xl p-4">
                  <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                  <span>A {datos.doctor || 'el doctor'} ya se le pagaron {pesos(yaPagado)} por esta prestación. No se descuenta nada: queda en Liquidaciones para que administración decida.
                    {tipo === 'cambio' && realizada && ' Ojo: la prestación nueva también entrará en su próxima liquidación.'}</span>
                </p>
              )}

              {tipo === 'cambio' && (
                <div className="space-y-2">
                  <label htmlFor="buscar-nueva" className="block text-sm font-bold text-[#071B39]">Prestación nueva</label>
                  {nueva ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0596AF] bg-[#0596AF]/[0.06] px-4 py-3">
                      <span className="text-sm font-semibold text-[#071B39] min-w-0">{nueva.display_nombre}</span>
                      <button type="button" onClick={() => { setNueva(null); setPrecio('') }} className="text-xs font-bold text-[#047C91] hover:underline shrink-0">Cambiar</button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input id="buscar-nueva" autoFocus autoComplete="off" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Escribe el nombre" className={`${campo} pl-9`} />
                      </div>
                      {encontradas.length > 0 && (
                        <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                          {encontradas.map(p => (
                            <li key={p.id}>
                              <button type="button" onClick={() => { setNueva(p); setPrecio(String(p.Precio || 0)); setBusqueda('') }} className="w-full flex justify-between gap-3 text-left px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                                <span className="min-w-0">{p.display_nombre}</span><span className="text-slate-500 shrink-0">{pesos(p.Precio)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {busqueda.trim().length > 1 && encontradas.length === 0 && <p className="text-xs font-semibold text-slate-500">No hay prestaciones con ese nombre.</p>}
                    </>
                  )}
                  {nueva && esAdmin && (
                    <div>
                      <label htmlFor="precio-nuevo" className="block text-xs font-bold text-slate-600 mb-1 mt-3">Precio</label>
                      <input id="precio-nuevo" inputMode="numeric" value={precio ? Number(precio).toLocaleString('es-CL') : ''} onChange={e => setPrecio(e.target.value.replace(/\D/g, ''))} className={`${campo} max-w-[180px]`} />
                    </div>
                  )}
                </div>
              )}

              {tipo && tipo !== 'cambio' && pagos > 0 && (
                <div className="space-y-2">
                  <label htmlFor="destino" className="block text-sm font-bold text-[#071B39]">¿Qué hacemos con los {pesos(pagos)}?</label>
                  <select id="destino" value={destino} onChange={e => setDestino(e.target.value as any)} className={campo}>
                    <option value="saldo">Dejarlos como saldo a favor</option>
                    {otras.length > 0 && <option value="otra">Pasarlos a otra prestación del plan</option>}
                    <option value="devolucion">Devolverlos al paciente</option>
                  </select>
                  {destino === 'otra' && (
                    <select aria-label="Prestación que recibe el dinero" value={itemDestino} onChange={e => setItemDestino(e.target.value)} className={campo}>
                      <option value="">Elige la prestación</option>
                      {otras.map(o => <option key={o.id} value={o.id}>{o.display_nombre}{o.diente_id ? `, pieza ${o.diente_id}` : ''} (debe {pesos(o.display_saldo)})</option>)}
                    </select>
                  )}
                </div>
              )}

              {tipo && (
                <div>
                  <label htmlFor="detalle-anular" className="block text-sm font-bold text-[#071B39] mb-2">{tipo === 'otro' ? 'Motivo' : 'Detalle (opcional)'}</label>
                  <input id="detalle-anular" autoComplete="off" value={detalle} onChange={e => setDetalle(e.target.value)} className={campo} />
                </div>
              )}

              {tipo && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm font-medium text-slate-700">
                  <p className="flex gap-2.5"><Wallet size={16} className="shrink-0 mt-0.5 text-[#0596AF]" /><span>{dinero} Deja de sumar en el plan.</span></p>
                  {ficha && <p className="flex gap-2.5"><FileText size={16} className="shrink-0 mt-0.5 text-[#0596AF]" /><span>{ficha}</span></p>}
                  {esAdmin && realizada && !yaPagado && !puedeCobrarIgual && tipo !== 'cambio' && <p className="flex gap-2.5"><Stethoscope size={16} className="shrink-0 mt-0.5 text-[#0596AF]" /><span>El doctor no la cobra.</span></p>}
                  {puedeCobrarIgual && (
                    <label className="flex gap-2.5 cursor-pointer">
                      <input type="checkbox" checked={doctorCobra} onChange={e => setDoctorCobra(e.target.checked)} className="accent-[#0596AF] w-4 h-4 mt-0.5 shrink-0" />
                      <span>{datos.doctor || 'El doctor'} la cobra igual ({pesos(datos.honorario_completo)}) en su próxima liquidación.</span>
                    </label>
                  )}
                </div>
              )}

              {tipo && sinPago > 0 && !(tipo === 'cambio' && nueva && diferencia >= 0) && (
                <p className="flex gap-3 text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-2xl p-4">
                  <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                  <span>Tiene {pesos(sinPago)} abonados que no están como pago en la app (por ejemplo, de Dentalink). Quedan anotados en la anulación, pero no pasan solos al saldo a favor.</span>
                </p>
              )}
            </>
          )}

          {error && <p role="alert" className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-2xl p-4">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-4 sm:px-6 border-t border-slate-100">
          {datos?.puede && falta && <span className="mr-auto text-xs font-semibold text-slate-500">{falta}</span>}
          <button type="button" onClick={onCerrar} disabled={guardando} className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100">Volver</button>
          {datos?.puede && (
            <button type="submit" disabled={!!falta || guardando} className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white ${tipo === 'cambio' ? 'bg-[#071B39] hover:bg-[#12294F]' : 'bg-red-600 hover:bg-red-700'} disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2`}>
              {guardando ? <Loader2 size={16} className="animate-spin" /> : tipo === 'cambio' ? <RefreshCcw size={16} /> : <Ban size={16} />} {tipo === 'cambio' ? 'Cambiar' : 'Anular'}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
