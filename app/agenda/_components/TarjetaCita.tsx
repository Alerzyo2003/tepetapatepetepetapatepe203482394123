'use client'
// Tarjetas de cita: la grande para la vista día y la compacta para la vista semana.
import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import {
  Activity, AlertTriangle, BadgePercent, Ban, CalendarClock, CalendarPlus, CalendarSync, CheckCircle2, ChevronDown, ClipboardList, Coins,
  FileText, Globe, Link as LinkIcon, MessageCircle, MessageSquareText, MoreHorizontal, Phone, Star, Timer, Trash2, User,
} from 'lucide-react'
import {
  buscarDoctor, claseBadgeSemaforo, DIAS_HASTA_CONTROL, ESTADOS_CITA, estiloInasistencias, formatNombreDoctor,
  ESTADOS_EN_CLINICA, duracionMinutos, horaDeStr, MESES_INASISTENCIAS, minutosDesde, nivelSemaforo,
  puedeEnviarEnlaceReagendar, requiereControl, type NivelSemaforo,
  nombrePropio,
} from './utils'
import type { Profesional } from './types'

export interface AccionesCita {
  onCambiarEstado: (cita: any, estado: string) => void;
  onReprogramar: (cita: any) => void;
  onEnlaceReagendar: (cita: any) => void;
  onPresupuesto: (cita: any) => void;
  onRecordatorio: (cita: any) => void;
  onResena: (cita: any) => void;
  onCaja: (cita: any) => void;
  onEliminar: (cita: any) => void;
  onInasistencia: (cita: any) => void;
  onControl: (cita: any) => void;
  onProximaHora?: (cita: any) => void;   // agendar la próxima hora a un paciente con tratamiento pendiente
}

interface Comunes {
  cita: any;
  esSobrecupo: boolean;
  ahoraMs: number;
  puedeVerFinanzas: boolean;
  acciones: AccionesCita;
}

const semaforoDe = (c: any, ahoraMs: number) => {
  const min = c.estado === 'en_espera' ? minutosDesde(c.hora_llegada, ahoraMs) : null;
  return { min, nivel: nivelSemaforo(min) };
};

const claseFondoSemaforo = (n: NivelSemaforo) =>
  n === 'rojo' ? '!bg-red-50 !border-red-400 ring-2 ring-red-300' : n === 'naranja' ? '!bg-orange-50 !border-orange-300 ring-2 ring-orange-200' : '';

const CUADRADO = "w-9 h-9 md:w-8 md:h-8 flex items-center justify-center rounded-lg border border-[#E3E8EF] bg-white text-slate-500 shadow-sm transition-colors";

