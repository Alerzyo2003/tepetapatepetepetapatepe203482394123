// Liquidación en curso de un doctor (lo que se le debe desde su último cierre).
//
// Regla:
// - Prestación de presupuesto: cuando queda 100% pagada (tolerancia $1) y realizada, el doctor recibe
//   su % de contrato sobre el PRECIO TOTAL de la prestación, en una sola línea. Da igual si hubo abonos
//   antes (en Dentalink o en meses anteriores). Entra en la liquidación en curso si el pago que la
//   completó es posterior al último cierre.
// - Convenios en cuotas (sindicatos): cada cuota pagada después del último cierre, con su %.
// - Atenciones directas: las realizadas después del último cierre.
// - Si la prestación tiene monto_clinica (ej: Rx incluidas en Fonasa), ese monto es de la clínica y el % se calcula sobre el resto.
// - Prestaciones anuladas: si el doctor ya la había cobrado, no se le descuenta y sigue en el detalle de ese cierre.
//   Si administración decidió que la cobra igual, entra en la liquidación en curso con la fecha en que se anuló.
// Las liquidaciones ya cerradas no se recalculan.

import { supabase } from '@/lib/supabase'

const ms = (f: any) => (f ? new Date(String(f).replace(' ', 'T')).getTime() : 0)
const ESTADOS_TERMINADO = ['realizado', 'atendido', 'terminado', 'finalizado', 'completado']
const itemDe = (pago: any) => (Array.isArray(pago.presupuesto_items) ? pago.presupuesto_items[0] : pago.presupuesto_items) || null

// Momento en que se cerró la última liquidación (hasta el corte). null = nunca se ha liquidado.
export function ultimoCierre(cierres: any[], corte: string): string | null {
  let ultimo: number | null = null
  let valor: string | null = null
  for (const c of cierres) {
    let f = c.fecha_pago
    if (!f && c.periodo_hasta) f = `${c.periodo_hasta} 23:59:59`
    const t = ms(f)
    if (!t || t > ms(corte)) continue
    if (ultimo === null || t > ultimo) { ultimo = t; valor = f }
  }
  return valor
}

// Monto fijo que se queda la clínica antes del % del doctor (ej: endodoncias Fonasa: 3 Rx = $10.500).
// El doctor cobra su % sobre (precio - monto_clinica).
export const montoClinica = (item: any) => Math.max(0, Number(item?.monto_clinica || 0))

const pctItem = (item: any, pctDoctor: number) => {
  if (item?.tipo_reparto === 'doctor') return 1
  if (item?.tipo_reparto === 'clinica') return 0
  if (item?.tipo_reparto === 'forzado') return Number(item?.porcentaje_forzado || 0) / 100
  return pctDoctor
}

type Opciones = {
  pagos: any[]              // pagos vigentes del doctor hasta el corte, con presupuesto_items y pacientes embebidos
  pagosPosteriores?: any[]  // pagos vigentes posteriores al corte (para saber si a la fecha de corte ya estaba al 100%)
  atenciones?: any[]        // atenciones directas ya formateadas (con fecha y honorario)
  pctDoctor: number         // 0..1
  esEnCuotas: (prevision: any) => boolean
  desde: string | null      // último cierre (exclusivo)
  realizadoEn?: Map<string, string> // prestación → fecha en que quedó realizada al 100% (primera evolución al 100%)
  corte: string             // fin del período consultado (inclusivo)
  anuladas?: any[]          // de honorariosDeAnuladas()
}

