// Columnas del paciente que usan la agenda, los buscadores y el listado. Antes se pedía la ficha entera (*) en cada fila.
// Solo van columnas que la app ya pedía por su nombre en otras pantallas.
export const COLUMNAS_PACIENTE = 'id, nombre, apellido, rut, telefono, email, sexo, fecha_nacimiento, prevision, poliza, tipo_urgencia, id_servicio, tramo_fonasa, tipo_paciente, activo, motivo_deshabilitado, no_recibir_avisos, saldo_a_favor'
export const CITA_CON_PACIENTE = `*, pacientes(${COLUMNAS_PACIENTE})` as const
