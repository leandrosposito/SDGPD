// ============================================================
// quoteCalculations — Calculos puros de conceptos, descuentos,
// impuestos y totales de presupuestos. Testeable con `node --test`.
// ============================================================

export interface QuoteLineInputCalc {
  id?: string
  name: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  discountPercent: number
}

export interface ComputedQuoteLine extends QuoteLineInputCalc {
  id: string
  subtotal: number
}

export interface ComputedQuoteTotals {
  items: ComputedQuoteLine[]
  subtotal: number
  discountTotal: number
  taxAmount: number
  total: number
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

export function computeQuoteTotals(
  rawItems: readonly QuoteLineInputCalc[],
  taxRatePercent: number
): ComputedQuoteTotals {
  let subtotal = 0
  let discountTotal = 0

  const items: ComputedQuoteLine[] = rawItems.map((item, idx) => {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0
    const unitPrice = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0
    const discountPct = Number.isFinite(item.discountPercent)
      ? Math.min(100, Math.max(0, item.discountPercent))
      : 0

    const gross = roundMoney(qty * unitPrice)
    const lineDiscount = roundMoney(gross * (discountPct / 100))
    const lineSubtotal = roundMoney(gross - lineDiscount)

    subtotal = roundMoney(subtotal + gross)
    discountTotal = roundMoney(discountTotal + lineDiscount)

    return {
      ...item,
      id: item.id || `qi-${Date.now()}-${idx}`,
      quantity: qty,
      unitPrice,
      discountPercent: discountPct,
      subtotal: lineSubtotal,
    }
  })

  const net = roundMoney(subtotal - discountTotal)
  const cleanTaxPct = Number.isFinite(taxRatePercent)
    ? Math.min(100, Math.max(0, taxRatePercent))
    : 0
  const taxAmount = roundMoney(net * (cleanTaxPct / 100))
  const total = roundMoney(net + taxAmount)

  return { items, subtotal, discountTotal, taxAmount, total }
}
