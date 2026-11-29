// Aviso amable de deuda por correo. Lo llama Vercel Cron una vez al día (ver vercel.json).
import { NextResponse } from 'next/server'
import { correoConfigurado } from '@/lib/correo/enviar'
import { cobranzaActiva, enviarAvisosDeuda } from '@/lib/correo/cobranza'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  if (!correoConfigurado()) return NextResponse.json({ ok: false, error: 'Correo no configurado' })
  if (!cobranzaActiva()) return NextResponse.json({ ok: false, error: 'Avisos de deuda apagados (CORREOS_COBRANZA)' })
  try {
    const r = await enviarAvisosDeuda({ max: 25, pausaMs: 6000 })
    console.log('Avisos de deuda', r)
    return NextResponse.json({ ok: true, ...r })
  } catch (e: any) {
    console.error('Error en avisos de deuda', e)
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 })
  }
}
