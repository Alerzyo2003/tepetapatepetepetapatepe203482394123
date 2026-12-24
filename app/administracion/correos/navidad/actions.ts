'use server'
// Saludo de Navidad: envío de a poco, solo administración. La lista y el ritmo los cuida la base (saludo_tomar).
import { type CookieOptions, createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/admin'
import { correoConfigurado, destinoPermitido, emailValido, enviarCorreo, listaPrueba } from '@/lib/correo/enviar'
import { LOGO_BASE64, LOGO_CID } from '@/lib/correo/logo'
import { plantillaNavidad } from '@/lib/correo/plantillas'

const CAMPANA = 'navidad-2026', POR_MINUTO = 3
const HASTA = Date.parse('2026-12-26T02:00:00Z') // 25-12 a las 23:00 en Chile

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
const contar = async (estado: string) => {
  const { count, error } = await supabaseAdmin.from('saludos_correo').select('id', { count: 'exact', head: true }).eq('campana', CAMPANA).eq('estado', estado)
  if (error) throw new Error('No se pudo leer la lista de envío.')
  return count || 0
}
async function conteo() {
  const [pendiente, enviado, error, enviando] = await Promise.all(['pendiente', 'enviado', 'error', 'enviando'].map(contar))
  return { pendiente, enviado, error, enviando }
}
const mensaje = (e: any) => String(e?.message || e).slice(0, 300)

export async function estadoNavidad() {
  await administrador()
  const p = plantillaNavidad('María')
  return { ...(await conteo()), configurado: correoConfigurado(), modoPrueba: listaPrueba().length > 0, terminado: Date.now() > HASTA, asunto: p.asunto, html: p.html.replaceAll(`cid:${LOGO_CID}`, `data:image/png;base64,${LOGO_BASE64}`) }
}

export async function probarNavidad(para: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await administrador()
    if (!emailValido(para)) return { ok: false, error: 'Escribe un correo válido.' }
    await enviarCorreo({ para, ...plantillaNavidad('María') }); return { ok: true }
  } catch (e) { return { ok: false, error: mensaje(e) } }
}

export async function enviarTandaNavidad() {
  let detener = ''
  try {
    const uid = await administrador()
    const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', hour: '2-digit', hour12: false }).format(new Date()))
    if (!correoConfigurado()) detener = 'El correo no está configurado.'
    else if (listaPrueba().length) detener = 'El correo está en modo prueba (CORREO_SOLO_A en Vercel): no se envía a pacientes.'
    else if (Date.now() > HASTA) detener = 'Ya pasó Navidad: el envío quedó cerrado.'
    else if (hora < 9 || hora >= 23) detener = 'Entre las 23:00 y las 9:00 no se envía. Sigue mañana desde las 9:00.'
    else {
      const { data, error } = await supabaseAdmin.rpc('saludo_tomar', { p_campana: CAMPANA, p_max: POR_MINUTO, p_usuario: uid })
      if (error) throw new Error('No se pudo leer la lista de envío.')
      for (const [i, d] of ((data || []) as { id: number; email: string; nombre: string }[]).entries()) {
        const fila = (v: object) => supabaseAdmin.from('saludos_correo').update(v).eq('id', d.id)
        if (detener) { await fila({ estado: 'pendiente', tomado_en: null }); continue }
        if (i) await new Promise(r => setTimeout(r, 1500))
        try {
          if (!destinoPermitido(d.email)) throw new Error('Destino no permitido')
          await enviarCorreo({ para: d.email, ...plantillaNavidad(d.nombre) })
          await fila({ estado: 'enviado', enviado_en: new Date().toISOString(), error: null })
        } catch (e: any) {
          const m = mensaje(e), limite = /limit|exceed|too many|quota|rate|spam|blocked|blacklist|suspend/i.test(m)
          // Correo inexistente: queda como error y sigue. Límite o falla del servidor: se detiene todo.
          if (!limite && e?.responseCode >= 500 && e?.code === 'EENVELOPE') await fila({ estado: 'error', error: m })
          else {
            // Solo vuelve a la lista si es seguro que no salió
            const noSalio = limite || ['EAUTH', 'EDNS', 'ECONNECTION', 'EENVELOPE'].includes(e?.code)
            await fila(noSalio ? { estado: 'pendiente', error: m } : { estado: 'error', error: m })
            detener = `El servidor de correo detuvo el envío: ${m}`
          }
        }
      }
    }
    return { ...(await conteo()), detener }
  } catch (e) { return { detener: mensaje(e) } }
}
