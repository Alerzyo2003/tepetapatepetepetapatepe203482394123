// Piezas de formulario compartidas por la configuración inicial, los datos de la clínica y el registro
export const CAMPO = 'w-full rounded-xl border border-[#D8DFE8] bg-white px-4 py-3 text-[15px] font-medium text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15 disabled:bg-slate-50 disabled:text-slate-500'
export const BOTON = 'flex h-12 items-center justify-center gap-2 rounded-xl bg-[#FCB62C] px-6 font-extrabold text-[#071B39] transition-colors hover:bg-[#F2A817] disabled:cursor-not-allowed disabled:opacity-60'
export const BOTON_SUAVE = 'flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-[#071B39] disabled:opacity-60'

export function Campo({ etiqueta, ayuda, opcional, children }: { etiqueta: string; ayuda?: string; opcional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block text-left">
      <span className="mb-1.5 block text-sm font-bold text-[#071B39]">{etiqueta}{opcional && <span className="ml-1.5 font-medium text-slate-400">(opcional)</span>}</span>
      {children}
      {ayuda && <span className="mt-1.5 block text-xs text-slate-500">{ayuda}</span>}
    </label>
  )
}
