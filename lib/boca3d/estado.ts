// Pasa lo que hay en el odontograma a lo que se pinta en el modelo 3D
export type Condicion = 'lesion' | 'pendiente' | 'realizado' | 'previo'
export type Marca = { nombre: string; condicion: Condicion; caras: string[]; zona?: string; icono?: string | null } // caras: V, M, D, O, L. Vacío: toda la pieza
export type BocaPaciente = Record<string, Marca[]> // la clave 0 guarda lo general, que no es de un diente
export const COLOR: Record<Condicion, string> = { lesion: '#0f172a', pendiente: '#dc2626', realizado: '#059669', previo: '#2563eb' }
export const NOMBRE: Record<Condicion, string> = { lesion: 'Lesión', pendiente: 'Por hacer o en proceso', realizado: 'Realizado', previo: 'Preexistencia' }
export const CARA: Record<string, string> = { V: 'vestibular', M: 'mesial', D: 'distal', O: 'oclusal', L: 'lingual o palatina' }

// "v,m,p,d,o;1.5:p,m" o "OD" → caras de la pieza (la palatina se trata igual que la lingual)
export function leerCaras(c: unknown): string[] {
  const l = String(c || '').split(';')[0].toUpperCase().replace(/P/g, 'L')
  return /^[VMDOL,\s]+$/.test(l) ? [...new Set(l.match(/[VMDOL]/g) || [])] : []
}
const SANO = /^(sano)?$/i
export function bocaDelPaciente(dentadura: Record<string, any>, items: any[], esLesion: (h: string) => boolean, dientesDeZona?: (zona: string) => number[]): BocaPaciente {
  const b: BocaPaciente = {}, poner = (d: unknown, m: Marca) => { const k = String(d ?? ''); if (/^(0|[1-8][1-8])$/.test(k) && /[a-záéíóúñ]{2}/i.test(m.nombre || '')) (b[k] ||= []).push(m) }
  for (const [d, x] of Object.entries(dentadura || {})) {
    for (const h of x?.hallazgos || []) if (!SANO.test(h)) poner(d, { nombre: h, condicion: esLesion(h) ? 'lesion' : 'previo', caras: [] })
    const porNombre = new Map<string, string[]>()
    for (const [c, h] of Object.entries(x?.caras || {})) if (h) porNombre.set(String(h), [...(porNombre.get(String(h)) || []), ...leerCaras(c)])
    for (const [h, caras] of porNombre) poner(d, { nombre: h, condicion: esLesion(h) ? 'lesion' : 'previo', caras })
  }
  for (const t of items || []) { const caras = leerCaras(t.cara); const m: Marca = { nombre: t.display_nombre, condicion: t.estado === 'realizado' ? 'realizado' : 'pendiente', caras: caras.length === 5 ? [] : caras, icono: t.icono_tipo || t.prestaciones?.icono_tipo || null }
    if (t.diente_id) poner(t.diente_id, m); else if (t.zona && dientesDeZona) for (const d of dientesDeZona(t.zona)) poner(d, { ...m, caras: [], zona: t.zona }); else if (dientesDeZona) poner(0, m) }
  return b
}
// Odontograma con un hallazgo más en esos dientes. Sin caras, va a la pieza completa.
export function marcarHallazgo(dentadura: Record<string, any>, tipo: string, dientes: number[], caras: string[]): Record<string, any> {
  const n = { ...dentadura }
  for (const d of dientes) {
    const x = n[d] || {}, h: string[] = x.hallazgos || [], sin = h.filter(y => y !== 'Sano' && y !== 'Ausente' && y !== tipo)
    n[d] = tipo === 'Sano' ? { ...x, hallazgos: [], caras: {} } : caras.length ? { ...x, hallazgos: h, caras: { ...x.caras, ...Object.fromEntries(caras.map(c => [c, tipo])) } } : { ...x, caras: x.caras || {}, hallazgos: tipo === 'Ausente' ? ['Ausente'] : [...sin, tipo] }
  }
  return n
}
const dice = (m: Marca, r: RegExp) => r.test(m.nombre)
export const esExtraccion = (m: Marca) => dice(m, /extrac|exodon/i)
export const esImplante = (m: Marca) => dice(m, /implant/i) && !dice(m, /corona|pilar|rx|radiograf|esc[aá]n|evaluaci/i)
export const falta = (l: Marca[] = []) => l.some(m => /^ausente$/i.test(m.nombre) || (esExtraccion(m) && m.condicion === 'realizado' && !m.zona))
export const conImplante = (l: Marca[] = []) => l.some(m => esImplante(m) && m.condicion !== 'pendiente' && !m.zona)
