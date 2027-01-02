// Recordatorio de presupuestos sin comenzar (7 y 30 días). Lo llama Vercel Cron una vez al día (ver vercel.json). Se activa con CORREOS_PRESUPUESTOS=1.
import { NextResponse } from 'next/server'
import { porCadaClinica } from '@/lib/saas/servidor'
import { correoConfigurado } from '@/lib/correo/enviar'
import { enviarRecordatoriosPresupuesto, presupuestosActivos } from '@/lib/correo/presupuestosSinComenzar'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }
  if (!presupuestosActivos()) return NextResponse.json({ ok: false, error: 'Recordatorio de presupuestos apagado (CORREOS_PRESUPUESTOS)' }, { status: 200 })
  try {
    const resumen = await porCadaClinica('recordatorios', async () => correoConfigurado() ? enviarRecordatoriosPresupuesto() : 'Correo no configurado')
    console.log('Recordatorio de presupuestos', resumen)
    return NextResponse.json(resumen)
  } catch (e) {
    console.error('Error en recordatorio de presupuestos', e)
    return NextResponse.json({ ok: false, error: (e as { message?: string })?.message || String(e) }, { status: 500 })
  }
}
