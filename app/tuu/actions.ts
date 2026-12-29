'use server'
// Cobros con la máquina TUU. El cobro se guarda antes de enviarlo y el pago se registra solo si TUU lo aprobó.
import { type CookieOptions, createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/admin'
import { consultarTuu, enviarATuu, maquinaTuu, tarjetaUsada, TARJETAS, tuuConfigurado, type RespuestaTuu } from '@/lib/tuu'

export type CobroTuu = { id: string; paciente_id: string; monto: number; metodo: string; estado: 'enviado' | 'aprobado' | 'cancelado' | 'rechazado' | 'no_enviado' | 'sin_confirmar' | 'revisar' | 'descartado'; error: string | null; operacion: string | null; boleta: string | null; creado_en: string; creado_por_nombre: string | null; registrado_en: string | null; pagos_ids: string[] | null; pacientes?: { nombre: string; apellido: string } | null }
const COLS = 'id, paciente_id, monto, metodo, estado, error, operacion, boleta, creado_en, creado_por_nombre, registrado_en, pagos_ids, pacientes(nombre, apellido)'
const MIN = 60000
type R<T> = { ok: true; dato: T } | { ok: false; error: string }

async function equipo() {
  const c = await cookies()
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: {
    get(n: string) { return c.get(n)?.value },
    set(n: string, value: string, o: CookieOptions) { try { c.set(n, value, o) } catch { /* solo lectura */ } },
    remove(n: string, o: CookieOptions) { try { c.set(n, '', o) } catch { /* solo lectura */ } },
  } })
  const { data: { user } } = await sb.auth.getUser(); if (!user) throw new Error('Tu sesión terminó. Vuelve a entrar.')
  const [{ data: perfil }, { data: rol }] = await Promise.all([supabaseAdmin.from('perfiles').select('nombre_completo').eq('id', user.id).single(), sb.rpc('get_my_rol')])
  if (!['ADMIN', 'RECEPCIONISTA'].includes(rol)) throw new Error('Solo administración y recepción pueden cobrar.')
  return { sb, id: user.id, rol: rol as string, nombre: (perfil?.nombre_completo || '') as string }
}
const intentar = async <T,>(f: () => Promise<T>): Promise<R<T>> => { try { return { ok: true, dato: await f() } } catch (e: any) { console.error('TUU', e?.message); return { ok: false, error: e?.message || 'No se pudo completar' } } }
const leer = async (id: string) => { const { data, error } = await supabaseAdmin.from('cobros_tuu').select(COLS + ', respuesta, lineas, saldo_usado').eq('id', id).maybeSingle(); if (error) throw error; return data as any }
const limpio = ({ respuesta, lineas, saldo_usado, ...c }: any): CobroTuu => c

// Guarda lo que dijo TUU. Solo cambia cobros todavía sin resultado: uno aprobado nunca retrocede.
async function anotar(c: any, r: RespuestaTuu, alCrear = false) {
  const edad = Date.now() - new Date(c.creado_en).getTime(), x: any = {}
  if (r.tipo === 'ok') {
    x.respuesta = r.crudo
    if (r.estado === 'aprobado') Object.assign(x, r.monto && r.monto !== c.monto ? { estado: 'revisar', error: `La máquina cobró $${r.monto.toLocaleString('es-CL')} y no $${c.monto.toLocaleString('es-CL')}.` } : { estado: 'aprobado', error: null }, { operacion: r.operacion || null, boleta: r.boleta || null })
    else if (r.estado && r.estado !== 'enviado') x.estado = r.estado
  } else if (r.tipo === 'rechazo' && alCrear) Object.assign(x, { estado: 'no_enviado', error: r.mensaje, respuesta: r.crudo })
  else if (r.tipo === 'no_existe' && !c.respuesta && edad > 3 * MIN) Object.assign(x, { estado: 'no_enviado', error: 'El cobro no llegó a TUU.' })
  if (!x.estado && c.estado === 'enviado' && edad > 10 * MIN) x.estado = 'sin_confirmar'
  if (Object.keys(x).length) { const { error } = await supabaseAdmin.from('cobros_tuu').update({ ...x, actualizado_en: new Date().toISOString() }).eq('id', c.id).in('estado', ['enviado', 'sin_confirmar']); if (error) throw error }
  return leer(c.id)
}
const refrescar = async (c: any) => (['enviado', 'sin_confirmar'].includes(c.estado) ? anotar(c, await consultarTuu(c.id)) : c)

