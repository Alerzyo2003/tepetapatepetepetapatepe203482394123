'use client'
import type { Clinica } from '@/lib/saas/suscripcion'

export type Horario = NonNullable<Clinica['settings']['horario']>
const DIAS: [string, string][] = [['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes'], ['6', 'Sábado'], ['0', 'Domingo']]
export const HORARIO_INICIAL: Horario = { ...Object.fromEntries(['1', '2', '3', '4', '5'].map(d => [d, { abre: '09:00', cierra: '19:00' }])), '6': null, '0': null }

// null = todo bien
export function problemaHorario(h: Horario): string | null {
  const abiertos = DIAS.filter(([d]) => h[d])
  if (!abiertos.length) return 'Marca al menos un día de atención.'
  const malo = abiertos.find(([d]) => !h[d]!.abre || !h[d]!.cierra || h[d]!.abre >= h[d]!.cierra)
  return malo ? `Revisa las horas del ${malo[1].toLowerCase()}: la de cierre debe ser después de la de apertura.` : null
}

export default function HorarioSemanal({ valor, onChange }: { valor: Horario; onChange: (h: Horario) => void }) {
  const hora = (d: string, k: 'abre' | 'cierra', nombre: string) => (
    <input type="time" step={900} aria-label={`${nombre}: ${k}`} value={valor[d]![k]} onChange={e => onChange({ ...valor, [d]: { ...valor[d]!, [k]: e.target.value } })}
      className="w-[8.25rem] rounded-lg border border-[#D8DFE8] bg-white px-2.5 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#0596AF] focus:ring-4 focus:ring-[#0596AF]/15" />
  )
  return (
    <ul className="divide-y divide-[#E3E8EF]">
      {DIAS.map(([d, nombre]) => (
        <li key={d} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2">
          <label className="flex w-32 cursor-pointer items-center gap-3 font-semibold text-slate-700">
            <input type="checkbox" checked={!!valor[d]} onChange={e => onChange({ ...valor, [d]: e.target.checked ? { abre: '09:00', cierra: d === '6' ? '14:00' : '19:00' } : null })} className="h-5 w-5 accent-[#0596AF]" />
            {nombre}
          </label>
          {valor[d] ? <div className="flex items-center gap-2">{hora(d, 'abre', nombre)}<span className="text-sm text-slate-400">a</span>{hora(d, 'cierra', nombre)}</div> : <span className="text-sm text-slate-400">Cerrado</span>}
        </li>
      ))}
    </ul>
  )
}
