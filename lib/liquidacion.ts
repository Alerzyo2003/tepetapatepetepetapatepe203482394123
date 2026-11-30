// Regla de liquidación de prestaciones de presupuesto (no convenios en cuotas):
// el honorario de una prestación se libera recién cuando queda pagada al 100% y realizada.
// Por eso todos sus pagos se liquidan en la fecha en que se cumplió eso (el último pago o la
// evolución, lo que ocurra después), y no en la fecha de cada abono. Así un abono antiguo de una
// prestación que se terminó de pagar después no "consume" liquidaciones cerradas de meses anteriores.

const ms = (f: any) => (f ? new Date(String(f).replace(' ', 'T')).getTime() : 0)

export type InfoItemLiquidacion = { ultimoPago: number; ultimoPagoId: string | null; sumaPagos: number; pagadoDespues: number; evolucion: number }

const itemDePago = (pago: any) => (Array.isArray(pago.presupuesto_items) ? pago.presupuesto_items[0] : pago.presupuesto_items) || null

// Fecha de evolución que queda guardada en el nombre de la prestación ("EvoFec: 2026-11-02T11:52:24.189Z"); se toma la última
export function fechaEvolucion(nombre: any): number {
  const fechas = [...String(nombre || '').matchAll(/EvoFec:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z?)/g)]
    .map(m => ms(m[1]))
    .filter(n => !Number.isNaN(n))
  return fechas.length ? Math.max(...fechas) : 0
}

// pagos: TODOS los pagos vigentes (también los posteriores al corte), con presupuesto_items embebido
export function infoItemsAlCorte(pagos: any[], corte: string): Map<string, InfoItemLiquidacion> {
  const corteMs = ms(corte)
  const mapa = new Map<string, InfoItemLiquidacion>()
  for (const pago of pagos) {
    const item = itemDePago(pago)
    const id = pago.item_id || item?.id
    if (!id) continue
    const info = mapa.get(id) || { ultimoPago: 0, ultimoPagoId: null, sumaPagos: 0, pagadoDespues: 0, evolucion: fechaEvolucion(item?.nombre_prestacion) }
    const t = ms(pago.fecha_pago)
    if (t > corteMs) info.pagadoDespues += Number(pago.monto || 0)
    else {
      info.sumaPagos += Number(pago.monto || 0)
      if (t >= info.ultimoPago) { info.ultimoPago = t; info.ultimoPagoId = pago.id ?? null }
    }
    mapa.set(id, info)
  }
  return mapa
}

// ¿Estaba la prestación pagada al 100% (tolerancia $1) a la fecha de corte?
export function pagadaAlCorte(item: any, info?: InfoItemLiquidacion) {
  const precio = Number(item?.precio_pactado || 0)
  const abonado = Number(item?.abonado || 0) - (info?.pagadoDespues || 0)
  return precio > 0 && abonado >= precio - 1
}

// Fecha en que el pago pasa a ser liquidable. null = todavía no lo es a la fecha de corte.
// Convenios en cuotas: cada cuota en la fecha en que se pagó.
export function fechaLiquidable(pago: any, enCuotas: boolean, mapa: Map<string, InfoItemLiquidacion>, corte: string): string | null {
  if (enCuotas) return pago.fecha_pago
  const item = itemDePago(pago)
  const info = mapa.get(pago.item_id || item?.id)
  if (!pagadaAlCorte(item, info)) return null
  const fecha = Math.max(info?.ultimoPago || 0, info?.evolucion || 0, ms(pago.fecha_pago))
  if (fecha > ms(corte)) return null
  return new Date(fecha).toISOString()
}

// Pagos vigentes posteriores al corte (solo lo necesario para saber cuánto se pagó después), paginado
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

// Lo abonado a la prestación que no tiene pago registrado en AureoDent (p. ej. abonos hechos en Dentalink).
// Se suma al pago que completó el 100%, para que el doctor reciba su % sobre el total de la prestación.
export function abonoSinRegistro(pago: any, enCuotas: boolean, mapa: Map<string, InfoItemLiquidacion>): number {
  if (enCuotas) return 0
  const item = itemDePago(pago)
  const info = mapa.get(pago.item_id || item?.id)
  if (!info || info.ultimoPagoId == null || info.ultimoPagoId !== pago.id) return 0
  const abonadoAlCorte = Math.min(Number(item?.abonado || 0) - info.pagadoDespues, Number(item?.precio_pactado || 0))
  const falta = abonadoAlCorte - info.sumaPagos
  return falta >= 1 ? falta : 0
}
