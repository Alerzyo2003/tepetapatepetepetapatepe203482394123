'use client'
// Registra quién abre cada ficha (función abrir_ficha). A un doctor, si el paciente no es suyo, le pide antes el motivo.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRole } from '@/app/hooks/useRole'

export type AccesoFicha = 'revisando' | 'permitido' | 'pide_motivo'

export function useAccesoFicha(pacienteId: string) {
  const { rol } = useRole()
  const [resultado, setResultado] = useState<{ id: string; acceso: AccesoFicha } | null>(null)

  useEffect(() => {
    if (!pacienteId) return
    let vivo = true
    supabase.rpc('abrir_ficha', { p_paciente_id: pacienteId }).then(({ data, error }) => {
      if (!vivo) return
      // Si el registro falla no se impide atender: queda el error en la consola
      if (error) console.error('No se pudo registrar la apertura de la ficha:', error.message)
      setResultado({ id: pacienteId, acceso: data?.pide_motivo ? 'pide_motivo' : 'permitido' })
    })
    return () => { vivo = false }
  }, [pacienteId])

  // Devuelve el mensaje de error, o null si la ficha se abrió
  const abrirConMotivo = useCallback(async (motivo: string) => {
    const { data, error } = await supabase.rpc('abrir_ficha', { p_paciente_id: pacienteId, p_motivo: motivo })
    if (error || !data?.permitido) {
      if (error) console.error('No se pudo registrar el motivo:', error.message)
      return 'No se pudo guardar el motivo. Revisa tu conexión e intenta de nuevo.'
    }
    setResultado({ id: pacienteId, acceso: 'permitido' })
    return null
  }, [pacienteId])

  const actual = resultado?.id === pacienteId ? resultado.acceso : 'revisando'
  // Solo a los doctores se les puede pedir el motivo: el resto no espera la respuesta
  const acceso: AccesoFicha = actual === 'revisando' && rol && rol !== 'DENTISTA' ? 'permitido' : actual
  return { acceso, abrirConMotivo }
}
