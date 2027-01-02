'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Info, LockKeyhole, Loader2, TriangleAlert } from 'lucide-react'
import { planDe, type Funcion } from '@/config/plans'
import { planIncluye } from '@/lib/saas/limites'
import { avisoSuscripcion } from '@/lib/saas/suscripcion'
import { useClinica } from './ClinicContext'
import { abrirPortalDePagos } from './pagos'

// Franja superior: días de prueba, pago pendiente o solo lectura
export function BannerSuscripcion() {
  const { clinica, esAdmin, abrirPlanes } = useClinica()
  const a = clinica && avisoSuscripcion(clinica)
  if (!a || (!esAdmin && a.tono !== 'bloqueo')) return null    // al resto del equipo solo le sirve saber que está en solo lectura
  const Icono = a.tono === 'info' ? Info : a.tono === 'alerta' ? TriangleAlert : LockKeyhole
  const color = { info: 'bg-[#E6F6F9] text-[#03596A] border-[#0596AF]/25', alerta: 'bg-amber-50 text-amber-900 border-amber-200', bloqueo: 'bg-[#071B39] text-white border-[#071B39]' }[a.tono]
  return (
    <div role="status" className={`flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-b px-4 py-2 text-[13px] font-medium print:hidden ${color}`}>
      <span className="flex items-center gap-2"><Icono size={16} className="shrink-0" />{a.texto}</span>
      {esAdmin && <button type="button" onClick={() => (a.boton === 'Actualizar pago' ? abrirPortalDePagos() : abrirPlanes())} className="rounded-lg bg-[#FCB62C] px-3 py-1 text-[13px] font-bold text-[#071B39] hover:bg-[#F2A817]">{a.boton}</button>}
    </div>
  )
}

// Secciones que dependen del plan
const RUTAS: [RegExp, Funcion, string][] = [
  [/^\/reportes\/excel/, 'exportacion_masiva', 'Exportación masiva de datos'],
  [/^\/reportes\//, 'reportes_avanzados', 'Reportes avanzados'],
  [/^\/administracion\/correos/, 'recordatorios', 'Recordatorios automáticos'],
]

// Envuelve cada página: si el plan no la incluye, o no se puede crear porque está en solo lectura, lo explica en su lugar
export function AccesoSegunPlan({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { clinica, bloqueada, esAdmin, abrirPlanes } = useClinica()
  const regla = clinica && RUTAS.find(([r]) => r.test(pathname))
  const falta = regla && !planIncluye(clinica.plan_id, regla[1]) ? regla : null
  const crear = bloqueada && pathname === '/pacientes/nuevo'
  if (!falta && !crear) return <>{children}</>
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <section className="w-full max-w-md rounded-3xl border border-[#E3E8EF] bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FCB62C]/20 text-[#7A5200]"><LockKeyhole size={24} /></div>
        <h1 className="mt-4 text-xl font-extrabold text-[#071B39]">{falta ? falta[2] : 'Tu clínica está en solo lectura'}</h1>
        <p className="mt-2 text-sm text-slate-500">{falta ? `Tu plan ${planDe(clinica!.plan_id).nombre} no incluye esta sección.` : 'Puedes ver y descargar todo. Para agregar pacientes, activa un plan.'}</p>
        {esAdmin && <button type="button" onClick={() => abrirPlanes(falta ? { titulo: falta[2], texto: 'Mejora tu plan para activar esta función.', sugerido: falta[1] === 'exportacion_masiva' ? 'enterprise' : 'pro' } : {})} className="mt-6 h-11 w-full rounded-xl bg-[#FCB62C] font-bold text-[#071B39] hover:bg-[#F2A817]">Ver planes</button>}
        <Link href="/agenda" className="mt-3 inline-block text-sm font-semibold text-slate-500 hover:text-[#071B39]">Volver a la agenda</Link>
      </section>
    </div>
  )
}

// Mientras se sabe de qué clínica es la cuenta, o si no es de ninguna
export function EsperaClinica({ estado, onSalir }: { estado: 'cargando' | 'sin_clinica' | 'error'; onSalir: () => void }) {
  if (estado === 'cargando') return <div className="flex h-full flex-1 items-center justify-center"><Loader2 size={28} className="animate-spin text-[#0596AF]" aria-label="Cargando" /></div>
  return (
    <div className="flex h-full flex-1 items-center justify-center p-6">
      <section className="w-full max-w-md rounded-3xl border border-[#E3E8EF] bg-white p-8 text-center">
        <h1 className="text-xl font-extrabold text-[#071B39]">{estado === 'error' ? 'No pudimos cargar tu clínica' : 'Tu cuenta no está en ninguna clínica'}</h1>
        <p className="mt-2 text-sm text-slate-500">{estado === 'error' ? 'Revisa tu conexión a internet e intenta de nuevo.' : 'Pide a la administración de tu clínica que te agregue al equipo.'}</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-6 h-11 w-full rounded-xl bg-[#FCB62C] font-bold text-[#071B39] hover:bg-[#F2A817]">Intentar de nuevo</button>
        <button type="button" onClick={onSalir} className="mt-2 h-11 w-full rounded-xl text-sm font-semibold text-slate-500 hover:bg-slate-50">Cerrar sesión</button>
      </section>
    </div>
  )
}
