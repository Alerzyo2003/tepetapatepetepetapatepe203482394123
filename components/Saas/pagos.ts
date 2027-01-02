'use client'
import { toast } from 'sonner'
import type { PlanPagado } from '@/config/plans'

async function pedir(ruta: string, cuerpo: object): Promise<{ url?: string; cambiado?: boolean }> {
  const r = await fetch(`/api/billing/${ruta}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || 'No se pudo conectar con el sistema de pagos.')
  return d
}

// Devuelve true si el plan cambió al tiro (ya había una suscripción); si no, lleva a la página de pago
export async function elegirPlan(plan: PlanPagado): Promise<boolean> {
  try {
    const d = await pedir('create-checkout-session', { plan })
    if (d.cambiado) { toast.success('Tu plan cambió', { description: 'La diferencia se ajusta en tu próximo cobro.' }); return true }
    if (d.url) window.location.assign(d.url)
  } catch (e) { toast.error('No se pudo cambiar el plan', { description: e instanceof Error ? e.message : undefined }) }
  return false
}

// Página de la pasarela para cambiar la tarjeta, ver boletas o cancelar
export async function abrirPortalDePagos(flujo: 'general' | 'cancelar' = 'general') {
  try { const d = await pedir('create-portal-session', { flujo }); if (d.url) window.location.assign(d.url) }
  catch (e) { toast.error('No se pudo abrir la página de pagos', { description: e instanceof Error ? e.message : undefined }) }
}
