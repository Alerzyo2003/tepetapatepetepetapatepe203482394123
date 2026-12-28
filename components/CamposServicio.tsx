'use client'
// Póliza, tipo de urgencia e ID de servicio. Solo aparecen si el convenio elegido tiene pólizas (Administración > Convenios).
import { useEffect, useState } from 'react'
import { polizasDelConvenio, type DatosServicio } from '@/lib/convenios'

export default function CamposServicio({ convenio, valor, onChange, campo, etiqueta }: { convenio?: string | null; valor: Partial<DatosServicio>; onChange: (v: Partial<DatosServicio>) => void; campo: string; etiqueta: string }) {
  const [polizas, setPolizas] = useState<string[]>([])
  useEffect(() => {
    let vivo = true
    polizasDelConvenio(convenio).then(p => { if (vivo) setPolizas(p) }).catch(() => { if (vivo) setPolizas([]) })
    return () => { vivo = false }
  }, [convenio])
  if (!polizas.length) return null
  const opciones = valor.poliza && !polizas.includes(valor.poliza) ? [...polizas, valor.poliza] : polizas // una póliza que ya no está en la lista no se pierde
  return <>
    <label className="block min-w-0 text-left"><span className={etiqueta}>Póliza</span>
      <select className={campo} value={valor.poliza || ''} onChange={e => onChange({ poliza: e.target.value })}><option value="">Elegir póliza</option>{opciones.map(p => <option key={p} value={p}>{p}</option>)}</select></label>
    <label className="block min-w-0 text-left"><span className={etiqueta}>Tipo de urgencia</span>
      <input type="text" className={campo} value={valor.tipo_urgencia || ''} onChange={e => onChange({ tipo_urgencia: e.target.value })} /></label>
    <label className="block min-w-0 text-left"><span className={etiqueta}>ID de servicio</span>
      <input type="text" className={campo} value={valor.id_servicio || ''} onChange={e => onChange({ id_servicio: e.target.value })} /></label>
  </>
}
