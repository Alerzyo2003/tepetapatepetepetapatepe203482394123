// Cruce entre el Excel de radiografías antiguas y las fichas. Solo calza solo lo que coincide en RUT y nombre.
export type FilaRx = { carpeta: string; nombre: string; rut: string; nacimiento: string; imagen: string; fecha: string | null; titulo: string; nota: string }
export type Ficha = { id: string; rut: string | null; nombre: string | null; apellido: string | null; fecha_nacimiento: string | null }
export type Cruce = { carpeta: string; nombre: string; rut: string; filas: FilaRx[]; estado: 'seguro' | 'dudoso' | 'sin_ficha'; motivo: string; opciones: Ficha[] }

const rutLimpio = (r: string | null) => String(r || '').toUpperCase().replace(/[^0-9K]/g, '').replace(/^0+/, '')
export const nombreLimpio = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).join(' ')
const deFicha = (f: Ficha) => nombreLimpio(`${f.nombre || ''} ${f.apellido || ''}`)
const parecido = (a: string, b: string) => { const A = new Set(a.split(' ')), B = new Set(b.split(' ')); return [...A].filter(x => x && B.has(x)).length / Math.max(1, Math.min(A.size, B.size)) }
const aISO = (t: string): string | null => {
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  return /^\d{5}(\.\d+)?$/.test(t) ? new Date(Math.round((Number(t) - 25569) * 86400000)).toISOString().slice(0, 10) : null
}

export function leerFilas(hoja: string[][]): FilaRx[] {
  const cab = (hoja[0] || []).map(c => c.toLowerCase()), col = (n: string) => cab.indexOf(n)
  const falta = ['id_paciente', 'nombre', 'rut', 'imagen'].filter(n => col(n) < 0); if (falta.length) throw new Error(`Al Excel le faltan columnas: ${falta.join(', ')}`)
  const v = (f: string[], n: string) => (col(n) < 0 ? '' : f[col(n)] || '')
  return hoja.slice(1).filter(f => v(f, 'id_paciente') && v(f, 'imagen')).map(f => ({
    carpeta: v(f, 'id_paciente'), nombre: `${v(f, 'nombre')} ${v(f, 'apellidos')}`.trim(), rut: v(f, 'rut'), nacimiento: aISO(v(f, 'fecha_nacimiento')) || '', imagen: v(f, 'imagen'),
    fecha: aISO(v(f, 'fecha_carga_imagen')), titulo: /^sin t[ií]tulo$/i.test(v(f, 'titulo')) ? '' : v(f, 'titulo'), nota: v(f, 'observaciones'),
  }))
}

export function cruzar(filas: FilaRx[], fichas: Ficha[]): Cruce[] {
  const porRut = new Map<string, Ficha[]>(), porNombre = new Map<string, Ficha[]>(), grupos = new Map<string, FilaRx[]>()
  const poner = <T,>(m: Map<string, T[]>, k: string, x: T) => { if (k) m.set(k, [...(m.get(k) || []), x]) }
  for (const f of fichas) { poner(porRut, rutLimpio(f.rut), f); poner(porNombre, deFicha(f), f) }
  for (const f of filas) { const g = grupos.get(f.carpeta); if (g) g.push(f); else grupos.set(f.carpeta, [f]) }
  return [...grupos].map(([carpeta, l]) => {
    const { nombre, rut, nacimiento } = l[0], base = { carpeta, nombre, rut, filas: l }, limpio = nombreLimpio(nombre), r = porRut.get(rutLimpio(rut)) || []
    if (l.some(f => rutLimpio(f.rut) !== rutLimpio(rut) || nombreLimpio(f.nombre) !== limpio)) return { ...base, estado: 'dudoso', motivo: 'La carpeta tiene más de un paciente en el Excel', opciones: r }
    if (r.length === 1 && parecido(limpio, deFicha(r[0])) >= 0.5) return { ...base, estado: 'seguro', motivo: 'Mismo RUT y nombre', opciones: r }
    if (r.length) return { ...base, estado: 'dudoso', motivo: r.length > 1 ? 'El RUT está en más de una ficha' : 'Mismo RUT, pero otro nombre', opciones: r }
    const n = porNombre.get(limpio) || []
    if (!n.length) return { ...base, estado: 'sin_ficha', motivo: 'No hay ficha con ese RUT ni ese nombre', opciones: [] }
    return { ...base, estado: 'dudoso', motivo: n.length === 1 && nacimiento && n[0].fecha_nacimiento === nacimiento ? 'Mismo nombre y fecha de nacimiento, sin RUT igual' : 'Solo coincide el nombre', opciones: n }
  })
}

// Mismo id siempre para la misma imagen: aunque se corra dos veces, no se repite
export async function idDeImagen(paciente: string, imagen: string) {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rx-antigua|${paciente}|${imagen.toLowerCase()}`)))].map(b => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
