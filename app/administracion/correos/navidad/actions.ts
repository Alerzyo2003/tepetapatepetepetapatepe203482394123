'use server'
// Saludo de Navidad: encender, pausar y probar. Solo administración.
import { supabaseAdmin } from '@/lib/admin'
import { clinicaActual, enMiClinica, exigirRol } from '@/lib/saas/servidor'
import { esPiloto } from '@/lib/saas/marca'
import { correoConfigurado, emailValido, enviarCorreo, listaPrueba } from '@/lib/correo/enviar'
import { LOGO_BASE64, LOGO_CID } from '@/lib/correo/logo'
import { plantillaNavidad } from '@/lib/correo/plantillas'
import { CAMPANA, HASTA, conteoNavidad, mensaje } from '@/lib/correo/navidad'


// Campaña puntual de la clínica piloto: la lista y el envío automático viven en funciones propias de su base
async function administrador() {
  const u = await exigirRol('CLINIC_ADMIN')
  if (!esPiloto(clinicaActual())) throw new Error('Esta campaña no está disponible para tu clínica.')
  return u.id
}

export async function estadoNavidad() {
  return enMiClinica(async () => {
    await administrador()
    const p = plantillaNavidad('María'), { data: auto, error } = await supabaseAdmin.from('saludo_auto').select('activa, aviso, esperar_hasta').eq('campana', CAMPANA).single()
    if (error) throw new Error('No se pudo leer el envío.')
    return { ...(await conteoNavidad()), activa: !!auto.activa, aviso: auto.aviso as string | null, configurado: correoConfigurado(), modoPrueba: listaPrueba().length > 0, terminado: Date.now() > HASTA, asunto: p.asunto, html: p.html.replaceAll(`cid:${LOGO_CID}`, `data:image/png;base64,${LOGO_BASE64}`) }
  })
}

export async function probarNavidad(para: string): Promise<{ ok: boolean; error?: string }> {
  return enMiClinica(async () => {
    try {
      await administrador()
      if (!emailValido(para)) return { ok: false, error: 'Escribe un correo válido.' }
      await enviarCorreo({ para, ...plantillaNavidad('María') }); return { ok: true }
    } catch (e) { return { ok: false, error: mensaje(e) } }
  })
}

// Enciende o pausa el envío. Corre en el servidor cada minuto (función saludo_disparar), sin necesitar la página abierta.
export async function activarNavidad(activa: boolean): Promise<{ ok: boolean; error?: string }> {
  return enMiClinica(async () => {
    try {
      const uid = await administrador()
      if (activa && (!correoConfigurado() || listaPrueba().length || Date.now() > HASTA)) return { ok: false, error: 'El envío no está disponible: revisa la configuración del correo.' }
      const { error } = await supabaseAdmin.from('saludo_auto').update(activa ? { activa, usuario: uid, esperar_hasta: null, fallos: 0, aviso: null } : { activa, aviso: 'En pausa. Al volver a enviar, sigue donde quedó.' }).eq('campana', CAMPANA)
      if (error) throw new Error('No se pudo cambiar el envío.')
      return { ok: true }
    } catch (e) { return { ok: false, error: mensaje(e) } }
  })
}
