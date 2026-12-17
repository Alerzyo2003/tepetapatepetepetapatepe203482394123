'use client'
// Agenda Clínica: carga de datos, filtros, lista de citas y conexión con los modales.
// Cada modal vive en ./_components y maneja su propio estado.
import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertTriangle, BellRing, Calendar as CalendarIcon, CalendarDays, CalendarPlus, CalendarX, ChevronLeft, ChevronRight, ClipboardList,
  Globe, Hourglass, LayoutGrid, List, Loader2, Lock, MapPin, Plus, Search, Star, Users, X,
} from 'lucide-react'

import { contarInasistencias, enviarWhatsAppInasistencia, obtenerContinuidad, obtenerFinanzasPacientes, obtenerInasistencias, registrarAuditoria } from './_components/data'
import { configControl, configReprogramar, enviarRecordatorioIndividual, guardarEstadoCita } from './_components/acciones'
import { useAgendaRealtime, useAvisoPacienteEspera, useReloj } from './_components/hooks'
import AvisoPacienteEspera from './_components/AvisoPacienteEspera'
import {
  abrirWhatsApp, calcularSinProximaHora, construirMensajeInasistencia, construirMensajeResena, duracionMinutos,
  esWebPendiente, fechaISODeStr, getDiasLunesSabado, getLocalDateISO, GOLD, nombrePaciente,
} from './_components/utils'
import type { AgendarConfig, Hueco, Profesional } from './_components/types'
import { TarjetaCitaDia, TarjetaCitaSemana, type AccionesCita } from './_components/TarjetaCita'
import ModalAgendar from './_components/ModalAgendar'
import ModalEnvioPresupuesto from './_components/ModalEnvioPresupuesto'
import ModalBloqueo from './_components/ModalBloqueo'
import ModalHuerfanas from './_components/ModalHuerfanas'
import ModalAnuladas from './_components/ModalAnuladas'
import ModalCitasWeb from './_components/ModalCitasWeb'
import ModalRecordatorios from './_components/ModalRecordatorios'
import ModalResenas from './_components/ModalResenas'
import ModalBuscarHora from './_components/ModalBuscarHora'
import ModalEnlaceReagendar from './_components/ModalEnlaceReagendar'
import ModalHojaRuta from './_components/ModalHojaRuta'
import ModalSinProximaHora from './_components/ModalSinProximaHora'
import ModalInasistencias from './_components/ModalInasistencias'
import ModalListaEspera, { type HoraElegida } from './_components/ModalListaEspera'
import { contarListaEspera, marcarAgendado, type EntradaEspera } from './_components/listaEspera'
import { textoBox, useBoxDia } from './_components/boxes'

const ROLES_AGENDA_COMPLETA = ['ADMIN', 'RECEPCIONISTA', 'ASISTENTE'];
const ROLES_FINANZAS = ['ADMIN', 'RECEPCIONISTA'];
const ROLES_RECORDATORIOS = ['ADMIN', 'RECEPCIONISTA', 'ASISTENTE']; // los doctores no envían recordatorios

