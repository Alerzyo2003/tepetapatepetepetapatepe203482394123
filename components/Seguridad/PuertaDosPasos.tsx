'use client'
// Se muestra en vez de la app cuando falta el segundo paso:
// - quien ya lo configuró debe escribir el código de su teléfono;
// - administración debe configurarlo la primera vez.
// La base de datos aplica la misma regla (política exige_dos_pasos): sin el código no entrega datos.
import { useCallback, useEffect, useState } from 'react'
import { Loader2, LogOut, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import CampoCodigo from './CampoCodigo'
import ConfigurarDosPasos from './ConfigurarDosPasos'
import { mensajeDosPasos } from './mensajes'

const ROLES_OBLIGADOS = ['ADMIN']
export type EstadoDosPasos = 'listo' | 'codigo' | 'configurar'

export function useDosPasos(session: any, rol?: string | null) {
  const [nivel, setNivel] = useState<{ token: string; estado: 'verificado' | 'falta_codigo' | 'sin_configurar' } | null>(null)
  const [omitir, setOmitir] = useState(false)
  const token: string | undefined = session?.access_token

  useEffect(() => {
    if (!token) { setNivel(null); setOmitir(false); return }
    let vivo = true
    ;(async () => {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel() // se lee de la sesión, sin llamar al servidor
      if (!vivo) return
      if (data?.currentLevel === 'aal2') return setNivel({ token, estado: 'verificado' })
      if (data?.nextLevel === 'aal2') return setNivel({ token, estado: 'falta_codigo' })
      // Si la configuró en otro equipo, esta sesión todavía no lo sabe: se le pregunta a la base de datos
      const { data: verificada, error } = await supabase.rpc('sesion_verificada')
      if (vivo) setNivel({ token, estado: !error && verificada === false ? 'falta_codigo' : 'sin_configurar' })
    })()
    return () => { vivo = false }
  }, [token])

  const estado: EstadoDosPasos =
    nivel?.estado === 'falta_codigo' ? 'codigo'
      : nivel?.estado === 'sin_configurar' && !omitir && ROLES_OBLIGADOS.includes(rol || '') ? 'configurar'
        : 'listo'
  return { estado, noDisponible: useCallback(() => setOmitir(true), []) }
}

export default function PuertaDosPasos({ estado, onNoDisponible, onSalir }: { estado: 'codigo' | 'configurar'; onNoDisponible: () => void; onSalir: () => void }) {
  return (
    <div className="flex-1 h-full overflow-y-auto bg-gradient-to-br from-[#F7F9FC] via-[#F1F5FA] to-[#E8EEF6] flex p-4 sm:p-8">
      <section className="m-auto w-full max-w-[440px] bg-white rounded-[28px] shadow-[0_24px_70px_-18px_rgba(7,27,57,0.22)] ring-1 ring-[#E3E8EF] px-6 py-7 sm:px-8">
        <div className="w-12 h-12 rounded-2xl bg-[#0596AF]/10 text-[#047C91] flex items-center justify-center"><ShieldCheck size={24} /></div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[#071B39]">{estado === 'codigo' ? 'Escribe tu código' : 'Protege tu cuenta'}</h1>
        <p className="mt-1.5 mb-5 text-sm leading-relaxed text-slate-500">
          {estado === 'codigo'
            ? 'Abre la app de códigos de tu teléfono (Google o Microsoft Authenticator) y escribe los 6 números de AureoDent.'
            : 'Las cuentas de administración ven todos los datos de los pacientes. Por eso, además de la clave, piden un código de tu teléfono. Se configura una sola vez.'}
        </p>
        {estado === 'codigo'
          ? <PedirCodigo />
          : <ConfigurarDosPasos onListo={() => toast.success('Verificación en dos pasos activada')} onNoDisponible={onNoDisponible} />}
        <button type="button" onClick={onSalir} className="mt-6 mx-auto flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-[#071B39]"><LogOut size={16} /> Cerrar sesión</button>
      </section>
    </div>
  )
}

function PedirCodigo() {
  const [codigo, setCodigo] = useState('')
  const [verificando, setVerificando] = useState(false)
  const [error, setError] = useState('')

  const entrar = async (valor = codigo) => {
    if (verificando || valor.length !== 6) return
    setVerificando(true)
    setError('')
    const { data, error: errLista } = await supabase.auth.mfa.listFactors()
    const factor = data?.totp?.[0]
    const err = errLista || (factor ? (await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: valor })).error : null)
    if (!errLista && !factor) {
      // Administración se la quitó mientras esta pantalla estaba abierta
      await supabase.auth.refreshSession()
      return window.location.reload()
    }
    setVerificando(false)
    if (err) { setCodigo(''); setError(mensajeDosPasos(err)) }
  }

  return (
    <form onSubmit={e => { e.preventDefault(); entrar() }} className="space-y-4">
      <label htmlFor="codigo-dos-pasos" className="sr-only">Código de 6 números</label>
      <CampoCodigo valor={codigo} onChange={v => { setCodigo(v); setError(''); if (v.length === 6) entrar(v) }} disabled={verificando} />
      {error && <p role="alert" className="text-sm font-medium text-red-700 text-center">{error}</p>}
      <button type="submit" disabled={verificando || codigo.length !== 6} className="w-full py-3.5 rounded-xl bg-[#FCB62C] text-[#071B39] font-extrabold hover:bg-[#F2A817] disabled:opacity-50 flex items-center justify-center gap-2">
        {verificando && <Loader2 className="animate-spin" size={18} />} Entrar
      </button>
      <p className="text-xs text-center text-slate-500">¿Perdiste el teléfono? Pide a otro administrador que te quite la verificación desde Mi perfil → Ver equipo.</p>
    </form>
  )
}
