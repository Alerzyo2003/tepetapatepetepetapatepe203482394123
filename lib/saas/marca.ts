// Nombre, logo y datos de contacto de la clínica, para mensajes, correos e impresos.
// Se usa como marca().nombre EN EL MOMENTO de armar el texto (nunca en una constante al cargar el archivo:
// ahí todavía no se sabe qué clínica es).
// Regla: los datos de la clínica piloto solo se usan si la sesión es de la piloto o si aún no hay multi-clínica.
import type { Clinica } from './suscripcion'

export const SLUG_PILOTO = 'clinica-dignidad'        // el slug es único y nadie lo puede cambiar desde la app
export const esPiloto = (c?: Pick<Clinica, 'slug'> | null) => !c || c.slug === SLUG_PILOTO

export interface Marca {
  nombre: string; razonSocial: string; corto: string; bajada: string; lema: string
  direccion: string; direccionLegal: string; comuna: string; mapa: string
  telefono: string; telefonos: string; whatsappLink: string; correo: string
  logo: string; simbolo: string
  portal: string | null                              // página pública para agendar y confirmar; null = no tiene
  resena: string | null
}

const PILOTO: Marca = {
  nombre: 'Clínica Dignidad', razonSocial: 'Centro Médico y Dental Dignidad SpA', corto: 'DIGNIDAD', bajada: 'CLÍNICA ODONTOLÓGICA',
  lema: 'Que sonreír sea costumbre',
  direccion: 'Av. Venancia Leiva 1871, La Pintana', direccionLegal: 'Venancia Leiva 1871, Región Metropolitana, La Pintana', comuna: 'La Pintana',
  mapa: 'https://www.google.com/maps/search/?api=1&query=Av.+Venancia+Leiva+1871,+La+Pintana',
  telefono: '+56 9 6646 7641', telefonos: '+56966467641 / +56994464662', whatsappLink: 'https://wa.me/56966467641', correo: '',
  logo: '/logo.png', simbolo: '/marca/simbolo.png',
  portal: 'https://agendar.clinicadignidad.cl', resena: 'https://g.page/r/CTmbdo9C4oVGEBM/review',
}

const digitos = (t?: string | null) => String(t || '').replace(/\D/g, '')
// Solo direcciones https o rutas propias: estos valores terminan en enlaces e imágenes
const url = (u?: string) => (u && /^(https:\/\/|\/(?!\/))/.test(u) ? u : '')

// Sin logo todavía: un cuadro con las iniciales
function iniciales(nombre: string) {
  const letras = nombre.replace(/^(cl[ií]nica|centro|consulta)\s+(dental\s+)?/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '') || 'C'
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" rx="44" fill="#0596AF"/><text x="100" y="104" font-family="Arial,sans-serif" font-size="84" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle">${letras}</text></svg>`)}`
}

export function marcaDe(c?: Clinica | null): Marca {
  const m = c?.settings?.marca || {}
  if (esPiloto(c)) {
    if (!c) return PILOTO
    const direccion = c.address || PILOTO.direccion, telefono = c.phone || PILOTO.telefono
    return {
      ...PILOTO, nombre: c.name || PILOTO.nombre, razonSocial: m.razon_social || PILOTO.razonSocial, lema: m.lema || PILOTO.lema, correo: c.email || '',
      direccion, direccionLegal: direccion === PILOTO.direccion ? PILOTO.direccionLegal : direccion, comuna: m.comuna || PILOTO.comuna, mapa: url(m.mapa_url) || PILOTO.mapa,
      telefono, telefonos: telefono === PILOTO.telefono ? PILOTO.telefonos : telefono, whatsappLink: `https://wa.me/${digitos(telefono)}`,
      logo: url(m.logo_url) || PILOTO.logo, simbolo: url(m.simbolo_url) || PILOTO.simbolo,
      portal: url(m.portal_url).replace(/\/+$/, '') || PILOTO.portal, resena: url(m.resena_url) || PILOTO.resena,
    }
  }
  const direccion = c!.address || '', telefono = c!.phone || '', logo = url(m.logo_url) || iniciales(c!.name)
  return {
    nombre: c!.name, razonSocial: m.razon_social || c!.name, corto: c!.name, bajada: '', lema: m.lema || '', correo: c!.email || '',
    direccion, direccionLegal: direccion, comuna: m.comuna || '',
    mapa: url(m.mapa_url) || (direccion ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}` : ''),
    telefono, telefonos: [telefono, m.telefono_2].filter(Boolean).join(' / '), whatsappLink: digitos(telefono).length >= 8 ? `https://wa.me/${digitos(telefono)}` : '',
    logo, simbolo: url(m.simbolo_url) || logo,
    portal: url(m.portal_url).replace(/\/+$/, '') || null, resena: url(m.resena_url) || null,
  }
}

// De dónde sale la clínica: en el navegador la pone ClinicContext; en el servidor, el contexto de lib/saas/servidor.ts
let fuente: () => Clinica | null | undefined = () => null
export const fuenteDeMarca = (f: () => Clinica | null | undefined) => { fuente = f }
export const marca = (): Marca => marcaDe(fuente())

// "📍 Dirección: …" solo si la clínica la escribió
export const lineaDireccion = () => { const d = marca().direccion; return d ? `📍 Dirección: ${d}.\n\n` : '' }
