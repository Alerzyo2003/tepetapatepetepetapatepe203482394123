// Guarda y abre scanners de la ficha. Se comprimen en el navegador y se suben en partes a un espacio privado.
import { supabase } from '@/lib/supabase'
import type { Archivo, Serie } from './dicom'

const BUCKET = 'scanners', PARTE = 40 * 1024 * 1024
export type ScannerGuardado = { id: string; paciente_id: string; nombre: string; serie: string; paciente_archivo: string | null; fecha_estudio: string | null; cortes: number; bytes: number; partes: number; vista: any; subido_por_nombre: string | null; creado_en: string }
export const esSoloStl = (s: { serie: string }) => s.serie.startsWith('sin-serie-stl')
type ParaSubir = Pick<Serie, 'id' | 'paciente' | 'fecha' | 'total'> & { cortes: { blob: Blob; sintaxis: string }[]; extension?: string }
const respirar = () => new Promise<void>(r => setTimeout(r, 0))
const ruta = (paciente: string, id: string, n: number) => `${paciente}/${id}/${String(n).padStart(4, '0')}`
const rutas = (paciente: string, id: string, partes: number) => Array.from({ length: partes }, (_, i) => ruta(paciente, id, i + 1))

export async function listarScanners(paciente: string): Promise<ScannerGuardado[]> {
  const { data, error } = await supabase.from('scanners').select('*').eq('paciente_id', paciente).order('creado_en', { ascending: false })
  if (error) throw new Error('No se pudieron cargar los scanners guardados.')
  return data || []
}

async function anotar(accion: string, detalles: string, paciente: string, id: string) {
  const { data: { user } } = await supabase.auth.getUser()
  const { error } = await supabase.from('auditoria_clinica').insert([{ usuario_id: user?.id, accion, tabla: 'scanners', detalles, paciente_id: paciente, registro_afectado_id: id }])
  if (error) console.warn('No se pudo registrar en auditoría', error.message)
}

async function conReintento<T>(f: () => Promise<{ data: T; error: any }>, mensaje: string): Promise<T> {
  let ultimo: any
  for (let i = 0; i < 4; i++) {
    const { data, error } = await f()
    if (!error) return data
    ultimo = error
    if (/exist|duplicate/i.test(error.message || '')) return data // la parte ya había llegado
    await new Promise(r => setTimeout(r, 1000 * 2 ** i))
  }
  console.error(mensaje, ultimo)
  throw new Error(mensaje)
}

export async function guardarScanner(paciente: string, serie: ParaSubir, nombre: string, vista: any, avance: (t: string) => void, seguir: () => boolean): Promise<ScannerGuardado> {
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate')
  const id = crypto.randomUUID(), archivos = serie.cortes, total = archivos.reduce((a, c) => a + c.blob.size, 0)
  let pendiente: Uint8Array[] = [], peso = 0, partes = 0, bytes = 0, leido = 0, falla: any = null
  const zip = new Zip((err, dato) => { if (err) falla = err; else { pendiente.push(dato); peso += dato.length } })
  const subir = async (todo: boolean) => {
    while (peso >= PARTE || (todo && peso > 0)) {
      const blob = new Blob(pendiente as BlobPart[]), trozo = blob.slice(0, PARTE), resto = new Uint8Array(await blob.slice(PARTE).arrayBuffer())
      pendiente = resto.length ? [resto] : []; peso = resto.length
      const n = partes + 1
      await conReintento(() => supabase.storage.from(BUCKET).upload(ruta(paciente, id, n), trozo, { contentType: 'application/octet-stream', cacheControl: '31536000' }) as any, 'Se cortó la subida. Revisa el internet e intenta de nuevo.')
      partes = n; bytes += trozo.size
    }
  }
  try {
    for (let i = 0; i < archivos.length; i++) {
      const c = archivos[i], simple = /^1\.2\.840\.10008\.1\.2(\.[12])?$/.test(c.sintaxis), nombreZip = `${String(i + 1).padStart(5, '0')}.${serie.extension || 'dcm'}`
      const f = simple ? new ZipDeflate(nombreZip, { level: 4 }) : new ZipPassThrough(nombreZip)
      zip.add(f)
      for (let p = 0; p < c.blob.size; p += 4194304) {
        if (!seguir()) throw new Error('Guardado cancelado.')
        const trozo = new Uint8Array(await c.blob.slice(p, p + 4194304).arrayBuffer().catch(() => { throw new Error('No se pudo leer el archivo original. ¿Sacaste el CD o el pendrive?') }))
        f.push(trozo, p + 4194304 >= c.blob.size); leido += trozo.length
        if (falla) throw falla
        await subir(false)
      }
      if (i % 4 === 0) { avance(`Guardando ${Math.min(99, Math.round((leido / total) * 100))}%`); await respirar() }
    }
    zip.end(); await subir(true)
    if (!seguir()) throw new Error('Guardado cancelado.')
    const f = serie.fecha, { data, error } = await supabase.from('scanners').insert([{
      id, paciente_id: paciente, nombre: nombre.trim().slice(0, 120) || 'Scanner', serie: serie.id, paciente_archivo: serie.paciente || null,
      fecha_estudio: /^\d{8}$/.test(f) && !Number.isNaN(Date.parse(`${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6)}`)) ? `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6)}` : null, cortes: serie.total, bytes, partes, vista,
    }]).select('*').single()
    if (error) throw new Error(error.code === '23505' ? 'Este scanner ya estaba guardado en la ficha.' : 'No se pudo registrar el scanner en la ficha.')
    await anotar('CREAR', `Guardó ${serie.total ? 'el scanner' : 'los modelos STL'} "${data.nombre}"${serie.total ? ` (${serie.total} cortes)` : ''} en la ficha`, paciente, id)
    return data
  } catch (e) {
    // No dejar partes sueltas ocupando espacio
    await supabase.storage.from(BUCKET).remove(rutas(paciente, id, partes + 1)).catch(() => {})
    throw e
  }
}

