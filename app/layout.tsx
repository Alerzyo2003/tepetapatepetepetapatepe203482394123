'use client'
import { useEffect, useState, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { filtroPalabraPaciente } from '@/lib/busquedaPacientes'
import { motion, AnimatePresence } from 'framer-motion'
import { Toaster, toast } from 'sonner'
import {
  Search, Calendar, Users, Briefcase, BarChart3, LogOut,
  LayoutGrid, Stethoscope, Package, Beaker, Calculator,
  DoorOpen, BadgeDollarSign, Library, FileSignature, Ban,
  FileText, TrendingUp, FileSpreadsheet, ChevronRight,
  Loader2, User, UserCheck, Building2, Menu, X, ChevronDown, Circle, Target,
  ArrowLeft, UserPlus,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react'
import Link from 'next/link'
import './globals.css'
import ChatGlobal from '@/components/ChatEnVivo'
import AvisoSolicitudes from '@/components/Solicitudes/AvisoSolicitudes'
import PuertaDosPasos, { useDosPasos } from '@/components/Seguridad/PuertaDosPasos'
import { ClinicProvider, useClinica } from '@/components/Saas/ClinicContext'
import { AccesoSegunPlan, BannerSuscripcion, EsperaClinica } from '@/components/Saas/Avisos'
import { esPiloto, marca } from '@/lib/saas/marca'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <ClinicProvider><Estructura>{children}</Estructura></ClinicProvider>
}

function Estructura({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  
  const isAuthPage = pathname === '/login' || pathname === '/register'
  
  const [session, setSession] = useState<any>(null)
  const [perfil, setPerfil] = useState<any>(null)
  const { estado: dosPasos, noDisponible: dosPasosNoDisponible } = useDosPasos(session, perfil?.rol)
  const { estado: estadoClinica, clinica } = useClinica()
  const clinicaLista = estadoClinica === 'legado' || estadoClinica === 'lista'
  const [solPend, setSolPend] = useState({ total: 0, general: 0, recepcion: 0 })
  const [mounted, setMounted] = useState(false)
  const [menuPerfil, setMenuPerfil] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [resultados, setResultados] = useState<any[]>([])
  const [buscando, setBuscando] = useState(false)
  const [mostrarResultados, setMostrarResultados] = useState(false)
  
  // Mobile sidebar toggle
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  
  // Accordion states
  const [showAdminMenu, setShowAdminMenu] = useState(false)
  const [showReportMenu, setShowReportMenu] = useState(false)
  const [showMiMenu, setShowMiMenu] = useState(false)
  // Menú lateral contraído a solo íconos (se recuerda en este equipo)
  const [colapsado, setColapsado] = useState(false)
  useEffect(() => { try { setColapsado(localStorage.getItem('aureodent.menuColapsado') === '1') } catch {} }, [])
  const cambiarColapsado = (v: boolean) => { setColapsado(v); try { localStorage.setItem('aureodent.menuColapsado', v ? '1' : '0') } catch {} }
  const oc = colapsado ? 'md:hidden' : ''
  const abrirGrupo = (abrir: () => void) => { if (colapsado) { cambiarColapsado(false) } abrir() }

  const searchRef = useRef<HTMLDivElement>(null)
  const inputBusquedaRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setMounted(true) }, [])

  // Auto-abrir acordeones si estás en esa ruta
  useEffect(() => {
    if (pathname.startsWith('/administracion')) setShowAdminMenu(true);
    if (pathname.startsWith('/reportes')) setShowReportMenu(true);
    if (pathname.startsWith('/mi-menu')) setShowMiMenu(true);
  }, [pathname])

  // Notificaciones Supabase
  useEffect(() => {
    if (!mounted || !session?.user?.id || !perfil) return;
    const canalNotificaciones = supabase
      .channel(`dentista-${session.user.id}`)
      .on('broadcast', { event: 'PACIENTE_LLEGO' }, (payload: any) => {
        toast.info("¡PACIENTE EN ESPERA!", {
          description: `El paciente ${payload.payload.nombre} acaba de llegar.`,
          duration: 10000,
          icon: <UserCheck className="text-[#0596AF]" />,
        });
        new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3').play().catch(() => {});
      })
      .subscribe();
    return () => { supabase.removeChannel(canalNotificaciones); }
  }, [session, perfil, mounted]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) setMostrarResultados(false)
    }
    // Atajo: Ctrl+K (o Cmd+K) o "/" enfoca el buscador de pacientes desde cualquier pantalla
    const atajo = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const escribiendo = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !escribiendo)) {
        e.preventDefault(); inputBusquedaRef.current?.focus(); inputBusquedaRef.current?.select()
      }
      if (e.key === 'Escape' && t === inputBusquedaRef.current) { setMostrarResultados(false); inputBusquedaRef.current?.blur() }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)
    document.addEventListener('keydown', atajo)
    return () => { document.removeEventListener('mousedown', handleClickOutside); document.removeEventListener('touchstart', handleClickOutside); document.removeEventListener('keydown', atajo) }
  }, [])

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (busqueda.length > 2) ejecutarBusqueda(busqueda)
      else { setResultados([]); setMostrarResultados(false); }
    }, 300)
    return () => clearTimeout(delayDebounceFn)
  }, [busqueda])

  useEffect(() => {
    setMostrarResultados(false);
    setBusqueda('');
  }, [pathname]);

  // Aviso cuando se llega a la agenda desde una página sin permiso
  useEffect(() => {
    if (!mounted) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('sin_permiso')) return;
    toast.warning('No tienes permiso para entrar a esa sección', { description: 'Te llevamos a la agenda.' });
    params.delete('sin_permiso');
    const resto = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (resto ? `?${resto}` : ''));
  }, [pathname, mounted]);
  
  async function ejecutarBusqueda(term: string) {
    setBuscando(true)
    setMostrarResultados(true)
    const palabras = term.trim().split(/\s+/).filter(p => p.length > 0)
    // OPTIMIZACIÓN: Esta query ya estaba bastante bien, traía solo lo necesario y con límite.
    let query = supabase.from('pacientes').select('id, nombre, apellido, rut')
    // Sin importar tildes, diéresis ni ñ (Juan = Juán, Munoz = Muñoz) y RUT con o sin puntos
    palabras.forEach((palabra) => {
      const filtro = filtroPalabraPaciente(palabra)
      if (filtro) query = query.or(filtro)
    })
    const { data, error } = await query.limit(6)
    if (error) {
      toast.error('Ocurrió un error al buscar pacientes.')
      setResultados([])
    } else {
      setResultados(data || [])
    }
    setBuscando(false)
  }

  useEffect(() => {
    // Función auxiliar para traer el perfil con el ID que ya tenemos localmente
    const fetchPerfil = async (userId: string) => {
      const { data } = await supabase.from('perfiles')
        .select('id, nombre_completo, rol')
        .eq('id', userId)
        .maybeSingle()
        
      setPerfil(data)
    }

    // 1. Carga inicial usando getSession() (Sin peticiones de red innecesarias)
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      setSession(currentSession)
      if (currentSession?.user) {
        fetchPerfil(currentSession.user.id)
      }
    })

    // 2. Listener para detectar cuando el usuario se loguea o cierra sesión
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      // Ignoramos INITIAL_SESSION para no duplicar la llamada que ya hicimos arriba
      if (event !== 'INITIAL_SESSION') {
        setSession(newSession)
        if (newSession?.user) {
          fetchPerfil(newSession.user.id)
        } else {
          setPerfil(null)
        }
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  const modulosBasicos = [
    { href: '/agenda', label: 'Agenda', icon: <Calendar size={20}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
    { href: '/pacientes', label: 'Pacientes', icon: <Users size={20}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
    { href: '/cajas', label: 'Cajas', icon: <Briefcase size={20}/>, roles: ['ADMIN', 'RECEPCIONISTA'] },
    { href: '/seguimiento', label: 'Seguimiento', icon: <Target size={20}/>, roles: ['ADMIN', 'RECEPCIONISTA'] },
    { href: '/perfil', label: 'Perfil', icon: <User size={20}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
  ]

  // Clínica recién registrada: la administración termina primero la configuración inicial
  const faltaConfigurar = !!clinica && !clinica.onboarding_completed && perfil?.rol === 'ADMIN' && dosPasos === 'listo'
  const enAsistente = pathname === '/bienvenida'
  useEffect(() => { if (faltaConfigurar && !enAsistente) router.replace('/bienvenida') }, [faltaConfigurar, enAsistente, router])

  const conSesion = !isAuthPage && session && dosPasos === 'listo' && clinicaLista

  if (!mounted) return <html lang="es"><body></body></html>

  return (
    <html lang="es">
      <head>
        <title>AureoDent</title>
      </head>
      <body className="bg-[#F4F6F9] h-dvh w-full font-sans antialiased text-slate-800 overflow-hidden flex">
        <Toaster richColors position="bottom-center" />

        {!isAuthPage && session && dosPasos !== 'listo' && <PuertaDosPasos estado={dosPasos} onNoDisponible={dosPasosNoDisponible} onSalir={handleSignOut} />}
        
        {!isAuthPage && session && dosPasos === 'listo' && !clinicaLista && <EsperaClinica estado={estadoClinica as 'cargando' | 'sin_clinica' | 'error'} onSalir={handleSignOut} />}
        {conSesion && enAsistente && <main className="h-full flex-1 overflow-y-auto">{children}</main>}
        
        {conSesion && !enAsistente && !faltaConfigurar && (
          <>
            {/* --- SIDEBAR OSCURO --- */}
            <aside 
              className={`fixed md:relative inset-y-0 left-0 z-50 md:z-0 w-[240px] min-w-[240px] ${colapsado ? 'md:w-[68px] md:min-w-[68px]' : ''} bg-[#071B39] flex flex-col justify-between shrink-0 h-full transition-[transform,width] duration-300 ease-in-out shadow-2xl md:shadow-none border-r border-white/5 ${
                mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
              }`}
            >
              <div className="flex flex-col h-full overflow-y-auto custom-scrollbar">
                
                {/* Logo Area */}
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }} className={`px-4 py-3.5 flex items-center justify-between ${colapsado ? 'md:px-0 md:justify-center' : 'md:justify-start'} gap-3 text-white shrink-0`}>
                  <Link href="/" title="Inicio" className="flex items-center gap-3 group transition-all" onClick={() => setMobileMenuOpen(false)}>
                    <img src={marca().simbolo} alt={marca().nombre} className="shrink-0 w-9 h-9 object-contain group-hover:scale-105 transition-transform duration-300" />
                    <div className={`flex flex-col min-w-0 ${oc}`}>
                      <span className={`${marca().bajada ? 'text-lg leading-none' : 'text-[15px] leading-tight line-clamp-2'} font-extrabold tracking-wide text-white`}>{marca().corto}</span>
                      {marca().bajada && <span className="text-[9.5px] font-medium tracking-[0.12em] text-white/60 leading-none mt-1">{marca().bajada}</span>}
                    </div>
                  </Link>
                  <button className="md:hidden text-white/60 hover:text-white transition-colors p-1" onClick={() => setMobileMenuOpen(false)}><X size={24}/></button>
                </motion.div>

                <div className={`${colapsado ? 'md:mx-4' : ''} mx-4 mb-3 flex h-[3px] rounded-full overflow-hidden`} aria-hidden="true">
                  <span className="flex-1 bg-[#0596AF]" /><span className="flex-1 bg-[#FCB62C]" /><span className="flex-1 bg-[#66932D]" /><span className="flex-1 bg-[#B01B48]" />
                </div>

                {/* Enlaces y Acordeones */}
                <nav className={`flex-1 ${colapsado ? 'md:px-2' : ''} px-2.5 space-y-0.5 pb-4`}>
                  
                  {/* Enlaces Principales */}
                  <p className={`${oc} px-3 pt-0.5 pb-1.5 text-[11px] font-semibold tracking-wider text-white/35`}>Día a día</p>
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
                    {modulosBasicos.filter(m => m.roles.includes(perfil?.rol)).map((m) => {
                      const isActive = m.href === '/' ? pathname === '/' : pathname.startsWith(m.href);
                      return (
                        <Link 
                            key={m.href} 
                            href={m.href} 
                            onClick={() => setMobileMenuOpen(false)}
                            title={m.label}
                            className={`flex items-center gap-3 px-3 py-2 ${colapsado ? 'md:justify-center md:px-0' : ''} rounded-lg transition-all relative group ${
                              isActive 
                                ? 'bg-[#0596AF] text-white shadow-md shadow-black/20' 
                                : 'text-[#A3AEBF] hover:text-white hover:bg-white/[0.06]'
                            }`}
                        >
                          <div className={`transition-transform duration-300 ${isActive ? 'text-white' : 'group-hover:text-[#FCB62C]'}`}>
                              {m.icon}
                          </div>
                          <span className={`${oc} text-[14px] ${isActive ? 'font-semibold' : 'font-medium'}`}>{m.label}</span>
                          
                        </Link>
                      )
                    })}
                  </motion.div>

                  <p className={`${oc} px-3 pt-4 pb-1.5 text-[11px] font-semibold tracking-wider text-white/35`}>Más opciones</p>
                  {colapsado && <div className="hidden md:block mx-3 my-2 border-t border-white/10" />}

                 {/* Acordeón: Mi Menú (Dentistas, Recepcionistas, Asistentes y Admin) */}
                  {['DENTISTA', 'RECEPCIONISTA', 'ASISTENTE', 'ADMIN'].includes(perfil?.rol) && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="flex flex-col">
                      <button onClick={() => abrirGrupo(() => setShowMiMenu(colapsado ? true : !showMiMenu))} title="Mi menú" className={`flex items-center justify-between px-3 py-2 ${colapsado ? 'md:justify-center md:px-0' : ''} rounded-lg transition-all group relative ${showMiMenu ? 'text-white bg-white/[0.06]' : 'text-[#A3AEBF] hover:text-white hover:bg-white/[0.06]'}`}>
                        <div className="flex items-center gap-3">
                          <span className={`transition-transform duration-300 ${showMiMenu ? 'text-[#FCB62C]' : 'group-hover:text-[#FCB62C]'}`}><Stethoscope size={20}/></span>
                          <span className={`${oc} text-[14px] ${showMiMenu ? 'font-semibold' : 'font-medium'}`}>Mi menú</span>
                          {solPend.total > 0 && <span className={`${colapsado ? 'md:absolute md:top-0 md:right-1' : ''} rounded-full bg-[#0596AF] px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white`}>{solPend.total}</span>}
                        </div>
                        <ChevronDown size={16} className={`${oc} transition-transform duration-300 ${showMiMenu ? 'rotate-180 text-[#0596AF]' : ''}`} />
                      </button>
                      <AnimatePresence>
                        {showMiMenu && !colapsado && (
                          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                            <div className="flex flex-col border-l border-white/10 ml-[26px] mt-1 mb-2 space-y-1">
                              
                              {/* Solo Dentistas y Admins ven estas opciones */}
                              {['DENTISTA', 'ADMIN'].includes(perfil?.rol) && (
                                <>
                                  <SidebarSubLink href="/mi-menu/plantillas" label="Plantillas" onClick={() => setMobileMenuOpen(false)} />
                                  <SidebarSubLink href="/mi-menu/liquidacion" label="Liquidaciones" onClick={() => setMobileMenuOpen(false)} />
                                </>
                              )}

                              {/* Recepcionistas, Dentistas y Admins ven los Aranceles */}
                              {['RECEPCIONISTA', 'DENTISTA', 'ADMIN'].includes(perfil?.rol) && (
                                <SidebarSubLink href="/mi-menu/aranceles" label="Ver Aranceles" onClick={() => setMobileMenuOpen(false)} />
                              )}


                              {/* Todo el personal: solicitudes a administración */}
                              {['DENTISTA', 'ADMIN'].includes(perfil?.rol) && (
                                <SidebarSubLink href="/mi-menu/horarios-disponibles" label="Horarios disponibles" onClick={() => setMobileMenuOpen(false)} />
                              )}
                              <SidebarSubLink href="/mi-menu/solicitudes-agenda" label="Solicitudes de agenda" badge={solPend.total - solPend.general - solPend.recepcion} onClick={() => setMobileMenuOpen(false)} />
                              {['RECEPCIONISTA', 'ASISTENTE', 'DENTISTA', 'ADMIN'].includes(perfil?.rol) && (
                                <SidebarSubLink href="/mi-menu/solicitudes" label="Solicitudes a administración" badge={solPend.general} onClick={() => setMobileMenuOpen(false)} />
                              )}
                              {['RECEPCIONISTA', 'ASISTENTE', 'DENTISTA', 'ADMIN'].includes(perfil?.rol) && (
                                <SidebarSubLink href="/mi-menu/solicitudes-recepcion" label="Solicitudes a recepción" badge={solPend.recepcion} onClick={() => setMobileMenuOpen(false)} />
                              )}

                              {/* Recepcionistas, Asistentes y Admins: presupuestos sin aprobar */}
                              {['RECEPCIONISTA', 'ASISTENTE', 'ADMIN'].includes(perfil?.rol) && (
                                <SidebarSubLink href="/mi-menu/presupuestos-sin-aprobar" label="Presupuestos sin aprobar" onClick={() => setMobileMenuOpen(false)} />
                              )}
                              
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  )}

                  {/* Acordeón: Reportes */}
                  {perfil?.rol === 'ADMIN' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="flex flex-col">
                      <button onClick={() => abrirGrupo(() => setShowReportMenu(colapsado ? true : !showReportMenu))} title="Reportes" className={`flex items-center justify-between px-3 py-2 ${colapsado ? 'md:justify-center md:px-0' : ''} rounded-lg transition-all group relative ${showReportMenu ? 'text-white bg-white/[0.06]' : 'text-[#A3AEBF] hover:text-white hover:bg-white/[0.06]'}`}>
                        <div className="flex items-center gap-3">
                          <span className={`transition-transform duration-300 ${showReportMenu ? 'text-[#FCB62C]' : 'group-hover:text-[#FCB62C]'}`}><BarChart3 size={20}/></span>
                          <span className={`${oc} text-[14px] ${showReportMenu ? 'font-semibold' : 'font-medium'}`}>Reportes</span>
                        </div>
                        <ChevronDown size={16} className={`${oc} transition-transform duration-300 ${showReportMenu ? 'rotate-180 text-[#0596AF]' : ''}`} />
                      </button>
                      <AnimatePresence>
                        {showReportMenu && !colapsado && (
                          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                            <div className="flex flex-col border-l border-white/10 ml-[26px] mt-1 mb-2 space-y-1">
                              <SidebarSubLink href="/reportes/desempeno" label="Desempeño" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/reportes/proyeccion" label="Proyección del día" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/reportes/publicidad" label="Publicidad" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/reportes/excel" label="Exportar Excel" onClick={() => setMobileMenuOpen(false)} />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  )}

                  {/* Acordeón: Administración */}
                  {perfil?.rol === 'ADMIN' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="flex flex-col">
                      <button onClick={() => abrirGrupo(() => setShowAdminMenu(colapsado ? true : !showAdminMenu))} title="Administración" className={`flex items-center justify-between px-3 py-2 ${colapsado ? 'md:justify-center md:px-0' : ''} rounded-lg transition-all group relative ${showAdminMenu ? 'text-white bg-white/[0.06]' : 'text-[#A3AEBF] hover:text-white hover:bg-white/[0.06]'}`}>
                        <div className="flex items-center gap-3">
                          <span className={`transition-transform duration-300 ${showAdminMenu ? 'text-[#FCB62C]' : 'group-hover:text-[#FCB62C]'}`}><LayoutGrid size={20}/></span>
                          <span className={`${oc} text-[14px] ${showAdminMenu ? 'font-semibold' : 'font-medium'}`}>Administración</span>
                        </div>
                        <ChevronDown size={16} className={`${oc} transition-transform duration-300 ${showAdminMenu ? 'rotate-180 text-[#0596AF]' : ''}`} />
                      </button>
                      <AnimatePresence>
                        {showAdminMenu && !colapsado && (
                          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                            <div className="flex flex-col border-l border-white/10 ml-[26px] mt-2 mb-2 pb-2">
                              
                              <GroupTitle title="Clínica" />
                              <SidebarSubLink href="/administracion/profesionales" label="Personal" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/especialidades" label="Especialidades" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/convenios" label="Convenios" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/convenios/cuotas" label="Cuotas de convenios" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/convenios/fonasa" label="Pagos Fonasa" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/convenios/dental-assist" label="Dental Assist" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/box" label="Gestión de Box" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/correos" label="Correos automáticos" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/importar-rx" label="Importar radiografías" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/importar-pagos" label="Importar pagos" onClick={() => setMobileMenuOpen(false)} />
                              {esPiloto(clinica) && <SidebarSubLink href="/administracion/correos/navidad" label="Saludo de Navidad" onClick={() => setMobileMenuOpen(false)} />}

                              <GroupTitle title="Operaciones" />
                              <SidebarSubLink href="/administracion/laboratorios" label="Laboratorios" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/liquidaciones" label="Liquidaciones" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/configuracion/pagos-pendientes" label="Pagos Pendientes" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/devoluciones" label="Devoluciones" onClick={() => setMobileMenuOpen(false)} />

                              <GroupTitle title="Configuración" />
                              {clinica && <SidebarSubLink href="/administracion/configuracion/facturacion" label="Facturación y Suscripción" onClick={() => setMobileMenuOpen(false)} />}
                              {clinica && <SidebarSubLink href="/administracion/configuracion/clinica" label="Datos y sucursales" onClick={() => setMobileMenuOpen(false)} />}
                              <SidebarSubLink href="/administracion/configuracion/aranceles" label="Aranceles Precios" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/configuracion/aranceles/plantillas" label="Plantillas" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/configuracion/bancos" label="Bancos" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/configuracion/documentos" label="Docs Clínicos" onClick={() => setMobileMenuOpen(false)} />
                              <SidebarSubLink href="/administracion/configuracion/consentimientos" label="Consentimientos" onClick={() => setMobileMenuOpen(false)} />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  )}
                </nav>

                {/* Footer Sidebar */}
                <div className={`${colapsado ? 'md:px-2' : ''} px-2.5 py-2 shrink-0 mt-auto border-t border-white/5`}>
                  <button type="button" onClick={() => cambiarColapsado(!colapsado)} title={colapsado ? 'Expandir menú' : 'Contraer menú'} className={`hidden md:flex w-full items-center gap-3 py-2 ${colapsado ? 'justify-center px-0' : 'px-3'} rounded-lg text-[13px] font-medium text-[#A3AEBF] hover:text-white hover:bg-white/[0.06] transition-colors`}>
                    {colapsado ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /> Contraer menú</>}
                  </button>
                  <p className="md:hidden px-3 py-2 text-[11px] font-medium text-white/35">{marca().lema && `${marca().lema}.`}</p>
                </div>
              </div>
            </aside>
            
            {/* Backdrop Móvil */}
            <AnimatePresence>
              {mobileMenuOpen && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[#071B39]/80 backdrop-blur-sm z-40 md:hidden" onClick={() => setMobileMenuOpen(false)} />
              )}
            </AnimatePresence>
            
            {/* --- CONTENEDOR PRINCIPAL --- */}
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[#F4F6F9] relative z-10">
              
              {/* TOPBAR CON Z-INDEX ELEVADO PARA EL BUSCADOR */}
              <motion.header initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="h-14 min-h-14 bg-white/95 backdrop-blur flex items-center justify-between gap-3 px-3 md:px-5 shrink-0 border-b border-[#E3E8EF] relative z-50">
                <div className="flex items-center gap-3 md:gap-4 w-full min-w-0">
                  <button className="md:hidden shrink-0 text-slate-500 hover:text-slate-900 transition-colors bg-slate-100 p-1.5 rounded-lg" onClick={() => setMobileMenuOpen(true)}>
                    <Menu size={20}/>
                  </button>
                  
                  {/* Dónde estoy: título de la pantalla y botón para volver */}
                  {(() => {
                    const ub = ubicacion(pathname)
                    return (
                      <div className="hidden lg:flex items-center gap-2 min-w-0 shrink-0 max-w-[280px] xl:max-w-[340px]">
                        {ub.atras && (
                          <button type="button" onClick={() => router.back()} title="Volver" className="shrink-0 w-8 h-8 rounded-lg border border-[#E3E8EF] text-slate-500 hover:text-[#047C91] hover:border-[#0596AF]/50 hover:bg-[#E6F6F9] flex items-center justify-center transition-colors">
                            <ArrowLeft size={18} />
                          </button>
                        )}
                        <div className="min-w-0">
                          {ub.seccion && <p className="text-[11px] font-medium text-slate-400 leading-none mb-0.5 truncate">{ub.seccion}</p>}
                          <p className="text-[15px] font-bold text-slate-800 leading-none truncate">{ub.titulo}</p>
                        </div>
                      </div>
                    )
                  })()}

                  {/* Buscador Superior (también en celular) */}
                  <div ref={searchRef} className="relative flex-1 min-w-0 md:flex-none md:w-full max-w-[420px] z-50 lg:ml-4">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        {buscando ? <Loader2 size={16} className="animate-spin text-[#0596AF]" /> : <Search size={16} className="transition-colors group-focus-within:text-[#0596AF]" />}
                    </div>
                    <input
                        ref={inputBusquedaRef}
                        type="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        placeholder="Buscar paciente (nombre o RUT)"
                        onKeyDown={(e) => { if (e.key === 'Enter' && resultados[0]) { router.push(`/pacientes/${resultados[0].id}`); setBusqueda(''); setMostrarResultados(false); (e.target as HTMLInputElement).blur(); } }}
                        className="w-full bg-slate-50 border border-slate-200 h-9 pl-10 pr-4 md:pr-16 rounded-lg text-sm text-slate-800 outline-none focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/10 focus:bg-white placeholder:text-slate-400 transition-all group"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        onFocus={() => busqueda.length > 2 && setMostrarResultados(true)}
                    />
                    <kbd className="hidden md:block absolute right-4 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 border border-slate-200 rounded-md px-1.5 py-0.5 pointer-events-none">Ctrl K</kbd>
                    <AnimatePresence>
                        {mostrarResultados && (
                            <motion.div initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.2 }} className="fixed left-3 right-3 top-[60px] md:absolute md:left-auto md:right-auto md:top-full md:mt-2 md:w-full bg-white rounded-2xl shadow-[0_20px_50px_-12px_rgba(15,23,42,0.25)] border border-slate-100 overflow-hidden text-slate-900 z-[9999]">
                                {resultados.length > 0 ? (
                                    resultados.map(p => (
                                        <Link key={p.id} href={`/pacientes/${p.id}`} onClick={() => { setBusqueda(''); setMostrarResultados(false); }} className="flex items-center gap-4 p-4 hover:bg-[#F4F6F9] transition-colors border-b border-slate-50 last:border-b-0 group">
                                            <div className="w-10 h-10 shrink-0 bg-[#0596AF]/10 text-[#0596AF] group-hover:bg-[#0596AF] group-hover:text-white transition-colors rounded-full flex items-center justify-center font-bold text-sm">{p.nombre?.[0]}{p.apellido?.[0]}</div>
                                            <div className="min-w-0">
                                                <p className="font-bold text-[15px] text-slate-800 leading-tight group-hover:text-[#047C91] transition-colors truncate">{p.nombre} {p.apellido}</p>
                                                <p className="text-[11px] font-semibold text-slate-500 mt-0.5">{p.rut}</p>
                                            </div>
                                            <ChevronRight className="ml-auto text-slate-300 group-hover:text-[#0596AF] transition-colors group-hover:translate-x-1" size={16} />
                                        </Link>
                                    ))
                                ) : (
                                    <div className="p-6 text-center text-sm text-slate-500 font-medium">No se encontraron resultados.</div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                  </div>
                </div>

                {['ADMIN', 'RECEPCIONISTA'].includes(perfil?.rol) && (
                  <Link href="/pacientes/nuevo" className="hidden xl:flex shrink-0 items-center gap-2 h-9 px-3.5 rounded-lg bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] text-sm font-semibold shadow-sm shadow-[#FCB62C]/25 transition-colors">
                    <UserPlus size={17} /> Nuevo paciente
                  </Link>
                )}

                {/* Perfil con menú */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setMenuPerfil(v => !v)}
                    className="flex items-center gap-2.5 rounded-lg pl-1.5 pr-1.5 sm:pr-2.5 py-1 hover:bg-slate-50 transition-colors"
                    aria-haspopup="menu"
                    aria-expanded={menuPerfil}
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0596AF] to-[#047C91] flex items-center justify-center font-bold text-white text-sm relative shadow-sm">
                      {perfil?.nombre_completo?.[0] || 'U'}
                      <span className="absolute -bottom-0.5 -right-0.5 bg-emerald-500 w-2.5 h-2.5 rounded-full border-2 border-white" />
                    </div>
                    <div className="hidden sm:flex flex-col items-start text-left">
                      <span className="text-[13px] font-semibold text-slate-800 leading-tight max-w-[180px] truncate">{perfil?.nombre_completo || 'Usuario'}</span>
                      <span className="text-[11px] font-medium text-slate-400 capitalize leading-tight mt-0.5">{(perfil?.rol || '').toLowerCase()}</span>
                    </div>
                    <ChevronDown size={16} className={`hidden sm:block text-slate-400 transition-transform ${menuPerfil ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {menuPerfil && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setMenuPerfil(false)} />
                        <motion.div
                          initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.15 }}
                          role="menu"
                          className="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl border border-[#E3E8EF] shadow-[0_20px_50px_-12px_rgba(15,23,42,0.25)] overflow-hidden z-50"
                        >
                          <div className="px-4 py-3 border-b border-slate-100">
                            <p className="text-sm font-semibold text-slate-800 truncate">{perfil?.nombre_completo || 'Usuario'}</p>
                            <p className="text-xs text-slate-400 capitalize">{(perfil?.rol || '').toLowerCase()}</p>
                          </div>
                          <div className="p-1.5">
                            <Link href="/perfil" role="menuitem" onClick={() => setMenuPerfil(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors">
                              <User size={16} className="text-slate-400" /> Mi perfil
                            </Link>
                            <button type="button" role="menuitem" onClick={() => { setMenuPerfil(false); handleSignOut() }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors">
                              <LogOut size={16} /> Cerrar sesión
                            </button>
                          </div>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              </motion.header>

              <BannerSuscripcion />

              {/* CONTENIDO PRINCIPAL DE LAS PÁGINAS */}
              <motion.main initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }} className="flex-1 w-full h-full overflow-y-auto overflow-x-hidden relative bg-[#F4F6F9] custom-scrollbar block">
                <AccesoSegunPlan>{children}</AccesoSegunPlan>
              </motion.main>

            </div>
          </>
        )}

        {isAuthPage && <main className="flex-1 w-full bg-[#F4F6F9]">{children}</main>}
        
        {conSesion && !enAsistente && !faltaConfigurar && <ChatGlobal session={session} />}
        {conSesion && !enAsistente && !faltaConfigurar && perfil && <AvisoSolicitudes userId={session.user.id} rol={perfil.rol} onPendientes={(total, general, recepcion) => setSolPend({ total, general, recepcion })} />}
      </body>
    </html>
  )
}

// Nombre de la pantalla actual para mostrar arriba, y si conviene un botón para volver
const NOMBRES_RUTA: Record<string, [string, string]> = {
  '/': ['Inicio', ''],
  '/agenda': ['Agenda', 'Día a día'],
  '/agenda/mapa': ['Mapa de box', 'Agenda'],
  '/semana': ['Agenda semanal', 'Agenda'],
  '/semana/doctorsemana': ['Semana del profesional', 'Agenda'],
  '/diaria': ['Agenda diaria', 'Agenda'],
  '/pacientes': ['Pacientes', 'Día a día'],
  '/pacientes/nuevo': ['Nuevo paciente', 'Pacientes'],
  '/cajas': ['Cajas', 'Día a día'],
  '/seguimiento': ['Seguimiento', 'Día a día'],
  '/perfil': ['Mi perfil', ''],
  '/devoluciones': ['Devoluciones', 'Administración'],
  '/mi-menu/plantillas': ['Plantillas', 'Mi menú'],
  '/mi-menu/liquidacion': ['Mis liquidaciones', 'Mi menú'],
  '/mi-menu/aranceles': ['Aranceles', 'Mi menú'],
  '/mi-menu/horarios-disponibles': ['Horarios disponibles', 'Mi menú'],
  '/mi-menu/solicitudes-agenda': ['Solicitudes de agenda', 'Mi menú'],
  '/mi-menu/solicitudes': ['Solicitudes a administración', 'Mi menú'],
  '/mi-menu/solicitudes-recepcion': ['Solicitudes a recepción', 'Mi menú'],
  '/mi-menu/presupuestos-sin-aprobar': ['Presupuestos sin aprobar', 'Mi menú'],
  '/reportes/desempeno': ['Desempeño', 'Reportes'],
  '/reportes/proyeccion': ['Proyección del día', 'Reportes'],
  '/reportes/publicidad': ['Publicidad', 'Reportes'],
  '/reportes/excel': ['Exportar Excel', 'Reportes'],
  '/administracion': ['Administración', ''],
  '/administracion/auditoria': ['Auditoría', 'Administración'],
  '/administracion/profesionales': ['Personal', 'Administración'],
  '/administracion/especialidades': ['Especialidades', 'Administración'],
  '/administracion/convenios': ['Convenios', 'Administración'],
  '/administracion/convenios/cuotas': ['Cuotas de convenios', 'Administración'],
  '/administracion/convenios/fonasa': ['Pagos Fonasa', 'Administración'],
  '/administracion/convenios/dental-assist': ['Dental Assist', 'Administración'],
  '/administracion/box': ['Gestión de box', 'Administración'],
  '/administracion/correos': ['Correos automáticos', 'Administración'],
  '/administracion/importar-rx': ['Importar radiografías', 'Administración'],
  '/administracion/importar-pagos': ['Importar pagos de Dentalink', 'Administración'],
  '/administracion/correos/navidad': ['Saludo de Navidad', 'Administración'],
  '/administracion/inventario': ['Inventario', 'Administración'],
  '/administracion/laboratorios': ['Laboratorios', 'Administración'],
  '/administracion/liquidaciones': ['Liquidaciones', 'Administración'],
  '/administracion/configuracion/pagos-pendientes': ['Pagos pendientes', 'Administración'],
  '/administracion/configuracion/aranceles': ['Aranceles y precios', 'Configuración'],
  '/administracion/configuracion/aranceles/plantillas': ['Plantillas de aranceles', 'Configuración'],
  '/administracion/configuracion/facturacion': ['Facturación y Suscripción', 'Configuración'],
  '/administracion/configuracion/clinica': ['Datos y sucursales', 'Configuración'],
  '/administracion/configuracion/bancos': ['Bancos', 'Configuración'],
  '/administracion/configuracion/documentos': ['Documentos clínicos', 'Configuración'],
  '/administracion/configuracion/consentimientos': ['Consentimientos', 'Configuración'],
}

function ubicacion(pathname: string): { titulo: string; seccion: string; atras: boolean } {
  const ruta = pathname.replace(/\/+$/, '') || '/'
  const exacta = NOMBRES_RUTA[ruta]
  if (exacta) return { titulo: exacta[0], seccion: exacta[1], atras: ruta.split('/').length > 3 || ruta === '/pacientes/nuevo' }
  if (/^\/pacientes\/[^/]+/.test(ruta)) return { titulo: 'Ficha del paciente', seccion: 'Pacientes', atras: true }
  // Ruta con detalle (por ejemplo /cajas/123): usa el nombre de la sección padre
  const partes = ruta.split('/')
  for (let i = partes.length - 1; i > 1; i--) {
    const padre = NOMBRES_RUTA[partes.slice(0, i).join('/')]
    if (padre) return { titulo: 'Detalle', seccion: padre[0], atras: true }
  }
  return { titulo: 'AureoDent', seccion: '', atras: false }
}

function SidebarSubLink({ href, label, onClick, badge = 0 }: { href: string, label: string, onClick: () => void, badge?: number }) {
  const pathname = usePathname();
  const isActive = pathname === href;
  
  return (
    <Link 
      href={href} 
      onClick={onClick}
      className={`relative flex items-center gap-3 px-4 py-1.5 text-[13px] font-medium transition-all rounded-r-lg ${
        isActive 
          ? 'text-white bg-white/[0.08]' 
          : 'text-[#A3AEBF] hover:text-white hover:bg-white/[0.05]'
      }`}
    >
      <div className={`absolute -left-[5px] w-2 h-2 rounded-full border-2 border-[#071B39] transition-colors ${isActive ? 'bg-[#0596AF]' : 'bg-transparent border-transparent'}`} />
      
      {!isActive && <Circle size={4} className="text-white/20 ml-1" />}
      <span className={isActive ? 'font-bold ml-1' : ''}>{label}</span>
      {badge > 0 && <span className="ml-auto min-w-[18px] rounded-full bg-[#0596AF] px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white">{badge}</span>}
    </Link>
  )
}

function GroupTitle({ title }: { title: string }) {
  return (
    <div className="mt-3 mb-1 px-4 flex items-center gap-2">
      <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider">{title}</span>
      <div className="flex-1 border-t border-white/5"></div>
    </div>
  )
}
