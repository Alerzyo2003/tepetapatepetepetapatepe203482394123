// Saludo de cumpleaños por correo. Lo llama Vercel Cron cada mañana (ver vercel.json).
import { NextResponse } from 'next/server'
import { porCadaClinica } from '@/lib/saas/servidor'
import { automaticosActivos, correoConfigurado } from '@/lib/correo/enviar'
import { enviarSaludosCumpleanos } from '@/lib/correo/cumpleanos'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }
  if (!automaticosActivos()) return NextResponse.json({ ok: false, error: 'Correos automáticos apagados (CORREOS_AUTOMATICOS)' }, { status: 200 })
  try {
    const resumen = await porCadaClinica('recordatorios', async () => correoConfigurado() ? enviarSaludosCumpleanos() : 'Correo no configurado')
    console.log('Saludos de cumpleaños', resumen)
    return NextResponse.json(resumen)
  } catch (e) {
    console.error('Error en saludos de cumpleaños', e)
    return NextResponse.json({ ok: false, error: (e as { message?: string })?.message || String(e) }, { status: 500 })
  }
}