export async function descargarScanner(s: ScannerGuardado, avance: (t: string) => void): Promise<Archivo[]> {
  const { abrirZip } = await import('./dicom'), partes: Blob[] = []
  for (let n = 1; n <= s.partes; n++) {
    avance(s.partes > 1 ? `Descargando parte ${n} de ${s.partes}` : 'Descargando')
    partes.push(await conReintento(() => supabase.storage.from(BUCKET).download(ruta(s.paciente_id, s.id, n)) as any, 'No se pudo descargar el scanner. Revisa el internet e intenta de nuevo.'))
  }
  const zip = new File(partes, 'scanner.zip')
  if (zip.size !== Number(s.bytes)) throw new Error('El scanner guardado está incompleto. Vuelve a abrirlo; si sigue igual, avisa a administración.')
  anotar('VER', `Abrió el scanner "${s.nombre}"`, s.paciente_id, s.id)
  return (await abrirZip(zip, avance)).sort((a, b) => a.nombre.localeCompare(b.nombre))
}

// Modelos STL: van comprimidos en la misma carpeta del scanner
export async function subirModelo(s: ScannerGuardado, id: string, archivo: Blob) {
  const { gzipSync } = await import('fflate'), z = new Blob([gzipSync(new Uint8Array(await archivo.arrayBuffer()), { level: 4 }) as Uint8Array<ArrayBuffer>])
  if (z.size > 50 * 1024 * 1024) throw new Error('El modelo STL es demasiado grande para guardarlo. Expórtalo con menos resolución.')
  await conReintento(() => supabase.storage.from(BUCKET).upload(`${s.paciente_id}/${s.id}/m-${id}`, z, { contentType: 'application/octet-stream', cacheControl: '31536000' }) as any, 'No se pudo subir el modelo STL.')
}
export async function bajarModelo(s: ScannerGuardado, id: string): Promise<ArrayBuffer> {
  const b: Blob = await conReintento(() => supabase.storage.from(BUCKET).download(`${s.paciente_id}/${s.id}/m-${id}`) as any, 'No se pudo descargar un modelo STL.')
  const { gunzipSync } = await import('fflate')
  return gunzipSync(new Uint8Array(await b.arrayBuffer())).slice().buffer as ArrayBuffer
}

// La captura queda como una imagen más en "RX y Multimedia"
export async function guardarCaptura(paciente: string, lienzo: HTMLCanvasElement, titulo: string) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('No hay sesión activa.')
  const png = await new Promise<Blob | null>(r => lienzo.toBlob(r, 'image/png'))
  if (!png) throw new Error('No se pudo crear la imagen.')
  const { procesarImagen } = await import('@/lib/imagenes'), img = await procesarImagen(new File([png], 'captura.png', { type: 'image/png' }))
  const st = supabase.storage.from('pacientes_docs'), base = `${paciente}/${Date.now()}_scanner`, ruta1 = `${base}.${img.extension}`
  const { error } = await st.upload(ruta1, img.archivo, { contentType: img.tipo, cacheControl: '31536000' })
  if (error) throw new Error('No se pudo guardar la captura.')
  let mini: string | null = null
  if (img.miniatura) { const { error: e } = await st.upload(`${base}_mini.webp`, img.miniatura, { contentType: img.miniatura.type || 'image/webp', cacheControl: '31536000' }); if (!e) mini = `${base}_mini.webp` }
  const { data, error: e2 } = await supabase.from('documentos_pacientes').insert([{ paciente_id: paciente, nombre_archivo: `${titulo}.${img.extension}`, url_archivo: ruta1, url_miniatura: mini, tipo_archivo: img.tipo, titulo, profesional_id: user.id }]).select('id')
  if (e2) { await st.remove([ruta1, ...(mini ? [mini] : [])]); throw new Error('No se pudo registrar la captura en la ficha.') }
  await anotar('CREAR', `Guardó una captura del scanner: "${titulo}"`, paciente, data?.[0]?.id || '')
}

export async function guardarVista(s: ScannerGuardado, vista: any) {
  const { data, error } = await supabase.from('scanners').update({ vista }).eq('id', s.id).select('id')
  if (error || !data?.length) throw new Error('No se pudieron guardar las mediciones.')
}

export async function borrarScanner(s: ScannerGuardado) {
  const { data, error } = await supabase.from('scanners').delete().eq('id', s.id).select('id')
  if (error || !data?.length) throw new Error('No se pudo eliminar. Solo administración puede hacerlo.')
  const { data: otros } = await supabase.storage.from(BUCKET).list(`${s.paciente_id}/${s.id}`, { limit: 1000 })
  const { error: e2 } = await supabase.storage.from(BUCKET).remove([...new Set([...rutas(s.paciente_id, s.id, s.partes), ...(otros || []).map(o => `${s.paciente_id}/${s.id}/${o.name}`)])])
  if (e2) console.warn('Quedaron partes del scanner sin borrar', s.id, e2.message)
  await anotar('ELIMINAR', `Eliminó el scanner "${s.nombre}" de la ficha`, s.paciente_id, s.id)
}
