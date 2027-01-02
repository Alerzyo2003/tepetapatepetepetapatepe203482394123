// Utilidades y constantes compartidas por la agenda (sin acceso a la base de datos)
import { Clock, Phone, Timer, Activity, CheckCircle2, Ban, Trash2, RefreshCcw } from 'lucide-react'
import { toast } from 'sonner'
import type { Continuidad, Profesional, SinProximaHora } from './types'
import { variarMensaje } from '@/lib/mensajes'
import { lineaDireccion, marca } from '@/lib/saas/marca'

// ─────────────────────────────────────────────────────────────
// Colores de marca
// ─────────────────────────────────────────────────────────────
export const GOLD = '#0596AF';
export const NAVY = '#071B39';
export const GOLD_LIGHT = '#E8CD8A';

// ─────────────────────────────────────────────────────────────
// Estados de cita
// ─────────────────────────────────────────────────────────────
// Colores de estado tomados de la paleta del logo: gris (por confirmar), turquesa (confirmada),
// amarillo (en sala de espera), azul marino (en box), verde (atendida), magenta (no asistió).
export const ESTADOS_CITA: Record<string, { label: string, bg: string, border: string, text: string, dot: string, circleText: string, barra: string, icon: any }> = {
  programada: { label: 'Por confirmar', bg: 'bg-slate-100', border: 'border-slate-300', text: 'text-slate-700', dot: 'bg-slate-400', circleText: 'text-slate-500', barra: 'border-l-slate-300', icon: <Clock size={12}/> },
  confirmado_tel: { label: 'Confirmada', bg: 'bg-[#0596AF]', border: 'border-[#047C91]', text: 'text-white', dot: 'bg-white', circleText: 'text-[#047C91]', barra: 'border-l-[#0596AF]', icon: <Phone size={12}/> },
  en_espera: { label: 'En sala de espera', bg: 'bg-[#FCB62C]', border: 'border-[#F2A817]', text: 'text-[#071B39]', dot: 'bg-[#071B39]', circleText: 'text-[#B7790A]', barra: 'border-l-[#FCB62C]', icon: <Timer size={12}/> },
  atendiendose: { label: 'En box', bg: 'bg-[#12294F]', border: 'border-[#071B39]', text: 'text-white', dot: 'bg-white', circleText: 'text-[#12294F]', barra: 'border-l-[#12294F]', icon: <Activity size={12}/> },
  atendido: { label: 'Atendida', bg: 'bg-[#66932D]', border: 'border-[#557A25]', text: 'text-white', dot: 'bg-white', circleText: 'text-[#557A25]', barra: 'border-l-[#66932D]', icon: <CheckCircle2 size={12}/> },
  no_asiste: { label: 'No asistió', bg: 'bg-[#B01B48]', border: 'border-[#8F163B]', text: 'text-white', dot: 'bg-white', circleText: 'text-[#B01B48]', barra: 'border-l-[#B01B48]', icon: <Ban size={12}/> },
  cancelada: { label: 'Anulada', bg: 'bg-neutral-200', border: 'border-neutral-300', text: 'text-neutral-600', dot: 'bg-neutral-500', circleText: 'text-neutral-500', barra: 'border-l-neutral-300', icon: <Trash2 size={12}/> },
  reprogramada: { label: 'Reprogramada', bg: 'bg-[#E6F6F9]', border: 'border-[#0596AF]/40', text: 'text-[#047C91]', dot: 'bg-[#047C91]', circleText: 'text-[#047C91]', barra: 'border-l-[#0596AF]/40', icon: <RefreshCcw size={12}/> }
};

export const SLOTS_HORARIOS = Array.from({ length: (21 - 8) * 4 + 1 }, (_, i) => {
  const m = 8 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}); // 08:00 → 21:00 cada 15 min

export const DURACIONES_DISPONIBLES = [15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300];

// Página pública de la clínica (agendar, confirmar, reagendar). null si la clínica no tiene.
export const urlPortal = (ruta: 'confirmar' | 'agendar' | 'reagendar', token?: string) => { const p = marca().portal; return p ? `${p}/${ruta}${token ? `/${token}` : ''}` : null };
export const pedirConfirmacion = (citaId: string, comoConfirmar = 'en') => {
  const u = urlPortal('confirmar', citaId);
  return u ? `Por favor confirma tu asistencia ${comoConfirmar} el siguiente enlace:\n${u}?via=whatsapp` : 'Por favor confirma tu asistencia respondiendo este mensaje.';
};
// "… o agendar aquí: <enlace>", solo si hay agenda online
export const ofrecerAgenda = (texto: string) => { const u = urlPortal('agendar'); return u ? `${texto}${u}` : '' };

