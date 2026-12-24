// Lee un scanner dental (CBCT) en formato DICOM dentro del navegador. Nada sale del computador.
// El volumen queda siempre ordenado igual: x hacia la IZQUIERDA del paciente, y hacia ATRÁS, z hacia ARRIBA.
import dicomParser from 'dicom-parser'

export type Archivo = { nombre: string; blob: Blob }
type V3 = [number, number, number]

type Corte = {
  blob: Blob; frames: number; filas: number; columnas: number; bits: number; guardados: number; signo: boolean; sintaxis: string
  offset: number; largo: number; pendiente: number; intercepto: number; invertido: boolean
  pos: V3 | null; ori: number[] | null; espacio: [number, number] | null; paso: number | null; posFrames: (V3 | null)[] | null
  numero: number; ventana: [number, number] | null
}
export type Serie = { id: string; descripcion: string; modalidad: string; paciente: string; fecha: string; cortes: Corte[]; total: number }

export type Volumen = {
  datos: Int16Array; dims: V3; mm: V3
  ventanaEstudio: [number, number] | null; ventanaAuto: [number, number]; rango: [number, number]
  conMedidas: boolean; conLados: boolean; avisos: string[]; reducido: boolean
}

const DESCARTAR = /\.(exe|dll|jpe?g|png|gif|bmp|pdf|txt|html?|xml|ini|inf|ico|js|css|zip|rar|stl|ply|mp4|avi|db|log|chm|msi|cab|jar|json|docx?|url|lnk)$/i
const respirar = () => new Promise<void>(r => setTimeout(r, 0))
const numeros = (t?: string) => (t || '').split('\\').map(Number).filter(n => Number.isFinite(n))

// ---------- Archivos ----------
export async function abrirZip(zip: File, avance: (t: string) => void): Promise<Archivo[]> {
  const { Unzip, UnzipInflate } = await import('fflate')
  const salida: Archivo[] = []
  let fallo: any = null
  const un = new Unzip(f => {
    if (f.name.endsWith('/') || (DESCARTAR.test(f.name) && !/\.stl$/i.test(f.name)) || f.name.startsWith('__MACOSX')) return
    const partes: BlobPart[] = []
    f.ondata = (err, dato, fin) => {
      if (err) { fallo = err; return }
      partes.push(dato.slice() as Uint8Array<ArrayBuffer>)
      if (fin) salida.push({ nombre: f.name, blob: new Blob(partes) })
    }
    f.start()
  })
  un.register(UnzipInflate)
  const lector = zip.stream().getReader()
  let leido = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) { un.push(new Uint8Array(0), true); break }
    un.push(value); leido += value.length
    if (fallo) throw new Error('El ZIP está dañado o tiene clave.')
    avance(`Descomprimiendo ${Math.round((leido / zip.size) * 100)}%`)
    await respirar()
  }
  if (fallo) throw new Error('El ZIP está dañado o tiene clave.')
  return salida
}

// ---------- Encabezados ----------
function leer(bytes: Uint8Array): any | null {
  const conMarca = bytes.length > 132 && String.fromCharCode(...bytes.subarray(128, 132)) === 'DICM'
  // Algunos equipos antiguos guardan el DICOM sin la marca inicial
  const opciones: any = { untilTag: 'x7fe00010' }
  if (!conMarca) {
    if (bytes[0] !== 8 || bytes[1] !== 0) return null
    opciones.TransferSyntaxUID = bytes[4] >= 65 && bytes[4] <= 90 && bytes[5] >= 65 && bytes[5] <= 90 ? '1.2.840.10008.1.2.1' : '1.2.840.10008.1.2'
  }
  const ds = dicomParser.parseDicom(bytes, opciones)
  return ds.elements.x7fe00010 ? Object.assign(ds, { sintaxis: ds.string('x00020010') || opciones.TransferSyntaxUID }) : null
}

