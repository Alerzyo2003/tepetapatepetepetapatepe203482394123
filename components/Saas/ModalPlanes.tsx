'use client'
import { useEffect, useState } from 'react'
import type { PlanPagado, Recurso } from '@/config/plans'
import { checkPlanLimit } from '@/lib/saas/limites'
import type { Clinica } from '@/lib/saas/suscripcion'
import { contarUso } from '@/lib/saas/uso'
import TarjetasPlanes from './TarjetasPlanes'
import Ventana from './Ventana'

export interface MotivoPlanes { titulo?: string; texto?: string; recurso?: Recurso; sugerido?: PlanPagado }

export default function ModalPlanes({ motivo, clinica, esAdmin, onClose }: { motivo: MotivoPlanes; clinica: Clinica; esAdmin: boolean; onClose: () => void }) {
  const [uso, setUso] = useState<Record<Recurso, number> | null>(null)
  useEffect(() => { let vivo = true; contarUso().then(u => { if (vivo) setUso(u) }).catch(() => {}); return () => { vivo = false } }, [])
  const sugerido = motivo.sugerido ?? (motivo.recurso && uso ? checkPlanLimit({ plan: clinica.plan_id, recurso: motivo.recurso, usados: uso[motivo.recurso] }).planSugerido : null)
  const titulo = motivo.titulo || (motivo.recurso ? 'Llegaste al límite de tu plan' : 'Elige el plan para tu clínica')
  return (
    <Ventana titulo={titulo} ancho="max-w-4xl" onClose={onClose}>
      <h2 className="pr-10 text-2xl font-extrabold tracking-tight text-[#071B39]">{titulo}</h2>
      <p className="mb-6 mt-1.5 text-sm leading-relaxed text-slate-500">{motivo.texto || 'Puedes cambiar de plan o cancelar cuando quieras. Tus datos no se pierden.'}</p>
      <TarjetasPlanes clinica={clinica} sugerido={sugerido} uso={uso} puedeElegir={esAdmin} onCambio={() => window.location.reload()} />
      {!esAdmin && <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Solo la administración de tu clínica puede cambiar el plan. Avísales para activarlo.</p>}
    </Ventana>
  )
}
