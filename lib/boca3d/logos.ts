// Los logos del odontograma 2D dibujados para pegarlos sobre el diente 3D
import * as THREE from 'three'
import { marcaDe } from '@/components/DienteDibujo'
import { COLOR, esExtraccion, type Marca } from './estado'

type Logo = { tipo: string; color: string; texto?: string; rayado?: boolean }
const LADO = 256
const orden = ['lesion', 'pendiente', 'realizado', 'previo']
export function logosDe(l: Marca[]): Logo[] {
  const r: Logo[] = []
  for (const m of [...l].sort((a, b) => orden.indexOf(a.condicion) - orden.indexOf(b.condicion))) {
    const color = COLOR[m.condicion], k = marcaDe(m.nombre, m.icono || null, color), x: Logo | null = esExtraccion(m) ? { tipo: 'extraccion', color } : k && { tipo: k.tipo, color, texto: k.texto, rayado: k.malEstado }
    if (x && !r.some(y => y.tipo === x.tipo && y.color === x.color && y.texto === x.texto)) r.push(x)
  }
  return r
}

// Un logo en un cuadro de 100 x 100. Cada trazo va primero en blanco y más grueso, para que se lea sobre cualquier color.
function dibujar(c: CanvasRenderingContext2D, g: Logo) {
  c.lineCap = c.lineJoin = 'round'
  const linea = (d: string, ancho: number, relleno = false) => { const p = new Path2D(d); for (const [col, extra] of [['#ffffff', 11], [g.color, 0]] as const) { c.strokeStyle = c.fillStyle = col; c.lineWidth = ancho + extra; if (relleno) c.fill(p); c.stroke(p) } }
  const caja = (t: string) => { c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(3, 21, 94, 58, 17); c.fill(); c.fillStyle = g.color; c.beginPath(); c.roundRect(8, 26, 84, 48, 13); c.fill(); c.fillStyle = '#ffffff'; c.font = '800 40px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 50, 52, 74) }
  const circulo = (x: number, y: number, r: number) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`
  const diente = 'M50 8 C28 6 18 20 24 38 C30 54 40 60 44 88 Q50 98 56 88 C60 60 70 54 76 38 C82 20 72 6 50 8 Z' // corona arriba y raíz abajo
  const fondo = () => { c.fillStyle = '#ffffff'; c.fill(new Path2D(diente)); linea(diente, 6) }
  if (g.tipo === 'corona') linea(circulo(50, 50, 33), 12)
  else if (g.tipo === 'provisoria') { linea(circulo(50, 50, 33), 0.1); c.setLineDash([16, 19]); linea(circulo(50, 50, 33), 12); c.setLineDash([]) }
  else if (g.tipo === 'extraccion') linea('M18 18 L82 82 M82 18 L18 82', 14)
  else if (g.tipo === 'restauracion') linea('M20 26 L20 56 Q22 78 50 78 Q78 78 80 56 L80 26', 16)
  else if (g.tipo === 'endo') { fondo(); c.strokeStyle = g.color; c.lineWidth = 12; c.stroke(new Path2D('M50 28 L50 80')) }
  else if (g.tipo === 'infeccion') { fondo(); linea(circulo(50, 82, 12), 2, true) }
  else if (g.tipo === 'implante') { linea('M38 14 L62 14 L58 80 L50 92 L42 80 Z', 4, true); c.strokeStyle = '#ffffff'; c.lineWidth = 5; for (const y of [28, 42, 56, 70]) { c.beginPath(); c.moveTo(36, y + 4); c.lineTo(64, y - 4); c.stroke() } }
  else if (g.tipo === 'perno') linea('M30 16 L70 16 L50 86 Z', 6, true)
  else if (g.tipo === 'sellante') linea('M16 60 Q33 34 50 50 Q67 66 84 40', 13)
  else if (g.tipo === 'fractura') linea('M62 8 L36 40 L60 52 L34 92', 11)
  else if (g.tipo === 'erosion') linea('M14 38 Q50 72 86 38', 13)
  else if (g.tipo === 'atricion') linea('M16 50 L84 50', 14)
  else if (g.tipo === 'movilidad') linea('M28 18 Q8 50 28 82 M72 18 Q92 50 72 82', 11)
  else caja(g.texto || '?')
  if (g.rayado) { c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.globalCompositeOperation = 'source-atop'; for (let i = -80; i < 100; i += 15) { c.beginPath(); c.moveTo(i, 100); c.lineTo(i + 100, 0); c.stroke() } c.globalCompositeOperation = 'source-over' } // en mal estado
}

// Uno grande; dos, lado a lado; más, de a cuatro (y "+n" si no caben)
export function texturaDe(l: Logo[]): THREE.CanvasTexture {
  const lienzo = document.createElement('canvas'); lienzo.width = lienzo.height = LADO; const c = lienzo.getContext('2d')!, n = l.length
  const ver = n > 4 ? [...l.slice(0, 3), { tipo: 'etiqueta', color: '#475569', texto: `+${n - 3}` }] : l
  ver.forEach((g, i) => {
    const lado = n === 1 ? 0.96 : 0.49, x = n === 1 ? 0.02 : i % 2 ? 0.505 : 0.005, y = n === 1 ? 0.02 : n === 2 ? 0.255 : i > 1 ? 0.505 : 0.005
    const una = document.createElement('canvas'); una.width = una.height = Math.round(LADO * lado); const k = una.getContext('2d')!; k.scale(una.width / 100, una.width / 100); dibujar(k, g); c.drawImage(una, x * LADO, y * LADO)
  })
  const t = new THREE.CanvasTexture(lienzo); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t
}
