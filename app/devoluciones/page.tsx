'use client'
// Devoluciones de dinero a pacientes.
// Recepción o administración registran la solicitud (sale del saldo a favor del paciente);
// administración la marca como pagada (descuenta el saldo a favor, si es en efectivo sale de su caja,
// y queda como egreso "Devoluciones a pacientes") o la rechaza.
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { CheckCircle2, Loader2, Plus, RefreshCcw, Search, Undo2, X, XCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { RUTA_SIN_PERMISO } from '@/lib/permisos'

const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-semibold text-slate-700 outline-none focus:border-[#C9A24B]'
const money = (n: any) => `$${Math.round(Number(n || 0)).toLocaleString('es-CL')}`
const fecha = (f: any) => (f ? new Date(f).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' }) : '-')
const METODOS = ['Transferencia', 'Efectivo', 'Reversa tarjeta']
const ESTADOS: Record<string, { label: string; cls: string }> = {
  pendiente: { label: 'Pendiente', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  pagada: { label: 'Pagada', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rechazada: { label: 'Rechazada', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
}

export default function DevolucionesPage() {
  return (
    <Suspense fallback={<div className="p-10 flex justify-center"><Loader2 className="animate-spin text-slate-400" /></div>}>
      <Devoluciones />
    </Suspense>
  )
}

function Devoluciones() {
  const router = useRouter()
  const params = useSearchParams()
  const [rol, setRol] = useState<string | null>(null)
  const [nombreUsuario, setNombreUsuario] = useState('')
  const [filtro, setFiltro] = useState<'pendiente' | 'pagada' | 'rechazada' | 'todas'>('pendiente')
  const [filas, setFilas] = useState<any[]>([])
  const [cargando, setCargando] = useState(true)
  const [modalNueva, setModalNueva] = useState(false)
  const [pagando, setPagando] = useState<any | null>(null)

  const esAdmin = rol === 'ADMIN'

  useEffect(() => {
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return router.replace('/login')
      const { data: perfil } = await supabase.from('perfiles').select('rol, nombre_completo').eq('id', user.id).maybeSingle()
      const r = perfil?.rol || ''
      if (!['ADMIN', 'RECEPCIONISTA'].includes(r)) return router.replace(RUTA_SIN_PERMISO)
      setRol(r)
      setNombreUsuario(perfil?.nombre_completo || user.email || '')
    })()
  }, [router])

  const cargar = useCallback(async () => {
    setCargando(true)
    let q = supabase.from('devoluciones')
      .select('*, pacientes(id, nombre, apellido, rut, saldo_a_favor, telefono, email)')
      .order('solicitado_en', { ascending: false })
      .limit(300)
    if (filtro !== 'todas') q = q.eq('estado', filtro)
    const { data, error } = await q
    if (error) toast.error('No se pudieron cargar las devoluciones', { description: error.message })
    setFilas(data || [])
    setCargando(false)
  }, [filtro])

  useEffect(() => { if (rol) cargar() }, [rol, cargar])

  // Abrir "nueva devolución" con un paciente ya elegido (desde su ficha)
  const pacienteInicial = params.get('paciente')
  useEffect(() => { if (rol && pacienteInicial) setModalNueva(true) }, [rol, pacienteInicial])

  const totales = useMemo(() => ({
    pendiente: filas.filter(f => f.estado === 'pendiente').reduce((a, f) => a + Number(f.monto), 0),
  }), [filas])

  const rechazar = async (d: any) => {
    const motivo = window.prompt(`Motivo del rechazo de la devolución de ${money(d.monto)}:`)
    if (!motivo || !motivo.trim()) return
    const { error } = await supabase.rpc('rechazar_devolucion', { p_id: d.id, p_respuesta: motivo.trim() })
    if (error) return toast.error('No se pudo rechazar', { description: error.message })
    toast.success('Devolución rechazada')
    cargar()
  }

  if (!rol) return <div className="p-10 flex justify-center"><Loader2 className="animate-spin text-slate-400" /></div>

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#0B1527] tracking-tight flex items-center gap-2"><Undo2 size={24} className="text-[#C9A24B]" /> Devoluciones a pacientes</h1>
          <p className="text-[13px] text-slate-500 font-semibold mt-1">
            La devolución sale del <b>saldo a favor</b> del paciente. Recepción la solicita y administración la marca como pagada.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={cargar} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-black uppercase flex items-center gap-2"><RefreshCcw size={14} /> Actualizar</button>
          <button onClick={() => setModalNueva(true)} className="px-5 py-2.5 rounded-xl bg-[#0B1527] text-white text-xs font-black uppercase flex items-center gap-2"><Plus size={14} /> Nueva devolución</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['pendiente', 'pagada', 'rechazada', 'todas'] as const).map(f => (
          <button key={f} onClick={() => setFiltro(f)}
            className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase border ${filtro === f ? 'bg-[#0B1527] text-white border-[#0B1527]' : 'bg-white text-slate-500 border-slate-200'}`}>
            {f === 'todas' ? 'Todas' : ESTADOS[f].label + (f === 'pendiente' ? 's' : 's')}
          </button>
        ))}
        {filtro === 'pendiente' && totales.pendiente > 0 && (
          <span className="ml-auto self-center text-[12px] font-black text-amber-700">Por devolver: {money(totales.pendiente)}</span>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
        {cargando ? (
          <div className="p-10 flex justify-center"><Loader2 className="animate-spin text-slate-400" /></div>
        ) : filas.length === 0 ? (
          <p className="p-10 text-center text-sm font-semibold text-slate-400">No hay devoluciones {filtro !== 'todas' ? ESTADOS[filtro].label.toLowerCase() + 's' : ''}.</p>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-widest text-slate-400 border-b border-slate-100">
                <th className="p-3">Solicitada</th><th className="p-3">Paciente</th><th className="p-3 text-right">Monto</th>
                <th className="p-3">Motivo / datos</th><th className="p-3">Estado</th><th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {filas.map(d => {
                const p = d.pacientes || {}
                const saldo = Number(p.saldo_a_favor || 0)
                return (
                  <tr key={d.id} className="border-b border-slate-50 align-top">
                    <td className="p-3 whitespace-nowrap text-slate-500 font-semibold">{fecha(d.solicitado_en)}<div className="text-[11px]">{d.solicitado_por_nombre || ''}</div></td>
                    <td className="p-3">
                      <Link href={`/pacientes/${p.id}/pagos`} className="font-black text-[#0B1527] hover:underline">{p.nombre} {p.apellido}</Link>
                      <div className="text-[11px] text-slate-400 font-semibold">{p.rut}{p.telefono ? ` · ${p.telefono}` : ''}</div>
                      {d.estado === 'pendiente' && (
                        <div className={`text-[11px] font-black mt-1 ${saldo >= Number(d.monto) ? 'text-emerald-600' : 'text-red-500'}`}>Saldo a favor hoy: {money(saldo)}</div>
                      )}
                    </td>
                    <td className="p-3 text-right font-black text-[15px] text-[#0B1527] whitespace-nowrap">{money(d.monto)}<div className="text-[11px] font-semibold text-slate-400">{d.metodo}</div></td>
                    <td className="p-3 max-w-xs">
                      <p className="font-semibold text-slate-700">{d.motivo}</p>
                      {d.datos_bancarios && <p className="text-[11px] text-slate-500 mt-1 whitespace-pre-line">{d.datos_bancarios}</p>}
                      {d.respuesta && <p className="text-[11px] text-slate-500 mt-1 italic">Nota: {d.respuesta}</p>}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase ${ESTADOS[d.estado]?.cls || ''}`}>{ESTADOS[d.estado]?.label || d.estado}</span>
                      {d.resuelto_en && <div className="text-[11px] text-slate-400 font-semibold mt-1">{fecha(d.resuelto_en)}<br />{d.resuelto_por_nombre}</div>}
                      {d.numero_operacion && <div className="text-[11px] text-slate-400 font-semibold">N° op: {d.numero_operacion}</div>}
                    </td>
                    <td className="p-3 whitespace-nowrap text-right">
                      {d.estado === 'pendiente' && esAdmin && (
                        <div className="flex flex-col gap-1.5 items-end">
                          <button onClick={() => setPagando(d)} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase flex items-center gap-1"><CheckCircle2 size={12} /> Marcar pagada</button>
                          <button onClick={() => rechazar(d)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 text-[10px] font-black uppercase flex items-center gap-1"><XCircle size={12} /> Rechazar</button>
                        </div>
                      )}
                      {d.estado === 'pendiente' && !esAdmin && <span className="text-[11px] text-slate-400 font-semibold">Esperando a administración</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {modalNueva && (
        <ModalNueva
          pacienteInicial={pacienteInicial}
          nombreUsuario={nombreUsuario}
          onClose={() => { setModalNueva(false); if (pacienteInicial) router.replace('/devoluciones') }}
          onCreada={() => { setModalNueva(false); setFiltro('pendiente'); cargar(); if (pacienteInicial) router.replace('/devoluciones') }}
        />
      )}
      {pagando && <ModalPagar devolucion={pagando} onClose={() => setPagando(null)} onPagada={() => { setPagando(null); cargar() }} />}
    </div>
  )
}

function ModalNueva({ pacienteInicial, nombreUsuario, onClose, onCreada }: { pacienteInicial: string | null; nombreUsuario: string; onClose: () => void; onCreada: () => void }) {
  const [busqueda, setBusqueda] = useState('')
  const [resultados, setResultados] = useState<any[]>([])
  const [paciente, setPaciente] = useState<any | null>(null)
  const [monto, setMonto] = useState('')
  const [motivo, setMotivo] = useState('')
  const [metodo, setMetodo] = useState('Transferencia')
  const [datos, setDatos] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!pacienteInicial) return
    supabase.from('pacientes').select('id, nombre, apellido, rut, saldo_a_favor').eq('id', pacienteInicial).maybeSingle()
      .then(({ data }) => { if (data) { setPaciente(data); setMonto(String(Math.max(0, Number(data.saldo_a_favor || 0)))) } })
  }, [pacienteInicial])

  useEffect(() => {
    const t = busqueda.trim()
    if (t.length < 3) { setResultados([]); return }
    const h = setTimeout(async () => {
      const limpio = t.replace(/[.\-\s]/g, '')
      const { data } = await supabase.from('pacientes').select('id, nombre, apellido, rut, saldo_a_favor')
        .or(`nombre.ilike.%${t}%,apellido.ilike.%${t}%,rut.ilike.%${limpio}%`).limit(12)
      setResultados(data || [])
    }, 300)
    return () => clearTimeout(h)
  }, [busqueda])

  const saldo = Number(paciente?.saldo_a_favor || 0)
  const montoNum = Number(String(monto).replace(/\D/g, ''))

  const guardar = async () => {
    if (!paciente) return toast.error('Elige al paciente')
    if (!(montoNum > 0)) return toast.error('Ingresa el monto a devolver')
    if (!motivo.trim()) return toast.error('Indica el motivo de la devolución')
    setGuardando(true)
    const { error } = await supabase.from('devoluciones').insert([{
      paciente_id: paciente.id, monto: montoNum, motivo: motivo.trim(), metodo, datos_bancarios: datos.trim() || null,
      estado: 'pendiente', solicitado_por_nombre: nombreUsuario,
    }])
    setGuardando(false)
    if (error) return toast.error('No se pudo registrar', { description: error.message })
    toast.success('Devolución registrada. Queda pendiente para administración.')
    onCreada()
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-black text-[#0B1527]">Nueva devolución</h2>
          <button onClick={onClose} className="text-slate-400"><X size={20} /></button>
        </div>

        {!paciente ? (
          <div className="space-y-2">
            <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Paciente</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-3.5 text-slate-400" />
              <input autoFocus className={`${inputCls} pl-9`} placeholder="Nombre, apellido o RUT" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
            </div>
            {resultados.map(p => (
              <button key={p.id} onClick={() => { setPaciente(p); setMonto(String(Math.max(0, Number(p.saldo_a_favor || 0)))) }}
                className="w-full text-left px-3 py-2 rounded-xl border border-slate-100 hover:bg-slate-50 flex justify-between">
                <span className="font-bold text-[13px]">{p.nombre} {p.apellido} <span className="text-slate-400 font-semibold text-[11px]">{p.rut}</span></span>
                <span className="text-[12px] font-black text-emerald-600">{money(p.saldo_a_favor)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-50 p-4 flex justify-between items-center">
            <div>
              <p className="font-black text-[#0B1527]">{paciente.nombre} {paciente.apellido}</p>
              <p className="text-[11px] text-slate-400 font-semibold">{paciente.rut}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black uppercase text-slate-400">Saldo a favor</p>
              <p className="font-black text-emerald-600">{money(saldo)}</p>
              {!pacienteInicial && <button onClick={() => setPaciente(null)} className="text-[10px] font-black uppercase text-slate-400 underline">Cambiar</button>}
            </div>
          </div>
        )}

        {paciente && (
          <>
            {saldo <= 0 && (
              <p className="text-[12px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                Este paciente no tiene saldo a favor. Si el dinero está en un pago de una prestación que no se realizó, primero pásalo al saldo a favor desde su ficha
                (<Link className="underline" href={`/pacientes/${paciente.id}/pagos`}>Pagos</Link> &gt; Quitar pago) y luego registra la devolución.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Monto a devolver</label>
                <input className={inputCls} inputMode="numeric" value={monto} onChange={e => setMonto(e.target.value.replace(/\D/g, ''))} />
                {montoNum > saldo && <p className="text-[11px] text-red-500 font-bold mt-1">Es mayor que el saldo a favor ({money(saldo)})</p>}
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Forma de devolución</label>
                <select className={inputCls} value={metodo} onChange={e => setMetodo(e.target.value)}>
                  {METODOS.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Motivo</label>
              <textarea className={inputCls} rows={2} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej: no se realizará la cirugía, pagó de más, etc." />
            </div>
            {metodo === 'Transferencia' && (
              <div>
                <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Datos para la transferencia</label>
                <textarea className={inputCls} rows={3} value={datos} onChange={e => setDatos(e.target.value)} placeholder="Nombre, RUT, banco, tipo y número de cuenta, correo" />
              </div>
            )}
            <button onClick={guardar} disabled={guardando || montoNum <= 0 || montoNum > saldo}
              className="w-full py-3 rounded-xl bg-[#0B1527] text-white text-xs font-black uppercase disabled:opacity-40 flex items-center justify-center gap-2">
              {guardando && <Loader2 size={14} className="animate-spin" />} Registrar devolución
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function ModalPagar({ devolucion, onClose, onPagada }: { devolucion: any; onClose: () => void; onPagada: () => void }) {
  const [metodo, setMetodo] = useState(devolucion.metodo || 'Transferencia')
  const [operacion, setOperacion] = useState('')
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const p = devolucion.pacientes || {}

  const confirmar = async () => {
    setGuardando(true)
    const { data, error } = await supabase.rpc('pagar_devolucion', {
      p_id: devolucion.id, p_metodo: metodo, p_numero_operacion: operacion.trim() || null, p_respuesta: nota.trim() || null,
    })
    setGuardando(false)
    if (error) return toast.error('No se pudo marcar como pagada', { description: error.message })
    toast.success(`Devolución pagada. Saldo a favor del paciente: ${money((data as any)?.saldo_nuevo)}`)
    onPagada()
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl w-full max-w-md p-6 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-black text-[#0B1527]">Marcar devolución como pagada</h2>
          <button onClick={onClose} className="text-slate-400"><X size={20} /></button>
        </div>
        <p className="text-[13px] font-semibold text-slate-600">
          {p.nombre} {p.apellido}: <b>{money(devolucion.monto)}</b>. Se descontará de su saldo a favor ({money(p.saldo_a_favor)}).
        </p>
        <div>
          <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Forma de devolución</label>
          <select className={inputCls} value={metodo} onChange={e => setMetodo(e.target.value)}>
            {METODOS.map(m => <option key={m}>{m}</option>)}
          </select>
          {metodo === 'Efectivo' && <p className="text-[11px] text-amber-700 font-semibold mt-1">El efectivo sale de tu caja abierta y se descuenta en su cierre.</p>}
        </div>
        {metodo !== 'Efectivo' && (
          <div>
            <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">N° de operación / comprobante</label>
            <input className={inputCls} value={operacion} onChange={e => setOperacion(e.target.value)} />
          </div>
        )}
        <div>
          <label className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Nota (opcional)</label>
          <input className={inputCls} value={nota} onChange={e => setNota(e.target.value)} />
        </div>
        <button onClick={confirmar} disabled={guardando} className="w-full py-3 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase disabled:opacity-40 flex items-center justify-center gap-2">
          {guardando && <Loader2 size={14} className="animate-spin" />} Confirmar devolución pagada
        </button>
      </div>
    </div>
  )
}
