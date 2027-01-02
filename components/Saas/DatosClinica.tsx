'use client'
// Datos y logo de la clínica. Se usa en la configuración inicial (paso 1) y en Configuración → Datos y sucursales.
import { useRef, useState } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { comprimirImagen } from '@/lib/imagenes'
import { esRutChileno, rutParaMostrar, rutValido } from '@/lib/rut'
import { marcaDe } from '@/lib/saas/marca'
import type { Clinica } from '@/lib/saas/suscripcion'
import { supabase } from '@/lib/supabase'
import { useClinica } from './ClinicContext'
import { BOTON, CAMPO, Campo } from './campos'

const BUCKET = 'logos_clinicas'

// settings es un solo campo: se lee lo último guardado antes de cambiar una parte, para no pisar lo demás
export async function guardarAjustes(clinica: Clinica, cambios: Partial<Clinica['settings']>, otros: Record<string, unknown> = {}) {
  const { data, error } = await supabase.from('clinics').select('settings').eq('id', clinica.id).single()
  if (error) throw error
  const antes = (data.settings || {}) as Clinica['settings']
  const settings = { ...antes, ...cambios, marca: { ...antes.marca, ...cambios.marca } }
  const { data: ok, error: errGuardar } = await supabase.from('clinics').update({ ...otros, settings }).eq('id', clinica.id).select('id')
  if (errGuardar) throw errGuardar
  if (!ok?.length) throw new Error('No tienes permiso para cambiar estos datos')
}

export default function DatosClinica({ clinica, boton, completo = false, onGuardado }: { clinica: Clinica; boton: string; completo?: boolean; onGuardado?: () => void }) {
  const { refrescar } = useClinica()
  const m = clinica.settings?.marca || {}
  const [f, setF] = useState({
    name: clinica.name, tax_id: clinica.tax_id ? rutParaMostrar(clinica.tax_id) : '', email: clinica.email || '', phone: clinica.phone || '', address: clinica.address || '',
    comuna: m.comuna || '', lema: m.lema || '', resena_url: m.resena_url || '',
  })
  const [guardando, setGuardando] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const archivo = useRef<HTMLInputElement>(null)
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }), className: CAMPO })

  const subirLogo = async (file?: File) => {
    if (!file) return
    setSubiendo(true)
    try {
      const img = await comprimirImagen(file)
      const ruta = `${clinica.id}/logo-${crypto.randomUUID()}.${img.name.split('.').pop()}`
      const { error } = await supabase.storage.from(BUCKET).upload(ruta, img, { contentType: img.type, cacheControl: '31536000' })
      if (error) throw error
      const anterior = clinica.settings?.marca?.logo_url?.split(`/${BUCKET}/`)[1]
      await guardarAjustes(clinica, { marca: { logo_url: supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl } })
      if (anterior?.startsWith(`${clinica.id}/`)) await supabase.storage.from(BUCKET).remove([anterior])
      await refrescar()
      toast.success('Logo guardado')
    } catch (e) {
      toast.error('No se pudo subir el logo', { description: e instanceof Error ? e.message : undefined })
    } finally {
      setSubiendo(false)
      if (archivo.current) archivo.current.value = ''
    }
  }

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = (k: keyof typeof f) => f[k].trim()
    if (t('name').length < 2) return toast.error('Escribe el nombre de la clínica')
    if (t('tax_id') && esRutChileno(t('tax_id')) && !rutValido(t('tax_id'))) return toast.error('El RUT no es válido', { description: 'Revisa el dígito verificador.' })
    if (t('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t('email'))) return toast.error('El correo no es válido')
    if (t('resena_url') && !t('resena_url').startsWith('https://')) return toast.error('El enlace de Google debe partir con https://')
    setGuardando(true)
    try {
      await guardarAjustes(clinica, { marca: { comuna: t('comuna'), ...(completo ? { lema: t('lema'), resena_url: t('resena_url') } : {}) } }, {
        name: t('name'), tax_id: t('tax_id') || null, email: t('email').toLowerCase() || null, phone: t('phone') || null, address: t('address') || null,
      })
      await refrescar()
      toast.success('Datos guardados')
      onGuardado?.()
    } catch (e) {
      const err = e as { code?: string; message?: string }
      toast.error('No se pudo guardar', { description: err.code === '23505' ? 'Ese RUT ya está registrado en otra clínica.' : err.message })
    } finally { setGuardando(false) }
  }

  return (
    <form onSubmit={guardar} className="space-y-5">
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={marcaDe(clinica).logo} alt={`Logo de ${clinica.name}`} className="h-20 w-20 shrink-0 rounded-2xl border border-[#E3E8EF] bg-white object-contain p-1" />
        <div>
          <input ref={archivo} id="logo-clinica" type="file" accept="image/png,image/jpeg,image/webp,image/heic" className="sr-only" onChange={e => subirLogo(e.target.files?.[0])} disabled={subiendo} />
          <label htmlFor="logo-clinica" className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#D8DFE8] px-4 text-sm font-bold text-[#071B39] hover:bg-slate-50">
            {subiendo ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} {subiendo ? 'Subiendo…' : 'Subir logo'}
          </label>
          <p className="mt-1.5 text-xs text-slate-500">Aparece en recetas, presupuestos y correos.</p>
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Campo etiqueta="Nombre de la clínica"><input {...campo('name')} required maxLength={120} /></Campo>
        <Campo etiqueta="RUT o identificación"><input {...campo('tax_id')} maxLength={40} placeholder="76.123.456-7" /></Campo>
        <Campo etiqueta="Teléfono o WhatsApp"><input {...campo('phone')} type="tel" maxLength={40} placeholder="+56 9 1234 5678" /></Campo>
        <Campo etiqueta="Correo de contacto"><input {...campo('email')} type="email" maxLength={160} /></Campo>
        <Campo etiqueta="Dirección"><input {...campo('address')} maxLength={200} placeholder="Av. Siempre Viva 123, Santiago" /></Campo>
        <Campo etiqueta="Comuna" opcional><input {...campo('comuna')} maxLength={80} /></Campo>
        {completo && <Campo etiqueta="Lema" opcional><input {...campo('lema')} maxLength={120} /></Campo>}
        {completo && <Campo etiqueta="Enlace de reseñas de Google" opcional><input {...campo('resena_url')} type="url" maxLength={300} placeholder="https://g.page/r/…" /></Campo>}
      </div>
      <button type="submit" disabled={guardando || subiendo} className={`${BOTON} w-full sm:w-auto`}>{guardando && <Loader2 size={18} className="animate-spin" />}{boton}</button>
    </form>
  )
}
