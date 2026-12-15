// Indicaciones después de la atención. Lo llama Vercel Cron 3 veces al día (ver vercel.json). Se activa con CORREOS_INDICACIONES=1.
import { NextResponse } from 'next/server'
import { correoConfigurado } from '@/lib/correo/enviar'
import { enviarIndicacionesPostAtencion, indicacionesActivas } from '@/lib/correo/indicaciones'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }
  if (!correoConfigurado()) return NextResponse.json({ ok: false, error: 'Correo no configurado' }, { status: 200 })
  if (!indicacionesActivas()) return NextResponse.json({ ok: false, error: 'Indicaciones apagadas (CORREOS_INDICACIONES)' }, { status: 200 })
  try {
    const resumen = await enviarIndicacionesPostAtencion()
    console.log('Indicaciones después de la atención', resumen)
    return NextResponse.json({ ok: true, ...resumen })
  } catch (e: any) {
    console.error('Error en indicaciones después de la atención', e)
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 })
  }
}
