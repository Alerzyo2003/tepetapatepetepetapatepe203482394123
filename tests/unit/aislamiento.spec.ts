import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { enClinica, supabaseAdmin } from '@/lib/saas/servidor'
import { ErrorAislamiento, TABLAS_CLINICA, TABLAS_SAAS, bloqueoDeError, clinicaDelToken, limitarAClinica, tablaDeUrl } from '@/lib/saas/tenant'

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
const U = 'https://x.supabase.co/rest/v1/'
const param = (url: string, k: string) => new URL(url).searchParams.getAll(k)

test.describe('toda consulta sale con clinic_id', () => {
  for (const tabla of TABLAS_CLINICA) test(tabla, () => {
    for (const metodo of ['GET', 'HEAD', 'DELETE']) expect(param(limitarAClinica(`${U}${tabla}?select=*`, metodo, undefined, A).url, 'clinic_id')).toEqual([`eq.${A}`])
    const p = limitarAClinica(`${U}${tabla}?id=eq.1`, 'PATCH', '{"x":1}', A)
    expect(param(p.url, 'clinic_id')).toEqual([`eq.${A}`])
    expect(JSON.parse(limitarAClinica(`${U}${tabla}`, 'POST', '[{"x":1},{"x":2}]', A).cuerpo as string)).toEqual([{ x: 1, clinic_id: A }, { x: 2, clinic_id: A }])
  })
})

test.describe('no se puede salir de la clínica', () => {
  test('pedir otra clínica a mano no devuelve nada: los dos filtros se exigen juntos', () => {
    expect(param(limitarAClinica(`${U}pacientes?clinic_id=eq.${B}`, 'GET', undefined, A).url, 'clinic_id')).toEqual([`eq.${B}`, `eq.${A}`])
  })
  test('insertar en otra clínica falla', () => expect(() => limitarAClinica(`${U}pacientes`, 'POST', JSON.stringify({ clinic_id: B }), A)).toThrow(ErrorAislamiento))
  test('mover una fila a otra clínica falla', () => {
    expect(() => limitarAClinica(`${U}pacientes?id=eq.1`, 'PATCH', JSON.stringify({ clinic_id: B }), A)).toThrow(ErrorAislamiento)
    expect(() => limitarAClinica(`${U}pacientes?id=eq.1`, 'PATCH', JSON.stringify({ clinic_id: null }), A)).toThrow(ErrorAislamiento)
  })
  test('upsert: los únicos por clínica incluyen clinic_id', () => {
    const p = limitarAClinica(`${U}categorias_prestaciones?on_conflict=nombre&columns=%22nombre%22`, 'POST', '[{"nombre":"Cirugía"}]', A)
    expect(param(p.url, 'on_conflict')).toEqual(['clinic_id,nombre'])
    expect(param(p.url, 'columns')).toEqual(['"nombre","clinic_id"'])
  })
  test('auth, archivos y funciones no se tocan', () => {
    for (const r of ['https://x.supabase.co/auth/v1/user', 'https://x.supabase.co/storage/v1/object/a', `${U}rpc/get_my_rol`]) expect(tablaDeUrl(r) && TABLAS_CLINICA.has(tablaDeUrl(r)!) ? r : null).toBeNull()
  })
})

