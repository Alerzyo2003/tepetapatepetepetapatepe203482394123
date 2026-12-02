// Consultas a Supabase compartidas por la agenda
import { supabase } from '@/lib/supabase'
import { conWhatsAppClinica } from '@/lib/mensajes'
import { toast } from 'sonner'
import {
  abrirWhatsApp, construirMensajeInasistencia, esWebPendiente, getLocalDateISO, horaLocalAhoraISO, MESES_INASISTENCIAS,
  prepararVentanaWhatsApp, telefonoWA, URL_REAGENDAR,
} from './utils'
import type { Continuidad, FinanzasPaciente, Inasistencia, Profesional } from './types'

// Suma presupuestos aprobados por paciente: total, abonado, deuda y deuda de lo ya realizado
export async function obtenerFinanzasPacientes(pacienteIds: string[]) {
  const finanzas: Record<string, FinanzasPaciente> = {};
  pacienteIds.forEach(id => finanzas[id] = { total: 0, abonado: 0, deuda: 0, deuda_realizada: 0 });
  if (pacienteIds.length === 0) return finanzas;

  const { data: presups } = await supabase.from('presupuestos').select('id, paciente_id').in('paciente_id', pacienteIds).eq('aprobado', true);
  const presupPaciente: Record<string, string> = {};
  presups?.forEach((p: any) => { presupPaciente[p.id] = p.paciente_id; });
  const presupsIds = Object.keys(presupPaciente);
  if (presupsIds.length === 0) return finanzas;

  const { data: items } = await supabase.from('presupuesto_items').select('presupuesto_id, precio_pactado, abonado, estado').in('presupuesto_id', presupsIds).neq('estado', 'cancelada');
  items?.forEach((item: any) => {
    const pacId = presupPaciente[item.presupuesto_id];
    if (!pacId || !finanzas[pacId]) return;
    const precio = Number(item.precio_pactado || 0);
    const abono = Number(item.abonado || 0);
    const deudaItem = precio - abono;
    finanzas[pacId].total += precio;
    finanzas[pacId].abonado += abono;
    finanzas[pacId].deuda += deudaItem;
    if (item.estado === 'realizado' && deudaItem > 0) finanzas[pacId].deuda_realizada += deudaItem;
  });
  return finanzas;
}

// ─────────────────────────────────────────────────────────────
// Continuidad: ¿el paciente ya tiene su próxima hora? ¿tiene tratamiento pendiente?
// ─────────────────────────────────────────────────────────────
const ESTADOS_ITEM_REALIZADO = ['realizado', 'atendido', 'terminado', 'completado', 'finalizado'];
const DIAS_PRESUPUESTO_POR_DECIDIR = 45;
// Solo cuentan tratamientos activos: presupuesto de los últimos 3 meses o con alguna evolución en los últimos 3 meses
// (los traídos de Dentalink solo cuentan si se han evolucionado en la app en ese tiempo)
const MESES_TRATAMIENTO_ACTIVO = 3;
const fechaEvolucion = (it: any) => {
  const m = String(it?.nombre_prestacion || '').match(/EvoFec:\s*([^|]+)/) || String(it?.observacion || '').match(/EvoFec:\s*([^|]+)/);
  const t = m ? new Date(m[1].trim()).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};
const lotes = <T,>(xs: T[], n = 150) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const nombreItem = (it: any) => String(it?.nombre_prestacion || '').split('|')[0].trim();
const itemPendiente = (it: any) => {
  const e = String(it?.estado || '').toLowerCase().trim();
  if (/cancel|anul/.test(e)) return false;
  return !ESTADOS_ITEM_REALIZADO.includes(e) && Number(it?.progreso || 0) < 100;
};
const presupuestoCerrado = (p: any) => /^finaliz|anul|cancel/.test(String(p?.estado || '').toLowerCase().trim());
const fechaPresupuesto = (p: any) => {
  const fechas = [p?.fecha_creacion, p?.created_at].map(f => (f ? new Date(String(f).replace(' ', 'T')).getTime() : NaN)).filter(n => !Number.isNaN(n));
  return fechas.length ? Math.min(...fechas) : null;
};