export async function tuuDisponible() { return tuuConfigurado() }

export async function crearCobroTuu(p: { id: string; pacienteId: string; metodo: string; lineas: any[]; saldoUsado: number }): Promise<R<CobroTuu>> {
  return intentar(async () => {
    const u = await equipo()
    if (!tuuConfigurado()) throw new Error('La máquina TUU no está configurada.')
    if (!/^[0-9a-f-]{36}$/i.test(p.id) || !TARJETAS[p.metodo] || !Array.isArray(p.lineas) || !p.lineas.length) throw new Error('Faltan datos del cobro.')
    if (p.lineas.some(l => l.paciente_id !== p.pacienteId || !Number.isInteger(l.monto) || l.monto <= 0)) throw new Error('Los montos del cobro no son válidos.')
    const monto = p.lineas.filter(l => l.metodo_pago === p.metodo).reduce((s, l) => s + l.monto, 0)
    if (monto < 100) throw new Error('El monto mínimo para la máquina es $100.')
    const previo = await leer(p.id); if (previo) return limpio(await refrescar(previo))
    const { data: dudosos, error: e8 } = await supabaseAdmin.from('cobros_tuu').select('id').eq('paciente_id', p.pacienteId).eq('estado', 'sin_confirmar'); if (e8) throw e8
    for (const d of dudosos || []) await refrescar(await leer(d.id)) // puede que TUU ya lo haya dado por cancelado
    const { data: aMedias, error: e9 } = await supabaseAdmin.from('cobros_tuu').select('id').eq('paciente_id', p.pacienteId).in('estado', ['aprobado', 'revisar', 'sin_confirmar']).is('registrado_en', null).limit(1); if (e9) throw e9
    if (aMedias?.length) throw new Error('Este paciente tiene un cobro de la máquina sin terminar. Termínalo antes de cobrar de nuevo.')
    const { data: abiertos, error: e0 } = await supabaseAdmin.from('cobros_tuu').select('id').eq('dispositivo', maquinaTuu()).eq('estado', 'enviado'); if (e0) throw e0
    for (const a of abiertos || []) await refrescar(await leer(a.id))
    const { error } = await supabaseAdmin.from('cobros_tuu').insert({ id: p.id, paciente_id: p.pacienteId, monto, metodo: p.metodo, estado: 'enviado', dispositivo: maquinaTuu(), lineas: p.lineas, saldo_usado: p.saldoUsado || 0, creado_por: u.id, creado_por_nombre: u.nombre })
    if (error) throw error.code === '23505' ? new Error('La máquina está ocupada con otro cobro. Termínalo o cancélalo ahí.') : error
    return limpio(await anotar(await leer(p.id), await enviarATuu(p.id, monto), true))
  })
}

export async function estadoCobroTuu(id: string): Promise<R<CobroTuu | null>> {
  return intentar(async () => { await equipo(); const c = await leer(id); return c ? limpio(await refrescar(c)) : null })
}