test.describe('llave de servicio', () => {
  // Cliente real de Supabase con una red simulada: se mira lo que de verdad saldría
  const pedidos: { url: string; cuerpo: unknown }[] = []
  const original = globalThis.fetch
  test.beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'llave-de-prueba'
    globalThis.fetch = (async (u: string, o?: RequestInit) => { pedidos.push({ url: String(u), cuerpo: o?.body }); return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }) }) as typeof fetch
  })
  test.beforeEach(() => { pedidos.length = 0 })
  test.afterAll(() => { globalThis.fetch = original })
  const clinica = (id: string) => ({ id, slug: id, name: id, settings: {} }) as never

  test('sin clínica no hay consulta', async () => {
    const r = await Promise.resolve(supabaseAdmin.from('pacientes').select('id')).catch(e => ({ error: e }))
    expect(String(r.error?.message || r.error)).toContain('sin indicar la clínica')
    expect(pedidos).toHaveLength(0)
  })
  test('dos clínicas a la vez no se mezclan', async () => {
    const leer = (id: string, ms: number) => enClinica(clinica(id), async () => { await new Promise(r => setTimeout(r, ms)); await supabaseAdmin.from('pacientes').select('id').eq('nombre', id) })
    await Promise.all([leer(A, 20), leer(B, 5), leer(A, 1)])
    expect(pedidos).toHaveLength(3)
    for (const p of pedidos) expect(param(p.url, 'clinic_id')).toEqual([param(p.url, 'nombre')[0]])
  })
  test('una tabla que no está en la lista no se consulta', async () => {
    const r = await enClinica(clinica(A), async () => supabaseAdmin.from('tabla_nueva').select('*')).catch(e => ({ error: e }))
    expect(String(r.error?.message || r.error)).toContain('TABLAS_CLINICA')
    expect(pedidos).toHaveLength(0)
  })
  test('sin multi-clínica todavía, la consulta sale igual que antes', async () => {
    await enClinica(null, async () => { await supabaseAdmin.from('pacientes').select('id') })
    expect(param(pedidos[0].url, 'clinic_id')).toEqual([])
  })
})

// Vistas que solo consulta el navegador: no tienen clinic_id, las filtra RLS (03 les pone security_invoker)
const VISTAS = new Set(['v_deuda_realizada', 'vista_pacientes_morosos', 'v_presupuestos_sin_aprobar'])

test('todas las tablas que usa la app están en la lista', () => {
  const archivos = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'app', 'components', 'lib'], { encoding: 'utf8' }).split('\n').filter(f => /\.tsx?$/.test(f))
  const faltan = new Set<string>()
  for (const f of archivos) for (const m of readFileSync(f, 'utf8').matchAll(/(storage\s*)?\.from\(\s*['"]([a-z_]+)['"]/g)) if (!m[1] && !TABLAS_CLINICA.has(m[2]) && !TABLAS_SAAS.has(m[2]) && !VISTAS.has(m[2])) faltan.add(`${m[2]} (${f})`)
  expect([...faltan]).toEqual([])
})

test('nadie crea otro cliente con la llave de servicio', () => {
  const archivos = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'app', 'components', 'lib', 'proxy.ts'], { encoding: 'utf8' }).split('\n').filter(f => /\.tsx?$/.test(f))
  expect(archivos.filter(f => readFileSync(f, 'utf8').includes('SERVICE_ROLE'))).toEqual(['lib/saas/servidor.ts'])
})

test('clínica del token', () => {
  const token = (x: object) => `a.${Buffer.from(JSON.stringify(x)).toString('base64url')}.b`
  expect(clinicaDelToken(`Bearer ${token({ app_metadata: { clinic_id: A } })}`)).toBe(A)
  expect(clinicaDelToken(token({ user_metadata: { clinic_id: A } }))).toBeNull()      // user_metadata lo puede editar el usuario
  for (const malo of [null, '', 'x', 'a.b.c']) expect(clinicaDelToken(malo)).toBeNull()
})

test('errores de la base', () => {
  expect(bloqueoDeError('LIMITE_PLAN:profesionales:2')).toEqual({ tipo: 'limite', recurso: 'profesionales', limite: 2 })
  expect(bloqueoDeError('SUSCRIPCION_VENCIDA')).toEqual({ tipo: 'suscripcion' })
  expect(bloqueoDeError('otro')).toBeNull()
})

// El cliente de arriba es el de la app; este comprueba que supabase-js arma las URL como las esperamos
test('formato de URL de supabase-js', async () => {
  let url = ''
  const c = createClient('https://x.supabase.co', 'k', { auth: { persistSession: false }, global: { fetch: (async (u: string) => { url = String(u); return new Response('[]') }) as typeof fetch } })
  await c.from('pacientes').select('*')
  expect(tablaDeUrl(url)).toBe('pacientes')
})
