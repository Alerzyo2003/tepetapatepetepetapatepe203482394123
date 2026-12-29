'use client'
// Pagos hechos cuando se usaba Dentalink. Solo se muestran: no cuentan para saldos, deudas, cajas ni liquidaciones.
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, History } from 'lucide-react'
import { supabase } from '@/lib/supabase'

type Fila = { numero: number; fecha: string; monto: number; medio: string; boleta: string | null; referencia: string | null; banco: string | null; recibido_por: string | null; abono_libre: number; detalle: { prestacion: string; doctor: string; monto: number }[] }
const plata = (n: number) => `$${Number(n).toLocaleString('es-CL')}`
const dia = (f: string) => f.split('-').reverse().join('-')
const diaChile = (f: string) => new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })

// Algunos pagos de Dentalink ya se habían pasado a mano a AureoDent: esos se ven arriba y aquí no se repiten
const yaEstaArriba = (f: Fila, pagos: any[]) => pagos.some(p => {
  const n = String(p.nota || '').match(/pago N[°ºo]\s*(\d+)/i)
  if (n && /dentalink/i.test(p.nota)) return Number(n[1]) === f.numero
  return !!p.numero_boleta && [f.boleta, f.referencia].includes(p.numero_boleta) && diaChile(p.fecha_pago) === f.fecha
})

export default function HistorialDentalink({ pacienteId, pagos }: { pacienteId: string; pagos: any[] }) {
  const [filas, setFilas] = useState<Fila[]>([]), [abierto, setAbierto] = useState(false), [fallo, setFallo] = useState(false), [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    let vivo = true
    supabase.from('pagos_dentalink').select('numero, fecha, monto, medio, boleta, referencia, banco, recibido_por, abono_libre, detalle').eq('paciente_id', pacienteId).order('fecha', { ascending: false }).order('numero', { ascending: false })
      .then(({ data, error }) => { if (vivo) { setFallo(!!error); setFilas((data || []) as Fila[]) } })
    return () => { vivo = false }
  }, [pacienteId, vuelta])
  const { ver, repetidos, total } = useMemo(() => { const ver = filas.filter(f => !yaEstaArriba(f, pagos)); return { ver, repetidos: filas.length - ver.length, total: ver.reduce((s, f) => s + Number(f.monto), 0) } }, [filas, pagos])

  if (fallo) return <p className="mt-3 text-sm text-slate-600">No se pudieron cargar los pagos de Dentalink. <button onClick={() => setVuelta(v => v + 1)} className="font-semibold text-[#047C91] underline">Reintentar</button></p>
  if (!filas.length) return null
  return (
    <section className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
      <button onClick={() => setAbierto(a => !a)} aria-expanded={abierto} className="flex min-h-11 w-full items-center gap-2 text-left">
        <History size={16} className="shrink-0 text-[#0596AF]" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">Pagos en Dentalink</span><span className="block text-xs text-slate-600">{ver.length} {ver.length === 1 ? 'pago' : 'pagos'} · {plata(total)}</span></span>
        <ChevronDown size={18} className={`shrink-0 text-slate-500 transition-transform ${abierto ? 'rotate-180' : ''}`} />
      </button>
      {abierto && <>
        <p className="mt-2 text-xs text-slate-600">Solo para consultar. No cambian el saldo a favor, la deuda, las cajas ni las liquidaciones.{repetidos > 0 && ` ${repetidos === 1 ? 'Otro pago ya aparece' : `Otros ${repetidos} pagos ya aparecen`} en el historial de arriba.`}</p>
        <ul className="mt-2 divide-y divide-slate-100">{ver.map(f => <li key={f.numero} className="py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="text-sm font-semibold text-slate-800">{dia(f.fecha)} · {f.medio}</p>
              <p className="text-xs text-slate-600">Pago N° {f.numero}{f.boleta && ` · Boleta ${f.boleta}`}{f.referencia && f.referencia !== f.boleta && ` · Ref. ${f.referencia}`}{f.banco && ` · ${f.banco}`}{f.recibido_por && ` · Recibió ${f.recibido_por}`}</p></div>
            <p className="shrink-0 text-sm font-bold text-slate-800">{plata(f.monto)}</p>
          </div>
          <ul className="mt-1.5 space-y-1 border-l-2 border-slate-100 pl-3">
            {f.detalle.map((d, i) => <li key={i} className="flex justify-between gap-3 text-xs text-slate-600"><span className="min-w-0 break-words">{d.prestacion}{d.doctor && <span className="text-slate-500"> · {d.doctor}</span>}</span><span className="shrink-0 font-semibold">{plata(d.monto)}</span></li>)}
            {Number(f.abono_libre) > 0 && <li className="flex justify-between gap-3 text-xs text-slate-600"><span>Abono libre</span><span className="shrink-0 font-semibold">{plata(f.abono_libre)}</span></li>}
          </ul>
        </li>)}</ul>
      </>}
    </section>
  )
}
