// Envío de correos por SMTP con la casilla de la clínica (Benzahosting / cPanel).
// SOLO servidor: usa las credenciales SMTP_* guardadas como variables de entorno en Vercel.
//   SMTP_HOST   ej: mail.clinicadignidad.cl
//   SMTP_PORT   465 (SSL) o 587 (STARTTLS). Por defecto 465
//   SMTP_USER   ej: citas@clinicadignidad.cl
//   SMTP_PASS   contraseña de la casilla
//   SMTP_FROM   opcional, ej: "Clínica Dignidad <citas@clinicadignidad.cl>"
//   SMTP_TLS_INSECURE  opcional, "1" solo si el certificado del servidor de correo da error
// Interruptores:
//   CORREOS_AUTOMATICOS  "1" activa el recordatorio diario y la confirmación al agendar. Sin esto, solo se envía a mano.
//   CORREO_SOLO_A        modo prueba: lista de correos separados por coma. Si existe, NINGÚN correo sale a otra dirección.
import nodemailer, { type Transporter } from 'nodemailer'
import { LOGO_BASE64, LOGO_CID } from './logo'
import { clinicaActual } from '@/lib/saas/servidor'
import { esPiloto, marca } from '@/lib/saas/marca'

// Multi-clínica: la casilla SMTP_* es de la clínica piloto. Las demás salen desde la casilla de la plataforma
// (SAAS_SMTP_HOST, SAAS_SMTP_PORT, SAAS_SMTP_USER, SAAS_SMTP_PASS, SAAS_SMTP_FROM), con su propio nombre y respuesta a su
// correo. Si la plataforma no tiene casilla, las demás clínicas no envían: nunca se usa el correo de la piloto por ellas.

const transportes = new Map<string, Transporter>()
const casilla = () => {
  const e = process.env
  return esPiloto(clinicaActual())
    ? { clave: 'piloto', host: e.SMTP_HOST, port: Number(e.SMTP_PORT || 465), user: e.SMTP_USER, pass: e.SMTP_PASS, from: e.SMTP_FROM }
    : { clave: 'saas', host: e.SAAS_SMTP_HOST, port: Number(e.SAAS_SMTP_PORT || 465), user: e.SAAS_SMTP_USER, pass: e.SAAS_SMTP_PASS, from: e.SAAS_SMTP_FROM }
}

export const correoConfigurado = () => { const c = casilla(); return !!(c.host && c.user && c.pass) }
export const casillaActual = () => casilla().user || null

function obtenerTransporte(): Transporter {
  const c = casilla()
  if (!correoConfigurado()) throw new Error('El correo no está configurado: faltan las variables SMTP en Vercel.')
  let t = transportes.get(c.clave)
  if (!t) {
    t = nodemailer.createTransport({
      host: c.host,
      port: c.port,
      secure: c.port === 465,
      auth: { user: c.user, pass: c.pass },
      // Solo si el certificado del servidor de correo no coincide con el dominio (pasa en algunos hosting compartidos)
      ...(c.clave === 'piloto' && process.env.SMTP_TLS_INSECURE === '1' ? { tls: { rejectUnauthorized: false } } : {}),
      // Los hosting compartidos a veces cortan conexiones lentas: tiempos acotados para no colgar la función
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
    })
    transportes.set(c.clave, t)
  }
  return t
}

// nodemailer arma la cabecera: un nombre de clínica con comillas o comas no la rompe
export const remitente = () => {
  const c = casilla()
  if (c.clave === 'piloto') return c.from || { name: marca().nombre, address: c.user! }
  return { name: marca().nombre, address: c.from || c.user! }
}

export const emailValido = (e?: string | null) => !!e && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim())

export const automaticosActivos = () => process.env.CORREOS_AUTOMATICOS === '1'
export const listaPrueba = () => (process.env.CORREO_SOLO_A || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
// En modo prueba solo se permite enviar a los correos de la lista
export const destinoPermitido = (email: string) => { const l = listaPrueba(); return !l.length || l.includes(email.trim().toLowerCase()) }

export interface Adjunto { filename: string; content: Buffer; contentType?: string }

export async function enviarCorreo(opts: { para: string; asunto: string; html: string; texto: string; adjuntos?: Adjunto[] }) {
  if (!destinoPermitido(opts.para)) throw new Error(`Modo prueba: solo se permite enviar a ${listaPrueba().join(', ')}`)
  const t = obtenerTransporte()
  const info = await t.sendMail({
    from: remitente(),
    to: opts.para.trim(),
    replyTo: esPiloto(clinicaActual()) ? process.env.SMTP_REPLY_TO || process.env.SMTP_USER : marca().correo || undefined,
    subject: opts.asunto,
    html: opts.html,
    text: opts.texto,
    // El logo va incrustado en el correo (no depende de que el paciente "permita imágenes" de un sitio externo)
    attachments: [
      ...(opts.html.includes(`cid:${LOGO_CID}`) ? [{ filename: 'logo.png', content: Buffer.from(LOGO_BASE64, 'base64'), contentType: 'image/png', cid: LOGO_CID, contentDisposition: 'inline' as const }] : []),
      ...(opts.adjuntos || []),
    ],
  })
  return info.messageId as string
}
