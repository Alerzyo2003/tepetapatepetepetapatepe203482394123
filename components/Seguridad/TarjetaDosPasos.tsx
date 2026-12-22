'use client'
// Tarjeta de Mi perfil para activar o quitar la verificación en dos pasos
import { useEffect, useState } from 'react'
import { Loader2, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import ConfigurarDosPasos from './ConfigurarDosPasos'
import { mensajeDosPasos } from './mensajes'

export default function TarjetaDosPasos({ obligatoria }: { obligatoria: boolean }) {
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined)
  const [configurando, setConfigurando] = useState(false)
  const [quitando, setQuitando] = useState(false)

  const cargar = async () => {
    const { data } = await supabase.auth.mfa.listFactors()
    setFactorId(data?.totp?.[0]?.id ?? null)
  }
  useEffect(() => { cargar() }, [])

  const quitar = async () => {
    if (!factorId) return
    const pregunta = obligatoria
      ? '¿Cambiar de teléfono? Tendrás que configurar el nuevo ahora mismo.'
      : '¿Quitar la verificación en dos pasos? Tu cuenta quedará protegida solo con la clave.'
    if (!window.confirm(pregunta)) return
    setQuitando(true)
    const { error } = await supabase.auth.mfa.unenroll({ factorId })
    if (error) { setQuitando(false); toast.error(mensajeDosPasos(error)); return }
    await supabase.auth.refreshSession()
    setQuitando(false)
    toast.success(obligatoria ? 'Configura ahora tu nuevo teléfono' : 'Verificación en dos pasos quitada')
    cargar()
  }

  return (
    <section className="bg-white p-5 md:p-6 rounded-3xl shadow-sm border border-slate-200/80 space-y-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-3 bg-[#0596AF]/10 text-[#047C91] rounded-2xl border border-[#0596AF]/20 shrink-0"><Smartphone size={20} strokeWidth={2.5} /></div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-800 tracking-tight leading-tight">Verificación en dos pasos</h2>
            <p className="text-xs text-slate-500 mt-1">{factorId ? 'Activada: al entrar se pide el código de tu teléfono.' : 'Además de tu clave, pide un código de tu teléfono al entrar.'}</p>
          </div>
        </div>
        {factorId === undefined ? <Loader2 className="animate-spin text-slate-400" size={18} /> : factorId ? (
          <button type="button" onClick={quitar} disabled={quitando} className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-bold hover:bg-slate-50 disabled:opacity-50 flex items-center gap-2">
            {quitando && <Loader2 className="animate-spin" size={14} />} {obligatoria ? 'Cambiar de teléfono' : 'Quitar'}
          </button>
        ) : !configurando && (
          <button type="button" onClick={() => setConfigurando(true)} className="px-5 py-2.5 rounded-xl bg-[#071B39] text-white text-sm font-bold hover:bg-[#0B2448]">Activar</button>
        )}
      </div>
      {configurando && !factorId && (
        <div className="max-w-md mx-auto pt-2">
          <ConfigurarDosPasos onCancelar={() => setConfigurando(false)} onListo={() => { setConfigurando(false); toast.success('Verificación en dos pasos activada'); cargar() }} />
        </div>
      )}
    </section>
  )
}
