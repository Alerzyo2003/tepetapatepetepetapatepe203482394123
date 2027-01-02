'use client'
import { LockKeyhole } from 'lucide-react'
import { ETIQUETA_ESTADO, type Clinica } from '@/lib/saas/suscripcion'
import { abrirPortalDePagos } from './pagos'
import Ventana from './Ventana'

// Aparece al intentar crear o editar con la suscripción vencida
export default function ModalBloqueo({ clinica, esAdmin, onPlanes, onClose }: { clinica: Clinica; esAdmin: boolean; onPlanes: () => void; onClose: () => void }) {
  const pago = clinica.subscription_status === 'past_due'
  const titulo = clinica.subscription_status === 'trialing' ? 'Tu prueba gratuita terminó' : pago ? 'Tenemos un problema con tu pago' : `Suscripción ${ETIQUETA_ESTADO[clinica.subscription_status].toLowerCase()}`
  return (
    <Ventana titulo={titulo} onClose={onClose}>
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FCB62C]/20 text-[#7A5200]"><LockKeyhole size={24} /></div>
      <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-[#071B39]">{titulo}</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Tus datos están seguros: puedes entrar, ver la agenda y descargar las fichas de tus pacientes. Para volver a crear y editar, {pago ? 'actualiza tu medio de pago' : 'activa un plan'}.
      </p>
      {esAdmin ? (
        <button type="button" autoFocus onClick={() => (pago ? abrirPortalDePagos() : onPlanes())} className="mt-6 h-12 w-full rounded-xl bg-[#FCB62C] text-base font-extrabold text-[#071B39] hover:bg-[#F2A817]">{pago ? 'Actualizar pago' : 'Ver planes'}</button>
      ) : <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Avísale a la administración de tu clínica para que active el plan.</p>}
      <button type="button" onClick={onClose} className="mt-2 h-11 w-full rounded-xl text-sm font-semibold text-slate-500 hover:bg-slate-50">Seguir solo mirando</button>
    </Ventana>
  )
}
