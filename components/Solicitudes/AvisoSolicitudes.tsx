'use client'
// Avisos de las solicitudes internas. Los avisos quedan guardados en la base de datos hasta que la persona abre el panel,
// así que si no estaba en la app cuando se resolvió (o llegó) una solicitud, lo ve al entrar.
// - ADMIN: aviso por cada solicitud nueva de otra persona que aún no ha visto; el número del menú son las pendientes por resolver.
// - RECEPCIONISTA: aviso por cada solicitud a recepción nueva (de los doctores); el número del menú son las pendientes por resolver.
// - Quien creó la solicitud: aviso cuando la marcan como lista o rechazada; el número del menú son las respuestas sin leer.
// Las solicitudes a recepción no le avisan a administración (las ve en el panel si quiere).
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { sonidoSolicitud } from '@/lib/sonidos'

export const EVENTO_SOLICITUDES_VISTAS = 'solicitudes-vistas'

const ETIQUETA: Record<string, string> = {
  abrir_agenda: 'Abrir agenda',
  bloquear_agenda: 'Bloquear agenda',
  horario_especial: 'Horario especial',
  general: 'Solicitud a administración',
  recepcion: 'Solicitud a recepción',
}
const RUTA: Record<string, string> = { general: '/mi-menu/solicitudes', recepcion: '/mi-menu/solicitudes-recepcion' }
const CLAVE_AVISADAS = 'solicitudes-avisadas-v1'
const MAX_AVISOS = 4

// Para no repetir el mismo aviso cada vez que se recarga la página en la misma sesión
const leerAvisadas = (): Set<string> => {
  try { return new Set(JSON.parse(sessionStorage.getItem(CLAVE_AVISADAS) || '[]')) } catch { return new Set() }
}
const guardarAvisadas = (s: Set<string>) => { try { sessionStorage.setItem(CLAVE_AVISADAS, JSON.stringify(Array.from(s).slice(-300))) } catch { /* sin espacio */ } }

export default function AvisoSolicitudes({ userId, rol, onPendientes }: {
  userId: string | null | undefined
  rol: string | null | undefined
  onPendientes?: (n: number, nGeneral: number, nRecepcion: number) => void
}) {
  const cb = useRef(onPendientes)
  useEffect(() => { cb.current = onPendientes }, [onPendientes])

  useEffect(() => {
    if (!userId || !rol) return
    const esAdmin = rol === 'ADMIN'
    const esRecep = rol === 'RECEPCIONISTA'
    const campos = 'id, categoria, tipo, profesional_texto, fecha_texto, horario_texto, detalle, respuesta, estado, creado_por, visto_por_creador'
    const avisadas = leerAvisadas()

    const revisar = async () => {
      // 1) Número del menú (admin: pendientes, sin las de recepción · recepción: pendientes a recepción · todos: respuestas sin leer)
      const q1 = esAdmin
        ? supabase.from('solicitudes').select('id, categoria').in('estado', ['pendiente', 'en_proceso']).neq('categoria', 'recepcion')
        : esRecep
          ? supabase.from('solicitudes').select('id, categoria').in('estado', ['pendiente', 'en_proceso']).eq('categoria', 'recepcion')
          : null
      // 2) Avisos sin ver (las respuestas a lo que pedí también suman al número del menú): respuestas a lo que pedí + solicitudes nuevas que me tocan resolver
      const qMias = supabase.from('solicitudes').select(campos).order('actualizado_en', { ascending: false }).limit(200)
        .eq('creado_por', userId).eq('visto_por_creador', false)
      const qNuevas = esAdmin
        ? supabase.from('solicitudes').select(campos).order('actualizado_en', { ascending: false }).limit(30)
            .eq('visto_por_admin', false).neq('creado_por', userId).neq('categoria', 'recepcion')
        : esRecep
          ? supabase.from('solicitudes').select(campos).order('created_at', { ascending: false }).limit(30)
              .eq('categoria', 'recepcion').eq('visto_por_recepcion', false).neq('creado_por', userId).in('estado', ['pendiente', 'en_proceso'])
          : null
      const [r1, rMias, rNuevas] = await Promise.all([q1, qMias, qNuevas])
      if (r1 ? !r1.error : !rMias.error) {
        const filas = [...(r1?.data || []), ...((!rMias.error && rMias.data) || [])]
        const unicas = Array.from(new Map(filas.map((x: any) => [x.id, x])).values())
        cb.current?.(unicas.length, unicas.filter((x: any) => x.categoria === 'general').length, unicas.filter((x: any) => x.categoria === 'recepcion').length)
      }
      if (rMias.error && (!rNuevas || rNuevas.error)) return
      const todas = [...((rNuevas && !rNuevas.error && rNuevas.data) || []).map((s: any) => ({ ...s, _nueva: true })), ...((!rMias.error && rMias.data) || [])]
      const nuevas = todas.filter((s: any) => !avisadas.has(`${s.id}:${s.estado}`))
      if (!nuevas.length) return
      sonidoSolicitud()
      nuevas.forEach((s: any) => avisadas.add(`${s.id}:${s.estado}`))
      guardarAvisadas(avisadas)
      nuevas.slice(0, MAX_AVISOS).forEach((s: any) => {
        const que = ETIQUETA[s.categoria] || 'Solicitud'
        const ruta = RUTA[s.categoria] || '/mi-menu/solicitudes-agenda'
        const detalle = [s.tipo, s.profesional_texto, s.fecha_texto, s.horario_texto, s.detalle].filter(Boolean).join(' · ').slice(0, 120)
        if (s._nueva) {
          toast.info(`Nueva solicitud: ${que}`, { description: detalle || 'Revisa el panel para resolverla.', duration: 12000, action: { label: 'Ver', onClick: () => { window.location.href = ruta } } })
        } else if (s.estado === 'listo') {
          toast.success(`${que}: tu solicitud está lista`, { description: s.respuesta || detalle || undefined, duration: 12000, action: { label: 'Ver', onClick: () => { window.location.href = ruta } } })
        } else {
          toast.warning(`${que}: tu solicitud fue rechazada`, { description: s.respuesta || detalle || undefined, duration: 12000, action: { label: 'Ver', onClick: () => { window.location.href = ruta } } })
        }
      })
      if (nuevas.length > MAX_AVISOS) toast.info(`Y ${nuevas.length - MAX_AVISOS} aviso(s) más en tus solicitudes`, { duration: 8000 })
    }

    revisar()
    // Los avisos llegan "en vivo". Por si esa conexión se cayó, también se revisa al volver a la pestaña,
    // cada 1 minuto con la pestaña a la vista y cada 5 si está escondida (así igual suena)
    let ultima = Date.now()
    const timer = setInterval(() => {
      if (Date.now() - ultima < (document.visibilityState === 'visible' ? 55000 : 295000)) return
      ultima = Date.now(); revisar()
    }, 30000)
    const alVolver = () => { if (document.visibilityState === 'visible') { ultima = Date.now(); revisar() } }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener(EVENTO_SOLICITUDES_VISTAS, revisar)

    const canal = supabase.channel(`solicitudes-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, () => { revisar() })
      .subscribe()

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener(EVENTO_SOLICITUDES_VISTAS, revisar)
      supabase.removeChannel(canal)
    }
  }, [userId, rol])

  return null
}
