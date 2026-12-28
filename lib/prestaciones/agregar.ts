// Agregar prestaciones a un plan de tratamiento. Lo usan el plan y el odontograma 3D, para que guarden siempre igual.
import { supabase } from '@/lib/supabase'

export type Donde = { dientes: number[]; cara: string; zona: string } // cara: "OM", vacío = completa. Sin dientes ni zona = general
export const ZONAS = ['Arcada Superior', 'Arcada Inferior', 'Sextante 1', 'Sextante 2', 'Sextante 3', 'Sextante 4', 'Sextante 5', 'Sextante 6']

// 46 → "4.6". Lo que no sea una pieza queda igual.
export const punto = (d: unknown) => { const t = String(d ?? '').trim(); return /^[1-8][1-8]$/.test(t) ? `${t[0]}.${t[1]}` : t }
// "4.6, 36" → [46, 36]
export const leerPiezas = (texto: string): number[] => [...new Set((texto || '').split(/[,;\s]+/).map(t => parseInt(/^\d\.\d$/.test(t) ? t.replace('.', '') : t)).filter(n => !isNaN(n)))]

// Prestaciones habilitadas, por categoría, con la regla de reparto ya resuelta
export async function cargarCatalogo(): Promise<{ todas: any[]; porCategoria: Record<string, any[]> }> {
  const { data: cats } = await supabase.from('categorias_prestaciones').select('nombre, tipo_reparto, profesional_id, porcentaje_forzado')
  const reglas: Record<string, any> = {}
  cats?.forEach(c => { reglas[c.nombre] = { tipo: c.tipo_reparto, prof_id: c.profesional_id, porcentaje_forzado: c.porcentaje_forzado } })
  const todas: any[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('prestaciones').select('*').range(desde, desde + 999)
    if (error || !data?.length) break
    todas.push(...data)
  }
  const porCategoria: Record<string, any[]> = {}
  for (const p of todas) {
    const hab = p.Habilitado !== undefined ? p.Habilitado : p.habilitado
    if (String(hab || '').trim().toLowerCase() === 'no' || hab === false) continue
    const regla = reglas[p['Nombre Categoria']]
    p.tipo_reparto_resuelto = p.tipo_reparto || (regla ? regla.tipo : 'general')
    p.prof_reparto_resuelto = regla ? regla.prof_id : null
    p.porcentaje_forzado_resuelto = regla ? regla.porcentaje_forzado : null
    p.display_nombre = p['Nombre Accion'] || p['Nombre'] || 'Prestación sin nombre'
    ;(porCategoria[(p['Nombre Categoria'] || 'OTROS').trim()] ||= []).push(p)
  }
  for (const l of Object.values(porCategoria)) l.sort((a, b) => a.display_nombre.localeCompare(b.display_nombre))
  return { todas, porCategoria }
}

export async function guardarPrestacion({ plan, prestacion, seccion, profesional, donde, labPrests }: { plan: string; prestacion: any; seccion: string; profesional: string; donde: Donde; labPrests: any[] }) {
  const { dientes, cara, zona } = donde, fecha = new Date().toISOString()
  const texto = `${prestacion.display_nombre} | Fase: ${seccion.trim()}` + (cara ? ` | Cara: ${cara}` : '') + (zona ? ` | Zona: ${zona}` : '') + (prestacion.icono_tipo ? ` | Icono: ${prestacion.icono_tipo}` : '') + ` | PptoFec: ${fecha}`
  // El laboratorio más barato que hace esta prestación queda asignado
  const nombre = prestacion.display_nombre?.toUpperCase().trim()
  const labs = labPrests.filter(l => l.nombre_prestacion?.toUpperCase().trim() === nombre).sort((a, b) => (a.costo_clinica || 0) - (b.costo_clinica || 0))
  const costoLab = labs[0]?.costo_clinica || 0, reparto = prestacion.tipo_reparto_resuelto || 'general'
  const base = {
    presupuesto_id: plan, prestacion_id: prestacion.id, precio_pactado: prestacion['Precio'], abonado: 0, estado: 'pendiente',
    profesional_id: reparto === 'doctor' && prestacion.prof_reparto_resuelto ? prestacion.prof_reparto_resuelto : profesional,
    nombre_prestacion: texto, observacion: texto, cara: cara || null, zona: zona || null, tipo_reparto: reparto,
    porcentaje_forzado: prestacion.porcentaje_forzado_resuelto || null, costo_laboratorio: costoLab, lab_pagado_por_dr: false,
  }
  const filas = dientes.length > 0 && !zona ? dientes.map(d => ({ ...base, diente_id: d })) : [{ ...base, diente_id: null }]
  const { data, error } = await supabase.from('presupuesto_items').insert(filas).select('*, prestaciones:prestacion_id(*)')
  if (error || !data) { console.error('No se pudo agregar la prestación', error); return null }
  return { conLaboratorio: labs.length > 0, items: data.map((d: any) => ({
    ...d, seccion_nombre: seccion.trim(), cara: cara || null, zona: zona || null, display_nombre: prestacion.display_nombre, icono_tipo: prestacion.icono_tipo || d.prestaciones?.icono_tipo,
    precio_base: prestacion['Precio'], descuento: 0, avance: 0, tempId: d.id, display_pactado: d.precio_pactado, display_abonado: 0, display_saldo: d.precio_pactado,
    texto_db: texto, costo_laboratorio: costoLab, lab_pagado_por_dr: false, ppto_doc: d.profesional_id, ppto_fecha: fecha,
  })) }
}
