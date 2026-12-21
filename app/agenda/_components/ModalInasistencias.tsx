'use client'
// Pacientes que no asistieron: los que aún no tienen otra hora (para reagendar) y los que ya la tienen.
// Así no hay que revisar la ficha de cada paciente para saber si ya se reagendó.
// El WhatsApp puede llevar, como alternativa a responder, el enlace para que el paciente elija su nueva hora solo.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { CalendarCheck2, CalendarPlus, CalendarSync, CalendarX, CheckCircle2, ChevronRight, Loader2, Mail, MessageCircle, Phone, RefreshCcw, Send, SkipForward, User, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cargarReagendamiento } from '@/lib/reagendamientoEnlaces'
import ModalShell from './ModalShell'
import { enviarEnlaceInasistenciaPorCorreo } from '@/app/correo/actions'
import { enviarWhatsAppInasistencia, generarEnlaceReagendar, guardarIncluirEnlaceInasistencia, leerIncluirEnlaceInasistencia, obtenerInasistencias } from './data'
import {
  buscarDoctor, fechaISODeStr, fechaLarga, formatNombreDoctor, getLocalDateISO, horaDeStr, horaLocalAhoraISO, nombrePaciente,
} from './utils'
import type { Inasistencia, Profesional } from './types'

const PERIODOS = [7, 30, 60];
const DIAS_SIN_REPETIR_WHATSAPP = 5; // igual que "WhatsApp enviado" en el Panel de Seguimiento
const TEXTO_CONTACTO: Record<string, string> = {
  whatsapp: 'WhatsApp enviado', correo: 'Correo enviado', agendo: 'Agendó hora', lo_pensara: 'Lo va a pensar', no_contesta: 'No contesta',
  no_interesado: 'No le interesa', telefono_malo: 'Teléfono malo',
};

interface Props {
  abierto: boolean;
  onClose: () => void;
  profesionales: Profesional[];
  usuarioLogueado: string | null;
  filtroEspecialista: string;       // 'Todos' o el user_id del doctor
  onReagendar: (cita: any) => void;
}

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tieneCorreo = (f: Inasistencia) => EMAIL_VALIDO.test(String(f.cita.pacientes?.email || '').trim());
// Ya se le mandó correo hace poco (no repetir en el envío masivo)
const correoReciente = (f: Inasistencia) => f.contacto?.resultado === 'correo' && Date.now() - new Date(f.contacto.created_at).getTime() < DIAS_SIN_REPETIR_WHATSAPP * 86400000;

// Ya se le mandó WhatsApp hace poco: no entra en la fila de "Siguiente" (igual se puede mandar desde su tarjeta)
const whatsappReciente = (f: Inasistencia) => f.contacto?.resultado === 'whatsapp' && Date.now() - new Date(f.contacto.created_at).getTime() < DIAS_SIN_REPETIR_WHATSAPP * 86400000;

const fechaCorta = (s: string) => fechaLarga(fechaISODeStr(s), { weekday: 'short', day: 'numeric', month: 'short' });