export default function AgendaPage() {
  const router = useRouter();

  // ── Sesión y datos base ──
  const [usuarioLogueado, setUsuarioLogueado] = useState<string | null>(null);
  const [userRol, setUserRol] = useState('');
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [usuariosMap, setUsuariosMap] = useState<Record<string, string>>({});
  const [cargandoPagina, setCargandoPagina] = useState(true);
  const puedeVerFinanzas = ROLES_FINANZAS.includes(userRol);
  const puedeVerAgendaCompleta = ROLES_AGENDA_COMPLETA.includes(userRol);
  const puedeEnviarRecordatorios = ROLES_RECORDATORIOS.includes(userRol);

  // ── Agenda ──
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [vistaAgenda, setVistaAgenda] = useState<'dia' | 'semana'>('dia');
  const [filtroEspecialista, setFiltroEspecialista] = useState('Todos');
  const [citasDia, setCitasDia] = useState<any[]>([]);
  const [citasAnuladas, setCitasAnuladas] = useState<any[]>([]);
  const [citasOnlinePendientes, setCitasOnlinePendientes] = useState<any[]>([]);
  const [cambiandoFecha, setCambiandoFecha] = useState(false);
  const [busquedaAgenda, setBusquedaAgenda] = useState('');
  const realtimeTrigger = useAgendaRealtime();
  const [avisoEspera, cerrarAvisoEspera] = useAvisoPacienteEspera();
  const ahoraMs = useReloj(30000); // reloj del semáforo de espera

  // ── Modales ──
  const [agendarConfig, setAgendarConfig] = useState<AgendarConfig | null>(null);
  const [citaPresupuesto, setCitaPresupuesto] = useState<any>(null);
  const [modal, setModal] = useState<null | 'bloqueo' | 'huerfanas' | 'anuladas' | 'web' | 'recordatorios' | 'resenas' | 'buscarHora' | 'hojaRuta' | 'sinHora' | 'inasistencias' | 'listaEspera'>(null);
  const cerrarModal = () => setModal(null);
  // Lista a la que se vuelve después de agendar desde ella (para seguir con el siguiente paciente)
  const [volverA, setVolverA] = useState<null | 'sinHora' | 'inasistencias' | 'buscarHora' | 'listaEspera'>(null);
  // Cita que se está reprogramando: "Buscar hora" se abre en modo reprogramar (todas las horas del mismo doctor y duración)
  const [citaReprogramar, setCitaReprogramar] = useState<any>(null);
  const [citaEnlaceReagendar, setCitaEnlaceReagendar] = useState<any>(null);
  const [inasistenciasPorReagendar, setInasistenciasPorReagendar] = useState(0);
  const [enListaEspera, setEnListaEspera] = useState(0);
  // Box del día del doctor que se está viendo (sorteo diario de box)
  const { dia: boxDelDia } = useBoxDia(getLocalDateISO(selectedDate), { activo: !cargandoPagina && filtroEspecialista !== 'Todos', clave: realtimeTrigger });
  // Paciente de la lista de espera que se está agendando: al guardar la cita, sale de la lista
  const entradaAgendando = useRef<EntradaEspera | null>(null);

  const dateInputRef = useRef<HTMLInputElement>(null);
  const fetchSeq = useRef(0);

  const hoyISO = getLocalDateISO(new Date());
  const esHoySeleccionado = getLocalDateISO(selectedDate) === hoyISO;

  // ─────────────────────────────────────────────────────────────
  // Efectos
  // ─────────────────────────────────────────────────────────────

  useEffect(() => { cargarBasicos(); }, []);

  // Carga al cambiar fecha / filtro / vista (espera a que el rol esté cargado)
  useEffect(() => {
    if (cargandoPagina) return;
    let activo = true;
    setCambiandoFecha(true);
    fetchCitasAgenda().finally(() => { if (activo) setTimeout(() => setCambiandoFecha(false), 150); });
    return () => { activo = false; };
  }, [selectedDate, filtroEspecialista, vistaAgenda, cargandoPagina]);

  // Refresco silencioso por realtime
  useEffect(() => { if (realtimeTrigger > 0) fetchCitasAgenda(); }, [realtimeTrigger]);

  // Contador del botón "No Asistieron": faltaron en los últimos 30 días y aún no tienen otra hora
  useEffect(() => {
    if (cargandoPagina || !puedeVerAgendaCompleta) return;
    let activo = true;
    obtenerInasistencias(30, filtroEspecialista !== 'Todos' ? filtroEspecialista : null)
      .then(f => { if (activo) setInasistenciasPorReagendar(f.filter(x => !x.siguiente).length); })
      .catch(e => console.error('No se pudieron contar las inasistencias', e));
    return () => { activo = false; };
  }, [cargandoPagina, realtimeTrigger, filtroEspecialista, puedeVerAgendaCompleta]);

  // Contador del botón "Lista de espera": pacientes esperando (del doctor filtrado o de cualquier doctor)
  const contarEspera = () => {
    if (!puedeVerAgendaCompleta) return;
    contarListaEspera(filtroEspecialista !== 'Todos' ? filtroEspecialista : null)
      .then(setEnListaEspera)
      .catch(e => console.error('No se pudo contar la lista de espera', e));
  };
  useEffect(() => { if (!cargandoPagina) contarEspera(); }, [cargandoPagina, realtimeTrigger, filtroEspecialista, puedeVerAgendaCompleta]);

  // Llegada desde otra página (ej. Panel de Seguimiento):
  //   /agenda?agendar=<paciente_id>&motivo=...&doctor=<user_id>  → abre "Agendar" con el paciente listo
  //   /agenda?abrir=buscarHora                                    → abre "Buscar hora"
  useEffect(() => {
    if (cargandoPagina) return;
    const params = new URLSearchParams(window.location.search);
    const pacienteId = params.get('agendar');
    const abrir = params.get('abrir');
    if (!pacienteId && !abrir) return;
    const motivo = params.get('motivo') || undefined;
    const doctor = params.get('doctor');
    ['agendar', 'motivo', 'doctor', 'abrir'].forEach(k => params.delete(k));
    const resto = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (resto ? `?${resto}` : ''));
    if (abrir === 'buscarHora') { setModal('buscarHora'); return; }
    if (!pacienteId) return;
    (async () => {
      const { data: paciente, error } = await supabase.from('pacientes').select('*').eq('id', pacienteId).maybeSingle();
      if (error || !paciente) { toast.error('No se encontró el paciente para agendar'); return; }
      const doctorActivo = doctor && profesionales.some(p => p.user_id === doctor) ? doctor : undefined;
      abrirAgendar({ paciente, motivo, profesionalId: doctorActivo });
    })();
  }, [cargandoPagina]);

  // ─────────────────────────────────────────────────────────────
  // Datos
  // ─────────────────────────────────────────────────────────────
  async function cargarBasicos() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setUsuarioLogueado(session.user.id);
        const { data: perfil } = await supabase.from('perfiles').select('rol').eq('id', session.user.id).maybeSingle();
        if (perfil) {
          setUserRol(perfil.rol);
          // Los doctores solo ven su propia agenda
          if (!ROLES_AGENDA_COMPLETA.includes(perfil.rol)) setFiltroEspecialista(session.user.id);
        }
      }

      const [{ data: pro }, { data: perfiles }] = await Promise.all([
        supabase.from('profesionales').select('*, especialidades(nombre)').eq('activo', true),
        supabase.from('perfiles').select('id, nombre_completo'),
      ]);
      setProfesionales(pro || []);
      const mapa: Record<string, string> = {};
      perfiles?.forEach((p: any) => { mapa[p.id] = p.nombre_completo; });
      setUsuariosMap(mapa);
    } finally {
      setCargandoPagina(false);
    }
  }

  async function fetchCitasOnlinePendientes() {
    let q = supabase.from('citas').select('*, pacientes(*)')
      .ilike('motivo', '%Online%').eq('estado_confirmacion', 'pendiente').neq('estado', 'cancelada')
      .gte('inicio', `${getLocalDateISO(new Date())}T00:00:00`)
      .order('inicio', { ascending: true });
    if (!puedeVerAgendaCompleta && usuarioLogueado) q = q.eq('profesional_id', usuarioLogueado);
    const { data } = await q;
    setCitasOnlinePendientes(data || []);
  }

  async function fetchCitasAgenda() {
    const seq = ++fetchSeq.current;
    fetchCitasOnlinePendientes();

    const dias = getDiasLunesSabado(selectedDate);
    const [desde, hasta] = vistaAgenda === 'dia'
      ? [getLocalDateISO(selectedDate), getLocalDateISO(selectedDate)]
      : [getLocalDateISO(dias[0]), getLocalDateISO(dias[5])];

    let query = supabase.from('citas').select('*, pacientes(*)').gte('inicio', `${desde}T00:00:00`).lte('inicio', `${hasta}T23:59:59`);
    if (filtroEspecialista !== 'Todos') query = query.eq('profesional_id', filtroEspecialista);

    const { data, error } = await query.order('inicio', { ascending: true }).order('id', { ascending: true });
    if (seq !== fetchSeq.current) return; // llegó una respuesta más nueva
    if (error) { console.error(error); toast.error('No se pudo cargar la agenda'); return; }
    if (!data?.length) { setCitasDia([]); setCitasAnuladas([]); return; }

    const anuladas = data.filter((c: any) => c.estado === 'cancelada');
    const activas = data.filter((c: any) => c.estado !== 'cancelada');
    const ids = [...new Set(activas.map((c: any) => c.paciente_id).filter(Boolean))] as string[];

    const [finanzas, inasistencias, continuidad] = await Promise.all([obtenerFinanzasPacientes(ids), contarInasistencias(ids), obtenerContinuidad(ids, desde)]);
    if (seq !== fetchSeq.current) return;
    const hoy = getLocalDateISO(new Date());

    setCitasAnuladas(anuladas);
    setCitasDia(activas.map((c: any) => {
      const fin = finanzas[c.paciente_id];
      let estadoFinanciero = 'sin_saldo';
      let requiereCobroInmediato = false;
      if (fin && fin.total > 0) {
        if (fin.deuda_realizada > 0) { estadoFinanciero = 'deuda'; requiereCobroInmediato = true; }
        else if (fin.deuda <= 0) estadoFinanciero = 'saldado';
      }
      return {
        ...c, finanzas: fin, estadoFinanciero, requiereCobroInmediato, inasistencias: inasistencias[c.paciente_id] || 0,
        sinProximaHora: calcularSinProximaHora(c, continuidad[c.paciente_id], hoy),
      };
    }));
  }

  // ─────────────────────────────────────────────────────────────
  // Derivados
  // ─────────────────────────────────────────────────────────────
  const citasFiltradas = useMemo(() => {
    const term = busquedaAgenda.toLowerCase().trim();
    if (!term) return citasDia;
    return citasDia.filter(c => nombrePaciente(c.pacientes).toLowerCase().includes(term) || (c.pacientes?.rut || '').toLowerCase().includes(term));
  }, [citasDia, busquedaAgenda]);

  // El sobrecupo se calcula sobre TODAS las citas (no depende del buscador)
  const sobrecupoIds = useMemo(() => {
    const ids = new Set<string>();
    const validas = citasDia.filter(c => c.profesional_id && !esWebPendiente(c));
    const ms = (s: string) => new Date(s.replace(' ', 'T')).getTime();
    validas.forEach(c => {
      const cIni = ms(c.inicio); const cFin = ms(c.fin);
      const choca = validas.some(o => {
        if (o.id === c.id || String(o.profesional_id) !== String(c.profesional_id)) return false;
        if (cIni >= ms(o.fin) || cFin <= ms(o.inicio)) return false;
        const tC = c.created_at ? new Date(c.created_at).getTime() : 0;
        const tO = o.created_at ? new Date(o.created_at).getTime() : 0;
        if (tC !== tO && tC > 0 && tO > 0) return tC > tO; // la agendada después es el sobrecupo
        return String(c.id) > String(o.id);
      });
      if (choca) ids.add(c.id);
    });
    return ids;
  }, [citasDia]);

  const etiquetaFecha = vistaAgenda === 'dia'
    ? selectedDate.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' })
    : (() => { const d = getDiasLunesSabado(selectedDate); return `${d[0].getDate()} – ${d[5].toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}`; })();

  const moverFecha = (sentido: 1 | -1) => {
    const n = new Date(selectedDate);
    n.setDate(n.getDate() + sentido * (vistaAgenda === 'semana' ? 7 : 1));
    setSelectedDate(n);
  };

  // ─────────────────────────────────────────────────────────────
  // Acciones sobre citas
  // ─────────────────────────────────────────────────────────────
  const abrirAgendar = (cfg: Omit<AgendarConfig, 'id'> = {}) => {
    setAgendarConfig({
      profesionalId: cfg.profesionalId || (filtroEspecialista !== 'Todos' ? filtroEspecialista : profesionales[0]?.user_id),
      ...cfg,
      id: Date.now(),
    });
  };

  const iniciarReprogramacion = (cita: any) => { setCitaReprogramar(cita); setModal('buscarHora'); };
  // Desde el buscador de horas: abrir el calendario semanal para elegir a mano (otra hora o sobrecupo)
  const reprogramarEnCalendario = () => {
    const cita = citaReprogramar;
    setModal(null); setCitaReprogramar(null);
    if (cita) abrirAgendar(configReprogramar(cita));
  };

  const agendarControl = (cita: any) => {
    if (!cita?.pacientes) return toast.error('La cita no tiene paciente asociado');
    abrirAgendar(configControl(cita));
  };

  // Próxima hora para un paciente con tratamiento pendiente: mismo doctor de la prestación (o de la cita) y motivo sugerido
  const agendarProximaHora = (cita: any) => {
    if (!cita?.pacientes) return toast.error('La cita no tiene paciente asociado');
    const s = cita.sinProximaHora;
    const doctor = [s?.doctorId, cita.profesional_id].find(d => d && profesionales.some(p => p.user_id === d));
    setModal(null);
    abrirAgendar({ paciente: cita.pacientes, profesionalId: doctor || undefined, motivo: s?.sugerencia || '' });
  };

  // Reagendar a quien no asistió: cita nueva (la inasistencia queda en el historial), mismo doctor, duración y motivo
  const reagendarInasistencia = (cita: any) => {
    if (!cita?.pacientes) return toast.error('La cita no tiene paciente asociado');
    const doctor = profesionales.some(p => p.user_id === cita.profesional_id) ? cita.profesional_id : undefined;
    const mins = duracionMinutos(cita);
    setVolverA('inasistencias');
    setModal(null);
    abrirAgendar({ paciente: cita.pacientes, profesionalId: doctor, duracion: mins > 0 ? mins : 30, motivo: cita.motivo || 'REAGENDAMIENTO' });
  };

  const agendarEnHueco = (h: Hueco) => {
    setModal(null);
    const horas = [{ fecha: h.fecha, hora: h.hora, duracion: h.duracion }];
    if (citaReprogramar) {
      // Reprogramar: se abre la confirmación con la hora ya elegida; si se cancela, se vuelve a la lista de horas
      setVolverA('buscarHora');
      abrirAgendar({ ...configReprogramar(citaReprogramar), profesionalId: h.profesional_id, duracion: h.duracion, semanaInicio: h.fecha, diaSugerido: h.fecha, horas });
      return;
    }
    abrirAgendar({ profesionalId: h.profesional_id, duracion: h.duracion, semanaInicio: h.fecha, diaSugerido: h.fecha, horas });
  };

  // Agendar a un paciente de la lista de espera (en la hora libre elegida, o abrir el calendario del doctor).
  // Si quería adelantar una hora que ya tiene, esa cita se mueve (no se crea otra).
  const agendarDesdeListaEspera = async (e: EntradaEspera, hora?: HoraElegida) => {
    const doctorId = hora?.profesionalId || e.profesional_id || e.cita_actual?.profesional_id || undefined;
    const horas = hora ? [{ fecha: hora.fecha, hora: hora.hora, duracion: hora.duracion }] : undefined;
    const extra = hora ? { semanaInicio: hora.fecha, diaSugerido: hora.fecha, horas } : {};
    if (e.tipo === 'adelantar' && e.cita_actual_id) {
      const { data: cita, error } = await supabase.from('citas').select('*, pacientes(*)').eq('id', e.cita_actual_id).maybeSingle();
      if (!error && cita && !['cancelada', 'no_asiste', 'atendido'].includes(cita.estado)) {
        entradaAgendando.current = e;
        setVolverA('listaEspera'); setModal(null);
        abrirAgendar({ ...configReprogramar(cita), profesionalId: doctorId, duracion: e.duracion || undefined, ...extra });
        return;
      }
    }
    const { data: paciente, error } = await supabase.from('pacientes').select('*').eq('id', e.paciente_id).maybeSingle();
    if (error || !paciente) { toast.error('No se encontró el paciente para agendar'); return; }
    entradaAgendando.current = e;
    setVolverA('listaEspera'); setModal(null);
    abrirAgendar({ paciente, profesionalId: doctorId && profesionales.some(p => p.user_id === doctorId) ? doctorId : undefined, duracion: e.duracion || 30, motivo: e.motivo || '', ...extra });
  };

  async function actualizarEstadoCita(cita: any, nuevoEstado: string) {
    setCitasDia(prev => prev.map(c => c.id === cita.id ? { ...c, estado: nuevoEstado } : c)); // optimista
    const ok = await guardarEstadoCita(cita, nuevoEstado, { usuarioLogueado, profesionales, onAgendarControl: agendarControl });
    // Al terminar la atención: si tiene tratamiento pendiente y no tiene otra hora, se ofrece agendarla en ese momento
    if (ok && nuevoEstado === 'atendido' && cita.sinProximaHora) {
      toast(`${nombrePaciente(cita.pacientes)} se va sin próxima hora`, {
        description: cita.sinProximaHora.texto, duration: 25000,
        action: { label: 'Agendar próxima hora', onClick: () => agendarProximaHora(cita) },
      });
    }
    await fetchCitasAgenda(); // si falló, esto revierte el cambio optimista
  }

  const eliminarCita = async (cita: any) => {
    const nombre = nombrePaciente(cita.pacientes) || 'S/N';
    if (!confirm(`⚠️ ¿Estás seguro de ELIMINAR PERMANENTEMENTE la cita de ${nombre}? Esta acción no se puede deshacer.`)) return;
    try {
      const { error } = await supabase.from('citas').delete().eq('id', cita.id);
      if (error) throw error;
      await registrarAuditoria(usuarioLogueado, 'DELETE / CITA', 'citas', `Eliminó permanentemente la cita de ${nombre} del día ${fechaISODeStr(cita.inicio)}.`);
      toast.success('Cita eliminada de la base de datos');
      await fetchCitasAgenda();
    } catch (e) { console.error(e); toast.error('No se pudo eliminar la cita'); }
  };

  const acciones: AccionesCita = {
    onCambiarEstado: actualizarEstadoCita,
    onReprogramar: iniciarReprogramacion,
    onEnlaceReagendar: setCitaEnlaceReagendar,
    onPresupuesto: setCitaPresupuesto,
    onRecordatorio: (c) => enviarRecordatorioIndividual(c, profesionales),
    onResena: (c) => abrirWhatsApp(c.pacientes?.telefono, construirMensajeResena(c)),
    onCaja: (c) => {
      const id = c.pacientes?.id || c.paciente_id;
      if (!id) return toast.error('Cita no tiene paciente asignado');
      router.push(`/pacientes/${id}/pagos`);
    },
    onEliminar: eliminarCita,
    onInasistencia: (c) => { enviarWhatsAppInasistencia(c, profesionales); },
    onControl: agendarControl,
    onProximaHora: agendarProximaHora,
  };
  const citasSinProximaHora = citasDia.filter(c => c.sinProximaHora);

  // ─────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────
  if (cargandoPagina) return <PantallaCarga />;

  // Botones de acceso: todos con el mismo estilo; el color va en el icono y, si hay pendientes, en el contador
  const Acceso = ({ onClick, href, icono, texto, cuenta = 0, tono = 'slate', titulo }: { onClick?: () => void; href?: string; icono: React.ReactNode; texto: string; cuenta?: number; tono?: 'rose' | 'sky' | 'amber' | 'blue' | 'emerald' | 'slate' | 'red'; titulo?: string }) => {
    const tonos: Record<string, string> = {
      rose: 'text-rose-600 bg-rose-50 border-rose-200', sky: 'text-sky-700 bg-sky-50 border-sky-200', amber: 'text-amber-700 bg-amber-50 border-amber-200',
      blue: 'text-blue-700 bg-blue-50 border-blue-200', emerald: 'text-emerald-700 bg-emerald-50 border-emerald-200', slate: 'text-slate-700 bg-slate-50 border-slate-200', red: 'text-red-600 bg-red-50 border-red-200',
    };
    const pendiente = cuenta > 0;
    const cls = `shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-[13px] font-semibold transition-colors whitespace-nowrap ${pendiente ? tonos[tono] : 'bg-[var(--ui-card)] border-[var(--ui-line)] text-slate-700 hover:border-[var(--ui-accent)] hover:bg-[var(--ui-soft)]'}`;
    const contenido = (
      <>
        <span className={pendiente ? '' : 'text-[var(--ui-accent)]'}>{icono}</span>
        {texto}
        {pendiente && <span className="min-w-[1.4rem] h-[1.4rem] px-1.5 rounded-full bg-[var(--ui-card)]/80 border border-current/25 text-[12px] font-extrabold flex items-center justify-center tabular-nums">{cuenta}</span>}
      </>
    );
    return href
      ? <Link prefetch={false} href={href} className={cls} title={titulo}>{contenido}</Link>
      : <button type="button" onClick={onClick} className={cls} title={titulo}>{contenido}</button>;
  };

  return (
    <div className="min-h-full bg-[var(--ui-bg)] font-sans text-slate-800 pb-32 md:pb-24 text-left p-4 sm:p-6 md:p-8">

      {/* CABECERA: título + acciones principales */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold tracking-tight text-[var(--ui-text)] leading-none">
            Agenda
          </h1>
          <p className="text-[14px] text-slate-500 mt-2">
            {etiquetaFecha} · <span className="font-semibold text-slate-700">{citasFiltradas.length} {vistaAgenda === 'dia' ? (citasFiltradas.length === 1 ? 'cita' : 'citas') : 'citas en la semana'}</span>
            {citasAnuladas.length > 0 && <> · <button onClick={() => setModal('anuladas')} className="font-semibold text-red-500 hover:text-red-700 underline-offset-2 hover:underline">{citasAnuladas.length} anuladas</button></>}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button onClick={() => { setCitaReprogramar(null); setModal('buscarHora'); }} className="justify-center px-4 py-2.5 rounded-xl border border-[var(--ui-accent)] bg-[var(--ui-card)] text-[var(--ui-accent-text)] text-[14px] font-bold hover:bg-[var(--ui-accent-soft)] transition-colors flex items-center gap-2">
            <Search size={16} /> Buscar hora libre
          </button>
          <button onClick={() => abrirAgendar()} className="justify-center px-5 py-2.5 rounded-xl text-[14px] font-bold shadow-sm transition-colors flex items-center gap-2 text-white bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)]">
            <Plus size={16} strokeWidth={3} /> Agendar cita
          </button>
        </div>
      </div>

      {/* ACCESOS: lo que está pendiente primero, herramientas después */}
      <div className="bg-[var(--ui-card)] border border-[var(--ui-line)] rounded-2xl p-3 md:p-4 mb-5 flex flex-col lg:flex-row gap-3 lg:gap-6">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400 mb-2 px-0.5">Por atender</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5">
            <Acceso onClick={() => setModal('web')} icono={<Globe size={15} />} texto="Citas web" cuenta={citasOnlinePendientes.length} tono="blue" titulo="Citas agendadas por la web que falta validar" />
            {puedeVerAgendaCompleta && <Acceso onClick={() => setModal('inasistencias')} icono={<CalendarX size={15} />} texto="No asistieron" cuenta={inasistenciasPorReagendar} tono="rose" titulo="Pacientes que no asistieron: quiénes faltan por reagendar" />}
            {puedeVerAgendaCompleta && <Acceso onClick={() => setModal('listaEspera')} icono={<Hourglass size={15} />} texto="Lista de espera" cuenta={enListaEspera} tono="sky" titulo="Pacientes esperando que se libere una hora" />}
            {puedeVerAgendaCompleta && <Acceso onClick={() => setModal('sinHora')} icono={<CalendarPlus size={15} />} texto="Sin próxima hora" cuenta={citasSinProximaHora.length} tono="amber" titulo="Pacientes con tratamiento pendiente sin otra hora agendada" />}
            <Acceso onClick={() => setModal('huerfanas')} icono={<AlertTriangle size={15} />} texto="Citas huérfanas" titulo="Citas sin paciente o sin doctor asignado" />
          </div>
        </div>
        <div className="hidden lg:block w-px bg-[#E6DFD2] self-stretch" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400 mb-2 px-0.5">Herramientas</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5">
            {puedeEnviarRecordatorios && <Acceso onClick={() => setModal('recordatorios')} icono={<BellRing size={15} />} texto="Recordatorios" />}
            {puedeEnviarRecordatorios && <Acceso onClick={() => setModal('resenas')} icono={<Star size={15} />} texto="Pedir reseñas" />}
            <Acceso onClick={() => setModal('hojaRuta')} icono={<ClipboardList size={15} />} texto="Hoja de ruta" />
            <Acceso href="/diaria" icono={<CalendarDays size={15} />} texto="Vista diaria" />
            <Acceso href="/agenda/mapa" icono={<MapPin size={15} />} texto="Mapa de box" titulo="Plano de la clínica: qué doctor está en cada box" />
            {puedeVerFinanzas && <Acceso onClick={() => setModal('bloqueo')} icono={<Lock size={15} />} texto="Bloquear horario" />}
          </div>
        </div>
      </div>

      {/* FILTROS: doctor, día/semana, fecha y búsqueda en una sola barra */}
      <div className="bg-[var(--ui-card)] border border-[var(--ui-line)] rounded-2xl p-2 mb-6 flex flex-col xl:flex-row xl:items-center gap-2">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--ui-soft)] xl:w-[260px] shrink-0">
          <Users size={16} className="text-[var(--ui-accent)] shrink-0" />
          <select className="text-[14px] font-semibold text-slate-700 bg-transparent outline-none cursor-pointer w-full disabled:cursor-not-allowed disabled:opacity-80" value={filtroEspecialista} onChange={(e) => setFiltroEspecialista(e.target.value)} disabled={!puedeVerAgendaCompleta}>
            {puedeVerAgendaCompleta && <option value="Todos">Todos los doctores</option>}
            {profesionales.filter(p => puedeVerAgendaCompleta || p.user_id === usuarioLogueado).map(p => <option key={p.user_id} value={p.user_id}>Dr. {p.nombre} {p.apellido}</option>)}
          </select>
        </div>

        <div className="flex items-center bg-[var(--ui-soft)] rounded-xl p-1 shrink-0">
          {([['dia', List, 'Día'], ['semana', LayoutGrid, 'Semana']] as const).map(([v, Icono, txt]) => (
            <button key={v} onClick={() => setVistaAgenda(v)} className={`flex-1 justify-center px-4 py-1.5 rounded-lg text-[13px] font-bold transition-all flex items-center gap-2 ${vistaAgenda === v ? 'bg-[var(--ui-card)] text-[var(--ui-text)] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              <Icono size={15} /> {txt}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex-1 flex items-center justify-between bg-[var(--ui-soft)] rounded-xl px-1 py-0.5">
            <button onClick={() => moverFecha(-1)} className="p-2 rounded-lg text-slate-500 hover:text-[var(--ui-text)] hover:bg-[var(--ui-card)] transition-colors" title={vistaAgenda === 'semana' ? 'Semana anterior' : 'Día anterior'}><ChevronLeft size={18} /></button>
            <div className="flex-1 relative flex items-center justify-center px-3 cursor-pointer" onClick={() => { try { dateInputRef.current?.showPicker(); } catch { dateInputRef.current?.focus(); } }}>
              <CalendarIcon size={15} className="mr-2 text-[var(--ui-accent)] shrink-0" />
              <span className="text-[14px] font-bold text-slate-800 capitalize min-w-[120px] text-center">{etiquetaFecha}</span>
              <input ref={dateInputRef} type="date" className="sr-only" value={getLocalDateISO(selectedDate)} onChange={(e) => { if (e.target.value) { const [y, m, d] = e.target.value.split('-'); setSelectedDate(new Date(Number(y), Number(m) - 1, Number(d))); } }} />
            </div>
            <button onClick={() => moverFecha(1)} className="p-2 rounded-lg text-slate-500 hover:text-[var(--ui-text)] hover:bg-[var(--ui-card)] transition-colors" title={vistaAgenda === 'semana' ? 'Semana siguiente' : 'Día siguiente'}><ChevronRight size={18} /></button>
          </div>
          {!esHoySeleccionado && (
            <button onClick={() => setSelectedDate(new Date())} className="px-3.5 py-2.5 rounded-xl bg-[var(--ui-ink)] text-white text-[13px] font-bold hover:opacity-90 transition-colors shrink-0">Hoy</button>
          )}
        </div>

        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input type="text" placeholder="Filtrar por paciente o RUT…" className="w-full pl-9 pr-9 py-2.5 bg-[var(--ui-soft)] border border-transparent rounded-xl text-base md:text-[14px] outline-none focus:border-[var(--ui-accent)] focus:bg-[var(--ui-card)] transition-all" value={busquedaAgenda} onChange={(e) => setBusquedaAgenda(e.target.value)} />
          {busquedaAgenda && (
            <button onClick={() => setBusquedaAgenda('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Limpiar búsqueda"><X size={15} /></button>
          )}
        </div>

        {vistaAgenda === 'dia' && filtroEspecialista !== 'Todos' && textoBox(boxDelDia, filtroEspecialista) && (
          <Link prefetch={false} href="/agenda/mapa" className={`px-3.5 py-2.5 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 shrink-0 ${textoBox(boxDelDia, filtroEspecialista) === 'Sin box' ? 'bg-amber-50 border border-amber-200 text-amber-700' : 'bg-[var(--ui-ink)] text-white'}`} title="Box asignado por el sorteo del día">
            <MapPin size={15} className="text-[var(--ui-accent)]" />
            {textoBox(boxDelDia, filtroEspecialista) === 'Sin box'
              ? 'Sin box asignado'
              : `${filtroEspecialista === usuarioLogueado ? (esHoySeleccionado ? 'Hoy estás en el ' : 'Estás en el ') : ''}${textoBox(boxDelDia, filtroEspecialista)}`}
          </Link>
        )}
      </div>

      {/* VISTA DÍA */}
      {vistaAgenda === 'dia' && (
        <div className="relative pl-0 md:pl-[140px] pt-4 pb-20 mt-4 md:mt-0">
          {citasFiltradas.length > 0 && !cambiandoFecha && (
            <motion.div initial={{ height: 0 }} animate={{ height: '100%' }} transition={{ duration: 0.8, ease: 'easeOut' }} className="absolute left-[70px] md:left-[100px] top-8 bottom-0 w-[2px] bg-gradient-to-b from-[#C9A24B]/60 to-[#C9A24B]/10 z-0 hidden md:block origin-top" />
          )}

          {cambiandoFecha ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-400 gap-3 md:-ml-[140px]">
              <Loader2 className="animate-spin text-[var(--ui-accent)]" size={32} />
              <p className="text-[11px] font-black uppercase tracking-widest">Cargando citas...</p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={selectedDate.toISOString() + filtroEspecialista} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
                {citasFiltradas.length > 0 ? citasFiltradas.map((c, i) => (
                  <TarjetaCitaDia
                    key={c.id}
                    cita={c}
                    index={i}
                    esSobrecupo={sobrecupoIds.has(c.id)}
                    ahoraMs={ahoraMs}
                    puedeVerFinanzas={puedeVerFinanzas}
                    acciones={acciones}
                    profesionales={profesionales}
                    usuariosMap={usuariosMap}
                  />
                )) : (
                  <div className="flex flex-col items-center justify-center opacity-40 py-24 text-center text-slate-500 rounded-3xl border-2 border-dashed border-slate-200 md:-ml-[140px]">
                    <CalendarIcon size={48} className="mb-3 text-slate-300" />
                    <h3 className="font-black uppercase text-base tracking-widest text-slate-700">{busquedaAgenda ? 'Sin resultados' : 'Agenda Libre'}</h3>
                    <p className="mt-1 font-bold text-xs tracking-wide">{busquedaAgenda ? 'Ningún paciente coincide con la búsqueda.' : 'No hay citas programadas para este día.'}</p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      )}

      {/* VISTA SEMANA */}
      {vistaAgenda === 'semana' && (
        <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 md:gap-3 pb-20 transition-opacity ${cambiandoFecha ? 'opacity-50 pointer-events-none' : ''}`}>
          {getDiasLunesSabado(selectedDate).map((dia, diaIndex) => {
            const diaISO = getLocalDateISO(dia);
            const esHoyCol = diaISO === hoyISO;
            const citasEsteDia = citasFiltradas.filter(c => c.inicio.startsWith(diaISO));
            return (
              <motion.div key={diaISO} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: diaIndex * 0.05 }} className="flex flex-col gap-3 md:gap-2">
                <button
                  onClick={() => { setSelectedDate(new Date(dia)); setVistaAgenda('dia'); }}
                  title="Ver este día"
                  className={`rounded-xl p-3 md:p-2.5 text-center sticky top-24 md:top-28 z-10 border shadow-sm transition-colors ${esHoyCol ? 'bg-[var(--ui-accent)] border-[#B38D3A]' : 'bg-[var(--ui-card)] border-slate-200 hover:border-[#C9A24B]'}`}
                >
                  <p className={`text-[10px] md:text-[9px] font-black uppercase ${esHoyCol ? 'text-white/80' : 'text-slate-500'}`}>{dia.toLocaleDateString('es-CL', { weekday: 'long' })}</p>
                  <p className={`text-lg md:text-base font-black ${esHoyCol ? 'text-white' : 'text-[#0A111F]'}`}>{dia.getDate()}</p>
                  <p className={`text-[9px] font-bold ${esHoyCol ? 'text-white/80' : 'text-slate-400'}`}>{citasEsteDia.length} cita{citasEsteDia.length === 1 ? '' : 's'}</p>
                </button>
                <div className="flex flex-col gap-3 md:gap-2.5">
                  {citasEsteDia.length > 0 ? citasEsteDia.map((c, i) => (
                    <TarjetaCitaSemana
                      key={c.id}
                      cita={c}
                      delay={diaIndex * 0.05 + Math.min(i, 8) * 0.05}
                      esSobrecupo={sobrecupoIds.has(c.id)}
                      ahoraMs={ahoraMs}
                      puedeVerFinanzas={puedeVerFinanzas}
                      acciones={acciones}
                    />
                  )) : (
                    <div className="h-24 md:h-20 flex items-center justify-center border-2 border-dashed border-slate-200 rounded-xl opacity-40">
                      <span className="text-[10px] md:text-[9px] font-black text-slate-400 uppercase tracking-widest">Sin citas</span>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* AVISO: PACIENTE EN SALA DE ESPERA */}
      <AvisoPacienteEspera nombre={avisoEspera} onClose={cerrarAvisoEspera} />

      {/* MODALES */}
      <ModalAgendar
        config={agendarConfig}
        onClose={() => {
          setAgendarConfig(null);
          entradaAgendando.current = null;
          if (volverA) { setModal(volverA); setVolverA(null); } else setCitaReprogramar(null);
        }}
        onGuardado={(info) => {
          fetchCitasAgenda();
          // Paciente de la lista de espera: ya tiene hora, sale de la lista
          const e = entradaAgendando.current;
          if (e) {
            entradaAgendando.current = null;
            marcarAgendado(e.id, info?.citaId ?? null)
              .then(() => { toast.success(`${nombrePaciente(e.pacientes)} salió de la lista de espera`); contarEspera(); })
              .catch(err => { console.error(err); toast.error('La cita quedó, pero no se pudo sacar al paciente de la lista de espera'); });
          }
          // Reprogramación guardada: ya no se vuelve a la lista de horas
          if (volverA === 'buscarHora') { setVolverA(null); setCitaReprogramar(null); }
        }}
        profesionales={profesionales}
        usuarioLogueado={usuarioLogueado}
        puedeVerAgendaCompleta={puedeVerAgendaCompleta}
        realtimeTrigger={realtimeTrigger}
      />
      <ModalEnvioPresupuesto cita={citaPresupuesto} onClose={() => setCitaPresupuesto(null)} />
      <ModalBloqueo abierto={modal === 'bloqueo'} onClose={cerrarModal} onGuardado={fetchCitasAgenda} fecha={selectedDate} profesionales={profesionales} usuarioLogueado={usuarioLogueado} />
      <ModalHuerfanas abierto={modal === 'huerfanas'} onClose={cerrarModal} onCambio={fetchCitasAgenda} filtroEspecialista={filtroEspecialista} profesionales={profesionales} usuarioLogueado={usuarioLogueado} puedeVerAgendaCompleta={puedeVerAgendaCompleta} />
      <ModalAnuladas abierto={modal === 'anuladas'} onClose={cerrarModal} citas={citasAnuladas} profesionales={profesionales} usuariosMap={usuariosMap} mostrarFecha={vistaAgenda === 'semana'} />
      <ModalCitasWeb abierto={modal === 'web'} onClose={cerrarModal} onCambio={fetchCitasAgenda} citas={citasOnlinePendientes} profesionales={profesionales} usuarioLogueado={usuarioLogueado} />
      <ModalRecordatorios abierto={modal === 'recordatorios' && puedeEnviarRecordatorios} onClose={cerrarModal} profesionales={profesionales} usuarioLogueado={usuarioLogueado} puedeVerAgendaCompleta={puedeVerAgendaCompleta} filtroEspecialista={filtroEspecialista} realtimeTrigger={realtimeTrigger} />
      <ModalResenas abierto={modal === 'resenas' && puedeEnviarRecordatorios} onClose={cerrarModal} profesionales={profesionales} usuarioLogueado={usuarioLogueado} puedeVerAgendaCompleta={puedeVerAgendaCompleta} filtroEspecialista={filtroEspecialista} />
      <ModalBuscarHora abierto={modal === 'buscarHora'} onClose={() => { cerrarModal(); setCitaReprogramar(null); }} onElegir={agendarEnHueco} profesionales={profesionales} usuarioLogueado={usuarioLogueado} puedeVerAgendaCompleta={puedeVerAgendaCompleta} especialistaInicial={filtroEspecialista} cita={citaReprogramar} onCalendario={reprogramarEnCalendario} />
      {citaEnlaceReagendar && <ModalEnlaceReagendar key={citaEnlaceReagendar.id} cita={citaEnlaceReagendar} onClose={() => setCitaEnlaceReagendar(null)} profesionales={profesionales} />}
      <ModalSinProximaHora abierto={modal === 'sinHora'} onClose={cerrarModal} citas={citasSinProximaHora} profesionales={profesionales} onAgendar={(c) => { setVolverA('sinHora'); agendarProximaHora(c); }} mostrarFecha={vistaAgenda === 'semana'} />
      <ModalInasistencias abierto={modal === 'inasistencias'} onClose={cerrarModal} profesionales={profesionales} usuarioLogueado={usuarioLogueado} filtroEspecialista={filtroEspecialista} onReagendar={reagendarInasistencia} />
      <ModalListaEspera abierto={modal === 'listaEspera' && puedeVerAgendaCompleta} onClose={cerrarModal} profesionales={profesionales} usuarioLogueado={usuarioLogueado} filtroEspecialista={filtroEspecialista} onAgendar={agendarDesdeListaEspera} onCambio={contarEspera} />
      <ModalHojaRuta abierto={modal === 'hojaRuta'} onClose={cerrarModal} fechaInicial={getLocalDateISO(selectedDate)} especialistaInicial={filtroEspecialista} profesionales={profesionales} usuarioLogueado={usuarioLogueado} puedeVerAgendaCompleta={puedeVerAgendaCompleta} />
    </div>
  );
}

function PantallaCarga() {
  return (
    <div className="h-full flex flex-col items-center justify-center bg-[#FBF8F2] relative overflow-hidden">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }} className="flex flex-col items-center z-10">
        <div className="w-20 h-20 bg-[#0A111F] rounded-3xl flex items-center justify-center mb-6 shadow-2xl relative">
          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 3, ease: 'linear' }} className="absolute inset-[-2px] rounded-3xl border border-transparent border-t-[#C9A24B] border-b-[#C9A24B]/30 opacity-70" />
          <svg width="32" height="36" viewBox="0 0 24 24" fill="none" stroke="#C9A24B" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20.5C12 20.5 15 19 16 16C17.3333 12 18 8 16 5C15 3 13 3 12 5C11 3 9 3 8 5C6 8 6.66667 12 8 16C9 19 12 20.5 12 20.5Z" /></svg>
        </div>
        <h2 className="text-xl font-black tracking-widest uppercase text-[#0A111F]">Cargando Agenda</h2>
        <p className="text-xs font-bold text-slate-400 mt-2">Sincronizando con la base de datos...</p>
        <div className="w-48 h-1 bg-slate-200 rounded-full mt-6 overflow-hidden">
          <motion.div initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ repeat: Infinity, duration: 1.5, ease: 'easeInOut' }} className="h-full bg-[var(--ui-accent)] rounded-full" />
        </div>
      </motion.div>
    </div>
  );
}
