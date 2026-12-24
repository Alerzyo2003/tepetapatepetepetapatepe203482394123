'use client'
// Botón "Abrir scanner" de la ficha. El visor se descarga solo cuando se usa.
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams } from 'next/navigation'
import { Box } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const VisorScanner = dynamic(() => import('./VisorScanner'), { ssr: false })

export default function BotonScanner({ className, alCapturar }: { className: string; alCapturar?: () => void }) {
  const { id } = useParams()
  const [abierto, setAbierto] = useState(false), [paciente, setPaciente] = useState<string>(), [cuantos, setCuantos] = useState(0)
  useEffect(() => { if (!abierto) supabase.from('scanners').select('id', { count: 'exact', head: true }).eq('paciente_id', id).then(({ count }) => setCuantos(count || 0)) }, [id, abierto])
  const hubo = useRef(false), recargar = useRef(alCapturar); recargar.current = alCapturar
  const cerrar = useCallback(() => { setAbierto(false); if (hubo.current) { hubo.current = false; recargar.current?.() } }, []) // muestra las capturas nuevas al volver
  const abrir = () => {
    setAbierto(true)
    if (!paciente) supabase.from('pacientes').select('nombre, apellido').eq('id', id).maybeSingle().then(({ data }) => { if (data) setPaciente(`${data.nombre || ''} ${data.apellido || ''}`.trim()) })
  }
  return <>
    <button type="button" onClick={abrir} className={className} title="Ver o guardar un scanner dental (DICOM) o modelos STL"><Box size={16} strokeWidth={2.5} /> {cuantos > 0 ? `Scanners (${cuantos})` : 'Scanner o STL'}</button>
    {abierto && <VisorScanner alCapturar={() => { hubo.current = true }} pacienteId={String(id)} paciente={paciente} onCerrar={cerrar} />}
  </>
}
