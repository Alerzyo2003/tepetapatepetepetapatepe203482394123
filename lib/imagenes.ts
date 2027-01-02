// Compresión de imágenes en el navegador antes de subirlas a Supabase.
// Pensado para radiografías y fotos clínicas: WebP de alta calidad (se ve igual en pantalla, pesa mucho menos).

export const CONFIG_IMAGENES = {
  MAX_LADO: 3000,        // px del lado más largo (una panorámica suele medir ~2.900 px: no se reduce)
  CALIDAD: 0.9,          // 0.9 = alta calidad, apta para radiografías
  MAX_LADO_MINI: 400,    // miniatura para la grilla
  CALIDAD_MINI: 0.7,
  // Todo lo que no es radiografía ni foto clínica: logos, avatares, documentos, chat
  MAX_LADO_GENERAL: 1200,
  CALIDAD_GENERAL: 0.8,
}

export const ES_IMAGEN = (tipo: string) => ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(tipo)

// Tipo real del archivo. Las fotos sacadas con la cámara del celular a veces llegan sin tipo
// (o como HEIC en iPhone): se deduce por la extensión.
const POR_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf',
}
export function tipoDeArchivo(file: File): string {
  const t = (file.type || '').toLowerCase()
  if (t === 'image/jpg' || t === 'image/pjpeg') return 'image/jpeg'
  if (t && t !== 'application/octet-stream') return t
  return POR_EXTENSION[(file.name.split('.').pop() || '').toLowerCase()] || (t || '')
}
export const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
export const tipoPermitido = (file: File) => TIPOS_PERMITIDOS.includes(tipoDeArchivo(file))

export interface ImagenProcesada {
  archivo: Blob          // imagen a guardar (comprimida u original)
  tipo: string           // image/webp, image/jpeg o el tipo original
  extension: string
  miniatura: Blob | null // miniatura WebP (o null si no se pudo crear)
  comprimida: boolean
  pesoOriginal: number
  pesoFinal: number
}

async function cargar(file: File): Promise<{ img: CanvasImageSource; ancho: number; alto: number }> {
  // createImageBitmap respeta la orientación de las fotos de celular
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as any)
      // Fotos de celular de 12–200 MP: se achican de inmediato para no agotar la memoria del teléfono
      const lado = Math.max(bmp.width, bmp.height)
      if (lado > CONFIG_IMAGENES.MAX_LADO) {
        try {
          const f = CONFIG_IMAGENES.MAX_LADO / lado
          const chico = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * f), resizeHeight: Math.round(bmp.height * f), resizeQuality: 'high' } as any)
          bmp.close()
          return { img: chico, ancho: chico.width, alto: chico.height }
        } catch { /* se usa el tamaño completo */ }
      }
      return { img: bmp, ancho: bmp.width, alto: bmp.height }
    } catch { /* se intenta con <img> */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { img, ancho: img.naturalWidth, alto: img.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function dibujar(img: CanvasImageSource, ancho: number, alto: number, maxLado: number): HTMLCanvasElement {
  const escala = Math.min(1, maxLado / Math.max(ancho, alto))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(ancho * escala))
  canvas.height = Math.max(1, Math.round(alto * escala))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#ffffff' // fondo blanco por si el PNG tiene transparencia
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

const aBlob = (canvas: HTMLCanvasElement, tipo: string, calidad: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(resolve, tipo, calidad))

// WebP si el navegador lo permite; si no (Safari antiguo), JPEG de alta calidad
async function codificar(canvas: HTMLCanvasElement, calidad: number): Promise<{ blob: Blob; tipo: string; extension: string } | null> {
  const webp = await aBlob(canvas, 'image/webp', calidad)
  if (webp && webp.type === 'image/webp') return { blob: webp, tipo: 'image/webp', extension: 'webp' }
  const jpg = await aBlob(canvas, 'image/jpeg', calidad)
  return jpg ? { blob: jpg, tipo: 'image/jpeg', extension: 'jpg' } : null
}

const extensionDe = (file: File) => (file.name.split('.').pop() || 'bin').toLowerCase()

export async function procesarImagen(file: File, opciones: { calidadOriginal?: boolean } = {}): Promise<ImagenProcesada> {
  const C = CONFIG_IMAGENES
  const tipo = tipoDeArchivo(file)
  const esHeic = tipo === 'image/heic' || tipo === 'image/heif'
  const base: ImagenProcesada = {
    archivo: file, tipo, extension: extensionDe(file), miniatura: null,
    comprimida: false, pesoOriginal: file.size, pesoFinal: file.size,
  }
  if (!ES_IMAGEN(tipo)) return base

  let fuente: { img: CanvasImageSource; ancho: number; alto: number }
  try { fuente = await cargar(file) } catch {
    // HEIC que el navegador no sabe abrir: no se puede guardar porque después no se vería
    if (esHeic) throw new Error('Foto en formato HEIC no compatible. En el iPhone: Ajustes › Cámara › Formatos › "Más compatible".')
    return base
  }

  try {
    // Miniatura (siempre, también en calidad original)
    const mini = await codificar(dibujar(fuente.img, fuente.ancho, fuente.alto, C.MAX_LADO_MINI), C.CALIDAD_MINI)
    base.miniatura = mini?.blob || null

    if (!opciones.calidadOriginal || esHeic) {
      const grande = await codificar(dibujar(fuente.img, fuente.ancho, fuente.alto, C.MAX_LADO), C.CALIDAD)
      // Solo se usa la versión comprimida si realmente pesa menos (HEIC siempre se convierte)
      if (grande && (esHeic || grande.blob.size < file.size)) {
        return { ...base, archivo: grande.blob, tipo: grande.tipo, extension: grande.extension, comprimida: true, pesoFinal: grande.blob.size }
      }
    }
    if (esHeic) throw new Error('No se pudo convertir la foto HEIC.')
    return base
  } finally {
    if ('close' in (fuente.img as any)) (fuente.img as any).close?.()
  }
}

// Logos, avatares, documentos e imágenes del chat: máx. 1200 px y calidad 0.8, en WebP (o JPEG en navegadores antiguos).
// Las radiografías y fotos clínicas NO pasan por aquí: usan procesarImagen, con más detalle para poder diagnosticar.
export async function comprimirImagen(file: File): Promise<File> {
  const C = CONFIG_IMAGENES, tipo = tipoDeArchivo(file)
  if (!ES_IMAGEN(tipo)) throw new Error('El archivo no es una imagen (JPG, PNG, WebP o HEIC).')
  let fuente: { img: CanvasImageSource; ancho: number; alto: number }
  try { fuente = await cargar(file) } catch { throw new Error('No se pudo abrir la imagen. Prueba guardándola como JPG o PNG.') }
  try {
    const r = await codificar(dibujar(fuente.img, fuente.ancho, fuente.alto, C.MAX_LADO_GENERAL), C.CALIDAD_GENERAL)
    if (!r) throw new Error('No se pudo comprimir la imagen.')
    const yaEraChica = Math.max(fuente.ancho, fuente.alto) <= C.MAX_LADO_GENERAL && file.size <= r.blob.size
    if (yaEraChica && (tipo === 'image/webp' || tipo === 'image/jpeg' || tipo === 'image/png')) return new File([file], `imagen.${tipo.slice(6).replace('jpeg', 'jpg')}`, { type: tipo })
    return new File([r.blob], `imagen.${r.extension}`, { type: r.tipo })
  } finally {
    if ('close' in (fuente.img as any)) (fuente.img as any).close?.()
  }
}

export const formatoPeso = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
