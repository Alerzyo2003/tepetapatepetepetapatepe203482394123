// Cruce entre los Excel de pagos de Dentalink y las fichas de AureoDent.
// Lo más confiable es el N° de tratamiento (cada plan importado guarda su id de Dentalink); se confirma con RUT o nombre.
import { limpiarRut } from '@/lib/rut'
import { nombreLimpio } from '@/lib/importarRx'

export type LineaPago = { prestacion: string; doctor: string; monto: number; tratamiento: number | null }
export type PagoAntiguo = {
  numero: number; nr_paciente: number; nombre_dentalink: string; fecha: string; monto: number; medio: string
  boleta: string | null; referencia: string | null; banco: string | null; recibido_por: string | null; abono_libre: number; detalle: LineaPago[]
}
export type FichaPago = { id: string; rut: string | null; nombre: string | null; apellido: string | null }
export type PlanDentalink = { id_dentalink: number; paciente_id: string | null }
export type CrucePago = { nr: number; nombre: string; rut: string; pagos: PagoAntiguo[]; total: number; estado: 'seguro' | 'dudoso' | 'sin_ficha'; motivo: string; opciones: FichaPago[] }

const plata = (t: string) => { const n = Number((t || '0').replace(/\./g, '').replace(',', '.')); if (!Number.isFinite(n)) throw new Error(`Monto que no se entiende: "${t}"`); return n }
const texto = (t: string) => { const x = (t || '').trim(); return x && x !== '-' && x !== '0' ? x : null }
const aFecha = (t: string) => {
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Math.round((Number(t) - 25569) * 86400000)).toISOString().slice(0, 10)
  throw new Error(`Fecha que no se entiende: "${t}"`)
}

// Cada fila del Excel es una prestación pagada; el mismo "Nr pago" puede venir en varias filas (incluso repartido en dos archivos)
export function leerPagos(hojas: string[][][]): { pagos: PagoAntiguo[]; ruts: Map<number, string> } {
  const pagos = new Map<number, PagoAntiguo>(), ruts = new Map<number, string>()
  for (const hoja of hojas) {
    const cab = hoja[0] || [], col = (n: string) => cab.indexOf(n)
    const pide = ['Nr pago', 'Nr. Paciente', 'Rut Paciente', 'Nombre', 'Apellidos', 'Fecha de Recepción Pago', '# Tratamiento', 'Acción', 'Nombre Prestación', 'Pagado Prestación', 'Total Pago', 'Medio de pago', 'Dentista Tratamiento', 'Dentista Realizador']
    const falta = pide.filter(n => col(n) < 0); if (falta.length) throw new Error(`Al Excel le faltan columnas: ${falta.join(', ')}`)
    for (const f of hoja.slice(1)) {
      const v = (n: string) => (col(n) < 0 ? '' : f[col(n)] || ''), numero = Number(v('Nr pago')); if (!numero) continue
      const monto = plata(v('Total Pago')), nr = Number(v('Nr. Paciente')); let p = pagos.get(numero)
      if (!p) {
        p = { numero, nr_paciente: nr, nombre_dentalink: `${v('Nombre')} ${v('Apellidos')}`.trim(), fecha: aFecha(v('Fecha de Recepción Pago')), monto, medio: v('Medio de pago') || 'Sin información',
          boleta: texto(v('# Boleta')), referencia: texto(v('Nr Ref Cheque')), banco: texto(v('Nombre banco')), recibido_por: texto(v('Receptor del Pago')), abono_libre: 0, detalle: [] }
        pagos.set(numero, p); if (v('Rut Paciente')) ruts.set(nr, v('Rut Paciente'))
      } else if (p.monto !== monto || p.nr_paciente !== nr) throw new Error(`El pago N° ${numero} aparece con datos distintos`)
      const pagado = plata(v('Pagado Prestación'))
      if (v('Acción') !== 'Abono Libre' && v('Nombre Prestación')) p.detalle.push({ prestacion: v('Nombre Prestación'), doctor: texto(v('Dentista Realizador')) || v('Dentista Tratamiento'), monto: pagado, tratamiento: Number(v('# Tratamiento')) || null })
      else if (Number(v('# Tratamiento'))) p.detalle.push({ prestacion: '', doctor: '', monto: 0, tratamiento: Number(v('# Tratamiento')) }) // solo sirve para el cruce; no se guarda
    }
  }
  // Lo que no fue a una prestación quedó como abono libre (la columna del Excel viene repetida o repartida, por eso se calcula)
  for (const p of pagos.values()) {
    p.abono_libre = p.monto - p.detalle.reduce((s, d) => s + d.monto, 0)
    if (p.abono_libre < 0) throw new Error(`En el pago N° ${p.numero} las prestaciones suman más que el total`)
  }
  return { pagos: [...pagos.values()], ruts }
}