export function liquidacionEnCurso({ pagos, pagosPosteriores = [], atenciones = [], pctDoctor, esEnCuotas, desde, corte, realizadoEn, anuladas = [] }: Opciones) {
  const desdeMs = desde ? ms(desde) : -Infinity
  const corteMs = ms(corte)
  const lineas: any[] = []

  for (const a of atenciones) {
    const t = ms(a.fecha)
    if (t > desdeMs && t <= corteMs) lineas.push(a)
  }

  for (const a of anuladas) {
    const t = ms(a.honorario_fecha)
    if (t <= desdeMs || t > corteMs) continue
    const precio = Number(a.precio || 0)
    lineas.push({
      id_origen: `anulada-${a.id}`, tratamiento_id: a.item_id || a.id, presupuesto_id: a.presupuesto_id, paciente_id: a.paciente_id,
      paciente: a.paciente || 'Paciente', prestacion: `${a.prestacion} (anulada el ${new Date(a.creado_en).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })})`,
      tipo: 'Abono Plan', fecha: a.honorario_fecha, diente: a.diente_id, estaEvolucionado: true, paymentStatus: 'paid', costoTotalPrestacion: precio, pagadoTotalPrestacion: precio,
      montoPago: precio, descuentoLab: 0, imponible: precio, honorario: Number(a.honorario || 0), esReembolso: false, convenio: '', anulada: true,
    })
  }

  const pagadoDespues = new Map<string, number>()
  for (const p of pagosPosteriores) {
    const id = p.item_id || itemDe(p)?.id
    if (id && ms(p.fecha_pago) > corteMs) pagadoDespues.set(id, (pagadoDespues.get(id) || 0) + Number(p.monto || 0))
  }

  // Agrupar por prestación
  const porItem = new Map<string, { item: any; pagos: any[] }>()
  for (const pago of pagos) {
    const item = itemDe(pago)
    if (!item?.id || ms(pago.fecha_pago) > corteMs) continue
    const g = porItem.get(item.id) || { item, pagos: [] }
    g.pagos.push(pago)
    porItem.set(item.id, g)
  }

  for (const { item, pagos: ps } of porItem.values()) {
    const precio = Number(item.precio_pactado || 0)
    if (!(precio > 0)) continue
    const terminado = ESTADOS_TERMINADO.includes(String(item.estado || '').toLowerCase())
    const pct = pctItem(item, pctDoctor)
    const costoLab = Number(item.costo_laboratorio || 0)
    const reembolsaLab = Boolean(item.lab_pagado_por_dr)
    const paraClinica = Math.min(precio, montoClinica(item))
    const fraccionDoctor = (precio - paraClinica) / precio
    const paciente = ps[0]?.pacientes
    const nombrePaciente = paciente ? `${paciente.nombre} ${paciente.apellido}` : 'Paciente'
    const base = {
      paciente: nombrePaciente,
      prestacion: item.nombre_prestacion || 'Prestación',
      tipo: 'Abono Plan',
      paciente_id: ps[0]?.paciente_id,
      presupuesto_id: item.presupuesto_id,
      tratamiento_id: item.id,
      estaEvolucionado: terminado,
      paymentStatus: 'paid',
      costoTotalPrestacion: precio,
      pagadoTotalPrestacion: Number(item.abonado || 0),
      diente: item.diente_id,
      cara: item.cara,
      observacion: item.observacion,
      esReembolso: reembolsaLab,
      convenio: paciente?.prevision || '',
    }

    if (esEnCuotas(paciente?.prevision)) {
      // Convenio en cuotas: cada cuota en su fecha
      for (const p of ps) {
        const t = ms(p.fecha_pago)
        if (t <= desdeMs) continue
        const monto = Math.max(0, Number(p.monto || 0))
        const lab = costoLab * Math.min(1, monto / precio)
        lineas.push({
          ...base,
          id_origen: p.id,
          fecha: p.fecha_pago,
          montoPago: monto,
          descuentoLab: lab,
          imponible: monto * fraccionDoctor,
          honorario: terminado ? monto * fraccionDoctor * pct + (reembolsaLab ? lab : 0) : 0,
        })
      }
      continue
    }

    // Prestación normal: una sola línea cuando queda 100% pagada y realizada
    const abonadoAlCorte = Number(item.abonado || 0) - (pagadoDespues.get(item.id) || 0)
    if (abonadoAlCorte < precio - 1 || !terminado) continue
    const ultimo = ps.reduce((a: any, b: any) => (ms(b.fecha_pago) >= ms(a.fecha_pago) ? b : a))
    // Queda lista para liquidar cuando se cumplen las dos cosas: 100% pagada y realizada.
    // (Si se pagó por adelantado y se realizó después de un cierre, entra en la liquidación siguiente.)
    const realizada = realizadoEn?.get(item.id)
    const fechaLista = Math.max(ms(ultimo.fecha_pago), realizada ? ms(realizada) : 0)
    if (fechaLista > corteMs) continue // a la fecha de corte todavía no estaba realizada
    if (fechaLista <= desdeMs) continue // quedó lista antes del último cierre: ya liquidada
    lineas.push({
      ...base,
      id_origen: ultimo.id,
      fecha: new Date(fechaLista).toISOString(),
      montoPago: precio,
      descuentoLab: costoLab,
      imponible: precio - paraClinica,
      honorario: (precio - paraClinica) * pct + (reembolsaLab ? costoLab : 0),
    })
  }

  return lineas.filter(l => l.honorario > 0).sort((a, b) => ms(a.fecha) - ms(b.fecha))
}

