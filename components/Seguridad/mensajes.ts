// Errores de Supabase sobre la verificación en dos pasos, en palabras simples
export function mensajeDosPasos(error: { code?: string; message?: string } | null | undefined) {
  switch (error?.code) {
    case 'mfa_verification_failed':
    case 'mfa_verification_rejected':
      return 'Ese código no es correcto. Escribe el que aparece ahora en tu teléfono.'
    case 'mfa_challenge_expired': return 'El código venció. Escribe el que aparece ahora en tu teléfono.'
    case 'over_request_rate_limit': return 'Demasiados intentos. Espera un minuto y prueba de nuevo.'
    case 'mfa_totp_enroll_not_enabled':
    case 'mfa_totp_verify_not_enabled':
      return 'La verificación en dos pasos está apagada en Supabase.'
    case 'insufficient_aal': return 'Primero entra con el código de tu teléfono.'
    default: return 'No se pudo completar. Revisa tu conexión e intenta de nuevo.'
  }
}
