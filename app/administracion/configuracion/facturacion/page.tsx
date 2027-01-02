'use client'
import { useEffect, useState } from 'react'
import { CreditCard, ExternalLink, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { planDe, precioVisible, esPlanPagado, type Recurso } from '@/config/plans'
import { useClinica } from '@/components/Saas/ClinicContext'
import TarjetasPlanes from '@/components/Saas/TarjetasPlanes'
import { abrirPortalDePagos } from '@/components/Saas/pagos'
import { ETIQUETA_ESTADO, diasDePrueba, finDeGracia, type Clinica } from '@/lib/saas/suscripcion'
import { contarUso } from '@/lib/saas/uso'

const dia = (f?: string | number | null) => (f ? new Date(f).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }) : '—')
const TONOS: Record<Clinica['subscription_status'], string> = {
  trialing: 'bg-[#E6F6F9] text-[#03596A]', active: 'bg-[#66932D]/15 text-[#3F5D1A]', past_due: 'bg-amber-100 text-amber-900', canceled: 'bg-slate-200 text-slate-700', lifetime: 'bg-[#66932D]/15 text-[#3F5D1A]',
}

// La fecha que importa según el estado
function proximaFecha(c: Clinica): [string, string] {
  switch (c.subscription_status) {
    case 'trialing': return ['Tu prueba termina el', dia(c.trial_ends_at)]
    case 'past_due': return ['Actualiza tu pago antes del', dia(finDeGracia(c))]
    case 'canceled': return ['Tu suscripción terminó el', dia(c.current_period_end)]
    case 'lifetime': return ['Próximo cobro', 'No tiene cobros']
    default: return [c.cancel_at_period_end ? 'Se cancela el' : 'Próximo cobro', dia(c.current_period_end)]
  }
}

function Barra({ nombre, usados, limite }: { nombre: string; usados: number; limite: number | null }) {
  const pct = limite === null ? 0 : Math.min(100, Math.round((usados / limite) * 100))
  const color = pct >= 100 ? 'bg-[#E0476F]' : pct >= 80 ? 'bg-[#FCB62C]' : 'bg-[#0596AF]'
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-slate-700">{nombre}: {limite === null ? `${usados} en uso · ilimitado` : `${usados} / ${limite} utilizados`}</p>
      {limite !== null && (
        <div role="progressbar" aria-label={nombre} aria-valuenow={usados} aria-valuemin={0} aria-valuemax={limite} className="h-2.5 overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}

export default function FacturacionPage() {
  const { clinica, esAdmin, refrescar } = useClinica()
  const [uso, setUso] = useState<Record<Recurso, number> | null>(null)
  const [abriendo, setAbriendo] = useState<'general' | 'cancelar' | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const hay = !!clinica

  useEffect(() => { if (hay) contarUso().then(setUso).catch(() => toast.error('No se pudo revisar el uso del plan')) }, [hay])

  // Al volver de pagar: el aviso de la pasarela puede tardar unos segundos
  useEffect(() => {
    if (!hay || new URLSearchParams(window.location.search).get('pago') !== 'ok') return
    window.history.replaceState(null, '', window.location.pathname)
    let vivo = true
    ;(async () => {
      await Promise.resolve()
      setConfirmando(true)
      for (let i = 0; i < 12 && vivo; i++) {
        const c = await refrescar()
        if (c?.subscription_status === 'active') { if (vivo) { setConfirmando(false); toast.success('¡Listo! Tu plan está activo') } return }
        await new Promise(r => setTimeout(r, 2500))
      }
      if (vivo) { setConfirmando(false); toast.info('Recibimos tu pago', { description: 'Tu plan se activa en unos minutos. Actualiza la página para verlo.' }) }
    })()
    return () => { vivo = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hay])

  if (!clinica) return <p className="p-8 text-sm text-slate-500">Esta sección se activa al ejecutar las migraciones multi-clínica.</p>
  if (!esAdmin) return <p className="p-8 text-sm text-slate-500">Solo la administración puede ver la facturación.</p>

  const plan = planDe(clinica.plan_id), estado = clinica.subscription_status, dias = diasDePrueba(clinica)
  const conSuscripcion = estado === 'active' || estado === 'past_due'
  const [rotulo, fecha] = proximaFecha(clinica)
  const portal = async (flujo: 'general' | 'cancelar') => { setAbriendo(flujo); await abrirPortalDePagos(flujo); setAbriendo(null) }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 pb-20 md:p-8">
      <h1 className="text-2xl font-extrabold tracking-tight text-[#071B39] md:text-3xl">Facturación y Suscripción</h1>

      {confirmando && <p role="status" className="flex items-center gap-2 rounded-2xl bg-[#E6F6F9] px-5 py-4 text-sm font-semibold text-[#03596A]"><Loader2 size={18} className="animate-spin" /> Confirmando tu pago…</p>}

      <section className="grid gap-8 rounded-3xl border border-[#E3E8EF] bg-white p-6 md:grid-cols-2 md:p-8">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-extrabold text-[#071B39]">{estado === 'lifetime' ? `Plan ${plan.nombre} permanente` : estado === 'trialing' ? 'Prueba del Plan Profesional' : `Plan ${plan.nombre}`}</h2>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${TONOS[estado]}`}>{estado === 'trialing' && dias === 0 ? 'Prueba terminada' : ETIQUETA_ESTADO[estado]}</span>
          </div>
          {conSuscripcion && esPlanPagado(clinica.plan_id) && precioVisible(clinica.plan_id) && <p className="mt-1 text-slate-500">{precioVisible(clinica.plan_id)}</p>}
          <p className="mt-5 text-sm text-slate-500">{rotulo}</p>
          <p className="text-lg font-bold text-slate-800">{fecha}</p>
          {conSuscripcion && (
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" disabled={!!abriendo} onClick={() => portal('general')} className="flex h-11 items-center gap-2 rounded-xl bg-[#071B39] px-4 text-sm font-bold text-white hover:bg-[#0B2448] disabled:opacity-60">
                {abriendo === 'general' ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />} {clinica.cancel_at_period_end ? 'Reactivar suscripción' : 'Medio de pago y boletas'} <ExternalLink size={14} className="opacity-60" />
              </button>
              {!clinica.cancel_at_period_end && (
                <button type="button" disabled={!!abriendo} onClick={() => portal('cancelar')} className="flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-60">
                  {abriendo === 'cancelar' && <Loader2 size={16} className="animate-spin" />} Cancelar suscripción
                </button>
              )}
            </div>
          )}
        </div>
        <div className="space-y-5">
          <h2 className="text-sm font-bold text-slate-500">Uso de tu plan</h2>
          {uso ? <>
            <Barra nombre="Profesionales" usados={uso.profesionales} limite={plan.limites.profesionales} />
            <Barra nombre="Sucursales" usados={uso.sucursales} limite={plan.limites.sucursales} />
          </> : <div className="h-24 animate-pulse rounded-xl bg-slate-100" />}
        </div>
      </section>

      {estado !== 'lifetime' && (
        <section className="rounded-3xl border border-[#E3E8EF] bg-white p-6 md:p-8">
          <h2 className="mb-5 text-xl font-extrabold tracking-tight text-[#071B39]">{conSuscripcion ? 'Cambiar de plan' : 'Elige tu plan'}</h2>
          <TarjetasPlanes clinica={clinica} uso={uso} puedeElegir onCambio={refrescar} />
        </section>
      )}
    </div>
  )
}
