// Pago remoto de TUU (Haulmer), solo servidor. Doc: https://developers.tuu.cl/docs/pago-remoto
// En Vercel solo es obligatoria TUU_API_KEY. TUU_POS_SERIE y TUU_TIPO_BOLETA (afecta | exenta) sirven para cambiar la máquina o el tipo de boleta.
const BASE = process.env.TUU_URL || 'https://integrations.payment.haulmer.com'
export const TARJETAS: Record<string, number> = { 'Tarjeta de Crédito': 1, 'Tarjeta de Débito': 2 }
// Tipo de tarjeta que se usó de verdad en la máquina (null si TUU no lo informa)
export const tarjetaUsada = (respuesta: any): string | null => { const n = Number(buscar(respuesta?.paymentRequest || respuesta?.data || respuesta, /^paymentMethod$/i)); return Object.keys(TARJETAS).find(k => TARJETAS[k] === n) || null }
export type EstadoTuu = 'enviado' | 'aprobado' | 'cancelado' | 'rechazado'

export const maquinaTuu = () => (process.env.TUU_POS_SERIE || '6010B232571511579').trim()
const boleta = () => ({ afecta: 48, exenta: 99 } as Record<string, number>)[(process.env.TUU_TIPO_BOLETA || 'exenta').trim().toLowerCase()]
export const tuuConfigurado = () => !!(process.env.TUU_API_KEY && maquinaTuu() && boleta())

const MENSAJES: Record<string, string> = {
  'KEY-002': 'Falta la clave de TUU en Vercel.', 'KEY-003': 'La clave de TUU no es válida. Revísala en Vercel.', 'MR-100': 'La máquina no está asociada a la clave de TUU.', 'MR-161': 'TUU no encontró la máquina. Revisa el número de serie en Vercel.',
  'RP-029': 'La máquina no está lista. Revisa que esté en Modo Integración.', 'RP-032': 'La máquina no acepta ese tipo de tarjeta.', 'MR-110': 'El monto mínimo es $100.', 'RP-028': 'El monto mínimo es $100.',
  'MR-180': 'La máquina tiene muchos cobros en espera. Termínalos o cancélalos ahí.', 'INT-MIDDLEWARE-429': 'TUU permite un cobro por minuto. Espera un momento e intenta de nuevo.',
}
const YA_RECIBIDO = ['MR-191', 'MR-203'] // la solicitud ya estaba en TUU: se sigue consultando
const ESTADOS: Record<string, EstadoTuu> = { pending: 'enviado', 0: 'enviado', sent: 'enviado', 1: 'enviado', processing: 'enviado', 3: 'enviado', canceled: 'cancelado', cancelled: 'cancelado', 2: 'cancelado', abandoned: 'cancelado', // no está en la documentación: la máquina nunca lo tomó
  failed: 'rechazado', 4: 'rechazado', completed: 'aprobado', 5: 'aprobado' }

export type RespuestaTuu = { tipo: 'ok'; estado: EstadoTuu | null; monto: number | null; operacion: string; boleta: string; crudo: any } | { tipo: 'rechazo'; mensaje: string; crudo: any } | { tipo: 'no_existe' } | { tipo: 'sin_respuesta' }

// Primer valor simple cuyo nombre calce, aunque venga dentro de otro objeto
function buscar(o: any, re: RegExp): any {
  if (!o || typeof o !== 'object') return undefined
  for (const [k, v] of Object.entries(o)) if (re.test(k) && v !== null && v !== '' && typeof v !== 'object') return v
  for (const v of Object.values(o)) { const r = buscar(v, re); if (r !== undefined) return r }
}

async function pedir(ruta: string, cuerpo?: any): Promise<RespuestaTuu> {
  let r: Response, crudo: any
  try {
    r = await fetch(`${BASE}/RemotePayment/v2/${ruta}`, { method: cuerpo ? 'POST' : 'GET', headers: { 'X-API-Key': process.env.TUU_API_KEY!, 'Content-Type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo), cache: 'no-store', signal: AbortSignal.timeout(15000) })
    crudo = await r.json().catch(() => null)
  } catch { return { tipo: 'sin_respuesta' } } // el cobro pudo haber llegado igual a la máquina
  if (r.status >= 500) return { tipo: 'sin_respuesta' }
  const codigo = String(buscar(crudo, /^code$/i) ?? (r.status === 429 ? 'INT-MIDDLEWARE-429' : r.status === 401 ? 'KEY-003' : ''))
  if (r.ok || YA_RECIBIDO.includes(codigo)) {
    const d = crudo?.paymentRequest || crudo?.data || crudo, monto = Number(buscar(d, /^amount$/i))
    return { tipo: 'ok', estado: r.ok ? ESTADOS[String(buscar(d, /^status$/i) ?? '').toLowerCase()] || null : null, monto: Number.isFinite(monto) && monto > 0 ? monto : null, operacion: String(buscar(d, /^(sequenceNumber|transactionReference|operationNumber)$/i) ?? ''), boleta: String(buscar(d, /^(folio|dteFolio|dteNumber|invoiceNumber|boleta)$/i) ?? ''), crudo }
  }
  if (!cuerpo && r.status === 404) return { tipo: 'no_existe' }
  return { tipo: 'rechazo', mensaje: MENSAJES[codigo] || `TUU no aceptó el cobro${codigo ? ` (${codigo})` : ''}.`, crudo }
}

// La documentación de TUU escribe el monto exento de dos formas; con solo "exempAmount" responde RP-005 (29-12-2026)
// paymentMethod 0: el tipo de tarjeta se elige en la máquina, igual que al cobrar a mano
export function enviarATuu(id: string, monto: number) {
  const dte = boleta()
  return pedir('Create', { idempotencyKey: id, amount: monto, device: maquinaTuu(), description: `Clinica Dignidad ${id.slice(0, 8)}`, dteType: dte, paymentMethod: 0, extraData: { ...(dte === 99 ? { exemptAmount: monto, exempAmount: monto } : {}), sourceName: 'AureoDent' } })
}
export const consultarTuu = (id: string) => pedir(`GetPaymentRequest/${id}`)