// ─────────────────────────────────────────────────────────────
// Fechas y horas
// Las columnas inicio/fin/hora_llegada son "timestamp without time zone" (hora local de la clínica),
// por eso se trabajan como texto y no dependen de la zona horaria del navegador.
// ─────────────────────────────────────────────────────────────
export const getLocalDateISO = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
export const getDiasLunesSabado = (d: Date) => {
  const curr = new Date(d); const day = curr.getDay();
  const diff = curr.getDate() - day + (day === 0 ? -6 : 1);
  return Array.from({ length: 6 }, (_, i) => new Date(curr.getFullYear(), curr.getMonth(), diff + i));
};
export const getLunes = (d: Date) => { const date = new Date(d); const day = date.getDay() || 7; date.setDate(date.getDate() - day + 1); date.setHours(0, 0, 0, 0); return date; };
export const tToMins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const minsToT = (m: number) => `${Math.floor(m / 60).toString().padStart(2, '0')}:${(m % 60).toString().padStart(2, '0')}`;
export const getMinsFromDateStr = (dt: string) => { const timePart = dt.includes('T') ? dt.split('T')[1] : dt.split(' ')[1]; return tToMins(timePart.substring(0, 5)); };
export const horaDeStr = (dt?: string | null) => {
  if (!dt) return '';
  const t = dt.replace(' ', 'T').split('T')[1] || '';
  return t.substring(0, 5);
};
export const fechaISODeStr = (dt: string) => dt.replace(' ', 'T').split('T')[0];
export const fechaLocalDeStr = (dt: string) => new Date(fechaISODeStr(dt) + 'T00:00:00');
export const fechaLarga = (iso: string, opciones: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('es-CL', opciones).replace(',', '');
export const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const duracionMinutos = (cita: any) =>
  Math.round((new Date(cita.fin.replace(' ', 'T')).getTime() - new Date(cita.inicio.replace(' ', 'T')).getTime()) / 60000);

// Hora actual en formato local sin zona (así se guarda en columnas "timestamp without time zone")
export const horaLocalAhoraISO = () => {
  const ahora = new Date();
  return new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60000).toISOString().replace('Z', '');
};
// inicio/fin en texto local a partir de fecha + hora + duración
export const rangoCita = (fecha: string, hora: string, duracion: number) => {
  const finDate = new Date(new Date(`${fecha}T${hora}:00`).getTime() + duracion * 60000);
  return {
    inicio: `${fecha}T${hora}:00`,
    fin: `${getLocalDateISO(finDate)}T${String(finDate.getHours()).padStart(2, '0')}:${String(finDate.getMinutes()).padStart(2, '0')}:00`,
  };
};

// Próximo día hábil (la clínica atiende de lunes a sábado: si mañana es domingo, salta al lunes)
export const siguienteDiaHabil = () => {
  const d = new Date(); d.setDate(d.getDate() + 1);
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return getLocalDateISO(d);
};

// ─────────────────────────────────────────────────────────────
// Nombres y avatares
// ─────────────────────────────────────────────────────────────
export const getInitials = (n: string, a: string) => `${n?.charAt(0) || ''}${a?.charAt(0) || ''}`.toUpperCase();
export const nombrePaciente = (p: any) => `${p?.nombre || ''} ${p?.apellido || ''}`.trim();

export const formatNombreDoctor = (nombre: string = '', apellido: string = '') => {
  if (!nombre && !apellido) return 'S/A';
  const primerNombre = nombre.trim().split(' ')[0] || '';
  const dosApellidos = apellido.trim().split(' ').slice(-2).join(' ');
  return `${primerNombre} ${dosApellidos}`.trim();
};
export const buscarDoctor = (profesionales: Profesional[], userId?: string | null) => profesionales.find(p => p.user_id === userId);
export const nombreDoctorCompleto = (profesionales: Profesional[], userId?: string | null) => {
  const d = buscarDoctor(profesionales, userId);
  return d ? `Dr(a). ${d.nombre} ${d.apellido}` : 'nuestro especialista';
};

