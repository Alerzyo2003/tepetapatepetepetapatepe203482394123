'use server'
import { type CookieOptions, createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/admin'

const VIRTUAL_DOMAIN = '@dentapro.com' // Dominio virtual para correos de staff

async function verificarAdmin() {
  // 1. Add "await" here
  const cookieStore = await cookies() 
  
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          // 2. cookieStore is now properly resolved
          return cookieStore.get(name)?.value 
        },
        set(name: string, value: string, options: CookieOptions) {
          cookieStore.set(name, value, options)
        },
        remove(name: string, options: CookieOptions) {
          cookieStore.set(name, '', options)
        },
      },
    }
  )
  
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('No autenticado')
  // get_my_rol no entrega el rol si la cuenta tiene verificación en dos pasos y falta el código
  const { data: rol } = await supabase.rpc('get_my_rol')
  if (rol !== 'ADMIN') throw new Error('Sin permisos')
  return user.id
}

// Quita la verificación en dos pasos a alguien del equipo (perdió o cambió el teléfono)
export async function quitarDosPasos(userId: string) {
  try {
    const adminId = await verificarAdmin()
    const { data, error } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId })
    if (error) throw error
    if (!data.factors.length) return { success: true, tenia: false }
    for (const f of data.factors) {
      const { error: errQuitar } = await supabaseAdmin.auth.admin.mfa.deleteFactor({ id: f.id, userId })
      if (errQuitar) throw errQuitar
    }
    const { data: perfiles } = await supabaseAdmin.from('perfiles').select('id, nombre_completo, rol, rut').in('id', [adminId, userId])
    const admin = perfiles?.find(p => p.id === adminId)
    await supabaseAdmin.from('auditoria_clinica').insert([{
      usuario_id: adminId, nombre_usuario: admin?.nombre_completo, rol_al_momento: admin?.rol, rut_usuario: admin?.rut,
      accion: 'QUITAR VERIFICACIÓN EN DOS PASOS', tabla: 'perfiles', registro_afectado_id: userId,
      detalles: `Quitó la verificación en dos pasos de ${perfiles?.find(p => p.id === userId)?.nombre_completo || userId}`,
    }])
    return { success: true, tenia: true }
  } catch (err: any) {
    return { error: err.message as string }
  }
}

export async function crearCuentaProfesional(formData: any) {
  let authUserId: string | null = null;

  try {
    await verificarAdmin()
    const { nombre, apellido, username, password, especialidad_id, rol, rut } = formData;
    const nombreCompleto = `${nombre} ${apellido}`;
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9.]/g, "");
    const virtualEmail = `${cleanUsername}${VIRTUAL_DOMAIN}`;

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: virtualEmail,
      password: password,
      email_confirm: true,
      user_metadata: { nombre_completo: nombreCompleto, rol: rol, username: cleanUsername, rut: rut }
    })
    if (authError) return { error: `Error Auth: ${authError.message}` };
    authUserId = authData.user.id;

    await supabaseAdmin.from('perfiles').upsert([{ 
      id: authUserId, nombre_completo: nombreCompleto, rol: rol, username: cleanUsername, rut: rut
    }]);
    
    if (rol === 'DENTISTA') {
      await supabaseAdmin.from('profesionales').upsert([{
        user_id: authUserId, nombre: nombre.toUpperCase(), apellido: apellido.toUpperCase(),
        especialidad_id: especialidad_id || null, activo: true
      }]);
    }
    
    return { success: true }
  } catch (error: any) {
    if (authUserId) await supabaseAdmin.auth.admin.deleteUser(authUserId);
    return { error: error.message }
  }
}

// --- FUNCIÓN PARA ACTUALIZAR ---
export async function actualizarCuentaProfesional(id: string, userId: string, formData: any) {
  try {
    await verificarAdmin()
    const { nombre, apellido, especialidad_id, rol, rut } = formData;
    const nombreCompleto = `${nombre} ${apellido}`
    
    // El 'userId' es el ID de la tabla Auth de Supabase
    await supabaseAdmin.from('perfiles').update({ 
      nombre_completo: nombreCompleto, rol: rol, rut: rut
    }).eq('id', userId)
    
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      user_metadata: { nombre_completo: nombreCompleto, rol: rol, rut: rut }
    });

    if (rol === 'DENTISTA') {
      const datosProf = {
        nombre: nombre.toUpperCase(), apellido: apellido.toUpperCase(),
        especialidad_id: especialidad_id || null
      }
      // Si antes tenía otro rol, no tiene ficha de profesional: se le crea (antes quedaba sin agenda)
      const { data: existente } = await supabaseAdmin.from('profesionales').select('id').eq('user_id', userId).maybeSingle()
      if (existente) {
        await supabaseAdmin.from('profesionales').update(datosProf).eq('user_id', userId)
      } else {
        await supabaseAdmin.from('profesionales').insert([{ user_id: userId, ...datosProf, activo: true }])
      }
    }
    
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

/**
 * --- FUNCIÓN PARA ELIMINAR ---
 * Modificada para aceptar 1 o 2 argumentos y evitar el error "Expected 1 arguments, but got 2"
 */
export async function eliminarCuentaProfesional(idOrUserId: string, secondaryId?: string) {
  try {
    await verificarAdmin()
    // Si recibimos dos IDs, el importante para Auth suele ser el segundo (user_id)
    // Si solo recibimos uno, usamos ese.
    const targetId = secondaryId || idOrUserId;

    if (!targetId) throw new Error("ID de usuario no proporcionado");

    // Si la persona ya tiene historial (citas, prestaciones, pagos o atenciones), NO se borra:
    // borrarla dejaba su historial huérfano o fallaba a medias (quedaba sin ficha de profesional pero con cuenta).
    // En ese caso se le quita el acceso y se desactiva como profesional; su historial se mantiene.
    const cuenta = async (tabla: string, columna: string) => {
      const { count } = await supabaseAdmin.from(tabla).select('*', { count: 'exact', head: true }).eq(columna, targetId)
      return count || 0
    }
    const historial = (await Promise.all([
      cuenta('citas', 'profesional_id'),
      cuenta('presupuesto_items', 'profesional_id'),
      cuenta('pagos', 'profesional_id'),
      cuenta('atenciones_realizadas', 'profesional_id'),
    ])).reduce((a, b) => a + b, 0)

    if (historial > 0) {
      const { error: banErr } = await supabaseAdmin.auth.admin.updateUserById(targetId, { ban_duration: '876000h' })
      if (banErr) throw banErr
      await supabaseAdmin.from('profesionales').update({ activo: false }).eq('user_id', targetId)
      return { success: true, desactivado: true }
    }

    // Sin historial: se elimina por completo (primero la cuenta, para no dejar datos a medias)
    const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(targetId);
    if (authErr) throw authErr;
    await supabaseAdmin.from('profesionales').delete().eq('user_id', targetId);
    await supabaseAdmin.from('perfiles').delete().eq('id', targetId);

    return { success: true, desactivado: false }
  } catch (err: any) {
    console.error("Error en eliminarCuentaProfesional:", err.message);
    return { error: err.message }
  }
}

// --- ALIAS DE COMPATIBILIDAD ---
export const crearCuentaStaff = crearCuentaProfesional;
export const actualizarCuentaStaff = actualizarCuentaProfesional;
export const eliminarCuentaStaff = eliminarCuentaProfesional;
