import { expect, test } from '@playwright/test'
import { marcaDe, SLUG_PILOTO } from '@/lib/saas/marca'
import { correoDeIngreso, correoVirtual, rutaPermitida } from '@/lib/saas/roles'

test('rutas por rol', () => {
  const casos: [string, string | null, boolean][] = [
    ['/administracion/configuracion/facturacion', 'CLINIC_ADMIN', true], ['/administracion/configuracion/facturacion', 'ADMIN', true],
    ['/administracion/configuracion/facturacion', 'RECEPTIONIST', false], ['/administracion', 'PROFESSIONAL', false], ['/administracion', null, false],
    ['/cajas', 'RECEPTIONIST', true], ['/cajas/12', 'PROFESSIONAL', false], ['/reportes/excel', 'RECEPCIONISTA', false],
    ['/agenda', 'PROFESSIONAL', true], ['/administracionx', null, true], ['/administracion', 'constructor', false],
  ]
  for (const [ruta, rol, puede] of casos) expect(rutaPermitida(ruta, rol), `${ruta} con ${rol}`).toBe(puede)
})

test('inicio de sesión', () => {
  expect(correoDeIngreso(' Dr.Vargas ')).toBe('dr.vargas@dentapro.com')                 // piloto: igual que siempre
  expect(correoDeIngreso('dr.vargas@sonrisa-sur')).toBe('dr.vargas@sonrisa-sur.dentapro.com')
  expect(correoDeIngreso('sonrisa-sur')).toBe('sonrisasur@dentapro.com')
  expect(correoDeIngreso('Ana@Correo.cl')).toBe('ana@correo.cl')
  for (const malo of ['', '@', 'a@b@c', '@clinica', 'a@-x-']) expect(correoDeIngreso(malo), malo).toBeNull()
  // Dos clínicas con el mismo usuario son dos cuentas
  expect(correoVirtual('dra.soto', 'a')).not.toBe(correoVirtual('dra.soto', 'b'))
})

test('la marca de la piloto no aparece en otra clínica', () => {
  const otra = marcaDe({ name: 'Sonrisa Sur', slug: 'sonrisa-sur', settings: {}, address: null, phone: null, email: null } as never)
  expect(JSON.stringify(otra)).not.toMatch(/dignidad|pintana|6646|4662/i)
  expect(otra).toMatchObject({ nombre: 'Sonrisa Sur', portal: null, resena: null, whatsappLink: '' })
  expect(marcaDe(null).nombre).toBe('Clínica Dignidad')
  expect(marcaDe({ name: 'Clínica Dignidad', slug: SLUG_PILOTO, settings: {} } as never)).toEqual(marcaDe(null))
  // Un enlace javascript: guardado en los ajustes no llega a la pantalla
  expect(marcaDe({ name: 'X', slug: 'x', settings: { marca: { portal_url: 'javascript:alert(1)', logo_url: '//malo.cl/a.png' } } } as never)).toMatchObject({ portal: null })
})