export const getAvatarColorClass = (name: string) => {
  const styles = [{ bg: 'bg-blue-100', text: 'text-blue-700', border: 'border-blue-500' }, { bg: 'bg-red-100', text: 'text-red-700', border: 'border-red-500' }, { bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-500' }, { bg: 'bg-purple-100', text: 'text-purple-700', border: 'border-purple-500' }, { bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-500' }];
  let hash = 0; for (let i = 0; i < (name || '').length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return styles[Math.abs(hash) % styles.length];
};

// ─────────────────────────────────────────────────────────────
// WhatsApp
// ─────────────────────────────────────────────────────────────
// Normaliza teléfonos chilenos (9 dígitos → 56XXXXXXXXX; 8 dígitos antiguos → 569XXXXXXXX)
export const telefonoWA = (tel?: string | null): string | null => {
  if (!tel) return null;
  const n = String(tel).replace(/\D/g, '');
  if (!n) return null;
  if (n.length === 9) return `56${n}`;
  if (n.length === 8) return `569${n}`;
  return n;
};
// Guarda la pestaña de WhatsApp Web para reutilizarla: cada mensaje nuevo se carga en la misma pestaña
let ventanaWhatsApp: Window | null = null;

export const abrirWhatsApp = (tel: string | null | undefined, mensaje?: string) => {
  const num = telefonoWA(tel);
  if (!num) { toast.error('El paciente no tiene un teléfono válido registrado'); return false; }

  const texto = mensaje ? `&text=${encodeURIComponent(mensaje)}` : '';
  const url = `https://web.whatsapp.com/send?phone=${num}${texto}`;

  if (ventanaWhatsApp && !ventanaWhatsApp.closed) {
    ventanaWhatsApp.location.href = url; // carga el nuevo chat en la misma pestaña
    ventanaWhatsApp.focus();
  } else {
    ventanaWhatsApp = window.open(url, 'whatsapp-clinica');
  }
  return true;
};
// Abre (o enfoca) la pestaña de WhatsApp en el mismo clic, antes de una espera (ej. generar un enlace):
// si se abre después de esperar, el navegador la bloquea como ventana emergente. Luego abrirWhatsApp la reutiliza.
export const prepararVentanaWhatsApp = () => {
  if (ventanaWhatsApp && !ventanaWhatsApp.closed) { ventanaWhatsApp.focus(); return; }
  ventanaWhatsApp = window.open('about:blank', 'whatsapp-clinica');
};
// Formato para guardar en la ficha: +56XXXXXXXXX
export const formatearTelefonoParaGuardar = (tel: string) => {
  const t = tel.trim();
  if (!t) return null;
  const n = t.replace(/\D/g, '');
  if (n.length === 9) return `+56${n}`;
  if (n.length === 11 && n.startsWith('56')) return `+${n}`;
  return t;
};

// Mensaje de recordatorio. Si el paciente tiene varias citas el mismo día, van en un solo mensaje.
// yaConfirmado: el paciente ya confirmó (recordatorio del mismo día) → no se le vuelve a pedir que confirme
export const construirMensajeRecordatorio = (citasPac: any[], profesionales: Profesional[], opciones: { yaConfirmado?: boolean } = {}) => {
  const c0 = citasPac[0];
  const fechaISO = fechaISODeStr(c0.inicio);
  const manana = new Date(); manana.setDate(manana.getDate() + 1);
  const fl = fechaLarga(fechaISO);
  const cuando = fechaISO === getLocalDateISO(new Date())
    ? `HOY ${fl}`
    : fechaISO === getLocalDateISO(manana) ? `MAÑANA ${fl}` : `el día ${capitalizar(fl)}`;

  let m = `Hola ${nombrePaciente(c0.pacientes)}, te escribimos de ${marca().nombre} para recordar `;
  if (citasPac.length === 1) {
    m += `tu cita con el/la ${nombreDoctorCompleto(profesionales, c0.profesional_id)} ${cuando} a las ${horaDeStr(c0.inicio)} hrs.\n\n`;
  } else {
    m += `tus citas de ${cuando}:\n`;
    citasPac.forEach(c => { m += `🕒 ${horaDeStr(c.inicio)} hrs con el/la ${nombreDoctorCompleto(profesionales, c.profesional_id)}\n`; });
    m += `\n`;
  }
  m += lineaDireccion();
  if (opciones.yaConfirmado) {
    m += `¡Te esperamos! Si tienes algún inconveniente, avísanos por este medio.`;
    return variarMensaje(m);
  }
  m += `⚠️ Importante: Debido a la alta demanda de horas, si tu cita no es confirmada el bloque será asignado a otro paciente.\n\n`;
  if (citasPac.length === 1) {
    m += pedirConfirmacion(c0.id);
  } else if (!urlPortal('confirmar')) {
    m += 'Por favor confirma tu asistencia respondiendo este mensaje.';
  } else {
    m += `Por favor confirma tu asistencia en estos enlaces:\n`;
    citasPac.forEach(c => { m += `${horaDeStr(c.inicio)} hrs: ${urlPortal('confirmar', c.id)}?via=whatsapp\n`; });
  }
  return variarMensaje(m);
};

// enlace: link para que el paciente elija su nueva hora solo (opcional, se agrega como alternativa a responder el mensaje)
export const construirMensajeInasistencia = (cita: any, profesionales: Profesional[], opciones: { enlace?: string } = {}) => {
  const fechaISO = fechaISODeStr(cita.inicio);
  const cuando = fechaISO === getLocalDateISO(new Date()) ? 'Hoy' : `El ${fechaLarga(fechaISO)}`;
  const conEnlace = opciones.enlace
    ? `\n\nO si prefieres, puedes elegir tu nueva hora tú mismo en este enlace (dura 7 días):\n${opciones.enlace}`
    : '';
  return variarMensaje(`Hola ${cita.pacientes?.nombre || ''}, te escribimos de ${marca().nombre}. ${cuando} te esperábamos a las ${horaDeStr(cita.inicio)} hrs para tu cita con el/la ${nombreDoctorCompleto(profesionales, cita.profesional_id)} y no pudiste asistir.\n\nEntendemos que pueden surgir imprevistos 🙂 ¿Te gustaría que te busquemos una nueva hora? Respóndenos este mensaje y te ayudamos a reagendar.${conEnlace}\n\n¡Saludos! 🦷`);
};

export const construirMensajeCambioHora = (cita: any, fecha: string, hora: string, profesionalId: string, profesionales: Profesional[]) =>
  variarMensaje(`Hola ${cita.pacientes?.nombre || ''}, te escribimos de ${marca().nombre} para informarte que tu cita fue cambiada para el día ${capitalizar(fechaLarga(fecha))} a las ${hora} hrs con el/la ${nombreDoctorCompleto(profesionales, profesionalId)}.\n\n${lineaDireccion()}${pedirConfirmacion(cita.id)}`);

export const construirMensajeReagendar = (cita: any, url: string, profesionales: Profesional[]) =>
  variarMensaje(`Hola ${cita.pacientes?.nombre || ''}, te escribimos de ${marca().nombre}. Puedes elegir una nueva hora para tu cita con el/la ${nombreDoctorCompleto(profesionales, cita.profesional_id)} en este enlace:\n${url}\n\nEl enlace dura 7 días y sirve una sola vez. Si ningún horario te acomoda, respóndenos por aquí y te ayudamos.`);

export const construirMensajeResena = (cita: any, profesionales?: Profesional[]) => {
  const nombre = cita.pacientes?.nombre || '';
  const doctor = profesionales ? buscarDoctor(profesionales, cita.profesional_id) : undefined;
  const conQuien = doctor ? ` con el/la Dr(a). ${doctor.nombre} ${doctor.apellido}` : '';

  if (!marca().resena) return `Hola ${nombre} ¡Gracias por atenderte${conQuien} en ${marca().nombre}!\n\nSi algo no salió como esperabas, respóndenos este mensaje: queremos saberlo para mejorar.`;
  return `Hola ${nombre} ¡Gracias por atenderte${conQuien} en ${marca().nombre}!\n\n`
    + `¿Nos regalas 30 segundos? Tu opinión en Google ayuda a que más vecinos${marca().comuna ? ` de ${marca().comuna}` : ''} encuentren un dentista de confianza:\n`
    + `${marca().resena}\n\n`
    + `Basta con tocar las estrellas y, si quieres, contar en una frase cómo te atendimos.\n\n`
    + `Si algo no salió como esperabas, respóndenos este mensaje: queremos saberlo para mejorar.\n\n`
    + `¡Gracias por confiar en nosotros!`;
};

// ─────────────────────────────────────────────────────────────
// Reglas clínicas
// ─────────────────────────────────────────────────────────────
export const normalizarTexto = (s?: string | null) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

// Solicitud hecha por la web que aún no se valida (no ocupa hora ni se recuerda)
export const esWebPendiente = (c: any) => c?.estado_confirmacion === 'pendiente' && !!c?.motivo?.includes('Online');

// De qué página llegó la hora web (lo guarda la agenda online en citas.origen)
export const esWebFonasa = (c: any) => String(c?.origen || '').startsWith('fonasa');

// 🦷 Procedimientos que requieren control posterior (se busca en el motivo de la cita)
export const PROCEDIMIENTOS_CON_CONTROL = ['EXTRAC', 'EXODONCIA', 'ENDODONCIA', 'CIRUGIA', 'IMPLANTE', 'INJERTO', 'FRENECTOMIA', 'TERCEROS MOLARES', 'CORDAL', 'GINGIVECTOMIA', 'DESTARTRAJE SUBGINGIVAL'];
export const DIAS_HASTA_CONTROL = 7;
export const DURACION_CONTROL = 15;
export const requiereControl = (motivo?: string | null) => {
  const m = normalizarTexto(motivo);
  if (!m || m.startsWith('CONTROL')) return false;
  return PROCEDIMIENTOS_CON_CONTROL.some(p => m.includes(p));
};

// 📅 Paciente que se iría sin próxima hora: tiene tratamiento pendiente (o un presupuesto reciente por decidir)
// y no tiene otra cita después de esta. Solo se marca en citas de hoy o días pasados.
export const calcularSinProximaHora = (c: any, cont: Continuidad | undefined, hoyISO: string): SinProximaHora | null => {
  if (!cont || !c?.paciente_id || ['cancelada', 'no_asiste'].includes(c.estado)) return null;
  if (fechaISODeStr(c.inicio) > hoyISO) return null;
  if (cont.futuras.some(f => f.id !== c.id && f.inicio > c.inicio)) return null;
  if (cont.pendientes > 0) {
    const n = cont.pendientes;
    return {
      motivo: 'pendientes',
      texto: `${n} ${n === 1 ? 'prestación pendiente' : 'prestaciones pendientes'}${cont.tratamiento ? ` · ${cont.tratamiento}` : ''}`,
      sugerencia: (cont.proxima || 'Continuar tratamiento').toUpperCase(),
      doctorId: cont.doctorId,
    };
  }
  if (cont.presupuestoPorDecidir) {
    return {
      motivo: 'presupuesto',
      texto: `Presupuesto por decidir · ${cont.presupuestoPorDecidir}`,
      sugerencia: `INICIO ${cont.presupuestoPorDecidir}`.toUpperCase(),
      doctorId: null,
    };
  }
  return null;
};
// Paciente que ya está o estuvo en la clínica hoy (el momento de agendarle antes de que se vaya)
export const ESTADOS_EN_CLINICA = ['en_espera', 'atendiendose', 'atendido'];
// Enlace para que el paciente elija otra hora: no aplica si ya llegó o ya se atendió
export const puedeEnviarEnlaceReagendar = (c: any) => !!c?.paciente_id && !!c?.profesional_id && !ESTADOS_EN_CLINICA.includes(c.estado);

// ⚠️ Palabras que se destacan como alerta médica
export const PALABRAS_ALERTA = ['ALERG', 'ANTICOAG', 'SINTROM', 'NEOSINTROM', 'WARFARIN', 'ASPIRINA', 'CLOPIDOGREL', 'DIABET', 'HIPERTENS', 'EMBARAZ', 'CARDI', 'MARCAPASO', 'EPILEP', 'CONVULS', 'ASMA', 'VIH', 'HEPATIT', 'BIFOSFONAT', 'HEMOFIL', 'RADIOTERAP', 'QUIMIOTERAP', 'INFARTO', 'TRASPLANT', 'RENAL'];
export const esAlertaMedica = (txt?: string | null) => {
  const t = normalizarTexto(txt);
  return !!t && PALABRAS_ALERTA.some(p => t.includes(p));
};
// "No", "Niega", "Ninguna"… no son alertas
export const esRespuestaNegativa = (txt?: string | null) => {
  const t = normalizarTexto(txt).trim().replace(/[.\s]+$/, '');
  return !t || ['NO', 'NIEGA', 'NINGUNA', 'NINGUNO', 'SIN', 'N/A', 'NA', '-', 'NO REFIERE', 'NO TIENE', 'NADA', 'NIEGA TODO', 'SIN ANTECEDENTES'].includes(t)
    || t.startsWith('NO ') || t.startsWith('NIEGA') || t.startsWith('SIN ANTECEDENTES');
};

export const calcularEdad = (fechaNac?: string | null) => {
  if (!fechaNac) return null;
  const n = new Date(fechaNac + 'T00:00:00'); const h = new Date();
  let e = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) e--;
  return e >= 0 && e < 130 ? e : null;
};