const texto = (ds: any, tag: string) => {
  const e = ds.elements[tag]; if (!e || !e.length) return ''
  const b = ds.byteArray.subarray(e.dataOffset, e.dataOffset + e.length)
  return new TextDecoder(/192/.test(ds.string('x00080005') || '') ? 'utf-8' : 'latin1').decode(b).replace(/\0/g, '').trim()
}
const sub = (ds: any, ...tags: string[]) => tags.reduce((d, t) => d?.elements?.[t]?.items?.[0]?.dataSet, ds)

async function encabezado(a: Archivo): Promise<{ clave: string; serie: Omit<Serie, 'cortes' | 'total' | 'id'>; corte: Corte } | null> {
  let ds: any = null
  try { ds = leer(new Uint8Array(await a.blob.slice(0, 256 * 1024).arrayBuffer())) } catch { /* encabezado más largo */ }
  if (!ds && a.blob.size > 256 * 1024) { try { ds = leer(new Uint8Array(await a.blob.arrayBuffer())) } catch { return null } }
  if (!ds) return null
  const filas = ds.uint16('x00280010'), columnas = ds.uint16('x00280011'), bits = ds.uint16('x00280100')
  if (!filas || !columnas || (bits !== 8 && bits !== 16) || (ds.uint16('x00280002') || 1) !== 1) return null
  const frames = Number(ds.string('x00280008')) || 1
  const comun = sub(ds, 'x52009229')
  const medidas = sub(comun, 'x00289110') || sub(ds, 'x52009230', 'x00289110') || ds
  const ori = numeros((sub(comun, 'x00209116') || sub(ds, 'x52009230', 'x00209116') || ds).string('x00200037'))
  const esp = numeros(medidas.string('x00280030') || ds.string('x00181164'))
  const v3 = (n: number[]): V3 | null => n.length === 3 ? n as V3 : null
  const porFrame = ds.elements.x52009230?.items
  const reescala = sub(comun, 'x00289145') || sub(ds, 'x52009230', 'x00289145') || ds
  const voi = sub(comun, 'x00289132') || sub(ds, 'x52009230', 'x00289132') || ds
  const wc = numeros(voi.string('x00281050'))[0], ww = numeros(voi.string('x00281051'))[0]
  const px = ds.elements.x7fe00010
  const orientacion = ori.length === 6 ? ori : null
  return {
    clave: [ds.string('x0020000e') || 'sin-serie', filas, columnas, orientacion?.map(n => Math.round(n * 10)).join() || '', frames > 1 ? ds.string('x00080018') : ''].join('|'),
    serie: {
      descripcion: texto(ds, 'x0008103e'), modalidad: ds.string('x00080060') || '',
      paciente: texto(ds, 'x00100010').replace(/\^+/g, ' ').trim(), fecha: ds.string('x00080020') || '',
    },
    corte: {
      blob: a.blob, frames, filas, columnas, bits, guardados: ds.uint16('x00280101') || bits, signo: ds.uint16('x00280103') === 1, sintaxis: ds.sintaxis,
      offset: px.dataOffset, largo: px.length,
      pendiente: numeros(reescala.string('x00281053'))[0] || 1, intercepto: numeros(reescala.string('x00281052'))[0] || 0,
      invertido: (ds.string('x00280004') || '').trim() === 'MONOCHROME1',
      pos: v3(numeros(ds.string('x00200032'))), ori: orientacion, espacio: esp.length >= 2 ? [esp[0], esp[1]] : null,
      paso: Math.abs(numeros(medidas.string('x00180088'))[0] || numeros(medidas.string('x00180050'))[0] || 0) || null,
      posFrames: porFrame?.length === frames && frames > 1 ? porFrame.map((i: any) => v3(numeros(sub(i.dataSet, 'x00209113')?.string('x00200032')))) : null,
      numero: Number(ds.string('x00200013')) || 0, ventana: ww > 0 && Number.isFinite(wc) ? [wc, ww] : null,
    },
  }
}

