'use client'
// Modal para agendar una cita nueva o reprogramar una existente.
// Incluye el ticket "¡Cita lista!" con el envío por WhatsApp.
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { COLUMNAS_PACIENTE } from '@/lib/pacientes-columnas'
import CamposServicio from '@/components/CamposServicio'
import { SIN_SERVICIO, servicioParaGuardar, type DatosServicio } from '@/lib/convenios'
import SelectorConvenio from '@/components/SelectorConvenio'
import AvisoRutRepetido from '@/components/AvisoRutRepetido'
import { buscarPacientesMismoRut, rutParaGuardar, rutParaMostrar } from '@/lib/rut'
import { filtroPalabraPaciente } from '@/lib/busquedaPacientes'
import { toast } from 'sonner'
import { enviarConfirmacionCita } from '@/app/correo/actions'
import {
  Ban, Calendar as CalendarIcon, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Clock,
  Loader2, MessageCircle, Plus, Save, Search, User, X,
} from 'lucide-react'
import ModalShell from './ModalShell'
import { contarInasistencias, obtenerFinanzasPacientes, registrarAuditoria } from './data'
import {
  abrirWhatsApp, capitalizar, DURACIONES_DISPONIBLES, esWebPendiente, fechaLarga,
  formatearTelefonoParaGuardar, getDiasLunesSabado, getInitials, getLocalDateISO, horaDeStr,
  limpiarParaFiltro, MESES_INASISTENCIAS, nombreDoctorCompleto, rangoCita, SLOTS_HORARIOS, telefonoWA, pedirConfirmacion,
} from './utils'
import type { AgendarConfig, HoraSeleccionada, Profesional } from './types'
import { lineaDireccion, marca } from '@/lib/saas/marca'

interface NuevoPaciente extends DatosServicio { nombre: string; apellido: string; rut: string; telefono: string; fecha_nacimiento: string; sexo: string; email: string; prevision: string; }
const PACIENTE_VACIO: NuevoPaciente = { nombre: '', apellido: '', rut: '', telefono: '', fecha_nacimiento: '', sexo: '', email: '', prevision: '', ...SIN_SERVICIO };

interface TicketData {
  paciente: string;
  citas: HoraSeleccionada[];
  telefono: string | null;
  citaId: string | null;
  profesionalId: string;
}

interface Props {
  config: AgendarConfig | null;      // null = cerrado
  onClose: () => void;
  onGuardado: (info?: { citaId: string | null }) => void;   // para refrescar la agenda (y saber qué cita quedó)
  profesionales: Profesional[];
  usuarioLogueado: string | null;
  puedeVerAgendaCompleta: boolean;
  realtimeTrigger: number;
}

