'use client'
import { useCallback, useEffect, useState } from 'react'
import { Building2, Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import DatosClinica from '@/components/Saas/DatosClinica'
import { BOTON, CAMPO, Campo } from '@/components/Saas/campos'
import { useClinica } from '@/components/Saas/ClinicContext'
import Ventana from '@/components/Saas/Ventana'
import { usePlanLimits } from '@/lib/saas/usePlanLimits'
import { supabase } from '@/lib/supabase'

interface Sucursal { id: string; nombre: string; direccion: string | null; telefono: string | null; activa: boolean }
const VACIA = { nombre: '', direccion: '', telefono: '' }

export default function DatosYSucursalesPage() {
  const { clinica } = useClinica()
  const { verificar } = usePlanLimits()
  const [sucursales, setSucursales] = useState<Sucursal[] | null>(null)
  const [editando, setEditando] = useState<(typeof VACIA & { id?: string }) | null>(null)
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('sucursales').select('id, nombre, direccion, telefono, activa').order('created_at')
    if (error) toast.error('No se pudieron cargar las sucursales', { description: error.message })
    setSucursales(data || [])
  }, [])
  const hay = !!clinica
  // eslint-disable-next-line react-hooks/set-state-in-effect -- cargar() cambia el estado recién cuando llega la respuesta
  useEffect(() => { if (hay) cargar() }, [hay, cargar])
  if (!clinica) return <p className="p-8 text-sm text-slate-500">Esta sección se activa al ejecutar las migraciones multi-clínica.</p>

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editando || guardando) return
    const fila = { nombre: editando.nombre.trim(), direccion: editando.direccion.trim() || null, telefono: editando.telefono.trim() || null }
    if (fila.nombre.length < 2) return toast.error('Escribe el nombre de la sucursal')
    setGuardando(true)
    const { error } = editando.id
      ? await supabase.from('sucursales').update(fila).eq('id', editando.id)
      : await supabase.from('sucursales').insert({ ...fila, clinic_id: clinica.id })
    setGuardando(false)
    if (error) return toast.error('No se pudo guardar', { description: error.message })
    setEditando(null)
    cargar()
  }
  const cambiarEstado = async (s: Sucursal) => {
    if (!s.activa && !(await verificar('sucursales'))) return
    if (s.activa && sucursales!.filter(x => x.activa).length === 1) return toast.error('Debe quedar al menos una sucursal activa')
    const { error } = await supabase.from('sucursales').update({ activa: !s.activa }).eq('id', s.id)
    if (error) toast.error('No se pudo cambiar', { description: error.message })
    cargar()
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 pb-20 md:p-8">
      <section className="rounded-3xl border border-[#E3E8EF] bg-white p-6 md:p-8">
        <h1 className="mb-6 text-2xl font-extrabold tracking-tight text-[#071B39]">Datos de la clínica</h1>
        <DatosClinica clinica={clinica} boton="Guardar cambios" completo />
      </section>

      <section className="rounded-3xl border border-[#E3E8EF] bg-white p-6 md:p-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight text-[#071B39]">Sucursales</h2>
          <button type="button" onClick={async () => { if (await verificar('sucursales')) setEditando(VACIA) }} className="flex h-10 items-center gap-2 rounded-xl bg-[#071B39] px-4 text-sm font-bold text-white hover:bg-[#0B2448]"><Plus size={16} /> Agregar sucursal</button>
        </div>
        {!sucursales ? <Loader2 className="mx-auto animate-spin text-[#0596AF]" /> : (
          <ul className="divide-y divide-[#E3E8EF]">
            {sucursales.map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                <Building2 size={20} className={s.activa ? 'text-[#0596AF]' : 'text-slate-300'} />
                <div className="min-w-0 flex-1">
                  <p className={`font-bold ${s.activa ? 'text-slate-800' : 'text-slate-400'}`}>{s.nombre}{!s.activa && ' · inactiva'}</p>
                  {(s.direccion || s.telefono) && <p className="truncate text-sm text-slate-500">{[s.direccion, s.telefono].filter(Boolean).join(' · ')}</p>}
                </div>
                <button type="button" onClick={() => setEditando({ id: s.id, nombre: s.nombre, direccion: s.direccion || '', telefono: s.telefono || '' })} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#047C91] hover:bg-[#E6F6F9]">Editar</button>
                <button type="button" onClick={() => cambiarEstado(s)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100">{s.activa ? 'Desactivar' : 'Activar'}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editando && (
        <Ventana titulo={editando.id ? 'Editar sucursal' : 'Nueva sucursal'} onClose={() => setEditando(null)}>
          <form onSubmit={guardar} className="space-y-4">
            <h2 className="text-xl font-extrabold text-[#071B39]">{editando.id ? 'Editar sucursal' : 'Nueva sucursal'}</h2>
            <Campo etiqueta="Nombre"><input autoFocus required maxLength={120} value={editando.nombre} onChange={e => setEditando({ ...editando, nombre: e.target.value })} className={CAMPO} /></Campo>
            <Campo etiqueta="Dirección" opcional><input maxLength={200} value={editando.direccion} onChange={e => setEditando({ ...editando, direccion: e.target.value })} className={CAMPO} /></Campo>
            <Campo etiqueta="Teléfono" opcional><input maxLength={40} value={editando.telefono} onChange={e => setEditando({ ...editando, telefono: e.target.value })} className={CAMPO} /></Campo>
            <button type="submit" disabled={guardando} className={`${BOTON} w-full`}>{guardando && <Loader2 size={18} className="animate-spin" />}Guardar</button>
          </form>
        </Ventana>
      )}
    </div>
  )
}
