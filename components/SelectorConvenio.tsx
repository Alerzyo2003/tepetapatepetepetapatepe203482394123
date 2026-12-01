'use client'
// Selector opcional de convenio para crear un paciente rápido (agenda / semana).
// Guarda el nombre del convenio en pacientes.prevision; vacío = "Sin convenio".
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

let cache: string[] | null = null

export default function SelectorConvenio({ value, onChange, className, labelClassName }: {
  value: string
  onChange: (v: string) => void
  className?: string
  labelClassName?: string
}) {
  const [convenios, setConvenios] = useState<string[]>(cache || [])

  useEffect(() => {
    if (cache) return
    supabase.from('convenios').select('nombre_convenio').eq('estado', 'Habilitado').order('nombre_convenio')
      .then(({ data }) => {
        cache = Array.from(new Set((data || []).map((c: any) => String(c.nombre_convenio || '').trim()).filter(n => n && n.toLowerCase() !== 'sin convenio')))
        setConvenios(cache)
      })
  }, [])

  return (
    <div className="space-y-1">
      <label className={labelClassName || 'ml-1 text-[9px] font-black uppercase tracking-widest text-slate-400'}>¿Viene de algún convenio? (opcional)</label>
      <select className={className} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">Sin convenio</option>
        {convenios.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
    </div>
  )
}
