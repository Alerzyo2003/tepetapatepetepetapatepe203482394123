'use client'
import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { correoDeIngreso } from '@/lib/saas/roles'
import { User, UserCircle, Lock, Eye, EyeOff, ShieldCheck, CalendarDays, Users, BarChart3, ArrowRight, Loader2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  // Estado puramente visual
  const [showPassword, setShowPassword] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cargando) return

    setCargando(true)
    setError('')

    try {
      const email = correoDeIngreso(username)
      if (!email) {
        setError('Ingrese un nombre de usuario válido')
        setCargando(false)
        return
      }

      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password
      })

      if (authError) {
        setError('Credenciales inválidas o cuenta inexistente')
        setCargando(false)
        return
      }

      if (data?.session) {
        window.location.replace('/agenda')
      }
    } catch (err) {
      setError('Error de comunicación con el servidor')
      setCargando(false)
    }
  }

  return (
    <main className="relative min-h-screen lg:h-screen lg:overflow-hidden w-full flex bg-gradient-to-br from-[#F7F9FC] via-[#F1F5FA] to-[#E8EEF6]">

      {/* ── PANEL IZQUIERDO: marca AureoDent sobre fondo azul con curva ── */}
      <div className="hidden lg:block relative lg:w-[50%] xl:w-[48%] h-screen shrink-0 text-white">
        {/* Fondo con borde curvo */}
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="lg-fondo" x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0" stopColor="#0B2448" />
              <stop offset="0.6" stopColor="#071B39" />
              <stop offset="1" stopColor="#06172F" />
            </linearGradient>
            <linearGradient id="lg-borde" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1F63B8" />
              <stop offset="0.5" stopColor="#164C93" />
              <stop offset="1" stopColor="#0E3768" />
            </linearGradient>
            <linearGradient id="lg-ola" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#1A5BB0" />
              <stop offset="1" stopColor="#0F3E7C" />
            </linearGradient>
          </defs>
          <path d="M0 0 H100 C88 16 83 32 86 50 C89 68 86 84 93 100 H0 Z" fill="url(#lg-borde)" />
          <path d="M0 0 H92 C80 16 75 32 78 50 C81 68 78 84 85 100 H0 Z" fill="url(#lg-fondo)" />
          <path d="M0 77 C22 73 44 78 62 90 C68 94 72 97 76 100 H0 Z" fill="url(#lg-ola)" opacity="0.55" />
          <path d="M0 84 C24 80 46 86 64 97 L66 100 H0 Z" fill="#071B39" opacity="0.35" />
        </svg>
        <div className="pointer-events-none absolute top-[-12%] left-[10%] w-[60%] aspect-square rounded-full bg-[#0596AF]/10 blur-3xl" />

        {/* Franja de colores */}
        <div className="absolute top-8 left-10 xl:left-12 z-10 flex gap-1.5" aria-hidden="true">
          <span className="h-1 w-12 xl:w-14 rounded-full bg-[#19B5C9]" />
          <span className="h-1 w-12 xl:w-14 rounded-full bg-[#FCB62C]" />
          <span className="h-1 w-12 xl:w-14 rounded-full bg-[#66932D]" />
          <span className="h-1 w-12 xl:w-14 rounded-full bg-[#E0476F]" />
        </div>

        {/* Marca centrada */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
          className="relative z-10 h-full flex flex-col items-center justify-center pr-[16%] pl-6"
        >
          <img
            src="/marca/aureodent-simbolo-claro.png"
            alt="AureoDent"
            className="h-auto drop-shadow-[0_8px_24px_rgba(25,120,220,0.35)]"
            style={{ width: 'clamp(84px, 17vh, 150px)' }}
          />
          <p className="mt-[2.5vh] font-light tracking-[0.34em] pl-[0.34em] whitespace-nowrap" style={{ fontSize: 'clamp(26px, 5vh, 46px)' }}>
            <span className="text-white">AUREO</span><span className="text-[#BFD8F5]">DENT</span>
          </p>
          <div className="mt-[1.6vh] flex items-center gap-3 text-white/90">
            <span className="h-px w-10 xl:w-14 bg-white/70" />
            <span className="font-medium tracking-[0.2em] text-[11px] xl:text-[13px] whitespace-nowrap">GESTIÓN DENTAL INTELIGENTE</span>
            <span className="h-px w-10 xl:w-14 bg-white/70" />
          </div>

          <div className="mt-[5vh] flex items-center gap-4 xl:gap-5">
            <Mosaico titulo="Agenda"><CalendarDays className="text-[#19B5C9]" strokeWidth={1.9} /></Mosaico>
            <Mosaico titulo="Pacientes"><Users className="text-white" strokeWidth={1.9} /></Mosaico>
            <Mosaico titulo="Tratamientos"><Diente /></Mosaico>
            <Mosaico titulo="Reportes"><BarChart3 className="text-white" strokeWidth={2.4} /></Mosaico>
          </div>
        </motion.div>
      </div>

      {/* ── PANEL DERECHO: formulario ── */}
      <div className="flex-1 min-h-screen lg:min-h-0 lg:h-screen flex items-center justify-center p-5 sm:p-8 lg:-ml-[3%]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="relative z-10 w-full max-w-[540px] bg-white rounded-[28px] shadow-[0_24px_70px_-18px_rgba(7,27,57,0.22)] ring-1 ring-[#E3E8EF] overflow-hidden px-6 py-7 sm:px-10 sm:py-9 [@media(max-height:700px)]:py-6"
        >
          {/* Esquina decorativa */}
          <svg className="pointer-events-none absolute top-0 right-0 w-20 h-20 sm:w-28 sm:h-28" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="esquina" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0596AF" /><stop offset="1" stopColor="#047C91" /></linearGradient></defs>
            <path d="M22 0 H100 V78 C96 36 70 6 22 0 Z" fill="url(#esquina)" />
          </svg>

          {/* Logo en celular */}
          <div className="lg:hidden mb-6 flex justify-center">
            <MarcaAureodent />
          </div>

          <h2 className="relative text-[26px] sm:text-[34px] leading-tight font-extrabold tracking-tight text-[#071B39] pr-10 sm:pr-12 sm:whitespace-nowrap">
            Bienvenido a <span className="text-[#0596AF]">Aureodent</span>
          </h2>
          <p className="mt-1 text-base sm:text-[17px] font-medium text-slate-500">Gestión Dental Inteligente</p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4 text-left">
            {/* Campo: Usuario */}
            <div className="space-y-2">
              <label htmlFor="username" className="flex items-center gap-2 text-sm font-bold text-[#071B39]">
                <User size={18} strokeWidth={2.25} /> Usuario o correo
              </label>
              <div className="relative">
                <UserCircle size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  placeholder="ej: dr.vargas"
                  className="w-full pl-12 pr-4 py-3 rounded-xl bg-white border border-[#D8DFE8] text-[15px] text-slate-800 placeholder:text-slate-400 font-medium outline-none transition focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Campo: Contraseña */}
            <div className="space-y-2">
              <label htmlFor="password" className="flex items-center gap-2 text-sm font-bold text-[#071B39]">
                <Lock size={18} strokeWidth={2.25} /> Contraseña
              </label>
              <div className="relative">
                <Lock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full pl-12 pr-12 py-3 rounded-xl bg-white border border-[#D8DFE8] text-[15px] text-slate-800 placeholder:text-slate-400 font-medium outline-none transition focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-[#071B39] hover:bg-slate-100 transition"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="text-sm font-medium px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700"
                  role="alert"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="submit"
              disabled={cargando}
              className="w-full py-3.5 rounded-xl font-extrabold text-lg bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] active:scale-[0.99] shadow-lg shadow-[#FCB62C]/30 flex justify-center items-center gap-2 transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {cargando ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  <span>Verificando…</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight size={22} strokeWidth={2.5} />
                </>
              )}
            </button>
          </form>

          {process.env.NEXT_PUBLIC_REGISTRO_ABIERTO === '1' && (
            <p className="mt-5 text-center text-sm text-slate-600">¿Tu clínica aún no usa AureoDent? <Link href="/register" className="font-bold text-[#047C91] hover:underline">Pruébalo 14 días gratis</Link></p>
          )}
          <p className="mt-5 flex items-center justify-center gap-2 text-[13px] text-slate-500">
            <ShieldCheck size={18} className="text-[#0596AF]" /> Conexión segura · Solo personal autorizado
          </p>
        </motion.div>
      </div>
    </main>
  )
}

