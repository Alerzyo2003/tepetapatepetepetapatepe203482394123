// Registro de una clínica nueva. Crea la cuenta y la clínica (14 días de prueba, sin tarjeta) o no crea nada.
// Está cerrado hasta que alguien ejecute saas_abrir_registro() en la base (ver 03_rls_policies_and_jwt_claims.sql).
import { esRutChileno, rutParaGuardar, rutValido } from '@/lib/rut'
import { supabaseAdmin } from '@/lib/saas/servidor'
import { faltaMigracion } from '@/lib/saas/tenant'

const json = (error: string | null, status = 200) => Response.json(error ? { error } : { ok: true }, { status, headers: { 'cache-control': 'no-store' } })
const texto = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '')

export async function POST(request: Request) {
  const origen = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  if (!origen || !URL.canParse(origen) || new URL(origen).host !== host) return json('Origen no permitido', 403)
  const d = await request.json().catch(() => null)
  if (!d || typeof d !== 'object') return json('Datos no válidos', 400)
  if (texto(d.sitio_web, 200)) return json(null)          // campo oculto: solo lo llenan los robots

  const nombre = texto(d.nombre, 120), clinica = texto(d.clinica, 120), email = texto(d.email, 160).toLowerCase(), telefono = texto(d.telefono, 40)
  const password = typeof d.password === 'string' ? d.password : ''
  let taxId = texto(d.tax_id, 40)
  if (nombre.length < 2) return json('Escribe tu nombre.', 400)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json('El correo no es válido.', 400)
  if (password.length < 8 || password.length > 72) return json('La contraseña debe tener entre 8 y 72 caracteres.', 400)
  if (clinica.length < 2) return json('Escribe el nombre de tu clínica.', 400)
  if (taxId.length < 5) return json('Escribe el RUT o identificación de tu clínica.', 400)
  if (esRutChileno(taxId)) {
    if (!rutValido(taxId)) return json('El RUT no es válido: revisa el dígito verificador.', 400)
    taxId = rutParaGuardar(taxId)
  }

  let cuenta: string | null = null
  try {
    const { data: abierto, error: errAbierto } = await supabaseAdmin.rpc('saas_registro_abierto')
    if (errAbierto && !faltaMigracion(errAbierto) && errAbierto.code !== 'PGRST202') throw errAbierto
    if (!abierto) return json('El registro todavía no está abierto.', 403)

    const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nombre_completo: nombre } })
    if (error) {
      if (error.code === 'email_exists' || /already/i.test(error.message)) return json('Ese correo ya tiene una cuenta. Inicia sesión.', 409)
      if (error.code === 'weak_password') return json('Elige una contraseña más segura.', 400)
      throw error
    }
    cuenta = data.user.id
    const { error: errClinica } = await supabaseAdmin.rpc('registrar_clinica', { p_user_id: cuenta, p_email: email, p_nombre: nombre, p_clinica: clinica, p_tax_id: taxId, p_telefono: telefono || null })
    if (errClinica) throw errClinica
    return json(null)
  } catch (err) {
    const e = err as { code?: string; message?: string } | null
    // La clínica se crea en una sola transacción: si falló no quedó nada, y aquí se quita también la cuenta
    if (cuenta) {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(cuenta)
      if (error) console.error('Registro: quedó una cuenta sin clínica', cuenta, error.message)
    }
    const m = String(e?.message || '')
    if (e?.code === '23505' && m.includes('tax_id')) return json('Ese RUT ya tiene una clínica registrada.', 409)
    if (m.includes('REGISTRO_CERRADO')) return json('El registro todavía no está abierto.', 403)
    if (m.includes('DEMASIADOS_REGISTROS')) return json('Hay muchos registros en este momento. Intenta en una hora.', 429)
    console.error('Registro', e)
    return json('No se pudo crear la cuenta. Intenta de nuevo.', 500)
  }
}