export async function leerEstudio(archivos: Archivo[], avance: (t: string) => void): Promise<Serie[]> {
  const series = new Map<string, Serie>()
  const lista = archivos.filter(a => !DESCARTAR.test(a.nombre) && a.blob.size > 200)
  for (let i = 0; i < lista.length; i += 24) {
    const grupo = await Promise.all(lista.slice(i, i + 24).map(encabezado))
    for (const h of grupo) {
      if (!h) continue
      const s = series.get(h.clave) || { id: h.clave, ...h.serie, cortes: [], total: 0 }
      s.cortes.push(h.corte); s.total += h.corte.frames
      series.set(h.clave, s)
    }
    avance(`Leyendo archivos ${Math.min(i + 24, lista.length)} de ${lista.length}`)
    await respirar()
  }
  // Las series con pocos cortes son imágenes sueltas (guías, capturas): no forman un volumen
  return [...series.values()].filter(s => s.total >= 8).sort((a, b) => b.total * b.cortes[0].filas - a.total * a.cortes[0].filas)
}

// ---------- Píxeles ----------
let openjpeg: Promise<any> | null = null
function cargarOpenJpeg(): Promise<any> {
  return openjpeg ||= new Promise((ok, mal) => {
    const s = document.createElement('script')
    s.src = '/scanner/openjpegjs_decode.js'
    s.onload = () => (window as any).OpenJPEGJS().then(ok, mal)
    s.onerror = () => { openjpeg = null; mal(new Error('No se pudo cargar el lector de imágenes comprimidas.')) }
    document.head.appendChild(s)
  })
}

function rle(b: Uint8Array, n: number, bytesPix: number): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), salida = new Uint8Array(n * bytesPix)
  for (let s = 0; s < v.getUint32(0, true); s++) {
    let i = v.getUint32(4 + s * 4, true), o = 0
    while (o < n && i < b.length) {
      const c = b[i++]
      if (c < 128) for (let k = 0; k <= c && o < n; k++) salida[o++ * bytesPix + (bytesPix - 1 - s)] = b[i++]
      else if (c > 128) { const x = b[i++]; for (let k = 0; k < 257 - c && o < n; k++) salida[o++ * bytesPix + (bytesPix - 1 - s)] = x }
    }
  }
  return salida
}

async function framesDe(c: Corte): Promise<(i: number) => Promise<Uint8Array>> {
  const n = c.filas * c.columnas, tam = n * (c.bits / 8)
  if (['1.2.840.10008.1.2', '1.2.840.10008.1.2.1', '1.2.840.10008.1.2.2'].includes(c.sintaxis)) {
    return async i => {
      const b = new Uint8Array(await c.blob.slice(c.offset + i * tam, c.offset + (i + 1) * tam).arrayBuffer())
      if (b.length < tam) throw new Error('Hay un corte incompleto: el estudio no se copió bien.')
      if (c.sintaxis.endsWith('.2.2') && c.bits === 16) for (let k = 0; k < b.length; k += 2) { const t = b[k]; b[k] = b[k + 1]; b[k + 1] = t }
      return b
    }
  }
  const s = c.sintaxis.split('.').pop()!
  if (!['57', '70', '90', '91', '5'].includes(s)) throw new Error('Este scanner usa una compresión que el visor todavía no lee. Pide el estudio en "DICOM sin comprimir".')
  const bytes = new Uint8Array(await c.blob.arrayBuffer())
  const ds: any = dicomParser.parseDicom(bytes), px = ds.elements.x7fe00010
  const tabla = px.basicOffsetTable?.length ? px.basicOffsetTable : c.frames > 1 && px.fragments.length !== c.frames ? dicomParser.createJPEGBasicOffsetTable(ds, px) : null
  const trozo = (i: number): Uint8Array => c.frames === 1 ? dicomParser.readEncapsulatedPixelDataFromFragments(ds, px, 0, px.fragments.length) as any
    : tabla ? dicomParser.readEncapsulatedImageFrame(ds, px, i, tabla) as any : dicomParser.readEncapsulatedPixelDataFromFragments(ds, px, i, 1) as any
  if (s === '5') return async i => rle(trozo(i), n, c.bits / 8)
  if (s === '57' || s === '70') {
    // @ts-expect-error la librería no trae tipos
    const { Decoder } = await import('jpeg-lossless-decoder-js')
    return async i => { const t = trozo(i).slice(); return new Uint8Array(new Decoder().decompress(t.buffer as ArrayBuffer, 0, t.length)) }
  }
  const mod = await cargarOpenJpeg()
  return async i => {
    const t = trozo(i), d = new mod.J2KDecoder()
    try { d.getEncodedBuffer(t.length).set(t); d.decode(); return d.getDecodedBuffer().slice() } finally { d.delete() }
  }
}

