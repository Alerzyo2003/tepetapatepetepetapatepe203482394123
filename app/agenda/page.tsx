'use client'
// Agenda Clínica: carga de datos, filtros, lista de citas y conexión con los modales.
// Cada modal vive en ./_components y maneja su propio estado.
import { Fragment, useState, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { CITA_CON_PACIENTE, COLUMNAS_PACIENTE } from '@/lib/pacientes-columnas'
import { marca } from '@/lib/saas/marca'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertTriangle, BellRing, Calendar as CalendarIcon, CalendarDays, CalendarPlus, CalendarX, ChevronLeft, ChevronRight, ClipboardList,
  ChevronDown, Globe, Hourglass, LayoutGrid, List, Loader2, Lock, MapPin, MoreHorizontal, Plus, Search, Star, Users, X,
} from 'lucide-react'

import { contarInasistencias, enviarWhatsAppInasistencia, obtenerContinuidad, obtenerFinanzasPacientes, obtenerInasistencias, registrarAuditoria } from './_components/data'
import { configControl, configReprogramar, enviarRecordatorioIndividual, guardarEstadoCita } from './_components/acciones'
import { useAgendaRealtime, useAvisoPacienteEspera, useReloj } from './_components/hooks'
import AvisoPacienteEspera from './_components/AvisoPacienteEspera'
import {
  abrirWhatsApp, calcularSinProximaHora, construirMensajeInasistencia, construirMensajeResena, duracionMinutos,
  esWebPendiente, ESTADOS_CITA, fechaISODeStr, getDiasLunesSabado, getLocalDateISO, getMinsFromDateStr, GOLD, horaDeStr, nombrePaciente,
  nombrePropio,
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

const ORDEN_LEYENDA = ['programada', 'confirmado_tel', 'en_espera', 'atendiendose', 'atendido', 'no_asiste'];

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
  const [masAbierto, setMasAbierto] = useState(false);
  // Lista a la que se vuelve después de agendar desde ella (para seguir con el siguiente paciente)
  const [volverA, setVolverA] = useState<null | 'sinHora' | 'inasistencias' | 'buscarHora' | 'listaEspera'>(null);
  // Cita que se está reprogramando: "Buscar hora" se abre en modo reprogramar (todas las horas del mismo doctor y duración)
  const [citaReprogramar, setCitaReprogramar] = useState<any>(null);
  const [citaEnlaceReagendar, setCitaEnlaceReagendar] = useState<any>(null);
  const [inasistenciasPorReagendar, setInasistenciasPorReagendar] = useState(0);
  const [enListaEspera, setEnListaEspera] = useState(0);
  // Box del día del doctor que se está viendo (sorteo diario de box)
  const { dia: boxDelDia } = useBoxDia(getLocalDateISO(selectedDate), { activo: !cargandoPagina && filtroEspecialista !== 'Todos', clave: realtimeTrigger, refrescoMs: 0 });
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

  const conteoFaltas = useRef({ filtro: '', t: 0 });
  // Contador del botón "No Asistieron": faltaron en los últimos 30 días y aún no tienen otra hora
  useEffect(() => {
    if (cargandoPagina || !puedeVerAgendaCompleta) return;
    // Revisa 30 días de citas: en los refrescos automáticos se cuenta como máximo cada 2 minutos (al cambiar de doctor, al tiro)
    const previo = conteoFaltas.current, espera = previo.filtro === filtroEspecialista ? Math.max(0, previo.t + 120_000 - Date.now()) : 0;
    const t = setTimeout(() => {
      const vez = conteoFaltas.current = { filtro: filtroEspecialista, t: Date.now() };
      obtenerInasistencias(30, filtroEspecialista !== 'Todos' ? filtroEspecialista : null)
        .then(f => { if (conteoFaltas.current === vez) setInasistenciasPorReagendar(f.filter(x => !x.siguiente).length); })
        .catch(e => { vez.t = 0; console.error('No se pudieron contar las inasistencias', e); });
    }, espera);
    return () => clearTimeout(t);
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
      const { data: paciente, error } = await supabase.from('pacientes').select(COLUMNAS_PACIENTE).eq('id', pacienteId).maybeSingle();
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
    let q = supabase.from('citas').select(CITA_CON_PACIENTE)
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

    let query = supabase.from('citas').select(CITA_CON_PACIENTE).gte('inicio', `${desde}T00:00:00`).lte('inicio', `${hasta}T23:59:59`);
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

  // Línea de "ahora": en el día de hoy marca dónde va la hora actual entre las citas (sin mover la vista)
  const minutoAhora = (() => { const d = new Date(ahoraMs); return d.getHours() * 60 + d.getMinutes(); })();
  const indiceAhora = esHoySeleccionado
    ? (() => { const i = citasFiltradas.findIndex(c => getMinsFromDateStr(c.inicio) > minutoAhora); return i === -1 ? citasFiltradas.length : i; })()
    : -1;
  const horaAhoraTexto = new Date(ahoraMs).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });

  // Reagendar arrastrando (vista semana): se abre el calendario con el nuevo día ya marcado y se confirma con Guardar
  const [citaArrastrada, setCitaArrastrada] = useState<any>(null);
  const [diaDestino, setDiaDestino] = useState<string | null>(null);
  const ESTADOS_SIN_ARRASTRE = ['atendido', 'cancelada', 'no_asiste', 'atendiendose'];
  const puedeArrastrar = (c: any) => !ESTADOS_SIN_ARRASTRE.includes(c.estado || 'programada');
  const soltarEnDia = (diaISO: string) => {
    const cita = citaArrastrada;
    setCitaArrastrada(null); setDiaDestino(null);
    if (!cita) return;
    if (cita.inicio.startsWith(diaISO)) return;
    if (diaISO < hoyISO) { toast.error('No se puede mover una cita a un día que ya pasó'); return; }
    const hora = horaDeStr(cita.inicio);
    const dur = duracionMinutos(cita) > 0 ? duracionMinutos(cita) : 30;
    abrirAgendar({ ...configReprogramar(cita), duracion: dur, semanaInicio: diaISO, diaSugerido: diaISO, horas: [{ fecha: diaISO, hora, duracion: dur }], validarHoras: true });
    toast.info(`Nueva hora propuesta: ${hora} hrs`, { description: 'Revisa el calendario y confirma con Guardar.' });
  };

  // El sobrecupo se calcula sobre TODAS las citas (no depende del buscador)
  const sobrecupoIds = useMemo(() => {
    const ids = new Set<string>();
    const validas = citasDia.filter(c => c.profesional_id && !esWebPendiente(c) && c.estado !== 'no_asiste'); // "No asistió" ya no ocupa la hora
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
      const { data: cita, error } = await supabase.from('citas').select(CITA_CON_PACIENTE).eq('id', e.cita_actual_id).maybeSingle();
      if (!error && cita && !['cancelada', 'no_asiste', 'atendido'].includes(cita.estado)) {
        entradaAgendando.current = e;
        setVolverA('listaEspera'); setModal(null);
        abrirAgendar({ ...configReprogramar(cita), profesionalId: doctorId, duracion: e.duracion || undefined, ...extra });
        return;
      }
    }
    const { data: paciente, error } = await supabase.from('pacientes').select(COLUMNAS_PACIENTE).eq('id', e.paciente_id).maybeSingle();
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

  const botonCabecera = "justify-center px-3 md:px-4 h-10 rounded-lg border text-sm font-semibold transition-colors flex items-center gap-2 bg-white whitespace-nowrap";
  const pendientesMas = puedeVerAgendaCompleta ? inasistenciasPorReagendar + citasSinProximaHora.length + enListaEspera : 0;
  const itemMas = (abrir: () => void, icono: ReactNode, texto: string, cuenta: number, colorCuenta: string) => (
    <button onClick={() => { setMasAbierto(false); abrir(); }} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-slate-700 font-semibold hover:bg-[#F4F6F9]">
      {icono} <span className="flex-1">{texto}</span>
      {cuenta > 0 && <span className={`text-white text-[11px] min-w-[1.4rem] h-5 px-1.5 flex items-center justify-center rounded-full font-bold ${colorCuenta}`}>{cuenta}</span>}
    </button>
  );

  return (
    <div className="min-h-full bg-[#F4F6F9] font-sans text-slate-800 pb-32 md:pb-24 text-left p-3 sm:p-6 md:p-8">

      {/* CABECERA: solo las tres acciones de todos los días; el resto va en "Más" */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#071B39]">
          Agenda <span className="font-bold" style={{ color: GOLD }}>Clínica</span>
        </h1>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Link prefetch={false} href="/diaria" className={`${botonCabecera} border-[#0596AF]/50 text-[#047C91] hover:bg-[#E6F6F9]`} title="Vista diaria: todos los doctores del día lado a lado">
            <CalendarDays size={15} /> <span className="hidden sm:inline">Vista diaria</span>
          </Link>
          {puedeVerFinanzas && (
            <button onClick={() => setModal('bloqueo')} className={`${botonCabecera} border-slate-200 text-slate-600 hover:bg-slate-50`}>
              <Lock size={15} /> <span className="hidden sm:inline">Bloquear</span>
            </button>
          )}

          {/* Citas web: siempre a la vista para no perder ninguna solicitud */}
          <button onClick={() => setModal('web')} title="Validar citas pedidas por la web" className={`relative ${botonCabecera} ${citasOnlinePendientes.length > 0 ? 'border-[#B01B48] !bg-[#B01B48] text-white hover:!bg-[#951640] shadow-md shadow-[#B01B48]/25' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            <Globe size={15} /> <span className="hidden sm:inline">Citas web</span>
            {citasOnlinePendientes.length > 0 && (
              <span className="min-w-[1.25rem] h-5 px-1 flex items-center justify-center rounded-full bg-white text-[#B01B48] text-[11px] font-bold animate-pulse">{citasOnlinePendientes.length}</span>
            )}
          </button>

          <div className="relative flex-1 sm:flex-none">
            <button onClick={() => setMasAbierto(v => !v)} aria-expanded={masAbierto} className={`relative w-full ${botonCabecera} border-slate-200 text-slate-600 hover:bg-slate-50 ${masAbierto ? 'bg-slate-50' : ''}`}>
              <MoreHorizontal size={15} /> <span className="hidden min-[400px]:inline sm:inline">Más</span> <ChevronDown size={13} className={`transition-transform ${masAbierto ? 'rotate-180' : ''}`} />
              {pendientesMas > 0 && (
                <span className={`absolute -top-2 -right-2 text-white text-[10px] min-w-[1.25rem] h-5 px-1 flex items-center justify-center rounded-full font-bold shadow-md bg-[#0596AF]`}>{pendientesMas}</span>
              )}
            </button>
            {masAbierto && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMasAbierto(false)} />
                <div className="fixed inset-x-4 top-[10.5rem] sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-72 max-h-[70vh] overflow-y-auto bg-white border border-[#E3E8EF] rounded-xl shadow-xl z-50 p-1.5 text-sm">
                  {itemMas(() => { setCitaReprogramar(null); setModal('buscarHora'); }, <Search size={16} className="text-[#0596AF]" />, 'Buscar hora libre', 0, '')}
                  <div className="my-1 border-t border-slate-100" />
                  <p className="px-3 pt-1.5 pb-1 text-xs font-semibold text-slate-400">Por revisar</p>
                  {puedeVerAgendaCompleta && itemMas(() => setModal('inasistencias'), <CalendarX size={16} className="text-[#B01B48]" />, 'No asistieron', inasistenciasPorReagendar, 'bg-[#B01B48]')}
                  {puedeVerAgendaCompleta && itemMas(() => setModal('sinHora'), <CalendarPlus size={16} className="text-[#B7790A]" />, 'Sin próxima hora', citasSinProximaHora.length, 'bg-[#FCB62C] !text-[#071B39]')}
                  {puedeVerAgendaCompleta && itemMas(() => setModal('listaEspera'), <Hourglass size={16} className="text-[#0596AF]" />, 'Lista de espera', enListaEspera, 'bg-[#0596AF]')}
                  {itemMas(() => setModal('huerfanas'), <AlertTriangle size={16} className="text-[#B7790A]" />, 'Citas huérfanas', 0, '')}
                  {puedeEnviarRecordatorios && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <p className="px-3 pt-1.5 pb-1 text-xs font-semibold text-slate-400">Mensajes a pacientes</p>
                      {itemMas(() => setModal('recordatorios'), <BellRing size={16} className="text-[#66932D]" />, 'Recordatorios', 0, '')}
                      {marca().resena && itemMas(() => setModal('resenas'), <Star size={16} className="text-[#FCB62C]" />, 'Pedir reseñas', 0, '')}
                    </>
                  )}
                  <div className="my-1 border-t border-slate-100" />
                  <p className="px-3 pt-1.5 pb-1 text-xs font-semibold text-slate-400">Ver</p>
                  {itemMas(() => setModal('hojaRuta'), <ClipboardList size={16} className="text-[#0596AF]" />, 'Hoja de ruta', 0, '')}
                </div>
              </>
            )}
          </div>

          <button onClick={() => abrirAgendar()} className="flex-1 sm:flex-none justify-center px-4 md:px-5 h-10 rounded-lg font-bold text-sm shadow-sm transition-colors flex items-center gap-2 text-[#071B39] bg-[#FCB62C] hover:bg-[#F2A817]">
            <Plus size={16} strokeWidth={3} /> Agendar
          </button>
        </div>
      </div>

      {/* FILTROS */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-start gap-2 md:gap-3 mb-3">
        <div className="bg-white border border-slate-200 rounded-full px-4 py-2 shadow-sm flex items-center gap-2 flex-1 min-w-0 md:flex-none md:w-auto">
          <Users size={16} className="text-[#0596AF] shrink-0" />
          <select className="text-base sm:text-sm font-semibold text-slate-700 bg-transparent outline-none cursor-pointer pr-4 w-full disabled:cursor-not-allowed disabled:opacity-80" value={filtroEspecialista} onChange={(e) => setFiltroEspecialista(e.target.value)} disabled={!puedeVerAgendaCompleta}>
            {puedeVerAgendaCompleta && <option value="Todos">Todos los especialistas</option>}
            {profesionales.filter(p => puedeVerAgendaCompleta || p.user_id === usuarioLogueado).map(p => <option key={p.user_id} value={p.user_id}>Dr. {nombrePropio(`${p.nombre} ${p.apellido}`)}</option>)}
          </select>
        </div>

        <div className="flex items-center justify-between bg-white rounded-full p-1 border border-slate-200 shadow-sm shrink-0">
          {([['dia', List, 'Día'], ['semana', LayoutGrid, 'Semana']] as const).map(([v, Icono, txt]) => (
            <button key={v} onClick={() => setVistaAgenda(v)} title={txt} className={`flex-1 justify-center px-3 md:px-5 py-1.5 rounded-full text-sm font-semibold transition-all flex items-center gap-2 ${vistaAgenda === v ? 'bg-[#0596AF] text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              <Icono size={15} /> <span className="hidden sm:inline">{txt}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="flex-1 flex items-center justify-between bg-white rounded-full px-2 md:px-4 py-0.5 md:py-1 border border-slate-200 shadow-sm">
            <button onClick={() => moverFecha(-1)} className="p-2 text-slate-400 hover:text-[#071B39] transition-colors" title={vistaAgenda === 'semana' ? 'Semana anterior' : 'Día anterior'}><ChevronLeft size={18} /></button>
            <div className="flex-1 relative flex items-center justify-center px-4 md:px-6 cursor-pointer" onClick={() => { try { dateInputRef.current?.showPicker(); } catch { dateInputRef.current?.focus(); } }}>
              <CalendarIcon size={16} className="mr-2 text-slate-400 shrink-0" />
              <span className="text-sm font-semibold text-slate-700 capitalize min-w-[120px] text-center">{etiquetaFecha}</span>
              <input ref={dateInputRef} type="date" className="sr-only" value={getLocalDateISO(selectedDate)} onChange={(e) => { if (e.target.value) { const [y, m, d] = e.target.value.split('-'); setSelectedDate(new Date(Number(y), Number(m) - 1, Number(d))); } }} />
            </div>
            <button onClick={() => moverFecha(1)} className="p-2 text-slate-400 hover:text-[#071B39] transition-colors" title={vistaAgenda === 'semana' ? 'Semana siguiente' : 'Día siguiente'}><ChevronRight size={18} /></button>
          </div>
          {!esHoySeleccionado && (
            <button onClick={() => setSelectedDate(new Date())} className="px-4 py-2 rounded-full bg-white border border-[#0596AF]/40 text-[#047C91] text-sm font-semibold shadow-sm hover:bg-[#0596AF]/10 transition-colors shrink-0">Hoy</button>
          )}
        </div>

        {vistaAgenda === 'dia' && filtroEspecialista !== 'Todos' && textoBox(boxDelDia, filtroEspecialista) && (
          <Link prefetch={false} href="/agenda/mapa" className={`w-full md:w-auto px-4 py-2 rounded-full text-sm font-semibold shadow-sm flex items-center justify-center gap-2 shrink-0 ${textoBox(boxDelDia, filtroEspecialista) === 'Sin box' ? 'bg-amber-50 border border-amber-200 text-amber-700' : 'bg-[#071B39] text-white'}`} title="Box asignado por el sorteo del día">
            <MapPin size={14} className="text-[#0596AF]" />
            {textoBox(boxDelDia, filtroEspecialista) === 'Sin box'
              ? 'Sin box asignado'
              : `${filtroEspecialista === usuarioLogueado ? (esHoySeleccionado ? 'Hoy estás en el ' : 'Estás en el ') : ''}${textoBox(boxDelDia, filtroEspecialista)}`}
          </Link>
        )}
      </div>

      {/* BUSCADOR + CONTADOR */}
      <div className="flex flex-row justify-between items-center gap-2 sm:gap-3 mb-3">
        <div className="relative flex-1 min-w-0 sm:max-w-lg">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input type="text" placeholder="Buscar por paciente o RUT..." className="w-full pl-12 pr-10 py-2.5 bg-white border border-slate-200 rounded-full text-base md:text-sm outline-none shadow-sm focus:border-[#0596AF] transition-all" value={busquedaAgenda} onChange={(e) => setBusquedaAgenda(e.target.value)} />
          {busquedaAgenda && (
            <button onClick={() => setBusquedaAgenda('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Limpiar búsqueda"><X size={16} /></button>
          )}
        </div>
        <div className="bg-white text-slate-700 px-3 sm:px-5 py-2.5 rounded-full border border-slate-200 shadow-sm flex items-center justify-center gap-2 shrink-0">
          <CalendarDays className="text-[#0596AF]" size={17} />
          <span className="font-semibold text-sm whitespace-nowrap">
            {citasFiltradas.length} <span className="hidden sm:inline">{vistaAgenda === 'dia' ? (esHoySeleccionado ? 'citas hoy' : 'citas del día') : 'citas en la semana'}</span><span className="sm:hidden">citas</span>
          </span>
          {citasAnuladas.length > 0 && (
            <>
              <span className="hidden sm:inline-block w-1 h-1 rounded-full bg-slate-300 mx-1"></span>
              <button onClick={() => setModal('anuladas')} className="font-semibold text-sm text-red-500 hover:text-red-700 transition-colors whitespace-nowrap">{citasAnuladas.length} <span className="hidden sm:inline">anuladas</span><span className="sm:hidden">anul.</span></button>
            </>
          )}
        </div>
      </div>

      {/* LEYENDA DE ESTADOS: cuántas citas hay en cada estado, con el mismo color de las tarjetas */}
      {citasFiltradas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-6">
          {ORDEN_LEYENDA.map((clave) => {
            const est = ESTADOS_CITA[clave];
            const n = citasFiltradas.filter(c => (c.estado || 'programada') === clave).length;
            return (
              <span key={clave} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold [&_svg]:w-3 [&_svg]:h-3 ${n > 0 ? `${est.bg} ${est.border} ${est.text}` : 'bg-white border-slate-200 text-slate-400'}`}>
                {est.icon} {est.label} <span className={n > 0 ? '' : 'font-semibold'}>{n}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* VISTA DÍA */}
      {vistaAgenda === 'dia' && (
        <div className="relative pb-20">

          {cambiandoFecha ? (
            <div className="flex flex-col gap-3" aria-busy="true" aria-label="Cargando citas">
              {[0, 1, 2, 3].map(k => (
                <div key={k} className="flex gap-3 p-2 rounded-2xl bg-white border border-[#E3E8EF] animate-pulse">
                  <div className="w-[76px] h-20 rounded-xl bg-slate-200 shrink-0" />
                  <div className="flex-1 flex flex-col justify-center gap-2.5 py-2">
                    <div className="h-4 w-2/5 rounded bg-slate-200" />
                    <div className="h-3 w-3/5 rounded bg-slate-100" />
                    <div className="h-3 w-1/4 rounded bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={selectedDate.toISOString() + filtroEspecialista} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }} className="flex flex-col gap-3">
                {citasFiltradas.length > 0 ? citasFiltradas.map((c, i) => (
                  <Fragment key={c.id}>
                  {i === indiceAhora && <LineaAhora hora={horaAhoraTexto} />}
                  <TarjetaCitaDia
                    cita={c}
                    index={i}
                    esSobrecupo={sobrecupoIds.has(c.id)}
                    ahoraMs={ahoraMs}
                    puedeVerFinanzas={puedeVerFinanzas}
                    acciones={acciones}
                    profesionales={profesionales}
                    usuariosMap={usuariosMap}
                  />
                  {i === citasFiltradas.length - 1 && indiceAhora === citasFiltradas.length && <LineaAhora hora={horaAhoraTexto} final />}
                  </Fragment>
                )) : (
                  <div className="flex flex-col items-center justify-center py-16 px-6 text-center rounded-2xl border-2 border-dashed border-slate-200 bg-white/60">
                    <div className="w-14 h-14 rounded-2xl bg-[#E6F6F9] flex items-center justify-center mb-3">
                      {busquedaAgenda ? <Search size={26} className="text-[#0596AF]" /> : <CalendarIcon size={26} className="text-[#0596AF]" />}
                    </div>
                    <h3 className="font-bold text-base text-[#071B39]">{busquedaAgenda ? 'Sin resultados' : 'No hay citas este día'}</h3>
                    <p className="mt-1 text-sm text-slate-500 max-w-xs">{busquedaAgenda ? 'Ningún paciente coincide con la búsqueda.' : 'La agenda está libre. Puedes agendar una cita ahora.'}</p>
                    {busquedaAgenda ? (
                      <button onClick={() => setBusquedaAgenda('')} className="mt-4 px-4 h-10 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:border-[#0596AF]">Limpiar búsqueda</button>
                    ) : (
                      <button onClick={() => abrirAgendar({ semanaInicio: getLocalDateISO(selectedDate), diaSugerido: getLocalDateISO(selectedDate) })} className="mt-4 px-4 h-10 rounded-lg font-bold text-sm flex items-center gap-2 text-[#071B39] bg-[#FCB62C] hover:bg-[#F2A817]">
                        <Plus size={16} strokeWidth={3} /> Agendar cita
                      </button>
                    )}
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
              <motion.div
                key={diaISO}
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: diaIndex * 0.05 }}
                onDragOver={(e) => { if (!citaArrastrada) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (diaDestino !== diaISO) setDiaDestino(diaISO); }}
                onDrop={(e) => { e.preventDefault(); soltarEnDia(diaISO); }}
                className={`flex flex-col gap-3 md:gap-2 rounded-xl transition-colors ${citaArrastrada && diaDestino === diaISO && !citaArrastrada.inicio.startsWith(diaISO) ? 'bg-[#E6F6F9] ring-2 ring-[#0596AF]' : ''}`}
              >
                <button
                  onClick={() => { setSelectedDate(new Date(dia)); setVistaAgenda('dia'); }}
                  title="Ver este día"
                  className={`rounded-xl p-3 md:p-2.5 text-center sticky top-24 md:top-28 z-10 border shadow-sm transition-colors ${esHoyCol ? 'bg-[#0596AF] border-[#04869D]' : 'bg-white border-slate-200 hover:border-[#0596AF]'}`}
                >
                  <p className={`text-[10px] md:text-[9px] font-bold uppercase ${esHoyCol ? 'text-white/80' : 'text-slate-500'}`}>{dia.toLocaleDateString('es-CL', { weekday: 'long' })}</p>
                  <p className={`text-lg md:text-base font-bold ${esHoyCol ? 'text-white' : 'text-[#071B39]'}`}>{dia.getDate()}</p>
                  <p className={`text-[9px] font-bold ${esHoyCol ? 'text-white/80' : 'text-slate-400'}`}>{citasEsteDia.length} cita{citasEsteDia.length === 1 ? '' : 's'}</p>
                </button>
                <div className="flex flex-col gap-3 md:gap-2.5">
                  {citasEsteDia.length > 0 ? citasEsteDia.map((c, i) => (
                    <div
                      key={c.id}
                      draggable={puedeArrastrar(c)}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(c.id)); setCitaArrastrada(c); }}
                      onDragEnd={() => { setCitaArrastrada(null); setDiaDestino(null); }}
                      title={puedeArrastrar(c) ? 'Arrastra a otro día para reagendar' : undefined}
                      className={`${puedeArrastrar(c) ? 'cursor-grab active:cursor-grabbing' : ''} ${citaArrastrada?.id === c.id ? 'opacity-50' : ''}`}
                    >
                    <TarjetaCitaSemana
                      cita={c}
                      delay={diaIndex * 0.05 + Math.min(i, 8) * 0.05}
                      esSobrecupo={sobrecupoIds.has(c.id)}
                      ahoraMs={ahoraMs}
                      puedeVerFinanzas={puedeVerFinanzas}
                      acciones={acciones}
                    />
                    </div>
                  )) : (
                    <div className={`h-24 md:h-20 flex items-center justify-center border-2 border-dashed rounded-xl ${citaArrastrada ? 'border-[#0596AF]/50 opacity-100' : 'border-slate-200 opacity-40'}`}>
                      <span className="text-[10px] md:text-[9px] font-bold text-slate-400 tracking-wide">{citaArrastrada ? 'Suelta aquí' : 'Sin citas'}</span>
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

function LineaAhora({ hora, final }: { hora: string; final?: boolean }) {
  return (
    <div id="linea-ahora" className={`scroll-mt-32 flex items-center gap-2 ${final ? 'mt-1' : '-my-0.5'}`} aria-label={`Hora actual ${hora}`}>
      <span className="w-2.5 h-2.5 rounded-full bg-[#B01B48] ring-4 ring-[#B01B48]/15 shrink-0" />
      <span className="text-[11px] font-extrabold text-[#B01B48] whitespace-nowrap">Ahora · {hora}</span>
      <span className="flex-1 h-[2px] bg-[#B01B48]/70 rounded-full" />
    </div>
  );
}

function PantallaCarga() {
  return (
    <div className="h-full flex flex-col items-center justify-center bg-[#F4F6F9] relative overflow-hidden">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }} className="flex flex-col items-center z-10">
        <div className="w-20 h-20 bg-[#071B39] rounded-3xl flex items-center justify-center mb-6 shadow-2xl relative">
          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 3, ease: 'linear' }} className="absolute inset-[-2px] rounded-3xl border border-transparent border-t-[#0596AF] border-b-[#0596AF]/30 opacity-70" />
          <svg width="32" height="36" viewBox="0 0 24 24" fill="none" stroke="#0596AF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20.5C12 20.5 15 19 16 16C17.3333 12 18 8 16 5C15 3 13 3 12 5C11 3 9 3 8 5C6 8 6.66667 12 8 16C9 19 12 20.5 12 20.5Z" /></svg>
        </div>
        <h2 className="text-xl font-bold tracking-tight text-[#071B39]">Cargando agenda</h2>
        <p className="text-xs font-bold text-slate-400 mt-2">Sincronizando con la base de datos...</p>
        <div className="w-48 h-1 bg-slate-200 rounded-full mt-6 overflow-hidden">
          <motion.div initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ repeat: Infinity, duration: 1.5, ease: 'easeInOut' }} className="h-full bg-[#0596AF] rounded-full" />
        </div>
      </motion.div>
    </div>
  );
}
