// Planes de AureoDent. Única fuente de límites y funciones para la app; la base tiene una copia en public.plans
// (01_create_clinics_and_plans.sql) para aplicar los mismos límites aunque alguien se salte la app.
// Scanner, IA y todo el menú Administración van en todos los planes: solo cambian las cantidades, los reportes y el Excel.
// Si cambias un límite aquí, cámbialo también allá: tests/unit/planes.spec.ts avisa si no coinciden.

export type PlanId = 'trial' | 'basic' | 'pro' | 'enterprise'
export type PlanPagado = Exclude<PlanId, 'trial'>
export type Funcion = 'recordatorios' | 'reportes_avanzados' | 'exportacion_masiva' | 'soporte_prioritario'
export type Recurso = 'profesionales' | 'sucursales'

export interface Plan {
  id: PlanId
  nombre: string
  descripcion: string
  limites: Record<Recurso, number | null>      // null = ilimitado
  funciones: Record<Funcion, boolean>
  puntos: string[]                             // lo que se muestra en las tarjetas
}

export const DIAS_PRUEBA = 14
export const DIAS_GRACIA = 3                   // pago rechazado: días con acceso completo antes del bloqueo suave

export const PLANES: Record<PlanId, Plan> = {
  trial: {
    id: 'trial', nombre: 'Prueba gratis', descripcion: 'Todo el Plan Profesional por 14 días.',
    limites: { profesionales: 10, sucursales: 3 },
    funciones: { recordatorios: true, reportes_avanzados: true, exportacion_masiva: false, soporte_prioritario: false },
    puntos: [],
  },
  basic: {
    id: 'basic', nombre: 'Básico', descripcion: 'Para consultas que están partiendo.',
    limites: { profesionales: 2, sucursales: 1 },
    funciones: { recordatorios: true, reportes_avanzados: false, exportacion_masiva: false, soporte_prioritario: false },
    puntos: ['Hasta 2 profesionales activos', '1 sucursal', 'Agenda y ficha clínica', 'Scanner 3D e IA en radiografías', 'Administración completa', 'Correos automáticos', 'Soporte por correo'],
  },
  pro: {
    id: 'pro', nombre: 'Profesional', descripcion: 'Para clínicas con equipo.',
    limites: { profesionales: 10, sucursales: 3 },
    funciones: { recordatorios: true, reportes_avanzados: true, exportacion_masiva: false, soporte_prioritario: false },
    puntos: ['Hasta 10 profesionales activos', '3 sucursales', 'Todo lo del plan Básico', 'Reportes financieros avanzados'],
  },
  enterprise: {
    id: 'enterprise', nombre: 'Clínica', descripcion: 'Sin límites, para clínicas grandes.',
    limites: { profesionales: null, sucursales: null },
    funciones: { recordatorios: true, reportes_avanzados: true, exportacion_masiva: true, soporte_prioritario: true },
    puntos: ['Profesionales ilimitados', 'Sucursales ilimitadas', 'Todo lo del plan Profesional', 'Exportación masiva de datos', 'Soporte prioritario'],
  },
}

export const PLANES_PAGADOS: PlanPagado[] = ['basic', 'pro', 'enterprise']
export const esPlanPagado = (x: unknown): x is PlanPagado => PLANES_PAGADOS.includes(x as PlanPagado)
export const planDe = (id?: string | null): Plan => PLANES[(id || '') as PlanId] || PLANES.basic

// Precio que se muestra en las tarjetas. El cobro real lo define el precio creado en la pasarela: deben coincidir.
// Next.js solo publica al navegador las variables escritas completas, por eso no se arman con el id del plan.
const PRECIOS: Record<PlanPagado, string | undefined> = {
  basic: process.env.NEXT_PUBLIC_PRECIO_BASIC,
  pro: process.env.NEXT_PUBLIC_PRECIO_PRO,
  enterprise: process.env.NEXT_PUBLIC_PRECIO_ENTERPRISE,
}
export const precioVisible = (id: PlanPagado): string | null => PRECIOS[id]?.trim() || null