export async function obtenerContinuidad(pacienteIds: string[], desdeISO: string): Promise<Record<string, Continuidad>> {
  const mapa: Record<string, Continuidad> = {};
  pacienteIds.forEach(id => mapa[id] = { futuras: [], pendientes: 0, tratamiento: null, proxima: null, doctorId: null, presupuestoPorDecidir: null });
  if (pacienteIds.length === 0) return mapa;

  try {
    const [citasRes, presRes] = await Promise.all([
      Promise.all(lotes(pacienteIds).map(l => supabase.from('citas').select('id, paciente_id, inicio')
        .in('paciente_id', l).gte('inicio', `${desdeISO}T00:00:00`).not('estado', 'in', '(cancelada,no_asiste)')
        .order('inicio', { ascending: true }).range(0, 4999))),
      Promise.all(lotes(pacienteIds).map(l => supabase.from('presupuestos')
        .select('id, paciente_id, id_dentalink, nombre_tratamiento, aprobado, total_abonado, estado, created_at, fecha_creacion')
        .in('paciente_id', l).range(0, 4999))),
    ]);
    for (const r of [...citasRes, ...presRes]) if (r.error) throw r.error;

    citasRes.flatMap(r => r.data || []).forEach((c: any) => { mapa[c.paciente_id]?.futuras.push({ id: c.id, inicio: c.inicio }); });

    // Presupuestos que importan: los aprobados o con abono (tratamiento en curso) y los recientes sin aprobar
    const limite = Date.now() - DIAS_PRESUPUESTO_POR_DECIDIR * 86_400_000;
    const presups = presRes.flatMap(r => r.data || []).filter((p: any) => !presupuestoCerrado(p));
    const enCurso = presups.filter((p: any) => p.aprobado === true || Number(p.total_abonado || 0) > 0);
    const porDecidir = presups.filter((p: any) => !(p.aprobado === true || Number(p.total_abonado || 0) > 0) && !p.id_dentalink && (fechaPresupuesto(p) ?? 0) >= limite);
    const porId = new Map<string, any>([...enCurso, ...porDecidir].map((p: any) => [p.id, p]));
    if (porId.size === 0) return mapa;

    const itemsRes = await Promise.all(lotes([...porId.keys()]).map(l => supabase.from('presupuesto_items')
      .select('presupuesto_id, nombre_prestacion, observacion, estado, progreso, profesional_id')
      .in('presupuesto_id', l).range(0, 9999)));
    for (const r of itemsRes) if (r.error) throw r.error;

    const items = itemsRes.flatMap(r => r.data || []);
    const limiteActivo = new Date(); limiteActivo.setMonth(limiteActivo.getMonth() - MESES_TRATAMIENTO_ACTIVO);
    const conMovimiento = new Set(items.filter((it: any) => (fechaEvolucion(it) ?? 0) >= limiteActivo.getTime()).map((it: any) => it.presupuesto_id));
    const activo = (p: any) => conMovimiento.has(p.id) || (!p.id_dentalink && (fechaPresupuesto(p) ?? 0) >= limiteActivo.getTime());

    const conItems = new Set<string>();
    items.forEach((it: any) => {
      const p = porId.get(it.presupuesto_id);
      const m = p && mapa[p.paciente_id];
      if (!m || !itemPendiente(it)) return;
      conItems.add(p.id);
      if (!enCurso.includes(p) || !activo(p)) return;
      m.pendientes += 1;
      if (!m.proxima) {
        m.proxima = nombreItem(it) || null;
        m.tratamiento = p.nombre_tratamiento || null;
        m.doctorId = it.profesional_id || null;
      }
    });
    porDecidir.forEach((p: any) => {
      const m = mapa[p.paciente_id];
      if (m && !m.presupuestoPorDecidir && conItems.has(p.id)) m.presupuestoPorDecidir = p.nombre_tratamiento || 'Tratamiento';
    });
  } catch (e) {
    console.error('No se pudo revisar la próxima hora de los pacientes', e);
  }
  return mapa;
}

