import { passwordSchema } from '@sdgpd/contracts'
import { z } from 'zod'

const schema = z.object({
  companyName: z.string().trim().min(1).max(200),
  companyTimezone: z.string().trim().min(1).max(100).default('America/Argentina/Cordoba'),
  branchName: z.string().trim().min(1).max(200),
  branchCode: z.string().trim().min(1).max(50).transform(value => value.toUpperCase()),
  branchCity: z.string().trim().min(1).max(200),
  branchAddress: z.string().trim().min(1).max(300),
  adminFullName: z.string().trim().min(1).max(200),
  adminEmail: z.string().trim().email().max(320).transform(value => value.toLowerCase()),
  adminPassword: passwordSchema,
})

const ENV_NAMES: Record<string, string> = {
  companyName: 'INITIAL_COMPANY_NAME',
  companyTimezone: 'INITIAL_COMPANY_TIMEZONE',
  branchName: 'INITIAL_BRANCH_NAME',
  branchCode: 'INITIAL_BRANCH_CODE',
  branchCity: 'INITIAL_BRANCH_CITY',
  branchAddress: 'INITIAL_BRANCH_ADDRESS',
  adminFullName: 'INITIAL_ADMIN_FULL_NAME',
  adminEmail: 'INITIAL_ADMIN_EMAIL',
  adminPassword: 'INITIAL_ADMIN_PASSWORD',
}

export type ProductionBootstrapConfig = z.infer<typeof schema>

export function readProductionBootstrapConfig(env: NodeJS.ProcessEnv): ProductionBootstrapConfig {
  const parsed = schema.safeParse({
    companyName: env.INITIAL_COMPANY_NAME,
    companyTimezone: env.INITIAL_COMPANY_TIMEZONE ?? undefined,
    branchName: env.INITIAL_BRANCH_NAME,
    branchCode: env.INITIAL_BRANCH_CODE,
    branchCity: env.INITIAL_BRANCH_CITY,
    branchAddress: env.INITIAL_BRANCH_ADDRESS,
    adminFullName: env.INITIAL_ADMIN_FULL_NAME,
    adminEmail: env.INITIAL_ADMIN_EMAIL,
    adminPassword: env.INITIAL_ADMIN_PASSWORD,
  })

  if (!parsed.success) {
    const invalid = new Set(parsed.error.issues.map(issue => ENV_NAMES[String(issue.path[0])] ?? 'INITIAL_*'))
    throw new Error(`Completa o revisa estas variables de BackEnd/.env: ${[...invalid].join(', ')}`)
  }

  try {
    new Intl.DateTimeFormat('es', { timeZone: parsed.data.companyTimezone }).format(new Date())
  } catch {
    throw new Error('INITIAL_COMPANY_TIMEZONE debe ser una zona horaria IANA válida.')
  }

  return parsed.data
}