// ---------- Volumen ----------
const cruz = (a: number[], b: number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const punto = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export async function armarVolumen(serie: Serie, avance: (t: string) => void, maxVoxeles = 160e6): Promise<Volumen> {
  const avisos: string[] = [], c0 = serie.cortes[0]
  const { filas, columnas } = c0
  const conLados = !!c0.ori
  const ori = c0.ori || [1, 0, 0, 0, 1, 0]
  const ejeCol = ori.slice(0, 3), ejeFil = ori.slice(3), normal = cruz(ejeCol, ejeFil)
  if (!conLados) avisos.push('El archivo no indica la orientación: no se muestran los lados del paciente.')

  // Posición de cada corte a lo largo del estudio
  let lista: { c: Corte; f: number; p: number }[] = []
  const conPosicion = serie.cortes.every(c => c.frames > 1 ? (c.posFrames ? c.posFrames.every(Boolean) : true) : !!c.pos)
  for (const c of serie.cortes) for (let f = 0; f < c.frames; f++) {
    const p = c.frames > 1 ? (conPosicion && c.posFrames ? punto(c.posFrames[f]!, normal) : f * (c.paso || 1)) : conPosicion ? punto(c.pos!, normal) : c.numero * (c.paso || 1)
    lista.push({ c, f, p })
  }
  lista.sort((a, b) => a.p - b.p)
  lista = lista.filter((x, i) => i === 0 || x.p - lista[i - 1].p > 1e-3) // cortes repetidos
  if (lista.length < 8) throw new Error('El estudio no trae suficientes cortes para armar el volumen.')
  const saltos = lista.slice(1).map((x, i) => x.p - lista[i].p).sort((a, b) => a - b), paso = saltos[saltos.length >> 1]
  let nk = lista.length
  if (saltos[saltos.length - 1] > paso * 1.2 || saltos[0] < paso * 0.8) {
    // Faltan cortes o están a distancia irregular: se respeta la posición real repitiendo el más cercano
    avisos.push('Faltan cortes o están a distancia irregular: puede haber zonas incompletas.')
    nk = Math.min(Math.round((lista[lista.length - 1].p - lista[0].p) / paso) + 1, 2000)
    let j = 0
    lista = Array.from({ length: nk }, (_, k) => {
      const p = lista[0].p + k * paso
      while (j + 1 < lista.length && Math.abs(lista[j + 1].p - p) <= Math.abs(lista[j].p - p)) j++
      return { ...lista[j], p }
    })
  }

  const conMedidas = !!c0.espacio && (conPosicion && c0.frames === 1 || !!c0.paso || !!c0.posFrames)
  if (!conMedidas) avisos.push('El archivo no trae la escala: las mediciones están desactivadas.')
  const [mmFil, mmCol] = c0.espacio || [1, 1]

  // Reduce la resolución si no cabe en la memoria del equipo
  let r = 1
  while ((columnas / r) * (filas / r) * (nk / r) > maxVoxeles) r++
  const nc = Math.floor(columnas / r), nf = Math.floor(filas / r), nz = Math.floor(nk / r)
  if (r > 1) avisos.push('Estudio muy grande: se muestra con menos detalle para que el computador responda.')

  // Eje de cada dirección del archivo dentro del paciente (0 izquierda, 1 atrás, 2 arriba)
  const eje = (v: number[]) => { const a = v.map(Math.abs), i = a.indexOf(Math.max(...a)); return { i, s: v[i] < 0 ? -1 : 1, puro: a[i] } }
  let ejes = [eje(ejeCol), eje(ejeFil), eje(normal)]
  if (new Set(ejes.map(e => e.i)).size < 3) ejes = [0, 1, 2].map(i => ({ i, s: 1, puro: 0 }))
  if (ejes.some(e => e.puro < 0.99)) avisos.push('El estudio está inclinado respecto del paciente: los lados son aproximados.')
  const largos = [nc, nf, nz], escalas = [mmCol * r, mmFil * r, paso * r]
  const dims: V3 = [0, 0, 0], mm: V3 = [1, 1, 1]
  ejes.forEach((e, k) => { dims[e.i] = largos[k]; mm[e.i] = escalas[k] })
  const salto = [1, dims[0], dims[0] * dims[1]]
  let origen = 0
  const avanza = ejes.map((e, k) => { if (e.s < 0) origen += (largos[k] - 1) * salto[e.i]; return e.s * salto[e.i] })

  let datos: Int16Array
  try { datos = new Int16Array(dims[0] * dims[1] * dims[2]) } catch { throw new Error('No hay memoria suficiente en este equipo para abrir el scanner. Cierra otras pestañas e intenta de nuevo.') }
  let min = Infinity, max = -Infinity
  const abiertos = new Map<Corte, (i: number) => Promise<Uint8Array>>()
  let ultimo = 0
  for (let k = 0; k < nz; k++) {
    const { c, f } = lista[k * r]
    let dame = abiertos.get(c)
    if (!dame) { if (abiertos.size > 2) abiertos.clear(); dame = await framesDe(c); abiertos.set(c, dame) }
    const b = await dame(f)
    const n = filas * columnas
    if (b.length < n * (c.bits / 8)) throw new Error('Hay un corte dañado: el estudio no se copió bien.')
    const bytes = b.byteOffset % 2 ? b.slice() : b
    const pix = c.bits === 16 ? new Uint16Array(bytes.buffer, bytes.byteOffset, n) : bytes
    const corre = 32 - c.guardados, inv = c.invertido ? -1 : 1
    const base0 = origen + k * avanza[2]
    for (let y = 0; y < nf; y++) {
      let d = base0 + y * avanza[1]
      for (let x = 0; x < nc; x++, d += avanza[0]) {
        let v = 0
        if (r === 1) { const q = pix[y * columnas + x]; v = c.signo ? (q << corre) >> corre : (q << corre) >>> corre }
        else {
          for (let yy = 0; yy < r; yy++) for (let xx = 0; xx < r; xx++) { const q = pix[(y * r + yy) * columnas + x * r + xx]; v += c.signo ? (q << corre) >> corre : (q << corre) >>> corre }
          v /= r * r
        }
        v = Math.round((v * c.pendiente + c.intercepto) * inv)
        if (v > 32767) v = 32767; else if (v < -32768) v = -32768
        datos[d] = v
        if (v < min) min = v; if (v > max) max = v
      }
    }
    if (performance.now() - ultimo > 60) { avance(`Armando el volumen ${Math.round(((k + 1) / nz) * 100)}%`); await respirar(); ultimo = performance.now() }
  }
  if (max <= min) throw new Error('El estudio no tiene imagen (todos los cortes vienen vacíos).')

  // Contraste automático y rango útil para el 3D, a partir de una muestra
  const cajas = new Uint32Array(4096), ancho = (max - min) / 4095, salta = Math.max(1, Math.floor(datos.length / 2e6))
  let total = 0
  for (let i = 0; i < datos.length; i += salta) { if (datos[i] > min) { cajas[Math.round((datos[i] - min) / ancho)]++; total++ } }
  const pct = (p: number) => { let a = 0; for (let i = 0; i < 4096; i++) { a += cajas[i]; if (a >= total * p) return min + i * ancho } return max }
  const lo = pct(0.02), hi = Math.max(pct(0.997), lo + 1)
  return {
    datos, dims, mm, avisos, conMedidas, conLados, reducido: r > 1, rango: [lo, Math.max(pct(0.9995), lo + 1)],
    ventanaEstudio: c0.invertido ? null : c0.ventana, ventanaAuto: [(lo + hi) / 2, hi - lo],
  }
}
