// Lee archivos ZIP (los que baja Google Drive) y .xlsx por partes, sin cargar todo en memoria.
export type EntradaZip = { ruta: string; peso: number; leer: () => Promise<Blob> }

const vista = async (b: Blob, desde: number, hasta: number) => new DataView(await b.slice(desde, hasta).arrayBuffer())
const u64 = (v: DataView, p: number) => v.getUint32(p, true) + v.getUint32(p + 4, true) * 4294967296

export async function leerZip(zip: Blob): Promise<EntradaZip[]> {
  const cola = Math.max(0, zip.size - 66000), fin = await vista(zip, cola, zip.size)
  let e = -1
  for (let i = fin.byteLength - 22; i >= 0; i--) if (fin.getUint32(i, true) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('El ZIP está incompleto o dañado. Descárgalo de nuevo.')
  let largo = fin.getUint32(e + 12, true), inicio = fin.getUint32(e + 16, true)
  if (e >= 20 && fin.getUint32(e - 20, true) === 0x07064b50) { // ZIP de más de 4 GB
    const p = u64(fin, e - 20 + 8), g = await vista(zip, p, p + 56)
    if (g.getUint32(0, true) !== 0x06064b50) throw new Error('El ZIP está incompleto o dañado. Descárgalo de nuevo.')
    largo = u64(g, 40); inicio = u64(g, 48)
  }
  const v = await vista(zip, inicio, inicio + largo), txt = new TextDecoder(), r: EntradaZip[] = []
  for (let p = 0; p + 46 <= v.byteLength && v.getUint32(p, true) === 0x02014b50;) {
    const metodo = v.getUint16(p + 10, true), n = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true)
    let comprimido = v.getUint32(p + 20, true), peso = v.getUint32(p + 24, true), lugar = v.getUint32(p + 42, true)
    const ruta = txt.decode(new Uint8Array(v.buffer, p + 46, n))
    for (let q = p + 46 + n, f = q + x; q + 4 <= f;) {
      const id = v.getUint16(q, true), l = v.getUint16(q + 2, true)
      if (id === 1) { let k = q + 4; if (peso === 0xffffffff) { peso = u64(v, k); k += 8 } if (comprimido === 0xffffffff) { comprimido = u64(v, k); k += 8 } if (lugar === 0xffffffff) lugar = u64(v, k) }
      q += 4 + l
    }
    if (!ruta.endsWith('/')) r.push({ ruta, peso, leer: async () => {
      const h = await vista(zip, lugar, lugar + 30); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('El ZIP está incompleto o dañado.')
      const d = lugar + 30 + h.getUint16(26, true) + h.getUint16(28, true), datos = zip.slice(d, d + comprimido)
      if (metodo === 0) return datos
      if (metodo !== 8) throw new Error('El ZIP usa una compresión que no se puede leer.')
      const s = await new Response(datos.stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))).blob()
      if (s.size !== peso) throw new Error('El archivo dentro del ZIP está dañado.')
      return s
    } })
    p += 46 + n + x + c
  }
  return r
}

// Primera hoja de un .xlsx como filas de texto
export async function leerXlsx(archivo: Blob): Promise<string[][]> {
  const z = await leerZip(archivo), xml = async (n: string) => { const e = z.find(k => k.ruta === n); return e ? new DOMParser().parseFromString(await (await e.leer()).text(), 'application/xml') : null }
  const de = (n: Element) => Array.from(n.getElementsByTagName('t')).filter(t => t.parentElement?.tagName !== 'rPh').map(t => t.textContent || '').join('')
  const comunes = await xml('xl/sharedStrings.xml'), textos = comunes ? Array.from(comunes.getElementsByTagName('si')).map(de) : []
  const nombre = z.map(k => k.ruta).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))[0], hoja = nombre ? await xml(nombre) : null
  if (!hoja) throw new Error('No se pudo leer el Excel. Guárdalo como .xlsx e intenta de nuevo.')
  return Array.from(hoja.getElementsByTagName('row')).map(f => {
    const r: string[] = []
    Array.from(f.getElementsByTagName('c')).forEach((c, i) => {
      const ref = (c.getAttribute('r') || '').match(/^[A-Z]+/)?.[0], col = ref ? [...ref].reduce((a, l) => a * 26 + l.charCodeAt(0) - 64, 0) - 1 : i
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent || ''
      r[col] = (t === 's' ? textos[Number(v)] || '' : t === 'inlineStr' ? de(c) : v).trim()
    })
    return Array.from(r, x => x || '')
  })
}
