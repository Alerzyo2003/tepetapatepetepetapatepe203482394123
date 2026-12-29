// Archivos de pacientes y del chat: los buckets son privados, así que para ver un archivo hay que pedir un link temporal.
// Los registros nuevos guardan solo la ruta; los antiguos guardaron la URL pública completa
// (…/storage/v1/object/public/<bucket>/<ruta>), que deja de funcionar cuando el bucket es privado.
import type { SupabaseClient } from '@supabase/supabase-js'

export const SEGUNDOS_LINK = 3600

export type Ubicacion = { bucket: string; ruta: string }

// Dónde está guardado un archivo. null = no está en el almacenamiento propio (link externo o vacío)
export function ubicarArchivo(ref: unknown, bucketPorDefecto: string): Ubicacion | null {
  const texto = String(ref ?? '').trim()
  if (!texto) return null
  if (!/^https?:\/\//i.test(texto)) return { bucket: bucketPorDefecto, ruta: texto }
  const m = texto.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/)
  if (!m) return null
  try {
    return { bucket: decodeURIComponent(m[1]), ruta: decodeURIComponent(m[2]) }
  } catch {
    return { bucket: m[1], ruta: m[2] }
  }
}

// Firma varios archivos (una llamada por bucket) y devuelve una función que entrega el link temporal de cada uno
export async function firmarArchivos(supabase: SupabaseClient, refs: unknown[], bucketPorDefecto: string) {
  const porBucket = new Map<string, Set<string>>()
  for (const ref of refs) {
    const u = ubicarArchivo(ref, bucketPorDefecto)
    if (!u) continue
    if (!porBucket.has(u.bucket)) porBucket.set(u.bucket, new Set())
    porBucket.get(u.bucket)!.add(u.ruta)
  }
  const firmadas = new Map<string, string>()
  await Promise.all(Array.from(porBucket, async ([bucket, rutas]) => {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(Array.from(rutas), SEGUNDOS_LINK)
    for (const f of data || []) if (f.path && f.signedUrl) firmadas.set(`${bucket}/${f.path}`, f.signedUrl)
  }))
  return (ref: unknown): string | null => {
    const u = ubicarArchivo(ref, bucketPorDefecto)
    if (!u) return ref ? String(ref) : null
    return firmadas.get(`${u.bucket}/${u.ruta}`) || null
  }
}

// Descarga directa: el servidor entrega el archivo como adjunto, así el navegador lo guarda en vez de abrirlo en otra página
export function descargarFirmado(url: string | null, nombre: string) {
  if (!url) return false
  const a = document.createElement('a')
  a.href = `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(nombre)}`
  a.rel = 'noopener noreferrer'
  document.body.appendChild(a); a.click(); a.remove()
  return true
}
