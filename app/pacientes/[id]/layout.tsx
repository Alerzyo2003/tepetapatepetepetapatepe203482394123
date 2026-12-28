'use client'
import { toast } from 'sonner'
import { useEffect, useRef, useState } from 'react'
import { useParams, usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { User, ClipboardList, Activity, Wallet, UserCircle, Loader2, Coins, Lock, Spline, CalendarClock, ImageIcon, History, CalendarDays, ScanLine, AlertTriangle, ShieldCheck } from 'lucide-react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import dynamic from 'next/dynamic'
import { obtenerFinanzasPacientes } from '@/app/agenda/_components/data'
import { useAccesoFicha } from '@/components/Seguridad/useAccesoFicha'
import MotivoFichaAjena from '@/components/Seguridad/MotivoFichaAjena'

// --- LAZY LOADING DE MODALES ---
const ModalAgendarCita = dynamic(() => import('@/components/Modales/ModalAgendarCita'), { ssr: false })
const ModalTicketCita = dynamic(() => import('@/components/Modales/ModalTicketCita'), { ssr: false })
const ModalEditarAntecedentes = dynamic(() => import('@/components/Modales/ModalEditarAntecedentes'), { ssr: false })
const ModalHistorialCitas = dynamic(() => import('@/components/Modales/DropdownHistorial'), { ssr: false })
const ModalProximasCitas = dynamic(() => import('@/components/Modales/DropdownProximasCitas'), { ssr: false })
const ModalRxTomada = dynamic(() => import('@/components/Modales/ModalRxTomada'), { ssr: false })

// Registra quién abre la ficha y, si es un doctor con un paciente que no es suyo, pide antes el motivo (Ley 20.584)
export default function PacienteLayout({ children }: { children: React.ReactNode }) {
  const id = useParams().id as string
  const { acceso, abrirConMotivo } = useAccesoFicha(id)
  if (acceso === 'pide_motivo') return <MotivoFichaAjena pacienteId={id} onAbrir={abrirConMotivo} />
  if (acceso === 'revisando') return <CargandoFicha />
  return <FichaPaciente>{children}</FichaPaciente>
}

function FichaPaciente({ children }: { children: React.ReactNode }) {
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
  const [finanzas, setFinanzas] = useState<{ deuda: number; deuda_realizada: number } | null>(null)

  // Estados de Modales
  const [modalHistorialAbierto, setModalHistorialAbierto] = useState(false)
  const [modalCitasAbierto, setModalCitasAbierto] = useState(false)
  const [modalAgendarAbierto, setModalAgendarAbierto] = useState(false)
  const [mostrarTicket, setMostrarTicket] = useState(false)
  const [citaConfirmadaData, setCitaConfirmadaData] = useState<any>(null)
  const [modalEdicionAntecedentes, setModalEdicionAntecedentes] = useState(false)
  const [categoriaActiva, setCategoriaActiva] = useState<'alerta' | 'enfermedad' | 'medicamento'>('alerta')
  // En celular las pestañas se desplazan de lado: deja la pestaña activa a la vista
  const barraPestanasRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const barra = barraPestanasRef.current
    const activa = barra?.querySelector<HTMLElement>('[aria-current="page"]')
    if (barra && activa && barra.scrollWidth > barra.clientWidth) barra.scrollTo({ left: Math.max(0, activa.offsetLeft - 16), behavior: 'smooth' })
  }, [pathname, !!paciente])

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
      toast.error('No se pudo actualizar el motivo. Inténtalo de nuevo.');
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
        supabase.from('pacientes').select('id, nombre, apellido, rut, sexo, fecha_nacimiento, prevision, poliza, tipo_urgencia, id_servicio, tramo_fonasa, telefono, activo, no_recibir_avisos').eq('id', id).maybeSingle(),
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

  // Saldo del paciente (solo lectura, mismo cálculo que la agenda); solo para administración y recepción
  const rolFinanzas = ['ADMIN', 'RECEPCIONISTA'].includes(perfil?.rol);
  useEffect(() => {
    if (!id || !rolFinanzas) return;
    let vivo = true;
    obtenerFinanzasPacientes([id]).then(f => { if (vivo) setFinanzas(f[id] || null); }).catch(() => {});
    return () => { vivo = false; };
  }, [id, rolFinanzas, pathname]);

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

  if (!paciente) return <CargandoFicha />

  if (paciente && paciente.activo === false) return (
    <div className="h-screen flex items-center justify-center bg-[#F4F6F9] p-6 selection:bg-red-100">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white max-w-lg w-full p-10 rounded-3xl shadow-2xl border border-red-50 text-center flex flex-col items-center">
        <Lock size={48} strokeWidth={2.5} className="text-red-500 mb-4" />
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight mb-3">Ficha Bloqueada</h1>
        <p className="text-sm font-bold text-slate-500 mb-8">Este paciente ha sido marcado como inactivo.</p>
        <button onClick={() => router.back()} className="w-full bg-slate-900 text-white font-bold text-[11px] tracking-wide py-5 rounded-2xl">
          Volver Atrás
        </button>
      </motion.div>
    </div>
  )

  const esFicha = pathname.startsWith(`/pacientes/${id}`) && !pathname.includes('/datos') && !pathname.includes('/tratamientos') && !pathname.includes('/periodontograma') && !pathname.includes('/odontograma') && !pathname.includes('/archivos') && !pathname.includes('/pagos');
  const esTratamientos = pathname.includes('/tratamientos');
  const alertas = antecedentes.filter(a => a.categoria === 'alerta');
  const enfermedades = antecedentes.filter(a => a.categoria === 'enfermedad');
  const medicamentos = antecedentes.filter(a => a.categoria === 'medicamento');

  return (
    <div className="min-h-screen flex flex-col font-sans text-left bg-[#F4F6F9] print:block">
      <header className="bg-white relative lg:sticky top-0 z-40 border-b border-slate-200 shadow-sm print:hidden max-w-full">
        
        {/* SECCIÓN SUPERIOR: Info Paciente y Alertas */}
        <div className="px-4 py-2.5 w-full mx-auto flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
          
         {/* Información del Paciente */}
          <div className="flex items-center gap-3 min-w-0 w-full xl:w-auto">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#0596AF] to-[#047C91] text-white shrink-0 flex items-center justify-center font-bold text-base">
              {(paciente.nombre?.[0] || '') + (paciente.apellido?.[0] || '') || <User size={18} />}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-slate-900 truncate leading-tight" title={`${paciente.nombre} ${paciente.apellido}`}>
                {paciente.nombre} {paciente.apellido}
              </h1>
              <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1">
                <span className="whitespace-nowrap font-bold text-slate-700">RUT: {paciente.rut}</span> 
                <span className="hidden sm:inline text-slate-300">|</span> 
                <span className="whitespace-nowrap">Edad: {calcularEdad(paciente.fecha_nacimiento)}</span> 
                <span className="hidden sm:inline text-slate-300">|</span> 
                <span className="font-semibold text-slate-600 truncate">{paciente.prevision ? `Convenio: ${paciente.prevision}` : 'Sin convenio'}</span>
                {(paciente.poliza || paciente.tipo_urgencia || paciente.id_servicio) && (
                  <>
                    <span className="hidden sm:inline text-slate-300">|</span>
                    <span className="min-w-0 break-words font-semibold text-violet-700" title="Datos del convenio (se cambian en Perfil)">{[paciente.poliza && `Póliza: ${paciente.poliza}`, paciente.tipo_urgencia && `Urgencia: ${paciente.tipo_urgencia}`, paciente.id_servicio && `ID servicio: ${paciente.id_servicio}`].filter(Boolean).join(' · ')}</span>
                  </>
                )}
                {paciente.tramo_fonasa && (
                  <>
                    <span className="hidden sm:inline text-slate-300">|</span>
                    <span className="whitespace-nowrap font-semibold text-sky-700" title="Tramo de Fonasa (se cambia en Perfil)">Fonasa {paciente.tramo_fonasa}</span>
                  </>
                )}
                {paciente.no_recibir_avisos && (
                  <>
                    <span className="hidden sm:inline text-slate-300">|</span>
                    <span className="whitespace-nowrap font-semibold text-[#B01B48]" title="Pidió no recibir recordatorios ni correos (se cambia en Perfil)">No quiere avisos</span>
                  </>
                )}
              </div>
              {puedeVerFinanzas && finanzas && (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {finanzas.deuda_realizada > 0 && (
                    <Link href={`/pacientes/${id}/pagos`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold hover:bg-red-700" title="Tratamientos ya realizados que faltan por pagar">
                      <Coins size={12} /> Por cobrar {pesos(finanzas.deuda_realizada)}
                    </Link>
                  )}
                  {finanzas.deuda > 0 ? (
                    <Link href={`/pacientes/${id}/pagos`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF4DB] text-[#8A5A00] border border-[#FCB62C]/50 text-[11px] font-bold hover:border-[#FCB62C]" title="Lo que falta pagar del plan completo (incluye prestaciones que aún no se realizan). Lo ya realizado y sin pagar aparece como Por cobrar.">
                      <Wallet size={12} /> Plan por pagar {pesos(finanzas.deuda)}
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF5E6] text-[#4E7322] text-[11px] font-bold"><ShieldCheck size={12} /> Plan al día</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Alertas Médicas */}
          <div className="grid grid-cols-3 gap-1.5 w-full xl:flex xl:w-auto">
            {alertas.length > 0 ? (
              <div onClick={() => abrirEdicionRapida('alerta')} title={alertas.map(a => a.contenido).join(' · ')} className="min-w-0 xl:w-44 xl:shrink-0 bg-red-600 text-white p-2 rounded-xl cursor-pointer shadow-sm shadow-red-600/30 ring-2 ring-red-600/20 hover:bg-red-700 transition">
                <span className="text-[11px] font-bold flex items-center gap-1 truncate"><AlertTriangle size={13} className="shrink-0" /> {alertas.length === 1 ? 'Alerta médica' : `${alertas.length} alertas médicas`}</span>
                <p className="text-xs font-semibold truncate leading-tight mt-0.5">{alertas[0].contenido}</p>
              </div>
            ) : (
              <div onClick={() => abrirEdicionRapida('alerta')} className="min-w-0 xl:w-36 xl:shrink-0 bg-slate-50 border border-slate-100 p-2 rounded-xl cursor-pointer hover:ring-1 hover:ring-slate-200 transition">
                <span className="text-[11px] font-semibold text-slate-500 block truncate">Alertas</span>
                <p className="text-xs text-slate-500 truncate leading-tight mt-0.5">Ninguna</p>
              </div>
            )}
            <div onClick={() => abrirEdicionRapida('enfermedad')} className="min-w-0 xl:w-36 xl:shrink-0 bg-blue-50 p-2 rounded-xl cursor-pointer hover:ring-1 hover:ring-slate-200 transition">
              <span className="text-[11px] font-semibold text-blue-600 block truncate">Enfermedades</span>
              <p className="text-xs text-slate-800 truncate leading-tight mt-0.5">{enfermedades.length > 0 ? enfermedades[0].contenido : 'Ninguna'}</p>
            </div>
            <div onClick={() => abrirEdicionRapida('medicamento')} className="min-w-0 xl:w-36 xl:shrink-0 bg-purple-50 p-2 rounded-xl cursor-pointer hover:ring-1 hover:ring-slate-200 transition">
              <span className="text-[11px] font-semibold text-purple-600 block truncate">Medicamentos</span>
              <p className="text-xs text-slate-800 truncate leading-tight mt-0.5">{medicamentos.length > 0 ? medicamentos[0].contenido : 'Ninguno'}</p>
            </div>
          </div>

        </div>

        {/* SECCIÓN INFERIOR: Tabs y Botones de Acción */}
        <div className="bg-[#F4F6F9]/70 border-t border-slate-100 px-3 sm:px-4 py-2 flex flex-col lg:flex-row lg:items-center gap-2 w-full">
          
          {/* IZQUIERDA: Menú de Navegación */}
          <div className="relative w-full lg:w-auto min-w-0">
          <div ref={barraPestanasRef} className="grid grid-cols-4 gap-1 sm:flex sm:items-center sm:flex-wrap lg:flex-nowrap">
            <TabLink href={`/pacientes/${id}`} active={esFicha} icon={<ClipboardList size={16}/>} label="Ficha" />
            <TabLink href={`/pacientes/${id}/datos`} active={pathname.includes('/datos')} icon={<UserCircle size={16}/>} label="Perfil" />
            {puedeVerFinanzas && <TabLink href={`/pacientes/${id}/pagos`} active={pathname.includes('/pagos')} icon={<Coins size={16}/>} label="Pagos" />}
            <TabLink href={`/pacientes/${id}/tratamientos`} active={pathname.includes('/tratamientos')} icon={<Wallet size={16}/>} label="Tratamientos" corto="Tratam." />
            <TabLink href={`/pacientes/${id}/periodontograma`} active={pathname.includes('/periodontograma')} icon={<Activity size={16}/>} label="Periodontograma" corto="Perio" />
            <TabLink href={`/pacientes/${id}/archivos`} active={pathname.includes('/archivos')} icon={<ImageIcon size={16}/>} label="Archivos" />
            <TabLink href={`/pacientes/${id}/odontograma`} active={pathname.includes('/odontograma')} icon={<Spline size={16}/>} label="Odontograma" corto="Odonto" />
          </div>
          </div>

          {/* DERECHA: Botones Funcionales */}
          <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center sm:justify-end gap-1.5 w-full lg:w-auto lg:ml-auto shrink-0 border-t border-slate-200/70 lg:border-0 pt-2 lg:pt-0">
              
             <div className="contents sm:flex sm:gap-2">
               {/* BOTÓN PARA ABRIR HISTORIAL */}
               <button 
                 onClick={() => setModalHistorialAbierto(true)} 
                 title="Citas anteriores" className="bg-white border border-slate-200 flex items-center justify-center gap-1 text-slate-600 px-2 sm:px-3 py-2 rounded-lg text-[12px] sm:text-[13px] font-semibold hover:bg-slate-50 transition-colors"
               >
                 <History size={15} className="shrink-0" />
                 <span className="whitespace-nowrap hidden sm:inline lg:hidden 2xl:inline">Historial</span>
                 {/* Indicador de cantidad */}
                 <span className="bg-slate-100 px-1.5 rounded-md text-[11px] font-bold text-slate-500">
                   {citasAnteriores.length}
                 </span>
               </button>

               {/* BOTÓN PARA ABRIR PRÓXIMAS CITAS */}
               <button 
                 onClick={() => setModalCitasAbierto(true)} 
                 title="Próximas citas" className="bg-white border border-slate-200 flex items-center justify-center gap-1 text-slate-600 px-2 sm:px-3 py-2 rounded-lg text-[12px] sm:text-[13px] font-semibold hover:bg-slate-50 transition-colors"
               >
                 <CalendarDays size={15} className="shrink-0 text-[#0596AF]" />
                 <span className="whitespace-nowrap hidden sm:inline lg:hidden 2xl:inline">Próximas</span>
                 {/* Indicador de cantidad */}
                 <span className="bg-[#E6F6F9] px-1.5 rounded-md text-[11px] font-bold text-[#047C91]">
                   {proximasCitas.length}
                 </span>
               </button>
             </div>
              
             {puedeMarcarRx && (
               <button onClick={() => setModalRxAbierto(true)} title="Marcar radiografías tomadas hoy para que queden por cobrar" className="bg-white border border-[#0596AF]/60 flex items-center justify-center gap-1 text-[#047C91] px-2 sm:px-3 py-2 rounded-lg text-[12px] sm:text-[13px] font-semibold hover:bg-[#0596AF]/10 transition-colors">
                 <ScanLine size={15} className="shrink-0" /> <span className="whitespace-nowrap"><span className="sm:hidden">Rx</span><span className="hidden sm:inline">Rx tomada</span></span>
               </button>
             )}

             <button onClick={() => setModalAgendarAbierto(true)} className={`${puedeMarcarRx ? '' : 'col-span-2'} bg-[#FCB62C] flex items-center justify-center gap-1 text-[#071B39] px-2 sm:px-3.5 py-2 rounded-lg text-[12px] sm:text-[13px] font-semibold hover:bg-[#F2A817] shadow-sm transition-colors sm:flex-none`}>
                <CalendarClock size={15} className="shrink-0" /> <span className="whitespace-nowrap">Agendar<span className="hidden sm:inline"> cita</span></span>
             </button>
              
          </div>
        </div>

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
        className="flex-1 flex flex-col w-full print:bg-white"
      >
      <main className={`w-full mx-auto flex-1 overflow-hidden ${esTratamientos ? '' : 'p-4 lg:p-6 max-w-6xl'}`}>
        {esFicha && (
          <nav className="bg-white p-1 rounded-xl mb-4 border border-[#E3E8EF] flex gap-1 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap">
            <SubTabLink href={`/pacientes/${id}`} active={pathname === `/pacientes/${id}`} label="Resumen" />
            <SubTabLink href={`/pacientes/${id}/evoluciones`} active={pathname.includes('/evoluciones')} label="Evoluciones" />
            <SubTabLink href={`/pacientes/${id}/antecedentes`} active={pathname.includes('/antecedentes')} label="Ant. Médicos" />
            <SubTabLink href={`/pacientes/${id}/rx-documentos`} active={pathname.includes('/rx-documentos')} label="RX y Multimedia" />
            {puedeVerRecetas && <SubTabLink href={`/pacientes/${id}/recetas`} active={pathname.includes('/recetas')} label="Recetario" />}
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
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`

function TabLink({ href, active, icon, label, corto }: any) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? 'page' : undefined}
      className={`flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-2.5 py-1.5 sm:py-2 rounded-lg font-semibold text-[11px] sm:text-[13px] transition-all min-w-0 ${active ? 'bg-white text-[#047C91] shadow-sm ring-1 ring-[#0596AF]/30' : 'text-slate-500 hover:text-slate-800 hover:bg-white/70'}`}
    >
      {icon} <span className="whitespace-nowrap truncate max-w-full">{corto ? <><span className="sm:hidden">{corto}</span><span className="hidden sm:inline">{label}</span></> : label}</span>
    </Link>
  )
}

function SubTabLink({ href, active, label }: any) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? 'page' : undefined}
      className={`px-3 py-1.5 rounded-lg font-semibold text-[13px] transition-all whitespace-nowrap shrink-0 ${active ? 'bg-[#071B39] text-white shadow-sm' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
    >
      {label}
    </Link>
  )
}

function CargandoFicha() {
  return (
    <div className="min-h-screen w-full bg-[#F4F6F9]" aria-busy="true" aria-label="Cargando ficha">
      <div className="bg-white border-b border-slate-200 px-4 py-3 animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-slate-200" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-48 rounded bg-slate-200" />
            <div className="h-3 w-72 max-w-full rounded bg-slate-100" />
          </div>
          <div className="hidden xl:flex gap-1.5">{[0, 1, 2].map(k => <div key={k} className="w-36 h-12 rounded-xl bg-slate-100" />)}</div>
        </div>
        <div className="flex gap-2 mt-3">{[0, 1, 2, 3, 4].map(k => <div key={k} className="h-9 w-24 rounded-xl bg-slate-100" />)}</div>
      </div>
      <div className="p-4 grid gap-4 md:grid-cols-2 animate-pulse">
        {[0, 1, 2, 3].map(k => <div key={k} className="h-40 rounded-2xl bg-white border border-slate-200" />)}
      </div>
    </div>
  )
}
