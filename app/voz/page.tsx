'use client'
// PRUEBA: en el celular, elegir a qué presupuesto (abierto en el PC con "Dictar") dictarle, sin QR.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { Loader2, Mic } from 'lucide-react'

export default function VozInicio() {
  const [sesiones, setSesiones] = useState<any[] | null>(null)
  useEffect(() => {
    supabase.from('voz_sesiones').select('id, creado_en, pacientes(nombre, apellido)').gt('expira_en', new Date().toISOString())
      .order('creado_en', { ascending: false }).limit(10).then(({ data }) => setSesiones(data || []))
  }, [])
  return (
    <div className="max-w-md mx-auto p-5 space-y-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-center">Dictar a un presupuesto · prueba</p>
      {sesiones === null && <div className="flex justify-center p-6"><Loader2 className="animate-spin text-slate-400" /></div>}
      {sesiones?.length === 0 && <p className="text-sm text-center text-slate-500 p-6">No tienes presupuestos con dictado abierto. En el PC, abre el presupuesto del paciente y aprieta <b>Dictar</b>.</p>}
      {sesiones?.map(s => {
        const p = Array.isArray(s.pacientes) ? s.pacientes[0] : s.pacientes
        return (
          <Link key={s.id} href={`/voz/${s.id}`} className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <Mic size={18} className="text-[#C9A24B]" />
            <div>
              <p className="text-sm font-black text-slate-800">{p ? `${p.nombre} ${p.apellido}` : 'Paciente'}</p>
              <p className="text-[11px] text-slate-400">Abierto a las {new Date(s.creado_en).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          </Link>
        )
      })}
    </div>
  )
}
