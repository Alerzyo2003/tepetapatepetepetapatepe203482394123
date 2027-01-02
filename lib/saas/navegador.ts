// Clínica de la sesión en el navegador, para el código que no es un componente (mensajes, PDF, subida de archivos).
import { fuenteDeMarca } from './marca'
import type { Clinica } from './suscripcion'

let actual: Clinica | null = null
if (typeof window !== 'undefined') fuenteDeMarca(() => actual)
export const ponerClinica = (c: Clinica | null) => { actual = c }

// Los canales de tiempo real se comparten por nombre en todo el proyecto: cada clínica usa los suyos
export const canalClinica = (nombre: string) => (actual ? `${nombre}:${actual.id}` : nombre)
// Los archivos nuevos van en la carpeta de la clínica: las reglas de Storage miran ese primer tramo
export const rutaClinica = (ruta: string) => (actual ? `${actual.id}/${ruta}` : ruta)
