'use client'
import { useEffect, useState } from 'react'
import { useParams, usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { User, ClipboardList, Activity, Wallet, ArrowLeft, UserCircle, Loader2, Coins, Lock, Spline, CalendarClock, ImageIcon, History, CalendarDays, ScanLine } from 'lucide-react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import dynamic from 'next/dynamic'

// --- LAZY LOADING DE MODALES ---
const ModalAgendarCita = dynamic(() => import('@/components/Modales/ModalAgendarCita'), { ssr: false })
const ModalTicketCita = dynamic(() => import('@/components/Modales/ModalTicketCita'), { ssr: false })
const ModalEditarAntecedentes = dynamic(() => import('@/components/Modales/ModalEditarAntecedentes'), { ssr: false })
const ModalHistorialCitas = dynamic(() => import('@/components/Modales/DropdownHistorial'), { ssr: false })
const ModalProximasCitas = dynamic(() => import('@/components/Modales/DropdownProximasCitas'), { ssr: false })
const ModalRxTomada = dynamic(() => import('@/components/Modales/ModalRxTomada'), { ssr: false })

export default function PacienteLayout({ children }: { children: React.ReactNode }) {
  const params = useParams()
  const id = params.id as string
  const pathname = usePathname()
  const router = useRouter()
  const [mounted, setMounted] = useState(false);
  
  const [paciente, setPaciente] = useState<any>(null)
  const [modalRxAbierto, setModalRxAbierto] = useState(false)
  const [antecedentes, setAntecedentes] = useState<any[]>([])
  const [proximasCitas, setProximasCitas] = useState<any[]>([])
  const [citasAnteriores, setCitasAnteriores] = useState<any[]>([])
  
  const [perfil, setPerfil] = useState<any>(null)

  // Estados de Modales
  const [modalHistorialAbierto, setModalHistorialAbierto] = useState(false)
  const [modalCitasAbierto, setModalCitasAbierto] = useState(false)
  const [modalAgendarAbierto, setModalAgendarAbierto] = useState(false)
  const [mostrarTicket, setMostrarTicket] = useState(false)
  const [citaConfirmadaData, setCitaConfirmadaData] = useState<any>(null)
  const [modalEdicionAntecedentes, setModalEdicionAntecedentes] = useState(false)
  const [categoriaActiva, setCategoriaActiva] = useState<'alerta' | 'enfermedad' | 'medicamento'>('alerta')

  const actualizarMotivoCita = async (citaId: string, nuevoMotivo: string) => {
    try {
      const { error } = await supabase
        .from('citas')
        .update({ motivo: nuevoMotivo })
        .eq('id', citaId);

      if (error) throw error;

      setProximasCitas((citasPrevias) =>
        citasPrevias.map((cita) =>
          cita.id === citaId ? { ...cita, motivo: nuevoMotivo } : cita
        )
      );
    } catch (error) {
      console.error('Error al actualizar el motivo de la cita:', error);
      alert('No se pudo actualizar el motivo. Inténtalo de nuevo.');
    }
  };

  const calcularEdad = (fechaNac: string) => {
    if (!fechaNac) return 'N/A';
    const hoy = new Date();
    const cumple = new Date(fechaNac);
    let edad = hoy.getFullYear() - cumple.getFullYear();
    const m = hoy.getMonth() - cumple.getMonth();
    if (m < 0 || (m === 0 && hoy.getDate() < cumple.getDate())) edad--;
    return edad + ' años';
  }

  useEffect(() => {
    setMounted(true);
    const getUserProfile = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        const { data: pData } = await supabase.from('perfiles').select('rol, id').eq('id', session.user.id).single()
        setPerfil(pData)
      }
    }
    getUserProfile()
  }, [])

  useEffect(() => {
    if (!id) return;
    fetchDatosMaestros();

    const channel = supabase
      .channel('cambios-paciente')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'pacientes', filter: `id=eq.${id}` }, (payload) => { 
        setPaciente((prev: any) => ({ ...prev, ...payload.new })); 
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'antecedentes', filter: `paciente_id=eq.${id}` }, () => {
        fetchAntecedentes();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id])

  async function fetchAntecedentes() {
    const { data } = await supabase.from('antecedentes').select('id, categoria, contenido').eq('paciente_id', id)
    if (data) setAntecedentes(data)
  }

  async function fetchDatosMaestros() {
    try {
      const hoy = new Date().toISOString();
      const [resPac, resAnt, resCitasProx, resCitasAnt, resProfs] = await Promise.all([
        supabase.from('pacientes').select('id, nombre, apellido, rut, sexo, fecha_nacimiento, prevision, telefono, activo').eq('id', id).maybeSingle(),
        supabase.from('antecedentes').select('id, categoria, contenido').eq('paciente_id', id),
        supabase.from('citas').select('id, inicio, fin, estado, estado_confirmacion, motivo, profesional_id')
          .eq('paciente_id', id).gte('inicio', hoy).neq('estado', 'cancelada').order('inicio', { ascending: true }).limit(3),
        supabase.from('citas').select('id, inicio, fin, estado, estado_confirmacion, motivo, profesional_id')
          .eq('paciente_id', id).lt('inicio', hoy).order('inicio', { ascending: false }).limit(10),
        supabase.from('profesionales').select('user_id, nombre, apellido')
      ]);
      
      if (resPac.data) setPaciente(resPac.data);
      if (resAnt.data) setAntecedentes(resAnt.data);
      
      const mapearCitas = (citasData: any[]) => citasData.map(cita => {
        const prof = resProfs.data?.find((p: any) => p.user_id === cita.profesional_id);
        return { ...cita, profesional_nombre: prof ? `Dr. ${prof.nombre.split(' ')[0]} ${prof.apellido.split(' ')[0]}` : 'Especial.' };
      });

      if (resCitasProx.data) setProximasCitas(mapearCitas(resCitasProx.data));
      if (resCitasAnt.data) setCitasAnteriores(mapearCitas(resCitasAnt.data));

    } catch (err) { console.error(err) }
  }

  const abrirEdicionRapida = (categoria: 'alerta' | 'enfermedad' | 'medicamento') => {
    setCategoriaActiva(categoria);
    setModalEdicionAntecedentes(true);
  };

  // Mismo criterio que la página de pagos: solo administración y recepción
  const rolesPermitidos = ['ADMIN', 'RECEPCIONISTA'];
  const puedeVerFinanzas = rolesPermitidos.includes(perfil?.rol);
  const puedeVerRecetas = ['DENTISTA', 'ADMIN', 'RECEPCIONISTA', 'ASISTENTE'].includes(perfil?.rol);
  const puedeMarcarRx = ['DENTISTA', 'ADMIN', 'RECEPCIONISTA', 'ASISTENTE'].includes(perfil?.rol);
  // Cita de hoy (si hay) para pre-marcar en "Rx tomada" las piezas que dice el motivo
  const hoyLocal = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
  const citaDeHoy = [...citasAnteriores, ...proximasCitas].find((c: any) => String(c.inicio || '').startsWith(hoyLocal) && !['cancelada', 'no_asiste'].includes(c.estado));

  if (!paciente) return (
    <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50">
      <Loader2 size={32} className="animate-spin text-blue-600 mb-4" />
      <h3 className="text-lg font-black uppercase text-slate-500">Cargando ficha...</h3>
    </div>
  )

  if (paciente && paciente.activo === false) return (
    <div className="h-screen flex items-center justify-center bg-[#FDFDFD] p-6 selection:bg-red-100">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-[var(--ui-card)] max-w-lg w-full p-10 rounded-[3.5rem] shadow-2xl border border-red-50 text-center flex flex-col items-center">
        <Lock size={48} strokeWidth={2.5} className="text-red-500 mb-4" />
        <h1 className="text-3xl font-black text-slate-900 uppercase tracking-tighter mb-3">Ficha Bloqueada</h1>
        <p className="text-sm font-bold text-slate-500 mb-8">Este paciente ha sido marcado como inactivo.</p>
        <button onClick={() => router.back()} className="w-full bg-slate-900 text-white font-black text-[11px] uppercase tracking-[0.2em] py-5 rounded-2xl">
          Volver Atrás
        </button>
      </motion.div>
    </div>
  )

  const esFicha = pathname.startsWith(`/pacientes/${id}`) && !pathname.includes('/datos') && !pathname.includes('/tratamientos') && !pathname.includes('/periodontograma') && !pathname.includes('/odontograma') && !pathname.includes('/archivos') && !pathname.includes('/pagos');
  const esTratamientos = pathname.includes('/tratamientos');
  // Secciones que llevan la imagen de fondo de pacientes. Se pone aquí (ancho completo, bajo el header)
  // y no dentro de cada página, porque dentro del contenedor centrado la imagen quedaba encajonada
  // y se veían sus bordes blancos. Tratamientos maneja su propio fondo.
  // Pestañas con imagen propia; el resto de la ficha usa fondo-pacientes.png
  const fondosPorSeccion: Record<string, string> = {
    '/pagos': '/fondo-pagos.png',
    '/archivos': '/fondo-archivos.png',
  };
  const seccionConFondoPropio = Object.keys(fondosPorSeccion).find(seccion => pathname.includes(seccion));
  const usaFondoPacientes = pathname === `/pacientes/${id}` || // Resumen
    ['/evoluciones', '/antecedentes', '/consentimientos', '/periodontograma', '/odontograma', '/rx-documentos', '/recetas', '/documentos']
      .some(seccion => pathname.includes(seccion));
  // Rediseño: sin imágenes de fondo (se veían recargadas); queda el fondo limpio del tema
  const imagenFondo: string | null = null;
  void seccionConFondoPropio; void usaFondoPacientes; void esTratamientos;
  const conFondo = !!imagenFondo;
  const alertas = antecedentes.filter(a => a.categoria === 'alerta');
  const enfermedades = antecedentes.filter(a => a.categoria === 'enfermedad');
  const medicamentos = antecedentes.filter(a => a.categoria === 'medicamento');

  return (
    <div className="min-h-screen flex flex-col font-sans text-left bg-[var(--ui-bg)] print:block">
      <header className="bg-[var(--ui-card)] relative lg:sticky top-0 z-40 border-b border-[var(--ui-line)] print:hidden max-w-full">
        
        {/* PACIENTE + ACCIONES */}
        <div className="px-4 md:px-6 pt-4 pb-3 w-full flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
          <div className="flex items-center gap-3.5 min-w-0 w-full lg:w-auto">
            <a href="/agenda" className="hidden sm:flex w-9 h-9 items-center justify-center rounded-xl border border-[var(--ui-line)] text-slate-500 hover:text-[var(--ui-text)] hover:border-[var(--ui-accent)] transition-colors shrink-0" title="Volver a la agenda">
              <ArrowLeft size={16} />
            </a>
            <div className="w-12 h-12 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent-text)] flex items-center justify-center font-extrabold text-[17px] uppercase shrink-0">
              {paciente.nombre?.trim()?.[0]}{paciente.apellido?.trim()?.[0]}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-[19px] md:text-[21px] font-extrabold text-[var(--ui-text)] truncate leading-tight" title={`${paciente.nombre} ${paciente.apellido}`}>
                {paciente.nombre} {paciente.apellido}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-500 mt-1">
                <span className="font-semibold text-slate-700 tabular-nums">RUT {paciente.rut}</span>
                <span>{calcularEdad(paciente.fecha_nacimiento)}</span>
                {paciente.telefono && <span className="tabular-nums">{paciente.telefono}</span>}
                <span className={`px-2 py-0.5 rounded-md text-[12px] font-semibold ${paciente.prevision && !/sin convenio|ninguno|particular/i.test(paciente.prevision) ? 'bg-violet-50 text-violet-700 border border-violet-200' : 'bg-slate-100 text-slate-500'}`}>
                  {paciente.prevision || 'Sin convenio'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full lg:w-auto shrink-0">
            <button onClick={() => setModalHistorialAbierto(true)} className={botonFicha} title="Citas anteriores">
              <History size={15} className="text-[var(--ui-accent)]" /> Citas pasadas <span className="text-slate-400 tabular-nums">{citasAnteriores.length}</span>
            </button>
            <button onClick={() => setModalCitasAbierto(true)} className={`${botonFicha} ${proximasCitas.length ? '!border-blue-200 !bg-blue-50 !text-blue-700' : ''}`} title="Próximas citas">
              <CalendarDays size={15} /> Próximas <span className="tabular-nums font-extrabold">{proximasCitas.length}</span>
            </button>
            {puedeMarcarRx && (
              <button onClick={() => setModalRxAbierto(true)} title="Marcar radiografías tomadas hoy para que queden por cobrar" className={botonFicha}>
                <ScanLine size={15} className="text-[var(--ui-accent)]" /> Rx tomada
              </button>
            )}
            <button onClick={() => setModalAgendarAbierto(true)} className="px-4 py-2 rounded-xl bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-white text-[13px] font-bold flex items-center justify-center gap-1.5 transition-colors">
              <CalendarClock size={15} /> Agendar cita
            </button>
          </div>
        </div>

        {/* ANTECEDENTES: resaltan solo si hay algo que saber */}
        <div className="px-4 md:px-6 pb-3 grid grid-cols-3 gap-2">
          <ChipAntecedente etiqueta="Alertas" items={alertas.map(a => a.contenido)} vacio="Ninguna" tono="red" onClick={() => abrirEdicionRapida('alerta')} />
          <ChipAntecedente etiqueta="Enfermedades" items={enfermedades.map(a => a.contenido)} vacio="Ninguna" tono="blue" onClick={() => abrirEdicionRapida('enfermedad')} />
          <ChipAntecedente etiqueta="Medicamentos" items={medicamentos.map(a => a.contenido)} vacio="Ninguno" tono="violet" onClick={() => abrirEdicionRapida('medicamento')} />
        </div>

        {/* PESTAÑAS */}
        <nav className="px-2 md:px-4 flex flex-wrap md:flex-nowrap md:overflow-x-auto no-scrollbar gap-x-1 border-t border-[var(--ui-line)]">
          <TabLink href={`/pacientes/${id}`} active={esFicha} icon={<ClipboardList size={15}/>} label="Ficha clínica" />
          <TabLink href={`/pacientes/${id}/tratamientos`} active={pathname.includes('/tratamientos')} icon={<Wallet size={15}/>} label="Tratamientos" />
          {puedeVerFinanzas && <TabLink href={`/pacientes/${id}/pagos`} active={pathname.includes('/pagos')} icon={<Coins size={15}/>} label="Pagos" />}
          <TabLink href={`/pacientes/${id}/odontograma`} active={pathname.includes('/odontograma') && !pathname.includes('/periodontograma')} icon={<Spline size={15}/>} label="Odontograma" />
          <TabLink href={`/pacientes/${id}/periodontograma`} active={pathname.includes('/periodontograma')} icon={<Activity size={15}/>} label="Periodontograma" />
          <TabLink href={`/pacientes/${id}/archivos`} active={pathname.includes('/archivos')} icon={<ImageIcon size={15}/>} label="Archivos" />
          <TabLink href={`/pacientes/${id}/datos`} active={pathname.includes('/datos')} icon={<UserCircle size={15}/>} label="Datos personales" />
        </nav>
      </header>

      {modalRxAbierto && (
        <ModalRxTomada
          pacienteId={String(id)}
          pacienteNombre={`${paciente?.nombre || ''} ${paciente?.apellido || ''}`.trim()}
          motivoCita={citaDeHoy?.motivo || null}
          citaId={citaDeHoy?.id || null}
          mostrarIrAPagos={puedeVerFinanzas}
          onClose={() => setModalRxAbierto(false)}
        />
      )}

      <div
        className={`flex-1 flex flex-col w-full ${conFondo ? 'bg-cover bg-center bg-no-repeat lg:bg-fixed print:bg-none print:bg-[var(--ui-card)]' : ''}`}
        style={imagenFondo ? { backgroundImage: `linear-gradient(rgba(246,243,237,0.86), rgba(246,243,237,0.86)), url('${imagenFondo}')` } : undefined}
      >
      <main className={`w-full mx-auto flex-1 overflow-hidden ${esTratamientos ? '' : 'p-4 lg:p-6 max-w-6xl'}`}>
        {esFicha && (
          <nav className="bg-[var(--ui-card)] p-1.5 rounded-2xl mb-5 border border-[var(--ui-line)] flex flex-wrap md:flex-nowrap gap-1 md:overflow-x-auto no-scrollbar max-w-full">
            <SubTabLink href={`/pacientes/${id}`} active={pathname === `/pacientes/${id}`} label="Resumen" />
            <SubTabLink href={`/pacientes/${id}/evoluciones`} active={pathname.includes('/evoluciones')} label="Evoluciones" />
            <SubTabLink href={`/pacientes/${id}/antecedentes`} active={pathname.includes('/antecedentes')} label="Antecedentes médicos" />
            <SubTabLink href={`/pacientes/${id}/rx-documentos`} active={pathname.includes('/rx-documentos')} label="RX y multimedia" />
            {puedeVerRecetas && <SubTabLink href={`/pacientes/${id}/recetas`} active={pathname.includes('/recetas')} label="Recetas" />}
            <SubTabLink href={`/pacientes/${id}/documentos`} active={pathname.includes('/documentos')} label="Documentos" />
            <SubTabLink href={`/pacientes/${id}/consentimientos`} active={pathname.includes('/consentimientos')} label="Consentimientos" />
          </nav>
        )}
        {children}
      </main>
      </div>

      {/* RENDERIZADO DE MODALES */}
      {mounted && (
        <>
          <ModalAgendarCita 
            isOpen={modalAgendarAbierto} 
            onClose={() => setModalAgendarAbierto(false)} 
            paciente={paciente}
            creadoPor={perfil?.id}
            onSuccess={(data: any) => {
              setModalAgendarAbierto(false);
              setCitaConfirmadaData(data);
              setMostrarTicket(true);
            }}
          />
          <ModalTicketCita 
            isOpen={mostrarTicket} 
            data={citaConfirmadaData}
            onClose={() => setMostrarTicket(false)}
          />
          <ModalEditarAntecedentes 
            isOpen={modalEdicionAntecedentes}
            categoria={categoriaActiva}
            antecedentes={antecedentes}
            pacienteId={id}
            onClose={() => setModalEdicionAntecedentes(false)}
            onUpdate={fetchAntecedentes}
          />
          
          {/* MODALES DE CITAS */}
          <ModalHistorialCitas 
            isOpen={modalHistorialAbierto} 
            onClose={() => setModalHistorialAbierto(false)} 
            citas={citasAnteriores}
          />
          <ModalProximasCitas 
            isOpen={modalCitasAbierto} 
            onClose={() => setModalCitasAbierto(false)} 
            citas={proximasCitas}
            onUpdateMotivo={actualizarMotivoCita}
          />
        </>
      )}
        
    </div>
  )
}
function TabLink({ href, active, icon, label }: any) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`relative flex items-center gap-2 px-3 py-3 text-[13.5px] transition-colors shrink-0 ${active ? 'text-[var(--ui-text)] font-bold' : 'text-slate-500 font-semibold hover:text-[var(--ui-text)]'}`}
    >
      <span className={active ? 'text-[var(--ui-accent)]' : 'text-slate-400'}>{icon}</span>
      <span className="whitespace-nowrap">{label}</span>
      {active && <span className="absolute left-2 right-2 bottom-0 h-[3px] rounded-t bg-[var(--ui-accent)]" />}
    </Link>
  )
}

