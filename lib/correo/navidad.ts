// Saludo de Navidad: envío por tandas en el servidor. La lista y el ritmo los cuida la base (saludo_tomar).
import { supabaseAdmin } from '@/lib/admin'
import { correoConfigurado, destinoPermitido, enviarCorreo, listaPrueba } from './enviar'
import { plantillaNavidad } from './plantillas'

export const CAMPANA = 'navidad-2026', POR_MINUTO = 3
export const HASTA = Date.parse('2026-12-26T02:00:00Z') // 25-12 a las 23:00 en Chile
export const mensaje = (e: any) => String(e?.message || e).slice(0, 300)

const contar = async (estado: string) => {
  const { count, error } = await supabaseAdmin.from('saludos_correo').select('id', { count: 'exact', head: true }).eq('campana', CAMPANA).eq('estado', estado)
  if (error) throw new Error('No se pudo leer la lista de envío.')
  return count || 0
}
export async function conteoNavidad() {
  const [pendiente, enviado, error, enviando] = await Promise.all(['pendiente', 'enviado', 'error', 'enviando'].map(contar))
  return { pendiente, enviado, error, enviando }
}

export async function enviarTanda(clave: string) {
  const { data: auto, error: e0 } = await supabaseAdmin.from('saludo_auto').select('activa, clave, usuario, fallos').eq('campana', CAMPANA).single()
  if (e0 || !auto || !clave || clave !== auto.clave) return null
  const ajustar = (v: object) => supabaseAdmin.from('saludo_auto').update(v).eq('campana', CAMPANA)
  if (!auto.activa) return { enviados: 0 }
  if (!correoConfigurado() || listaPrueba().length || Date.now() > HASTA) { await ajustar({ activa: false, aviso: 'El correo no está configurado o el envío ya se cerró.' }); return { enviados: 0 } }
  const { data, error } = await supabaseAdmin.rpc('saludo_tomar', { p_campana: CAMPANA, p_max: POR_MINUTO, p_usuario: auto.usuario })
  if (error) throw new Error('No se pudo leer la lista de envío.')
  let detener = '', enviados = 0
  for (const [i, d] of ((data || []) as { id: number; email: string; nombre: string }[]).entries()) {
    const fila = (v: object) => supabaseAdmin.from('saludos_correo').update(v).eq('id', d.id)
    if (detener) { await fila({ estado: 'pendiente', tomado_en: null }); continue }
    if (i) await new Promise(r => setTimeout(r, 1500))
    try {
      if (!destinoPermitido(d.email)) throw new Error('Destino no permitido')
      await enviarCorreo({ para: d.email, ...plantillaNavidad(d.nombre) })
      await fila({ estado: 'enviado', enviado_en: new Date().toISOString(), error: null }); enviados++
    } catch (e: any) {
      const m = mensaje(e), limite = /limit|exceed|too many|quota|rate|spam|blocked|blacklist|suspend/i.test(m)
      // Correo inexistente: queda como error y sigue
      if (!limite && e?.responseCode >= 500 && e?.code === 'EENVELOPE') await fila({ estado: 'error', error: m })
      else {
        // Solo vuelve a la lista si es seguro que no salió
        const noSalio = limite || ['EAUTH', 'EDNS', 'ECONNECTION', 'EENVELOPE'].includes(e?.code)
        await fila(noSalio ? { estado: 'pendiente', error: m } : { estado: 'error', error: m }); detener = m
      }
    }
  }
  if (detener) {
    // Límite o falla del servidor de correo: espera una hora. A la tercera seguida se apaga.
    const fallos = auto.fallos + 1
    await ajustar(fallos >= 3 ? { activa: false, fallos, aviso: `Se detuvo: el servidor de correo rechazó el envío 3 veces. ${detener}` } : { fallos, esperar_hasta: new Date(Date.now() + 3600000).toISOString(), aviso: `El servidor de correo pidió esperar. Sigue solo en una hora. ${detener}` })
  } else if (enviados) await ajustar({ fallos: 0, aviso: null, esperar_hasta: null })
  if (!detener && !data?.length && (await contar('pendiente')) === 0) await ajustar({ activa: false, aviso: 'Listo: se envió a toda la lista.' })
  return { enviados }
}