// Pagos vigentes posteriores al corte (solo para saber cuánto se pagó después), paginado
export async function pagosPosterioresAlCorte(supabase: any, corte: string) {
  const filas: any[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('pagos')
      .select('id, item_id, monto, fecha_pago')
      .not('item_id', 'is', null)
      .gt('fecha_pago', corte)
      .or('estado.is.null,estado.neq.Anulado')
      .order('id')
      .range(desde, desde + 999)
    if (error) throw error
    if (!data?.length) break
    filas.push(...data)
    if (data.length < 1000) break
  }
  return filas
}

// Prestaciones anuladas que el doctor ya había cobrado o que cobra igual. Sin doctor: todas (solo administración).
export async function honorariosDeAnuladas(doctorId?: string): Promise<any[]> {
  const { data, error } = await supabase.rpc('honorarios_de_anuladas', { p_doctor: doctorId || null })
  if (error) { console.error('honorariosDeAnuladas', error); return [] }
  return data || []
}

// Fecha en que cada prestación quedó realizada al 100% (la PRIMERA evolución al 100%, para que
// re-evolucionar una prestación ya terminada no la mueva de mes). Evoluciones anuladas no cuentan.
export async function fechasRealizacion(supabase: any): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('evoluciones')
      .select('id, fecha_registro, estado, prestaciones')
      .not('prestaciones', 'is', null)
      .order('id')
      .range(desde, desde + 999)
    if (error) { console.error('fechasRealizacion', error); break } // sin acceso: se usa solo la fecha del último pago
    if (!data?.length) break
    for (const e of data) {
      if (e.estado === 'anulada' || !Array.isArray(e.prestaciones)) continue
      for (const p of e.prestaciones) {
        if (!p?.id || p.anulada || Number(p.avance || 0) < 100) continue
        const prev = mapa.get(p.id)
        if (!prev || ms(e.fecha_registro) < ms(prev)) mapa.set(p.id, e.fecha_registro)
      }
    }
    if (data.length < 1000) break
  }
  return mapa
}

// Detalle de cada liquidación cerrada con la regla actual: lo que quedó listo entre el cierre anterior y ese cierre.
// Solo se usa si cuadra con el monto pagado (±$2); si no cuadra (cierres hechos con la regla antigua) devuelve null
// para ese cierre y la página usa el cálculo antiguo.
export function detalleDeCierres(cierres: any[], opciones: Omit<Opciones, 'desde' | 'corte'>): Map<string, any[] | null> {
  const orden = [...cierres]
    .map(c => ({ c, f: c.fecha_pago || (c.periodo_hasta ? `${c.periodo_hasta} 23:59:59` : null) }))
    .filter(x => x.f)
    .sort((a, b) => ms(a.f) - ms(b.f))
  const res = new Map<string, any[] | null>()
  let desde: string | null = null
  for (const { c, f } of orden) {
    const lineas = liquidacionEnCurso({ ...opciones, desde, corte: f })
    const total = lineas.reduce((acc, l) => acc + Number(l.honorario || 0), 0)
    res.set(c.id, Math.abs(total - Number(c.monto_total || 0)) <= 2 ? lineas : null)
    desde = f
  }
  return res
}