function SubTabLink({ href, active, label }: any) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`px-3.5 py-2 rounded-xl text-[13px] transition-colors whitespace-nowrap shrink-0 ${active ? 'bg-[var(--ui-ink)] text-white font-bold' : 'text-slate-600 font-semibold hover:bg-[var(--ui-soft)]'}`}
    >
      {label}
    </Link>
  )
}

const botonFicha = "px-3 py-2 rounded-xl border border-[var(--ui-line)] bg-[var(--ui-card)] text-slate-700 text-[13px] font-semibold flex items-center justify-center gap-1.5 hover:border-[var(--ui-accent)] transition-colors"

function ChipAntecedente({ etiqueta, items, vacio, tono, onClick }: { etiqueta: string; items: string[]; vacio: string; tono: 'red' | 'blue' | 'violet'; onClick: () => void }) {
  const hay = items.length > 0
  const tonos = {
    red: 'bg-red-50 border-red-200 text-red-800',
    blue: 'bg-blue-50 border-blue-200 text-blue-800',
    violet: 'bg-violet-50 border-violet-200 text-violet-800',
  }
  return (
    <button type="button" onClick={onClick} title={hay ? `${etiqueta}: ${items.join(', ')} (clic para editar)` : `Agregar ${etiqueta.toLowerCase()}`}
      className={`min-w-0 text-left px-2.5 sm:px-3 py-2 rounded-xl border transition-colors ${hay ? tonos[tono] : 'bg-[var(--ui-soft)] border-[var(--ui-line)] text-slate-400 hover:border-[var(--ui-line)]'}`}>
      <span className={`block text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.04em] truncate ${hay ? '' : 'text-slate-400'}`}>
        {tono === 'red' && hay ? '⚠ ' : ''}{etiqueta}{hay && items.length > 1 ? ` (${items.length})` : ''}
      </span>
      <span className={`block text-[13px] truncate leading-snug ${hay ? 'font-semibold text-slate-900' : ''}`}>{hay ? items.join(' · ') : vacio}</span>
    </button>
  )
}
