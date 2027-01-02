'use client'
// Configuración inicial de una clínica recién registrada (3 pasos). El menú no aparece hasta terminarla o saltarla.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Stethoscope, Tag } from 'lucide-react'
import { toast } from 'sonner'
import { crearCuentaStaff } from '@/app/administracion/actions'
import { useClinica } from '@/components/Saas/ClinicContext'
import DatosClinica, { guardarAjustes } from '@/components/Saas/DatosClinica'
import HorarioSemanal, { HORARIO_INICIAL, problemaHorario, type Horario } from '@/components/Saas/HorarioSemanal'
import { BOTON, BOTON_SUAVE, CAMPO, Campo } from '@/components/Saas/campos'
import type { Clinica } from '@/lib/saas/suscripcion'
import { supabase } from '@/lib/supabase'

const PASOS = ['Tu clínica', 'Horario', 'Primeros datos']

export default function BienvenidaPage() {
  const { clinica, estado } = useClinica()
  const router = useRouter()
  const sobra = estado === 'legado' || !!clinica?.onboarding_completed        // ya configurada (o base de una sola clínica)
  useEffect(() => { if (sobra) router.replace('/agenda') }, [sobra, router])
  return clinica && !sobra ? <Asistente clinica={clinica} /> : null
}

function Asistente({ clinica }: { clinica: Clinica }) {
  const { refrescar } = useClinica()
  const [paso, setPaso] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [horario, setHorario] = useState<Horario>({ ...HORARIO_INICIAL, ...clinica.settings?.horario })

  const terminar = async () => {
    setOcupado(true)
    const { error } = await supabase.from('clinics').update({ onboarding_completed: true }).eq('id', clinica.id)
    if (error) { setOcupado(false); return toast.error('No se pudo terminar', { description: error.message }) }
    await refrescar()                                   // al quedar lista, la página lleva sola a la agenda
  }
  const guardarHorario = async () => {
    const problema = problemaHorario(horario)
    if (problema) return toast.error(problema)
    setOcupado(true)
    try { await guardarAjustes(clinica, { horario }); await refrescar(); setPaso(2) }
    catch (e) { toast.error('No se pudo guardar el horario', { description: e instanceof Error ? e.message : undefined }) }
    finally { setOcupado(false) }
  }

  return (
    <div className="min-h-full bg-gradient-to-br from-[#F7F9FC] via-[#F1F5FA] to-[#E8EEF6] px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/aureodent-simbolo.png" alt="AureoDent" className="mx-auto h-12 w-auto" />
        <ol className="mx-auto my-7 flex max-w-md items-center">
          {PASOS.map((p, i) => (
            <li key={p} aria-current={i === paso ? 'step' : undefined} className="flex flex-1 items-center last:flex-none">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i < paso ? 'bg-[#66932D] text-white' : i === paso ? 'bg-[#071B39] text-white' : 'bg-white text-slate-400 ring-1 ring-[#D8DFE8]'}`}>{i < paso ? <Check size={16} /> : i + 1}</span>
              <span className={`ml-2 hidden text-sm font-semibold sm:inline ${i === paso ? 'text-[#071B39]' : 'text-slate-400'}`}>{p}</span>
              {i < PASOS.length - 1 && <span className="mx-3 h-px flex-1 bg-[#D8DFE8]" />}
            </li>
          ))}
        </ol>

        <section className="rounded-[28px] bg-white p-6 shadow-[0_24px_70px_-18px_rgba(7,27,57,0.18)] ring-1 ring-[#E3E8EF] sm:p-9">
          {paso === 0 && <>
            <Titulo texto="Confirma los datos de tu clínica" bajada="Salen en las recetas, los presupuestos y los mensajes a tus pacientes." />
            <DatosClinica clinica={clinica} boton="Guardar y seguir" onGuardado={() => setPaso(1)} />
          </>}
          {paso === 1 && <>
            <Titulo texto="¿Cuándo atienden?" bajada="Es el horario general. Después puedes ajustar el de cada profesional." />
            <HorarioSemanal valor={horario} onChange={setHorario} />
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
              <button type="button" onClick={() => setPaso(0)} className={BOTON_SUAVE}>Volver</button>
              <button type="button" onClick={guardarHorario} disabled={ocupado} className={BOTON}>{ocupado && <Loader2 size={18} className="animate-spin" />}Guardar y seguir</button>
            </div>
          </>}
          {paso === 2 && <PrimerosDatos horario={horario} ocupado={ocupado} onTerminar={terminar} onVolver={() => setPaso(1)} />}
        </section>
        {paso < 2 && <button type="button" onClick={() => setPaso(paso + 1)} className="mx-auto mt-5 block text-sm font-semibold text-slate-500 hover:text-[#071B39]">Omitir por ahora</button>}
      </div>
    </div>
  )
}

const Titulo = ({ texto, bajada }: { texto: string; bajada: string }) => (
  <div className="mb-6"><h1 className="text-2xl font-extrabold tracking-tight text-[#071B39] sm:text-[28px]">{texto}</h1><p className="mt-1.5 text-sm text-slate-500">{bajada}</p></div>
)

function PrimerosDatos({ horario, ocupado, onTerminar, onVolver }: { horario: Horario; ocupado: boolean; onTerminar: () => void; onVolver: () => void }) {
  const [que, setQue] = useState<'servicio' | 'profesional'>('servicio')
  const [hechos, setHechos] = useState<string[]>([])
  const [guardando, setGuardando] = useState(false)
  const [servicio, setServicio] = useState({ nombre: 'Consulta dental', precio: '' })
  const VACIO = { nombre: '', apellido: '', rut: '', username: '', password: '', especialidad: 'Odontología general' }
  const [prof, setProf] = useState(VACIO)
  const campo = (k: keyof typeof VACIO) => ({ value: prof[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setProf({ ...prof, [k]: e.target.value }), className: CAMPO })

  const crearServicio = async () => {
    const nombre = servicio.nombre.trim(), precio = Number(servicio.precio.replace(/\D/g, ''))
    if (!nombre || !servicio.precio.trim()) throw new Error('Escribe el nombre y el precio.')
    const { error } = await supabase.from('prestaciones').insert({ Nombre: nombre, 'Nombre Accion': nombre, 'Nombre Categoria': 'General', Precio: precio, Habilitado: 'si' })
    if (error) throw new Error(error.message)
    setServicio({ nombre: '', precio: '' })
    return nombre
  }
  const crearProfesional = async () => {
    const especialidad = prof.especialidad.trim()
    let especialidad_id: unknown = null
    if (especialidad) {
      const { data: ya } = await supabase.from('especialidades').select('id').ilike('nombre', especialidad.replace(/[%_\\]/g, '')).limit(1)
      especialidad_id = ya?.[0]?.id ?? (await supabase.from('especialidades').insert({ nombre: especialidad }).select('id').single()).data?.id ?? null
    }
    const r = await crearCuentaStaff({ ...prof, rol: 'DENTISTA', especialidad_id })
    if ('error' in r && r.error) throw new Error(r.error)
    if ('id' in r && r.id) {
      const filas = Object.entries(horario).flatMap(([d, h]) => (h ? [{ profesional_id: r.id, dia_semana: Number(d), hora_inicio: h.abre, hora_fin: h.cierra, box_id: null, fecha_especifica: null }] : []))
      const { error } = await supabase.from('disponibilidad_profesional').insert(filas)
      if (error) toast.warning('Falta su horario', { description: 'Agrégalo en Administración → Box y horarios.' })
    }
    setProf(VACIO)
    return `${prof.nombre} ${prof.apellido} — entra con el usuario ${'usuario' in r ? r.usuario : prof.username}`
  }
  const agregar = async (e: React.FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    try { const t = await (que === 'servicio' ? crearServicio() : crearProfesional()); setHechos(h => [...h, t]); toast.success('Agregado') }
    catch (err) { toast.error('No se pudo agregar', { description: err instanceof Error ? err.message : undefined }) }
    finally { setGuardando(false) }
  }

  const opcion = (id: typeof que, texto: string, Icono: typeof Tag) => (
    <button type="button" aria-pressed={que === id} onClick={() => setQue(id)} className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition-colors ${que === id ? 'bg-white text-[#071B39] shadow-sm' : 'text-slate-500 hover:text-[#071B39]'}`}><Icono size={18} />{texto}</button>
  )
  return <>
    <Titulo texto="Agrega tu primer dato" bajada="Un servicio con su precio, o alguien de tu equipo. Puedes sumar los demás después." />
    <div className="mb-6 flex gap-1 rounded-2xl bg-slate-100 p-1">{opcion('servicio', 'Un servicio', Tag)}{opcion('profesional', 'Un profesional', Stethoscope)}</div>
    <form onSubmit={agregar} className="space-y-4">
      {que === 'servicio' ? (
        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <Campo etiqueta="Servicio"><input required maxLength={160} value={servicio.nombre} onChange={e => setServicio({ ...servicio, nombre: e.target.value })} className={CAMPO} /></Campo>
          <Campo etiqueta="Precio"><input required inputMode="numeric" placeholder="25.000" value={servicio.precio} onChange={e => { const n = e.target.value.replace(/\D/g, '').slice(0, 9); setServicio({ ...servicio, precio: n ? Number(n).toLocaleString('es-CL') : '' }) }} className={CAMPO} /></Campo>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Nombre"><input required {...campo('nombre')} /></Campo>
          <Campo etiqueta="Apellido"><input required {...campo('apellido')} /></Campo>
          <Campo etiqueta="RUT"><input required {...campo('rut')} placeholder="12.345.678-9" /></Campo>
          <Campo etiqueta="Especialidad"><input {...campo('especialidad')} /></Campo>
          <Campo etiqueta="Usuario"><input required autoCapitalize="none" autoComplete="off" pattern="[a-z0-9.]+" title="Solo minúsculas, números y puntos" {...campo('username')} placeholder="dra.soto" /></Campo>
          <Campo etiqueta="Contraseña" ayuda="Mínimo 8 caracteres."><input required minLength={8} type="password" autoComplete="new-password" {...campo('password')} /></Campo>
        </div>
      )}
      <button type="submit" disabled={guardando} className="flex h-11 items-center gap-2 rounded-xl border border-[#D8DFE8] px-5 text-sm font-bold text-[#071B39] hover:bg-slate-50 disabled:opacity-60">{guardando && <Loader2 size={16} className="animate-spin" />}Agregar</button>
    </form>
    {hechos.length > 0 && <ul className="mt-5 space-y-2">{hechos.map((h, i) => <li key={i} className="flex gap-2 text-sm text-slate-600"><Check size={18} className="shrink-0 text-[#66932D]" />{h}</li>)}</ul>}
    <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
      <button type="button" onClick={onVolver} className={BOTON_SUAVE}>Volver</button>
      <button type="button" onClick={onTerminar} disabled={ocupado} className={hechos.length ? BOTON : BOTON_SUAVE}>{ocupado && <Loader2 size={18} className="animate-spin" />}{hechos.length ? 'Ir a mi agenda' : 'Omitir por ahora'}</button>
    </div>
  </>
}
