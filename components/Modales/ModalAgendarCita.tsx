import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '@/lib/supabase'
import { CalendarIcon, Clock, ClipboardList, ChevronLeft, ChevronRight, Save, X, Loader2, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'

// --- CONSTANTES Y HELPERS ---
const slotsHorarios = [
  "08:00", "08:15", "08:30", "08:45", "09:00", "09:15", "09:30", "09:45",
  "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30", "11:45",
  "12:00", "12:15", "12:30", "12:45", "13:00", "13:15", "13:30", "13:45",
  "14:00", "14:15", "14:30", "14:45", "15:00", "15:15", "15:30", "15:45",
  "16:00", "16:15", "16:30", "16:45", "17:00", "17:15", "17:30", "17:45",
  "18:00", "18:15", "18:30", "18:45", "19:00", "19:15", "19:30", "19:45",
  "20:00", "20:15", "20:30", "20:45", "21:00"
];
const duracionesDisponibles = [15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300];

const getLunes = (d: Date) => { const date = new Date(d); const day = date.getDay() || 7; date.setDate(date.getDate() - day + 1); date.setHours(0,0,0,0); return date; }
const getDiasLunesSabado = (d: Date) => { const curr = new Date(d); const day = curr.getDay(); const diff = curr.getDate() - day + (day === 0 ? -6 : 1); return Array.from({ length: 6 }, (_, i) => new Date(curr.getFullYear(), curr.getMonth(), diff + i)); }
const getLocalDateISO = (d: Date) => { const year = d.getFullYear(); const month = String(d.getMonth() + 1).padStart(2, '0'); const day = String(d.getDate()).padStart(2, '0'); return `${year}-${month}-${day}`; }

export default function ModalAgendarCita({ isOpen, onClose, paciente, creadoPor, onSuccess }: any) {
  const [semanaInicio, setSemanaInicio] = useState(getLunes(new Date()))
  const [profesionales, setProfesionales] = useState<any[]>([])
  const [filtroAgenda, setFiltroAgenda] = useState({ profesional_id: '', duracionDefault: 30 })
  const [horasSeleccionadas, setHorasSeleccionadas] = useState<{fecha: string, hora: string, duracion: number}[]>([])
  
  const [horariosConfigurados, setHorariosConfigurados] = useState<any[]>([])
  const [citasOcupadas, setCitasOcupadas] = useState<any[]>([])
  const [bloqueosSemana, setBloqueosSemana] = useState<any[]>([]) 
  
  const [tratamientosPaciente, setTratamientosPaciente] = useState<any[]>([])
  const [tratamientoSeleccionadoId, setTratamientoSeleccionadoId] = useState<string | null>('MANUAL')
  const [nuevoTratamientoNombre, setNuevoTratamientoNombre] = useState('')
  const [guardandoCita, setGuardandoCita] = useState(false)

  // Cargar datos iniciales al abrir el modal
  useEffect(() => {
    if (isOpen && paciente?.id) {
      setHorasSeleccionadas([]);
      setNuevoTratamientoNombre('');
      setTratamientoSeleccionadoId('MANUAL');
      
      const fetchInicial = async () => {
        // Reducido: Solo columnas necesarias
        const { data: profs } = await supabase.from('profesionales').select('id, user_id, nombre, apellido').eq('activo', true);
        setProfesionales(profs || []);
        if (profs && profs.length > 0 && !filtroAgenda.profesional_id) {
          setFiltroAgenda(prev => ({...prev, profesional_id: profs[0].user_id}));
        }

        const { data: presups } = await supabase.from('presupuestos').select('id, nombre_tratamiento').eq('paciente_id', paciente.id).neq('estado', 'finalizado').order('fecha_creacion', { ascending: false });
        setTratamientosPaciente(presups || []);
      };
      
      fetchInicial();
    }
  }, [isOpen, paciente]);

  // Cargar grilla cuando cambia la semana o el profesional
  useEffect(() => {
    if (isOpen && filtroAgenda.profesional_id) {
      fetchDisponibilidadGrid();
    }
  }, [semanaInicio, isOpen, filtroAgenda.profesional_id]);

  async function fetchDisponibilidadGrid() {
    const dias = getDiasLunesSabado(semanaInicio);
    const inicioSemana = getLocalDateISO(dias[0]);
    const finSemana = getLocalDateISO(dias[5]);
    
    const profObj = profesionales.find(p => p.user_id === filtroAgenda.profesional_id);

    // Optimizado: Selects específicos para reducir Egress
    const [citasRes, dispoRes, bloqueosRes] = await Promise.all([
      supabase.from('citas').select('id, inicio, fin').eq('profesional_id', filtroAgenda.profesional_id).gte('inicio', `${inicioSemana}T00:00:00`).lte('inicio', `${finSemana}T23:59:59`).not('estado', 'in', '(cancelada,no_asiste)'),
      supabase.from('disponibilidad_profesional').select('dia_semana, hora_inicio, hora_fin, fecha_especifica').eq('profesional_id', filtroAgenda.profesional_id),
      profObj ? supabase.from('bloqueos_agenda').select('fecha, hora_inicio, hora_fin').eq('profesional_id', profObj.id).gte('fecha', inicioSemana).lte('fecha', finSemana) : Promise.resolve({ data: [] })
    ]);

    setCitasOcupadas(citasRes.data || []);
    setHorariosConfigurados(dispoRes.data || []);
    setBloqueosSemana(bloqueosRes.data || []);
  }

  const esHorarioLaboral = (fecha: string, hora: string, duracionMinutos: number) => {
    const diaSemana = new Date(fecha + 'T00:00:00').getDay();
    const slotStart = new Date(`${fecha}T${hora}:00`).getTime();
    const slotEnd = slotStart + duracionMinutos * 60000;

    const especiales = horariosConfigurados.filter(h => h.fecha_especifica === fecha);
    const horariosAUsar = especiales.length > 0 ? especiales : horariosConfigurados.filter(h => h.dia_semana === diaSemana && !h.fecha_especifica);

    return horariosAUsar.some(h => {
      const inicioLab = new Date(`${fecha}T${h.hora_inicio.substring(0,5)}:00`).getTime();
      const finLab = new Date(`${fecha}T${h.hora_fin.substring(0,5)}:00`).getTime();
      return slotStart >= inicioLab && slotEnd <= finLab;
    });
  }

  const esCitaOcupada = (fecha: string, hora: string, duracionMinutos: number) => {
    const slotStart = new Date(`${fecha}T${hora}:00`).getTime();
    const slotEnd = slotStart + duracionMinutos * 60000;
    return citasOcupadas.some(cita => {
      const citaInicio = new Date(cita.inicio.replace(' ', 'T')).getTime();
      const citaFin = new Date(cita.fin.replace(' ', 'T')).getTime();
      return slotStart < citaFin && slotEnd > citaInicio;
    });
  };

  const esHorarioBloqueado = (fecha: string, hora: string, duracionMinutos: number) => {
    const slotStart = new Date(`${fecha}T${hora}:00`).getTime();
    const slotEnd = slotStart + duracionMinutos * 60000;
    return bloqueosSemana.some(b => {
      if (b.fecha !== fecha) return false;
      if (!b.hora_inicio || !b.hora_fin) return true; 
      const bStart = new Date(`${fecha}T${b.hora_inicio}`).getTime();
      const bEnd = new Date(`${fecha}T${b.hora_fin}`).getTime();
      return slotStart < bEnd && slotEnd > bStart;
    });
  };

  const handleSlotClick = (fecha: string, hora: string) => {
    const selIndex = horasSeleccionadas.findIndex(x => x.fecha === fecha && x.hora === hora);
    if (selIndex >= 0) {
      setHorasSeleccionadas(prev => prev.filter((_, i) => i !== selIndex));
      return;
    }

    const laboral = esHorarioLaboral(fecha, hora, filtroAgenda.duracionDefault);
    const ocupado = esCitaOcupada(fecha, hora, filtroAgenda.duracionDefault);
    const bloqueado = esHorarioBloqueado(fecha, hora, filtroAgenda.duracionDefault);

    if (bloqueado) return toast.error("Este horario está bloqueado.");
    if (!laboral) return toast.error("Fuera del horario laboral del especialista.");
    if (ocupado) {
      if (!window.confirm(`⚠️ Este bloque choca con otra cita. ¿Deseas forzar un SOBRECUPO?`)) return;
    }

    setHorasSeleccionadas(prev => [...prev, { fecha, hora, duracion: filtroAgenda.duracionDefault }]);
  };

  const handleGuardarCita = async () => {
    setGuardandoCita(true);
    try {
      const parsearAFechaLocal = (fechaStr: string, horaStr: string, duracionMin: number) => {
        const finDate = new Date(new Date(`${fechaStr}T${horaStr}:00`).getTime() + duracionMin * 60000);
        const finH = finDate.getHours().toString().padStart(2, '0');
        const finM = finDate.getMinutes().toString().padStart(2, '0');
        return { inicio: `${fechaStr}T${horaStr}:00`, fin: `${fechaStr}T${finH}:${finM}:00` };
      };

      const nuevasCitas = horasSeleccionadas.map(s => {
        const { inicio, fin } = parsearAFechaLocal(s.fecha, s.hora, s.duracion);
        return { 
          paciente_id: paciente.id, 
          profesional_id: filtroAgenda.profesional_id, 
          presupuesto_id: (tratamientoSeleccionadoId && tratamientoSeleccionadoId !== 'MANUAL') ? tratamientoSeleccionadoId : null, 
          inicio, 
          fin, 
          estado: 'programada', 
          motivo: nuevoTratamientoNombre.toUpperCase() || 'CONSULTA', 
          creado_por: creadoPor // <-- Pasado por props
        };
      });

      const { data: citasCreadas, error } = await supabase.from('citas').insert(nuevasCitas).select('id');
      if (error) throw error;
      
      // Enviamos la data al padre (Layout) para que levante el Ticket
      onSuccess({ 
        paciente: `${paciente.nombre} ${paciente.apellido}`.toUpperCase(), 
        citas: horasSeleccionadas, 
        telefono: paciente.telefono, 
        citaId: citasCreadas?.[0]?.id 
      });
      
    } catch (e) {
      toast.error("Error al guardar las citas");
      console.error(e);
    } finally {
      setGuardandoCita(false);
    }
  };

  if (!isOpen) return null;

  const campo = "w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-[#0596AF] focus:ring-2 focus:ring-[#0596AF]/15 transition";
  const etiqueta = "block text-xs font-semibold text-slate-500 mb-1";
  const MOTIVOS_RAPIDOS = ['Evaluación', 'Control', 'Limpieza', 'Urgencia'];

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 text-left">
      <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} className="bg-white w-full max-w-6xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-left">

         {/* CABECERA */}
         <div className="px-4 py-3 md:px-5 md:py-4 border-b border-slate-100 flex justify-between items-center gap-3 shrink-0" style={{ background: `linear-gradient(135deg, #071B39, #0B1A30)` }}>
            <div className="flex items-center gap-3 min-w-0">
               <div className="p-2 rounded-xl bg-white/10 border border-white/20 shrink-0"><CalendarIcon size={20} className="text-[#FCB62C]"/></div>
               <div className="min-w-0">
                 <h2 className="text-base md:text-lg font-semibold tracking-tight text-white leading-tight truncate">Agendar a {paciente?.nombre} {paciente?.apellido}</h2>
                 <p className="text-xs font-medium mt-0.5 text-[#FCB62C]">Escribe el motivo y elige la hora</p>
               </div>
            </div>
            <button onClick={onClose} className="p-2 text-white/60 hover:bg-white/10 rounded-full transition-colors shrink-0" aria-label="Cerrar"><X size={20} /></button>
         </div>

         {/* CONTENIDO */}
         <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-50">
          <div className="grid lg:grid-cols-[340px_1fr] gap-4 p-4 md:p-5">
            <div className="flex flex-col gap-4">
              <section className="bg-white p-4 rounded-xl border border-slate-200">
                <h3 className="text-sm font-semibold text-slate-800 mb-2 flex items-center gap-2"><ClipboardList size={16} className="text-[#0596AF]"/> Motivo</h3>
                {tratamientosPaciente.length > 0 && (
                  <div className="mb-2">
                    <p className={etiqueta}>Tratamientos en curso</p>
                    <div className="flex flex-wrap gap-1.5">
                      {tratamientosPaciente.map(t => {
                        const activo = tratamientoSeleccionadoId === t.id;
                        return (
                          <button key={t.id} type="button" onClick={() => setTratamientoSeleccionadoId(activo ? 'MANUAL' : t.id)}
                            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${activo ? 'bg-[#0596AF] text-white border-[#0596AF]' : 'bg-white text-slate-600 border-slate-200 hover:border-[#0596AF] hover:text-[#0596AF]'}`}>
                            {t.nombre_tratamiento}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <input autoFocus type="text" placeholder="Escribe el motivo o elige uno" className={campo} value={nuevoTratamientoNombre} onChange={e => setNuevoTratamientoNombre(e.target.value)} />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {MOTIVOS_RAPIDOS.map(m => (
                    <button key={m} type="button" onClick={() => setNuevoTratamientoNombre(m)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${nuevoTratamientoNombre.trim().toLowerCase() === m.toLowerCase() ? 'bg-[#071B39] text-white border-[#071B39]' : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'}`}>
                      {m}
                    </button>
                  ))}
                </div>
              </section>

              <section className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-[1fr_110px] gap-2">
                <div>
                  <label className={etiqueta}>Especialista</label>
                  <select className={campo} value={filtroAgenda.profesional_id} onChange={e => setFiltroAgenda({...filtroAgenda, profesional_id: e.target.value})}>
                     {profesionales.map(p => <option key={p.user_id} value={p.user_id}>Dr. {p.nombre} {p.apellido}</option>)}
                  </select>
                </div>
                <div>
                  <label className={etiqueta}>Duración</label>
                  <select className={campo} value={filtroAgenda.duracionDefault} onChange={e => setFiltroAgenda({...filtroAgenda, duracionDefault: Number(e.target.value)})}>
                     {duracionesDisponibles.map(d => <option key={d} value={d}>{d} min</option>)}
                  </select>
                </div>
              </section>
            </div>

            <section className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col min-w-0">
               <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                   <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Clock size={16} className="text-[#0596AF]"/> Elige la hora</h3>
                   <div className="flex items-center gap-1 bg-slate-50 rounded-lg border border-slate-200 p-0.5">
                      <button onClick={() => { const n = new Date(semanaInicio); n.setDate(n.getDate()-7); setSemanaInicio(n); }} className="p-1.5 hover:bg-white rounded-md text-slate-500 transition-colors" aria-label="Semana anterior"><ChevronLeft size={16}/></button>
                      <span className="text-xs font-semibold text-slate-700 px-2 min-w-[120px] text-center">Semana del {getDiasLunesSabado(semanaInicio)[0].toLocaleDateString('es-CL', {day: 'numeric', month:'short'})}</span>
                      <button onClick={() => { const n = new Date(semanaInicio); n.setDate(n.getDate()+7); setSemanaInicio(n); }} className="p-1.5 hover:bg-white rounded-md text-slate-500 transition-colors" aria-label="Semana siguiente"><ChevronRight size={16}/></button>
                   </div>
               </div>

               <div className="overflow-x-auto custom-scrollbar">
                <div className="grid grid-cols-6 gap-1.5 min-w-[480px]">
                  {getDiasLunesSabado(semanaInicio).map((dia, dIdx) => {
                     const diaStr = getLocalDateISO(dia);
                     return (
                        <div key={dIdx} className="text-center">
                           <div className="mb-1.5 py-1">
                              <p className="text-[11px] font-medium text-slate-400 capitalize">{dia.toLocaleDateString('es-CL', {weekday: 'short'})}</p>
                              <p className="text-sm font-bold text-slate-800 leading-tight">{dia.getDate()}</p>
                           </div>
                           <div className="flex flex-col gap-1 max-h-[46vh] overflow-y-auto custom-scrollbar pr-0.5">
                              {slotsHorarios.map(hora => {
                                 if(!esHorarioLaboral(diaStr, hora, filtroAgenda.duracionDefault)) return null;
                                 const ocupado = esCitaOcupada(diaStr, hora, filtroAgenda.duracionDefault);
                                 const bloqueado = esHorarioBloqueado(diaStr, hora, filtroAgenda.duracionDefault);
                                 const seleccionado = horasSeleccionadas.some(s => s.fecha === diaStr && s.hora === hora);

                                 let btnClass = "py-1.5 text-xs font-semibold rounded-md border transition ";
                                 if(seleccionado) btnClass += "bg-[#0596AF] text-white border-[#0596AF] shadow-sm";
                                 else if(ocupado || bloqueado) btnClass += "bg-red-50 text-red-400 border-red-100";
                                 else btnClass += "bg-white text-slate-600 border-slate-200 hover:border-[#0596AF] hover:text-[#0596AF] hover:bg-[#E6F6F9]";

                                 return (
                                    <button key={hora} onClick={() => handleSlotClick(diaStr, hora)} className={btnClass}>
                                       {hora}
                                    </button>
                                 );
                              })}
                           </div>
                        </div>
                     )
                  })}
                </div>
               </div>
            </section>
          </div>
         </div>

         {/* PIE */}
         <div className="px-4 py-3 md:px-5 border-t border-slate-200 bg-white shrink-0 flex flex-col md:flex-row items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
               {horasSeleccionadas.length > 0 ? (
                  <span className="text-[#047C91] font-medium flex items-center gap-1"><CheckCircle2 size={16}/> {horasSeleccionadas.length === 1 ? '1 horario elegido' : `${horasSeleccionadas.length} horarios elegidos`}</span>
               ) : "Elige un horario en el calendario"}
            </p>
            <button
               onClick={handleGuardarCita}
               disabled={guardandoCita || horasSeleccionadas.length === 0}
               className="w-full md:w-auto px-6 py-2.5 bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] rounded-lg font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition shadow-sm"
            >
               {guardandoCita ? <Loader2 className="animate-spin" size={16}/> : <Save size={16} />}
               {horasSeleccionadas.length > 1 ? `Agendar ${horasSeleccionadas.length} citas` : 'Agendar cita'}
            </button>
         </div>
      </motion.div>
    </div>
  )
}