export default function ModalAgendar(props: Props) {
  const { config, onClose, onGuardado } = props;
  const [ticket, setTicket] = useState<TicketData | null>(null);

  // Mantiene el último config mientras el modal hace la animación de salida
  const ultimoConfig = useRef<AgendarConfig | null>(config);
  if (config) ultimoConfig.current = config;
  const cfg = config || ultimoConfig.current;

  const cerrarTodo = () => { setTicket(null); onClose(); };
  const esReprogramacion = !!cfg?.citaReprogramar;

  return (
    <>
      <ModalShell
        abierto={!!config}
        onClose={onClose}
        cerrarConEscape={!ticket}
        ancho="max-w-6xl"
        icono={<CalendarIcon size={20} className="text-[#0596AF]" />}
        colorIcono={{ bg: 'rgba(255,255,255,0.1)', border: 'rgba(255,255,255,0.2)' }}
        titulo={esReprogramacion ? 'Reprogramar cita' : 'Agendar cita'}
        subtitulo={
          cfg?.citaReprogramar
            ? `Cita original: ${cfg.citaReprogramar.inicio.split('T')[0]} a las ${horaDeStr(cfg.citaReprogramar.inicio)}`
            : cfg?.diaSugerido
              ? `Día sugerido: ${fechaLarga(cfg.diaSugerido)}`
              : 'Busca al paciente, escribe el motivo y elige la hora'
        }
      >
        {cfg && (
          <FormularioAgendar
            key={cfg.id}
            {...props}
            config={cfg}
            onGuardadoOk={(t) => { setTicket(t); onGuardado({ citaId: t.citaId }); }}
          />
        )}
      </ModalShell>

      <TicketCitaLista
        ticket={ticket}
        profesionales={props.profesionales}
        onFinalizar={cerrarTodo}
      />
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// Formulario (se reinicia en cada apertura gracias a key={config.id})
// ─────────────────────────────────────────────────────────────
function FormularioAgendar({
  config, profesionales, usuarioLogueado, puedeVerAgendaCompleta, realtimeTrigger, onGuardadoOk,
}: Props & { config: AgendarConfig; onGuardadoOk: (t: TicketData) => void }) {
  const citaEnReprogramacion = config.citaReprogramar || null;
  const hoyISO = getLocalDateISO(new Date());

  const [filtro, setFiltro] = useState({
    profesional_id: config.profesionalId || '',
    duracionDefault: config.duracion || 30,
  });
  const [semanaInicio, setSemanaInicio] = useState<Date>(config.semanaInicio ? new Date(config.semanaInicio + 'T00:00:00') : new Date());
  const [horasSeleccionadas, setHorasSeleccionadas] = useState<HoraSeleccionada[]>(config.horas || []);
  const [horariosConfigurados, setHorariosConfigurados] = useState<any[]>([]);
  const [citasOcupadas, setCitasOcupadas] = useState<any[]>([]);
  const [bloqueosSemana, setBloqueosSemana] = useState<any[]>([]);

  const [modoNuevoPaciente, setModoNuevoPaciente] = useState(false);
  const [esOtroDocumento, setEsOtroDocumento] = useState(false);
  const [nuevoPaciente, setNuevoPaciente] = useState<NuevoPaciente>(PACIENTE_VACIO);
  const [busqueda, setBusqueda] = useState('');
  const [pacientesEncontrados, setPacientesEncontrados] = useState<any[]>([]);
  const [pacienteSeleccionado, setPacienteSeleccionado] = useState<any>(null);
  const [inasistenciasPaciente, setInasistenciasPaciente] = useState(0);
  const [cargandoAccion, setCargandoAccion] = useState(false);

  const [motivo, setMotivo] = useState(config.motivo || citaEnReprogramacion?.motivo || '');
  const [tratamientosPaciente, setTratamientosPaciente] = useState<any[]>([]);
  const [tratamientoSeleccionadoId, setTratamientoSeleccionadoId] = useState<string | null>(null);

  const busquedaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busquedaSeq = useRef(0);

  // Paciente precargado (reprogramación, control sugerido, etc.)
  useEffect(() => {
    const p = citaEnReprogramacion?.pacientes || config.paciente;
    if (p) seleccionarPacienteExistente(p);
    return () => { if (busquedaTimer.current) clearTimeout(busquedaTimer.current); };
  }, []);

  // Disponibilidad del doctor en la semana mostrada
  useEffect(() => {
    if (!filtro.profesional_id) return;
    fetchCitasOcupadas();
    fetchHorariosDoctor();
    fetchBloqueosSemana();
  }, [semanaInicio, filtro.profesional_id, realtimeTrigger]);

  async function fetchCitasOcupadas() {
    const dias = getDiasLunesSabado(semanaInicio);
    const { data } = await supabase.from('citas')
      .select('id, inicio, fin, estado_confirmacion, motivo')
      .eq('profesional_id', filtro.profesional_id)
      .gte('inicio', `${getLocalDateISO(dias[0])}T00:00:00`).lte('inicio', `${getLocalDateISO(dias[5])}T23:59:59`)
      .not('estado', 'in', '(cancelada,no_asiste)'); // "No asistió" libera la hora
    setCitasOcupadas((data || []).filter((c: any) => c.id !== citaEnReprogramacion?.id && !esWebPendiente(c)));
  }

  async function fetchHorariosDoctor() {
    const { data } = await supabase.from('disponibilidad_profesional').select('*').eq('profesional_id', filtro.profesional_id);
    setHorariosConfigurados(data || []);
  }

  async function fetchBloqueosSemana() {
    const profObj = profesionales.find(p => p.user_id === filtro.profesional_id);
    if (!profObj) { setBloqueosSemana([]); return; }
    const dias = getDiasLunesSabado(semanaInicio);
    const { data } = await supabase.from('bloqueos_agenda').select('*').eq('profesional_id', profObj.id)
      .gte('fecha', getLocalDateISO(dias[0])).lte('fecha', getLocalDateISO(dias[5]));
    setBloqueosSemana(data || []);
  }

  // ── Reglas de disponibilidad ──
  const rango = (fecha: string, hora: string, duracion: number) => {
    const ini = new Date(`${fecha}T${hora}:00`).getTime();
    return [ini, ini + duracion * 60000] as const;
  };

  const esHorarioLaboral = (fecha: string, hora: string, duracion: number) => {
    const diaSemana = new Date(fecha + 'T00:00:00').getDay();
    const [ini, fin] = rango(fecha, hora, duracion);
    // Un horario especial del día reemplaza al horario semanal
    const especiales = horariosConfigurados.filter(h => h.fecha_especifica === fecha);
    const horarios = especiales.length > 0 ? especiales : horariosConfigurados.filter(h => h.dia_semana === diaSemana && !h.fecha_especifica);
    return horarios.some(h => {
      const iniLab = new Date(`${fecha}T${h.hora_inicio.substring(0, 5)}:00`).getTime();
      const finLab = new Date(`${fecha}T${h.hora_fin.substring(0, 5)}:00`).getTime();
      return ini >= iniLab && fin <= finLab;
    });
  };

  const esCitaOcupada = (fecha: string, hora: string, duracion: number) => {
    const [ini, fin] = rango(fecha, hora, duracion);
    return citasOcupadas.some(c => {
      const cIni = new Date(c.inicio.replace(' ', 'T')).getTime();
      const cFin = new Date(c.fin.replace(' ', 'T')).getTime();
      return ini < cFin && fin > cIni;
    });
  };

  const esHorarioBloqueado = (fecha: string, hora: string, duracion: number) => {
    const [ini, fin] = rango(fecha, hora, duracion);
    return bloqueosSemana.some(b => {
      if (b.fecha !== fecha) return false;
      if (!b.hora_inicio || !b.hora_fin) return true;
      return ini < new Date(`${fecha}T${b.hora_fin}`).getTime() && fin > new Date(`${fecha}T${b.hora_inicio}`).getTime();
    });
  };

  const toggleHora = (fecha: string, hora: string) => {
    setHorasSeleccionadas(prev => {
      if (prev.some(h => h.fecha === fecha && h.hora === hora)) return prev.filter(h => !(h.fecha === fecha && h.hora === hora));
      // Al reprogramar solo puede haber UN horario: reemplazamos la selección
      if (citaEnReprogramacion) return [{ fecha, hora, duracion: filtro.duracionDefault }];
      return [...prev, { fecha, hora, duracion: filtro.duracionDefault }];
    });
  };

  const handleSlotClick = (fecha: string, hora: string) => {
    if (horasSeleccionadas.some(x => x.fecha === fecha && x.hora === hora)) return toggleHora(fecha, hora);

    const dur = filtro.duracionDefault;
    const diaBloqueado = bloqueosSemana.some(b => b.fecha === fecha && (!b.hora_inicio || !b.hora_fin));
    const chocaConSeleccion = !citaEnReprogramacion && horasSeleccionadas.some(s => {
      const [sIni, sFin] = rango(s.fecha, s.hora, s.duracion);
      const [ini, fin] = rango(fecha, hora, dur);
      return ini < sFin && fin > sIni;
    });

    if (diaBloqueado) return toast.error("Este día está completamente bloqueado.");
    if (esHorarioBloqueado(fecha, hora, dur)) return toast.error("El horario seleccionado está bloqueado por el especialista.");
    if (!esHorarioLaboral(fecha, hora, dur)) return toast.error("Fuera del horario laboral del especialista.");
    if (chocaConSeleccion) return toast.warning("El horario choca con otra selección actual.");
    if (esCitaOcupada(fecha, hora, dur) && !window.confirm(`⚠️ El bloque completo que intentas agendar choca con otra cita existente. ¿Deseas forzar un SOBRECUPO?`)) return;

    toggleHora(fecha, hora);
  };

  const navegarSemana = (dias: number) => { const n = new Date(semanaInicio); n.setDate(n.getDate() + dias); setSemanaInicio(n); };

  // Incluye la duración actual aunque no esté en la lista (ej: una cita de 75 min no se acorta al reprogramar)
  const opcionesDuracion = [...new Set([...DURACIONES_DISPONIBLES, filtro.duracionDefault])].sort((a, b) => a - b);

  // Al cambiar la duración se ajustan también los horarios ya elegidos
  const cambiarDuracion = (d: number) => {
    setFiltro(f => ({ ...f, duracionDefault: d }));
    if (horasSeleccionadas.length === 0) return;
    const nuevas = horasSeleccionadas.map(h => ({ ...h, duracion: d }));
    const validas = nuevas.filter(h => esHorarioLaboral(h.fecha, h.hora, d) && !esHorarioBloqueado(h.fecha, h.hora, d));
    const quitadas = nuevas.length - validas.length;
    const conChoque = validas.filter(h => esCitaOcupada(h.fecha, h.hora, d)).length;
    if (quitadas > 0) toast.warning(`${quitadas} horario(s) se quitaron porque no caben con ${d} min (fuera de horario o bloqueado).`);
    else if (conChoque > 0) toast.warning(`Con ${d} min, ${conChoque} horario(s) se cruzan con otra cita y quedarán como sobrecupo.`);
    setHorasSeleccionadas(validas);
  };

  // ── Pacientes ──
  const buscarPacientes = async (term: string) => {
    const seq = ++busquedaSeq.current;
    const palabras = term.trim().split(/\s+/).map(limpiarParaFiltro).filter(Boolean);
    if (palabras.length === 0) { setPacientesEncontrados([]); return; }
    let query = supabase.from('pacientes').select(COLUMNAS_PACIENTE);
    // Sin importar tildes, diéresis ni ñ; las letras pueden ir separadas (búsqueda aproximada) y RUT con o sin puntos
    palabras.forEach(palabra => {
      const filtro = filtroPalabraPaciente(palabra, { subsecuencia: true });
      if (filtro) query = query.or(filtro);
    });
    const { data } = await query.limit(8);
    if (seq !== busquedaSeq.current) return;
    setPacientesEncontrados(data || []);
  };

  const onCambioBusqueda = (valor: string) => {
    setBusqueda(valor);
    if (busquedaTimer.current) clearTimeout(busquedaTimer.current);
    if (!valor.trim()) { busquedaSeq.current++; setPacientesEncontrados([]); return; }
    busquedaTimer.current = setTimeout(() => buscarPacientes(valor), 300);
  };

  async function seleccionarPacienteExistente(paciente: any) {
    if (!paciente) return;
    if (paciente.activo === false) {
      toast.error(`Paciente Inhabilitado: ${paciente.motivo_deshabilitado || 'No se pueden agendar citas.'}`);
      return;
    }
    setPacienteSeleccionado(paciente);
    setBusqueda(`${paciente.nombre} ${paciente.apellido}`);
    setPacientesEncontrados([]);
    setInasistenciasPaciente(0);

    const [{ data }, inasist, fin] = await Promise.all([
      supabase.from('presupuestos').select('id, nombre_tratamiento').eq('paciente_id', paciente.id).neq('estado', 'finalizado').order('fecha_creacion', { ascending: false }),
      contarInasistencias([paciente.id]),
      obtenerFinanzasPacientes([paciente.id]).catch(() => null),
    ]);
    // Aviso de deuda: tratamientos ya realizados que no están pagados
    const deuda = fin?.[paciente.id]?.deuda_realizada || 0;
    if (deuda > 0) {
      toast.warning(`${paciente.nombre} ${paciente.apellido} tiene deuda`, {
        description: `Debe $${Math.round(deuda).toLocaleString('es-CL')} de tratamientos ya realizados. Recuerda gestionar el pago.`,
        duration: 12000,
      });
    }
    setTratamientosPaciente(data || []);
    setTratamientoSeleccionadoId('MANUAL');
    setInasistenciasPaciente(inasist[paciente.id] || 0);
  }

  // Desde el aviso de RUT repetido: se deja de crear la ficha nueva y se usa la existente
  const usarPacienteDelRut = async (p: { id: string }) => {
    const { data } = await supabase.from('pacientes').select(COLUMNAS_PACIENTE).eq('id', p.id).single();
    if (!data) return;
    setModoNuevoPaciente(false);
    setNuevoPaciente(PACIENTE_VACIO);
    await seleccionarPacienteExistente(data);
  };

  const quitarPaciente = () => {
    setPacienteSeleccionado(null); setBusqueda(''); setTratamientosPaciente([]);
    setTratamientoSeleccionadoId(null); setInasistenciasPaciente(0);
  };

  // ── Guardar ──
  const handleGuardar = async () => {
    if (cargandoAccion) return;
    if (horasSeleccionadas.length === 0) return toast.error("Selecciona al menos un horario");
    if (!filtro.profesional_id) return toast.error("Selecciona un especialista");
    if (modoNuevoPaciente && (!nuevoPaciente.nombre || !nuevoPaciente.apellido)) return toast.error("Faltan datos del nuevo paciente", { description: "Nombre y Apellido son obligatorios." });
    if (!modoNuevoPaciente && !pacienteSeleccionado) return toast.error("Selecciona un paciente");

    // Hora propuesta al arrastrar en la semana: mismas reglas que al elegir un horario en el calendario
    if (config.validarHoras) {
      for (const h of horasSeleccionadas) {
        const d = h.duracion || filtro.duracionDefault;
        if (bloqueosSemana.some(b => b.fecha === h.fecha && (!b.hora_inicio || !b.hora_fin))) return toast.error("Ese día está completamente bloqueado.", { description: 'Elige otro horario en el calendario.' });
        if (esHorarioBloqueado(h.fecha, h.hora, d)) return toast.error("El horario propuesto está bloqueado por el especialista.", { description: 'Elige otro horario en el calendario.' });
        if (!esHorarioLaboral(h.fecha, h.hora, d)) return toast.error("El horario propuesto está fuera del horario laboral del especialista.", { description: 'Elige otro horario en el calendario.' });
        if (esCitaOcupada(h.fecha, h.hora, d) && !window.confirm(`⚠️ El horario propuesto choca con otra cita existente. ¿Deseas forzar un SOBRECUPO?`)) return;
      }
    }

    setCargandoAccion(true);
    try {
      let pId = pacienteSeleccionado?.id;
      let pNombreFull = pacienteSeleccionado ? `${pacienteSeleccionado.nombre} ${pacienteSeleccionado.apellido}` : '';
      let pTelefono = pacienteSeleccionado?.telefono || null;

      if (modoNuevoPaciente && !citaEnReprogramacion) {
        let rutFinal = nuevoPaciente.rut.toUpperCase().trim();
        if (esOtroDocumento) { if (!rutFinal) rutFinal = `OTRO-DOC-${Date.now()}`; } else {
          rutFinal = rutParaGuardar(rutFinal);
          const repetidos = await buscarPacientesMismoRut(rutFinal);
          if (repetidos.length) {
            const r = repetidos[0];
            toast.error(`Ese RUT ya pertenece a ${r.nombre} ${r.apellido} (${rutParaMostrar(r.rut)})`, { description: 'No se creó otra ficha. Usa el paciente que ya existe.', duration: 7000 });
            setCargandoAccion(false); return;
          }
        }
        if (!rutFinal) rutFinal = `SIN-RUT-${Date.now()}`;
        const telefonoFinal = formatearTelefonoParaGuardar(nuevoPaciente.telefono);
        const emailFinal = nuevoPaciente.email.trim().toLowerCase();
        if (emailFinal && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailFinal)) { toast.error("El email no es válido", { description: "Revísalo o déjalo vacío." }); setCargandoAccion(false); return; }

        const { data: pNew, error: pErr } = await supabase.from('pacientes').insert([{
          nombre: nuevoPaciente.nombre.toUpperCase().trim(),
          apellido: nuevoPaciente.apellido.toUpperCase().trim(),
          rut: rutFinal,
          telefono: telefonoFinal,
          fecha_nacimiento: nuevoPaciente.fecha_nacimiento || null,
          sexo: nuevoPaciente.sexo || null,
          email: emailFinal || null,
          prevision: nuevoPaciente.prevision || 'Sin convenio',
          ...(await servicioParaGuardar(nuevoPaciente.prevision, nuevoPaciente)),
          activo: true,
        }]).select().single();
        if (pErr) {
          if ((pErr as any).code === '23505') { toast.error("Ya existe un paciente con ese RUT", { description: "Búscalo en el buscador en vez de crearlo de nuevo." }); setCargandoAccion(false); return; }
          throw pErr;
        }
        pId = pNew.id; pNombreFull = `${nuevoPaciente.nombre} ${nuevoPaciente.apellido}`; pTelefono = telefonoFinal;
      }

      if (!citaEnReprogramacion && !pId) {
        toast.error("Falta el paciente", { description: "No se creó la cita. Vuelve a seleccionar o crear el paciente." });
        setCargandoAccion(false);
        return;
      }

      const aFechas = (s: HoraSeleccionada) => rangoCita(s.fecha, s.hora, s.duracion);
      const ordenadas = [...horasSeleccionadas].sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
      let citaIdConfirmacion: string | null = null;
      let creadasIds: string[] = [];

      if (citaEnReprogramacion) {
        const s = ordenadas[0];
        const { inicio, fin } = aFechas(s);
        const { error } = await supabase.from('citas').update({
          inicio, fin, profesional_id: filtro.profesional_id, estado: 'reprogramada',
          motivo: motivo.toUpperCase() || citaEnReprogramacion.motivo, modificado_por: usuarioLogueado,
        }).eq('id', citaEnReprogramacion.id);
        if (error) throw error;
        citaIdConfirmacion = citaEnReprogramacion.id;
        await registrarAuditoria(usuarioLogueado, 'UPDATE / REPROGRAMACIÓN', 'citas', `Reprogramó la cita de ${pNombreFull} para el ${s.fecha} a las ${s.hora}.`);
      } else {
        const nuevasCitas = ordenadas.map(s => ({
          paciente_id: pId,
          profesional_id: filtro.profesional_id,
          presupuesto_id: tratamientoSeleccionadoId && tratamientoSeleccionadoId !== 'MANUAL' ? tratamientoSeleccionadoId : null,
          ...aFechas(s),
          estado: 'programada',
          motivo: motivo.toUpperCase() || 'CONSULTA',
          creado_por: usuarioLogueado,
        }));
        const { data: creadas, error } = await supabase.from('citas').insert(nuevasCitas).select('id');
        if (error) throw error;
        citaIdConfirmacion = creadas?.[0]?.id || null;
        creadasIds = (creadas || []).map((c: any) => c.id);
        const detalle = nuevasCitas.map(c => `Cita para ${pNombreFull} el ${c.inicio.split('T')[0]} a las ${c.inicio.split('T')[1].substring(0, 5)}`).join('; ');
        await registrarAuditoria(usuarioLogueado, 'INSERT / CITA', 'citas', `Agendó: ${detalle}`);
      }

      // Confirmación por correo (si el paciente tiene email). No bloquea: si falla, la cita igual quedó guardada.
      const idsCorreo = citaEnReprogramacion ? [citaEnReprogramacion.id] : (creadasIds || []);
      if (idsCorreo.length) {
        enviarConfirmacionCita(idsCorreo).then(r => {
          if (r?.enviado) toast.success('Confirmación enviada por correo', { description: (r as any).para });
          else if (r?.motivo === 'error') toast.warning('No se pudo enviar el correo de confirmación', { description: (r as any).error });
        }).catch(() => {});
      }

      toast.success(citaEnReprogramacion ? 'Cita reprogramada' : (ordenadas.length > 1 ? `${ordenadas.length} citas agendadas` : 'Cita agendada'));
      onGuardadoOk({ paciente: pNombreFull.toUpperCase(), citas: ordenadas, telefono: pTelefono, citaId: citaIdConfirmacion, profesionalId: filtro.profesional_id });
    } catch (e: any) {
      console.error(e);
      toast.error("Error al guardar", { description: e?.message });
      setCargandoAccion(false);
    }
  };

  const profesionalesVisibles = profesionales.filter(p => puedeVerAgendaCompleta || p.user_id === usuarioLogueado);
  const MOTIVOS_RAPIDOS = ['Evaluación', 'Control', 'Limpieza', 'Urgencia'];
  const campo = "w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-[#0596AF] focus:ring-2 focus:ring-[#0596AF]/15 transition";
  const etiqueta = "block text-xs font-semibold text-slate-500 mb-1";
  const horasOrdenadas = [...horasSeleccionadas].sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));

  return (
    <>
      <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-50">
        <div className="grid lg:grid-cols-[360px_1fr] gap-4 p-4 md:p-5">

          {/* ── Columna izquierda: quién, por qué, con quién ── */}
          <div className="flex flex-col gap-4">
            <section className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2"><User size={16} className="text-[#0596AF]" /> Paciente</h3>
                {!citaEnReprogramacion && !pacienteSeleccionado && (
                  modoNuevoPaciente
                    ? <button onClick={() => setModoNuevoPaciente(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1"><Search size={13} /> Buscar existente</button>
                    : <button onClick={() => setModoNuevoPaciente(true)} className="text-xs font-semibold text-[#0596AF] hover:text-[#047C91] flex items-center gap-1"><Plus size={14} /> Paciente nuevo</button>
                )}
              </div>

              {!modoNuevoPaciente ? (
                <div className="space-y-2">
                  {!pacienteSeleccionado && (
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                      <input
                        autoFocus type="text" placeholder="Nombre o RUT…"
                        className={`${campo} pl-9`}
                        value={busqueda}
                        onChange={(e) => onCambioBusqueda(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && pacientesEncontrados[0]) { e.preventDefault(); seleccionarPacienteExistente(pacientesEncontrados[0]); } }}
                        disabled={!!citaEnReprogramacion}
                      />
                      {pacientesEncontrados.length > 0 && (
                        <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-64 overflow-y-auto">
                          {pacientesEncontrados.map((p, i) => (
                            <button key={p.id} onClick={() => seleccionarPacienteExistente(p)} className={`w-full text-left px-3 py-2 border-b border-slate-100 last:border-0 hover:bg-[#E6F6F9] transition-colors ${i === 0 ? 'bg-slate-50' : ''} ${p.activo === false ? 'opacity-50' : ''}`}>
                              <p className="text-sm font-semibold text-slate-800">{p.nombre} {p.apellido} {p.activo === false && <span className="ml-1 text-[11px] font-semibold text-red-500">Inhabilitado</span>}</p>
                              <p className="text-xs text-slate-500">RUT {p.rut}{p.telefono ? ` · ${p.telefono}` : ''}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {!pacienteSeleccionado && busqueda.trim() && pacientesEncontrados.length === 0 && (
                    <p className="text-xs text-slate-400">Escribe al menos parte del nombre o el RUT. Enter elige el primero.</p>
                  )}

                  {pacienteSeleccionado && (
                    <div className="p-2.5 bg-[#E6F6F9] border border-[#0596AF]/20 rounded-lg flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#0596AF] text-white flex items-center justify-center text-sm font-bold shrink-0">{getInitials(pacienteSeleccionado.nombre, pacienteSeleccionado.apellido)}</div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 text-sm truncate">{pacienteSeleccionado.nombre} {pacienteSeleccionado.apellido}</p>
                        <p className="text-xs text-slate-500">RUT {pacienteSeleccionado.rut}{!pacienteSeleccionado.telefono && <span className="ml-1 text-amber-600">· Sin teléfono</span>}</p>
                      </div>
                      {!citaEnReprogramacion && (
                        <button onClick={quitarPaciente} title="Cambiar paciente" className="ml-auto p-1.5 hover:bg-white rounded-md text-slate-500 transition-colors"><X size={16} /></button>
                      )}
                    </div>
                  )}

                  {pacienteSeleccionado && inasistenciasPaciente > 0 && (
                    <div className={`p-2.5 rounded-lg border flex items-start gap-2 text-xs ${inasistenciasPaciente >= 3 ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                      <Ban size={15} className="shrink-0 mt-0.5" />
                      <p className="leading-snug">
                        <span className="font-semibold">{inasistenciasPaciente} inasistencia{inasistenciasPaciente === 1 ? '' : 's'}</span> en los últimos {MESES_INASISTENCIAS} meses.
                        {inasistenciasPaciente >= 3
                          ? ' Se recomienda pedir confirmación obligatoria (o abono) antes de reservar la hora.'
                          : ' Considera recordarle la cita con anticipación.'}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input autoFocus type="text" placeholder="Nombres *" className={campo} value={nuevoPaciente.nombre} onChange={e => setNuevoPaciente({ ...nuevoPaciente, nombre: e.target.value })} />
                    <input type="text" placeholder="Apellidos *" className={campo} value={nuevoPaciente.apellido} onChange={e => setNuevoPaciente({ ...nuevoPaciente, apellido: e.target.value })} />
                    <input type="text" placeholder={esOtroDocumento ? "Pasaporte / documento" : "RUT (con guión)"} className={campo} value={nuevoPaciente.rut} onChange={e => setNuevoPaciente({ ...nuevoPaciente, rut: e.target.value })} />
                    <input type="tel" placeholder="Teléfono" className={campo} value={nuevoPaciente.telefono} onChange={e => setNuevoPaciente({ ...nuevoPaciente, telefono: e.target.value })} />
                    <input type="email" placeholder="Email (opcional)" className={`${campo} col-span-2`} value={nuevoPaciente.email} onChange={e => setNuevoPaciente({ ...nuevoPaciente, email: e.target.value })} />
                    <input type="date" title="Fecha de nacimiento (opcional)" className={campo} value={nuevoPaciente.fecha_nacimiento} onChange={e => setNuevoPaciente({ ...nuevoPaciente, fecha_nacimiento: e.target.value })} />
                    <SelectorConvenio value={nuevoPaciente.prevision} onChange={v => setNuevoPaciente({ ...nuevoPaciente, prevision: v })} className={campo} />
                    <CamposServicio convenio={nuevoPaciente.prevision} valor={nuevoPaciente} onChange={v => setNuevoPaciente(p => ({ ...p, ...v }))} campo={campo} etiqueta="mb-1 ml-1 block text-[11px] font-bold text-slate-500" />
                  </div>
                  <AvisoRutRepetido rut={nuevoPaciente.rut} esOtroDocumento={esOtroDocumento} onUsarPaciente={usarPacienteDelRut} />
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-500 cursor-pointer w-fit">
                    <input type="checkbox" checked={esOtroDocumento} onChange={e => setEsOtroDocumento(e.target.checked)} className="accent-[#0596AF] w-4 h-4" /> Extranjero / otro documento
                  </label>
                </div>
              )}
            </section>

            <section className="bg-white p-4 rounded-xl border border-slate-200">
              <h3 className="text-sm font-semibold text-slate-800 mb-2 flex items-center gap-2"><ClipboardList size={16} className="text-[#0596AF]" /> Motivo</h3>
              {tratamientosPaciente.length > 0 && (
                <div className="mb-2">
                  <p className={etiqueta}>Tratamientos en curso</p>
                  <div className="flex flex-wrap gap-1.5">
                    {tratamientosPaciente.map(t => {
                      const activo = tratamientoSeleccionadoId === t.id;
                      return (
                        <button key={t.id} type="button"
                          onClick={() => {
                            if (activo) { setTratamientoSeleccionadoId('MANUAL'); return; }
                            setTratamientoSeleccionadoId(t.id);
                            if (!motivo.trim()) setMotivo(t.nombre_tratamiento || '');
                          }}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${activo ? 'bg-[#0596AF] text-white border-[#0596AF]' : 'bg-white text-slate-600 border-slate-200 hover:border-[#0596AF] hover:text-[#0596AF]'}`}>
                          {t.nombre_tratamiento || 'Tratamiento sin nombre'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <input type="text" placeholder="Escribe el motivo o elige uno" className={campo} value={motivo} onChange={e => setMotivo(e.target.value)} />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {MOTIVOS_RAPIDOS.map(m => (
                  <button key={m} type="button" onClick={() => setMotivo(m)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${motivo.trim().toLowerCase() === m.toLowerCase() ? 'bg-[#071B39] text-white border-[#071B39]' : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'}`}>
                    {m}
                  </button>
                ))}
              </div>
            </section>

            <section className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-[1fr_110px] gap-2">
              <div>
                <label className={etiqueta}>Especialista</label>
                <select
                  className={`${campo} disabled:cursor-not-allowed disabled:bg-slate-100`}
                  value={filtro.profesional_id}
                  onChange={e => { setFiltro({ ...filtro, profesional_id: e.target.value }); setHorasSeleccionadas([]); }}
                  disabled={!puedeVerAgendaCompleta}
                >
                  {!filtro.profesional_id && <option value="">Elegir…</option>}
                  {profesionalesVisibles.map(p => <option key={p.user_id} value={p.user_id}>Dr. {p.nombre} {p.apellido}</option>)}
                </select>
              </div>
              <div>
                <label className={etiqueta}>Duración</label>
                <select className={campo} value={filtro.duracionDefault} onChange={e => cambiarDuracion(Number(e.target.value))}>
                  {opcionesDuracion.map(d => <option key={d} value={d}>{d} min</option>)}
                </select>
              </div>
            </section>
          </div>

          {/* ── Columna derecha: elegir la hora ── */}
          <section className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Clock size={16} className="text-[#0596AF]" /> Elige la hora</h3>
              <div className="flex items-center gap-1 bg-slate-50 rounded-lg border border-slate-200 p-0.5">
                <button onClick={() => navegarSemana(-7)} className="p-1.5 hover:bg-white rounded-md text-slate-500 transition-colors" aria-label="Semana anterior"><ChevronLeft size={16} /></button>
                <span className="text-xs font-semibold text-slate-700 px-2 min-w-[120px] text-center">Semana del {getDiasLunesSabado(semanaInicio)[0].toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}</span>
                <button onClick={() => navegarSemana(7)} className="p-1.5 hover:bg-white rounded-md text-slate-500 transition-colors" aria-label="Semana siguiente"><ChevronRight size={16} /></button>
              </div>
            </div>

            <div className="flex items-center gap-3 mb-2 text-[11px] font-medium text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-white border border-slate-300"></span> Libre</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-50 border border-red-200"></span> Ocupado</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#0596AF]"></span> Elegido</span>
            </div>

            {!filtro.profesional_id ? (
              <p className="text-center text-sm text-slate-400 py-10">Elige un especialista para ver sus horarios.</p>
            ) : (
              <div className="overflow-x-auto custom-scrollbar">
                <div className="grid grid-cols-6 gap-1.5 min-w-[480px]">
                  {getDiasLunesSabado(semanaInicio).map((dia, dIdx) => {
                    const diaStr = getLocalDateISO(dia);
                    const esPasado = diaStr < hoyISO;
                    const sugerido = config.diaSugerido === diaStr;
                    const slotsDia = SLOTS_HORARIOS.filter(hora => esHorarioLaboral(diaStr, hora, filtro.duracionDefault));
                    return (
                      <div key={dIdx} className={`text-center rounded-lg ${esPasado ? 'opacity-40' : ''} ${sugerido ? 'bg-emerald-50 ring-2 ring-emerald-300 p-1' : ''}`}>
                        <div className={`mb-1.5 py-1 rounded-md ${diaStr === hoyISO ? 'bg-[#E6F6F9]' : ''}`}>
                          {sugerido && <p className="text-[10px] font-semibold text-emerald-600">Sugerido</p>}
                          <p className="text-[11px] font-medium text-slate-400 capitalize">{dia.toLocaleDateString('es-CL', { weekday: 'short' })}</p>
                          <p className={`text-sm font-bold leading-tight ${diaStr === hoyISO ? 'text-[#0596AF]' : 'text-slate-800'}`}>{dia.getDate()}</p>
                        </div>
                        <div className="flex flex-col gap-1 max-h-[46vh] overflow-y-auto custom-scrollbar pr-0.5">
                          {slotsDia.length === 0 && <span className="text-[11px] text-slate-300 py-4">Sin horario</span>}
                          {slotsDia.map(hora => {
                            const ocupado = esCitaOcupada(diaStr, hora, filtro.duracionDefault);
                            const bloqueado = esHorarioBloqueado(diaStr, hora, filtro.duracionDefault);
                            const seleccionado = horasSeleccionadas.some(s => s.fecha === diaStr && s.hora === hora);
                            const clase = seleccionado
                              ? 'bg-[#0596AF] text-white border-[#0596AF] shadow-sm'
                              : ocupado || bloqueado
                                ? 'bg-red-50 text-red-400 border-red-100'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-[#0596AF] hover:text-[#0596AF] hover:bg-[#E6F6F9]';
                            return (
                              <button key={hora} onClick={() => handleSlotClick(diaStr, hora)} className={`py-1.5 text-xs font-semibold rounded-md border transition ${clase}`} title={bloqueado ? 'Bloqueado' : ocupado ? 'Ocupado (sobrecupo)' : 'Disponible'}>
                                {hora}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* PIE */}
      <div className="px-4 py-3 md:px-5 border-t border-slate-200 bg-white shrink-0 flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="text-sm text-slate-500 w-full md:w-auto min-w-0">
          {horasOrdenadas.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <CheckCircle2 size={16} className="text-[#0596AF] shrink-0" />
              {horasOrdenadas.map(s => (
                <span key={`${s.fecha}-${s.hora}`} className="inline-flex items-center gap-1 bg-[#E6F6F9] text-[#047C91] border border-[#0596AF]/20 rounded-md px-2 py-1 text-xs font-medium">
                  {fechaLarga(s.fecha, { weekday: 'short', day: 'numeric', month: 'short' })} · {s.hora} ({s.duracion} min)
                  <button onClick={() => toggleHora(s.fecha, s.hora)} className="hover:text-red-500" aria-label="Quitar horario"><X size={12} /></button>
                </span>
              ))}
            </div>
          ) : <span>Elige un horario en el calendario</span>}
        </div>
        <button
          onClick={handleGuardar}
          disabled={cargandoAccion || horasSeleccionadas.length === 0 || (!pacienteSeleccionado && !modoNuevoPaciente)}
          className="w-full md:w-auto px-6 py-2.5 bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] rounded-lg font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition shadow-sm shrink-0"
        >
          {cargandoAccion ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
          {citaEnReprogramacion ? 'Confirmar reprogramación' : (horasSeleccionadas.length > 1 ? `Agendar ${horasSeleccionadas.length} citas` : 'Agendar cita')}
        </button>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// Ticket "¡Cita lista!" con envío por WhatsApp
// ─────────────────────────────────────────────────────────────
function TicketCitaLista({ ticket, profesionales, onFinalizar }: { ticket: TicketData | null; profesionales: Profesional[]; onFinalizar: () => void }) {
  const ultimo = useRef<TicketData | null>(ticket);
  if (ticket) ultimo.current = ticket;
  const t = ticket || ultimo.current;

  const enviarYFinalizar = () => {
    if (!t) return;
    if (!telefonoWA(t.telefono)) { toast.error("El paciente no tiene un número de teléfono registrado."); return; }

    const doctor = nombreDoctorCompleto(profesionales, t.profesionalId);
    const primera = t.citas[0];
    const hoyStr = getLocalDateISO(new Date());
    const manana = new Date(); manana.setDate(manana.getDate() + 1);
    const esHoy = primera.fecha === hoyStr;
    const esManana = primera.fecha === getLocalDateISO(manana);

    let mensaje = '';
    if (esHoy || esManana) {
      mensaje = `Hola ${t.paciente}, hemos agendado tu cita con el/la ${doctor} para ${esHoy ? 'HOY' : 'MAÑANA'} a las ${primera.hora} hrs.\n\n`;
      mensaje += lineaDireccion();
      if (t.citaId) {
        mensaje += `⚠️ Importante: Debido a la alta demanda de horas, si tu cita no es confirmada el bloque será asignado a otro paciente.\n\n`;
        mensaje += `${pedirConfirmacion(t.citaId)}\n\n`;
      }
      mensaje += `¡Te esperamos en ${marca().nombre}!`;
    } else {
      mensaje = `Hola ${t.paciente}, hemos agendado exitosamente tu cita con el/la ${doctor} para el día ${capitalizar(fechaLarga(primera.fecha))} a las ${primera.hora} hrs.\n\n`;
      if (t.citas.length > 1) {
        mensaje += `También quedaron agendadas tus siguientes sesiones:\n`;
        t.citas.slice(1).forEach(s => { mensaje += `🗓️ ${capitalizar(fechaLarga(s.fecha))} a las ${s.hora} hrs\n`; });
        mensaje += `\n`;
      }
      mensaje += `${lineaDireccion()}¡Te esperamos en ${marca().nombre}!`;
    }

    abrirWhatsApp(t.telefono, mensaje);
    onFinalizar();
  };

  return (
    <ModalShell abierto={!!ticket} onClose={onFinalizar} sinEncabezado cerrarConEscape={false} ancho="max-w-sm" zIndex={1000000}>
      <div className="bg-white rounded-3xl shadow-2xl p-5 md:p-6 text-center space-y-5">
        <CheckCircle2 className="mx-auto text-emerald-500 md:w-[64px] md:h-[64px]" size={80} />
        <h2 className="text-3xl font-bold uppercase tracking-tight text-slate-800">¡Cita Lista!</h2>
        <div className="text-left bg-slate-50 p-6 rounded-3xl border border-slate-100 space-y-4">
          <div>
            <p className="text-[11px] md:text-[10px] font-bold text-slate-400 tracking-wide">Paciente</p>
            <p className="font-bold text-lg md:text-base text-slate-800 uppercase mt-1 leading-tight md:leading-none">{t?.paciente}</p>
          </div>
          <div>
            <p className="text-[11px] md:text-[10px] font-bold text-slate-400 tracking-wide">Fecha y Hora</p>
            {(t?.citas || []).map(s => (
              <p key={`${s.fecha}-${s.hora}`} className="font-bold text-lg md:text-base text-slate-800 uppercase mt-1 leading-tight">
                {fechaLarga(s.fecha, { weekday: 'short', day: 'numeric', month: 'short' })} • {s.hora} hrs
              </p>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 md:gap-2">
          <button onClick={enviarYFinalizar} className="w-full py-3 bg-emerald-500 rounded-2xl font-bold text-xs md:text-[10px] tracking-wide text-white shadow-md hover:bg-emerald-600 transition-all flex items-center justify-center gap-2">
            <MessageCircle size={16} /> Confirmar y Enviar
          </button>
          <button onClick={onFinalizar} className="w-full py-3 md:py-3 bg-slate-100 text-slate-600 rounded-2xl font-bold text-xs md:text-[10px] tracking-wide hover:bg-slate-200 transition-all">
            Finalizar sin enviar
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
