'use client'
// Clínica de la persona conectada, disponible en toda la app con useClinica().
//   estado 'legado'      → esta base aún no tiene multi-clínica: la app funciona igual que siempre, sin planes ni bloqueos
//   estado 'lista'       → clinica trae plan, suscripción y datos
//   estado 'sin_clinica' → la cuenta existe pero no pertenece a ninguna clínica
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { EVENTO_BLOQUEO, supabase } from '@/lib/supabase'
import { ponerClinica } from '@/lib/saas/navegador'
import { COLUMNAS_CLINICA, puedeEscribir, type Clinica } from '@/lib/saas/suscripcion'
import { clinicaDelToken, faltaMigracion, rolDelToken, textoBloqueo, type Bloqueo } from '@/lib/saas/tenant'
import ModalPlanes, { type MotivoPlanes } from './ModalPlanes'
import ModalBloqueo from './ModalBloqueo'

type Estado = 'cargando' | 'legado' | 'lista' | 'sin_clinica' | 'error'
interface Valor {
  estado: Estado
  clinica: Clinica | null
  esAdmin: boolean
  bloqueada: boolean                                   // solo lectura: prueba vencida, pago rechazado o cancelada
  refrescar: () => Promise<Clinica | null>
  abrirPlanes: (motivo?: MotivoPlanes) => void
  abrirBloqueo: () => void
}
const Contexto = createContext<Valor | null>(null)
export const useClinica = () => {
  const v = useContext(Contexto)
  if (!v) throw new Error('useClinica se usa dentro de ClinicProvider')
  return v
}

// En modo de una sola clínica no se pregunta por la tabla en cada recarga
const CLAVE_LEGADO = 'aureodent.sinMulticlinica'
const legadoReciente = () => { try { return Date.now() - Number(sessionStorage.getItem(CLAVE_LEGADO) || 0) < 600_000 } catch { return false } }

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [estado, setEstado] = useState<Estado>('cargando')
  const [clinica, setClinica] = useState<Clinica | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [ahora, setAhora] = useState(() => Date.now())
  const [planes, setPlanes] = useState<MotivoPlanes | null>(null)
  const [bloqueo, setBloqueo] = useState(false)
  const renovado = useRef<string | null>(null)          // usuario al que ya se le renovó el token una vez
  const pedido = useRef(0)

  const poner = useCallback((e: Estado, c: Clinica | null) => { ponerClinica(c); setClinica(c); setEstado(e) }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setToken(s?.access_token ?? null))
    const reloj = setInterval(() => setAhora(Date.now()), 300_000)
    return () => { subscription.unsubscribe(); clearInterval(reloj) }
  }, [])

  const leer = useCallback(async (id: string) => {
    const n = ++pedido.current
    const { data, error } = await supabase.from('clinics').select(COLUMNAS_CLINICA).eq('id', id).maybeSingle()
    if (n !== pedido.current) return null
    if (error) { poner(faltaMigracion(error) ? 'legado' : 'error', null); return null }
    const c = (data as unknown as Clinica | null) ?? null
    setAhora(Date.now())
    poner(c ? 'lista' : 'sin_clinica', c)
    return c
  }, [poner])

  const id = clinicaDelToken(token), esAdmin = rolDelToken(token) === 'CLINIC_ADMIN'
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sigue a la sesión de Supabase, que vive fuera de React
    if (!token) { pedido.current++; poner('cargando', null); return }
    if (id) { leer(id); return }
    // Token sin clínica: o la base aún no tiene multi-clínica, o la sesión se abrió antes de la migración
    if (legadoReciente()) return poner('legado', null)
    const n = ++pedido.current
    ;(async () => {
      const { error } = await supabase.from('clinics').select('id').limit(1)
      if (n !== pedido.current) return
      if (error) {
        // 42501: la tabla existe pero 03 todavía no da permiso de lectura
        if (!faltaMigracion(error) && error.code !== '42501') return poner('error', null)
        try { sessionStorage.setItem(CLAVE_LEGADO, String(Date.now())) } catch { /* sin espacio */ }
        return poner('legado', null)
      }
      const { data } = await supabase.auth.getUser()
      if (n !== pedido.current) return
      const uid = data.user?.id ?? null
      if (renovado.current === uid) return poner('sin_clinica', null)
      renovado.current = uid
      const { data: s } = await supabase.auth.refreshSession()     // el token nuevo ya trae la clínica y vuelve a entrar aquí
      if (n === pedido.current && !clinicaDelToken(s.session?.access_token)) poner('sin_clinica', null)
    })()
  // El token cambia cada hora: la clínica se vuelve a leer solo si cambia el usuario o su clínica
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!token, id, leer, poner])

  const abrirPlanes = useCallback((m: MotivoPlanes = {}) => { setBloqueo(false); setPlanes(m) }, [])
  const abrirBloqueo = useCallback(() => setBloqueo(true), [])
  useEffect(() => {
    const oir = (e: Event) => {
      const b = (e as CustomEvent<Bloqueo>).detail
      if (b.tipo === 'suscripcion') { setBloqueo(true); if (id) leer(id) }
      else abrirPlanes({ recurso: b.recurso, texto: textoBloqueo(b) })
    }
    window.addEventListener(EVENTO_BLOQUEO, oir)
    return () => window.removeEventListener(EVENTO_BLOQUEO, oir)
  }, [abrirPlanes, leer, id])

  const valor = useMemo<Valor>(() => ({
    estado, clinica, esAdmin, bloqueada: !!clinica && !puedeEscribir(clinica, ahora),
    refrescar: () => (id ? leer(id) : Promise.resolve(null)), abrirPlanes, abrirBloqueo,
  }), [estado, clinica, esAdmin, ahora, id, leer, abrirPlanes, abrirBloqueo])

  return (
    <Contexto.Provider value={valor}>
      {children}
      {clinica && planes && <ModalPlanes motivo={planes} clinica={clinica} esAdmin={esAdmin} onClose={() => setPlanes(null)} />}
      {clinica && bloqueo && <ModalBloqueo clinica={clinica} esAdmin={esAdmin} onPlanes={() => abrirPlanes()} onClose={() => setBloqueo(false)} />}
    </Contexto.Provider>
  )
}
