'use client'
// Tarjetas de cita: la grande para la vista día y la compacta para la vista semana.
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity, AlertTriangle, BadgePercent, Ban, CalendarClock, CalendarPlus, CalendarSync, CheckCircle2, ChevronDown, ClipboardList, Coins,
  FileText, Globe, Link as LinkIcon, MessageCircle, MessageSquareText, Phone, Star, Timer, Trash2, User,
} from 'lucide-react'
import {
  buscarDoctor, claseBadgeSemaforo, DIAS_HASTA_CONTROL, ESTADOS_CITA, estiloInasistencias, formatNombreDoctor,
  ESTADOS_EN_CLINICA, getAvatarColorClass, getInitials, horaDeStr, MESES_INASISTENCIAS, minutosDesde, nivelSemaforo,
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
  const theme = getAvatarColorClass(pNombre + pApellido);
  const estado = ESTADOS_CITA[c.estado] || ESTADOS_CITA.programada;
  const { min: minEspera, nivel } = semaforoDe(c, ahoraMs);
  const btnTexto = "px-3 py-1.5 border rounded-lg text-[13px] font-semibold transition-colors flex items-center gap-1.5";
  const enClinica = ESTADOS_EN_CLINICA.includes(c.estado);

  return (
    <motion.div
      id={`cita-dia-${c.id}`}
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: Math.min(index, 10) * 0.05, duration: 0.3, ease: 'easeOut' }}
      className="relative mb-4 z-10 flex md:block flex-col gap-2 group scroll-mt-28 focus-within:z-30 hover:z-20"
    >
      <div className="md:absolute md:-left-[140px] md:top-4 md:w-[80px] text-left md:text-right flex md:block items-center justify-between md:justify-start gap-2 mb-2 md:mb-0 px-2 md:px-0">
        <p className="text-[20px] font-extrabold text-[var(--ui-text)] leading-none tabular-nums group-hover:text-[var(--ui-accent)] transition-colors">{horaDeStr(c.inicio)}</p>
        <p className="text-[13px] font-medium text-slate-400 mt-1 tabular-nums">{horaDeStr(c.fin)}</p>
      </div>

      <motion.div
        initial={{ scale: 0 }} animate={{ scale: 1 }}
        transition={{ delay: Math.min(index, 10) * 0.05 + 0.2, type: 'spring' }}
        className={`hidden md:block absolute -left-[45px] top-5 w-3 h-3 rounded-full bg-[var(--ui-card)] border-[3px] shadow-[0_0_0_6px_var(--ui-bg)] z-20 group-hover:scale-125 transition-transform ${esSobrecupo ? 'border-red-500' : 'border-[#C9A24B]'}`}
      />

      <div className={`relative bg-[var(--ui-card)] rounded-2xl shadow-[0_1px_2px_rgba(15,27,45,0.04)] hover:shadow-md transition-all border pl-5 pr-4 md:pl-6 md:pr-5 py-4 md:py-5 w-full flex flex-col gap-3 ${esSobrecupo ? 'border-red-200' : 'border-[var(--ui-line)]'} ${claseFondoSemaforo(nivel)}`}>
        {/* Franja con el color del estado de la cita (antes era un color al azar por paciente) */}
        <span className={`absolute left-0 top-0 bottom-0 w-1.5 rounded-l-2xl ${estado.dot === 'bg-[var(--ui-card)]' ? estado.bg : estado.dot}`} />
        <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-3">
          <div className="flex items-start gap-3.5 w-full sm:w-auto min-w-0">
            <div className={`w-11 h-11 rounded-full ${theme.bg} ${theme.text} flex items-center justify-center font-bold text-base shrink-0`}>{getInitials(pNombre, pApellido)}</div>

            <div className="relative flex-1 min-w-0">
              <h3 className="text-[16px] font-bold text-[var(--ui-text)] leading-tight">{pNombre} {pApellido}</h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[13px] text-slate-500">
                <span>RUT {c.pacientes?.rut || 'S/N'}</span>
                <span className="flex items-center gap-1"><Phone size={13} /> {c.pacientes?.telefono || 'Sin teléfono'}</span>
                <span className="flex items-center gap-1 font-medium text-slate-700"><User size={13} /> Dr. {formatNombreDoctor(doctor?.nombre, doctor?.apellido)}</span>
                {c.pacientes?.prevision && !/^\s*(sin convenio|particular|ninguno|-)?\s*$/i.test(String(c.pacientes.prevision)) && (
                  <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200 font-semibold text-[12px]" title="Convenio del paciente">
                    <BadgePercent size={13} /> {String(c.pacientes.prevision).trim()}
                  </span>
                )}
              </div>

              {/* Motivo y avisos */}
              <div className="flex flex-wrap gap-1.5 mt-2.5 items-center">
                {c.motivo && !c.motivo.includes('Online') && (
                  <span className="flex items-center gap-1.5 text-[13px] font-medium px-2 py-1 rounded-lg bg-[var(--ui-soft)] text-slate-700">
                    <MessageSquareText size={13} className="text-[var(--ui-accent)]" /> {c.motivo}
                  </span>
                )}
                {minEspera !== null && (
                  <span className={`text-[12px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 ${claseBadgeSemaforo(nivel)}`} title={`Llegó a las ${horaDeStr(c.hora_llegada)}`}>
                    <Timer size={13} /> Esperando {minEspera} min
                  </span>
                )}
                {esSobrecupo && (
                  <span className="bg-red-500 text-white text-[12px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                    <AlertTriangle size={13} /> Sobrecupo
                  </span>
                )}
                {c.inasistencias > 0 && (
                  <span className={`text-[12px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 border ${estiloInasistencias(c.inasistencias)}`} title={`Citas marcadas "No asistió" en los últimos ${MESES_INASISTENCIAS} meses`}>
                    <Ban size={13} /> {c.inasistencias} inasistencia{c.inasistencias === 1 ? '' : 's'}
                  </span>
                )}
                {c.motivo?.includes('Online') && (
                  <span className="bg-blue-50 text-blue-700 border border-blue-100 text-[12px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                    <Globe size={13} /> Agendó por la web
                  </span>
                )}
                {c.estado_confirmacion === 'confirmado' && (
                  <span className="bg-emerald-50 text-emerald-700 border border-emerald-100 text-[12px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                    <CheckCircle2 size={13} /> Confirmó
                  </span>
                )}
                {c.sinProximaHora && (
                  <button type="button" onClick={() => acciones.onProximaHora?.(c)} title={`${c.sinProximaHora.texto}. Agéndale su próxima hora antes de que se vaya.`}
                    className={`text-[12px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 border bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 ${enClinica ? 'ring-2 ring-amber-200' : ''}`}>
                    <CalendarPlus size={13} /> Sin próxima hora · {c.sinProximaHora.texto}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Estado */}
          <div className={`relative ${estado.bg} border ${estado.border} px-3 py-1.5 rounded-xl flex items-center gap-2 ${estado.text} transition-colors shrink-0 self-start`}>
            <div className={`w-2 h-2 rounded-full ${estado.dot}`}></div>
            <select value={c.estado || 'programada'} onChange={(e) => acciones.onCambiarEstado(c, e.target.value)} className={`appearance-none bg-transparent outline-none cursor-pointer pr-5 font-bold ${estado.text} text-base md:text-[13px]`} title="Cambiar estado de la cita">
              {Object.entries(ESTADOS_CITA).map(([key, val]) => (
                <option key={key} value={key} className="text-slate-800 bg-[var(--ui-card)]">
                  {key === 'en_espera' && c.hora_llegada && c.estado === 'en_espera' ? `Espera desde las ${horaDeStr(c.hora_llegada)}` : val.label}
                </option>
              ))}
            </select>
            <ChevronDown className={`absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${estado.text} opacity-60`} size={14} />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pt-3 border-t border-[var(--ui-line)] gap-3">
          {/* Finanzas + quién agendó */}
          <div className="flex items-center gap-3 flex-wrap">
            {puedeVerFinanzas && c.requiereCobroInmediato ? (
              <button onClick={() => acciones.onCaja(c)} className="bg-red-500 hover:bg-red-600 text-white px-2.5 py-1 rounded-lg text-[12px] font-bold">
                Por cobrar ${c.finanzas?.deuda_realizada.toLocaleString('es-CL')}
              </button>
            ) : puedeVerFinanzas && c.estadoFinanciero === 'deuda' ? (
              <span className="bg-red-50 text-red-700 border border-red-100 px-2.5 py-1 rounded-lg text-[12px] font-bold">Deuda ${c.finanzas?.deuda.toLocaleString('es-CL')}</span>
            ) : puedeVerFinanzas && c.estadoFinanciero === 'saldado' ? (
              <span className="bg-emerald-50 text-emerald-700 border border-emerald-100 px-2.5 py-1 rounded-lg text-[12px] font-bold">Al día</span>
            ) : (
              <span className="bg-slate-50 text-slate-500 border border-slate-200 px-2.5 py-1 rounded-lg text-[12px] font-semibold">Sin saldo</span>
            )}
            <span className="text-[12px] text-slate-400">
              Agendó: {c.creado_por && usuariosMap[c.creado_por] ? usuariosMap[c.creado_por].split(' ')[0] : 'Web'}
            </span>
          </div>

          {/* Acciones: las de siempre con nombre; el resto en "Más" */}
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-start sm:justify-end">
            {c.estado === 'no_asiste' && (
              <button onClick={() => acciones.onInasistencia(c)} className={`${btnTexto} border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100`} title="Enviar WhatsApp para reagendar">
                <MessageCircle size={15} /> Reagendar por WhatsApp
              </button>
            )}
            {c.sinProximaHora && acciones.onProximaHora && (
              <button onClick={() => acciones.onProximaHora?.(c)} className={`${btnTexto} border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100`} title={c.sinProximaHora.texto}>
                <CalendarPlus size={15} /> Próxima hora
              </button>
            )}
            {c.estado === 'atendido' && requiereControl(c.motivo) && (
              <button onClick={() => acciones.onControl(c)} className={`${btnTexto} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`} title={`Agendar control en ${DIAS_HASTA_CONTROL} días`}>
                <CalendarPlus size={15} /> Control
              </button>
            )}
            <Link prefetch={false} href={`/pacientes/${c.paciente_id}`} className={`${btnTexto} border-[var(--ui-line)] bg-[var(--ui-card)] text-slate-700 hover:border-[var(--ui-accent)]`}>
              <ClipboardList size={15} className="text-[var(--ui-accent)]" /> Ficha
            </Link>
            <Link prefetch={false} href={`/pacientes/${c.paciente_id}/tratamientos`} className={`${btnTexto} border-[var(--ui-line)] bg-[var(--ui-card)] text-slate-700 hover:border-[var(--ui-accent)]`}>
              <Activity size={15} className="text-[var(--ui-accent)]" /> Tratamientos
            </Link>
            {puedeVerFinanzas && (
              <button onClick={() => acciones.onCaja(c)} className={`${btnTexto} border-[var(--ui-line)] bg-[var(--ui-card)] text-slate-700 hover:border-[var(--ui-accent)]`} title="Ir a pagos del paciente">
                <Coins size={15} className="text-[var(--ui-accent)]" /> Cobrar
              </button>
            )}
            <MenuMas>
              <ItemMas onClick={() => acciones.onReprogramar(c)} icono={<CalendarClock size={15} />} texto="Reprogramar" />
              {puedeEnviarEnlaceReagendar(c) && <ItemMas onClick={() => acciones.onEnlaceReagendar(c)} icono={<CalendarSync size={15} />} texto="Enviar enlace para reagendar" />}
              <ItemMas onClick={() => acciones.onRecordatorio(c)} icono={<LinkIcon size={15} />} texto="Enviar link de confirmación" />
              <ItemMas onClick={() => acciones.onPresupuesto(c)} icono={<FileText size={15} />} texto="Enviar presupuesto" />
              <ItemMas onClick={() => acciones.onResena(c)} icono={<Star size={15} />} texto="Pedir reseña en Google" />
              <div className="my-1 border-t border-slate-100" />
              <ItemMas onClick={() => acciones.onEliminar(c)} icono={<Trash2 size={15} />} texto="Eliminar cita" peligro />
            </MenuMas>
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
      className={`bg-[var(--ui-card)] p-3.5 md:p-3 pl-4 md:pl-4 rounded-xl border shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group ${esSobrecupo ? 'border-red-200 bg-red-50/30' : 'border-[var(--ui-line)]'} ${claseFondoSemaforo(nivel)}`}
    >
      <span className={`absolute left-0 top-0 bottom-0 w-1 ${estado.dot === 'bg-[var(--ui-card)]' ? estado.bg : estado.dot}`} />
      <div className="pl-1">
        <div className="flex flex-wrap gap-1 mb-1.5">
          {minEspera !== null && (
            <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-widest inline-flex items-center gap-1 ${claseBadgeSemaforo(nivel)}`}><Timer size={8} /> {minEspera} min</span>
          )}
          {c.inasistencias > 0 && (
            <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-widest inline-flex items-center gap-1 border ${estiloInasistencias(c.inasistencias)}`} title={`${c.inasistencias} inasistencias en ${MESES_INASISTENCIAS} meses`}><Ban size={8} /> {c.inasistencias}</span>
          )}
          {esSobrecupo && <span className="text-[8px] font-black bg-red-500 text-white px-1.5 py-0.5 rounded uppercase tracking-widest animate-pulse inline-flex items-center">Sobrecupo</span>}
          {c.sinProximaHora && (
            <span className="text-[8px] font-black bg-amber-50 text-amber-700 border border-amber-300 px-1.5 py-0.5 rounded uppercase tracking-widest inline-flex items-center gap-1" title={c.sinProximaHora.texto}><CalendarPlus size={8} /> Sin próx. hora</span>
          )}
          {c.motivo?.includes('Online') && (
            <span className="text-[8px] font-black bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded uppercase tracking-widest inline-flex items-center gap-1"><Globe size={8} /> Web</span>
          )}
        </div>
        <p className="text-sm md:text-[13px] font-bold text-slate-900 leading-tight mb-1 truncate">{pNombre} {pApellido}</p>
        <div className="flex items-center justify-between w-full mt-2">
          <span className="text-[11px] md:text-[10px] font-black text-[var(--ui-accent-text)] bg-[var(--ui-accent)]/10 px-1.5 py-0.5 rounded-md">{horaDeStr(c.inicio)}</span>
          <span className={`text-[9px] md:text-[8px] font-black uppercase ${estado.circleText}`}>
            {c.estado === 'en_espera' && c.hora_llegada ? `ESPERA DESDE LAS ${horaDeStr(c.hora_llegada)}` : estado.label}
          </span>
        </div>
      </div>

      <div className="absolute inset-0 bg-[var(--ui-card)]/95 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
        <button onClick={() => acciones.onReprogramar(c)} className={`${btn} hover:bg-[var(--ui-accent)]/10 hover:text-[var(--ui-accent)]`} title="Reprogramar"><CalendarClock size={15} /></button>
        {puedeEnviarEnlaceReagendar(c) && <button onClick={() => acciones.onEnlaceReagendar(c)} className={`${btn} hover:bg-violet-100 hover:text-violet-600`} title="Enviar enlace para que el paciente reagende"><CalendarSync size={15} /></button>}
        <button onClick={() => acciones.onPresupuesto(c)} className={`${btn} hover:bg-[var(--ui-accent)]/10 hover:text-[var(--ui-accent)]`} title="Enviar Presupuesto"><FileText size={15} /></button>
        <button onClick={() => acciones.onRecordatorio(c)} className={`${btn} hover:bg-[var(--ui-accent)]/10 hover:text-[var(--ui-accent)]`} title="Enviar link de confirmación"><LinkIcon size={15} /></button>
        <button onClick={() => acciones.onResena(c)} className={`${btn} hover:bg-amber-100 hover:text-amber-500`} title="Pedir reseña en Google Maps"><Star size={15} /></button>
        {puedeVerFinanzas && <button onClick={() => acciones.onCaja(c)} className={`${btn} hover:bg-amber-50 hover:text-amber-600`} title="Caja/Cobrar"><Coins size={15} /></button>}
        {c.sinProximaHora && acciones.onProximaHora && <button onClick={() => acciones.onProximaHora?.(c)} className={`${btn} text-amber-600 hover:bg-amber-100`} title={`Agendar próxima hora · ${c.sinProximaHora.texto}`}><CalendarPlus size={15} /></button>}
      </div>
    </motion.div>
  );
}

