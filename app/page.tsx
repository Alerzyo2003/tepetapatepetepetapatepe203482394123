'use client'
import { useState, useEffect, ReactNode } from 'react'
import { useRole } from '@/app/hooks/useRole'
import { supabase } from '@/lib/supabase' // Asegúrate de que esta ruta sea correcta
import {
  Loader2, Users, Wallet, Stethoscope, BarChart3, ArrowUpRight,
  Clock, CalendarDays, LayoutGrid, CheckCircle2, TrendingUp, TrendingDown,
  BellRing, ChevronRight, Search, History, Coins, Armchair, Plus, CalendarCheck
} from 'lucide-react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { obtenerFinanzasPacientes } from '@/app/agenda/_components/data'

const GOLD = '#0596AF'

type CitaHoy = {
  id: string
  inicio: string
  fin: string
  motivo: string | null
  estado: string
  estado_confirmacion: string
  llegada_confirmada: boolean
  hora_inicio_atencion: string | null
  hora_fin_atencion: string | null
  profesional_id: string | null
  pacientes: { id: string; nombre: string; apellido: string } | null
}

type Notificacion = {
  id: string
  tipo: 'pago' | 'cita' | 'stock' | 'cumpleanos'
  texto: string
  detalle: string
}

const PALETA_DOCTORES = ['#3B82F6', '#10B981', '#8B5CF6', '#94A3B8', '#F59E0B', '#EC4899']

