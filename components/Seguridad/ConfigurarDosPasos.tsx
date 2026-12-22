'use client'
// Configura la verificación en dos pasos: muestra el código QR y confirma el primer código de la app del teléfono.
import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import CampoCodigo from './CampoCodigo'
import { mensajeDosPasos } from './mensajes'

type Props = {
  onListo: () => void
  onCancelar?: () => void
  // Supabase no permite configurarla (apagada en el proyecto): quien llama decide qué hacer
  onNoDisponible?: () => void
}

export default function ConfigurarDosPasos({ onListo, onCancelar, onNoDisponible }: Props) {
  const [factor, setFactor] = useState<{ id: string; qr: string; clave: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [verificando, setVerificando] = useState(false)
  const [error, setError] = useState('')
  const [intento, setIntento] = useState(0)
  const iniciado = useRef(-1)

  useEffect(() => {
    if (iniciado.current === intento) return // en desarrollo React ejecuta el efecto dos veces
    iniciado.current = intento
    ;(async () => {
      setError('')
      // Restos de una configuración que se dejó a medias
      const { data: previos } = await supabase.auth.mfa.listFactors()
      for (const f of previos?.all || []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `AureoDent ${new Date().toISOString().slice(0, 16)}`, issuer: 'AureoDent' })
      if (error) {
        console.error('Dos pasos:', error)
        if (error.code === 'mfa_totp_enroll_not_enabled' && onNoDisponible) return onNoDisponible()
        return setError(mensajeDosPasos(error))
      }
      setFactor({ id: data.id, qr: data.totp.qr_code, clave: data.totp.secret })
    })()
  }, [intento]) // eslint-disable-line react-hooks/exhaustive-deps

  const confirmar = async (valor = codigo) => {
    if (!factor || verificando || valor.length !== 6) return
    setVerificando(true)
    setError('')
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: valor })
    setVerificando(false)
    if (error) { setCodigo(''); return setError(mensajeDosPasos(error)) }
    onListo()
  }

  if (!factor) return (
    <div className="py-10 flex flex-col items-center gap-4 text-center">
      {error ? (
        <>
          <p role="alert" className="text-sm font-medium text-red-700">{error}</p>
          <button type="button" onClick={() => setIntento(n => n + 1)} className="px-5 py-2.5 rounded-xl bg-[#071B39] text-white text-sm font-bold hover:bg-[#0B2448]">Intentar de nuevo</button>
        </>
      ) : <Loader2 className="animate-spin text-[#0596AF]" size={32} aria-label="Preparando el código" />}
    </div>
  )

  return (
    <div className="space-y-5 text-left">
      <ol className="space-y-3 text-sm text-slate-600">
        <li><b className="text-[#071B39]">1.</b> Instala en tu teléfono <b className="text-[#071B39]">Google Authenticator</b> o <b className="text-[#071B39]">Microsoft Authenticator</b> (son gratis).</li>
        <li><b className="text-[#071B39]">2.</b> En esa app toca <b className="text-[#071B39]">+</b> y escanea este código:</li>
      </ol>
      <div className="flex flex-col items-center gap-3">
        <div className="bg-white p-3 rounded-2xl border border-slate-200">
          <img src={factor.qr} alt="Código QR para la app del teléfono" width={176} height={176} className="w-44 h-44" />
        </div>
        <details className="text-xs text-slate-500 text-center max-w-full">
          <summary className="cursor-pointer font-semibold text-[#047C91]">¿No puedes escanear?</summary>
          <p className="mt-2">Escribe esta clave en la app del teléfono:</p>
          <p className="mt-1 font-mono text-[13px] font-bold text-[#071B39] break-all select-all">{factor.clave}</p>
        </details>
      </div>
      <form onSubmit={e => { e.preventDefault(); confirmar() }} className="space-y-4">
        <label className="block text-sm text-slate-600" htmlFor="codigo-dos-pasos"><b className="text-[#071B39]">3.</b> Escribe el código de 6 números que aparece en el teléfono:</label>
        <CampoCodigo valor={codigo} onChange={v => { setCodigo(v); setError(''); if (v.length === 6) confirmar(v) }} disabled={verificando} />
        {error && <p role="alert" className="text-sm font-medium text-red-700 text-center">{error}</p>}
        <div className="flex gap-3">
          {onCancelar && <button type="button" onClick={onCancelar} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-bold hover:bg-slate-200">Cancelar</button>}
          <button type="submit" disabled={verificando || codigo.length !== 6} className="flex-[2] py-3 rounded-xl bg-[#FCB62C] text-[#071B39] text-sm font-extrabold hover:bg-[#F2A817] disabled:opacity-50 flex items-center justify-center gap-2">
            {verificando && <Loader2 className="animate-spin" size={16} />} Activar
          </button>
        </div>
      </form>
    </div>
  )
}