function MarcaAureodent() {
  return (
    <div className="flex flex-col items-center text-center">
      <img src="/marca/aureodent-simbolo.png" alt="AureoDent" className="w-14 h-auto" />
      <p className="mt-2 font-light tracking-[0.42em] pl-[0.42em] text-lg">
        <span className="text-[#071B39]">AUREO</span>
        <span className="text-[#4A7FB8]">DENT</span>
      </p>
      <div className="mt-2 flex items-center gap-3 text-slate-500">
        <span className="h-px w-8 bg-slate-300" />
        <span className="font-semibold tracking-[0.18em] text-[9px]">GESTIÓN DENTAL INTELIGENTE</span>
        <span className="h-px w-8 bg-slate-300" />
      </div>
    </div>
  )
}

function Mosaico({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div
      title={titulo}
      aria-label={titulo}
      className="rounded-2xl bg-white/[0.06] ring-1 ring-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_24px_-10px_rgba(0,0,0,0.5)] flex items-center justify-center [&_svg]:w-[46%] [&_svg]:h-[46%]"
      style={{ width: 'clamp(52px, 8.5vh, 76px)', height: 'clamp(52px, 8.5vh, 76px)' }}
    >
      {children}
    </div>
  )
}

function Diente() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.5 3.5c-2.4 0-4 1.9-4 4.4 0 2.1.9 3.4 1.6 5 .7 1.6.8 3.3 1.2 5.1.3 1.4.8 2.5 1.9 2.5 1.3 0 1.6-1.6 1.9-3.2.3-1.5.7-2.8 1.9-2.8s1.6 1.3 1.9 2.8c.3 1.6.6 3.2 1.9 3.2 1.1 0 1.6-1.1 1.9-2.5.4-1.8.5-3.5 1.2-5.1.7-1.6 1.6-2.9 1.6-5 0-2.5-1.6-4.4-4-4.4-1.8 0-2.7 1-4.5 1s-2.7-1-4.5-1Z" />
    </svg>
  )
}
