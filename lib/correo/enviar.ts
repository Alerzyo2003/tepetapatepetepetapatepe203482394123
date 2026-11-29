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

let transporte: Transporter | null = null

export const correoConfigurado = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)

function obtenerTransporte(): Transporter {
  if (!correoConfigurado()) throw new Error('El correo no está configurado: faltan las variables SMTP_HOST, SMTP_USER y SMTP_PASS en Vercel.')
  if (!transporte) {
    const port = Number(process.env.SMTP_PORT || 465)
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // Solo si el certificado del servidor de correo no coincide con el dominio (pasa en algunos hosting compartidos)
      ...(process.env.SMTP_TLS_INSECURE === '1' ? { tls: { rejectUnauthorized: false } } : {}),
      // Los hosting compartidos a veces cortan conexiones lentas: tiempos acotados para no colgar la función
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
    })
  }
  return transporte
}

export const remitente = () => process.env.SMTP_FROM || `Clínica Dignidad <${process.env.SMTP_USER}>`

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
    replyTo: process.env.SMTP_REPLY_TO || process.env.SMTP_USER,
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
