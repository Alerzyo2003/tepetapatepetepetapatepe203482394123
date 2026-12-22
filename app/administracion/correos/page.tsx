'use client'
// Correos automáticos: estado de la casilla, correo de prueba e historial de envíos.
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Loader2, Mail, RefreshCcw, Send, XCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { candidatosRecordatorioPresupuesto, ejecutarCobranzaAhora, ejecutarIndicacionesAhora, ejecutarPresupuestosAhora, ejecutarRecordatoriosAhora, enviarCorreoPrueba, estadoCorreo, vistaPreviaCorreo } from '@/app/correo/actions'

const TIPOS: Record<string, string> = {
  recordatorio: 'Recordatorio de cita', confirmacion: 'Confirmación de hora', presupuesto: 'Presupuesto',
  receta: 'Receta', comprobante: 'Comprobante de pago', rx: 'Radiografías / documentos', cobranza: 'Aviso de deuda', reagendar: 'Solicitud web rechazada (reagendar)', reagendar_inasistencia: 'No asistió (enlace para reagendar)', cumpleanos: 'Saludo de cumpleaños', solicitud_web: 'Solicitud web (pendiente de confirmación)', indicaciones: 'Indicaciones después de la atención', presupuesto_recordatorio: 'Recordatorio de presupuesto sin comenzar', prueba: 'Prueba',
}
// Vistas previas extra (mismo tipo de correo con otro contenido)
const PREVIAS_EXTRA: Record<string, string> = {
  indicaciones_endodoncia: 'Indicaciones · endodoncia', indicaciones_ortodoncia: 'Indicaciones · brackets', indicaciones_otras: 'Indicaciones · prótesis, encías y blanqueamiento', presupuesto_recordatorio_2: 'Recordatorio de presupuesto (30 días)',
}
const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-semibold text-slate-700 outline-none focus:border-[#0596AF]'

export default function CorreosPage() {
  const [estado, setEstado] = useState<{ configurado: boolean; casilla: string | null; automaticos: boolean; soloA: string[]; cobranza?: boolean; indicaciones?: boolean; presupuestos?: boolean } | null>(null)
  const [candPres, setCandPres] = useState<any[] | null>(null)
  const [enviandoInd, setEnviandoInd] = useState(false)
  const [enviandoPres, setEnviandoPres] = useState(false)
  const [filtroTexto, setFiltroTexto] = useState('')
  const [deudores, setDeudores] = useState<any[] | null>(null)
  const [cobrando, setCobrando] = useState(false)
  const [tipoPrevia, setTipoPrevia] = useState('')
  const [previa, setPrevia] = useState<{ asunto: string; html: string } | null>(null)
  const [fechaRec, setFechaRec] = useState(() => { const d = new Date(Date.now() + 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const [ejecutando, setEjecutando] = useState(false)
  const [filas, setFilas] = useState<any[]>([])
  const [pacientes, setPacientes] = useState<Record<string, string>>({})
  const [citasInfo, setCitasInfo] = useState<Record<string, any>>({})
  const [resumenConf, setResumenConf] = useState<{ total: number; correo: number; whatsapp: number; otro: number; sin: number } | null>(null)
  const [tipo, setTipo] = useState('')
  const [cargando, setCargando] = useState(true)
  const [para, setPara] = useState('')
  const [probando, setProbando] = useState(false)

  // Historial: filtros en el servidor y carga por páginas (antes solo se veían los últimos 500)
  const POR_PAGINA = 200
  const [estadoFiltro, setEstadoFiltro] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [buscarAplicado, setBuscarAplicado] = useState('')
  const [paginas, setPaginas] = useState(1)
  const [totalFiltrado, setTotalFiltrado] = useState(0)
  const [conteoTipos, setConteoTipos] = useState<Record<string, number>>({})
  useEffect(() => { const t = setTimeout(() => setBuscarAplicado(filtroTexto.trim()), 400); return () => clearTimeout(t) }, [filtroTexto])
  useEffect(() => { setPaginas(1) }, [tipo, estadoFiltro, desde, hasta, buscarAplicado])

  const cargar = useCallback(async () => {
    setCargando(true)
    // Búsqueda por paciente (nombre/apellido), correo o asunto
    let idsBusqueda: string[] = []
    const qtxt = buscarAplicado.replace(/[%,()"\\]/g, ' ').trim()
    if (qtxt) {
      const palabras = qtxt.split(/\s+/).filter(Boolean)
      let qp = supabase.from('pacientes').select('id').limit(300)
      for (const w of palabras) qp = qp.or(`nombre.ilike."%${w}%",apellido.ilike."%${w}%"`)
      const { data: ps } = await qp
      idsBusqueda = (ps || []).map((p: any) => p.id)
    }
    const aplicarFiltros = (q: any, conTipo: boolean) => {
      if (conTipo && tipo) q = q.eq('tipo', tipo)
      if (estadoFiltro) q = q.eq('estado', estadoFiltro)
      if (desde) q = q.gte('creado_en', new Date(`${desde}T00:00:00`).toISOString())
      if (hasta) q = q.lte('creado_en', new Date(`${hasta}T23:59:59.999`).toISOString())
      if (qtxt) q = q.or([`para.ilike."%${qtxt}%"`, `asunto.ilike."%${qtxt}%"`, ...(idsBusqueda.length ? [`paciente_id.in.(${idsBusqueda.join(',')})`] : [])].join(','))
      return q
    }
    const { data, count } = await aplicarFiltros(supabase.from('correos_enviados').select('*', { count: 'exact' }), true)
      .order('creado_en', { ascending: false }).range(0, paginas * POR_PAGINA - 1)
    setFilas(data || [])
    setTotalFiltrado(count || 0)
    // Cuántos hay de cada tipo (con los demás filtros), para el selector
    const ct: Record<string, number> = {}
    for (let k = 0; ; k += 1000) {
      const { data: ts } = await aplicarFiltros(supabase.from('correos_enviados').select('tipo'), false).order('creado_en', { ascending: false }).range(k, k + 999)
      ;(ts || []).forEach((t: any) => { ct[t.tipo] = (ct[t.tipo] || 0) + 1 })
      if (!ts || ts.length < 1000) break
    }
    setConteoTipos(ct)
    // Estado de confirmación de las citas avisadas (recordatorio / confirmación)
    const citaIds = Array.from(new Set((data || []).map((f: any) => f.cita_id).filter(Boolean)))
    const mc: Record<string, any> = {}
    for (let k = 0; k < citaIds.length; k += 150) {
      const { data: cs } = await supabase.from('citas').select('id, inicio, estado, confirmado_via, confirmado_en').in('id', citaIds.slice(k, k + 150))
      ;(cs || []).forEach((c: any) => { mc[c.id] = c })
    }
    setCitasInfo(mc)
    // Resumen de los recordatorios de los últimos 14 días
    const desde14 = new Date(Date.now() - 14 * 86400000).toISOString()
    const { data: recs } = await supabase.from('correos_enviados').select('cita_id').eq('tipo', 'recordatorio').eq('estado', 'enviado').gte('creado_en', desde14)
    const ids14 = Array.from(new Set((recs || []).map((r: any) => r.cita_id).filter(Boolean)))
    const r = { total: ids14.length, correo: 0, whatsapp: 0, otro: 0, sin: 0 }
    for (let k = 0; k < ids14.length; k += 150) {
      const { data: cs } = await supabase.from('citas').select('estado, confirmado_via').in('id', ids14.slice(k, k + 150))
      ;(cs || []).forEach((c: any) => {
        if (c.confirmado_via === 'correo') r.correo++
        else if (c.confirmado_via === 'whatsapp') r.whatsapp++
        else if (['confirmado_tel', 'atendido', 'en_espera', 'atendiendose'].includes(String(c.estado || '').toLowerCase())) r.otro++
        else r.sin++
      })
    }
    setResumenConf(r)
    const ids = Array.from(new Set((data || []).map((f: any) => f.paciente_id).filter(Boolean)))
    const m: Record<string, string> = {}
    for (let k = 0; k < ids.length; k += 150) {
      const { data: ps } = await supabase.from('pacientes').select('id, nombre, apellido').in('id', ids.slice(k, k + 150))
      ;(ps || []).forEach((p: any) => { m[p.id] = `${p.nombre} ${p.apellido}` })
    }
    setPacientes(m)
    setCargando(false)
  }, [tipo, estadoFiltro, desde, hasta, buscarAplicado, paginas])

  useEffect(() => { estadoCorreo().then(setEstado).catch(() => setEstado({ configurado: false, casilla: null, automaticos: false, soloA: [] })) }, [])
  const cargarDeudores = useCallback(async () => {
    const { data, error } = await supabase.rpc('cobranza_candidatos', { p_minimo: 5000, p_dias_sin_pago: 30, p_dias_entre_avisos: 30 })
    setDeudores(error ? [] : (data || []))
  }, [])
  useEffect(() => { cargarDeudores() }, [cargarDeudores])
  const cargarCandPres = useCallback(async () => {
    const r = await candidatosRecordatorioPresupuesto()
    setCandPres(r.ok ? r.candidatos : [])
  }, [])
  useEffect(() => { cargarCandPres() }, [cargarCandPres])

  const enviarIndicaciones = async () => {
    setEnviandoInd(true)
    const r: any = await ejecutarIndicacionesAhora()
    setEnviandoInd(false)
    if (!r.ok) return toast.error('No se pudo enviar', { description: r.error })
    toast.success(`Indicaciones: ${r.enviados} enviada(s)`, { description: `${r.candidatos} pacientes atendidos · ${r.sinEmail} sin email · ${r.yaEnviados} ya tenían el correo · ${r.omitidosPrueba} omitidos por modo prueba · ${r.errores} con error${r.pendientes ? ` · ${r.pendientes} quedan para la próxima vez` : ''}`, duration: 12000 })
    cargar()
  }
  const enviarPresupuestos = async () => {
    setEnviandoPres(true)
    const r: any = await ejecutarPresupuestosAhora()
    setEnviandoPres(false)
    if (!r.ok) return toast.error('No se pudo enviar', { description: r.error })
    toast.success(`Recordatorios de presupuesto: ${r.enviados} enviado(s)`, { description: `${r.candidatos} pacientes · ${r.omitidosPrueba} omitidos por modo prueba · ${r.errores} con error${r.pendientes ? ` · ${r.pendientes} quedan para la próxima vez` : ''}`, duration: 12000 })
    cargar(); cargarCandPres()
  }
  useEffect(() => { if (!tipoPrevia) { setPrevia(null); return } vistaPreviaCorreo(tipoPrevia).then(setPrevia).catch(() => setPrevia(null)) }, [tipoPrevia])

  const cobrar = async () => {
    setCobrando(true)
    const r: any = await ejecutarCobranzaAhora()
    setCobrando(false)
    if (!r.ok) return toast.error('No se pudo enviar', { description: r.error })
    toast.success(`Avisos de deuda: ${r.enviados} enviado(s)`, { description: `${r.candidatos} pacientes · ${r.omitidosPrueba} omitidos por modo prueba · ${r.errores} con error${r.pendientes ? ` · ${r.pendientes} quedan para la próxima vez` : ''}`, duration: 12000 })
    cargar(); cargarDeudores()
  }

  const ejecutar = async () => {
    setEjecutando(true)
    const r: any = await ejecutarRecordatoriosAhora(fechaRec)
    setEjecutando(false)
    if (!r.ok) return toast.error('No se pudo ejecutar', { description: r.error })
    toast.success(`Recordatorios del ${r.fecha}: ${r.enviados} enviado(s)`, { description: `${r.citas} citas · ${r.sinEmail} sin email · ${r.omitidosPrueba} omitidos por modo prueba · ${r.errores} con error${r.pendientes ? ` · ${r.pendientes} quedan para la próxima tanda` : ''}`, duration: 12000 })
    cargar()
  }
  useEffect(() => { cargar() }, [cargar])

  const probar = async () => {
    setProbando(true)
    const r = await enviarCorreoPrueba(para.trim())
    setProbando(false)
    if (r.ok) { toast.success(`Correo de prueba enviado a ${para.trim()}`, { description: 'Revisa la bandeja de entrada y también spam.' }); cargar() }
    else toast.error('No se pudo enviar la prueba', { description: r.error })
  }

  const [hoyCuenta, setHoyCuenta] = useState({ enviados: 0, errores: 0 })
  useEffect(() => {
    const ini = new Date(); ini.setHours(0, 0, 0, 0)
    supabase.from('correos_enviados').select('estado').gte('creado_en', ini.toISOString()).then(({ data }) => {
      setHoyCuenta({ enviados: (data || []).filter((f: any) => f.estado === 'enviado').length, errores: (data || []).filter((f: any) => f.estado === 'error').length })
    })
  }, [filas])

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-6">
      <p className="text-[11px] font-bold tracking-wide text-[#0596AF]">Administración</p>
      <h1 className="text-2xl md:text-3xl font-bold text-[#071B39]">Correos automáticos</h1>
      <p className="mt-1 max-w-2xl text-[12px] font-semibold text-slate-500">
        Se envían desde la casilla de la clínica: recordatorio de cita (todos los días desde las 10:00 para las citas de mañana, de a poco), confirmación al agendar, enlace para elegir otra hora cuando se rechaza una solicitud web, saludo de cumpleaños (cada mañana), indicaciones después de la atención, recordatorio de presupuestos sin comenzar, y presupuestos, recetas y comprobantes cuando se apreta “Enviar por correo”. Todos quedan en el historial de abajo.
        Solo llegan a pacientes con correo en su ficha.
      </p>

      <div className="mt-6 grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-100 bg-white p-5">
          <p className="text-[11px] font-bold tracking-wide text-slate-400">Casilla de envío</p>
          {!estado ? <Loader2 size={16} className="mt-2 animate-spin text-slate-300" /> : estado.configurado ? (
            <p className="mt-2 flex items-center gap-2 text-[14px] font-bold text-emerald-600"><CheckCircle2 size={16} /> {estado.casilla}</p>
          ) : (
            <p className="mt-2 flex items-center gap-2 text-[13px] font-bold text-rose-600"><XCircle size={16} /> No configurada (faltan las variables SMTP en Vercel)</p>
          )}
          {estado && (
            <div className="mt-3 space-y-1 text-[11px] font-bold">
              <p className={estado.automaticos ? 'text-emerald-600' : 'text-amber-600'}>Automáticos (recordatorio diario, confirmación al agendar, solicitud web rechazada y cumpleaños): {estado.automaticos ? 'ACTIVADOS' : 'APAGADOS'}</p>
              {estado.soloA.length > 0
                ? <p className="text-amber-600">Modo prueba: solo se envía a {estado.soloA.join(', ')}</p>
                : <p className="text-slate-400">Sin modo prueba: se envía a todos los pacientes con email</p>}
            </div>
          )}
          <p className="mt-3 text-[11px] font-semibold text-slate-400">Enviados hoy: {hoyCuenta.enviados} · con error: {hoyCuenta.errores}</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-5">
          <p className="text-[11px] font-bold tracking-wide text-slate-400">Enviar correo de prueba</p>
          <div className="mt-2 flex gap-2">
            <input value={para} onChange={e => setPara(e.target.value)} placeholder="tu@correo.com" className={inputCls} />
            <button onClick={probar} disabled={probando || !para.trim() || !estado?.configurado} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#071B39] px-4 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-40">
              {probando ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Probar
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-5">
        <p className="text-[11px] font-bold tracking-wide text-slate-400">Probar el recordatorio de citas</p>
        <p className="mt-1 text-[11px] font-semibold text-slate-400">Envía ahora el recordatorio de las citas del día elegido, hasta 8 por vez. El envío automático sale de a poco en 3 tandas (10:00, 11:00 y 12:00). En modo prueba solo le llega a los correos de prueba.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input type="date" value={fechaRec} onChange={e => setFechaRec(e.target.value)} className={`${inputCls} w-auto`} />
          <button onClick={ejecutar} disabled={ejecutando || !estado?.configurado} className="inline-flex items-center gap-2 rounded-xl bg-[#071B39] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-40">
            {ejecutando ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar recordatorios de ese día
          </button>
        </div>
      </div>

      {/* Confirmaciones */}
      {resumenConf && (
        <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-5">
          <p className="text-[11px] font-bold tracking-wide text-slate-400">¿Confirman con el recordatorio por correo? (últimos 14 días)</p>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Citas avisadas', resumenConf.total, 'text-[#071B39]'],
              ['Confirmaron desde el correo', resumenConf.correo, 'text-emerald-600'],
              ['Confirmaron desde WhatsApp', resumenConf.whatsapp, 'text-teal-600'],
              ['Confirmadas por otro medio', resumenConf.otro, 'text-slate-500'],
              ['Sin confirmar', resumenConf.sin, 'text-amber-600'],
            ].map(([l, v, c]: any) => (
              <div key={l} className="rounded-xl bg-slate-50 p-3">
                <p className={`text-2xl font-bold tabular-nums ${c}`}>{v}</p>
                <p className="text-[11px] font-bold text-slate-400">{l}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] font-semibold text-slate-400">Se distingue el medio solo en confirmaciones hechas desde ahora en adelante (los enlaces nuevos indican si vienen del correo o de WhatsApp). “Otro medio” incluye confirmaciones anteriores, por teléfono o en recepción.</p>
        </div>
      )}

      {/* Avisos de deuda */}
      <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold tracking-wide text-slate-400">Avisos de deuda (cobranza amable)</p>
            <p className={`mt-1 text-[11px] font-bold ${estado?.cobranza ? 'text-emerald-600' : 'text-amber-600'}`}>Envío automático: {estado?.cobranza ? 'ACTIVADO (martes 12:30)' : 'APAGADO'}</p>
            <p className="mt-1 max-w-2xl text-[11px] font-semibold text-slate-400">Se envía a pacientes con deuda de tratamientos ya iniciados de $5.000 o más, sin pagos en 30 días, sin otro aviso en 30 días y sin cita en los próximos 7 días (a esos se les cobra en persona). Convenios en cuotas no se incluyen.</p>
          </div>
          <button onClick={cobrar} disabled={cobrando || !estado?.configurado || !deudores?.length} className="inline-flex items-center gap-2 rounded-xl bg-[#071B39] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-40">
            {cobrando ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar avisos ahora
          </button>
        </div>
        {deudores === null ? <Loader2 size={16} className="mt-3 animate-spin text-slate-300" /> : !deudores.length ? (
          <p className="mt-3 text-[12px] font-semibold text-slate-400">Hoy no hay pacientes a los que corresponda enviar aviso.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <p className="text-[11px] font-bold text-[#071B39]">{deudores.length} paciente(s) recibirían el aviso · total {`$${Math.round(deudores.reduce((a, d) => a + Number(d.deuda), 0)).toLocaleString('es-CL')}`}</p>
            <table className="mt-2 w-full min-w-[560px] text-left">
              <thead><tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-400"><th className="py-2">Paciente</th><th>Correo</th><th className="text-right">Deuda</th><th className="text-right">Último pago</th></tr></thead>
              <tbody>{deudores.map(d => (
                <tr key={d.paciente_id} className="border-b border-slate-50 text-[12px] font-semibold text-slate-600">
                  <td className="py-2 font-bold uppercase text-[#071B39]">{d.nombre} {d.apellido}</td>
                  <td className="max-w-[200px] truncate">{d.email}</td>
                  <td className="text-right font-bold tabular-nums">{`$${Math.round(Number(d.deuda)).toLocaleString('es-CL')}`}</td>
                  <td className="text-right">{d.ultimo_pago ? new Date(d.ultimo_pago).toLocaleDateString('es-CL') : '—'}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </div>

      {/* Indicaciones después de la atención */}
      <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold tracking-wide text-slate-400">Indicaciones después de la atención</p>
            <p className={`mt-1 text-[11px] font-bold ${estado?.indicaciones ? 'text-emerald-600' : 'text-amber-600'}`}>Envío automático: {estado?.indicaciones ? 'ACTIVADO (16:00, 19:00 y 21:30)' : 'APAGADO (se activa con CORREOS_INDICACIONES=1 en Vercel)'}</p>
            <p className="mt-1 max-w-2xl text-[11px] font-semibold text-slate-400">El mismo día que se evoluciona una extracción o cirugía, endodoncia, instalación de brackets o disyuntor, tratamiento de encías, blanqueamiento o entrega de prótesis, le llegan al paciente los cuidados que corresponden (un solo correo por día). Revisa los textos en la vista previa de abajo.</p>
          </div>
          <button onClick={enviarIndicaciones} disabled={enviandoInd || !estado?.configurado} className="inline-flex items-center gap-2 rounded-xl bg-[#071B39] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-40">
            {enviandoInd ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar las de hoy
          </button>
        </div>
      </div>

      {/* Presupuestos sin comenzar */}
      <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold tracking-wide text-slate-400">Recordatorio de presupuestos sin comenzar</p>
            <p className={`mt-1 text-[11px] font-bold ${estado?.presupuestos ? 'text-emerald-600' : 'text-amber-600'}`}>Envío automático: {estado?.presupuestos ? 'ACTIVADO (todos los días 14:00)' : 'APAGADO (se activa con CORREOS_PRESUPUESTOS=1 en Vercel)'}</p>
            <p className="mt-1 max-w-2xl text-[11px] font-semibold text-slate-400">A los 7 y a los 30 días de entregado un presupuesto de $50.000 o más que no se aprobó ni comenzó. No se envía si el paciente ya tiene hora, si comenzó otro tratamiento después o si recibió otro recordatorio en los últimos 6 días. Solo presupuestos hechos en esta app.</p>
          </div>
          <button onClick={enviarPresupuestos} disabled={enviandoPres || !estado?.configurado || !candPres?.length} className="inline-flex items-center gap-2 rounded-xl bg-[#071B39] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-white disabled:opacity-40">
            {enviandoPres ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar ahora
          </button>
        </div>
        {candPres === null ? <Loader2 size={16} className="mt-3 animate-spin text-slate-300" /> : !candPres.length ? (
          <p className="mt-3 text-[12px] font-semibold text-slate-400">Hoy no hay presupuestos a los que corresponda enviar recordatorio.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <p className="text-[11px] font-bold text-[#071B39]">{candPres.length} paciente(s) recibirían hoy el recordatorio</p>
            <table className="mt-2 w-full min-w-[560px] text-left">
              <thead><tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-400"><th className="py-2">Paciente</th><th>Presupuesto</th><th className="text-right">Total</th><th className="text-right">Días</th></tr></thead>
              <tbody>{candPres.flatMap((c: any) => c.presupuestos.map((p: any, k: number) => (
                <tr key={p.id} className="border-b border-slate-50 text-[12px] font-semibold text-slate-600">
                  <td className="py-2 font-bold uppercase text-[#071B39]">{k === 0 ? `${c.nombre} ${c.apellido}` : ''}</td>
                  <td className="max-w-[260px] truncate">{p.titulo}</td>
                  <td className="text-right font-bold tabular-nums">{`$${Math.round(p.total).toLocaleString('es-CL')}`}</td>
                  <td className="text-right">{p.dias} {p.etapa === 2 ? '(2º aviso)' : '(1er aviso)'}</td>
                </tr>)))}</tbody>
            </table>
          </div>
        )}
      </div>

      {/* Vista previa */}
      <div className="mt-3 rounded-2xl border border-slate-100 bg-white p-5">
        <p className="text-[11px] font-bold tracking-wide text-slate-400">Ver cómo le llega cada correo al paciente</p>
        <select value={tipoPrevia} onChange={e => setTipoPrevia(e.target.value)} className={`${inputCls} mt-2 w-auto`}>
          <option value="">Elige un tipo de correo…</option>
          {[...Object.entries(TIPOS).filter(([k]) => k !== 'solicitud_web'), ...Object.entries(PREVIAS_EXTRA)].map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {previa && (
          <div className="mt-3">
            <p className="text-[12px] font-bold text-slate-500">Asunto: <span className="text-[#071B39]">{previa.asunto}</span></p>
            <iframe title="Vista previa del correo" srcDoc={previa.html} sandbox="" className="mt-2 h-[640px] w-full rounded-xl border border-slate-200 bg-white" />
          </div>
        )}
      </div>

      <div className="mt-6 rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[15px] font-bold text-[#071B39]">Historial de correos enviados</p>
            <p className="text-[11px] font-semibold text-slate-400">{cargando ? 'Cargando…' : `${totalFiltrado.toLocaleString('es-CL')} correo(s) con estos filtros`}</p>
          </div>
          {(tipo || estadoFiltro || desde || hasta || filtroTexto) && (
            <button onClick={() => { setTipo(''); setEstadoFiltro(''); setDesde(''); setHasta(''); setFiltroTexto('') }} className="text-[12px] font-bold text-[#0596AF] hover:underline">Quitar filtros</button>
          )}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.9fr_0.9fr_auto]">
          <input value={filtroTexto} onChange={e => setFiltroTexto(e.target.value)} placeholder="Buscar paciente, correo o asunto…" className={inputCls} />
          <select value={tipo} onChange={e => setTipo(e.target.value)} className={inputCls}>
            <option value="">Todos los tipos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v} ({conteoTipos[k] || 0})</option>)}
            {Object.keys(conteoTipos).filter(k => !TIPOS[k]).map(k => <option key={k} value={k}>{k} ({conteoTipos[k]})</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">Desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} className={inputCls} /></label>
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">Hasta<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className={inputCls} /></label>
          <button onClick={cargar} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-bold tracking-wide text-slate-500 hover:border-[#0596AF]"><RefreshCcw size={13} /> Actualizar</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[['', 'Todos'], ['enviado', 'Enviados'], ['error', 'Con error']].map(([v, l]) => (
            <button key={v} onClick={() => setEstadoFiltro(v)} className={`rounded-full border px-3 py-1 text-[12px] font-bold transition ${estadoFiltro === v ? 'border-[#071B39] bg-[#071B39] text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-[#0596AF]'}`}>{l}</button>
          ))}
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-100 bg-white">
        <table className="w-full min-w-[640px] text-left">
          <thead><tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-400">
            <th className="px-4 py-3">Fecha</th><th>Tipo</th><th>Paciente</th><th>Para</th><th>Estado</th><th className="pr-4">¿Confirmó?</th>
          </tr></thead>
          <tbody>
            {cargando && !filas.length && <tr><td colSpan={6} className="px-4 py-6 text-sm font-semibold text-slate-400"><Loader2 size={16} className="inline animate-spin" /> Cargando…</td></tr>}
            {!cargando && !filas.length && <tr><td colSpan={6} className="px-4 py-6 text-sm font-semibold text-slate-400"><Mail size={16} className="mr-2 inline" />No hay correos con estos filtros.</td></tr>}
            {filas.map(f => (
              <tr key={f.id} className="border-b border-slate-50 text-[12px] font-semibold text-slate-600">
                <td className="whitespace-nowrap px-4 py-2.5">{new Date(f.creado_en).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                <td className="max-w-[220px]"><span className="block">{TIPOS[f.tipo] || f.tipo}</span>{f.asunto && <span className="block truncate text-[11px] font-medium text-slate-400" title={f.asunto}>{f.asunto}</span>}</td>
                <td>{pacientes[f.paciente_id] || '—'}</td>
                <td className="max-w-[200px] truncate">{f.para}</td>
                <td className="pr-4">{f.estado === 'enviado'
                  ? <span className="text-[11px] font-bold text-emerald-600">Enviado</span>
                  : <span className="text-[11px] font-bold text-rose-600" title={f.error || ''}>Error{f.error ? `: ${String(f.error).slice(0, 60)}` : ''}</span>}</td>
                <td className="pr-4">{f.cita_id ? <EstadoConfirmacion cita={citasInfo[f.cita_id]} /> : <span className="text-slate-300">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filas.length < totalFiltrado && (
          <div className="border-t border-slate-100 p-3 text-center">
            <button onClick={() => setPaginas(n => n + 1)} disabled={cargando} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12px] font-bold text-slate-600 hover:border-[#0596AF] disabled:opacity-50">
              {cargando && <Loader2 size={14} className="animate-spin" />} Ver más ({filas.length.toLocaleString('es-CL')} de {totalFiltrado.toLocaleString('es-CL')})
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function EstadoConfirmacion({ cita }: { cita: any }) {
  if (!cita) return <span className="text-[11px] font-bold text-slate-300">Cita eliminada</span>
  const e = String(cita.estado || '').toLowerCase()
  if (cita.confirmado_via === 'correo') return <span className="text-[11px] font-bold text-emerald-600" title={cita.confirmado_en ? new Date(cita.confirmado_en).toLocaleString('es-CL') : ''}>Sí, por correo</span>
  if (cita.confirmado_via === 'whatsapp') return <span className="text-[11px] font-bold text-teal-600">Sí, por WhatsApp</span>
  if (['confirmado_tel', 'atendido', 'en_espera', 'atendiendose'].includes(e)) return <span className="text-[11px] font-bold text-slate-500">Sí, otro medio</span>
  if (['cancelada', 'anulado', 'no_asiste'].includes(e)) return <span className="text-[11px] font-bold uppercase text-rose-500">{e === 'no_asiste' ? 'No asistió' : 'Anulada'}</span>
  return <span className="text-[11px] font-bold text-amber-600">Aún no</span>
}
