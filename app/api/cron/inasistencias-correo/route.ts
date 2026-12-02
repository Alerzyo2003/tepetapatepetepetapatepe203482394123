// Correo automático con enlace para reagendar a los que no asistieron. Lo llama Vercel Cron (mañana y tarde) (ver vercel.json).
import { NextResponse } from 'next/server'
import { automaticosActivos, correoConfigurado } from '@/lib/correo/enviar'
import { enviarCorreosInasistencia } from '@/lib/correo/reagendar'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }
  if (!correoConfigurado()) return NextResponse.json({ ok: false, error: 'Correo no configurado' }, { status: 200 })
  if (!automaticosActivos()) return NextResponse.json({ ok: false, error: 'Correos automáticos apagados (CORREOS_AUTOMATICOS)' }, { status: 200 })
  try {
    const resumen = await enviarCorreosInasistencia()
    console.log('Correos por inasistencia', resumen)
    return NextResponse.json({ ok: true, ...resumen })
  } catch (e: any) {
    console.error('Error en correos por inasistencia', e)
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 })
  }
}