// 🚦 Semáforo de sala de espera (minutos desde que se marcó la llegada)
export const SEMAFORO_NARANJA_MIN = 15;
export const SEMAFORO_ROJO_MIN = 20;
export const minutosDesde = (dt: string | null | undefined, ahoraMs: number) => {
  if (!dt) return null;
  const t = new Date(dt.replace(' ', 'T').replace(/(Z|[+-]\d{2}:?\d{2})$/, '')).getTime();
  if (isNaN(t)) return null;
  return Math.max(0, Math.floor((ahoraMs - t) / 60000));
};
export type NivelSemaforo = 'verde' | 'naranja' | 'rojo' | null;
export const nivelSemaforo = (min: number | null): NivelSemaforo =>
  min === null ? null : min >= SEMAFORO_ROJO_MIN ? 'rojo' : min >= SEMAFORO_NARANJA_MIN ? 'naranja' : 'verde';
export const claseBadgeSemaforo = (n: NivelSemaforo) =>
  n === 'rojo' ? 'bg-red-600 text-white animate-pulse' : n === 'naranja' ? 'bg-orange-500 text-white' : 'bg-amber-100 text-amber-800';

// 📵 Inasistencias (últimos 12 meses)
export const MESES_INASISTENCIAS = 12;
export const estiloInasistencias = (n: number) =>
  n >= 3 ? 'bg-red-600 text-white border-red-700' : n === 2 ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-700 border-amber-200';