// Botón de ícono con su nombre visible al pasar el mouse
function BotonAccion({ etiqueta, onClick, tono, children }: { etiqueta: string; onClick: () => void; tono: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={etiqueta} className={`group/btn relative ${CUADRADO} ${tono}`}>
      {children}
      <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 whitespace-nowrap rounded-md bg-[#071B39] px-2 py-1 text-[11px] font-semibold text-white opacity-0 group-hover/btn:opacity-100 transition-opacity z-20 shadow-lg">
        {etiqueta}
      </span>
    </button>
  );
}

function ItemMenu({ icono, texto, onClick, peligro }: { icono: ReactNode; texto: string; onClick: () => void; peligro?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold text-left transition-colors ${peligro ? 'text-[#B01B48] hover:bg-[#B01B48]/10' : 'text-slate-700 hover:bg-[#E6F6F9] hover:text-[#047C91]'}`}>
      <span className="shrink-0">{icono}</span> {texto}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────
// Vista día
// ─────────────────────────────────────────────────────────────
export function TarjetaCitaDia({ cita: c, index, esSobrecupo, ahoraMs, puedeVerFinanzas, acciones, profesionales, usuariosMap }: Comunes & {
  index: number;
  profesionales: Profesional[];
  usuariosMap: Record<string, string>;
}) {
  const pNombre = c.pacientes?.nombre || 'S/N';
  const pApellido = c.pacientes?.apellido || '';
  const doctor = buscarDoctor(profesionales, c.profesional_id);
  const estado = ESTADOS_CITA[c.estado] || ESTADOS_CITA.programada;
  const { min: minEspera, nivel } = semaforoDe(c, ahoraMs);
  const enClinica = ESTADOS_EN_CLINICA.includes(c.estado);
  const noAsistio = c.estado === 'no_asiste';
  const duracion = duracionMinutos(c);
  const convenio = c.pacientes?.prevision && !/^\s*(sin convenio|particular|ninguno|-)?\s*$/i.test(String(c.pacientes.prevision)) ? String(c.pacientes.prevision).trim() : null;
  const agendadoPor = c.creado_por && usuariosMap[c.creado_por] ? usuariosMap[c.creado_por].split(' ')[0] : 'Web';
  const chip = "text-[11px] md:text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-max border";
  const botonContexto = "px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-colors";

  const tinte = TINTE_ESTADO[c.estado] || TINTE_ESTADO.programada;
  const [menuAcciones, setMenuAcciones] = useState(false);
  const refMenu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuAcciones) return;
    const cerrar = (e: MouseEvent) => { if (refMenu.current && !refMenu.current.contains(e.target as Node)) setMenuAcciones(false); };
    const conEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuAcciones(false); };
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', conEsc);
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', conEsc); };
  }, [menuAcciones]);
  const usarMenu = (accion: () => void) => { setMenuAcciones(false); accion(); };
  const porCobrar = !!(puedeVerFinanzas && c.requiereCobroInmediato);
  const montoPorCobrar = Number(c.finanzas?.deuda_realizada) || 0;

  return (
    <motion.div
      id={`cita-dia-${c.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 10) * 0.03, duration: 0.25, ease: 'easeOut' }}
      className={`scroll-mt-28 relative ${menuAcciones ? 'z-30' : ''}`}
    >
      <div className={`rounded-2xl border border-l-4 shadow-sm hover:shadow-md transition-shadow ${noAsistio ? 'opacity-90 hover:opacity-100' : ''} ${tinte.fondo} ${estado.barra} ${porCobrar ? 'border-red-600 ring-4 ring-red-500/25' : esSobrecupo ? 'border-red-400 ring-2 ring-red-300' : tinte.borde} ${noAsistio ? '' : claseFondoSemaforo(nivel)}`}>
        {porCobrar && (
          <button onClick={() => acciones.onCaja(c)} className="w-full flex items-center justify-between gap-3 px-4 py-2 rounded-tl-[12px] rounded-tr-[15px] bg-red-600 hover:bg-red-700 text-white transition-colors text-left" title="Ir a caja para cobrar">
            <span className="flex items-center gap-2 font-extrabold uppercase tracking-wide text-sm">
              <span className="relative flex w-7 h-7 items-center justify-center rounded-full bg-white text-red-600 shrink-0">
                <span className="absolute inset-0 rounded-full bg-white animate-ping opacity-60" />
                <Coins size={16} strokeWidth={2.75} className="relative" />
              </span>
              Por cobrar{montoPorCobrar > 0 && <span className="text-base sm:text-lg tabular-nums">${montoPorCobrar.toLocaleString('es-CL')}</span>}
            </span>
            <span className="shrink-0 px-3 py-1 rounded-lg bg-white text-red-700 text-xs font-extrabold uppercase shadow-sm">Cobrar ahora</span>
          </button>
        )}
      <div className="flex flex-col sm:flex-row gap-3 p-2">

        {/* Hora, con el color del estado */}
        <div className={`sm:w-[76px] shrink-0 rounded-xl ${estado.bg} ${estado.text} flex sm:flex-col items-center sm:justify-center gap-x-3 gap-y-0.5 px-3 sm:px-1.5 py-1.5 sm:py-2 shadow-sm`}>
          <p className="text-lg sm:text-xl font-extrabold leading-none tabular-nums">{horaDeStr(c.inicio)}</p>
          <p className="text-[11px] font-semibold opacity-80 tabular-nums leading-tight">{horaDeStr(c.fin)}</p>
          {duracion > 0 && <p className={`text-[10px] font-bold px-1.5 py-px rounded-full flex items-center gap-0.5 sm:mt-0.5 ${tinte.pastilla}`}><Timer size={10} /> {duracion}&apos;</p>}
        </div>

        {/* Paciente */}
        <div className="flex-1 min-w-0 py-1 sm:py-2 px-1 flex gap-3">
          <div className={`hidden md:flex w-10 h-10 rounded-full items-center justify-center shrink-0 ${tinte.avatar}`}><User size={20} /></div>
          <div className="min-w-0 flex-1 flex flex-col gap-1.5">
            {noAsistio && (
              <p className="text-[11px] font-bold text-[#B01B48] flex items-center gap-1.5"><Ban size={12} /> No asistió · la hora quedó libre para otro paciente</p>
            )}
            {esSobrecupo && (
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-extrabold uppercase tracking-wide shadow-md shadow-red-600/30">
                  <AlertTriangle size={15} strokeWidth={2.5} /> Sobrecupo
                </span>
              </div>
            )}
            <Link prefetch={false} href={`/pacientes/${c.paciente_id}`} className="text-base md:text-lg font-bold text-[#071B39] leading-tight tracking-tight hover:text-[#047C91] break-words">{nombrePropio(`${pNombre} ${pApellido}`)}</Link>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[13px] text-slate-600">
              <span className="flex items-center gap-1.5 font-semibold"><User size={13} className="text-slate-400" /> Dr. {nombrePropio(formatNombreDoctor(doctor?.nombre, doctor?.apellido))}</span>
              <span className="flex items-center gap-1.5"><Phone size={13} className="text-slate-400" /> {c.pacientes?.telefono || 'Sin teléfono'}</span>
              <span>RUT {c.pacientes?.rut || 'S/N'}</span>
              {convenio && (
                <span className="flex items-center gap-1 px-1.5 py-px rounded-md bg-[#E6F6F9] text-[#047C91] font-bold text-[11px]" title="Convenio del paciente">
                  <BadgePercent size={12} /> {convenio}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 items-center mt-0.5">
              {c.motivo && !c.motivo.includes('Online') && (
                <span className={`${chip} bg-white/80 text-[#047C91] border-[#0596AF]/25 !font-semibold max-w-full`}>
                  <MessageSquareText size={12} className="shrink-0" /> <span className="truncate">{c.motivo}</span>
                </span>
              )}
              {minEspera !== null && (
                <span className={`${chip} border-transparent ${claseBadgeSemaforo(nivel)}`} title={`Llegó a las ${horaDeStr(c.hora_llegada)}`}>
                  <Timer size={12} /> Esperando {minEspera} min
                </span>
              )}
              {c.inasistencias > 0 && (
                <span className={`${chip} ${estiloInasistencias(c.inasistencias)}`} title={`Citas marcadas "No asistió" en los últimos ${MESES_INASISTENCIAS} meses`}>
                  <Ban size={12} /> {c.inasistencias} inasistencia{c.inasistencias === 1 ? '' : 's'}
                </span>
              )}
              {c.sinProximaHora && (
                <button type="button" onClick={() => acciones.onProximaHora?.(c)} title={`${c.sinProximaHora.texto}. Agéndale su próxima hora antes de que se vaya.`}
                  className={`${chip} bg-[#FCB62C]/15 text-[#8A5A00] border-[#FCB62C]/60 hover:bg-[#FCB62C]/25 ${enClinica ? 'ring-2 ring-[#FCB62C]/40' : ''}`}>
                  <CalendarPlus size={12} /> Sin próxima hora
                </button>
              )}
              {c.motivo?.includes('Online') && (
                <span className={`${chip} bg-[#E6F6F9] text-[#047C91] border-[#0596AF]/30`}><Globe size={12} /> Agendó por la web</span>
              )}
              {c.estado_confirmacion === 'confirmado' && (
                <span className={`${chip} bg-[#66932D]/10 text-[#557A25] border-[#66932D]/30`}><CheckCircle2 size={12} /> Confirmó por link</span>
              )}
              {puedeVerFinanzas && (c.requiereCobroInmediato ? null : c.estadoFinanciero === 'deuda' ? (
                <span className={`${chip} bg-[#B01B48]/10 text-[#B01B48] border-[#B01B48]/20`}><Coins size={12} /> Deuda ${c.finanzas?.deuda.toLocaleString('es-CL')}</span>
              ) : c.estadoFinanciero === 'saldado' ? (
                <span className={`${chip} bg-[#66932D]/10 text-[#557A25] border-[#66932D]/25`}><Coins size={12} /> Al día</span>
              ) : null)}
              <span className="text-[10px] font-semibold text-slate-400">Agendó: {agendadoPor}</span>
            </div>
            {c.sinProximaHora && (
              <p className="text-[11px] font-semibold text-[#8A5A00]">{c.sinProximaHora.texto} · no tiene otra hora agendada</p>
            )}

            {(noAsistio || (c.sinProximaHora && acciones.onProximaHora) || (c.estado === 'atendido' && requiereControl(c.motivo))) && (
              <div className="flex flex-wrap gap-1.5 mt-0.5">
                {noAsistio && (
                  <button onClick={() => acciones.onInasistencia(c)} className={`${botonContexto} border-[#B01B48]/30 bg-white text-[#B01B48] hover:bg-[#B01B48]/5`} title="Enviar WhatsApp para reagendar">
                    <MessageCircle size={13} /> Reagendar por WhatsApp
                  </button>
                )}
                {c.sinProximaHora && acciones.onProximaHora && (
                  <button onClick={() => acciones.onProximaHora?.(c)} className={`${botonContexto} border-[#FCB62C]/60 bg-white text-[#8A5A00] hover:bg-[#FCB62C]/15`} title={c.sinProximaHora.texto}>
                    <CalendarPlus size={13} /> Agendar próxima hora
                  </button>
                )}
                {c.estado === 'atendido' && requiereControl(c.motivo) && (
                  <button onClick={() => acciones.onControl(c)} className={`${botonContexto} border-[#66932D]/30 bg-white text-[#557A25] hover:bg-[#66932D]/10`} title={`Agendar control en ${DIAS_HASTA_CONTROL} días`}>
                    <CalendarPlus size={13} /> Agendar control
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Estado, acciones y accesos */}
        <div className="sm:w-[300px] xl:w-[560px] shrink-0 flex flex-wrap xl:flex-nowrap items-center content-center gap-3 px-1 pb-1 sm:p-2 sm:pl-4 border-t sm:border-t-0 sm:border-l border-black/[0.06] pt-2.5 sm:pt-2">
          <div className="flex flex-col items-start gap-2">
            <div className={`relative ${estado.bg} border ${estado.border} pl-3 pr-1 py-1.5 rounded-full flex items-center gap-1.5 text-xs font-bold ${estado.text} shadow-sm`}>
              <span className="shrink-0 [&_svg]:w-3.5 [&_svg]:h-3.5">{estado.icon}</span>
              <select value={c.estado || 'programada'} onChange={(e) => acciones.onCambiarEstado(c, e.target.value)} className={`appearance-none bg-transparent outline-none cursor-pointer pr-6 font-bold ${estado.text} text-base md:text-xs`} title="Cambiar estado de la cita">
                {Object.entries(ESTADOS_CITA).map(([key, val]) => (
                  <option key={key} value={key} className="text-slate-800 bg-white">
                    {key === 'en_espera' && c.hora_llegada && c.estado === 'en_espera' ? `En sala desde las ${horaDeStr(c.hora_llegada)}` : val.label}
                  </option>
                ))}
              </select>
              <ChevronDown className={`absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${estado.text} opacity-70`} size={13} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <BotonAccion etiqueta="Reprogramar" onClick={() => acciones.onReprogramar(c)} tono="hover:text-[#0596AF] hover:border-[#0596AF]/40"><CalendarClock size={16} /></BotonAccion>
              <BotonAccion etiqueta="Enviar link de confirmación" onClick={() => acciones.onRecordatorio(c)} tono="hover:text-[#0596AF] hover:border-[#0596AF]/40"><LinkIcon size={16} /></BotonAccion>
              {puedeVerFinanzas
                ? <BotonAccion etiqueta="Cobrar en caja" onClick={() => acciones.onCaja(c)} tono="hover:text-[#F2A817] hover:border-[#FCB62C]/60"><Coins size={16} /></BotonAccion>
                : <BotonAccion etiqueta="Enviar presupuesto" onClick={() => acciones.onPresupuesto(c)} tono="hover:text-[#0596AF] hover:border-[#0596AF]/40"><FileText size={16} /></BotonAccion>}
              <div ref={refMenu} className="relative">
                <BotonAccion etiqueta="Más acciones" onClick={() => setMenuAcciones(v => !v)} tono={menuAcciones ? '!text-[#047C91] !border-[#0596AF]/50 !bg-[#E6F6F9]' : 'hover:text-[#071B39] hover:border-slate-300'}><MoreHorizontal size={16} /></BotonAccion>
                {menuAcciones && (
                  <div className="absolute right-0 xl:left-0 xl:right-auto top-full mt-1.5 z-40 w-64 bg-white rounded-xl border border-[#E3E8EF] shadow-xl p-1.5">
                    {puedeVerFinanzas && <ItemMenu icono={<FileText size={16} />} texto="Enviar presupuesto" onClick={() => usarMenu(() => acciones.onPresupuesto(c))} />}
                    {puedeEnviarEnlaceReagendar(c) && <ItemMenu icono={<CalendarSync size={16} />} texto="Enviar enlace para reagendar" onClick={() => usarMenu(() => acciones.onEnlaceReagendar(c))} />}
                    <ItemMenu icono={<Star size={16} />} texto="Pedir reseña en Google" onClick={() => usarMenu(() => acciones.onResena(c))} />
                    <div className="my-1 border-t border-slate-100" />
                    <ItemMenu icono={<Trash2 size={16} />} texto="Eliminar cita" peligro onClick={() => usarMenu(() => acciones.onEliminar(c))} />
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:ml-0 xl:ml-auto">
            <Link prefetch={false} href={`/pacientes/${c.paciente_id}`} className="h-10 px-4 rounded-full text-sm font-bold text-[#071B39] bg-white border border-[#E3E8EF] shadow-sm hover:bg-[#F4F6F9] flex items-center gap-1.5">
              <ClipboardList size={15} /> Ficha
            </Link>
            <Link prefetch={false} href={`/pacientes/${c.paciente_id}/tratamientos`} className="h-10 px-4 rounded-full text-sm font-bold text-white bg-[#0596AF] hover:bg-[#04869D] shadow-sm flex items-center gap-1.5">
              <Activity size={15} /> Tratamientos
            </Link>
          </div>
        </div>
      </div>
      </div>
    </motion.div>
  );
}

// Tinte de cada tarjeta según el estado: fondo suave, borde, círculo del paciente y pastilla de duración.
const TINTE_ESTADO: Record<string, { fondo: string, borde: string, avatar: string, pastilla: string }> = {
  programada: { fondo: 'bg-white', borde: 'border-[#E3E8EF]', avatar: 'bg-slate-100 text-slate-500', pastilla: 'bg-white text-slate-600' },
  confirmado_tel: { fondo: 'bg-gradient-to-r from-[#E6F6F9] via-white to-[#E6F6F9]/60', borde: 'border-[#0596AF]/20', avatar: 'bg-[#0596AF]/15 text-[#047C91]', pastilla: 'bg-white/25 text-white' },
  en_espera: { fondo: 'bg-gradient-to-r from-[#FCB62C]/[0.12] via-white to-[#FCB62C]/[0.08]', borde: 'border-[#FCB62C]/40', avatar: 'bg-[#FCB62C]/25 text-[#8A5A00]', pastilla: 'bg-white/40 text-[#071B39]' },
  atendiendose: { fondo: 'bg-gradient-to-r from-[#12294F]/[0.07] via-white to-[#12294F]/[0.04]', borde: 'border-[#12294F]/20', avatar: 'bg-[#12294F]/10 text-[#12294F]', pastilla: 'bg-white/20 text-white' },
  atendido: { fondo: 'bg-gradient-to-r from-[#66932D]/[0.09] via-white to-[#66932D]/[0.06]', borde: 'border-[#66932D]/25', avatar: 'bg-[#66932D]/15 text-[#557A25]', pastilla: 'bg-white/25 text-white' },
  no_asiste: { fondo: 'bg-gradient-to-r from-[#B01B48]/[0.08] via-[#B01B48]/[0.03] to-[#B01B48]/[0.07]', borde: 'border-[#B01B48]/25', avatar: 'bg-[#B01B48]/15 text-[#B01B48]', pastilla: 'bg-white/25 text-white' },
  cancelada: { fondo: 'bg-neutral-50', borde: 'border-neutral-200', avatar: 'bg-neutral-200 text-neutral-500', pastilla: 'bg-white text-neutral-600' },
  reprogramada: { fondo: 'bg-white', borde: 'border-[#0596AF]/20', avatar: 'bg-[#E6F6F9] text-[#047C91]', pastilla: 'bg-white text-[#047C91]' },
};

// ─────────────────────────────────────────────────────────────
// Vista semana (compacta, acciones al pasar el mouse)
// ─────────────────────────────────────────────────────────────
export function TarjetaCitaSemana({ cita: c, delay, esSobrecupo, ahoraMs, puedeVerFinanzas, acciones }: Comunes & { delay: number }) {
  const estado = ESTADOS_CITA[c.estado] || ESTADOS_CITA.programada;
  const pNombre = c.pacientes?.nombre || 'S/N';
  const pApellido = c.pacientes?.apellido || '';
  const { min: minEspera, nivel } = semaforoDe(c, ahoraMs);
  const btn = "p-2 md:p-1.5 text-slate-500 rounded-md transition-all";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay }}
      className={`p-3.5 md:p-3 rounded-xl border shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group border-l-4 ${c.estado === 'no_asiste' ? 'bg-rose-50/70 border-rose-200 border-l-[#B01B48] opacity-70 hover:opacity-100' : `bg-white ${estado.barra} ${esSobrecupo ? 'border-t-red-100 border-r-red-100 border-b-red-100 bg-red-50/30' : 'border-slate-200'} ${claseFondoSemaforo(nivel)}`}`}
    >
      <div className="pl-1">
        <div className="flex flex-wrap gap-1 mb-1.5">
          {minEspera !== null && (
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide inline-flex items-center gap-1 ${claseBadgeSemaforo(nivel)}`}><Timer size={8} /> {minEspera} min</span>
          )}
          {c.inasistencias > 0 && (
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide inline-flex items-center gap-1 border ${estiloInasistencias(c.inasistencias)}`} title={`${c.inasistencias} inasistencias en ${MESES_INASISTENCIAS} meses`}><Ban size={8} /> {c.inasistencias}</span>
          )}
          {esSobrecupo && <span className="text-[9px] font-bold bg-red-500 text-white px-1.5 py-0.5 rounded tracking-wide animate-pulse inline-flex items-center">Sobrecupo</span>}
          {puedeVerFinanzas && c.requiereCobroInmediato && (
            <button onClick={() => acciones.onCaja(c)} className="text-[9px] font-extrabold bg-red-600 hover:bg-red-700 text-white px-1.5 py-0.5 rounded uppercase tracking-wide inline-flex items-center gap-1 shadow-sm ring-2 ring-red-500/30" title="Ir a caja para cobrar"><Coins size={9} /> Por cobrar</button>
          )}
          {c.sinProximaHora && (
            <span className="text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-300 px-1.5 py-0.5 rounded tracking-wide inline-flex items-center gap-1" title={c.sinProximaHora.texto}><CalendarPlus size={8} /> Sin próx. hora</span>
          )}
          {c.motivo?.includes('Online') && (
            <span className="text-[9px] font-bold bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded tracking-wide inline-flex items-center gap-1"><Globe size={8} /> Web</span>
          )}
        </div>
        <p className="text-sm md:text-xs font-bold text-slate-900 leading-tight mb-1 truncate">{pNombre} {pApellido}</p>
        <div className="flex items-center justify-between w-full mt-2">
          <span className="text-[11px] md:text-[10px] font-bold text-[#047C91] bg-[#0596AF]/10 px-1.5 py-0.5 rounded-md">{horaDeStr(c.inicio)}</span>
          <span className={`text-[9px] md:text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full border inline-flex items-center gap-1 [&_svg]:w-2.5 [&_svg]:h-2.5 ${estado.bg} ${estado.border} ${estado.text}`}>
            {estado.icon}
            {c.estado === 'en_espera' && c.hora_llegada ? `Desde ${horaDeStr(c.hora_llegada)}` : estado.label}
          </span>
        </div>
      </div>

      <div className="absolute inset-0 bg-white/95 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
        <button onClick={() => acciones.onReprogramar(c)} className={`${btn} hover:bg-[#0596AF]/10 hover:text-[#0596AF]`} title="Reprogramar"><CalendarClock size={15} /></button>
        {puedeEnviarEnlaceReagendar(c) && <button onClick={() => acciones.onEnlaceReagendar(c)} className={`${btn} hover:bg-violet-100 hover:text-violet-600`} title="Enviar enlace para que el paciente reagende"><CalendarSync size={15} /></button>}
        <button onClick={() => acciones.onPresupuesto(c)} className={`${btn} hover:bg-[#0596AF]/10 hover:text-[#0596AF]`} title="Enviar Presupuesto"><FileText size={15} /></button>
        <button onClick={() => acciones.onRecordatorio(c)} className={`${btn} hover:bg-[#0596AF]/10 hover:text-[#0596AF]`} title="Enviar link de confirmación"><LinkIcon size={15} /></button>
        <button onClick={() => acciones.onResena(c)} className={`${btn} hover:bg-amber-100 hover:text-amber-500`} title="Pedir reseña en Google Maps"><Star size={15} /></button>
        {puedeVerFinanzas && <button onClick={() => acciones.onCaja(c)} className={`${btn} hover:bg-amber-50 hover:text-amber-600`} title="Caja/Cobrar"><Coins size={15} /></button>}
        {c.sinProximaHora && acciones.onProximaHora && <button onClick={() => acciones.onProximaHora?.(c)} className={`${btn} text-amber-600 hover:bg-amber-100`} title={`Agendar próxima hora · ${c.sinProximaHora.texto}`}><CalendarPlus size={15} /></button>}
      </div>
    </motion.div>
  );
}
