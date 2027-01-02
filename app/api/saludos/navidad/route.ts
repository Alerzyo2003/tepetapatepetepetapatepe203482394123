// Lo llama la base de datos cada minuto mientras el saludo está encendido (función saludo_disparar).
import { NextResponse } from 'next/server'
import { enviarTanda } from '@/lib/correo/navidad'
import { enPiloto } from '@/lib/saas/servidor'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const r = await enPiloto(() => enviarTanda(request.headers.get('x-clave-saludo') || ''))
    return r ? NextResponse.json(r) : NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  } catch (e) {
    console.error('Error en el saludo de Navidad', e)
    return NextResponse.json({ error: 'No se pudo enviar la tanda' }, { status: 500 })
  }
}
