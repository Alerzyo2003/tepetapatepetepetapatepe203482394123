'use client'
// Botón "Abrir scanner" de la ficha. El visor se descarga solo cuando se usa.
import { useCallback, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams } from 'next/navigation'
import { Box } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const VisorScanner = dynamic(() => import('./VisorScanner'), { ssr: false })

export default function BotonScanner({ className }: { className: string }) {
  const { id } = useParams()
  const [abierto, setAbierto] = useState(false), [paciente, setPaciente] = useState<string>()
  const cerrar = useCallback(() => setAbierto(false), [])
  const abrir = () => {
    setAbierto(true)
    if (!paciente) supabase.from('pacientes').select('nombre, apellido').eq('id', id).maybeSingle().then(({ data }) => { if (data) setPaciente(`${data.nombre || ''} ${data.apellido || ''}`.trim()) })
  }
  return <>
    <button type="button" onClick={abrir} className={className} title="Ver un scanner dental (DICOM) sin subirlo"><Box size={16} strokeWidth={2.5} /> Abrir scanner</button>
    {abierto && <VisorScanner paciente={paciente} onCerrar={cerrar} />}
  </>
}
