'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { User, UserCircle, Lock, Eye, EyeOff, ShieldCheck, CalendarDays, Users, BarChart3, ArrowRight, Loader2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  // Estado puramente visual
  const [showPassword, setShowPassword] = useState(false)

  // Ruta del logo en Supabase
  const LOGO_URL = "/logo.png";

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cargando) return

    setCargando(true)
    setError('')

    try {
      const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9.]/g, "");

      if (!cleanUsername) {
        setError('Ingrese un nombre de usuario válido')
        setCargando(false)
        return
      }

      const virtualEmail = `${cleanUsername}@dentapro.com`;

      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: virtualEmail,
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
    <main className="min-h-screen w-full flex flex-col lg:flex-row bg-[#F4F6F9]">

      {/* ── PANEL IZQUIERDO: marca AureoDent ── */}
      <div className="hidden lg:flex lg:w-[42%] xl:w-[40%] lg:h-screen lg:sticky lg:top-0 relative flex-col justify-center overflow-hidden bg-gradient-to-b from-[#0A1F3F] to-[#071B39] px-10 xl:px-14 py-8 text-white">
        <div className="pointer-events-none absolute -top-40 -right-32 w-[30rem] h-[30rem] rounded-full bg-[#0596AF]/15 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="relative z-10 w-fit max-w-full"
        >
          <MarcaAureodent tema="oscuro" />
          <div className="mt-4 grid grid-cols-4 gap-1.5 w-full">
            <span className="h-1 rounded-full bg-[#0596AF]" />
            <span className="h-1 rounded-full bg-[#FCB62C]" />
            <span className="h-1 rounded-full bg-[#66932D]" />
            <span className="h-1 rounded-full bg-[#B01B48]" />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.15 }}
          className="relative z-10 mt-8 max-w-md"
        >
          <h1 className="text-4xl xl:text-[44px] font-extrabold leading-[1.05] tracking-tight">
            Agenda <span className="text-[#19B5C9]">Clínica</span>
          </h1>
          <p className="mt-3 text-[15px] text-white/80 leading-snug">
            Gestiona tus citas, pacientes y atenciones de la clínica en un solo lugar.
          </p>

          <div className="mt-6 space-y-2.5">
            <Feature icon={<CalendarDays size={19} />} title="Agenda al día" desc="Citas, confirmaciones y llegadas en tiempo real." />
            <Feature icon={<Users size={19} />} title="Pacientes" desc="Fichas clínicas y seguimiento de tratamientos." />
            <Feature icon={<BarChart3 size={19} />} title="Reportes" desc="Control y gestión de la clínica." />
          </div>
        </motion.div>

        <p className="absolute z-10 bottom-5 left-10 xl:left-14 text-[11px] text-white/40">
          © {new Date().getFullYear()} AureoDent · Clínica Odontológica Dignidad
        </p>
      </div>

      {/* ── PANEL DERECHO: formulario ── */}
      <div className="flex-1 min-h-screen flex items-center justify-center p-5 sm:p-8 bg-gradient-to-br from-[#F7F9FC] to-[#EEF2F7]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="relative w-full max-w-[540px] bg-white rounded-[28px] shadow-[0_20px_60px_-15px_rgba(7,27,57,0.18)] ring-1 ring-[#E3E8EF] overflow-hidden px-6 py-7 sm:px-10 sm:py-9"
        >
          {/* Esquina decorativa */}
          <svg className="pointer-events-none absolute top-0 right-0 w-20 h-20 sm:w-28 sm:h-28" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="esquina" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0596AF" /><stop offset="1" stopColor="#047C91" /></linearGradient></defs>
            <path d="M22 0 H100 V78 C96 36 70 6 22 0 Z" fill="url(#esquina)" />
          </svg>

          {/* Logo en celular */}
          <div className="lg:hidden mb-6 flex justify-center">
            <MarcaAureodent tema="claro" />
          </div>

          <h2 className="relative text-[26px] sm:text-[32px] leading-tight font-extrabold tracking-tight text-[#071B39] pr-10 sm:pr-12 sm:whitespace-nowrap">
            Bienvenido a <span className="text-[#0596AF]">Aureodent</span>
          </h2>
          <p className="mt-1.5 text-[15px] text-slate-500">Ingresa con tu usuario para continuar.</p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4 text-left">
            {/* Campo: Usuario */}
            <div className="space-y-2">
              <label htmlFor="username" className="flex items-center gap-2 text-sm font-bold text-[#071B39]">
                <User size={18} strokeWidth={2.25} /> Usuario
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
              className="w-full py-3.5 rounded-xl font-extrabold text-base bg-[#FCB62C] hover:bg-[#F2A817] text-[#071B39] active:scale-[0.99] shadow-lg shadow-[#FCB62C]/30 flex justify-center items-center gap-2 transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {cargando ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  <span>Verificando…</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight size={20} strokeWidth={2.5} />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 flex items-center justify-center gap-2 text-[13px] text-slate-500">
            <ShieldCheck size={18} /> Conexión segura · Solo personal autorizado
          </p>
        </motion.div>
      </div>
    </main>
  )
}

function MarcaAureodent({ tema }: { tema: 'oscuro' | 'claro' }) {
  const oscuro = tema === 'oscuro'
  return (
    <div className="flex flex-col items-center text-center">
      <img
        src={oscuro ? '/marca/aureodent-simbolo-claro.png' : '/marca/aureodent-simbolo.png'}
        alt="AureoDent"
        className={oscuro ? 'w-16 xl:w-[72px] h-auto' : 'w-14 h-auto'}
      />
      <p className={`mt-2 font-light tracking-[0.42em] pl-[0.42em] ${oscuro ? 'text-2xl xl:text-[26px]' : 'text-lg'}`}>
        <span className={oscuro ? 'text-white' : 'text-[#071B39]'}>AUREO</span>
        <span className={oscuro ? 'text-[#5AA9EC]' : 'text-[#4A7FB8]'}>DENT</span>
      </p>
      <div className={`mt-2 flex items-center gap-3 ${oscuro ? 'text-white/85' : 'text-slate-500'}`}>
        <span className={`h-px w-8 ${oscuro ? 'bg-white/60' : 'bg-slate-300'}`} />
        <span className={`font-semibold tracking-[0.18em] ${oscuro ? 'text-[10px]' : 'text-[9px]'}`}>GESTIÓN DENTAL INTELIGENTE</span>
        <span className={`h-px w-8 ${oscuro ? 'bg-white/60' : 'bg-slate-300'}`} />
      </div>
    </div>
  )
}

function Feature({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-2xl bg-white/[0.05] ring-1 ring-white/10 p-2.5">
      <div className="w-11 h-11 shrink-0 rounded-xl bg-gradient-to-br from-[#0596AF] to-[#046E80] text-white flex items-center justify-center shadow-lg shadow-black/20">
        {icon}
      </div>
      <div>
        <p className="text-sm font-bold">{title}</p>
        <p className="text-[13px] text-white/75">{desc}</p>
      </div>
    </div>
  )
}
