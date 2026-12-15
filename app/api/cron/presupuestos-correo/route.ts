// Recordatorio de presupuestos sin comenzar (7 y 30 días). Lo llama Vercel Cron una vez al día (ver vercel.json). Se activa con CORREOS_PRESUPUESTOS=1.
import { NextResponse } from 'next/server'
import { correoConfigurado } from '@/lib/correo/enviar'
import { enviarRecordatoriosPresupuesto, presupuestosActivos } from '@/lib/correo/presupuestosSinComenzar'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }
  if (!correoConfigurado()) return NextResponse.json({ ok: false, error: 'Correo no configurado' }, { status: 200 })
  if (!presupuestosActivos()) return NextResponse.json({ ok: false, error: 'Recordatorio de presupuestos apagado (CORREOS_PRESUPUESTOS)' }, { status: 200 })
  try {
    const resumen = await enviarRecordatoriosPresupuesto()
    console.log('Recordatorio de presupuestos', resumen)
    return NextResponse.json({ ok: true, ...resumen })
  } catch (e: any) {
    console.error('Error en recordatorio de presupuestos', e)
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 })
  }
}
