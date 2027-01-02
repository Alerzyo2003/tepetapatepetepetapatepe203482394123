// Cierra automáticamente las cajas que quedaron abiertas al final del día (Vercel Cron, ver vercel.json).
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/admin'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  if (process.env.CIERRE_CAJAS_AUTOMATICO === '0') return NextResponse.json({ ok: false, error: 'Cierre automático apagado' })
  // Una sola llamada para todas las clínicas: la función está en la base (no en este repositorio) y cierra cada caja abierta por separado.
  // Hay que confirmarlo al revisar las funciones que lista saas_verificar_aislamiento()
  const { data, error } = await supabaseAdmin.rpc('cerrar_cajas_abiertas')
  if (error) { console.error('Error al cerrar cajas', error); return NextResponse.json({ ok: false, error: error.message }, { status: 500 }) }
  console.log('Cajas cerradas automáticamente', data)
  return NextResponse.json({ ok: true, cerradas: (data || []).length, cajas: data })
}
