export interface EmailDispatchRequest {
  to: string
  subject: string
  text: string
  html?: string
}

export interface EmailDispatchResult {
  sent: boolean
  reason?: string
}

export interface CommunicationsPort {
  isSmtpConfigured(): boolean
  getStatus(): {
    smtpConfigured: boolean
    missingEnv: string[]
  }
  sendEmail(req: EmailDispatchRequest): Promise<EmailDispatchResult>
}

export class EnvCommunicationsAdapter implements CommunicationsPort {
  private readonly requiredKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']

  isSmtpConfigured(): boolean {
    return this.requiredKeys.every(k => Boolean(process.env[k]?.trim()))
  }

  getStatus() {
    const missingEnv = this.requiredKeys.filter(k => !process.env[k]?.trim())
    return {
      smtpConfigured: missingEnv.length === 0,
      missingEnv,
    }
  }

  sendEmail(req: EmailDispatchRequest): Promise<EmailDispatchResult> {
    if (!req.to.trim()) {
      return Promise.resolve({ sent: false, reason: 'El destinatario es obligatorio.' })
    }
    if (!this.isSmtpConfigured()) {
      return Promise.resolve({
        sent: false,
        reason: `SMTP no configurado. Variables faltantes: ${this.getStatus().missingEnv.join(', ')}`,
      })
    }
    // No se simula envio sin transporte SMTP instalado (nodemailer);
    // cuando se agregue el paquete SMTP, se conecta aqui sin tocar los modulos.
    return Promise.resolve({
      sent: false,
      reason: 'Credenciales SMTP detectadas, pendiente instalar paquete de transporte (nodemailer) en BackEnd.',
    })
  }
}
