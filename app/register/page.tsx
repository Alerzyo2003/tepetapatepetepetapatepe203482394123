'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Check, Loader2 } from 'lucide-react'
import { DIAS_PRUEBA } from '@/config/plans'
import { BOTON, CAMPO, Campo } from '@/components/Saas/campos'
import { supabase } from '@/lib/supabase'

const VACIO = { nombre: '', email: '', password: '', clinica: '', tax_id: '', telefono: '', sitio_web: '' }

export default function RegistroPage() {
  const [f, setF] = useState(VACIO)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const campo = (k: keyof typeof VACIO) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setError('') }, className: CAMPO })

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cargando) return
    setCargando(true)
    setError('')
    try {
      const r = await fetch('/api/registro', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setError(d.error || 'No se pudo crear la cuenta. Intenta de nuevo.'); return setCargando(false) }
      const { error: errEntrar } = await supabase.auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password })
      window.location.replace(errEntrar ? '/login' : '/bienvenida')
    } catch {
      setError('No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.')
      setCargando(false)
    }
  }

  return (
    <main className="flex h-full min-h-screen w-full overflow-y-auto bg-gradient-to-br from-[#F7F9FC] via-[#F1F5FA] to-[#E8EEF6] p-4 sm:p-8">
      <section className="m-auto w-full max-w-[600px] rounded-[28px] bg-white px-6 py-8 shadow-[0_24px_70px_-18px_rgba(7,27,57,0.22)] ring-1 ring-[#E3E8EF] sm:px-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/aureodent-simbolo.png" alt="AureoDent" className="h-11 w-auto" />
        <h1 className="mt-5 text-[26px] font-extrabold leading-tight tracking-tight text-[#071B39] sm:text-[32px]">Prueba AureoDent gratis por {DIAS_PRUEBA} días</h1>
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-slate-500">
          {['Sin tarjeta', 'Todo el Plan Profesional', 'Cancela cuando quieras'].map(t => <span key={t} className="flex items-center gap-1.5"><Check size={16} className="text-[#66932D]" />{t}</span>)}
        </p>

        <form onSubmit={registrar} className="mt-7 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Campo etiqueta="Tu nombre"><input required autoComplete="name" maxLength={120} {...campo('nombre')} /></Campo>
            <Campo etiqueta="Correo"><input required type="email" autoComplete="email" maxLength={160} {...campo('email')} /></Campo>
            <Campo etiqueta="Nombre de la clínica"><input required autoComplete="organization" maxLength={120} {...campo('clinica')} /></Campo>
            <Campo etiqueta="RUT o identificación"><input required maxLength={40} placeholder="76.123.456-7" {...campo('tax_id')} /></Campo>
            <Campo etiqueta="Teléfono" opcional><input type="tel" autoComplete="tel" maxLength={40} {...campo('telefono')} /></Campo>
            <Campo etiqueta="Contraseña" ayuda="Mínimo 8 caracteres."><input required type="password" autoComplete="new-password" minLength={8} maxLength={72} {...campo('password')} /></Campo>
          </div>
          <div className="absolute -left-[9999px]" aria-hidden="true"><label>No llenar<input tabIndex={-1} autoComplete="off" value={f.sitio_web} onChange={e => setF({ ...f, sitio_web: e.target.value })} /></label></div>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
          <button type="submit" disabled={cargando} className={`${BOTON} w-full`}>{cargando && <Loader2 size={18} className="animate-spin" />}{cargando ? 'Creando tu clínica…' : 'Crear mi clínica'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-slate-600">¿Ya tienes cuenta? <Link href="/login" className="font-bold text-[#047C91] hover:underline">Inicia sesión</Link></p>
      </section>
    </main>
  )
}