export const escapeHtml = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// Quita caracteres que rompen el filtro .or() de PostgREST
export const limpiarParaFiltro = (s: string) => s.replace(/[,()*%\\"']/g, '');

// Nombres guardados en MAYÚSCULAS (importados de Dentalink) se muestran como nombre propio: "MARÍA DE LA CRUZ" → "María de la Cruz".
// "S/N" y siglas de una letra quedan igual.
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do', 'van', 'von']);
export const nombrePropio = (texto?: string | null) => {
  if (!texto) return '';
  let primera = true;
  return texto.replace(/\p{L}+/gu, (palabra) => {
    const minus = palabra.toLocaleLowerCase('es-CL');
    const fuera = !primera && PARTICULAS.has(minus);
    primera = false;
    return fuera ? minus : minus.charAt(0).toLocaleUpperCase('es-CL') + minus.slice(1);
  });
};

// Convenio y tramo Fonasa del paciente, para destacarlos en las tarjetas de la agenda
export const convenioDe = (p: any): string | null => {
  const v = String(p?.prevision || '').trim()
  return v && !/^(sin convenio|particular|ninguno|ninguna|-|no informado)$/i.test(v) ? v : null
}
export const tramoFonasaDe = (p: any): string | null => (p?.tramo_fonasa ? String(p.tramo_fonasa).toUpperCase() : null)

export function ChipsPrevision({ paciente, compacto = false }: { paciente: any; compacto?: boolean }) {
  const convenio = convenioDe(paciente)
  const tramo = tramoFonasaDe(paciente)
  if (!convenio && !tramo) return null
  const base = compacto
    ? 'inline-flex items-center gap-0.5 rounded px-1 py-px text-[9px] md:text-[10px] font-bold leading-none whitespace-nowrap'
    : 'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-bold whitespace-nowrap shadow-sm'
  return (
    <>
      {tramo && <span className={`${base} bg-sky-600 text-white`} title={`Fonasa tramo ${tramo}`}>{compacto ? `F-${tramo}` : `Fonasa ${tramo}`}</span>}
      {convenio && <span className={`${base} bg-violet-600 text-white max-w-full`} title={`Convenio: ${convenio}`}><span className="truncate">{compacto ? (convenio.length > 14 ? convenio.slice(0, 13) + '…' : convenio) : `Convenio: ${convenio}`}</span></span>}
    </>
  )
}
