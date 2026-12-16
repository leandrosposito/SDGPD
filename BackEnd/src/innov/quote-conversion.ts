import { BusinessRuleError, ConflictError } from '../http/errors.ts'

interface ConvertibleQuote {
  status: string
  convertedContractId: string | null
  convertedProjectId: string | null
}

export function assertQuoteConvertible(quote: ConvertibleQuote): void {
  if (quote.convertedContractId || quote.convertedProjectId) {
    throw new ConflictError(
      'quote-already-converted',
      'Este presupuesto ya fue convertido en contrato y proyecto.'
    )
  }
  if (quote.status !== 'approved') {
    throw new BusinessRuleError(
      'quote-not-approved',
      'Solo se pueden convertir presupuestos aprobados.'
    )
  }
}
