// Lectura de radiografías con IA. Es una ayuda para el doctor, no un diagnóstico: todo queda "por revisar" hasta que él lo confirma.
export type TipoRx = 'panoramica' | 'periapical'
export type Clase = 'caries' | 'apical' | 'restauracion' | 'endodoncia' | 'protesis' | 'implante' | 'incluido' | 'resto' | 'hueso' | 'calculo' | 'otro'
// caja: x, y, ancho y alto, de 0 a 1 sobre la imagen. estado: duda = lo propuso la IA y nadie lo ha mirado
export type Hallazgo = { id: string; tipo: Clase; caja: [number, number, number, number]; estado: 'duda' | 'si' | 'no'; origen: 'ia' | 'doctor'; seguridad?: number; pieza?: string; nota?: string }

export const CLASES: Record<Clase, { nombre: string; color: string }> = {
  caries: { nombre: 'Caries', color: '#ff7a7a' }, apical: { nombre: 'Lesión en la punta de la raíz', color: '#ffb84d' }, hueso: { nombre: 'Pérdida de hueso', color: '#ffe14d' }, calculo: { nombre: 'Cálculo (sarro)', color: '#d9b48f' },
  incluido: { nombre: 'Diente incluido', color: '#ff9bd6' }, resto: { nombre: 'Resto radicular', color: '#ff9a5c' }, restauracion: { nombre: 'Restauración', color: '#6fe39a' }, endodoncia: { nombre: 'Endodoncia', color: '#7fb6ff' },
  protesis: { nombre: 'Corona o prótesis', color: '#5fe0ee' }, implante: { nombre: 'Implante', color: '#c3a6ff' }, otro: { nombre: 'Otro', color: '#e2e8f0' },
}
type Modelo = { version: string; url: string; lado: number; clases: Clase[]; minimo: Partial<Record<Clase, number>>; mb: number }
// La caries es lo que más se le escapa al modelo de panorámicas: ahí se muestra con menos seguridad para que el doctor la mire.
// El de periapicales trae cruzados los nombres 0 y 1 (marca "caries" en la punta de las raíces): aquí van corregidos.
export const MODELOS: Record<TipoRx, Modelo> = {
  panoramica: { version: 'panoramica-1', url: '/ia/rx-panoramica-1.onnx', lado: 640, clases: ['protesis', 'endodoncia', 'caries', 'incluido', 'restauracion', 'resto'], minimo: { caries: 0.15 }, mb: 41 },
  periapical: { version: 'periapical-1', url: '/ia/rx-periapical-1.onnx', lado: 800, clases: ['caries', 'apical', 'restauracion'], minimo: {}, mb: 22 },
}
const MINIMO = 0.25

export type Avance = { bajando: number } | { leyendo: true }
let hilo: Worker | null = null, turno = 0
const pedir = (datos: Record<string, unknown>, mover: Transferable[], avisar: (a: Avance) => void) => new Promise<number[][]>((listo, falla) => {
  const w = hilo ||= new Worker('/ia/lector.js'), id = ++turno
  const fin = () => { w.removeEventListener('message', f); w.removeEventListener('error', g) }
  const f = (e: MessageEvent) => { const m = e.data; if (m.id !== id) return; if (m.cajas) { fin(); listo(m.cajas) } else if (m.error) { fin(); falla(new Error(m.error)) } else avisar(m) }
  const g = (e: ErrorEvent) => { fin(); w.terminate(); if (hilo === w) hilo = null; falla(new Error(e.message || 'no se pudo iniciar')) }
  w.addEventListener('message', f); w.addEventListener('error', g); w.postMessage({ ...datos, id }, mover)
})
// Libera la memoria del modelo al cerrar
export function soltarLector() { hilo?.terminate(); hilo = null }

export const tipoProbable = (ancho: number, alto: number): TipoRx => ancho / alto > 1.6 ? 'panoramica' : 'periapical'

export async function leerRadiografia(imagen: ImageBitmap | HTMLImageElement, tipo: TipoRx, avisar: (a: Avance) => void): Promise<Hallazgo[]> {
  const m = MODELOS[tipo], W = imagen.width, H = imagen.height, L = m.lado, k = Math.min(L / W, L / H), w = Math.round(W * k), h = Math.round(H * k), dx = Math.floor((L - w) / 2), dy = Math.floor((L - h) / 2)
  const c = document.createElement('canvas'); c.width = c.height = L
  const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = 'rgb(114,114,114)'; x.fillRect(0, 0, L, L); x.imageSmoothingQuality = 'high'; x.drawImage(imagen, dx, dy, w, h)
  const p = x.getImageData(0, 0, L, L).data, n = L * L, datos = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { datos[i] = p[i * 4] / 255; datos[n + i] = p[i * 4 + 1] / 255; datos[2 * n + i] = p[i * 4 + 2] / 255 }
  const minimos = m.clases.map(t => m.minimo[t] ?? MINIMO), l = await pedir({ url: m.url, lado: L, datos, minimo: Math.min(...minimos) }, [datos.buffer], avisar), u = (v: number) => Math.max(0, Math.min(1, v)), r4 = (v: number) => Math.round(v * 1e4) / 1e4
  return l.filter(b => b[4] >= minimos[b[5]]).map(b => { const x0 = u((b[0] - dx) / w), y0 = u((b[1] - dy) / h), x1 = u((b[0] + b[2] - dx) / w), y1 = u((b[1] + b[3] - dy) / h)
    return { id: nuevoId(), tipo: m.clases[b[5]], caja: [r4(x0), r4(y0), r4(x1 - x0), r4(y1 - y0)] as Hallazgo['caja'], estado: 'duda' as const, origen: 'ia' as const, seguridad: Math.round(b[4] * 100) / 100 } }).filter(a => a.caja[2] > 0.002 && a.caja[3] > 0.002)
}
export const nuevoId = () => Math.random().toString(36).slice(2, 10)
export function encima(a: Hallazgo['caja'], b: Hallazgo['caja']) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])
  return w <= 0 || h <= 0 ? 0 : w * h / (a[2] * a[3] + b[2] * b[3] - w * h)
}
// Al volver a leer se conserva todo lo que el doctor ya miró o marcó
export const juntar = (antes: Hallazgo[], nuevos: Hallazgo[]) => { const fijos = antes.filter(h => h.estado !== 'duda' || h.origen === 'doctor'); return [...fijos, ...nuevos.filter(n => fijos.every(f => encima(f.caja, n.caja) < 0.5))] }
