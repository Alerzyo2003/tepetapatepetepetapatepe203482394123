// Roles del SaaS (claim "role" del JWT) y su equivalente en perfiles.rol, que la app ya usaba.
// ASSISTANT no estaba entre los tres pedidos: conserva a las asistentes con sus permisos actuales.
export type RolSaas = 'CLINIC_ADMIN' | 'PROFESSIONAL' | 'RECEPTIONIST' | 'ASSISTANT'
export const ROL_SAAS: Record<string, RolSaas> = { ADMIN: 'CLINIC_ADMIN', DENTISTA: 'PROFESSIONAL', RECEPCIONISTA: 'RECEPTIONIST', ASISTENTE: 'ASSISTANT' }
// Acepta cualquiera de los dos nombres ("ADMIN" o "CLINIC_ADMIN")
export const rolSaas = (rol?: string | null): RolSaas | null => {
  const r = String(rol || '').toUpperCase()
  return ROL_SAAS[r] ?? (Object.values(ROL_SAAS) as string[]).find(x => x === r) as RolSaas ?? null
}

// Rutas que exigen un rol. Gana la primera que calza. Lo que no aparece lo decide cada página.
const REGLAS: [RegExp, RolSaas[]][] = [
  [/^\/(administracion|bienvenida)(\/|$)/, ['CLINIC_ADMIN']],
  // /reportes/desempeno y /seguimiento revisan el permiso en la página: también entra quien tiene perfiles.es_admin
  [/^\/reportes\/(excel|proyeccion|publicidad)(\/|$)/, ['CLINIC_ADMIN']],
  [/^\/cajas(\/|$)/, ['CLINIC_ADMIN', 'RECEPTIONIST']],
]
export const rutaPermitida = (pathname: string, rol?: string | null) => {
  const regla = REGLAS.find(([ruta]) => ruta.test(pathname))
  const r = rolSaas(rol)
  return !regla || (!!r && regla[1].includes(r))
}
export const rutaExigeRol = (pathname: string) => REGLAS.some(([ruta]) => ruta.test(pathname))

// ── Inicio de sesión ──
// El equipo entra con usuario; Supabase necesita un correo, así que se arma uno virtual.
//   clínica piloto:  "dr.vargas"            → dr.vargas@dentapro.com          (igual que siempre)
//   otras clínicas:  "dr.vargas@mi-clinica" → dr.vargas@mi-clinica.dentapro.com
//   dueños que se registraron solos: su correo real
export const DOMINIO_VIRTUAL = 'dentapro.com'
export const limpiarUsuario = (u: string) => u.trim().toLowerCase().replace(/[^a-z0-9.]/g, '')
export const correoVirtual = (usuario: string, slug?: string | null) => `${limpiarUsuario(usuario)}@${slug ? `${slug}.` : ''}${DOMINIO_VIRTUAL}`

export function correoDeIngreso(texto: string): string | null {
  const t = texto.trim().toLowerCase()
  const [usuario, dominio, sobra] = t.split('@')
  if (sobra !== undefined) return null
  if (dominio === undefined) return limpiarUsuario(t) ? correoVirtual(t) : null
  if (!limpiarUsuario(usuario)) return null
  if (dominio.includes('.')) return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(t) ? t : null
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(dominio) ? correoVirtual(usuario, dominio) : null
}
