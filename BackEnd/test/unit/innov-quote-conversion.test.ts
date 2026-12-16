import { describe, expect, it } from 'vitest'
import { BusinessRuleError, ConflictError } from '../../src/http/errors.ts'
import { assertQuoteConvertible } from '../../src/innov/quote-conversion.ts'

describe('quote conversion rules', () => {
  it('requires an approved quote', () => {
    expect(() =>
      assertQuoteConvertible({
        status: 'draft',
        convertedContractId: null,
        convertedProjectId: null,
      })
    ).toThrow(BusinessRuleError)
  })

  it('rejects quotes already linked to a contract or project', () => {
    expect(() =>
      assertQuoteConvertible({
        status: 'approved',
        convertedContractId: null,
        convertedProjectId: 'project-1',
      })
    ).toThrow(ConflictError)
  })

  it('allows an approved quote without previous conversion links', () => {
    expect(() =>
      assertQuoteConvertible({
        status: 'approved',
        convertedContractId: null,
        convertedProjectId: null,
      })
    ).not.toThrow()
  })
})
