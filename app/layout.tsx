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
  Loader2, User, UserCheck, Menu, X, ChevronDown, Target, CalendarClock, Inbox, MessageSquareText, Clock3
} from 'lucide-react'
import Link from 'next/link'
import './globals.css'
import ChatGlobal from '@/components/ChatEnVivo'
import AvisoSolicitudes from '@/components/Solicitudes/AvisoSolicitudes'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  
  const isAuthPage = pathname === '/login' || pathname === '/register'
  
  const [session, setSession] = useState<any>(null)
  const [perfil, setPerfil] = useState<any>(null)
  const [solPend, setSolPend] = useState({ total: 0, general: 0, recepcion: 0 })
  const [mounted, setMounted] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [resultados, setResultados] = useState<any[]>([])
  const [buscando, setBuscando] = useState(false)
  const [mostrarResultados, setMostrarResultados] = useState(false)
  
  // Mobile sidebar toggle
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  
  // Accordion states
  const [showAdminMenu, setShowAdminMenu] = useState(false)
  const [showReportMenu, setShowReportMenu] = useState(false)

  const searchRef = useRef<HTMLDivElement>(null)
  const inputBusquedaRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setMounted(true) }, [])

  // Auto-abrir acordeones si estás en esa ruta
  useEffect(() => {
    if (pathname.startsWith('/administracion')) setShowAdminMenu(true);
    if (pathname.startsWith('/reportes')) setShowReportMenu(true);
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
          icon: <UserCheck className="text-[#C9A24B]" />,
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

  const rol = perfil?.rol as string | undefined
  const tiene = (roles: string[]) => !!rol && roles.includes(rol)
  const cerrarMenu = () => setMobileMenuOpen(false)

  const modulosBasicos = [
    { href: '/agenda', label: 'Agenda', icon: <Calendar size={18}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
    { href: '/pacientes', label: 'Pacientes', icon: <Users size={18}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
    { href: '/cajas', label: 'Cajas', icon: <Briefcase size={18}/>, roles: ['ADMIN', 'RECEPCIONISTA'] },
    { href: '/seguimiento', label: 'Seguimiento', icon: <Target size={18}/>, roles: ['ADMIN', 'RECEPCIONISTA'] },
  ]

  // "Mi trabajo": antes estaba escondido en un acordeón ("Mi menú"); ahora siempre a la vista
  const miTrabajo = [
    { href: '/mi-menu/solicitudes-agenda', label: 'Solicitudes de agenda', icon: <CalendarClock size={16}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'], badge: solPend.total - solPend.general - solPend.recepcion },
    { href: '/mi-menu/solicitudes', label: 'Solicitudes a administración', icon: <Inbox size={16}/>, roles: ['RECEPCIONISTA', 'ASISTENTE', 'DENTISTA', 'ADMIN'], badge: solPend.general },
    { href: '/mi-menu/solicitudes-recepcion', label: 'Solicitudes a recepción', icon: <MessageSquareText size={16}/>, roles: ['RECEPCIONISTA', 'ASISTENTE', 'DENTISTA', 'ADMIN'], badge: solPend.recepcion },
    { href: '/mi-menu/presupuestos-sin-aprobar', label: 'Presupuestos sin aprobar', icon: <FileText size={16}/>, roles: ['RECEPCIONISTA', 'ASISTENTE', 'ADMIN'] },
    { href: '/mi-menu/plantillas', label: 'Mis plantillas', icon: <Library size={16}/>, roles: ['DENTISTA', 'ADMIN'] },
    { href: '/mi-menu/liquidacion', label: 'Mi liquidación', icon: <BadgeDollarSign size={16}/>, roles: ['DENTISTA', 'ADMIN'] },
    { href: '/mi-menu/aranceles', label: 'Ver aranceles', icon: <Calculator size={16}/>, roles: ['RECEPCIONISTA', 'DENTISTA', 'ADMIN'] },
    { href: '/mi-menu/horarios-disponibles', label: 'Horarios disponibles', icon: <Clock3 size={16}/>, roles: ['DENTISTA', 'ADMIN'] },
  ]

  const ROL_TEXTO: Record<string, string> = { ADMIN: 'Administración', RECEPCIONISTA: 'Recepción', DENTISTA: 'Doctor(a)', ASISTENTE: 'Asistente' }

  // Título de la pantalla actual (barra superior): para saber siempre dónde estás
  const tituloPagina = (() => {
    if (/^\/pacientes\/[^/]+/.test(pathname)) return 'Ficha del paciente'
    const todos = [...modulosBasicos, ...miTrabajo,
      { href: '/perfil', label: 'Mi perfil' }, { href: '/diaria', label: 'Vista diaria' }, { href: '/devoluciones', label: 'Devoluciones' },
      { href: '/reportes', label: 'Reportes' }, { href: '/administracion', label: 'Administración' }, { href: '/agenda/mapa', label: 'Mapa de box' }]
    const m = todos.filter(t => pathname === t.href || pathname.startsWith(t.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]
    return m?.label || ''
  })()

  if (!mounted) return <html lang="es"><body></body></html>

  return (
    <html lang="es">
      <head>
        <title>AureoDent</title>
      </head>
      <body className="bg-[#F6F3ED] h-screen w-screen font-sans antialiased text-slate-800 overflow-hidden flex">
        <Toaster richColors position="top-right" />
        
        {!isAuthPage && session && (
          <>
            {/* --- MENÚ LATERAL --- */}
            <aside 
              className={`fixed md:relative inset-y-0 left-0 z-50 md:z-0 w-[264px] min-w-[264px] bg-[#0F1B2D] flex flex-col shrink-0 h-full transition-transform duration-300 ease-in-out shadow-2xl md:shadow-none ${
                mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
              }`}
            >
              {/* Logo */}
              <div className="px-5 pt-6 pb-5 flex items-center justify-between gap-3 shrink-0">
                <Link href="/" className="flex items-center gap-3 group" onClick={cerrarMenu}>
                  <div className="shrink-0 w-10 h-10 rounded-xl overflow-hidden ring-1 ring-white/10">
                    <img src="/logo.png" alt="Logo" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="flex flex-col leading-none">
                    <span className="text-[17px] font-extrabold tracking-tight text-white group-hover:text-[#E2C27A] transition-colors">Dignidad</span>
                    <span className="text-[11px] font-medium text-[#8FA0B8] mt-1">Centro Médico y Dental</span>
                  </div>
                </Link>
                <button className="md:hidden text-white/60 hover:text-white p-1" onClick={cerrarMenu} aria-label="Cerrar menú"><X size={22}/></button>
              </div>

              <nav className="flex-1 overflow-y-auto custom-scrollbar px-3 pb-4">
                <SeccionMenu titulo="Día a día" />
                {modulosBasicos.filter(m => tiene(m.roles)).map((m) => (
                  <ItemMenu key={m.href} href={m.href} label={m.label} icon={m.icon} activo={pathname.startsWith(m.href)} onClick={cerrarMenu} grande />
                ))}

                {miTrabajo.some(m => tiene(m.roles)) && <SeccionMenu titulo="Mi trabajo" />}
                {miTrabajo.filter(m => tiene(m.roles)).map((m) => (
                  <ItemMenu key={m.href} href={m.href} label={m.label} icon={m.icon} activo={pathname === m.href} onClick={cerrarMenu} badge={m.badge} />
                ))}

                {rol === 'ADMIN' && (
                  <>
                    <SeccionMenu titulo="Gestión" />
                    <Acordeon titulo="Reportes" icon={<BarChart3 size={18}/>} abierto={showReportMenu} onToggle={() => setShowReportMenu(!showReportMenu)}>
                      <SidebarSubLink href="/reportes/desempeno" label="Desempeño" onClick={cerrarMenu} />
                      <SidebarSubLink href="/reportes/proyeccion" label="Proyección del día" onClick={cerrarMenu} />
                      <SidebarSubLink href="/reportes/excel" label="Exportar Excel" onClick={cerrarMenu} />
                    </Acordeon>
                    <Acordeon titulo="Administración" icon={<LayoutGrid size={18}/>} abierto={showAdminMenu} onToggle={() => setShowAdminMenu(!showAdminMenu)}>
                      <GroupTitle title="Clínica" />
                      <SidebarSubLink href="/administracion/profesionales" label="Personal" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/especialidades" label="Especialidades" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/convenios" label="Convenios" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/convenios/cuotas" label="Cuotas de convenios" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/convenios/fonasa" label="Pagos Fonasa" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/box" label="Gestión de box" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/correos" label="Correos automáticos" onClick={cerrarMenu} />
                      <GroupTitle title="Operaciones" />
                      <SidebarSubLink href="/administracion/laboratorios" label="Laboratorios" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/liquidaciones" label="Liquidaciones" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/configuracion/pagos-pendientes" label="Pagos pendientes" onClick={cerrarMenu} />
                      <SidebarSubLink href="/devoluciones" label="Devoluciones" onClick={cerrarMenu} />
                      <GroupTitle title="Configuración" />
                      <SidebarSubLink href="/administracion/configuracion/aranceles" label="Aranceles y precios" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/configuracion/aranceles/plantillas" label="Plantillas" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/configuracion/bancos" label="Bancos" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/configuracion/documentos" label="Documentos clínicos" onClick={cerrarMenu} />
                      <SidebarSubLink href="/administracion/configuracion/consentimientos" label="Consentimientos" onClick={cerrarMenu} />
                    </Acordeon>
                  </>
                )}
              </nav>

              {/* Usuario: perfil y salir (antes, tocar el avatar cerraba la sesión sin aviso) */}
              <div className="shrink-0 p-3 border-t border-white/[0.06]">
                <div className="flex items-center gap-3 p-2 rounded-xl">
                  <div className="w-9 h-9 rounded-full bg-[#C9A24B] text-[#0F1B2D] flex items-center justify-center font-extrabold shrink-0">
                    {perfil?.nombre_completo?.[0]?.toUpperCase() || 'U'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold text-white truncate capitalize">{perfil?.nombre_completo || 'Usuario'}</p>
                    <p className="text-[11px] text-[#8FA0B8]">{(rol && ROL_TEXTO[rol]) || ''}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <Link href="/perfil" onClick={cerrarMenu} className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[12px] font-semibold transition-colors ${pathname.startsWith('/perfil') ? 'bg-white/10 text-white' : 'text-[#B7C3D4] hover:bg-white/5 hover:text-white'}`}>
                    <User size={14}/> Mi perfil
                  </Link>
                  <button onClick={() => { if (window.confirm('¿Cerrar sesión?')) handleSignOut() }} className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-[12px] font-semibold text-[#B7C3D4] hover:bg-red-500/10 hover:text-red-300 transition-colors">
                    <LogOut size={14}/> Salir
                  </button>
                </div>
              </div>
            </aside>
            
            {/* Fondo oscuro del menú en celular */}
            <AnimatePresence>
              {mobileMenuOpen && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-[#0F1B2D]/70 backdrop-blur-sm z-40 md:hidden" onClick={cerrarMenu} />
              )}
            </AnimatePresence>
            
            {/* --- CONTENEDOR PRINCIPAL --- */}
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[#F6F3ED] relative z-10">
              
              {/* BARRA SUPERIOR */}
              <header className="h-16 min-h-16 bg-white/95 backdrop-blur flex items-center gap-3 md:gap-6 px-3 md:px-8 shrink-0 border-b border-[#E6DFD2] relative z-50">
                <button className="md:hidden shrink-0 text-slate-600 hover:text-slate-900 bg-slate-100 p-2 rounded-xl" onClick={() => setMobileMenuOpen(true)} aria-label="Abrir menú">
                  <Menu size={20}/>
                </button>

                {tituloPagina && <h2 className="hidden lg:block text-[15px] font-bold text-[#0F1B2D] whitespace-nowrap">{tituloPagina}</h2>}
                  
                {/* Buscador de pacientes (también en celular) */}
                <div ref={searchRef} className="relative flex-1 min-w-0 md:max-w-[440px] lg:mx-auto z-50">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        {buscando ? <Loader2 size={16} className="animate-spin text-[#C9A24B]" /> : <Search size={16} />}
                    </div>
                    <input
                        ref={inputBusquedaRef}
                        type="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        placeholder="Buscar paciente por nombre o RUT"
                        onKeyDown={(e) => { if (e.key === 'Enter' && resultados[0]) { router.push(`/pacientes/${resultados[0].id}`); setBusqueda(''); setMostrarResultados(false); (e.target as HTMLInputElement).blur(); } }}
                        className="w-full bg-[#F6F3ED] border border-transparent h-10 pl-10 pr-4 md:pr-16 rounded-xl text-[14px] text-slate-800 outline-none focus:border-[#C9A24B]/60 focus:bg-white placeholder:text-slate-400 transition-all"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        onFocus={() => busqueda.length > 2 && setMostrarResultados(true)}
                    />
                    <kbd className="hidden md:block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 bg-white border border-slate-200 rounded-md px-1.5 py-0.5 pointer-events-none">Ctrl K</kbd>
                    <AnimatePresence>
                        {mostrarResultados && (
                            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="fixed left-3 right-3 top-[68px] md:absolute md:left-0 md:right-0 md:top-full md:mt-2 bg-white rounded-2xl shadow-[0_20px_50px_-12px_rgba(15,27,45,0.25)] border border-[#E6DFD2] overflow-hidden text-slate-900 z-[9999]">
                                {resultados.length > 0 ? (
                                    resultados.map(p => (
                                        <Link key={p.id} href={`/pacientes/${p.id}`} onClick={() => { setBusqueda(''); setMostrarResultados(false); }} className="flex items-center gap-3 px-4 py-3 hover:bg-[#F6F3ED] transition-colors border-b border-slate-100 last:border-b-0 group">
                                            <div className="w-9 h-9 shrink-0 bg-[#F3EAD6] text-[#8A6D2F] rounded-full flex items-center justify-center font-bold text-[13px] uppercase">{p.nombre?.[0]}{p.apellido?.trim()?.[0]}</div>
                                            <div className="min-w-0">
                                                <p className="font-semibold text-[14px] text-slate-800 leading-tight truncate">{p.nombre} {p.apellido}</p>
                                                <p className="text-[12px] text-slate-500 mt-0.5">{p.rut}</p>
                                            </div>
                                            <ChevronRight className="ml-auto text-slate-300 group-hover:text-[#C9A24B] transition-colors" size={16} />
                                        </Link>
                                    ))
                                ) : (
                                    <div className="p-5 text-center text-sm text-slate-500">No se encontraron pacientes.</div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Usuario (solo muestra; perfil y salir están abajo en el menú) */}
                <Link href="/perfil" className="hidden sm:flex items-center gap-3 shrink-0 group" title="Mi perfil">
                  <div className="flex flex-col items-end text-right">
                    <span className="text-[13px] font-bold text-slate-800 capitalize group-hover:text-[#8A6D2F] transition-colors">{perfil?.nombre_completo || 'Usuario'}</span>
                    <span className="text-[11px] text-slate-500">{(rol && ROL_TEXTO[rol]) || ''}</span>
                  </div>
                  <div className="w-9 h-9 rounded-full bg-[#C9A24B] flex items-center justify-center font-extrabold text-[#0F1B2D] relative">
                    {perfil?.nombre_completo?.[0]?.toUpperCase() || 'U'}
                    <div className="absolute -bottom-0.5 -right-0.5 bg-emerald-500 w-3 h-3 rounded-full border-2 border-white" />
                  </div>
                </Link>
              </header>

              {/* CONTENIDO DE LAS PÁGINAS */}
              <main className="flex-1 w-full h-full overflow-y-auto overflow-x-hidden relative bg-[#F6F3ED] custom-scrollbar block">
                {children}
              </main>

            </div>
          </>
        )}

        {isAuthPage && <main className="flex-1 w-full bg-[#F6F3ED]">{children}</main>}
        
        {!isAuthPage && session && <ChatGlobal session={session} />}
        {!isAuthPage && session && perfil && <AvisoSolicitudes userId={session.user.id} rol={perfil.rol} onPendientes={(total, general, recepcion) => setSolPend({ total, general, recepcion })} />}
      </body>
    </html>
  )
}

function SeccionMenu({ titulo }: { titulo: string }) {
  return <p className="px-3 pt-5 pb-1.5 text-[11px] font-bold text-[#6F819B] uppercase tracking-[0.08em]">{titulo}</p>
}

function ItemMenu({ href, label, icon, activo, onClick, badge = 0, grande = false }: { href: string, label: string, icon: React.ReactNode, activo: boolean, onClick: () => void, badge?: number, grande?: boolean }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`relative flex items-center gap-3 px-3 ${grande ? 'py-2.5 text-[14px]' : 'py-2 text-[13px]'} rounded-xl transition-colors group ${
        activo ? 'bg-[#C9A24B]/15 text-white font-bold' : 'text-[#B7C3D4] font-medium hover:text-white hover:bg-white/[0.05]'
      }`}
    >
      {activo && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#C9A24B]" />}
      <span className={`shrink-0 ${activo ? 'text-[#E2C27A]' : 'text-[#7F91AA] group-hover:text-[#E2C27A]'}`}>{icon}</span>
      <span className="truncate">{label}</span>
      {badge > 0 && <span className="ml-auto min-w-[20px] rounded-full bg-[#C9A24B] px-1.5 py-0.5 text-center text-[11px] font-extrabold leading-none text-[#0F1B2D]">{badge}</span>}
    </Link>
  )
}

function Acordeon({ titulo, icon, abierto, onToggle, children }: { titulo: string, icon: React.ReactNode, abierto: boolean, onToggle: () => void, children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <button onClick={onToggle} className={`flex items-center justify-between px-3 py-2.5 rounded-xl transition-colors group text-[14px] ${abierto ? 'text-white font-bold' : 'text-[#B7C3D4] font-medium hover:text-white hover:bg-white/[0.05]'}`}>
        <span className="flex items-center gap-3">
          <span className={abierto ? 'text-[#E2C27A]' : 'text-[#7F91AA] group-hover:text-[#E2C27A]'}>{icon}</span>
          {titulo}
        </span>
        <ChevronDown size={16} className={`transition-transform duration-200 ${abierto ? 'rotate-180 text-[#E2C27A]' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {abierto && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-col border-l border-white/10 ml-[21px] mt-1 mb-2 pb-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SidebarSubLink({ href, label, onClick, badge = 0 }: { href: string, label: string, onClick: () => void, badge?: number }) {
  const pathname = usePathname();
  const isActive = pathname === href;
  
  return (
    <Link 
      href={href} 
      onClick={onClick}
      className={`relative flex items-center gap-3 px-4 py-[7px] text-[13px] transition-colors rounded-r-xl ${
        isActive 
          ? 'text-[#E2C27A] font-bold bg-white/[0.05]' 
          : 'text-[#B7C3D4] font-medium hover:text-white hover:bg-white/[0.05]'
      }`}
    >
      {isActive && <div className="absolute -left-[4px] w-[7px] h-[7px] rounded-full bg-[#C9A24B]" />}
      <span>{label}</span>
      {badge > 0 && <span className="ml-auto min-w-[18px] rounded-full bg-[#C9A24B] px-1.5 py-0.5 text-center text-[10px] font-black leading-none text-[#0A111F]">{badge}</span>}
    </Link>
  )
}

function GroupTitle({ title }: { title: string }) {
  return (
    <div className="mt-4 mb-1.5 px-4 flex items-center gap-2">
      <span className="text-[10px] font-bold text-white/35 uppercase tracking-[0.08em]">{title}</span>
      <div className="flex-1 border-t border-white/5"></div>
    </div>
  )
}