// ─────────────────────────────────────────────────────────────
// Inasistencias del período: quién faltó y si ya tiene (o tuvo) otra hora después
// ─────────────────────────────────────────────────────────────
export async function obtenerInasistencias(diasAtras: number, profesionalId: string | null): Promise<Inasistencia[]> {
  const desde = new Date(); desde.setDate(desde.getDate() - diasAtras);
  const desdeISO = `${getLocalDateISO(desde)}T00:00:00`;

  let q = supabase.from('citas').select('*, pacientes(*)')
    .eq('estado', 'no_asiste').gte('inicio', desdeISO).lte('inicio', horaLocalAhoraISO())
    .order('inicio', { ascending: false }).range(0, 1999);
  if (profesionalId) q = q.eq('profesional_id', profesionalId);
  const { data: faltas, error } = await q;
  if (error) throw error;

  // Una fila por paciente: su última falta y cuántas veces faltó
  const porPaciente = new Map<string, Inasistencia>();
  const faltaDe = new Map<string, string>(); // cita a la que faltó → paciente
  (faltas || []).forEach((c: any) => {
    if (!c.paciente_id) return;
    faltaDe.set(c.id, c.paciente_id);
    const actual = porPaciente.get(c.paciente_id);
    if (actual) actual.veces += 1;
    else porPaciente.set(c.paciente_id, { cita: c, veces: 1, siguiente: null, contacto: null, correo: null });
  });

  // Los que ya se reagendaron solos con el enlace (WhatsApp o correo) no aparecen en la lista
  const idsFaltas = [...faltaDe.keys()];
  const [usadosRes, correosRes] = await Promise.all([
    Promise.all(lotes(idsFaltas).map(l => supabase.from('reagendamiento_enlaces').select('cita_id').eq('estado', 'usado').in('cita_id', l))),
    Promise.all(lotes(idsFaltas).map(l => supabase.from('correos_enviados').select('cita_id, estado, creado_en')
      .eq('tipo', 'reagendar_inasistencia').in('cita_id', l).order('creado_en', { ascending: false }))),
  ]);
  usadosRes.forEach(r => (r.error ? [] : r.data || []).forEach((u: any) => {
    const pid = faltaDe.get(u.cita_id);
    if (pid && porPaciente.get(pid)?.cita.id === u.cita_id) porPaciente.delete(pid); // solo si fue el enlace de su última falta
  }));
  // Último correo con enlace por esa falta (para ver a quién se le mandó y a quién no se pudo)
  correosRes.forEach(r => (r.error ? [] : r.data || []).forEach((k: any) => {
    const f = porPaciente.get(faltaDe.get(k.cita_id) || '');
    if (f && (!f.correo || String(k.creado_en) > f.correo.creado_en)) f.correo = { estado: k.estado, creado_en: k.creado_en };
  }));

  const ids = [...porPaciente.keys()];
  if (ids.length === 0) return [];

  const [despuesRes, contactosRes] = await Promise.all([
    Promise.all(lotes(ids).map(l => supabase.from('citas').select('paciente_id, inicio, estado, profesional_id')
      .in('paciente_id', l).gt('inicio', desdeISO).not('estado', 'in', '(cancelada,no_asiste)')
      .order('inicio', { ascending: true }).range(0, 4999))),
    Promise.all(lotes(ids).map(l => supabase.from('seguimiento_contactos').select('paciente_id, resultado, created_at')
      .eq('lista', 'no_asistio').in('paciente_id', l).gte('created_at', desde.toISOString())
      .order('created_at', { ascending: false }))),
  ]);
  for (const r of despuesRes) if (r.error) throw r.error;

  despuesRes.flatMap(r => r.data || []).forEach((c: any) => {
    const f = porPaciente.get(c.paciente_id);
    if (f && !f.siguiente && String(c.inicio) > String(f.cita.inicio)) f.siguiente = { inicio: c.inicio, estado: c.estado, profesional_id: c.profesional_id };
  });
  // El historial de contactos es opcional (si la tabla no existe, simplemente no se muestra)
  contactosRes.forEach(r => (r.error ? [] : r.data || []).forEach((k: any) => {
    const f = porPaciente.get(k.paciente_id);
    if (f && !f.contacto && String(k.created_at) >= String(f.cita.inicio).slice(0, 10)) f.contacto = { resultado: k.resultado, created_at: k.created_at };
  }));

  return [...porPaciente.values()];
}

// Cuenta las citas marcadas "No asistió" de cada paciente en los últimos 12 meses
export async function contarInasistencias(pacienteIds: string[]) {
  const mapa: Record<string, number> = {};
  if (pacienteIds.length === 0) return mapa;
  const desde = new Date(); desde.setMonth(desde.getMonth() - MESES_INASISTENCIAS);
  const { data, error } = await supabase.from('citas').select('paciente_id')
    .in('paciente_id', pacienteIds).eq('estado', 'no_asiste')
    .gte('inicio', `${getLocalDateISO(desde)}T00:00:00`)
    .range(0, 4999);
  if (error) { console.error('Error contando inasistencias', error); return mapa; }
  (data || []).forEach((c: any) => { mapa[c.paciente_id] = (mapa[c.paciente_id] || 0) + 1; });
  return mapa;
}