const deFicha = (f: FichaPago) => nombreLimpio(`${f.nombre || ''} ${f.apellido || ''}`)
const palabras = (s: string) => s.split(' ').sort().join(' ')
const parecido = (a: string, b: string) => { const A = new Set(a.split(' ')), B = new Set(b.split(' ')); return [...A].filter(x => x && B.has(x)).length / Math.max(1, Math.min(A.size, B.size)) }
const INVENTADO = /^\s*(s\/n|sr)-/i // códigos puestos al importar fichas que no tenían RUT
const rutUtil = (r?: string | null) => { const l = limpiarRut(r); return l.length >= 7 && !INVENTADO.test(r || '') ? l : '' } // "1" o "0" no identifican a nadie

export function cruzarPagos(pagos: PagoAntiguo[], ruts: Map<number, string>, fichas: FichaPago[], planes: PlanDentalink[]): CrucePago[] {
  const porId = new Map(fichas.map(f => [f.id, f])), porRut = new Map<string, FichaPago[]>(), porNombre = new Map<string, FichaPago[]>(), dueno = new Map<number, Set<string>>(), grupos = new Map<number, PagoAntiguo[]>()
  const poner = (m: Map<string, FichaPago[]>, k: string, x: FichaPago) => { if (k) m.set(k, [...(m.get(k) || []), x]) }
  for (const f of fichas) { poner(porRut, rutUtil(f.rut), f); poner(porNombre, palabras(deFicha(f)), f) }
  for (const p of planes) if (p.paciente_id) dueno.set(p.id_dentalink, (dueno.get(p.id_dentalink) || new Set()).add(p.paciente_id))
  for (const p of pagos) grupos.set(p.nr_paciente, [...(grupos.get(p.nr_paciente) || []), p])
  const veces = new Map<string, number>() // un nombre repetido entre los pacientes del Excel no sirve para decidir solo
  for (const l of grupos.values()) { const k = palabras(nombreLimpio(l[0].nombre_dentalink)); veces.set(k, (veces.get(k) || 0) + 1) }
  return [...grupos].map(([nr, l]) => {
    const nombre = l[0].nombre_dentalink, rut = ruts.get(nr) || '', limpio = palabras(nombreLimpio(nombre)), r = porRut.get(rutUtil(rut)) || [], n = porNombre.get(limpio) || []
    const ids = new Set(l.flatMap(p => p.detalle.flatMap(d => [...(dueno.get(d.tratamiento || 0) || [])])))
    const planesDe = [...ids].map(i => porId.get(i)).filter(Boolean) as FichaPago[]
    const base = { nr, nombre, rut, pagos: l, total: l.reduce((s, p) => s + p.monto, 0) }
    const seguro = (f: FichaPago, motivo: string): CrucePago => ({ ...base, estado: 'seguro', motivo, opciones: [f] })
    if (planesDe.length === 1) {
      const f = planesDe[0]
      if (r.includes(f)) return seguro(f, 'Mismo tratamiento y RUT')
      if (n.includes(f) && !r.length) return seguro(f, 'Mismo tratamiento y nombre')
    }
    if (planesDe.length !== 1 && r.length === 1 && parecido(limpio, deFicha(r[0])) >= 0.5) return seguro(r[0], 'Mismo RUT y nombre')
    if (!rutUtil(rut) && n.length === 1 && !rutUtil(n[0].rut) && veces.get(limpio) === 1) return seguro(n[0], 'Mismo nombre, sin RUT en ninguno de los dos')
    // Hay fichas que recibieron por error tratamientos de otras personas: solo se ofrecen las que se parecen en el nombre
    const opciones = [...new Set([...r, ...n, ...planesDe])].filter(f => parecido(limpio, deFicha(f)) >= 0.5)
    if (!opciones.length) return { ...base, estado: 'sin_ficha', motivo: 'No hay ficha con ese nombre', opciones }
    return { ...base, estado: 'dudoso', motivo: !rutUtil(rut) ? 'En Dentalink no tenía RUT' : 'El RUT o el nombre no coinciden', opciones }
  })
}

// Fila lista para guardar en pagos_dentalink
export const filaPago = (p: PagoAntiguo, paciente_id: string) => ({ ...p, paciente_id, detalle: p.detalle.filter(d => d.prestacion) })
