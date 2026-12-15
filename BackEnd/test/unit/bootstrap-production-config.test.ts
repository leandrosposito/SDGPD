import { describe, expect, it } from 'vitest'
import { readProductionBootstrapConfig } from '../../scripts/db/bootstrap-production-config.ts'

const input: NodeJS.ProcessEnv = {
  INITIAL_COMPANY_NAME: '  INNOV  ',
  INITIAL_BRANCH_NAME: ' Casa Central ',
  INITIAL_BRANCH_CODE: 'cc',
  INITIAL_BRANCH_CITY: 'Córdoba',
  INITIAL_BRANCH_ADDRESS: 'Av. Ejemplo 123',
  INITIAL_ADMIN_FULL_NAME: ' Leandro ',
  INITIAL_ADMIN_EMAIL: ' ADMIN@EXAMPLE.COM ',
  INITIAL_ADMIN_PASSWORD: 'correct horse battery staple',
}

describe('readProductionBootstrapConfig', () => {
  it('normaliza los campos identificadores y aplica la zona horaria predeterminada', () => {
    expect(readProductionBootstrapConfig(input)).toMatchObject({
      companyName: 'INNOV',
      companyTimezone: 'America/Argentina/Cordoba',
      branchCode: 'CC',
      adminEmail: 'admin@example.com',
      adminFullName: 'Leandro',
    })
  })

  it('informa variables faltantes sin incluir valores sensibles en el error', () => {
    const env = { ...input, INITIAL_ADMIN_PASSWORD: 'short' }
    let message = ''
    try {
      readProductionBootstrapConfig(env)
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain('INITIAL_ADMIN_PASSWORD')
    expect(message).not.toContain('short')
  })

  it('rechaza zonas horarias que no sean IANA', () => {
    expect(() => readProductionBootstrapConfig({ ...input, INITIAL_COMPANY_TIMEZONE: 'not/a-zone' })).toThrow(
      'INITIAL_COMPANY_TIMEZONE debe ser una zona horaria IANA válida.',
    )
  })
})
