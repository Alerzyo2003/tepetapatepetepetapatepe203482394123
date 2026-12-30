'use client'
import { toast } from 'sonner'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { RUTA_SIN_PERMISO } from '@/lib/permisos'
import {
  Activity, AlertTriangle, Calendar, Clock, DollarSign, ScanLine, Download, FileText, Info, Layers, Lock, Package, PieChart as PieIcon,
  Lightbulb, PiggyBank, RefreshCw, ShieldCheck, Stethoscope, Target, TrendingUp, UserPlus, Users, Wallet, X,
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  cargarFijos, cargarHistorial, cargarPacientes, cargarPeriodo, guardarFijosCache, leerFijosCache, type DatosFijos, type DatosPeriodo,
} from './_lib/consultas'
import { calcularMetricas, historialMensual } from './_lib/metricas'
import { generarDecisiones } from './_lib/decisiones'
import { exportarExcel } from './_lib/exportar'
import { mensajePresupuesto } from '@/lib/mensajes'
import {
  CONFIG, MESES, MESES_LARGOS, corteEquivalente, diasHabiles, rangoMesHasta, fechaLocal, horas, limpiarNombrePrestacion, mesAnterior, money, moneyCorto,
  nombreCompleto, porcentaje, rangoMes, ratio, variacion,
  TRAMOS_ANTIGUEDAD, antiguedadPorCerrar, fechaCorta, fechaPresupuesto, haceTiempo, type TramoAntiguedad,
} from './_lib/util'
import {
  BarList, Card, EmptyState, Kpi, LegendItem, ListaContactos, MetaVentas, MiniStat, Modal, PanelDecisiones, PulseSpinner, SectionTitle, Seccion, TextoComparacion,
  type FilaContacto,
} from './_components/ui'
import SeccionReagendamiento from './_components/SeccionReagendamiento'

