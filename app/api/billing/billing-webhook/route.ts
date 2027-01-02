// Avisos de la pasarela (la llama Stripe, no la app). La firma se revisa sobre el texto tal como llegó.
// Eventos a activar en Stripe: checkout.session.completed, invoice.paid, invoice.payment_failed,
// customer.subscription.updated, customer.subscription.deleted
import { procesarAviso, proveedor } from '@/lib/billing'
import { FirmaInvalida } from '@/lib/billing/provider'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const aviso = await proveedor().leerAviso(await request.text(), request.headers)
    return Response.json({ recibido: true, resultado: await procesarAviso(aviso) })
  } catch (e) {
    if (e instanceof FirmaInvalida) return Response.json({ error: 'Firma no válida' }, { status: 400 })
    console.error('Aviso de pago', e)
    return Response.json({ error: 'No se pudo procesar' }, { status: 500 })   // con 500 Stripe lo vuelve a intentar
  }
}
