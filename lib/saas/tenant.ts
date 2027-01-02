// Aislamiento en la app: cada consulta a una tabla de la clínica sale SIEMPRE con su clinic_id.
// La base ya lo obliga con RLS (03_rls_policies_and_jwt_claims.sql); esto agrega dos cosas:
//   · en el navegador, el filtro explícito deja que Postgres use directo los índices (clinic_id, …);
//   · en el servidor, donde la llave de servicio se salta RLS, es LA barrera: sin clínica no hay consulta.
// Se aplica en el "fetch" del cliente de Supabase, así ninguna de las ~500 consultas de la app se puede olvidar.
// Archivo sin dependencias: lo usan el navegador, el servidor y las pruebas.

export const TABLAS_CLINICA = new Set([
  'antecedentes', 'atenciones_realizadas', 'auditoria_clinica', 'bancos', 'bloqueos_agenda', 'box_asignaciones', 'categorias_prestaciones',
  'citas', 'consentimientos', 'convenios', 'conversaciones', 'correos_enviados', 'devoluciones', 'disponibilidad_profesional',
  'documentos_categorias', 'documentos_clinicos', 'documentos_pacientes', 'documentos_plantillas', 'egresos', 'especialidades', 'evoluciones',
  'inventario_movimientos', 'inventario_productos', 'laboratorio_prestaciones', 'laboratorios', 'liquidaciones', 'lista_espera', 'mensajes',
  'odontogramas', 'paciente_consentimientos', 'pacientes', 'pagos', 'pagos_dentalink', 'perfiles', 'periodontogramas', 'plantilla_items',
  'plantillas', 'prestaciones', 'prestaciones_anuladas', 'presupuesto_items', 'presupuestos', 'profesionales', 'reagendamiento_enlaces', 'recetas', 'rx_hallazgos',
  'saludo_auto', 'saludos_correo', 'scanners', 'seguimiento_contactos', 'sesiones_caja', 'solicitudes', 'sucursales', 'temp_items', 'temp_presupuestos',
])
// Tablas del SaaS: el servidor las usa con el id de la clínica escrito a mano
export const TABLAS_SAAS = new Set(['clinics', 'plans', 'billing_events'])

// Valores que eran únicos en toda la base y pasan a ser únicos dentro de cada clínica
const CONFLICTO: Record<string, string> = { categorias_prestaciones: 'nombre', pagos_dentalink: 'numero' }

// Tabla de una URL de la API de datos. null si es otra cosa (auth, storage, funciones rpc…)
export function tablaDeUrl(url: string): string | null {
  const m = url.match(/\/rest\/v1\/([^/?#]+)(?:[?#]|$)/)
  return m ? decodeURIComponent(m[1]) : null
}

export class ErrorAislamiento extends Error {}

const ponerClinica = (fila: unknown, clinicId: string) => {
  if (!fila || typeof fila !== 'object') return fila
  const actual = (fila as Record<string, unknown>).clinic_id
  if (actual && actual !== clinicId) throw new ErrorAislamiento('El registro pertenece a otra clínica')
  return { ...fila, clinic_id: clinicId }
}

// Devuelve la misma petición, limitada a la clínica
export function limitarAClinica(url: string, metodo: string, cuerpo: unknown, clinicId: string): { url: string; cuerpo: unknown } {
  const tabla = tablaDeUrl(url)
  if (!tabla || !TABLAS_CLINICA.has(tabla)) return { url, cuerpo }
  const u = new URL(url), m = metodo.toUpperCase()
  const json = (): unknown => {
    if (typeof cuerpo !== 'string') throw new ErrorAislamiento(`Escritura no reconocida en ${tabla}`)
    return JSON.parse(cuerpo)
  }

  if (m === 'POST') {
    const d = json()
    const columnas = u.searchParams.get('columns')
    if (columnas && !/(^|,)"?clinic_id"?(,|$)/.test(columnas)) u.searchParams.set('columns', `${columnas},"clinic_id"`)
    const conflicto = u.searchParams.get('on_conflict')
    if (conflicto && conflicto === CONFLICTO[tabla]) u.searchParams.set('on_conflict', `clinic_id,${conflicto}`)
    return { url: u.toString(), cuerpo: JSON.stringify(Array.isArray(d) ? d.map(f => ponerClinica(f, clinicId)) : ponerClinica(d, clinicId)) }
  }
  u.searchParams.append('clinic_id', `eq.${clinicId}`)
  if (m === 'PATCH') {
    const d = json() as Record<string, unknown>
    if (d && 'clinic_id' in d && d.clinic_id !== clinicId) throw new ErrorAislamiento('No se puede cambiar la clínica de un registro')
  }
  return { url: u.toString(), cuerpo }
}

// clinic_id que viene en el token de la sesión. null = token anterior a la migración (modo de una sola clínica).
// No valida la firma: solo sirve para armar la consulta; quien decide es la base.
export const clinicaDelToken = (token?: string | null) => datoDelToken(token, 'clinic_id')
export const rolDelToken = (token?: string | null) => datoDelToken(token, 'role')
function datoDelToken(token: string | null | undefined, clave: 'clinic_id' | 'role'): string | null {
  try {
    const p = String(token || '').replace(/^Bearer\s+/i, '').split('.')[1]
    if (!p) return null
    const valor = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))?.app_metadata?.[clave]
    return typeof valor === 'string' && valor ? valor : null
  } catch { return null }
}

// ── Errores que pone la base (03) y que la app muestra como ventana ──
export type Bloqueo = { tipo: 'suscripcion' } | { tipo: 'limite'; recurso: 'profesionales' | 'sucursales'; limite: number }
export function bloqueoDeError(mensaje?: string | null): Bloqueo | null {
  const m = String(mensaje || '')
  if (m.includes('SUSCRIPCION_VENCIDA')) return { tipo: 'suscripcion' }
  const l = m.match(/LIMITE_PLAN:(profesionales|sucursales):(\d+)/)
  return l ? { tipo: 'limite', recurso: l[1] as 'profesionales' | 'sucursales', limite: Number(l[2]) } : null
}
export const textoBloqueo = (b: Bloqueo) => b.tipo === 'suscripcion'
  ? 'Tu clínica no tiene una suscripción activa. Puedes ver y descargar todo; para crear o editar, activa un plan.'
  : `Tu plan permite ${b.limite} ${b.recurso}. Mejora tu plan para agregar más.`

// La tabla o columna todavía no existe (aún no se ejecutan los .sql): la app sigue funcionando para una sola clínica
export const faltaMigracion = (e?: { code?: string; message?: string } | null) =>
  !!e && (['PGRST205', '42P01', '42703', 'PGRST204'].includes(e.code || '') || /relation .*clinics.* does not exist|could not find the table/i.test(e.message || ''))
