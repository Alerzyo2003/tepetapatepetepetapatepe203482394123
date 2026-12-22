'use client'
// Casilla para el código de 6 números de la app del teléfono
export default function CampoCodigo({ valor, onChange, disabled }: { valor: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <input
      id="codigo-dos-pasos"
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      maxLength={6}
      placeholder="000000"
      value={valor}
      disabled={disabled}
      onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      className="w-full py-3.5 rounded-xl bg-white border border-[#D8DFE8] text-center text-2xl font-bold tracking-[0.4em] pl-[0.4em] tabular-nums text-[#071B39] placeholder:text-slate-300 outline-none transition focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15 disabled:opacity-60"
    />
  )
}