// Menú "Más" de la tarjeta: acciones que se usan menos (antes eran 6 iconos sin nombre)
function MenuMas({ children }: { children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', cerrar); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', esc); };
  }, [abierto]);
  return (
    <div ref={ref} className="relative" onClick={(e) => { if ((e.target as HTMLElement).closest('[data-item-mas]')) setAbierto(false); }}>
      <button type="button" onClick={() => setAbierto(v => !v)} aria-expanded={abierto} className={`px-3 py-1.5 border rounded-lg text-[13px] font-semibold transition-colors flex items-center gap-1 ${abierto ? 'bg-[var(--ui-ink)] text-white border-[var(--ui-ink)]' : 'bg-[var(--ui-card)] text-slate-700 border-[var(--ui-line)] hover:border-[var(--ui-accent)]'}`}>
        Más <ChevronDown size={14} className={`transition-transform ${abierto ? 'rotate-180' : ''}`} />
      </button>
      {abierto && (
        <div className="absolute right-0 bottom-full mb-2 sm:bottom-auto sm:top-full sm:mt-2 sm:mb-0 w-64 bg-[var(--ui-card)] border border-[var(--ui-line)] rounded-xl shadow-[0_16px_40px_-12px_rgba(15,27,45,0.3)] p-1.5 z-50">
          {children}
        </div>
      )}
    </div>
  );
}

function ItemMas({ onClick, icono, texto, peligro = false }: { onClick: () => void; icono: React.ReactNode; texto: string; peligro?: boolean }) {
  return (
    <button type="button" data-item-mas onClick={onClick} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-left transition-colors ${peligro ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-[var(--ui-soft)]'}`}>
      <span className={peligro ? 'text-red-500' : 'text-[var(--ui-accent)]'}>{icono}</span> {texto}
    </button>
  );
}