export default function WelcomeDashboard() {
  const { rol, isAdmin, isRecepcionista, isDentista, cargando } = useRole()
  const [mounted, setMounted] = useState(false)
  const [fechaHora, setFechaHora] = useState(new Date())
  const [datosListos, setDatosListos] = useState(false)
  const ESTADOS_CONFIRMADOS = ['confirmado_tel', 'en_espera', 'atendiendose', 'atendido']
  const [nombreUsuario, setNombreUsuario] = useState<string>('')
  const [pacienteReciente, setPacienteReciente] = useState<any>(null)
  const [agendaHoy, setAgendaHoy] = useState<CitaHoy[]>([])
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([])
  const [pendientes, setPendientes] = useState(0)
  const [porCobrarHoy, setPorCobrarHoy] = useState<{ total: number; pacientes: { id: string; nombre: string; monto: number }[] }>({ total: 0, pacientes: [] })
  const [resumenTurno, setResumenTurno] = useState({ total: 0, atendidos: 0, restantes: 0 })
  const [stats, setStats] = useState({
    pacientes: 0, pacientesVar: 0,
    ingresos: 0, ingresosVar: 0,
    horas: 0, horasVar: 0,
    confirmadas: 0, confirmadasVar: 0,
  })

  useEffect(() => {
    setMounted(true)
    const timer = setInterval(() => setFechaHora(new Date()), 60000)
    if (!cargando) fetchWidgetData()

    return () => clearInterval(timer)
  }, [cargando])

  function pctChange(actual: number, anterior: number) {
    if (!anterior) return actual > 0 ? 100 : 0
    return Math.round(((actual - anterior) / anterior) * 100)
  }

  async function fetchWidgetData() {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data: perfil } = await supabase
        .from('perfiles')
        .select('nombre_completo')
        .eq('id', user.id)
        .single()
      if (perfil?.nombre_completo) setNombreUsuario(perfil.nombre_completo)

      const hoy = new Date()
      const ayer = new Date(hoy)
      ayer.setDate(ayer.getDate() - 1)

      const rango = (d: Date) => ({
        inicio: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).toISOString(),
        fin: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59).toISOString(),
      })
      const rHoy = rango(hoy)
      const rAyer = rango(ayer)

      // ---- Última ficha visitada -------------------------------------
      const { data: citaReciente } = await supabase
        .from('citas')
        .select('paciente_id, pacientes(id, nombre, apellido, rut)')
        .eq('creado_por', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single()
      if (citaReciente && citaReciente.pacientes) setPacienteReciente(citaReciente.pacientes)

      // ---- Citas de hoy (agenda) --------------------------------------
      let queryHoy = supabase
        .from('citas')
        .select('id, inicio, fin, motivo, estado, estado_confirmacion, llegada_confirmada, hora_inicio_atencion, hora_fin_atencion, profesional_id, pacientes(id, nombre, apellido)')
        .gte('inicio', rHoy.inicio)
        .lte('inicio', rHoy.fin)
        .neq('estado', 'cancelada')
        .order('inicio', { ascending: true })

      if (isDentista && !isAdmin) queryHoy = queryHoy.eq('profesional_id', user.id)

      const { data: citasHoyData } = await queryHoy
      const citasHoy = (citasHoyData || []).map((c: any) => ({
        ...c,
        pacientes: Array.isArray(c.pacientes) ? c.pacientes[0] : c.pacientes,
      })) as CitaHoy[]
      setAgendaHoy(citasHoy)

      // ---- Por cobrar de los pacientes de hoy (solo lectura, mismo cálculo que la agenda) ----
      if (isAdmin || isRecepcionista) {
        const idsPac = [...new Set(citasHoy.map(c => c.pacientes?.id).filter(Boolean) as string[])]
        try {
          const fin = await obtenerFinanzasPacientes(idsPac)
          const lista = idsPac
            .map(pid => {
              const p = citasHoy.find(c => c.pacientes?.id === pid)?.pacientes
              return { id: pid, nombre: ((p?.nombre || '') + ' ' + (p?.apellido || '')).trim(), monto: fin[pid]?.deuda_realizada || 0 }
            })
            .filter(x => x.monto > 0)
            .sort((a, b) => b.monto - a.monto)
          setPorCobrarHoy({ total: lista.reduce((t, x) => t + x.monto, 0), pacientes: lista })
        } catch (e) { console.error('Error calculando por cobrar:', e) }
      }

      const confirmadasHoy = citasHoy.filter(c => ESTADOS_CONFIRMADOS.includes(c.estado)).length
const pendientesHoy = citasHoy.filter(c => c.estado === 'programada').length
      const horasHoy = citasHoy.reduce((acc, c) => acc + (new Date(c.fin).getTime() - new Date(c.inicio).getTime()) / 3600000, 0)
      setPendientes(pendientesHoy)

      if (isDentista) {
        const atendidos = citasHoy.filter(c => c.estado === 'atendido' || c.hora_fin_atencion).length
        setResumenTurno({ total: citasHoy.length, atendidos, restantes: citasHoy.length - atendidos })
      }

      // ---- Comparativo de ayer (solo métricas clínica-wide) -----------
      if (isAdmin || isRecepcionista) {
        const { data: citasAyerData } = await supabase
          .from('citas')
          .select('inicio, fin, estado_confirmacion, estado') // <-- Agregado
          .gte('inicio', rAyer.inicio)
          .lte('inicio', rAyer.fin)
          .neq('estado', 'cancelada')
        const citasAyer = citasAyerData || []
        const confirmadasAyer = citasAyer.filter(c => ESTADOS_CONFIRMADOS.includes(c.estado)).length
        const horasAyer = citasAyer.reduce((acc, c) => acc + (new Date(c.fin).getTime() - new Date(c.inicio).getTime()) / 3600000, 0)

        const { data: pagosHoyData } = await supabase
          .from('pagos').select('monto')
          .gte('fecha_pago', rHoy.inicio).lte('fecha_pago', rHoy.fin).or('estado.is.null,estado.neq.Anulado').neq('metodo_pago', 'Saldo a Favor')
        const { data: pagosAyerData } = await supabase
          .from('pagos').select('monto')
          .gte('fecha_pago', rAyer.inicio).lte('fecha_pago', rAyer.fin).or('estado.is.null,estado.neq.Anulado').neq('metodo_pago', 'Saldo a Favor')

        const ingresosHoy = (pagosHoyData || []).reduce((a, p) => a + Number(p.monto || 0), 0)
        const ingresosAyer = (pagosAyerData || []).reduce((a, p) => a + Number(p.monto || 0), 0)

        setStats({
          pacientes: citasHoy.length,
          pacientesVar: pctChange(citasHoy.length, citasAyer.length),
          ingresos: ingresosHoy,
          ingresosVar: pctChange(ingresosHoy, ingresosAyer),
          horas: Math.round(horasHoy),
          horasVar: pctChange(horasHoy, horasAyer),
          confirmadas: confirmadasHoy,
          confirmadasVar: pctChange(confirmadasHoy, confirmadasAyer),
        })

        // ---- Notificaciones -------------------------------------------
        const notifs: Notificacion[] = []

        const { data: ultimoPago } = await supabase
          .from('pagos').select('monto, fecha_pago')
          .order('fecha_pago', { ascending: false }).limit(1).single()
        if (ultimoPago) {
          notifs.push({
            id: 'pago', tipo: 'pago',
            texto: 'Pago recibido',
            detalle: `$${Number(ultimoPago.monto).toLocaleString('es-CL')}`,
          })
        }

        const ultimaConfirmada = citasHoy
            .filter(c => ESTADOS_CONFIRMADOS.includes(c.estado))
          .sort((a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime())[0]
        if (ultimaConfirmada && ultimaConfirmada.pacientes) {
          notifs.push({
            id: 'cita', tipo: 'cita',
            texto: 'Cita confirmada',
            detalle: `${ultimaConfirmada.pacientes.nombre} ${ultimaConfirmada.pacientes.apellido} · ${new Date(ultimaConfirmada.inicio).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}`,
          })
        }

        const { data: stockBajo } = await supabase
          .from('inventario_productos')
          .select('nombre, stock_actual, stock_seguridad')
          .lte('stock_actual', 5)
          .order('stock_actual', { ascending: true })
          .limit(1)
        if (stockBajo && stockBajo.length > 0) {
          notifs.push({
            id: 'stock', tipo: 'stock',
            texto: 'Inventario bajo',
            detalle: `${stockBajo[0].nombre} · quedan ${stockBajo[0].stock_actual}`,
          })
        }

        setNotificaciones(notifs)
      }
    } catch (error) {
      console.error('Error cargando widgets:', error)
    } finally {
      setDatosListos(true)
    }
  }

  function capitalizar(texto: string) {
    if (!texto) return texto
    return texto.charAt(0).toUpperCase() + texto.slice(1).toLowerCase()
  }

  const getSaludo = () => {
    const hora = fechaHora.getHours()
    if (hora < 12) return 'Buenos días'
    if (hora < 19) return 'Buenas tardes'
    return 'Buenas noches'
  }

  const getRolTitle = () => {
    if (isAdmin) return 'Administrador General'
    if (isDentista) return 'Especialista'
    if (isRecepcionista) return 'Recepción'
    return rol || 'Usuario'
  }

  const getAccesosRapidos = () => {
    const accesos: { titulo: string; desc: string; icono: ReactNode; href: string }[] = []

    if (isAdmin || isRecepcionista) {
      accesos.push({ titulo: 'Nuevo Paciente', desc: 'Registrar ficha clínica', icono: <Users size={22} />, href: '/pacientes/nuevo' })
      accesos.push({ titulo: 'Nueva Cita', desc: 'Agendar paciente', icono: <CalendarDays size={22} />, href: '/semana' })
      accesos.push({ titulo: 'Caja y Pagos', desc: 'Gestión de ingresos', icono: <Wallet size={22} />, href: '/cajas' })
      accesos.push({ titulo: isAdmin ? 'Reportes' : 'Diario Global', desc: isAdmin ? 'Estadísticas y análisis' : 'Disponibilidad de doctores', icono: isAdmin ? <BarChart3 size={22} /> : <LayoutGrid size={22} />, href: isAdmin ? '/reportes/desempeno' : '/semana' })
    } else if (isDentista) {
      accesos.push({ titulo: 'Mi Agenda', desc: 'Citas y pacientes del día', icono: <CalendarDays size={22} />, href: '/agenda' })
      accesos.push({ titulo: 'Buscar Ficha', desc: 'Historial y evolución', icono: <Search size={22} />, href: '/pacientes' })
    }

    return accesos
  }

  const getBadge = (c: CitaHoy) => {
    if (c.hora_fin_atencion || c.estado === 'atendido')
      return { label: 'ATENDIDA', className: 'text-emerald-700 bg-emerald-50 border-emerald-100' }
    if (c.hora_inicio_atencion)
      return { label: 'EN CURSO', className: 'text-blue-700 bg-blue-50 border-blue-100' }
    if (c.llegada_confirmada)
      return { label: 'EN ESPERA', className: 'text-amber-700 bg-amber-50 border-amber-100' }
    if (c.estado === 'confirmado_tel')
          return { label: 'CONFIRMADA', className: 'text-blue-700 bg-blue-50 border-blue-100' }
    if (c.estado === 'no_asiste')
      return { label: 'NO ASISTIÓ', className: 'text-red-700 bg-red-50 border-red-100' }
    return { label: 'PENDIENTE', className: 'text-slate-500 bg-slate-50 border-slate-200' }
  }

  const colorDoctor = (id: string | null) => {
    if (!id) return PALETA_DOCTORES[3]
    let hash = 0
    for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash)
    return PALETA_DOCTORES[Math.abs(hash) % PALETA_DOCTORES.length]
  }

  if (!mounted || cargando || !datosListos) return (
    <main className="min-h-screen bg-[#F4F6F9] p-4 md:p-8" aria-busy="true" aria-label="Cargando inicio">
      <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start animate-pulse">
        <div className="space-y-6">
          <div className="h-44 rounded-3xl bg-slate-300/60" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">{[0, 1, 2].map(k => <div key={k} className="h-28 rounded-2xl bg-white border border-[#E3E8EF]" />)}</div>
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-3 h-72 rounded-3xl bg-white border border-[#E3E8EF] p-7 space-y-4">
              {[0, 1, 2, 3, 4].map(k => <div key={k} className="h-6 rounded bg-slate-100" />)}
            </div>
            <div className="lg:col-span-2 h-72 rounded-3xl bg-white border border-[#E3E8EF]" />
          </div>
        </div>
        <div className="space-y-4">{[0, 1, 2].map(k => <div key={k} className="h-32 rounded-[1.25rem] bg-white border border-[#E3E8EF]" />)}</div>
      </div>
    </main>
  )

  const accesos = getAccesosRapidos()
  const proximas = agendaHoy.filter(c => new Date(c.fin) >= fechaHora).slice(0, 4)
  const enSalaEspera = agendaHoy.filter(c => c.estado === 'en_espera')
  const restantesHoy = agendaHoy.filter(c => !['atendido', 'no_asiste'].includes(c.estado) && !c.hora_fin_atencion).length
  const verFinanzas = isAdmin || isRecepcionista
  const primerosNombres = (nombres: string[], max: number) =>
    nombres.slice(0, max).map(n => capitalizar(n.split(' ')[0] || '')).join(', ') + (nombres.length > max ? ' y ' + (nombres.length - max) + ' más' : '')

  const containerVariants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.08 } } }
  const itemVariants = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 110 } } }

  return (
    <main className="min-h-screen bg-[#F4F6F9] p-4 md:p-8 pb-24">
      <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">

        {/* ================= COLUMNA PRINCIPAL ================= */}
        <div className="space-y-6 min-w-0">

          {/* HERO */}
          <motion.div
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#071B39] via-[#0B2A52] to-[#05607A] text-white shadow-lg shadow-[#071B39]/10 p-7 md:p-10 flex flex-col md:flex-row md:items-end justify-between gap-8"
          >
            {/* Formas suaves de color, sin imágenes */}
            <div className="pointer-events-none absolute -top-24 -right-16 w-80 h-80 rounded-full bg-[#0596AF]/30 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-32 right-1/3 w-72 h-72 rounded-full bg-[#FCB62C]/15 blur-3xl" />

            <div className="relative z-10">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 ring-1 ring-white/15 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#BFEAF1] mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> {getRolTitle()}
              </p>
              <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight">
                {getSaludo()}, <span className="text-[#FCB62C]">{nombreUsuario ? capitalizar(nombreUsuario.split(' ')[0]) : getRolTitle()}</span>
              </h1>
              <p className="mt-3 text-sm md:text-base text-white/70 max-w-md leading-relaxed">
                Todo está listo para comenzar la jornada.
              </p>
            </div>

            <div className="relative z-10 shrink-0 rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur-sm px-5 py-4 text-left md:text-right">
              <p className="text-3xl md:text-4xl font-bold tabular-nums tracking-tight">
                {fechaHora.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
              </p>
              <p className="mt-1 text-xs font-medium text-white/70 capitalize">
                {fechaHora.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
            </div>
          </motion.div>

          {/* STATS */}
          {(isAdmin || isRecepcionista) && (
            <motion.div variants={containerVariants} initial="hidden" animate="show" className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              <StatCard icon={<Users size={20} />} label="Pacientes Hoy" value={stats.pacientes.toString()} delta={stats.pacientesVar} variants={itemVariants} />
              <StatCard icon={<Wallet size={20} />} label="Ingresos Hoy" value={`$${stats.ingresos.toLocaleString('es-CL')}`} delta={stats.ingresosVar} variants={itemVariants} />
              <StatCard icon={<Clock size={20} />} label="Horas Agendadas" value={stats.horas.toString()} delta={stats.horasVar} variants={itemVariants} />
              <StatCard icon={<CheckCircle2 size={20} />} label="Citas Confirmadas" value={stats.confirmadas.toString()} delta={stats.confirmadasVar} variants={itemVariants} />
            </motion.div>
          )}

          {isDentista && !isAdmin && (
            <motion.div variants={containerVariants} initial="hidden" animate="show" className="grid grid-cols-3 gap-5">
              <StatCard icon={<CalendarDays size={20} />} label="Citas Hoy" value={resumenTurno.total.toString()} variants={itemVariants} />
              <StatCard icon={<CheckCircle2 size={20} />} label="Atendidos" value={resumenTurno.atendidos.toString()} variants={itemVariants} />
              <StatCard icon={<Clock size={20} />} label="Restantes" value={resumenTurno.restantes.toString()} variants={itemVariants} />
            </motion.div>
          )}

          {/* INICIO DEL DÍA: lo que hay que mirar al abrir la clínica */}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className={'grid grid-cols-1 gap-4 ' + (verFinanzas ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
            <PanelDia
              icono={<CalendarCheck size={20} />} color="#0596AF" fondo="#E6F6F9"
              titulo="Citas de hoy"
              valor={agendaHoy.length.toString()}
              detalle={agendaHoy.length === 0 ? 'No hay citas agendadas' : restantesHoy + ' por atender · ' + (agendaHoy.length - restantesHoy) + ' listas'}
              boton="Abrir agenda" href="/agenda"
            />
            {verFinanzas && (
              <PanelDia
                icono={<Coins size={20} />} color={porCobrarHoy.total > 0 ? '#DC2626' : '#66932D'} fondo={porCobrarHoy.total > 0 ? '#FEE2E2' : '#EEF5E6'}
                titulo="Por cobrar hoy"
                valor={'$' + porCobrarHoy.total.toLocaleString('es-CL')}
                detalle={porCobrarHoy.pacientes.length === 0 ? 'Nadie de hoy tiene tratamientos realizados sin pagar' : primerosNombres(porCobrarHoy.pacientes.map(p => p.nombre), 2)}
                boton={porCobrarHoy.pacientes.length === 0 ? 'Ver cajas' : (porCobrarHoy.pacientes.length === 1 ? 'Cobrar' : 'Cobrar al primero')}
                href={porCobrarHoy.pacientes.length > 0 ? '/pacientes/' + porCobrarHoy.pacientes[0].id + '/pagos' : '/cajas'}
                alerta={porCobrarHoy.total > 0}
              />
            )}
            <PanelDia
              icono={<Armchair size={20} />} color="#B45309" fondo="#FFF4DB"
              titulo="En sala de espera"
              valor={enSalaEspera.length.toString()}
              detalle={enSalaEspera.length === 0 ? 'Nadie esperando ahora' : primerosNombres(enSalaEspera.map(c => c.pacientes?.nombre || ''), 3)}
              boton="Ver en la agenda" href="/agenda"
            />
          </motion.div>

          {/* AGENDA + ACCESOS RÁPIDOS */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">

            {/* Agenda del día */}
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="lg:col-span-3 bg-white rounded-3xl border border-[#E3E8EF] shadow-sm p-7 md:p-8">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                  <CalendarDays size={18} style={{ color: GOLD }} /> Agenda del día
                </h3>
                <Link href="/semana" className="text-[11px] font-bold tracking-wide flex items-center gap-1" style={{ color: GOLD }}>
                  Ver calendario <ChevronRight size={14} />
                </Link>
              </div>

              {agendaHoy.length === 0 ? (
                <div className="flex flex-col items-center text-center py-8">
                  <div className="w-12 h-12 rounded-2xl bg-[#E6F6F9] flex items-center justify-center mb-3"><CalendarDays size={22} style={{ color: GOLD }} /></div>
                  <p className="text-sm font-semibold text-slate-700">No hay citas agendadas para hoy</p>
                  <p className="text-xs text-slate-400 mt-1">Cuando agenden a alguien aparecerá aquí.</p>
                  {verFinanzas && (
                    <Link href="/agenda" className="mt-4 inline-flex items-center gap-2 px-4 h-10 rounded-lg font-bold text-sm text-[#071B39] bg-[#FCB62C] hover:bg-[#F2A817]">
                      <Plus size={16} strokeWidth={3} /> Agendar cita
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  {agendaHoy.map((c) => {
                    const badge = getBadge(c)
                    return (
                      <div key={c.id} className="flex items-center gap-4 py-3 border-b border-slate-50 last:border-0">
                        <span className="text-xs font-bold text-slate-500 w-12 shrink-0">
                          {new Date(c.inicio).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: colorDoctor(c.profesional_id) }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-800 truncate">
                            {c.pacientes ? `${c.pacientes.nombre} ${c.pacientes.apellido}` : 'Paciente sin asignar'}
                          </p>
                          <p className="text-xs text-slate-400 truncate">{c.motivo || 'Consulta general'}</p>
                        </div>
                        <span className={`text-[11px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-full border shrink-0 ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </motion.div>

            {/* Accesos rápidos 2x2 */}
            <motion.div variants={containerVariants} initial="hidden" animate="show" className="lg:col-span-2 grid grid-cols-2 gap-4 h-full">
              {accesos.map((item, i) => (
                <motion.div key={i} variants={itemVariants}>
                  <Link href={item.href} className="group block h-full">
                    <div className="h-full bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-5 flex flex-col justify-between transition-all duration-300 hover:shadow-lg hover:border-transparent" style={{}}>
                      <div className="w-11 h-11 rounded-2xl flex items-center justify-center border transition-colors" style={{ borderColor: '#E3E8EF', color: GOLD, backgroundColor: '#E6F6F9' }}>
                        {item.icono}
                      </div>
                      <div className="mt-4">
                        <h4 className="text-sm font-bold text-slate-800 leading-tight">{item.titulo}</h4>
                        <p className="text-[11px] text-slate-400 uppercase tracking-wide mt-1">{item.desc}</p>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              ))}

              {pacienteReciente && (
                <motion.div variants={itemVariants} className="col-span-2">
                  <Link href={`/pacientes/${pacienteReciente.id}`} className="group block">
                    <div className="bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-5 flex items-center gap-4 transition-all hover:shadow-lg">
                      <div className="w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0" style={{ borderColor: '#E3E8EF', color: GOLD, backgroundColor: '#E6F6F9' }}>
                        <History size={20} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-slate-400 tracking-wide">Acceso reciente</p>
                        <p className="text-sm font-bold text-slate-800 truncate">{pacienteReciente.nombre} {pacienteReciente.apellido}</p>
                      </div>
                      <ArrowUpRight size={18} className="text-slate-300 group-hover:text-slate-500 transition-colors shrink-0" />
                    </div>
                  </Link>
                </motion.div>
              )}
            </motion.div>
          </div>
        </div>

        {/* ================= COLUMNA LATERAL ================= */}
        <aside className="space-y-6">

          {/* Reloj */}
          <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} className="bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: '#E6F6F9', color: GOLD }}>
              <Clock size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 truncate">
                {fechaHora.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
              <p className="text-lg font-semibold text-slate-800">
                {fechaHora.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </motion.div>

          {/* Hoy */}
          <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 }} className="bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-6">
            <h4 className="text-sm font-semibold text-slate-800 mb-4">Hoy</h4>
            {proximas.length === 0 ? (
              <p className="text-xs text-slate-400">No quedan citas por venir.</p>
            ) : (
              <div className="space-y-4">
                {proximas.map((c) => (
                  <div key={c.id} className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border" style={{ borderColor: '#E3E8EF', color: GOLD, backgroundColor: '#E6F6F9' }}>
                      <Users size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-700">
                        {new Date(c.inicio).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                      <p className="text-sm font-semibold text-slate-800 truncate">
                        {c.pacientes ? `${c.pacientes.nombre} ${c.pacientes.apellido}` : 'Sin asignar'}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{c.motivo || 'Consulta general'}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <Link href="/semana" className="mt-5 block text-center text-[11px] font-bold tracking-wide py-2.5 rounded-2xl border transition-colors" style={{ color: GOLD, borderColor: '#E3E8EF' }}>
              Ver agenda completa
            </Link>
          </motion.div>

          {/* Pendientes */}
          {(isAdmin || isRecepcionista) && (
            <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }}>
              <Link href="/agenda" className="bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-6 flex items-center justify-between hover:border-[#0596AF]/50 transition-colors">
                <div>
                  <h4 className="text-sm font-semibold text-slate-800">Pendientes</h4>
                  <p className="text-xs text-slate-400 mt-1">{pendientes} cita{pendientes !== 1 ? 's' : ''} por confirmar</p>
                </div>
                <ChevronRight size={18} className="text-slate-300" />
              </Link>
            </motion.div>
          )}

          {/* Notificaciones */}
          {(isAdmin || isRecepcionista) && (
            <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 }} className="bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-sm font-semibold text-slate-800">Notificaciones</h4>
                {notificaciones.length > 0 && (
                  <span className="text-[11px] font-bold text-white rounded-full w-5 h-5 flex items-center justify-center" style={{ backgroundColor: GOLD }}>
                    {notificaciones.length}
                  </span>
                )}
              </div>
              {notificaciones.length === 0 ? (
                <p className="text-xs text-slate-400">Sin novedades por ahora.</p>
              ) : (
                <div className="space-y-4">
                  {notificaciones.map((n) => (
                    <div key={n.id} className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#E6F6F9', color: GOLD }}>
                        <BellRing size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-700">{n.texto}</p>
                        <p className="text-[11px] text-slate-400 truncate">{n.detalle}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </aside>
      </div>
    </main>
  )
}

// ---------------------------------------------------------------------------
function PanelDia({ icono, color, fondo, titulo, valor, detalle, boton, href, alerta }: { icono: ReactNode; color: string; fondo: string; titulo: string; valor: string; detalle: string; boton: string; href: string; alerta?: boolean }) {
  return (
    <div className={'bg-white rounded-2xl border shadow-sm p-5 flex flex-col ' + (alerta ? 'border-red-300 ring-2 ring-red-500/15' : 'border-[#E3E8EF]')}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: fondo, color }}>{icono}</div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{titulo}</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums" style={{ color: alerta ? color : '#071B39' }}>{valor}</p>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-2 line-clamp-2 min-h-[2rem]">{detalle}</p>
      <Link href={href} className={'mt-3 inline-flex items-center justify-center gap-1 h-9 rounded-lg text-[13px] font-bold transition-colors ' + (alerta ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-[#F4F6F9] text-[#071B39] hover:bg-[#E6F6F9]')}>
        {boton} <ChevronRight size={14} />
      </Link>
    </div>
  )
}

function StatCard({ icon, label, value, delta, variants }: { icon: ReactNode; label: string; value: string; delta?: number; variants?: any }) {
  const up = (delta ?? 0) >= 0
  return (
    <motion.div variants={variants} className="bg-white rounded-[1.25rem] border border-[#E3E8EF] shadow-sm p-5 md:p-6 transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ color: GOLD, backgroundColor: '#E6F6F9' }}>
          {icon}
        </div>
      </div>
      <p className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">{value}</p>
      {delta !== undefined && (
        <p className={`text-[11px] font-bold mt-2 flex items-center gap-1 ${up ? 'text-emerald-600' : 'text-red-500'}`}>
          {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {Math.abs(delta)}%
          <span className="text-slate-300 font-medium normal-case ml-1">vs ayer</span>
        </p>
      )}
    </motion.div>
  )
}
