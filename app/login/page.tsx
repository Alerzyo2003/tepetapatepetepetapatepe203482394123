'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { UserCircle, Lock, Eye, EyeOff, ShieldCheck, CalendarCheck2, Wallet, ArrowRight, Loader2 } from 'lucide-react'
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

      {/* ── PANEL IZQUIERDO: marca ── */}
      <div className="hidden lg:flex lg:w-[46%] relative flex-col justify-between overflow-hidden bg-gradient-to-br from-[#142340] via-[#17345A] to-[#0E6E80] px-14 py-12 text-white">
        <div className="pointer-events-none absolute -top-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#1290A5]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 w-[26rem] h-[26rem] rounded-full bg-[#3FB7C9]/15 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="relative z-10 flex items-center gap-3"
        >
          <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center overflow-hidden shadow-lg shadow-black/10">
            <img src={LOGO_URL} alt="Logo Clínica Dignidad" className="w-[80%] h-[80%] object-contain" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">AureoDent</p>
            <p className="text-xs text-white/60">Clínica Dignidad</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.15 }}
          className="relative z-10 max-w-md"
        >
          <h1 className="text-4xl xl:text-5xl font-bold leading-[1.1] tracking-tight">
            Que sonreír sea <span className="text-[#8ED8E3]">costumbre</span>.
          </h1>
          <p className="mt-5 text-base text-white/70 leading-relaxed">
            Agenda, fichas, pagos y liquidaciones de la clínica en un solo lugar.
          </p>

          <div className="mt-10 space-y-3">
            <Feature icon={<CalendarCheck2 size={18} />} title="Agenda al día" desc="Citas, confirmaciones y llegadas en tiempo real" />
            <Feature icon={<Wallet size={18} />} title="Caja y pagos" desc="Cobros, abonos y liquidaciones ordenados" />
            <Feature icon={<ShieldCheck size={18} />} title="Información protegida" desc="Acceso solo para el equipo de la clínica" />
          </div>
        </motion.div>

        <p className="relative z-10 text-xs text-white/40">
          © {new Date().getFullYear()} AureoDent · Clínica Dignidad
        </p>
      </div>

      {/* ── PANEL DERECHO: formulario ── */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="w-full max-w-[400px]"
        >
          {/* Encabezado móvil */}
          <div className="flex lg:hidden items-center gap-3 mb-10">
            <div className="w-12 h-12 rounded-2xl bg-white border border-[#E3E8EF] flex items-center justify-center overflow-hidden shadow-sm">
              <img
                src={LOGO_URL}
                alt="Logo Clínica Dignidad"
                className="w-[80%] h-[80%] object-contain"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
              />
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight text-[#142340]">AureoDent</p>
              <p className="text-xs text-slate-500">Clínica Dignidad</p>
            </div>
          </div>

          <h2 className="text-3xl font-bold tracking-tight text-[#142340]">Bienvenido de nuevo</h2>
          <p className="mt-2 text-sm text-slate-500">Ingresa con tu usuario para continuar.</p>

          <form onSubmit={handleLogin} className="mt-8 space-y-5 text-left">
            {/* Campo: Usuario */}
            <div className="space-y-1.5">
              <label htmlFor="username" className="text-sm font-semibold text-slate-700">
                Usuario
              </label>
              <div className="relative">
                <UserCircle size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  placeholder="ej: dr.vargas"
                  className="w-full pl-11 pr-4 py-3.5 rounded-xl bg-white border border-[#D8DFE8] text-slate-800 placeholder:text-slate-400 font-medium outline-none transition focus:border-[#1290A5] focus:ring-4 focus:ring-[#1290A5]/15"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Campo: Contraseña */}
            <div className="space-y-1.5">
              <label htmlFor="password" className="text-sm font-semibold text-slate-700">
                Contraseña
              </label>
              <div className="relative">
                <Lock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full pl-11 pr-12 py-3.5 rounded-xl bg-white border border-[#D8DFE8] text-slate-800 placeholder:text-slate-400 font-medium outline-none transition focus:border-[#1290A5] focus:ring-4 focus:ring-[#1290A5]/15"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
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
              className="w-full py-3.5 rounded-xl font-semibold text-sm text-white bg-[#1290A5] hover:bg-[#0E7A8C] active:scale-[0.99] shadow-lg shadow-[#1290A5]/25 flex justify-center items-center gap-2 transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {cargando ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  <span>Verificando…</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          <p className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <ShieldCheck size={14} /> Conexión segura · Solo personal autorizado
          </p>
        </motion.div>
      </div>
    </main>
  )
}

function Feature({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-4 rounded-2xl bg-white/[0.06] ring-1 ring-white/10 p-4">
      <div className="w-10 h-10 shrink-0 rounded-xl bg-white/10 text-[#8ED8E3] flex items-center justify-center">
        {icon}
      </div>
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-white/60 mt-0.5">{desc}</p>
      </div>
    </div>
  )
}
