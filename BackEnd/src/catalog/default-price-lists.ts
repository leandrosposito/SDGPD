import { PRICE_LIST_BASE_BP } from '@sdgpd/contracts'

export type DefaultPriceList = { name: string; percentBp: number }

/**
 * Las 3 listas de precios actuales de cada empresa (ADR-BE-006, resolución de la objeción 1): las que
 * hoy aplica `OrderProductsSection.tsx` con `modifier` 1 / 0.9 / 0.8. Lo siembra `db:seed-dev`; el alta
 * de empresas en producción es un pendiente sin tanda (BackEnd/docs/README.md).
 */
export const DEFAULT_PRICE_LISTS: readonly DefaultPriceList[] = [
  { name: 'Minorista', percentBp: PRICE_LIST_BASE_BP },
  { name: 'Mayorista', percentBp: 9_000 },
  { name: 'Distribuidor', percentBp: 8_000 },
]
