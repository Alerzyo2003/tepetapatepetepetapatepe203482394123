'use client'
// Tarjetas de cita: la grande para la vista día y la compacta para la vista semana.
import Link from 'next/link'
import { motion } from 'framer-motion'
import {
  Activity, AlertTriangle, BadgePercent, Ban, CalendarClock, CalendarPlus, CalendarSync, CheckCircle2, ChevronDown, ClipboardList, Coins,
  FileText, Globe, Link as LinkIcon, MessageCircle, MessageSquareText, Phone, Star, Timer, Trash2, User,
} from 'lucide-react'
import {
  buscarDoctor, claseBadgeSemaforo, DIAS_HASTA_CONTROL, ESTADOS_CITA, estiloInasistencias, formatNombreDoctor,
  ESTADOS_EN_CLINICA, duracionMinutos, horaDeStr, MESES_INASISTENCIAS, minutosDesde, nivelSemaforo,
  puedeEnviarEnlaceReagendar, requiereControl, type NivelSemaforo,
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
  const icono = "p-2 md:p-1.5 rounded-lg text-slate-400 hover:bg-[#F4F6F9] transition-colors";
  const chip = "text-[11px] md:text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 w-max border";
  const botonContexto = "px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-colors";

  return (
    <motion.div
      id={`cita-dia-${c.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 10) * 0.03, duration: 0.25, ease: 'easeOut' }}
      className="scroll-mt-28"
    >
      <div className={`flex rounded-xl border border-l-4 shadow-sm hover:shadow-md transition-shadow overflow-hidden ${noAsistio ? 'bg-[#B01B48]/[0.04] border-[#B01B48]/20 border-l-[#B01B48] opacity-80 hover:opacity-100' : `bg-white ${estado.barra} ${esSobrecupo ? 'border-red-200' : 'border-[#E3E8EF]'} ${claseFondoSemaforo(nivel)}`}`}>

        {/* Hora */}
        <div className="w-[74px] md:w-[84px] shrink-0 flex flex-col items-center justify-center gap-0.5 py-3 border-r border-[#E3E8EF] bg-[#F4F6F9]/60">
          <p className="text-lg md:text-xl font-bold text-[#071B39] leading-none tabular-nums">{horaDeStr(c.inicio)}</p>
          <p className="text-[11px] font-semibold text-slate-400 tabular-nums">{horaDeStr(c.fin)}</p>
          {duracion > 0 && <p className="text-[10px] font-bold text-[#047C91] bg-[#E6F6F9] px-1.5 rounded-full mt-1">{duracion} min</p>}
        </div>

        <div className="flex-1 min-w-0 p-3 md:p-4 flex flex-col gap-2">
          {noAsistio && (
            <p className="text-[11px] font-bold text-[#B01B48] flex items-center gap-1.5"><Ban size={12} /> No asistió · la hora quedó libre para otro paciente</p>
          )}

          {/* Paciente y estado */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link prefetch={false} href={`/pacientes/${c.paciente_id}`} className="block text-[15px] md:text-base font-bold text-[#071B39] leading-tight truncate hover:text-[#047C91]">{pNombre} {pApellido}</Link>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-slate-500">
                <span className="flex items-center gap-1 font-semibold text-slate-600"><User size={12} className="text-[#0596AF]" /> Dr. {formatNombreDoctor(doctor?.nombre, doctor?.apellido)}</span>
                <span className="text-slate-300">·</span>
                <span className="flex items-center gap-1"><Phone size={12} /> {c.pacientes?.telefono || 'Sin teléfono'}</span>
                <span className="text-slate-300 hidden sm:inline">·</span>
                <span className="hidden sm:inline">RUT {c.pacientes?.rut || 'S/N'}</span>
                {convenio && (
                  <span className="flex items-center gap-1 px-1.5 py-px rounded-md bg-[#E6F6F9] text-[#047C91] font-bold text-[11px]" title="Convenio del paciente">
                    <BadgePercent size={12} /> {convenio}
                  </span>
                )}
              </div>
            </div>

            <div className={`relative ${estado.bg} border ${estado.border} pl-2.5 pr-1 py-1 rounded-full flex items-center gap-1.5 text-[11px] font-bold ${estado.text} shrink-0`}>
              <span className="shrink-0">{estado.icon}</span>
              <select value={c.estado || 'programada'} onChange={(e) => acciones.onCambiarEstado(c, e.target.value)} className={`appearance-none bg-transparent outline-none cursor-pointer pr-5 font-bold ${estado.text} text-base md:text-[11px]`} title="Cambiar estado de la cita">
                {Object.entries(ESTADOS_CITA).map(([key, val]) => (
                  <option key={key} value={key} className="text-slate-800 bg-white">
                    {key === 'en_espera' && c.hora_llegada && c.estado === 'en_espera' ? `En sala desde las ${horaDeStr(c.hora_llegada)}` : val.label}
                  </option>
                ))}
              </select>
              <ChevronDown className={`absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${estado.text} opacity-70`} size={12} />
            </div>
          </div>

          {/* Avisos y motivo */}
          {(minEspera !== null || c.inasistencias > 0 || esSobrecupo || c.sinProximaHora || c.motivo || c.estado_confirmacion === 'confirmado') && (
            <div className="flex flex-wrap gap-1.5 items-center">
              {minEspera !== null && (
                <span className={`${chip} border-transparent ${claseBadgeSemaforo(nivel)}`} title={`Llegó a las ${horaDeStr(c.hora_llegada)}`}>
                  <Timer size={12} /> Esperando {minEspera} min
                </span>
              )}
              {esSobrecupo && (
                <span className={`${chip} bg-red-500 text-white border-red-500 animate-pulse`}><AlertTriangle size={12} /> Sobrecupo</span>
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
              {c.motivo && !c.motivo.includes('Online') && (
                <span className={`${chip} bg-[#F4F6F9] text-slate-600 border-[#E3E8EF] !font-semibold max-w-full`}>
                  <MessageSquareText size={12} className="shrink-0" /> <span className="truncate">{c.motivo}</span>
                </span>
              )}
            </div>
          )}
          {c.sinProximaHora && (
            <p className="text-[11px] font-semibold text-[#8A5A00] -mt-1">{c.sinProximaHora.texto} · no tiene otra hora agendada</p>
          )}

          {/* Pie: cobro, acciones y accesos */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 pt-2 border-t border-slate-100">
            {puedeVerFinanzas && (c.requiereCobroInmediato ? (
              <button onClick={() => acciones.onCaja(c)} className="bg-[#B01B48] text-white px-2.5 py-1 rounded-lg text-[11px] font-bold animate-pulse">
                Por cobrar ${c.finanzas?.deuda_realizada.toLocaleString('es-CL')}
              </button>
            ) : c.estadoFinanciero === 'deuda' ? (
              <span className="bg-[#B01B48]/10 text-[#B01B48] px-2.5 py-1 rounded-lg text-[11px] font-bold">Deuda ${c.finanzas?.deuda.toLocaleString('es-CL')}</span>
            ) : c.estadoFinanciero === 'saldado' ? (
              <span className="bg-[#66932D]/10 text-[#557A25] px-2.5 py-1 rounded-lg text-[11px] font-bold">Al día</span>
            ) : (
              <span className="bg-[#F4F6F9] text-slate-500 px-2.5 py-1 rounded-lg text-[11px] font-bold">Sin saldo</span>
            ))}
            <span className="text-[10px] font-semibold text-slate-400">Agendó: {agendadoPor}</span>

            {noAsistio && (
              <button onClick={() => acciones.onInasistencia(c)} className={`${botonContexto} border-[#B01B48]/30 bg-[#B01B48]/5 text-[#B01B48] hover:bg-[#B01B48]/10`} title="Enviar WhatsApp para reagendar">
                <MessageCircle size={13} /> Reagendar por WhatsApp
              </button>
            )}
            {c.sinProximaHora && acciones.onProximaHora && (
              <button onClick={() => acciones.onProximaHora?.(c)} className={`${botonContexto} border-[#FCB62C]/60 bg-[#FCB62C]/15 text-[#8A5A00] hover:bg-[#FCB62C]/25`} title={c.sinProximaHora.texto}>
                <CalendarPlus size={13} /> Agendar próxima hora
              </button>
            )}
            {c.estado === 'atendido' && requiereControl(c.motivo) && (
              <button onClick={() => acciones.onControl(c)} className={`${botonContexto} border-[#66932D]/30 bg-[#66932D]/10 text-[#557A25] hover:bg-[#66932D]/20`} title={`Agendar control en ${DIAS_HASTA_CONTROL} días`}>
                <CalendarPlus size={13} /> Agendar control
              </button>
            )}

            <div className="ml-auto flex flex-wrap items-center gap-0.5">
              <button onClick={() => acciones.onReprogramar(c)} className={`${icono} hover:text-[#0596AF]`} title="Reprogramar"><CalendarClock size={16} /></button>
              {puedeEnviarEnlaceReagendar(c) && <button onClick={() => acciones.onEnlaceReagendar(c)} className={`${icono} hover:text-[#0596AF]`} title="Enviar enlace para que el paciente reagende"><CalendarSync size={16} /></button>}
              <button onClick={() => acciones.onPresupuesto(c)} className={`${icono} hover:text-[#0596AF]`} title="Enviar presupuesto"><FileText size={16} /></button>
              <button onClick={() => acciones.onRecordatorio(c)} className={`${icono} hover:text-[#0596AF]`} title="Enviar link de confirmación"><LinkIcon size={16} /></button>
              <button onClick={() => acciones.onResena(c)} className={`${icono} hover:text-[#F2A817]`} title="Pedir reseña en Google Maps"><Star size={16} /></button>
              {puedeVerFinanzas && <button onClick={() => acciones.onCaja(c)} className={`${icono} hover:text-[#F2A817]`} title="Caja / cobrar"><Coins size={16} /></button>}
              <button onClick={() => acciones.onEliminar(c)} className={`${icono} hover:text-[#B01B48] hover:bg-[#B01B48]/5`} title="Eliminar"><Trash2 size={16} /></button>
              <span className="w-px h-5 bg-slate-200 mx-1" />
              <Link prefetch={false} href={`/pacientes/${c.paciente_id}`} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#071B39] border border-[#E3E8EF] hover:bg-[#F4F6F9] flex items-center gap-1.5">
                <ClipboardList size={13} /> Ficha
              </Link>
              <Link prefetch={false} href={`/pacientes/${c.paciente_id}/tratamientos`} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#047C91] border border-[#0596AF]/30 hover:bg-[#E6F6F9] flex items-center gap-1.5">
                <Activity size={13} /> Tratamientos
              </Link>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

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
