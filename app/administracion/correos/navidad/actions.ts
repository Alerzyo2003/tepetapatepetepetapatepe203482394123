'use server'
// Saludo de Navidad: encender, pausar y probar. Solo administración.
import { type CookieOptions, createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/admin'
import { correoConfigurado, emailValido, enviarCorreo, listaPrueba } from '@/lib/correo/enviar'
import { LOGO_BASE64, LOGO_CID } from '@/lib/correo/logo'
import { plantillaNavidad } from '@/lib/correo/plantillas'
import { CAMPANA, HASTA, conteoNavidad, mensaje } from '@/lib/correo/navidad'


async function administrador() {
  const c = await cookies()
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      get(n: string) { return c.get(n)?.value },
      set(n: string, v: string, o: CookieOptions) { try { c.set(n, v, o) } catch { /* solo lectura */ } },
      remove(n: string, o: CookieOptions) { try { c.set(n, '', o) } catch { /* solo lectura */ } },
    },
  })
  const [{ data: { user } }, { data: rol }] = await Promise.all([sb.auth.getUser(), sb.rpc('get_my_rol')])
  if (!user || rol !== 'ADMIN') throw new Error('Solo administración puede enviar el saludo.')
  return user.id
}

export async function estadoNavidad() {
  await administrador()
  const p = plantillaNavidad('María'), { data: auto, error } = await supabaseAdmin.from('saludo_auto').select('activa, aviso, esperar_hasta').eq('campana', CAMPANA).single()
  if (error) throw new Error('No se pudo leer el envío.')
  return { ...(await conteoNavidad()), activa: !!auto.activa, aviso: auto.aviso as string | null, configurado: correoConfigurado(), modoPrueba: listaPrueba().length > 0, terminado: Date.now() > HASTA, asunto: p.asunto, html: p.html.replaceAll(`cid:${LOGO_CID}`, `data:image/png;base64,${LOGO_BASE64}`) }
}

export async function probarNavidad(para: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await administrador()
    if (!emailValido(para)) return { ok: false, error: 'Escribe un correo válido.' }
    await enviarCorreo({ para, ...plantillaNavidad('María') }); return { ok: true }
  } catch (e) { return { ok: false, error: mensaje(e) } }
}

// Enciende o pausa el envío. Corre en el servidor cada minuto (función saludo_disparar), sin necesitar la página abierta.
export async function activarNavidad(activa: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    const uid = await administrador()
    if (activa && (!correoConfigurado() || listaPrueba().length || Date.now() > HASTA)) return { ok: false, error: 'El envío no está disponible: revisa la configuración del correo.' }
    const { error } = await supabaseAdmin.from('saludo_auto').update(activa ? { activa, usuario: uid, esperar_hasta: null, fallos: 0, aviso: null } : { activa, aviso: 'En pausa. Al volver a enviar, sigue donde quedó.' }).eq('campana', CAMPANA)
    if (error) throw new Error('No se pudo cambiar el envío.')
    return { ok: true }
  } catch (e) { return { ok: false, error: mensaje(e) } }
}