export default function ModalInasistencias({ abierto, onClose, profesionales, usuarioLogueado, filtroEspecialista, onReagendar }: Props) {
  const [dias, setDias] = useState(30);
  const [pestana, setPestana] = useState<'pendientes' | 'reagendados'>('pendientes');
  const [filas, setFilas] = useState<Inasistencia[]>([]);
  const [cargando, setCargando] = useState(false);
  const [incluirEnlace, setIncluirEnlace] = useState(true);
  const [generando, setGenerando] = useState<string | null>(null); // cita a la que se le está creando el enlace
  const req = useRef(0);
  // Contador: cuántos se reagendaron solos con el enlace en el mismo período
  const [porEnlace, setPorEnlace] = useState<{ reagendaron: number; conEnlace: number } | null>(null);
  const reqEnlace = useRef(0);
  const [enviandoCorreo, setEnviandoCorreo] = useState<string | null>(null); // cita a la que se le está mandando el correo
  const [masivo, setMasivo] = useState<{ hechos: number; total: number } | null>(null);
  const [filtroCorreo, setFiltroCorreo] = useState<'todos' | 'sin_correo' | 'sin_respuesta'>('todos');
  // Envío uno a uno: el WhatsApp abierto que falta confirmar, y lo que ya se marcó en esta ventana
  const [enCurso, setEnCurso] = useState<{ id: string; conEnlace: boolean } | null>(null);
  const [marcados, setMarcados] = useState<Record<string, 'enviado' | 'no_enviado' | 'saltado'>>({});
  const listaRef = useRef<HTMLDivElement>(null);

  // La misma preferencia vale para todos los WhatsApp de inasistencia (tarjeta de la cita, Vista Diaria, etc.)
  useEffect(() => { setIncluirEnlace(leerIncluirEnlaceInasistencia()); }, []);
  const cambiarIncluirEnlace = (v: boolean) => { setIncluirEnlace(v); guardarIncluirEnlaceInasistencia(v); };

  useEffect(() => {
    if (!abierto) return;
    const n = ++req.current;
    setCargando(true);
    setEnCurso(null);
    setMarcados({});
    obtenerInasistencias(dias, filtroEspecialista !== 'Todos' ? filtroEspecialista : null)
      .then(r => { if (n === req.current) setFilas(r); })
      .catch(e => { console.error(e); if (n === req.current) toast.error('No se pudieron cargar las inasistencias'); })
      .finally(() => { if (n === req.current) setCargando(false); });
  }, [abierto, dias, filtroEspecialista]);

  useEffect(() => {
    if (!abierto) return;
    const n = ++reqEnlace.current;
    const desde = new Date(Date.now() - dias * 86400000).toISOString();
    const hasta = new Date(Date.now() + 60000).toISOString();
    cargarReagendamiento(desde, hasta, filtroEspecialista !== 'Todos' ? filtroEspecialista : null)
      .then(r => { if (n === reqEnlace.current) setPorEnlace({ reagendaron: r.reagendaron, conEnlace: r.pacientesConEnlace }); })
      .catch(e => { console.error('Contador de reagendamiento por enlace', e); if (n === reqEnlace.current) setPorEnlace(null); });
  }, [abierto, dias, filtroEspecialista]);

  const pendientes = filas.filter(f => !f.siguiente);
  const reagendados = filas.filter(f => f.siguiente);
  // Estado del correo con enlace: enviado (y no reagendó), falló, o el paciente no tiene correo
  const estadoCorreo = (f: Inasistencia) => f.correo?.estado === 'enviado' ? 'enviado' : f.correo?.estado === 'error' ? 'fallo' : !tieneCorreo(f) ? 'sin_correo' : 'no_enviado';
  const sinCorreoOFallo = pendientes.filter(f => ['fallo', 'sin_correo'].includes(estadoCorreo(f)));
  const sinRespuesta = pendientes.filter(f => estadoCorreo(f) === 'enviado');
  const lista = pestana === 'reagendados' ? reagendados
    : filtroCorreo === 'sin_correo' ? sinCorreoOFallo
    : filtroCorreo === 'sin_respuesta' ? sinRespuesta
    : pendientes;

  // Fila del "Siguiente": los por reagendar de la lista que se ve, con teléfono, sin WhatsApp reciente y sin marcar aún
  const porEnviar = pestana === 'pendientes'
    ? lista.filter(f => !!f.cita.pacientes?.telefono && !whatsappReciente(f) && !marcados[f.cita.id])
    : [];
  const siguiente = !enCurso ? porEnviar[0] : undefined;
  const filaEnCurso = enCurso ? filas.find(f => f.cita.id === enCurso.id) : undefined;
  const cuentaMarcados = Object.values(marcados);
  const enviadosAhora = cuentaMarcados.filter(v => v === 'enviado').length;
  const noEnviadosAhora = cuentaMarcados.filter(v => v === 'no_enviado').length;

  // Mantiene a la vista la tarjeta del paciente que va
  const idVisible = enCurso?.id || siguiente?.cita.id;
  useEffect(() => {
    if (!idVisible) return;
    listaRef.current?.querySelector(`[data-cita="${idVisible}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [idVisible]);

  // WhatsApp: se abre con el mensaje listo y, en la misma ventana, recepción marca si salió o no.
  // Solo si salió queda en el historial de contactos.
  // Con "Incluir enlace" se crea un enlace nuevo para esa cita (el anterior, si había, deja de funcionar).
  const enviarWhatsApp = async (f: Inasistencia) => {
    const c = f.cita;
    if (enCurso || generando) return;
    setGenerando(c.id);
    const r = await enviarWhatsAppInasistencia(c, profesionales, incluirEnlace);
    setGenerando(null);
    if (!r.enviado) { setMarcados(m => ({ ...m, [c.id]: 'no_enviado' })); return; }
    setEnCurso({ id: c.id, conEnlace: r.conEnlace });
  };

  // Paso 2: ¿salió el mensaje?
  const marcarWhatsApp = (f: Inasistencia, salio: boolean) => {
    const conEnlace = enCurso && enCurso.id === f.cita.id ? enCurso.conEnlace : false;
    setEnCurso(null);
    setMarcados(m => ({ ...m, [f.cita.id]: salio ? 'enviado' : 'no_enviado' }));
    if (salio) registrarWhatsApp(f, conEnlace);
  };

  const saltar = (f: Inasistencia) => setMarcados(m => ({ ...m, [f.cita.id]: 'saltado' }));

  async function registrarWhatsApp(f: Inasistencia, conEnlace = false) {
    const ahora = new Date().toISOString();
    setFilas(prev => prev.map(x => (x.cita.id === f.cita.id ? { ...x, contacto: { resultado: 'whatsapp', created_at: ahora } } : x)));
    const volver = new Date(); volver.setDate(volver.getDate() + DIAS_SIN_REPETIR_WHATSAPP);
    const { error } = await supabase.from('seguimiento_contactos').insert([{
      paciente_id: f.cita.paciente_id, lista: 'no_asistio', resultado: 'whatsapp',
      volver_a_contactar: getLocalDateISO(volver), usuario_id: usuarioLogueado,
      nota: conEnlace ? 'Con enlace para reagendar' : null,
    }]);
    if (error) {
      console.error('No se pudo guardar el contacto en el historial', error);
      toast.warning('El WhatsApp se envió, pero no quedó en el historial', { description: 'Puede que tu usuario no tenga permiso para el historial de contactos.' });
    }
  }

  // Correo con el enlace para que el paciente elija su nueva hora (se crea un enlace nuevo; el anterior deja de funcionar)
  async function mandarCorreo(f: Inasistencia, silencioso = false): Promise<boolean> {
    const c = f.cita;
    setEnviandoCorreo(c.id);
    try {
      const enlace = await generarEnlaceReagendar(c.id);
      if (!enlace.ok) { if (!silencioso) toast.error('No se pudo crear el enlace para reagendar'); return false; }
      const r = await enviarEnlaceInasistenciaPorCorreo(c.id, enlace.token);
      if (!r.enviado) {
        if (!silencioso) toast.error(
          r.motivo === 'sin_email' ? 'El paciente no tiene un correo válido' :
          r.motivo === 'no_configurado' ? 'El correo no está configurado' :
          r.motivo === 'modo_prueba' ? 'Correo en modo prueba: ese destinatario no está permitido' :
          `No se pudo enviar el correo${(r as any).error ? `: ${(r as any).error}` : ''}`);
        return false;
      }
      // El historial de contactos lo guarda el servidor
      const ahora = new Date().toISOString();
      setFilas(prev => prev.map(x => (x.cita.id === c.id ? { ...x, contacto: { resultado: 'correo', created_at: ahora }, correo: { estado: 'enviado', creado_en: ahora } } : x)));
      if (!silencioso) toast.success(`Correo enviado a ${(r as any).para}`);
      return true;
    } catch (e) {
      console.error(e);
      if (!silencioso) toast.error('No se pudo enviar el correo');
      return false;
    } finally {
      setEnviandoCorreo(null);
    }
  }

  const paraCorreoMasivo = pendientes.filter(f => tieneCorreo(f) && !correoReciente(f));
  async function mandarCorreoATodos() {
    const lista = paraCorreoMasivo;
    if (lista.length === 0 || masivo) return;
    if (!confirm(`Se enviará el enlace para reagendar por correo a ${lista.length} paciente${lista.length === 1 ? '' : 's'}.\n\nSi alguno ya tenía un enlace por WhatsApp, ese deja de funcionar y vale el del correo.\n\n¿Continuar?`)) return;
    let ok = 0;
    setMasivo({ hechos: 0, total: lista.length });
    for (let i = 0; i < lista.length; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, 3000)); // de a poco, para no saturar la casilla
      if (await mandarCorreo(lista[i], true)) ok++;
      setMasivo({ hechos: i + 1, total: lista.length });
    }
    setMasivo(null);
    if (ok === lista.length) toast.success(`Se enviaron ${ok} correos con el enlace para reagendar`);
    else toast.warning(`Se enviaron ${ok} de ${lista.length} correos`, { description: 'Los que fallaron siguen en la lista; puedes reintentar con el botón de correo de cada uno.' });
  }

  const fila = (f: Inasistencia) => {
    const c = f.cita;
    const doctor = buscarDoctor(profesionales, c.profesional_id);
    const s = f.siguiente;
    const docSig = s ? buscarDoctor(profesionales, s.profesional_id) : null;
    const futura = !!s && s.inicio > horaLocalAhoraISO().slice(0, 19);
    const esEnCurso = enCurso?.id === c.id;
    const esSiguiente = siguiente?.cita.id === c.id;
    const marca = marcados[c.id];
    const borde = esEnCurso ? 'border-violet-400 ring-2 ring-violet-100'
      : esSiguiente ? 'border-amber-400 ring-2 ring-amber-100'
      : marca === 'no_enviado' ? 'border-rose-200'
      : 'border-slate-200';
    return (
      <div key={c.id} data-cita={c.id} className={`bg-white p-4 md:p-5 rounded-2xl border shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all ${borde} ${marca === 'enviado' || marca === 'saltado' ? 'opacity-60' : ''}`}>
        <div className="flex items-center gap-4 min-w-0">
          <div className={`w-16 h-12 rounded-xl flex flex-col items-center justify-center font-black shrink-0 border text-sm leading-tight ${s ? 'bg-slate-50 text-slate-500 border-slate-200' : 'bg-rose-50 text-rose-600 border-rose-100'}`}>
            <span className="text-[9px] uppercase">{fechaCorta(c.inicio)}</span>
            {horaDeStr(c.inicio)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-black text-sm text-slate-800 uppercase leading-none">{nombrePaciente(c.pacientes)}</h4>
              {f.veces > 1 && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">Faltó {f.veces} veces</span>}
              {esEnCurso && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">Abierto en WhatsApp</span>}
              {!esEnCurso && esSiguiente && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Siguiente</span>}
              {marca === 'enviado' && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">WhatsApp enviado</span>}
              {marca === 'no_enviado' && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">No se envió</span>}
              {marca === 'saltado' && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">Saltado</span>}
            </div>
            <p className="text-[11px] font-bold text-slate-500 mt-1.5">
              Faltó a: {c.motivo || 'Cita'} · Dr(a). {formatNombreDoctor(doctor?.nombre, doctor?.apellido)}
            </p>
            {s ? (
              <p className="text-[11px] font-bold text-emerald-700 mt-1 flex items-center gap-1">
                <CalendarCheck2 size={13} />
                {futura
                  ? <>Nueva hora: {fechaCorta(s.inicio)} {horaDeStr(s.inicio)} · Dr(a). {formatNombreDoctor(docSig?.nombre, docSig?.apellido)}</>
                  : <>{s.estado === 'atendido' ? 'Vino' : 'Tuvo hora'} el {fechaCorta(s.inicio)} {horaDeStr(s.inicio)}</>}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                {c.pacientes?.telefono ? <span>Tel: {c.pacientes.telefono}</span> : <span className="text-rose-500">Sin teléfono</span>}
                {estadoCorreo(f) === 'enviado' && (
                  <span className="normal-case tracking-normal text-[11px] text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <Mail size={11} /> Correo con enlace el {new Date(f.correo!.creado_en).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} · no ha reagendado
                  </span>
                )}
                {estadoCorreo(f) === 'fallo' && (
                  <span className="normal-case tracking-normal text-[11px] text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">No se pudo enviar el correo</span>
                )}
                {estadoCorreo(f) === 'sin_correo' && (
                  <span className="normal-case tracking-normal text-[11px] text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">Sin correo</span>
                )}
                {f.contacto && f.contacto.resultado !== 'correo' && (
                  <span className="normal-case tracking-normal text-[11px] text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                    {TEXTO_CONTACTO[f.contacto.resultado] || f.contacto.resultado} el {new Date(f.contacto.created_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        {esEnCurso ? (
          <div className="flex gap-2 w-full sm:w-auto shrink-0">
            <button onClick={() => marcarWhatsApp(f, false)} className="flex-1 sm:flex-none px-3 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5"><X size={15} /> No se envió</button>
            <button onClick={() => marcarWhatsApp(f, true)} className="flex-1 sm:flex-none px-3 py-2.5 rounded-xl bg-emerald-500 text-white hover:bg-emerald-600 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 shadow-sm"><CheckCircle2 size={15} /> Sí, se envió</button>
          </div>
        ) : (
        <div className="flex gap-2 w-full sm:w-auto shrink-0">
          {!s && (
            <button onClick={() => onReagendar(c)} className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#C9A24B] text-[#0A111F] hover:bg-[#B38D3A] text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 shadow-sm">
              <CalendarPlus size={15} /> Reagendar
            </button>
          )}
          {!s && c.pacientes?.telefono && (
            <button onClick={() => enviarWhatsApp(f)} disabled={!!generando || !!enCurso} className={`p-3 sm:p-2.5 rounded-xl border transition-colors flex justify-center items-center disabled:opacity-50 disabled:cursor-not-allowed ${esSiguiente ? 'bg-emerald-500 text-white border-emerald-500 hover:bg-emerald-600' : 'bg-slate-50 text-slate-600 hover:text-emerald-600 border-slate-200'}`} title={enCurso ? 'Primero marca si se envió el WhatsApp abierto' : marca === 'no_enviado' ? 'Reintentar WhatsApp' : incluirEnlace ? 'WhatsApp para reagendar (con enlace)' : 'WhatsApp para reagendar'}>
              {generando === c.id ? <Loader2 size={17} className="animate-spin" /> : marca === 'no_enviado' ? <RefreshCcw size={17} /> : <MessageCircle size={17} />}
            </button>
          )}
          {!s && tieneCorreo(f) && (
            <button onClick={() => mandarCorreo(f)} disabled={enviandoCorreo === c.id || !!masivo} className="p-3 sm:p-2.5 bg-slate-50 text-slate-600 hover:text-sky-600 rounded-xl border border-slate-200 transition-colors flex justify-center items-center disabled:opacity-50" title={`Enviar enlace para reagendar por correo (${c.pacientes?.email})`}>
              {enviandoCorreo === c.id ? <Loader2 size={17} className="animate-spin" /> : <Mail size={17} />}
            </button>
          )}
          {!s && c.pacientes?.telefono && (
            <a href={`tel:${String(c.pacientes.telefono).replace(/[^\d+]/g, '')}`} className="p-3 sm:p-2.5 bg-slate-50 text-slate-600 hover:text-emerald-600 rounded-xl border border-slate-200 transition-colors flex justify-center items-center" title="Llamar">
              <Phone size={17} />
            </a>
          )}
          <Link prefetch={false} href={`/pacientes/${c.paciente_id}`} onClick={onClose} className="p-3 sm:p-2.5 bg-slate-50 text-slate-600 hover:text-blue-500 rounded-xl border border-slate-200 transition-colors flex justify-center items-center" title="Ver ficha del paciente">
            <User size={17} />
          </Link>
        </div>
        )}
      </div>
    );
  };

  const chip = (activo: boolean) => `px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-colors ${activo ? 'bg-[#0A111F] text-white border-[#0A111F]' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'}`;

  return (
    <ModalShell
      abierto={abierto}
      onClose={onClose}
      posicion="arriba"
      icono={<CalendarX className="text-rose-300" size={24} />}
      colorIcono={{ bg: 'rgba(244,63,94,0.15)', border: 'rgba(244,63,94,0.6)' }}
      colorSubtitulo="#fda4af"
      titulo="No asistieron"
      subtitulo={filtroEspecialista !== 'Todos' ? `Dr. ${buscarDoctor(profesionales, filtroEspecialista)?.apellido || ''}` : 'Todos los especialistas'}
    >
      <div className="px-6 md:px-8 pt-5 pb-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setPestana('pendientes')} className={chip(pestana === 'pendientes')}>Por reagendar · {pendientes.length}</button>
          <button type="button" onClick={() => setPestana('reagendados')} className={chip(pestana === 'reagendados')}>Ya tienen hora · {reagendados.length}</button>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Últimos</span>
          {PERIODOS.map(d => (
            <button key={d} type="button" onClick={() => setDias(d)} className={chip(dias === d)}>{d} días</button>
          ))}
        </div>
      </div>
      {porEnlace && (
        <div className="px-6 md:px-8 py-3 border-b border-slate-100 bg-emerald-50/70 flex items-center gap-3">
          <div className="shrink-0 min-w-[44px] h-11 px-2 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-lg font-black tabular-nums">{porEnlace.reagendaron}</div>
          <p className="text-xs font-bold text-slate-700 leading-snug">
            {porEnlace.reagendaron === 1 ? 'paciente se reagendó solo' : 'pacientes se reagendaron solos'} con el enlace en los últimos {dias} días
            <span className="block text-[10px] font-semibold text-slate-500">
              {porEnlace.conEnlace
                ? `Se les mandó el enlace a ${porEnlace.conEnlace} paciente${porEnlace.conEnlace === 1 ? '' : 's'} en ese período.`
                : 'No se ha mandado ningún enlace en ese período.'}
            </span>
          </p>
        </div>
      )}
      {pestana === 'pendientes' && !cargando && pendientes.length > 0 && (
        <div className="px-6 md:px-8 py-2.5 border-b border-slate-100 bg-white flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mr-1">Correo</span>
          <button type="button" onClick={() => setFiltroCorreo('todos')} className={chip(filtroCorreo === 'todos')}>Todos · {pendientes.length}</button>
          <button type="button" onClick={() => setFiltroCorreo('sin_correo')} className={chip(filtroCorreo === 'sin_correo')}>Sin correo o falló · {sinCorreoOFallo.length}</button>
          <button type="button" onClick={() => setFiltroCorreo('sin_respuesta')} className={chip(filtroCorreo === 'sin_respuesta')}>Correo enviado, no reagendó · {sinRespuesta.length}</button>
        </div>
      )}
      {pestana === 'pendientes' && !cargando && pendientes.some(tieneCorreo) && (
        <div className="px-6 md:px-8 py-3 border-b border-slate-100 bg-sky-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="flex items-center gap-3 text-xs font-bold text-slate-700">
            <Mail size={16} className="text-sky-600 shrink-0" />
            <span>
              {pendientes.filter(tieneCorreo).length} de {pendientes.length} tienen correo
              <span className="block text-[10px] font-semibold text-slate-500">
                {masivo ? `Enviando ${masivo.hechos} de ${masivo.total}… no cierres esta ventana.` : 'El correo lleva el enlace para que elijan su nueva hora (7 días, una sola vez).'}
              </span>
            </span>
          </span>
          <button type="button" onClick={mandarCorreoATodos} disabled={!!masivo || paraCorreoMasivo.length === 0}
            className="shrink-0 px-4 py-2.5 rounded-xl bg-sky-600 text-white hover:bg-sky-700 text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50">
            {masivo ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
            {masivo ? `${masivo.hechos}/${masivo.total}` : paraCorreoMasivo.length ? `Enviar a ${paraCorreoMasivo.length} por correo` : 'Ya se les envió'}
          </button>
        </div>
      )}
      {pestana === 'pendientes' && (
        <label className="px-6 md:px-8 py-3 border-b border-slate-100 bg-violet-50/60 flex items-center gap-3 cursor-pointer select-none">
          <input type="checkbox" checked={incluirEnlace} onChange={e => cambiarIncluirEnlace(e.target.checked)} className="w-4 h-4 accent-violet-600" />
          <CalendarSync size={16} className="text-violet-600 shrink-0" />
          <span className="text-xs font-bold text-slate-700">
            Incluir en el WhatsApp el enlace para que el paciente elija su nueva hora
            <span className="block text-[10px] font-semibold text-slate-500">Va como opción al final del mensaje. Dura 7 días y sirve una sola vez.</span>
          </span>
        </label>
      )}
      <div ref={listaRef} className="flex-1 p-6 md:p-8 overflow-y-auto bg-slate-50/50 custom-scrollbar space-y-3">
        {cargando ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3">
            <Loader2 className="animate-spin text-[#C9A24B]" size={28} />
            <p className="text-[11px] font-black uppercase tracking-widest">Revisando inasistencias...</p>
          </div>
        ) : lista.length === 0 ? (
          <p className="text-center text-sm font-bold text-slate-400 py-10">
            {pestana === 'pendientes' ? `Todos los que faltaron en los últimos ${dias} días ya tienen otra hora. 🎉` : 'Nadie se ha reagendado todavía en este período.'}
          </p>
        ) : lista.map(fila)}
      </div>
      {pestana === 'pendientes' && !cargando && pendientes.length > 0 && (
        <div className="px-6 md:px-8 py-4 border-t border-slate-100 bg-white shrink-0">
          {filaEnCurso ? (
            <div className="rounded-2xl border-2 border-violet-200 bg-violet-50 p-3 md:p-4">
              <p className="text-center text-xs font-black uppercase tracking-widest text-violet-800 mb-3">¿Se envió el WhatsApp a {nombrePaciente(filaEnCurso.cita.pacientes)}?</p>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => marcarWhatsApp(filaEnCurso, false)} className="py-3.5 rounded-xl border border-rose-200 bg-white text-rose-600 font-black text-[11px] uppercase tracking-widest hover:bg-rose-50 flex items-center justify-center gap-2"><X size={16} /> No se envió</button>
                <button onClick={() => marcarWhatsApp(filaEnCurso, true)} className="py-3.5 rounded-xl bg-emerald-500 text-white font-black text-[11px] uppercase tracking-widest hover:bg-emerald-600 shadow-md flex items-center justify-center gap-2"><CheckCircle2 size={16} /> Sí, se envió</button>
              </div>
            </div>
          ) : siguiente ? (
            <div className="flex gap-2">
              <button onClick={() => enviarWhatsApp(siguiente)} disabled={!!generando}
                className="flex-1 min-w-0 py-3.5 md:py-4 px-3 bg-emerald-500 text-white rounded-2xl font-black text-[11px] md:text-xs uppercase tracking-widest shadow-md hover:bg-emerald-600 transition-all flex items-center justify-center gap-2 disabled:opacity-60">
                {generando ? <Loader2 size={16} className="animate-spin shrink-0" /> : <Send size={16} className="shrink-0" />}
                <span className="truncate">Siguiente: {nombrePaciente(siguiente.cita.pacientes)}</span>
                <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/20 text-[10px]">{porEnviar.length} {porEnviar.length === 1 ? 'queda' : 'quedan'}</span>
                <ChevronRight size={16} className="shrink-0" />
              </button>
              <button onClick={() => saltar(siguiente)} disabled={!!generando} title="Saltar a este paciente por ahora"
                className="shrink-0 px-4 rounded-2xl border border-slate-200 text-slate-500 hover:bg-slate-50 font-black text-[10px] uppercase tracking-widest flex items-center gap-1.5 disabled:opacity-60">
                <SkipForward size={15} /> Saltar
              </button>
            </div>
          ) : (
            <div className="w-full py-3.5 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-700 font-black text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 text-center px-3">
              <CheckCircle2 size={16} className="shrink-0" />
              {noEnviadosAhora > 0 ? `Listo · ${noEnviadosAhora} no se pudieron enviar (puedes reintentar en su tarjeta)` : 'No quedan WhatsApp por enviar en esta lista'}
            </div>
          )}
          <p className="text-[10px] font-bold text-slate-400 text-center mt-2.5">
            {enviadosAhora > 0 && <span className="text-emerald-600">{enviadosAhora} enviado{enviadosAhora === 1 ? '' : 's'} ahora · </span>}
            Abre WhatsApp con el mensaje listo; al volver, marca si salió. Los que ya recibieron WhatsApp en los últimos {DIAS_SIN_REPETIR_WHATSAPP} días no entran en la fila.
          </p>
        </div>
      )}
    </ModalShell>
  );
}
