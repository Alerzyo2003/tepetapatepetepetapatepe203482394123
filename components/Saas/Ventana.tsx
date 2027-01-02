'use client'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

// Ventana base de los avisos del plan: cierra con Escape o tocando afuera, y deja el foco adentro al abrirse
export default function Ventana({ titulo, ancho = 'max-w-md', onClose, children }: { titulo: string; ancho?: string; onClose: () => void; children: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null), cerrar = useRef(onClose)
  useEffect(() => { cerrar.current = onClose })
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    caja.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar.current() }
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('keydown', tecla); antes?.focus?.() }
  }, [])
  return createPortal(
    <div className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-[#071B39]/60 p-4 backdrop-blur-sm print:hidden" onClick={onClose}>
      <div ref={caja} tabIndex={-1} role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}
        className={`relative w-full ${ancho} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white p-6 text-slate-800 shadow-2xl outline-none sm:p-8`}>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="absolute right-4 top-4 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
        {children}
      </div>
    </div>,
    document.body,
  )
}
