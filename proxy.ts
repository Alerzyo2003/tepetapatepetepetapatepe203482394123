import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { rutaExigeRol, rutaPermitida } from '@/lib/saas/roles'

// Las precargas (prefetch) que Next.js hace de cada enlace visible del menú no necesitan revisar la sesión:
// las páginas no traen datos del servidor (los datos se piden desde el navegador y Supabase los protege con RLS).
// Antes, cada precarga llamaba a Supabase Auth: ~20 llamadas extra por cada página abierta.
function esPrecarga(request: NextRequest) {
  const h = request.headers
  return h.get('next-router-prefetch') === '1' || h.get('purpose') === 'prefetch' || h.get('sec-purpose')?.includes('prefetch')
}

export async function proxy(request: NextRequest) {
  if (esPrecarga(request)) return NextResponse.next()

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const { pathname } = request.nextUrl
  const esPublica = pathname === '/login' || pathname === '/register'
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  // Sin variables de entorno no hay sesión que validar: solo se muestran las páginas públicas (nunca las de la clínica)
  if (!url || !llave) return esPublica ? response : NextResponse.redirect(new URL('/login', request.url))

  const supabase = createServerClient(
    url,
    llave,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options })
          response = NextResponse.next({
            request: { headers: request.headers },
          })
          response.cookies.set({ name, value, ...options })
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '', ...options })
          response = NextResponse.next({
            request: { headers: request.headers },
          })
          response.cookies.delete({ name, ...options })
        },
      },
    }
  )

  // getClaims() valida el token de la sesión (y lo renueva si venció). Con las llaves JWT asimétricas de Supabase
  // lo valida sin llamar al servidor de Auth; con la llave antigua hace lo mismo que getUser().
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims

  // 1. Si no hay usuario y no es login/register -> Al Login
  if (!claims && !esPublica) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // 2. Si hay usuario y va a login/register -> Al Inicio
  if (claims && esPublica) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  // 3. Páginas que exigen un rol (lib/saas/roles.ts)
  if (claims && rutaExigeRol(pathname)) {
    // El rol viene firmado en el token (app_metadata lo escribe solo la base; user_metadata lo puede editar el propio usuario).
    // Un token anterior a las migraciones no lo trae: se lee de perfiles.
    let rol = claims.app_metadata?.role as string | undefined
    if (!rol) {
      const { data: perfil, error: errPerfil } = await supabase.from('perfiles').select('rol').eq('id', claims.sub).maybeSingle()
      if (errPerfil) console.error('No se pudo leer el rol:', errPerfil.message)
      rol = perfil?.rol
    }

    if (!rutaPermitida(pathname, rol)) {
      // Sin permiso: a la agenda (el layout muestra el aviso)
      const redirectUrl = new URL('/agenda?sin_permiso=1', request.url)
      const redirectResponse = NextResponse.redirect(redirectUrl)

      // Preservamos las cookies actualizadas de la sesión
      response.cookies.getAll().forEach((cookie) => {
        redirectResponse.cookies.set(cookie.name, cookie.value, cookie)
      })

      return redirectResponse
    }
  }

  return response
}

export const config = {
  // Fuera del proxy: API, archivos de Next.js y archivos estáticos (imágenes, sonidos, fuentes, etc.)
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|mp3|wav|css|js|map|txt|woff2?|ttf|pdf|onnx|wasm|mjs)$).*)'],
}
