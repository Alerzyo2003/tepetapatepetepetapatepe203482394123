// Indicaciones después de la atención. Lo llama Vercel Cron 3 veces al día (ver vercel.json). Se activa con CORREOS_INDICACIONES=1.
import { NextResponse } from 'next/server'
import { porCadaClinica } from '@/lib/saas/servidor'
import { correoConfigurado } from '@/lib/correo/enviar'
import { enviarIndicacionesPostAtencion, indicacionesActivas } from '@/lib/correo/indicaciones'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }
  if (!indicacionesActivas()) return NextResponse.json({ ok: false, error: 'Indicaciones apagadas (CORREOS_INDICACIONES)' }, { status: 200 })
  try {
    const resumen = await porCadaClinica('recordatorios', async () => correoConfigurado() ? enviarIndicacionesPostAtencion() : 'Correo no configurado')
    console.log('Indicaciones después de la atención', resumen)
    return NextResponse.json(resumen)
  } catch (e) {
    console.error('Error en indicaciones después de la atención', e)
    return NextResponse.json({ ok: false, error: (e as { message?: string })?.message || String(e) }, { status: 500 })
  }
}