// Marca que el recordatorio se envió (solo 'pendiente' → 'enviado', nunca baja un 'confirmado').
// Las solicitudes web sin validar se excluyen para no "aprobarlas" por accidente.
export async function marcarRecordatorioEnviado(citas: any[]) {
  const ids = citas.filter(c => !esWebPendiente(c)).map(c => c.id);
  if (ids.length === 0) return;
  const { error } = await supabase.from('citas').update({ estado_confirmacion: 'enviado' }).in('id', ids).eq('estado_confirmacion', 'pendiente');
  if (error) console.error('No se pudo marcar el recordatorio como enviado', error);
}

// ─────────────────────────────────────────────────────────────
// Enlace para que el paciente reagende su hora
// ─────────────────────────────────────────────────────────────
export async function obtenerEnlaceActivo(citaId: string): Promise<{ created_at: string } | null> {
  const { data, error } = await supabase.from('reagendamiento_enlaces').select('created_at')
    .eq('cita_id', citaId).eq('estado', 'activo').gt('expira_en', new Date().toISOString()).maybeSingle();
  if (error) console.error('No se pudo revisar el enlace activo', error);
  return data;
}

export async function generarEnlaceReagendar(citaId: string): Promise<{ ok: true; token: string; reemplazo_anterior: boolean } | { ok: false; codigo: string }> {
  const { data, error } = await supabase.rpc('generar_enlace_reagendamiento', { p_cita_id: citaId });
  if (error) { console.error('No se pudo generar el enlace', error); return { ok: false, codigo: 'error' }; }
  return data;
}

// ─────────────────────────────────────────────────────────────
// WhatsApp por inasistencia (modal "No asistieron", tarjeta de la cita, aviso al marcar "No asiste" y Vista Diaria)
// ─────────────────────────────────────────────────────────────
// Preferencia "incluir el enlace para reagendar" (se marca en el modal No asistieron; por defecto, sí)
const CLAVE_ENLACE_INASISTENCIA = 'inasistencias_incluir_enlace';
export const leerIncluirEnlaceInasistencia = () => { try { return localStorage.getItem(CLAVE_ENLACE_INASISTENCIA) !== 'no'; } catch { return true; } };
export const guardarIncluirEnlaceInasistencia = (v: boolean) => { try { localStorage.setItem(CLAVE_ENLACE_INASISTENCIA, v ? 'si' : 'no'); } catch {} };

// Preferencia "estoy enviando desde el número de avisos (bot)": el mensaje lleva al paciente al WhatsApp real de la clínica.
// Se marca en el modal No asistieron y vale para todos los WhatsApp de inasistencia de este computador (por defecto, no).
const CLAVE_NUMERO_BOT = 'whatsapp_desde_numero_bot';
export const leerDesdeNumeroBot = () => { try { return localStorage.getItem(CLAVE_NUMERO_BOT) === 'si'; } catch { return false; } };
export const guardarDesdeNumeroBot = (v: boolean) => { try { localStorage.setItem(CLAVE_NUMERO_BOT, v ? 'si' : 'no'); } catch {} };

// Abre WhatsApp con el mensaje de inasistencia y, si corresponde, el enlace para que el paciente elija su nueva hora.
// Llamarla directo desde el clic: la pestaña se abre antes de crear el enlace para que el navegador no la bloquee.
export async function enviarWhatsAppInasistencia(cita: any, profesionales: Profesional[], conEnlace = leerIncluirEnlaceInasistencia(), desdeBot = leerDesdeNumeroBot()) {
  if (!telefonoWA(cita?.pacientes?.telefono)) { toast.error('El paciente no tiene un teléfono válido registrado'); return { enviado: false, conEnlace: false }; }
  let enlace: string | undefined;
  if (conEnlace) {
    prepararVentanaWhatsApp();
    const r = await generarEnlaceReagendar(cita.id);
    if (r.ok) enlace = `${URL_REAGENDAR}/${r.token}`;
    else toast.warning('No se pudo crear el enlace para reagendar: el mensaje va sin enlace.');
  }
  const mensaje = construirMensajeInasistencia(cita, profesionales, { enlace });
  const enviado = abrirWhatsApp(cita.pacientes?.telefono, desdeBot ? conWhatsAppClinica(mensaje, 'Hola, me escribieron de Clínica Dignidad para reagendar mi hora') : mensaje);
  return { enviado, conEnlace: !!enlace };
}

export async function registrarAuditoria(usuarioId: string | null, accion: string, tabla: string, detalles: string) {
  const { error } = await supabase.from('auditoria_clinica').insert([{ usuario_id: usuarioId, accion, tabla, detalles }]);
  if (error) console.error('No se pudo registrar la auditoría', error);
}
