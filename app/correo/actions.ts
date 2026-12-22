'use server'
// Acciones de servidor para enviar correos desde la app (requieren una sesión del equipo de la clínica).
import { type CookieOptions, createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/admin'
import { automaticosActivos, correoConfigurado, emailValido, enviarCorreo, listaPrueba } from '@/lib/correo/enviar'
import { plantillaIndicaciones, plantillaRecordatorioPresupuesto } from '@/lib/correo/plantillas'
import { enviarIndicacionesPostAtencion, indicacionesActivas } from '@/lib/correo/indicaciones'
import { candidatosPresupuesto, enviarRecordatoriosPresupuesto, presupuestosActivos } from '@/lib/correo/presupuestosSinComenzar'
import { plantillaCobranza, plantillaConfirmacion, plantillaCumpleanos, plantillaDocumento, plantillaPrueba, plantillaReagendarInasistencia, plantillaReagendarRechazada, plantillaRecordatorio } from '@/lib/correo/plantillas'
import { LOGO_BASE64, LOGO_CID } from '@/lib/correo/logo'
import { cobranzaActiva, enviarAvisosDeuda } from '@/lib/correo/cobranza'
import { enviarCorreoEnlace } from '@/lib/correo/reagendar'
import { enviarConfirmacionCitas, enviarRecordatoriosDelDia, fechaChile, registrarCorreo } from '@/lib/correo/citas'
import { ubicarArchivo } from '@/lib/archivosPrivados'

const BUCKET = 'correos_adjuntos'
const ROLES_EQUIPO = ['ADMIN', 'ASISTENTE', 'DENTISTA', 'RECEPCIONISTA']

async function usuarioActual() {
  const cookieStore = await cookies()
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      get(name: string) { return cookieStore.get(name)?.value },
      set(name: string, value: string, options: CookieOptions) { try { cookieStore.set(name, value, options) } catch { /* solo lectura */ } },
      remove(name: string, options: CookieOptions) { try { cookieStore.set(name, '', options) } catch { /* solo lectura */ } },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('No autenticado')
  // get_my_rol no entrega el rol si la cuenta tiene verificación en dos pasos y falta el código
  const [{ data: perfil }, { data: rol }] = await Promise.all([
    supabaseAdmin.from('perfiles').select('rol, nombre_completo').eq('id', user.id).single(),
    supabase.rpc('get_my_rol'),
  ])
  if (!perfil || !ROLES_EQUIPO.includes(rol)) throw new Error('Sin permisos')
  return { id: user.id, rol: perfil.rol as string, nombre: perfil.nombre_completo as string }
}

export async function estadoCorreo() {
  await usuarioActual()
  return { configurado: correoConfigurado(), casilla: process.env.SMTP_USER || null, automaticos: automaticosActivos(), soloA: listaPrueba(), cobranza: cobranzaActiva(), indicaciones: indicacionesActivas(), presupuestos: presupuestosActivos() }
}

export async function enviarConfirmacionCita(citaIds: string[]) {
  try {
    const u = await usuarioActual()
    if (!correoConfigurado()) return { enviado: false, motivo: 'no_configurado' }
    if (!automaticosActivos()) return { enviado: false, motivo: 'apagado' }
    return await enviarConfirmacionCitas(citaIds, u.id)
  } catch (e: any) {
    return { enviado: false, motivo: 'error', error: e?.message || String(e) }
  }
}

// Correo al paciente con su enlace para elegir otra hora (solicitud web rechazada o inasistencia).
// El enlace lo genera recepción (generar_enlace_reagendamiento); el envío comprueba que sea de esa cita y esté activo.
export async function enviarAvisoCitaRechazada(citaId: string, token: string) {
  try {
    const u = await usuarioActual()
    if (!correoConfigurado()) return { enviado: false, motivo: 'no_configurado' }
    if (!automaticosActivos()) return { enviado: false, motivo: 'apagado' }
    return await enviarCorreoEnlace(citaId, token, 'rechazada', u.id)
  } catch (e: any) {
    return { enviado: false, motivo: 'error', error: e?.message || String(e) }
  }
}

// Inasistencia: lo envía recepción a mano desde "No asistieron" (no depende de los correos automáticos)
export async function enviarEnlaceInasistenciaPorCorreo(citaId: string, token: string) {
  try {
    const u = await usuarioActual()
    if (!correoConfigurado()) return { enviado: false, motivo: 'no_configurado' }
    return await enviarCorreoEnlace(citaId, token, 'inasistencia', u.id)
  } catch (e: any) {
    return { enviado: false, motivo: 'error', error: e?.message || String(e) }
  }
}

export async function enviarDocumentoPorCorreo(p: {
  tipo: 'presupuesto' | 'receta' | 'comprobante'
  pacienteId: string
  para: string
  ruta: string               // archivo PDF ya subido al bucket correos_adjuntos
  nombreArchivo: string
  referenciaId?: string | null
  titulo?: string | null
  total?: number | null
  doctor?: string | null
  guardarEnFicha?: boolean   // guarda el correo en la ficha si no tenía uno
}) {
  let u: Awaited<ReturnType<typeof usuarioActual>>
  try { u = await usuarioActual() } catch (e: any) { return { ok: false, error: e?.message || 'Sin permisos' } }
  const para = String(p.para || '').trim()
  const borrar = () => supabaseAdmin.storage.from(BUCKET).remove([p.ruta]).catch(() => {})
  try {
    if (!correoConfigurado()) return { ok: false, error: 'El correo de la clínica aún no está configurado.' }
    if (!emailValido(para)) return { ok: false, error: 'El correo del paciente no es válido.' }
    if (!['presupuesto', 'receta', 'comprobante'].includes(p.tipo)) return { ok: false, error: 'Tipo de documento no válido.' }
    if (!p.ruta.startsWith(`${p.pacienteId}/`)) return { ok: false, error: 'Archivo no válido.' }

    const { data: pac } = await supabaseAdmin.from('pacientes').select('id, nombre, apellido, email').eq('id', p.pacienteId).single()
    if (!pac) return { ok: false, error: 'Paciente no encontrado.' }

    const { data: archivo, error: errDesc } = await supabaseAdmin.storage.from(BUCKET).download(p.ruta)
    if (errDesc || !archivo) return { ok: false, error: 'No se pudo leer el PDF.' }
    const contenido = Buffer.from(await archivo.arrayBuffer())

    const nombre = String(pac.nombre || '').trim().split(/\s+/)[0] || 'paciente'
    const { asunto, html, texto } = plantillaDocumento(p.tipo, nombre, { titulo: p.titulo || undefined, total: p.total || undefined, doctor: p.doctor || undefined })
    const nombreArchivo = (p.nombreArchivo || `${p.tipo}.pdf`).replace(/[^\w.\-]+/g, '_')

    try {
      await enviarCorreo({ para, asunto, html, texto, adjuntos: [{ filename: nombreArchivo, content: contenido, contentType: 'application/pdf' }] })
    } catch (e: any) {
      await registrarCorreo({ tipo: p.tipo, paciente_id: pac.id, referencia_id: p.referenciaId || null, para, asunto, estado: 'error', error: String(e?.message || e).slice(0, 500), enviado_por: u.id })
      return { ok: false, error: `No se pudo enviar: ${e?.message || e}` }
    }
    await registrarCorreo({ tipo: p.tipo, paciente_id: pac.id, referencia_id: p.referenciaId || null, para, asunto, estado: 'enviado', enviado_por: u.id })

    if (p.guardarEnFicha && !emailValido(pac.email)) {
      await supabaseAdmin.from('pacientes').update({ email: para }).eq('id', pac.id)
    }
    await supabaseAdmin.from('auditoria_clinica').insert({
      accion: 'CORREO / ENVÍO', tabla: 'correos_enviados', paciente_id: pac.id, registro_afectado_id: p.referenciaId || null,
      nombre_usuario: u.nombre || null,
      detalles: `Envió por correo ${p.tipo === 'comprobante' ? 'el comprobante de pago' : `la ${p.tipo === 'receta' ? 'receta' : 'cotización/presupuesto'}`} a ${para} (${pac.nombre} ${pac.apellido}).`,
    })
    return { ok: true, para }
  } finally {
    await borrar()
  }
}

export async function enviarCorreoPrueba(para: string) {
  try {
    const u = await usuarioActual()
    if (u.rol !== 'ADMIN') return { ok: false, error: 'Solo administración puede enviar la prueba.' }
    if (!correoConfigurado()) return { ok: false, error: 'Faltan las variables SMTP en Vercel.' }
    if (!emailValido(para)) return { ok: false, error: 'Correo no válido.' }
    const { asunto, html, texto } = plantillaPrueba()
    try {
      await enviarCorreo({ para, asunto, html, texto })
    } catch (e: any) {
      await registrarCorreo({ tipo: 'prueba', para, asunto, estado: 'error', error: String(e?.message || e).slice(0, 500), enviado_por: u.id })
      return { ok: false, error: String(e?.message || e) }
    }
    await registrarCorreo({ tipo: 'prueba', para, asunto, estado: 'enviado', enviado_por: u.id })
    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

// Ejecuta a mano el recordatorio de un día (para probar). Respeta el modo prueba (CORREO_SOLO_A).
export async function ejecutarRecordatoriosAhora(fechaISO?: string) {
  try {
    const u = await usuarioActual()
    if (u.rol !== 'ADMIN') return { ok: false, error: 'Solo administración.' }
    if (!correoConfigurado()) return { ok: false, error: 'Faltan las variables SMTP en Vercel.' }
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaISO || '') ? fechaISO! : fechaChile(1)
    if (!listaPrueba().length && !automaticosActivos()) {
      return { ok: false, error: 'Por seguridad, a mano solo se puede ejecutar en modo prueba (CORREO_SOLO_A) o con los automáticos activados.' }
    }
    // A mano: tanda corta para que la página no espere demasiado (lo que falte sale en la próxima tanda)
    const r = await enviarRecordatoriosDelDia(fecha, { max: 8, pausaMs: 3000 })
    return { ok: true, ...r }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

// Radiografías y documentos clínicos ya guardados en la ficha (bucket privado pacientes_docs)
const LIMITE_ADJUNTOS = 18 * 1024 * 1024 // los hosting suelen aceptar ~20-25 MB por correo
export async function enviarArchivosPacientePorCorreo(p: { pacienteId: string; para: string; documentoIds: string[]; guardarEnFicha?: boolean }) {
  let u: Awaited<ReturnType<typeof usuarioActual>>
  try { u = await usuarioActual() } catch (e: any) { return { ok: false, error: e?.message || 'Sin permisos' } }
  const para = String(p.para || '').trim()
  try {
    if (!correoConfigurado()) return { ok: false, error: 'El correo de la clínica aún no está configurado.' }
    if (!emailValido(para)) return { ok: false, error: 'El correo del paciente no es válido.' }
    if (!p.documentoIds?.length) return { ok: false, error: 'No hay archivos seleccionados.' }
    if (p.documentoIds.length > 15) return { ok: false, error: 'Máximo 15 archivos por correo.' }

    const { data: pac } = await supabaseAdmin.from('pacientes').select('id, nombre, apellido, email').eq('id', p.pacienteId).single()
    if (!pac) return { ok: false, error: 'Paciente no encontrado.' }
    const { data: docs } = await supabaseAdmin.from('documentos_pacientes')
      .select('id, titulo, nombre_archivo, url_archivo, tipo_archivo').eq('paciente_id', p.pacienteId).in('id', p.documentoIds)
    if (!docs?.length) return { ok: false, error: 'No se encontraron los archivos.' }

    const adjuntos: { filename: string; content: Buffer; contentType?: string }[] = []
    const usados = new Set<string>()
    let total = 0
    for (const d of docs) {
      const ruta = String(d.url_archivo || '')
      let buf: Buffer
      const ubicacion = ubicarArchivo(ruta, 'pacientes_docs')
      if (!ubicacion) {
        const r = await fetch(ruta)
        if (!r.ok) return { ok: false, error: `No se pudo leer “${d.titulo || d.nombre_archivo}”.` }
        buf = Buffer.from(await r.arrayBuffer())
      } else {
        const { data: f, error } = await supabaseAdmin.storage.from(ubicacion.bucket).download(ubicacion.ruta)
        if (error || !f) return { ok: false, error: `No se pudo leer “${d.titulo || d.nombre_archivo}”.` }
        buf = Buffer.from(await f.arrayBuffer())
      }
      total += buf.length
      if (total > LIMITE_ADJUNTOS) return { ok: false, error: 'Los archivos pesan demasiado para un solo correo (máx. 18 MB). Envíalos en dos correos.' }
      const ext = ruta.split('?')[0].split('.').pop() || (String(d.tipo_archivo || '').split('/')[1] || 'jpg')
      let base = String(d.titulo || d.nombre_archivo || 'documento').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^\w\s\-áéíóúñÁÉÍÓÚÑ]+/g, '').trim() || 'documento'
      let nombre = `${base}.${ext}`, k = 2
      while (usados.has(nombre)) nombre = `${base} (${k++}).${ext}`
      usados.add(nombre)
      adjuntos.push({ filename: nombre, content: buf, contentType: d.tipo_archivo || undefined })
    }

    const nombre = String(pac.nombre || '').trim().split(/\s+/)[0] || 'paciente'
    const titulo = docs.length === 1 ? (docs[0].titulo || docs[0].nombre_archivo) : null
    const { asunto, html, texto } = plantillaDocumento('rx', nombre, { cantidad: docs.length, titulo: titulo || undefined })
    try {
      await enviarCorreo({ para, asunto, html, texto, adjuntos })
    } catch (e: any) {
      await registrarCorreo({ tipo: 'rx', paciente_id: pac.id, referencia_id: docs.map((d: any) => d.id).join(','), para, asunto, estado: 'error', error: String(e?.message || e).slice(0, 500), enviado_por: u.id })
      return { ok: false, error: `No se pudo enviar: ${e?.message || e}` }
    }
    await registrarCorreo({ tipo: 'rx', paciente_id: pac.id, referencia_id: docs.map((d: any) => d.id).join(','), para, asunto, estado: 'enviado', enviado_por: u.id })
    if (p.guardarEnFicha && !emailValido(pac.email)) await supabaseAdmin.from('pacientes').update({ email: para }).eq('id', pac.id)
    await supabaseAdmin.from('auditoria_clinica').insert({
      accion: 'CORREO / ENVÍO', tabla: 'correos_enviados', paciente_id: pac.id, nombre_usuario: u.nombre || null,
      detalles: `Envió por correo ${docs.length} radiografía(s)/documento(s) a ${para} (${pac.nombre} ${pac.apellido}).`,
    })
    return { ok: true, para }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

// Envía ahora los avisos de deuda (hasta 8). Respeta el modo prueba.
export async function ejecutarCobranzaAhora() {
  try {
    const u = await usuarioActual()
    if (u.rol !== 'ADMIN') return { ok: false, error: 'Solo administración.' }
    if (!correoConfigurado()) return { ok: false, error: 'Faltan las variables SMTP en Vercel.' }
    if (!listaPrueba().length && !cobranzaActiva()) return { ok: false, error: 'Por seguridad, a mano solo se puede ejecutar en modo prueba (CORREO_SOLO_A) o con los avisos de deuda activados (CORREOS_COBRANZA).' }
    const r = await enviarAvisosDeuda({ max: 8, pausaMs: 3000 })
    return { ok: true, ...r }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

// Indicaciones después de la atención: envía ahora las de las últimas 26 horas (máximo 8 por vez)
export async function ejecutarIndicacionesAhora() {
  try {
    const u = await usuarioActual()
    if (u.rol !== 'ADMIN') return { ok: false, error: 'Solo administración.' }
    if (!correoConfigurado()) return { ok: false, error: 'Faltan las variables SMTP en Vercel.' }
    if (!listaPrueba().length && !indicacionesActivas()) return { ok: false, error: 'Por seguridad, a mano solo se puede ejecutar en modo prueba (CORREO_SOLO_A) o con las indicaciones activadas (CORREOS_INDICACIONES).' }
    return { ok: true, ...(await enviarIndicacionesPostAtencion({ max: 8, pausaMs: 3000 })) }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

// Presupuestos sin comenzar: quiénes recibirían hoy el recordatorio
export async function candidatosRecordatorioPresupuesto() {
  try {
    const u = await usuarioActual()
    if (u.rol !== 'ADMIN') return { ok: false as const, error: 'Solo administración.' }
    return { ok: true as const, candidatos: await candidatosPresupuesto() }
  } catch (e: any) {
    return { ok: false as const, error: e?.message || String(e) }
  }
}

export async function ejecutarPresupuestosAhora() {
  try {
    const u = await usuarioActual()
    if (u.rol !== 'ADMIN') return { ok: false, error: 'Solo administración.' }
    if (!correoConfigurado()) return { ok: false, error: 'Faltan las variables SMTP en Vercel.' }
    if (!listaPrueba().length && !presupuestosActivos()) return { ok: false, error: 'Por seguridad, a mano solo se puede ejecutar en modo prueba (CORREO_SOLO_A) o con el recordatorio de presupuestos activado (CORREOS_PRESUPUESTOS).' }
    return { ok: true, ...(await enviarRecordatoriosPresupuesto({ max: 8, pausaMs: 3000 })) }
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) }
  }
}

// Vista previa de cada tipo de correo (con datos de ejemplo), para ver cómo le llega al paciente
export async function vistaPreviaCorreo(tipo: string) {
  await usuarioActual()
  const manana = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const cita = { id: 'ejemplo', inicio: `${manana} 10:30:00`, doctor: 'Dr(a). Nombre Apellido' }
  const r =
    tipo === 'recordatorio' ? plantillaRecordatorio('Paciente', manana, [cita]) :
    tipo === 'confirmacion' ? plantillaConfirmacion('Paciente', [cita]) :
    tipo === 'presupuesto' ? plantillaDocumento('presupuesto', 'Paciente', { titulo: 'Plan de tratamiento', total: 450000 }) :
    tipo === 'receta' ? plantillaDocumento('receta', 'Paciente', { doctor: 'Dr(a). Nombre Apellido' }) :
    tipo === 'comprobante' ? plantillaDocumento('comprobante', 'Paciente', { total: 59000 }) :
    tipo === 'rx' ? plantillaDocumento('rx', 'Paciente', { cantidad: 2 }) :
    tipo === 'reagendar_inasistencia' ? plantillaReagendarInasistencia('Paciente', cita, 'https://agendar.clinicadignidad.cl/reagendar/ejemplo') :
    tipo === 'reagendar' ? plantillaReagendarRechazada('Paciente', cita, 'https://agendar.clinicadignidad.cl/reagendar/ejemplo') :
    tipo === 'cumpleanos' ? plantillaCumpleanos('Paciente') :
    tipo === 'indicaciones' ? plantillaIndicaciones('Paciente', ['cirugia'], ['Exodoncia Simple (pieza 36)']) :
    tipo === 'indicaciones_endodoncia' ? plantillaIndicaciones('Paciente', ['endodoncia'], ['Tratamiento Endodoncia Molar (pieza 46)']) :
    tipo === 'indicaciones_ortodoncia' ? plantillaIndicaciones('Paciente', ['ortodoncia'], ['Instalación De Ortodoncia (Por Arcada)']) :
    tipo === 'indicaciones_otras' ? plantillaIndicaciones('Paciente', ['protesis', 'periodoncia', 'blanqueamiento'], ['Prótesis Parcial de Acrílico', 'Pulido Radicular', 'Blanqueamiento']) :
    tipo === 'presupuesto_recordatorio' ? plantillaRecordatorioPresupuesto('Paciente', [{ titulo: 'Endodoncia Molar, Corona Libre de Metal', total: 520000 }], 1) :
    tipo === 'presupuesto_recordatorio_2' ? plantillaRecordatorioPresupuesto('Paciente', [{ titulo: 'Implante unitario', total: 890000 }], 2) :
    tipo === 'cobranza' ? plantillaCobranza('Paciente', 96000, [{ prestacion: 'Endodoncia Molar', saldo: 66000 }, { prestacion: 'Resina Simple', saldo: 30000 }]) :
    plantillaPrueba()
  return { asunto: r.asunto, html: r.html.replace(`cid:${LOGO_CID}`, `data:image/png;base64,${LOGO_BASE64}`) }
}