const COLORES_REPARTO = ['#0d9488', '#b45309', '#38bdf8']
const TOOLTIP_STYLE = { borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', fontSize: '12px' }

export default function PanelDesempenoNegocio() {
  const hoy = new Date()
  const [mes, setMes] = useState(hoy.getMonth() + 1)
  const [anio, setAnio] = useState(hoy.getFullYear())
  const [filtroDoc, setFiltroDoc] = useState<string | null>(null)
  const [showLegend, setShowLegend] = useState(false)
  const [showDecisiones, setShowDecisiones] = useState(false)
  // Filtro de "Presupuestos por cerrar" por antigüedad (desde la última visita del paciente)
  const [tramoPorCerrar, setTramoPorCerrar] = useState<TramoAntiguedad>('todos')

  const [acceso, setAcceso] = useState<'verificando' | 'si' | 'no'>('verificando')
  const [fijos, setFijos] = useState<DatosFijos | null>(null)
  const [actual, setActual] = useState<DatosPeriodo | null>(null)
  const [previo, setPrevio] = useState<DatosPeriodo | null>(null)
  // Mes en curso: el mes anterior se corta en el mismo día y hora para comparar lo comparable
  const [cortePrevio, setCortePrevio] = useState<Date | null>(null)
  const [historial, setHistorial] = useState<any[]>([])
  const [pacientes, setPacientes] = useState<Record<string, any>>({})
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [ahora, setAhora] = useState(() => new Date())

  const reqRef = useRef(0)
  const fijosRef = useRef<DatosFijos | null>(null)
  const pacientesRef = useRef<Record<string, any>>({})

  // ── Acceso solo para administradores (sin permiso: a la agenda) ──
  const router = useRouter()
  useEffect(() => { if (acceso === 'no') router.replace(RUTA_SIN_PERMISO) }, [acceso, router])
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setAcceso('no'); return }
      const { data: perfil } = await supabase.from('perfiles').select('rol, es_admin').eq('id', session.user.id).maybeSingle()
      setAcceso(perfil && (CONFIG.ROLES_PERMITIDOS.includes(perfil.rol) || perfil.es_admin) ? 'si' : 'no')
    })()
  }, [])


  const cargar = useCallback(async (recargarFijos = false) => {
    const id = ++reqRef.current
    setCargando(true)
    setError(null)
    try {
      const ahoraCarga = new Date()
      const r = rangoMes(anio, mes)
      const p = mesAnterior(anio, mes)
      const enCurso = anio === ahoraCarga.getFullYear() && mes === ahoraCarga.getMonth() + 1
      const corte = enCurso ? corteEquivalente(p.anio, p.mes, ahoraCarga) : null
      const cache = recargarFijos ? null : (fijosRef.current || leerFijosCache())
      const [f, act, prev, hist] = await Promise.all([
        cache ? Promise.resolve(cache) : cargarFijos(new Date()),
        cargarPeriodo(r),
        cargarPeriodo(corte ? rangoMesHasta(p.anio, p.mes, corte) : rangoMes(p.anio, p.mes)),
        cargarHistorial(r),
      ])
      if (!cache) guardarFijosCache(f)

      // Pacientes: se pide solo lo necesario para cada uso (menos transferencia de datos)
      const conocidos = pacientesRef.current
      const limpio = (ids: any[], falta: (pac: any) => boolean) => [...new Set(ids.filter(Boolean))].filter(x => !conocidos[x] || falta(conocidos[x]))
      const lim = CONFIG.MAX_FILAS_LISTA
      const idsContacto = limpio([
        ...f.porCerrar.map(x => x.paciente_id),
        ...[...f.porCobrar].sort((a, b) => b.saldo - a.saldo).slice(0, lim).map(x => x.paciente_id),
        ...f.recontactar.slice(0, lim).map(x => x.paciente_id),
      ], pac => !('telefono' in pac))
      const idsNombre = limpio([...act.pagos, ...prev.pagos, ...act.atenciones].map(x => x.paciente_id), pac => !('nombre' in pac))
        .filter(x => !idsContacto.includes(x))
      const idsLivianos = limpio([...act.atenciones, ...act.citas, ...prev.atenciones, ...prev.citas].map(x => x.paciente_id), () => false)
        .filter(x => !idsContacto.includes(x) && !idsNombre.includes(x))
      const [pc, pn, pl] = await Promise.all([
        cargarPacientes(idsContacto, 'completo'), cargarPacientes(idsNombre, 'nombre'), cargarPacientes(idsLivianos, 'liviano'),
      ])
      const nuevos = [...pl, ...pn, ...pc]
      if (id !== reqRef.current) return // llegó una respuesta de un mes que ya no está seleccionado
      const mapa = { ...pacientesRef.current }
      for (const pac of nuevos) mapa[pac.id] = { ...mapa[pac.id], ...pac }
      pacientesRef.current = mapa
      fijosRef.current = f
      setPacientes(mapa)
      setFijos(f)
      setActual(act)
      setPrevio(prev)
      setHistorial(hist)
      setCortePrevio(corte)
      setAhora(ahoraCarga)
    } catch (e) {
      if (id !== reqRef.current) return
      const msg = e instanceof Error ? e.message : 'No se pudieron cargar las métricas.'
      console.error('Error cargando panel de desempeño:', msg)
      setError(msg)
    } finally {
      if (id === reqRef.current) setCargando(false)
    }
  }, [anio, mes])

  useEffect(() => { if (acceso === 'si') cargar() }, [acceso, cargar])

  // ── Cálculos ──
  const m = useMemo(() => (actual && fijos ? calcularMetricas(actual, fijos, pacientes, filtroDoc, ahora) : null), [actual, fijos, pacientes, filtroDoc, ahora])
  const mp = useMemo(() => (previo && fijos ? calcularMetricas(previo, fijos, pacientes, filtroDoc, cortePrevio || ahora) : null), [previo, fijos, pacientes, filtroDoc, cortePrevio, ahora])
  const hist = useMemo(() => historialMensual(historial, anio, mes, filtroDoc, cortePrevio ? corteEquivalente(anio - 1, mes, ahora) : null),
    [historial, anio, mes, filtroDoc, cortePrevio, ahora])

  const profesionales = useMemo(() => (fijos?.profesionales || [])
    .filter(p => p.user_id)
    .sort((a, b) => Number(b.activo !== false) - Number(a.activo !== false) || nombreCompleto(a).localeCompare(nombreCompleto(b))), [fijos])
  const profFiltro = profesionales.find(p => p.user_id === filtroDoc) || null

  const rango = rangoMes(anio, mes)
  const esMesActual = anio === ahora.getFullYear() && mes === ahora.getMonth() + 1
  const esFuturo = new Date(anio, mes - 1, 1) > ahora
  const dh = diasHabiles(rango, ahora)
  const proyeccion = !m || esFuturo ? null : esMesActual ? (dh.transcurridos ? (m.dinero.recaudacion / dh.transcurridos) * dh.total : 0) : m.dinero.recaudacion

  const listas = useMemo(() => {
    if (!fijos) return { porCerrar: [], porCobrar: [], recontactar: [], totalPorCerrar: 0, totalPorCobrar: 0 }
    const delDoctor = (p: any) => !profFiltro || p.especialista_id === profFiltro.id
    const porCerrar = fijos.porCerrar.filter(delDoctor).sort((a, b) => Number(b.total) - Number(a.total))
    // Con filtro de doctor: solo el saldo de las prestaciones que realizó ese doctor
    const porCobrar = (filtroDoc
      ? fijos.porCobrar.map(p => ({ ...p, saldo: p.items.filter(i => i.profesional_id === filtroDoc).reduce((s, i) => s + i.saldo, 0) })).filter(p => p.saldo >= 1000)
      : fijos.porCobrar).sort((a, b) => b.saldo - a.saldo)
    const recontactar = fijos.recontactar
      .filter(x => !filtroDoc || x.profesional_id === filtroDoc)
      .filter(x => pacientes[x.paciente_id]?.activo !== false)
    return {
      porCerrar, porCobrar, recontactar,
      totalPorCerrar: porCerrar.reduce((s, p) => s + Number(p.total || 0), 0),
      totalPorCobrar: porCobrar.reduce((s, p) => s + p.saldo, 0),
    }
  }, [fijos, profFiltro, filtroDoc, pacientes])

  // Meta de ventas (siempre de toda la clínica), sin radiografías ni laboratorio
  const ventaMeta = !m ? 0 : CONFIG.BASE_META_VENTAS === 'produccion'
    ? m.dinero.produccion - m.dinero.produccionRx - m.dinero.laboratorioTotal
    : m.dinero.recaudacion - m.dinero.recibidoRx - m.dinero.recibidoLab - m.dinero.rxLabConSaldo
  const proyeccionMeta = !m || esFuturo ? null : esMesActual ? (dh.transcurridos ? (ventaMeta / dh.transcurridos) * dh.total : 0) : ventaMeta

  const decisiones = useMemo(() => (m ? generarDecisiones({
    m, prev: mp, esMesActual, hoy: ahora, metas: CONFIG.METAS_VENTAS, venta: ventaMeta, proyeccion: proyeccionMeta,
    diasHabilesRestantes: Math.max(0, dh.total - dh.transcurridos),
    porCerrar: { n: listas.porCerrar.length, monto: listas.totalPorCerrar },
    porCobrar: { n: listas.porCobrar.length, monto: listas.totalPorCobrar },
    recontactar: listas.recontactar.length,
    recaudacionAnioAnterior: hist.anioAnterior,
  }) : []), [m, mp, esMesActual, ahora, ventaMeta, proyeccionMeta, dh.total, dh.transcurridos, listas, hist.anioAnterior])

  const irA = (ancla: string) => {
    setShowDecisiones(false)
    setTimeout(() => document.getElementById(ancla)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const pendientes = decisiones.filter(x => x.nivel !== 'bien')
  const urgentes = decisiones.filter(x => x.nivel === 'urgente').length

  // ── Exportar a Excel (.xlsx con varias hojas: resumen + detalle de lo generado, laboratorio, RX, doctores…) ──
  const [exportando, setExportando] = useState(false)
  const exportar = async () => {
    if (!m || exportando) return
    setExportando(true)
    try {
      // Montos como número (se les da formato $); conteos y porcentajes como texto
      const fila = (label: string, v: number, p?: number) => [label, Math.round(v), p === undefined ? '' : Math.round(p)]
      const cuenta = (label: string, v: number, p?: number) => [label, String(v), p === undefined ? '' : String(p)]
      const pct = (label: string, v: number | null, p?: number | null) => [label, v === null ? '—' : porcentaje(v), p == null ? '' : porcentaje(p)]
      const resumen: (string | number)[][] = [
        ['Indicador', `${MESES_LARGOS[mes - 1]} ${anio}`, cortePrevio ? `Mes anterior al día ${cortePrevio.getDate()}` : 'Mes anterior'],
        fila('Total ingresado en el mes (lo que entró a caja)', m.dinero.recaudacion, mp?.dinero.recaudacion),
        fila('   Radiografías (RX)', m.dinero.recibidoRx, mp?.dinero.recibidoRx),
        fila('   Laboratorio', m.dinero.recibidoLab, mp?.dinero.recibidoLab),
        fila('   Abonos a saldo a favor', m.dinero.anticipos, mp?.dinero.anticipos),
        fila('   Otros tratamientos', m.dinero.recibidoOtros, mp?.dinero.recibidoOtros),
        fila('Saldo a favor usado en tratamientos (no suma: no es plata nueva)', m.dinero.saldoAFavorUsado, mp?.dinero.saldoAFavorUsado),
        fila('Generado en el mes', m.dinero.produccion, mp?.dinero.produccion),
        fila('   Pagado y evolucionado 100%', m.dinero.liquidable, mp?.dinero.liquidable),
        fila('   En proceso', m.dinero.enProceso, mp?.dinero.enProceso),
        fila('   Laboratorio total (incluye lo pagado con saldo a favor)', m.dinero.laboratorioTotal, mp?.dinero.laboratorioTotal),
        fila('   Costo de laboratorio (lo que se le paga al laboratorio)', m.dinero.lab, mp?.dinero.lab),
        fila('   RX total (incluye lo pagado con saldo a favor)', m.dinero.produccionRx, mp?.dinero.produccionRx),
        fila('Honorarios de lo generado', m.dinero.honorarios, mp?.dinero.honorarios),
        fila('   Listos para liquidar (100%)', m.dinero.honorariosLiquidables, mp?.dinero.honorariosLiquidables),
        fila('Margen clínica', m.dinero.margenClinica, mp?.dinero.margenClinica),
        fila('Egresos', m.dinero.egresos, mp?.dinero.egresos),
        fila('Utilidad estimada', m.dinero.utilidad, mp?.dinero.utilidad),
        fila('Ticket promedio', m.dinero.ticketPromedio, mp?.dinero.ticketPromedio),
        fila('Por cobrar (realizado y no pagado)', listas.totalPorCobrar),
        fila('Presupuestos por cerrar (90 días)', listas.totalPorCerrar),
        cuenta('Pacientes atendidos', m.pacientes.atendidos, mp?.pacientes.atendidos),
        cuenta('Fichas nuevas', m.pacientes.nuevos, mp?.pacientes.nuevos),
        cuenta('Citas', m.agenda.citas, mp?.agenda.citas),
        pct('Tasa de ausencia', m.agenda.tasaAusencia, mp?.agenda.tasaAusencia),
        pct('Ocupación', m.agenda.ocupacion, mp?.agenda.ocupacion),
        pct('Conversión de presupuestos', m.comercial.conversion, mp?.comercial.conversion),
        [],
        fila('Cuenta para la meta (sin RX ni laboratorio)', ventaMeta),
        ['Meta de ventas', 'Monto', 'Bono'],
        ...CONFIG.METAS_VENTAS.map((x, i) => [`Meta ${i + 1} · ${ventaMeta >= x.monto ? 'Lograda' : `faltan ${money(x.monto - ventaMeta)}`}`, x.monto, x.bono]),
      ]
      await exportarExcel({
        nombreArchivo: `desempeno-${anio}-${String(mes).padStart(2, '0')}${profFiltro ? `-${nombreCompleto(profFiltro).replace(/\s+/g, '_')}` : ''}.xlsx`,
        titulo: `Desempeño ${MESES_LARGOS[mes - 1]} ${anio} · ${profFiltro ? nombreCompleto(profFiltro) : 'Toda la clínica'}`,
        resumen, m, recomendaciones: decisiones,
      })
    } catch (e) {
      console.error(e)
      toast.error('No se pudo generar el Excel.')
    } finally {
      setExportando(false)
    }
  }

  // ── Estados de carga / acceso ──
  if (acceso === 'no') return (
    <div className="h-screen w-full flex items-center justify-center bg-slate-50">
      <Lock size={28} className="text-slate-300" />
    </div>
  )
  if (!m) {
    if (error) return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 px-6 text-center">
        <div className="max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold tracking-wide text-rose-500">No se pudo cargar el panel</p>
          <p className="mt-3 text-sm font-medium text-slate-600">{error}</p>
          <button onClick={() => cargar(true)} className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700">Reintentar</button>
        </div>
      </div>
    )
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 text-slate-400">
        <PulseSpinner />
        <p className="text-xs tracking-wide font-bold mt-4">Analizando métricas de negocio…</p>
      </div>
    )
  }

  const d = m.dinero
  const a = m.agenda
  const pm = mesAnterior(anio, mes)
  const textoDelta = cortePrevio ? `vs. 1–${cortePrevio.getDate()} ${MESES[pm.mes - 1].toLowerCase()}` : `vs. ${MESES[pm.mes - 1].toLowerCase()}`
  const v = (actualV: number, prevV: number | undefined) => (mp ? variacion(actualV, prevV || 0) : null)
  const anios = Array.from({ length: hoy.getFullYear() - 2024 + 1 }, (_, i) => 2024 + i)
  const reparto = [
    { name: 'Honorarios médicos', value: d.honorarios },
    { name: 'Costo laboratorio', value: d.lab },
    { name: 'Margen clínica', value: d.margenClinica },
  ].filter(x => x.value > 0)
  const doctoresGrafico = m.doctores.filter(x => x.produccion > 0)
  const repartoRecibido = [
    { label: 'RX', valor: d.recibidoRx, color: '#6366f1' },
    { label: 'Laboratorio', valor: d.recibidoLab, color: '#b45309' },
    { label: 'Abonos a saldo a favor', valor: d.anticipos, color: '#0891b2' },
    { label: 'Otros tratamientos', valor: d.recibidoOtros, color: '#94a3b8' },
  ]

  // Presupuestos por cerrar con su antigüedad (desde la última visita del paciente o, si nunca vino, desde el presupuesto)
  const ESTILO_TRAMO: Record<Exclude<TramoAntiguedad, 'todos'>, string> = {
    mes: 'bg-emerald-100 text-emerald-700', trimestre: 'bg-amber-100 text-amber-700',
    anio: 'bg-orange-100 text-orange-700', antiguo: 'bg-slate-200 text-slate-600', anterior: 'bg-violet-100 text-violet-700',
  }
  const porCerrarConAntiguedad = listas.porCerrar.map(p => ({ p, ant: antiguedadPorCerrar(p, ahora) }))
  const conteoTramo = (t: TramoAntiguedad) => (t === 'todos' ? porCerrarConAntiguedad.length : porCerrarConAntiguedad.filter(x => x.ant.tramo === t).length)
  const porCerrarFiltrados = porCerrarConAntiguedad.filter(x => tramoPorCerrar === 'todos' || x.ant.tramo === tramoPorCerrar)
  const totalPorCerrarFiltrado = porCerrarFiltrados.reduce((s, x) => s + Number(x.p.total || 0), 0)
  const contactosPorCerrar: FilaContacto[] = porCerrarFiltrados.map(({ p, ant }) => {
    const pac = pacientes[p.paciente_id]
    const trat = p.nombre_tratamiento || 'tratamiento'
    const fPres = fechaPresupuesto(p)
    const proxima = p.proxima_cita ? fechaLocal(p.proxima_cita) : null
    const chips: NonNullable<FilaContacto['chips']> = [{
      texto: ant.desdeVisita && ant.dias !== null ? `Vino ${haceTiempo(ant.dias)}` : 'Sin visitas',
      clase: ESTILO_TRAMO[ant.tramo],
      titulo: ant.desdeVisita ? `Última cita atendida: ${fechaCorta(fechaLocal(p.ultima_visita))}`
        : ant.sistemaAnterior ? 'No ha venido desde el cambio de sistema' : 'No tiene citas atendidas; la antigüedad se cuenta desde la fecha del presupuesto',
    }]
    if (ant.sistemaAnterior) {
      chips.push({ texto: 'Sistema anterior', clase: ESTILO_TRAMO.anterior,
        titulo: `Presupuesto traído del sistema anterior${fPres ? ` (cargado el ${fechaCorta(fPres)})` : ''}; su fecha original no quedó guardada` })
    } else if (fPres) chips.push({ texto: `Presup. ${fechaCorta(fPres)}`, clase: 'bg-slate-100 text-slate-500', titulo: 'Fecha del presupuesto' })
    if (proxima && !Number.isNaN(proxima.getTime())) chips.push({ texto: `Hora ${fechaCorta(proxima).slice(0, 5)}`, clase: 'bg-sky-100 text-sky-700', titulo: `Ya tiene una cita agendada el ${fechaCorta(proxima)}` })
    return {
      id: p.id, nombre: nombreCompleto(pac), monto: Number(p.total || 0), telefono: pac?.telefono,
      detalle: trat,
      chips,
      mensaje: mensajePresupuesto(pac?.nombre, p.nombre_tratamiento, ant.sistemaAnterior || !fPres ? null : Math.floor((ahora.getTime() - fPres.getTime()) / 86400000)),
    }
  })
  const contactosPorCobrar: FilaContacto[] = listas.porCobrar.slice(0, CONFIG.MAX_FILAS_LISTA).map(p => {
    const pac = pacientes[p.paciente_id]
    const trat = p.nombre_tratamiento || 'tu tratamiento'
    return {
      id: p.id, nombre: nombreCompleto(pac), monto: p.saldo, telefono: pac?.telefono,
      detalle: `${trat} · realizado ${money(p.realizado)}, pagado ${money(p.pagado)}`,
      mensaje: `Hola ${pac?.nombre || ''}, te saludamos de Clínica Dignidad. Te recordamos que ${trat} tiene un saldo pendiente de ${money(p.saldo)}. Puedes pagarlo en tu próxima visita o coordinar con nosotros por este medio. ¡Gracias!`,
    }
  })
  const contactosRecontactar: FilaContacto[] = listas.recontactar.slice(0, CONFIG.MAX_FILAS_LISTA).map(x => {
    const pac = pacientes[x.paciente_id]
    const meses = Math.round((ahora.getTime() - fechaLocal(x.ultima).getTime()) / (30 * 86400000))
    return {
      id: x.paciente_id, nombre: nombreCompleto(pac), telefono: pac?.telefono,
      detalle: `Última atención hace ${meses} meses`,
      mensaje: `Hola ${pac?.nombre || ''}, te saludamos de Clínica Dignidad. Ya pasaron unos meses desde tu última visita y es un buen momento para tu control y limpieza. ¿Te agendamos una hora?`,
    }
  })

  return (
    <TextoComparacion.Provider value={textoDelta}>
    <div className="w-full min-h-screen bg-slate-50 text-slate-900 font-sans pb-12">
      <div className="max-w-[1400px] mx-auto p-4 sm:p-6 md:p-8 space-y-10">

        {/* ── ENCABEZADO Y FILTROS ── */}
        <div className="relative overflow-hidden rounded-3xl bg-slate-900 text-white p-6 sm:p-8 shadow-sm">
          <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '18px 18px' }} />
          <div className="relative flex flex-col lg:flex-row justify-between lg:items-end gap-5">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <ShieldCheck size={16} className="text-teal-400" />
                <span className="text-[11px] font-bold tracking-wide text-teal-400">Inteligencia de Negocio</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Desempeño Clínico</h1>
              <p className="text-xs text-slate-400 mt-1">
                {MESES_LARGOS[mes - 1]} {anio} · {profFiltro ? `Dr/a. ${nombreCompleto(profFiltro)}` : 'Toda la clínica'}
                {cortePrevio && <span className="ml-2 text-teal-300">· comparado con el 1–{cortePrevio.getDate()} de {MESES_LARGOS[pm.mes - 1].toLowerCase()} a la misma hora</span>}
                {cargando && <span className="ml-2 inline-flex items-center gap-1 text-teal-300"><RefreshCw size={11} className="animate-spin" /> actualizando…</span>}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 lg:justify-end">
              <select value={mes} onChange={e => setMes(Number(e.target.value))} className="bg-white/10 border border-white/10 rounded-lg px-3 py-2 text-xs font-bold uppercase text-white outline-none cursor-pointer hover:bg-white/20">
                {MESES.map((x, i) => <option key={x} value={i + 1} className="text-slate-900">{x}</option>)}
              </select>
              <select value={anio} onChange={e => setAnio(Number(e.target.value))} className="bg-white/10 border border-white/10 rounded-lg px-3 py-2 text-xs font-bold text-white outline-none cursor-pointer hover:bg-white/20">
                {anios.map(x => <option key={x} value={x} className="text-slate-900">{x}</option>)}
              </select>
              <select value={filtroDoc || ''} onChange={e => setFiltroDoc(e.target.value || null)} className="max-w-[200px] bg-white/10 border border-white/10 rounded-lg px-3 py-2 text-xs font-bold text-white outline-none cursor-pointer hover:bg-white/20">
                <option value="" className="text-slate-900">Toda la clínica</option>
                {profesionales.map(p => <option key={p.user_id} value={p.user_id} className="text-slate-900">{nombreCompleto(p)}{p.activo === false ? ' (inactivo)' : ''}</option>)}
              </select>
              <button type="button" onClick={() => setShowDecisiones(true)}
                className="relative inline-flex items-center gap-2 rounded-lg bg-teal-500 px-3 py-2 text-xs font-bold text-white hover:bg-teal-400 shadow-sm" title="Recomendaciones para aumentar los ingresos">
                <Lightbulb size={14} /> Qué hacer este mes
                {pendientes.length > 0 && <span className={`rounded-full px-1.5 text-[11px] ${urgentes ? 'bg-rose-500' : 'bg-white/25'}`}>{pendientes.length}</span>}
              </button>
              <button type="button" onClick={exportar} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20" title="Descargar Excel: resumen y detalle de lo generado, evolucionado 100%, en proceso, laboratorio, RX y doctores">
                {exportando ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />} {exportando ? 'Generando…' : 'Excel'}
              </button>
              <button type="button" onClick={() => setShowLegend(true)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20" title="Qué significa cada dato">
                <Info size={14} /> Leyenda
              </button>
            </div>
          </div>
          {error && <p className="relative mt-4 rounded-lg bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200">No se pudo actualizar: {error}</p>}
        </div>

        <div className={`space-y-10 transition-opacity ${cargando ? 'opacity-60 pointer-events-none' : ''}`}>

          {/* ── 01 RESUMEN ── */}
          <Seccion id="resumen" numero={1} titulo="Resumen del mes" subtitulo="Todo lo que entró a caja en el mes y de dónde viene: RX + Laboratorio + Abonos a saldo a favor + Otros tratamientos = Total ingresado.">
            {/* De dónde viene el total ingresado: RX + Laboratorio + Abonos a saldo a favor + Otros tratamientos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
              <Kpi icon={Wallet} label="Total ingresado" value={money(d.recaudacion)} delta={v(d.recaudacion, mp?.dinero.recaudacion)} accent="#0d9488"
                sub="Todo lo que entró a caja en el mes (efectivo, tarjeta y transferencia). Es la suma de las otras 4 tarjetas." />
              <Kpi icon={ScanLine} label="Radiografías (RX)" value={money(d.recibidoRx)} delta={v(d.recibidoRx, mp?.dinero.recibidoRx)} accent="#6366f1"
                sub={<>Pagos de la carpeta RADIOGRAFIAS con dinero del mes · {d.recibidoRxN} RX
                  {d.produccionRx - d.recibidoRx >= 1 && <><br />Además, {money(d.produccionRx - d.recibidoRx)} en RX pagadas con saldo a favor (no suman: ya se contaron como abono).</>}</>} />
              <Kpi icon={Package} label="Laboratorio" value={money(d.recibidoLab)} delta={v(d.recibidoLab, mp?.dinero.recibidoLab)} accent="#b45309"
                sub={<>Pagos de la carpeta Laboratorios con dinero del mes (y el costo de laboratorio de prestaciones de otras carpetas)
                  {d.laboratorioTotal - d.recibidoLab >= 1 && <><br />Además, {money(d.laboratorioTotal - d.recibidoLab)} pagados con saldo a favor (no suman: ya se contaron como abono).</>}</>} />
              <Kpi icon={PiggyBank} label="Ingreso Saldo a Favor" value={money(d.anticipos)} delta={v(d.anticipos, mp?.dinero.anticipos)} accent="#0891b2"
                sub={<>{d.anticiposN} pagos que entraron a caja sin asignarse a un tratamiento: el paciente los deja para usarlos después.
                  {d.saldoAFavorUsado > 0 && <><br />En el mes se usaron {money(d.saldoAFavorUsado)} de saldo (abonado este mes o antes) para pagar tratamientos: eso no suma, porque no es plata nueva.</>}</>} />
              <Kpi icon={Stethoscope} label="Prestaciones Clinicas Evolucionadas" value={money(d.recibidoOtros)} delta={v(d.recibidoOtros, mp?.dinero.recibidoOtros)} accent="#475569"
                sub="Pagos con dinero del mes a tratamientos de las demás carpetas (ortodoncia, operatoria, endodoncia, cirugía, convenios, etc.)." />
            </div>
            {d.recaudacion > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  {repartoRecibido.map(x => (
                    <div key={x.label} style={{ width: `${Math.max(0, ratio(x.valor, d.recaudacion) * 100)}%`, backgroundColor: x.color }} title={`${x.label}: ${money(x.valor)}`} />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-slate-600 tabular-nums">
                  {repartoRecibido.map((x, i) => (
                    <Fragment key={x.label}>
                      {i > 0 && <span className="text-slate-300">+</span>}
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: x.color }} /> {x.label} {money(x.valor)}
                      </span>
                    </Fragment>
                  ))}
                  <span className="text-slate-300">=</span>
                  <span className="font-bold text-slate-900">Total ingresado {money(d.recaudacion)}</span>
                </div>
              </div>
            )}

            {m.filtrado ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">La meta de ventas es de toda la clínica: quita el filtro de doctor para verla.</p>
            ) : (
              <MetaVentas venta={ventaMeta} proyeccion={proyeccionMeta} metas={CONFIG.METAS_VENTAS} esMesActual={esMesActual}
                diasRestantes={Math.max(0, dh.total - dh.transcurridos)}
                baseLabel={`${CONFIG.BASE_META_VENTAS === 'produccion' ? 'Generado' : 'Dinero recibido'} en ${MESES_LARGOS[mes - 1].toLowerCase()}, sin radiografías ni laboratorio${esMesActual && proyeccionMeta !== null ? ` · proyección al cierre ${money(proyeccionMeta)}` : ''}`}
                descuentos={CONFIG.BASE_META_VENTAS === 'produccion'
                  ? { total: d.produccion, partes: [['radiografías', d.produccionRx], ['laboratorio', d.laboratorioTotal]] }
                  : { total: d.recaudacion, partes: [['radiografías', d.recibidoRx], ['laboratorio', d.recibidoLab], ['RX y laboratorio pagados con saldo a favor', d.rxLabConSaldo]] }} />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="lg:col-span-4 space-y-4">
                <SectionTitle icon={Target} label="Ritmo y comparación" />
                <div>
                  {esMesActual && proyeccion !== null && (
                    <MiniStat label="Proyección al cierre" value={money(proyeccion)} hint={`Ritmo de ${dh.transcurridos} de ${dh.total} días hábiles (lun–sáb)`} />
                  )}
                  {esMesActual && (
                    <MiniStat label="Promedio por día hábil" value={money(ratio(d.recaudacion, dh.transcurridos))} />
                  )}
                  <MiniStat label={cortePrevio ? `${MESES[pm.mes - 1]} al día ${cortePrevio.getDate()}` : `${MESES[pm.mes - 1]} ${pm.anio}`} value={money(mp?.dinero.recaudacion || 0)}
                    delta={v(d.recaudacion, mp?.dinero.recaudacion)} />
                  {cortePrevio && <MiniStat label={`${MESES[pm.mes - 1]} completo`} value={money(hist.mesAnteriorCompleto)} />}
                  <MiniStat label={`${MESES[mes - 1]} ${anio - 1}${cortePrevio ? ` al día ${cortePrevio.getDate()}` : ''}`} value={hist.anioAnterior ? money(hist.anioAnterior) : '—'}
                    delta={hist.anioAnterior ? variacion(d.recaudacion, hist.anioAnterior) : null} texto={`vs. ${anio - 1}`} />
                  <MiniStat label="Ticket promedio" value={money(d.ticketPromedio)} delta={v(d.ticketPromedio, mp?.dinero.ticketPromedio)} hint="Generado ÷ pacientes atendidos" />
                </div>
              </Card>

              <Card className="lg:col-span-8">
                <SectionTitle icon={Activity} label="Dinero recibido · últimos 12 meses" />
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={hist.serie}>
                      <defs>
                        <linearGradient id="gradHistorial" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0d9488" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#0d9488" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700 }} />
                      <YAxis axisLine={false} tickLine={false} width={64} tickFormatter={(x: number) => moneyCorto(x)} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <Tooltip formatter={(val: any) => [money(Number(val)), 'Dinero recibido']} contentStyle={TOOLTIP_STYLE} />
                      <Area type="monotone" dataKey="value" stroke="#0d9488" strokeWidth={3} fill="url(#gradHistorial)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          </Seccion>

          {/* ── 02 DINERO ── */}
          <Seccion id="dinero" numero={2} titulo="Dinero: de dónde viene y a dónde va" subtitulo="Medios de pago, reparto entre doctores, laboratorio y clínica, y gastos.">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {([['Efectivo', d.medios.efectivo], ['Tarjeta', d.medios.tarjeta], ['Transferencia', d.medios.transferencia], ['Otros', d.medios.otro]] as [string, number][])
                .filter(([label, val]) => label !== 'Otros' || val > 0)
                .map(([label, val]) => (
                  <div key={label} className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{label}</p>
                    <p className="text-lg font-bold text-slate-800 mt-1 tabular-nums">{money(val)}</p>
                    <p className="text-[11px] font-bold text-teal-600 mt-1">{porcentaje(ratio(val, d.recaudacion), 0)} del total</p>
                  </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="flex flex-col">
                <SectionTitle icon={PieIcon} label="¿A dónde va lo generado?" />
                {reparto.length === 0 ? <EmptyState text="No se generó nada este mes." /> : (
                  <>
                    <div className="h-[200px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={reparto} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={2} dataKey="value" stroke="none">
                            {reparto.map((x, i) => <Cell key={x.name} fill={COLORES_REPARTO[['Honorarios médicos', 'Costo laboratorio', 'Margen clínica'].indexOf(x.name)] || COLORES_REPARTO[i]} />)}
                          </Pie>
                          <Tooltip formatter={(val: any) => money(Number(val))} contentStyle={TOOLTIP_STYLE} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-2 space-y-2">
                      {reparto.map(x => (
                        <div key={x.name} className="flex justify-between items-center text-xs font-bold text-slate-600">
                          <span className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORES_REPARTO[['Honorarios médicos', 'Costo laboratorio', 'Margen clínica'].indexOf(x.name)] }} />
                            {x.name}
                          </span>
                          <span className="text-slate-800 tabular-nums">{money(x.value)} · {porcentaje(ratio(x.value, d.produccion), 0)}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-[11px] text-slate-400">Estimado con el % de comisión de cada doctor y el tipo de reparto de cada prestación.</p>
                  </>
                )}
              </Card>

              <Card>
                <SectionTitle icon={Package} label="Honorarios, laboratorio, RX y saldo a favor" />
                <MiniStat label="Honorarios de lo generado" value={money(d.honorarios)} delta={v(d.honorarios, mp?.dinero.honorarios)} invertido hint="Parte del doctor sobre todo lo generado en el mes" />
                <MiniStat label="…listos para liquidar (100%)" value={money(d.honorariosLiquidables)} hint="Prestaciones pagadas y evolucionadas al 100%" />
                <MiniStat label="…esperando evolución" value={money(d.honorariosPendientesTerminar)} hint="Se pagan al doctor cuando la prestación esté evolucionada al 100%" />
                <MiniStat label="Liquidaciones pagadas en el mes" value={money(d.liquidacionesPagadas)} />
                <MiniStat label="Cobrado en trabajos con laboratorio" value={money(d.ventaConLab)} />
                <MiniStat label="Costo para laboratorio" value={money(d.lab)} delta={v(d.lab, mp?.dinero.lab)} invertido />
                <MiniStat label="Generado por radiografías (RX)" value={money(d.produccionRx)} />
                {d.reembolsoLabDoctores > 0 && <MiniStat label="…pagado por doctores (a reembolsar)" value={money(d.reembolsoLabDoctores)} />}
                {d.anticipos > 0 && <MiniStat label="Ingresado a saldo a favor" value={`${money(d.anticipos)} (${d.anticiposN})`} hint="Entra a caja hoy; cuenta como generado cuando se usa en una prestación" />}
                {d.saldoAFavorUsado > 0 && <MiniStat label="Saldo a favor usado en prestaciones" value={money(d.saldoAFavorUsado)} />}
              </Card>

              <Card>
                <SectionTitle icon={FileText} label="Egresos y gastos" extra={<span className="text-base font-bold text-rose-600 tabular-nums">{money(d.egresos)}</span>} />
                {m.filtrado ? <EmptyState text="Los gastos son de toda la clínica; quita el filtro de doctor para verlos." /> : (
                  <>
                    <BarList items={d.egresosPorCategoria} color="bg-rose-400" vacio="No hay egresos registrados este mes." />
                    {d.recaudacion > 0 && d.egresos > 0 && (
                      <p className="mt-4 text-[11px] text-slate-400">Los gastos equivalen al {porcentaje(ratio(d.egresos, d.recaudacion), 0)} de lo recaudado.</p>
                    )}
                  </>
                )}
              </Card>
            </div>

            {!m.filtrado && (
              <div id="cajas" className="scroll-mt-6">
                <Card>
                  <SectionTitle icon={Wallet} label="Conciliación de cajas"
                    extra={<span className={`text-sm font-bold tabular-nums ${Math.abs(m.cajas.diferenciaTotal) < 1000 ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {Math.abs(m.cajas.diferenciaTotal) < 1000 ? 'Todo cuadra' : `Diferencia ${money(m.cajas.diferenciaTotal)}`}
                    </span>} />
                  <p className="text-[11px] text-slate-500 mb-4">Lo declarado al cerrar (sin el fondo de apertura) comparado con los pagos registrados en esa caja.</p>
                  {m.cajas.conciliacion.length === 0 ? <EmptyState text="No hubo cajas este mes." /> : (
                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[560px] text-xs">
                        <thead>
                          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
                            <th className="px-2 py-2">Fecha</th><th className="px-2 py-2">Responsable</th>
                            <th className="px-2 py-2 text-right">Declarado</th><th className="px-2 py-2 text-right">Pagos registrados</th><th className="px-2 py-2 text-right">Diferencia</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {m.cajas.conciliacion.filter(c => c.diferencia === null || Math.abs(c.diferencia) >= 1000).map(c => (
                            <tr key={c.id}>
                              <td className="px-2 py-2 font-bold text-slate-700">{new Date(c.fecha).toLocaleDateString('es-CL', { weekday: 'short', day: '2-digit', month: '2-digit' })}</td>
                              <td className="px-2 py-2 text-slate-600">{c.responsable}</td>
                              <td className="px-2 py-2 text-right tabular-nums">{c.declarado === null ? <span className="text-amber-600 font-bold">Sin cerrar</span> : money(c.declarado)}</td>
                              <td className="px-2 py-2 text-right tabular-nums">{money(c.pagos)}</td>
                              <td className={`px-2 py-2 text-right font-bold tabular-nums ${c.diferencia === null ? 'text-slate-300' : c.diferencia < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                                {c.diferencia === null ? '—' : `${c.diferencia > 0 ? '+' : ''}${money(c.diferencia)}`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="px-2 pt-3 text-[11px] text-slate-400">
                        {m.cajas.conciliacion.filter(c => c.diferencia !== null && Math.abs(c.diferencia) < 1000).length} cajas cuadradas no se muestran.
                        {m.cajas.pagosFueraDeCaja > 0 && ` Pagos registrados sin caja: ${money(m.cajas.pagosFueraDeCaja)}.`}
                      </p>
                    </div>
                  )}
                </Card>
              </div>
            )}
          </Seccion>

          {/* ── 03 DOCTORES ── */}
          <Seccion id="doctores" numero={3} titulo="Doctores" subtitulo="Lo generado por cada profesional, cuánto está listo para liquidar y el uso de su agenda. Toca un doctor para ver solo sus números.">
            <Card>
              <SectionTitle icon={Stethoscope} label="¿A dónde va lo generado por cada doctor?" />
              {doctoresGrafico.length === 0 ? <EmptyState text="No hay nada generado este mes." /> : (
                <div className="w-full" style={{ height: 70 + doctoresGrafico.length * 44 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={doctoresGrafico} layout="vertical" margin={{ left: 10, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis type="number" tickFormatter={(x: number) => moneyCorto(x)} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis dataKey="nombre" type="category" axisLine={false} tickLine={false} width={130} tick={{ fontSize: 10, fontWeight: 700, fill: '#334155' }} />
                      <Tooltip formatter={(val: any) => money(Number(val))} cursor={{ fill: '#f8fafc' }} contentStyle={TOOLTIP_STYLE} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: '11px', fontWeight: 'bold', paddingTop: '10px' }} />
                      <Bar dataKey="honorarios" name="Honorarios doctor" stackId="a" fill="#0d9488" maxBarSize={28} />
                      <Bar dataKey="lab" name="Laboratorio" stackId="a" fill="#b45309" maxBarSize={28} />
                      <Bar dataKey="clinica" name="Margen clínica" stackId="a" fill="#38bdf8" radius={[0, 4, 4, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card>
              <SectionTitle icon={Users} label="Comparación por doctor" extra={filtroDoc && (
                <button type="button" onClick={() => setFiltroDoc(null)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200"><X size={12} /> Quitar filtro</button>
              )} />
              {m.doctores.length === 0 ? <EmptyState text="Sin datos de doctores este mes." /> : (
                <div className="overflow-x-auto -mx-2">
                  <table className="w-full min-w-[1080px] text-xs">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
                        <th className="px-2 py-2">Doctor</th>
                        <th className="px-2 py-2 text-right" title="Todo lo cobrado en sus prestaciones este mes">Generado</th>
                        <th className="px-2 py-2 text-right" title="Pagado y evolucionado al 100%: listo para liquidar">Evol. 100%</th>
                        <th className="px-2 py-2 text-right">RX</th>
                        <th className="px-2 py-2 text-right">Honorarios</th>
                        <th className="px-2 py-2 text-right">Margen clínica</th>
                        <th className="px-2 py-2 text-right">Pacientes</th>
                        <th className="px-2 py-2 text-right" title="Horas agendadas ÷ horas disponibles">Ocupación</th>
                        <th className="px-2 py-2 text-right" title="Horas disponibles sin pacientes que todavía se pueden llenar">Libres (quedan)</th>
                        <th className="px-2 py-2 text-right" title="Generado por hora de sillón usada">Valor hora</th>
                        <th className="px-2 py-2 text-right">No asistió</th>
                        <th className="px-2 py-2 text-right">Espera</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {m.doctores.map(x => (
                        <tr key={x.userId} onClick={() => x.userId !== 'sin-asignar' && setFiltroDoc(filtroDoc === x.userId ? null : x.userId)}
                          className={`${x.userId !== 'sin-asignar' ? 'cursor-pointer hover:bg-slate-50' : ''} ${filtroDoc === x.userId ? 'bg-teal-50' : ''}`}>
                          <td className="px-2 py-2.5">
                            <p className="font-bold text-slate-800">{x.nombre}{!x.activo && <span className="ml-1 text-[11px] text-slate-400">(inactivo)</span>}</p>
                            <p className="text-[11px] text-slate-400">{x.especialidad}</p>
                          </td>
                          <td className="px-2 py-2.5 text-right font-bold tabular-nums">{money(x.produccion)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-emerald-700 font-bold">{money(x.liquidable)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-indigo-600">{x.rx > 0 ? money(x.rx) : '—'}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-600">{money(x.honorarios)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-slate-600">{money(x.clinica)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{x.pacientes}</td>
                          <td className="px-2 py-2.5 text-right">
                            {x.ocupacion === null ? <span className="text-slate-300">—</span> : (
                              <span className={`font-bold tabular-nums ${x.ocupacion < 0.6 ? 'text-rose-500' : x.ocupacion >= 0.9 ? 'text-emerald-600' : 'text-slate-700'}`}>{porcentaje(x.ocupacion, 0)}</span>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{x.minLibresFuturos > 0 ? horas(x.minLibresFuturos) : '—'}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{x.valorHora === null ? '—' : money(x.valorHora)}</td>
                          <td className={`px-2 py-2.5 text-right tabular-nums ${x.noAsiste > 0 ? 'text-rose-500 font-bold' : ''}`}>{x.noAsiste}{x.citasPasadas ? <span className="text-[11px] text-slate-400"> / {x.citasPasadas}</span> : null}</td>
                          <td className={`px-2 py-2.5 text-right tabular-nums ${x.espera !== null && x.espera > 15 ? 'text-amber-600 font-bold' : ''}`}>{x.espera === null ? '—' : `${Math.round(x.espera)} min`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </Seccion>

          {/* ── 04 VENTAS ── */}
          <Seccion id="ventas" numero={4} titulo="Qué se vende" subtitulo="Categorías, tratamientos y pacientes que más aportan.">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card><SectionTitle icon={Layers} label="Ventas por categoría" /><BarList items={m.ventas.categorias} /></Card>
              <Card>
                <SectionTitle icon={Activity} label="Tratamientos con más ingresos" />
                <BarList items={m.ventas.tratamientos.map(t => ({ name: limpiarNombrePrestacion(t.name), value: t.value, sub: `${t.cantidad} ${t.cantidad === 1 ? 'prestación' : 'prestaciones'}` }))} />
              </Card>
              <Card><SectionTitle icon={Stethoscope} label="Generado por especialidad" /><BarList items={m.ventas.especialidades} color="bg-sky-500" /></Card>
              <Card><SectionTitle icon={Users} label="Pacientes con mayor facturación" /><BarList items={m.ventas.topPacientes} color="bg-slate-700" /></Card>
            </div>
          </Seccion>

          {/* ── 05 COMERCIAL Y PACIENTES ── */}
          <Seccion id="comercial" numero={5} titulo="Ventas por cerrar y pacientes" subtitulo="Dónde está la plata que todavía no entra. Usa el botón de WhatsApp para contactar.">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card>
                <SectionTitle icon={FileText} label="Presupuestos del mes" />
                <MiniStat label="Creados" value={m.comercial.creados} delta={v(m.comercial.creados, mp?.comercial.creados)} />
                <MiniStat label="Aprobados o con abono" value={m.comercial.aprobados} delta={v(m.comercial.aprobados, mp?.comercial.aprobados)} />
                <MiniStat label="Conversión" value={porcentaje(m.comercial.conversion, 0)} negativo={m.comercial.creados >= 5 && m.comercial.conversion < 0.4} />
                <MiniStat label="Monto cotizado" value={money(m.comercial.montoCotizado)} />
                <MiniStat label="Monto aprobado" value={money(m.comercial.montoAprobado)} />
                <MiniStat label="Días hasta el primer pago" value={m.comercial.diasAprobacion === null ? '—' : `${Math.round(m.comercial.diasAprobacion * 10) / 10} días`} />
              </Card>
              <Card>
                <SectionTitle icon={AlertTriangle} label="Presupuestos por cerrar" extra={<span className="text-sm font-bold text-amber-600 tabular-nums">{money(totalPorCerrarFiltrado)}</span>} />
                <p className="text-[11px] text-slate-500 mb-3">Cargados en los últimos {CONFIG.DIAS_PRESUPUESTO_POR_CERRAR} días, desde {money(CONFIG.MONTO_MIN_POR_CERRAR)}, sin aprobar ni abonar (sin radiografías ni evaluaciones). Ordenados por valor.</p>
                <div className="mb-3">
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 mb-1.5">Última visita del paciente</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TRAMOS_ANTIGUEDAD.map(t => {
                      const n = conteoTramo(t.id)
                      const activo = tramoPorCerrar === t.id
                      return (
                        <button key={t.id} type="button" onClick={() => setTramoPorCerrar(t.id)} disabled={!n && !activo}
                          className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${activo ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                          {t.texto} <span className={activo ? 'text-slate-300' : 'text-slate-400'}>{n}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
                <ListaContactos filas={contactosPorCerrar} vacio={tramoPorCerrar === 'todos' ? 'No hay presupuestos pendientes.' : 'No hay presupuestos en este rango.'} />
              </Card>
              <Card>
                <SectionTitle icon={DollarSign} label="Saldos por cobrar" extra={<span className="text-sm font-bold text-amber-600 tabular-nums">{money(listas.totalPorCobrar)}</span>} />
                <p className="text-[11px] text-slate-500 mb-3">Prestaciones ya realizadas que no están pagadas completas. Lo planificado y no hecho no cuenta como deuda.</p>
                <ListaContactos filas={contactosPorCobrar} vacio="No hay saldos pendientes." />
              </Card>
            </div>

            <div id="pacientes" className="grid grid-cols-1 lg:grid-cols-3 gap-6 scroll-mt-6">
              <Card>
                <SectionTitle icon={UserPlus} label="Pacientes" />
                <MiniStat label="Atendidos" value={m.pacientes.atendidos} delta={v(m.pacientes.atendidos, mp?.pacientes.atendidos)} hint="Pacientes con atención o pago en el mes" />
                <MiniStat label="Fichas nuevas creadas" value={m.pacientes.nuevos} delta={v(m.pacientes.nuevos, mp?.pacientes.nuevos)} />
                <MiniStat label="Nuevos atendidos" value={m.pacientes.nuevosAtendidos} />
                <MiniStat label="Recurrentes" value={m.pacientes.recurrentes} />
                <MiniStat label="Tasa de retorno" value={porcentaje(m.pacientes.tasaRetorno, 0)} hint="Atendidos que ya eran pacientes antes de este mes" />
                <MiniStat label="Costo por paciente nuevo" value={m.pacientes.costoPorNuevo === null ? '—' : money(m.pacientes.costoPorNuevo)} hint="Egresos de Marketing ÷ fichas nuevas" />
              </Card>
              <Card className="lg:col-span-2">
                <SectionTitle icon={Users} label="Pacientes para recontactar" extra={<span className="text-sm font-bold text-teal-700 tabular-nums">{listas.recontactar.length}</span>} />
                <p className="text-[11px] text-slate-500 mb-3">
                  Atendidos hace {CONFIG.MESES_INACTIVO_DESDE}–{CONFIG.MESES_INACTIVO_HASTA} meses, sin cita agendada desde entonces. Los más recientes primero (más fáciles de recuperar).
                </p>
                <ListaContactos filas={contactosRecontactar} vacio="No hay pacientes inactivos en ese rango." total={contactosRecontactar.length} />
              </Card>
            </div>
          </Seccion>

          {/* ── 06 AGENDA ── */}
          <Seccion id="agenda" numero={6} titulo="Agenda y operación" subtitulo="Uso del tiempo de sillón, ausencias y espera.">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card>
                <SectionTitle icon={Clock} label="Rendimiento de agenda" />
                <MiniStat label="Ocupación" value={a.ocupacion === null ? '—' : porcentaje(a.ocupacion, 0)} delta={mp?.agenda.ocupacion != null && a.ocupacion !== null ? variacion(a.ocupacion, mp.agenda.ocupacion) : null}
                  hint="Horas agendadas ÷ horas disponibles (disponibilidad − bloqueos)" />
                <MiniStat label="Horas libres sin usar" value={horas(a.minLibresPasados)} negativo={a.minLibresPasados > 0} hint="Días que ya pasaron" />
                {a.minLibresFuturos > 0 && <MiniStat label="Horas libres que quedan" value={horas(a.minLibresFuturos)} hint="Desde hoy hasta fin de mes" />}
                <MiniStat label="Valor de una hora de sillón" value={a.valorHora === null ? '—' : money(a.valorHora)} />
                <MiniStat label={cortePrevio ? 'Citas a la fecha' : 'Citas'} value={a.citas} delta={v(a.citas, mp?.agenda.citas)} />
                {a.citasFuturas > 0 && <MiniStat label="Citas agendadas que quedan" value={a.citasFuturas} />}
                <MiniStat label="No asistieron" value={`${a.noAsiste} (${porcentaje(a.tasaAusencia)})`} negativo={a.tasaAusencia >= 0.08}
                  delta={mp ? variacion(a.tasaAusencia, mp.agenda.tasaAusencia) : null} invertido />
                <MiniStat label="Horas perdidas por ausencias" value={horas(a.minPerdidosAusencia)} negativo={a.minPerdidosAusencia > 0} />
                <MiniStat label="Anuladas" value={`${a.canceladas} (${porcentaje(a.tasaCancelacion)})`} />
                <MiniStat label="Espera promedio" value={a.espera === null ? '—' : `${Math.round(a.espera)} min`} negativo={a.espera !== null && a.espera > 15} />
                <MiniStat label="Citas por la web" value={`${a.citasWeb} (${porcentaje(ratio(a.citasWeb, a.citas), 0)})`} />
                {a.webPendientes > 0 && <MiniStat label="Citas web sin confirmar" value={a.webPendientes} negativo />}
              </Card>
              <Card className="lg:col-span-2 space-y-5">
                <div>
                  <SectionTitle icon={Clock} label="Demanda por hora" />
                  {a.demandaPorHora.length === 0 ? <EmptyState text="Sin citas este mes." /> : (
                    <div className="h-[200px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={a.demandaPorHora}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700 }} />
                          <YAxis axisLine={false} tickLine={false} width={30} allowDecimals={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                          <Tooltip formatter={(val: any) => [val, 'Citas']} cursor={{ fill: '#f8fafc' }} contentStyle={TOOLTIP_STYLE} />
                          <Bar dataKey="value" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={36} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div><SectionTitle icon={Calendar} label="Citas por día de la semana" /><BarList items={a.citasPorDia} formato="count" color="bg-sky-500" /></div>
                  <div><SectionTitle icon={TrendingUp} label="Generado por día de la semana" /><BarList items={m.ventas.produccionPorDia} /></div>
                </div>
              </Card>
            </div>
          </Seccion>

          {/* ── 07 REAGENDAMIENTO POR ENLACE ── */}
          <SeccionReagendamiento numero={7} anio={anio} mes={mes} filtroDoc={filtroDoc} profesionales={profesionales} />
        </div>
      </div>

      {/* ── QUÉ HACER ESTE MES (modal) ── */}
      <Modal abierto={showDecisiones} onCerrar={() => setShowDecisiones(false)}>
        <PanelDecisiones key={`${anio}-${mes}-${filtroDoc}`} decisiones={decisiones} onIr={irA} onCerrar={() => setShowDecisiones(false)} />
      </Modal>

      {/* ── LEYENDA ── */}
      {showLegend && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="leyenda-panel" onClick={() => setShowLegend(false)}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 id="leyenda-panel" className="text-lg font-bold text-slate-900">Leyenda del panel</h2>
                <p className="mt-1 text-xs text-slate-500">Qué significa cada indicador y de dónde sale.</p>
              </div>
              <button type="button" onClick={() => setShowLegend(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Cerrar leyenda"><X size={18} /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <LegendItem title="Total ingresado" text="Todo lo que entró a caja en el mes (efectivo, tarjeta, transferencia), incluidos los abonos a saldo a favor. No incluye el fondo de apertura de caja ni lo pagado usando saldo a favor (esa plata ya se contó cuando entró). Se forma así: RX + Laboratorio + Abonos a saldo a favor + Otros tratamientos. El detalle pago por pago está en la hoja 'De dónde viene el total' del Excel." />
              <LegendItem title="Generado en el mes" text="Todo lo cobrado en el mes en prestaciones (más atenciones directas), estén terminadas o no. Incluye lo pagado con saldo a favor." />
              <LegendItem title="Pagado y evolucionado 100%" text="Parte de lo generado cuya prestación ya está pagada completa y evolucionada al 100%. Es lo que se puede liquidar a los doctores (misma regla que la liquidación)." />
              <LegendItem title="En proceso" text="Parte de lo generado cuya prestación todavía no está evolucionada al 100% o no está pagada completa. Pasa a 'evolucionado 100%' cuando se cumplen ambas cosas." />
              <LegendItem title="Radiografías (RX)" text="Lo pagado con dinero del mes en prestaciones de la carpeta RADIOGRAFIAS. Las promociones que incluyen una RX (ej. limpieza + bite wing) no se cuentan aquí. Las RX pagadas con saldo a favor se muestran aparte (total RX), porque esa plata entró como abono." />
              <LegendItem title="Laboratorio" text="Todo lo pagado con dinero del mes en prestaciones de la carpeta Laboratorios (insumos, cepillos, trabajos de laboratorio, etc.). En prestaciones de otras carpetas, solo su costo de laboratorio, proporcional a lo pagado. Lo pagado con saldo a favor se muestra aparte en 'total laboratorio'. Es distinto del 'Costo para laboratorio' de la sección 2, que es solo lo que se le paga al laboratorio." />
              <LegendItem title="Abonos a saldo a favor" text="Pagos que entraron a caja sin asignarse a ningún tratamiento: el paciente deja plata para usarla después. Cuando la usa, ese pago no vuelve a sumar al total, porque no es plata nueva." />
              <LegendItem title="Otros tratamientos" text="Pagos con dinero del mes a tratamientos de las demás carpetas (no RADIOGRAFIAS ni Laboratorios). Si alguno tiene costo de laboratorio cargado, ese costo se cuenta en Laboratorio." />
              <LegendItem title="Honorarios" text={`Parte del doctor según su % de comisión o el reparto de la prestación (100% doctor, 100% clínica o % forzado), calculada ${CONFIG.HONORARIO_SOBRE_NETO_DE_LAB ? "sobre lo pagado menos laboratorio" : "sobre el pago completo (igual que la Liquidación); si el doctor pagó el laboratorio, se le reembolsa aparte"}.`} />
              <LegendItem title="Margen clínica" text="Generado − honorarios − laboratorio." />
              <LegendItem title="Utilidad estimada" text={CONFIG.HONORARIOS_INCLUIDOS_EN_EGRESOS ? 'Dinero recibido − laboratorio − egresos (los honorarios ya están en egresos).' : 'Dinero recibido − honorarios − laboratorio − egresos.'} />
              <LegendItem title="Por cobrar" text="Prestaciones ya realizadas (o con avance) cuyo precio pactado no está pagado completo. Mismo cálculo que la 'deuda realizada' de la ficha de tratamiento." />
              <LegendItem title="Proyección" text="Dinero recibido dividido por los días hábiles transcurridos (lunes a sábado), multiplicada por los días hábiles del mes." />
              <LegendItem title="Conciliación de cajas" text="Monto de cierre menos fondo de apertura, comparado con los pagos registrados en esa caja. Una diferencia indica cobros sin registrar o errores de cierre." />
              <LegendItem title="Comparaciones" text="En el mes en curso, todo se compara con el mes anterior cortado en el mismo día y hora (ej. 1–8 de octubre vs. 1–8 de septiembre). En meses cerrados, mes completo vs. mes completo." />
              <LegendItem title="Ocupación" text="Minutos agendados ÷ minutos disponibles (disponibilidad − bloqueos) de los días ya transcurridos. No cuenta citas anuladas ni citas web sin confirmar." />
              <LegendItem title="Valor de una hora de sillón" text="Generado ÷ horas agendadas ya transcurridas (sin contar ausencias). Sirve para estimar cuánto vale llenar una hora libre." />
              <LegendItem title="Tasa de ausencia" text="Citas marcadas como 'No asistió' ÷ citas que ya debían ocurrir (sin anuladas)." />
              <LegendItem title="Conversión" text="Presupuestos creados en el mes que ya fueron aprobados o tienen abonos." />
              <LegendItem title="Presupuestos por cerrar" text={`Presupuestos cargados en los últimos ${CONFIG.DIAS_PRESUPUESTO_POR_CERRAR} días sin aprobar ni abonar. El filtro "Última visita" cuenta desde la última cita atendida del paciente; si nunca ha venido, desde la fecha del presupuesto. "Sistema anterior": presupuestos traídos en el cambio de sistema, de pacientes que no han venido desde entonces (no se sabe la fecha original).`} />
              <LegendItem title="Pacientes para recontactar" text={`Atendidos hace ${CONFIG.MESES_INACTIVO_DESDE} a ${CONFIG.MESES_INACTIVO_HASTA} meses sin ninguna cita posterior.`} />
              <LegendItem title="Tasa de retorno" text="Pacientes atendidos este mes cuya ficha se creó antes del mes." />
              <LegendItem title="Qué hacer este mes" text="Recomendaciones automáticas. El potencial es una estimación para priorizar, no una promesa." />
            </div>
          </div>
        </div>
      )}
    </div>
    </TextoComparacion.Provider>
  )
}
