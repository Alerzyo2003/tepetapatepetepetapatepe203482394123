'use server'
// Interpretación con IA (solo cuando el intérprete local no está seguro). Modelo económico: Claude Haiku 5.5.
// Se envía solo la frase dictada y hasta 15 nombres de prestaciones: nada del paciente.
import { cookies } from 'next/headers'
import { createServerClient, type CookieOptions } from '@supabase/ssr'

async function usuario() {
  const cookieStore = await cookies()
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      get(name: string) { return cookieStore.get(name)?.value },
      set(name: string, value: string, options: CookieOptions) { try { cookieStore.set(name, value, options) } catch { /* solo lectura */ } },
      remove(name: string, options: CookieOptions) { try { cookieStore.set(name, '', options) } catch { /* solo lectura */ } },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('No autenticado')
  return user
}

export async function vozIADisponible() {
  return !!process.env.ANTHROPIC_API_KEY
}

export async function interpretarConIA(texto: string, candidatos: { id: string; nombre: string }[], esConvenio = false) {
  await usuario()
  const clave = process.env.ANTHROPIC_API_KEY
  if (!clave) return { ok: false as const, error: 'IA no configurada (falta ANTHROPIC_API_KEY)' }
  const lista = candidatos.slice(0, 15).map((c, i) => `${i + 1}. ${c.nombre}`).join('\n')
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.VOZ_MODELO || 'claude-haiku-5-5',
      max_tokens: 120,
      system: 'Eres asistente de una clínica dental en Chile. Recibes una orden dictada por un dentista y una lista numerada de prestaciones. Responde SOLO un JSON: {"n": número de la prestación de la lista que corresponde o 0 si ninguna, "piezas": [números FDI mencionados], "cara": letras de caras en mayúscula entre O,M,D,V,L o ""}.',
      messages: [{ role: 'user', content: `Orden: "${texto.slice(0, 300)}"\nPaciente ${esConvenio ? 'CON convenio: si hay versión "Convenio" de la prestación, elige esa' : 'particular (sin convenio): no elijas versiones de convenio ni Fonasa salvo que lo diga'}.\n\nPrestaciones:\n${lista}` }],
    }),
  })
  if (!res.ok) return { ok: false as const, error: `IA respondió ${res.status}` }
  const data = await res.json()
  const txt = String(data?.content?.[0]?.text || '')
  const m = txt.match(/\{[\s\S]*\}/)
  if (!m) return { ok: false as const, error: 'Respuesta de IA no válida' }
  try {
    const j = JSON.parse(m[0])
    const n = Number(j.n || 0)
    return {
      ok: true as const,
      id: n >= 1 && n <= candidatos.length ? candidatos[n - 1].id : null,
      piezas: Array.isArray(j.piezas) ? j.piezas.map(Number).filter((x: number) => x >= 11 && x <= 85) : [],
      cara: String(j.cara || '').toUpperCase().replace(/[^OMDVL]/g, ''),
      uso: data?.usage || null,
    }
  } catch {
    return { ok: false as const, error: 'Respuesta de IA no válida' }
  }
}
