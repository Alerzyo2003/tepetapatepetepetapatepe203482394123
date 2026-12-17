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
  Loader2, UserCheck, Menu, X, ChevronDown, Target, Inbox, Wrench, Sun, Moon, Bell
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
  const [showMiMenu, setShowMiMenu] = useState(false)
  const [showSolMenu, setShowSolMenu] = useState(false)
  // Tema claro / oscuro: cada usuario lo elige y queda guardado en este equipo
  const [tema, setTema] = useState<'claro' | 'oscuro'>('claro')

  const searchRef = useRef<HTMLDivElement>(null)
  const inputBusquedaRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try { const t = localStorage.getItem('aureodent-tema'); if (t === 'oscuro' || t === 'claro') setTema(t) } catch {}
    setMounted(true)
  }, [])

  const cambiarTema = (t: 'claro' | 'oscuro') => {
    document.documentElement.classList.add('cambiando-tema')
    setTema(t)
    try { localStorage.setItem('aureodent-tema', t) } catch {}
    setTimeout(() => document.documentElement.classList.remove('cambiando-tema'), 350)
  }

  // Al imprimir, siempre en claro
  useEffect(() => {
    const antes = () => document.documentElement.setAttribute('data-tema', 'claro')
    const despues = () => document.documentElement.setAttribute('data-tema', tema)
    window.addEventListener('beforeprint', antes); window.addEventListener('afterprint', despues)
    return () => { window.removeEventListener('beforeprint', antes); window.removeEventListener('afterprint', despues) }
  }, [tema])

  // Auto-abrir acordeones si estás en esa ruta
  useEffect(() => {
    if (pathname.startsWith('/administracion')) setShowAdminMenu(true);
    if (pathname.startsWith('/reportes')) setShowReportMenu(true);
    if (/^\/mi-menu\/solicitudes/.test(pathname)) setShowSolMenu(true);
    else if (pathname.startsWith('/mi-menu')) setShowMiMenu(true);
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
    { href: '/agenda', label: 'Agenda', icon: <Calendar size={19}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
    { href: '/pacientes', label: 'Pacientes', icon: <Users size={19}/>, roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'] },
    { href: '/cajas', label: 'Cajas', icon: <Briefcase size={19}/>, roles: ['ADMIN', 'RECEPCIONISTA'] },
    { href: '/seguimiento', label: 'Seguimiento', icon: <Target size={19}/>, roles: ['ADMIN', 'RECEPCIONISTA'] },
  ]
  const solicitudes = [
    { href: '/mi-menu/solicitudes-agenda', label: 'De agenda', roles: ['ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'], badge: solPend.total - solPend.general - solPend.recepcion },
    { href: '/mi-menu/solicitudes', label: 'A administración', roles: ['RECEPCIONISTA', 'ASISTENTE', 'DENTISTA', 'ADMIN'], badge: solPend.general },
    { href: '/mi-menu/solicitudes-recepcion', label: 'A recepción', roles: ['RECEPCIONISTA', 'ASISTENTE', 'DENTISTA', 'ADMIN'], badge: solPend.recepcion },
  ]
  const herramientas = [
    { href: '/mi-menu/presupuestos-sin-aprobar', label: 'Presupuestos sin aprobar', roles: ['RECEPCIONISTA', 'ASISTENTE', 'ADMIN'] },
    { href: '/mi-menu/plantillas', label: 'Mis plantillas', roles: ['DENTISTA', 'ADMIN'] },
    { href: '/mi-menu/liquidacion', label: 'Mi liquidación', roles: ['DENTISTA', 'ADMIN'] },
    { href: '/mi-menu/aranceles', label: 'Aranceles', roles: ['RECEPCIONISTA', 'DENTISTA', 'ADMIN'] },
    { href: '/mi-menu/horarios-disponibles', label: 'Horarios disponibles', roles: ['DENTISTA', 'ADMIN'] },
  ]
  const totalSolicitudes = solPend.total

  const ROL_TEXTO: Record<string, string> = { ADMIN: 'Administración', RECEPCIONISTA: 'Recepción', DENTISTA: 'Doctor(a)', ASISTENTE: 'Asistente' }

  const tituloPagina = (() => {
    if (/^\/pacientes\/[^/]+/.test(pathname)) return 'Ficha del paciente'
    const todos = [...modulosBasicos,
      ...solicitudes.map(x => ({ href: x.href, label: `Solicitudes ${x.label.toLowerCase()}` })), ...herramientas,
      { href: '/perfil', label: 'Mi perfil' }, { href: '/diaria', label: 'Vista diaria' }, { href: '/devoluciones', label: 'Devoluciones' },
      { href: '/reportes', label: 'Reportes' }, { href: '/administracion', label: 'Administración' }, { href: '/agenda/mapa', label: 'Mapa de box' }]
    const m = todos.filter(t => pathname === t.href || pathname.startsWith(t.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]
    return m?.label || ''
  })()

  if (!mounted) return <html lang="es"><body></body></html>

  return (
    <html lang="es" data-tema={tema}>
      <head>
        <title>AureoDent</title>
      </head>
      <body className="bg-[var(--ui-bg)] h-screen w-screen font-sans antialiased text-[var(--ui-text)] overflow-hidden flex">
        <Toaster richColors position="top-right" theme={tema === 'oscuro' ? 'dark' : 'light'} />
        
        {!isAuthPage && session && (
          <>
            {/* --- MENÚ LATERAL --- */}
            <aside 
              className={`fixed md:relative inset-y-0 left-0 z-50 md:z-0 w-[244px] min-w-[244px] bg-[var(--ui-sidebar)] border-r border-[var(--ui-line)] flex flex-col shrink-0 h-full transition-transform duration-300 ease-in-out shadow-2xl md:shadow-none ${
                mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
              }`}
            >
              <div className="h-16 px-4 flex items-center justify-between gap-3 shrink-0">
                <Link href="/" className="flex items-center gap-2.5 group" onClick={cerrarMenu}>
                  <div className="shrink-0 w-9 h-9 rounded-xl overflow-hidden ring-1 ring-[var(--ui-line)]">
                    <img src="/logo.png" alt="Logo" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="flex flex-col leading-none">
                    <span className="text-[16px] font-extrabold tracking-tight text-[var(--ui-text)]">Dignidad</span>
                    <span className="text-[11px] font-medium text-[var(--ui-muted)] mt-1">AureoDent</span>
                  </div>
                </Link>
                <button className="md:hidden text-[var(--ui-muted)] hover:text-[var(--ui-text)] p-1" onClick={cerrarMenu} aria-label="Cerrar menú"><X size={22}/></button>
              </div>

              <nav className="flex-1 overflow-y-auto custom-scrollbar px-3 pt-2 pb-4 space-y-0.5">
                {modulosBasicos.filter(m => tiene(m.roles)).map((m) => (
                  <ItemMenu key={m.href} href={m.href} label={m.label} icon={m.icon} activo={pathname.startsWith(m.href)} onClick={cerrarMenu} />
                ))}

                <div className="h-px bg-[var(--ui-line)] mx-2 !my-3" />

                {solicitudes.some(m => tiene(m.roles)) && (
                  <Acordeon titulo="Solicitudes" icon={<Inbox size={19}/>} abierto={showSolMenu} onToggle={() => setShowSolMenu(!showSolMenu)} badge={totalSolicitudes}>
                    {solicitudes.filter(m => tiene(m.roles)).map(m => <SidebarSubLink key={m.href} href={m.href} label={m.label} badge={m.badge} onClick={cerrarMenu} />)}
                  </Acordeon>
                )}
                {herramientas.some(m => tiene(m.roles)) && (
                  <Acordeon titulo="Mis herramientas" icon={<Wrench size={19}/>} abierto={showMiMenu} onToggle={() => setShowMiMenu(!showMiMenu)}>
                    {herramientas.filter(m => tiene(m.roles)).map(m => <SidebarSubLink key={m.href} href={m.href} label={m.label} onClick={cerrarMenu} />)}
                  </Acordeon>
                )}

                {rol === 'ADMIN' && (
                  <>
                    <Acordeon titulo="Reportes" icon={<BarChart3 size={19}/>} abierto={showReportMenu} onToggle={() => setShowReportMenu(!showReportMenu)}>
                      <SidebarSubLink href="/reportes/desempeno" label="Desempeño" onClick={cerrarMenu} />
                      <SidebarSubLink href="/reportes/proyeccion" label="Proyección del día" onClick={cerrarMenu} />
                      <SidebarSubLink href="/reportes/excel" label="Exportar Excel" onClick={cerrarMenu} />
                    </Acordeon>
                    <Acordeon titulo="Administración" icon={<LayoutGrid size={19}/>} abierto={showAdminMenu} onToggle={() => setShowAdminMenu(!showAdminMenu)}>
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

              {/* Usuario: tema, perfil y salir */}
              <div className="shrink-0 p-3 border-t border-[var(--ui-line)] space-y-2">
                <div className="flex items-center p-1 rounded-xl bg-[var(--ui-soft)]">
                  <button onClick={() => cambiarTema('claro')} className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${tema === 'claro' ? 'bg-[var(--ui-card)] text-[var(--ui-text)] shadow-sm' : 'text-[var(--ui-muted)]'}`}>
                    <Sun size={14}/> Claro
                  </button>
                  <button onClick={() => cambiarTema('oscuro')} className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${tema === 'oscuro' ? 'bg-[var(--ui-card)] text-[var(--ui-text)] shadow-sm' : 'text-[var(--ui-muted)]'}`}>
                    <Moon size={14}/> Oscuro
                  </button>
                </div>
                <div className="flex items-center gap-2.5 px-1">
                  <Link href="/perfil" onClick={cerrarMenu} className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl p-1 -m-1 hover:bg-[var(--ui-soft)] transition-colors" title="Mi perfil">
                    <div className="w-9 h-9 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent-text)] flex items-center justify-center font-extrabold shrink-0">
                      {perfil?.nombre_completo?.[0]?.toUpperCase() || 'U'}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[var(--ui-text)] truncate capitalize">{perfil?.nombre_completo || 'Usuario'}</p>
                      <p className="text-[11px] text-[var(--ui-muted)]">{(rol && ROL_TEXTO[rol]) || ''}</p>
                    </div>
                  </Link>
                  <button onClick={() => { if (window.confirm('¿Cerrar sesión?')) handleSignOut() }} className="p-2 rounded-lg text-[var(--ui-muted)] hover:text-red-600 hover:bg-red-50 transition-colors" title="Cerrar sesión" aria-label="Cerrar sesión">
                    <LogOut size={17}/>
                  </button>
                </div>
              </div>
            </aside>
            
            <AnimatePresence>
              {mobileMenuOpen && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-40 md:hidden" onClick={cerrarMenu} />
              )}
            </AnimatePresence>
            
            {/* --- CONTENEDOR PRINCIPAL --- */}
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--ui-bg)] relative z-10">
              
              <header className="h-16 min-h-16 bg-[var(--ui-card)]/80 backdrop-blur-md flex items-center gap-3 md:gap-6 px-3 md:px-8 shrink-0 border-b border-[var(--ui-line)] relative z-50">
                <button className="md:hidden shrink-0 text-[var(--ui-muted)] hover:text-[var(--ui-text)] bg-[var(--ui-soft)] p-2 rounded-xl" onClick={() => setMobileMenuOpen(true)} aria-label="Abrir menú">
                  <Menu size={20}/>
                </button>

                {tituloPagina && <h2 className="hidden lg:block text-[15px] font-bold text-[var(--ui-text)] whitespace-nowrap">{tituloPagina}</h2>}
                  
                <div ref={searchRef} className="relative flex-1 min-w-0 md:max-w-[460px] lg:mx-auto z-50">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ui-muted)] pointer-events-none">
                        {buscando ? <Loader2 size={16} className="animate-spin text-[var(--ui-accent)]" /> : <Search size={16} />}
                    </div>
                    <input
                        ref={inputBusquedaRef}
                        type="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        placeholder="Buscar paciente por nombre o RUT"
                        onKeyDown={(e) => { if (e.key === 'Enter' && resultados[0]) { router.push(`/pacientes/${resultados[0].id}`); setBusqueda(''); setMostrarResultados(false); (e.target as HTMLInputElement).blur(); } }}
                        className="w-full bg-[var(--ui-soft)] border border-transparent h-10 pl-10 pr-4 md:pr-16 rounded-full text-[14px] text-[var(--ui-text)] outline-none focus:border-[var(--ui-accent)] focus:bg-[var(--ui-card)] placeholder:text-[var(--ui-muted)] transition-all"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        onFocus={() => busqueda.length > 2 && setMostrarResultados(true)}
                    />
                    <kbd className="hidden md:block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-[var(--ui-muted)] bg-[var(--ui-card)] border border-[var(--ui-line)] rounded-md px-1.5 py-0.5 pointer-events-none">Ctrl K</kbd>
                    <AnimatePresence>
                        {mostrarResultados && (
                            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="fixed left-3 right-3 top-[68px] md:absolute md:left-0 md:right-0 md:top-full md:mt-2 bg-[var(--ui-card)] rounded-2xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.25)] border border-[var(--ui-line)] overflow-hidden z-[9999]">
                                {resultados.length > 0 ? (
                                    resultados.map(p => (
                                        <Link key={p.id} href={`/pacientes/${p.id}`} onClick={() => { setBusqueda(''); setMostrarResultados(false); }} className="flex items-center gap-3 px-4 py-3 hover:bg-[var(--ui-soft)] transition-colors border-b border-[var(--ui-line)] last:border-b-0 group">
                                            <div className="w-9 h-9 shrink-0 bg-[var(--ui-accent-soft)] text-[var(--ui-accent-text)] rounded-full flex items-center justify-center font-bold text-[13px] uppercase">{p.nombre?.[0]}{p.apellido?.trim()?.[0]}</div>
                                            <div className="min-w-0">
                                                <p className="font-semibold text-[14px] text-[var(--ui-text)] leading-tight truncate">{p.nombre} {p.apellido}</p>
                                                <p className="text-[12px] text-[var(--ui-muted)] mt-0.5">{p.rut}</p>
                                            </div>
                                            <ChevronRight className="ml-auto text-[var(--ui-muted)] group-hover:text-[var(--ui-accent)] transition-colors" size={16} />
                                        </Link>
                                    ))
                                ) : (
                                    <div className="p-5 text-center text-sm text-[var(--ui-muted)]">No se encontraron pacientes.</div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                <div className="hidden sm:flex items-center gap-1 shrink-0">
                  <button onClick={() => cambiarTema(tema === 'oscuro' ? 'claro' : 'oscuro')} className="p-2.5 rounded-full text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:bg-[var(--ui-soft)] transition-colors" title={tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} aria-label="Cambiar tema">
                    {tema === 'oscuro' ? <Sun size={18}/> : <Moon size={18}/>}
                  </button>
                  <Link href="/mi-menu/solicitudes-agenda" className="relative p-2.5 rounded-full text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:bg-[var(--ui-soft)] transition-colors" title="Solicitudes pendientes" aria-label="Solicitudes">
                    <Bell size={18}/>
                    {totalSolicitudes > 0 && <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{totalSolicitudes}</span>}
                  </Link>
                </div>
              </header>

              <main className="flex-1 w-full h-full overflow-y-auto overflow-x-hidden relative bg-[var(--ui-bg)] custom-scrollbar block">
                {children}
              </main>

            </div>
          </>
        )}

        {isAuthPage && <main className="flex-1 w-full bg-[var(--ui-bg)]">{children}</main>}
        
        {!isAuthPage && session && <ChatGlobal session={session} />}
        {!isAuthPage && session && perfil && <AvisoSolicitudes userId={session.user.id} rol={perfil.rol} onPendientes={(total, general, recepcion) => setSolPend({ total, general, recepcion })} />}
      </body>
    </html>
  )
}

function ItemMenu({ href, label, icon, activo, onClick }: { href: string, label: string, icon: React.ReactNode, activo: boolean, onClick: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`relative flex items-center gap-3 px-3 py-2.5 text-[14px] rounded-xl transition-colors group ${
        activo ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent-text)] font-bold' : 'text-[var(--ui-muted)] font-semibold hover:text-[var(--ui-text)] hover:bg-[var(--ui-soft)]'
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </Link>
  )
}

function Acordeon({ titulo, icon, abierto, onToggle, children, badge = 0 }: { titulo: string, icon: React.ReactNode, abierto: boolean, onToggle: () => void, children: React.ReactNode, badge?: number }) {
  return (
    <div className="flex flex-col">
      <button onClick={onToggle} className={`flex items-center justify-between px-3 py-2.5 rounded-xl transition-colors text-[14px] ${abierto ? 'text-[var(--ui-text)] font-bold' : 'text-[var(--ui-muted)] font-semibold hover:text-[var(--ui-text)] hover:bg-[var(--ui-soft)]'}`}>
        <span className="flex items-center gap-3">
          {icon}
          {titulo}
        </span>
        <span className="flex items-center gap-2">
          {badge > 0 && <span className="min-w-[20px] rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white">{badge}</span>}
          <ChevronDown size={16} className={`transition-transform duration-200 ${abierto ? 'rotate-180' : ''}`} />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {abierto && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-col ml-[22px] pl-3 border-l border-[var(--ui-line)] mt-0.5 mb-1.5">{children}</div>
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
      className={`flex items-center gap-2 px-3 py-[7px] text-[13px] rounded-lg transition-colors ${
        isActive ? 'text-[var(--ui-accent-text)] font-bold bg-[var(--ui-accent-soft)]' : 'text-[var(--ui-muted)] font-medium hover:text-[var(--ui-text)] hover:bg-[var(--ui-soft)]'
      }`}
    >
      <span className="truncate">{label}</span>
      {badge > 0 && <span className="ml-auto min-w-[18px] rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[10px] font-bold leading-none text-white">{badge}</span>}
    </Link>
  )
}

function GroupTitle({ title }: { title: string }) {
  return <p className="mt-3 mb-1 px-3 text-[10.5px] font-bold text-[var(--ui-muted)] uppercase tracking-[0.06em] opacity-70">{title}</p>
}