export async function registrarCobroTuu(id: string, boleta: string): Promise<R<{ ids: string[]; boleta: string; ref: string; metodo: string }>> {
  return intentar(async () => {
    const u = await equipo(), c = await leer(id); if (!c) throw new Error('No se encontró el cobro.')
    const metodo: string = tarjetaUsada(c.respuesta) || c.metodo
    const ref = c.operacion ? `TUU ${c.operacion}` : `TUU ${c.id.slice(0, 8)}`
    if (c.registrado_en) return { ids: c.pagos_ids || [], boleta: c.boleta || '', ref, metodo }
    if (c.estado !== 'aprobado') throw new Error('Este cobro no está aprobado.')
    const n = String(boleta || '').trim().slice(0, 30); if (!n) throw new Error('Escribe el N° de boleta o de comprobante.')
    const cajas = [...new Set(c.lineas.map((l: any) => l.caja_id).filter(Boolean))] as string[]
    const { data: abiertas, error: e1 } = await supabaseAdmin.from('sesiones_caja').select('id').in('id', cajas).eq('estado', 'abierta'); if (e1) throw e1
    let caja: string | null = null // la caja original ya cerró: queda en la de quien lo registra
    if ((abiertas || []).length < cajas.length) { const { data: mia } = await supabaseAdmin.from('sesiones_caja').select('id').eq('usuario_id', u.id).eq('estado', 'abierta').limit(1).maybeSingle(); if (!mia) throw new Error('Tu caja está cerrada. Ábrela y vuelve a registrar.'); caja = mia.id }
    const lineas = c.lineas.map((l: any) => (caja ? { ...l, caja_id: caja } : l)).map((l: any) => (l.metodo_pago === c.metodo ? { ...l, metodo_pago: metodo, numero_boleta: n, numero_referencia: ref } : l))
    // Misma clave = mismo cobro: si se repite, no se duplica
    const { data, error } = await u.sb.rpc('registrar_pago', { p_lineas: lineas, p_saldo_usado: Number(c.saldo_usado || 0), p_clave: c.id }); if (error) throw error
    const ids = Array.isArray(data) ? data.map(String) : []
    const { error: e2 } = await supabaseAdmin.from('cobros_tuu').update({ registrado_en: new Date().toISOString(), pagos_ids: ids, boleta: n }).eq('id', id); if (e2) console.error('TUU: pago registrado, no se pudo cerrar el cobro', e2.message)
    return { ids, boleta: n, ref, metodo }
  })
}

// Cobros que quedaron a medias: aprobados sin registrar o sin respuesta de la máquina
export async function pendientesTuu(): Promise<CobroTuu[]> {
  try {
    await equipo()
    const { data, error } = await supabaseAdmin.from('cobros_tuu').select(COLS).is('registrado_en', null).in('estado', ['enviado', 'sin_confirmar', 'aprobado', 'revisar']).order('creado_en'); if (error) throw error
    return (data || []) as any
  } catch { return [] }
}

export async function descartarCobroTuu(id: string, motivo: string): Promise<R<true>> {
  return intentar(async () => {
    const u = await equipo(); if (u.rol !== 'ADMIN') throw new Error('Solo administración puede descartar un cobro.')
    if (!motivo.trim()) throw new Error('Escribe el motivo.')
    const c = await leer(id); if (!c || c.registrado_en) throw new Error('Este cobro ya está registrado.')
    const { data, error } = await supabaseAdmin.from('cobros_tuu').update({ estado: 'descartado', error: motivo.trim().slice(0, 300), actualizado_en: new Date().toISOString() }).eq('id', id).in('estado', ['sin_confirmar', 'aprobado', 'revisar']).is('registrado_en', null).select('id'); if (error) throw error
    if (!data?.length) throw new Error('El cobro sigue en la máquina. Cancélalo ahí primero.')
    await supabaseAdmin.from('auditoria_clinica').insert({ usuario_id: u.id, nombre_usuario: u.nombre, rol_al_momento: u.rol, accion: 'DESCARTAR COBRO TUU', tabla: 'cobros_tuu', registro_afectado_id: id, paciente_id: c.paciente_id, detalles: `Descartó un cobro de $${c.monto.toLocaleString('es-CL')} en la máquina TUU (estaba ${c.estado}). Motivo: ${motivo.trim()}` })
    return true as const
  })
}
