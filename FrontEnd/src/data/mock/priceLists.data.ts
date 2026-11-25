// ============================================================
// MOCK DATA — Listas de precios (BE-3, ADR-BE-006 resolucion de la
// objeción 1). Las 3 listas que hasta BE-2 estaban escritas a mano en
// OrderProductsSection (modifier 1 / 0.9 / 0.8) y en el select de
// ClientCommercialTab: ahora son una entidad de la EMPRESA, un porcentaje
// sobre el precio base en basis points (10000 = 100 %). Son las mismas que
// siembra el backend (BackEnd/src/catalog/default-price-lists.ts), con ids
// de mock (el backend usa UUID).
// ============================================================

import type { PriceList } from '@/shared/types/priceList.types'

export const MOCK_PRICE_LIST_IDS = {
  minorista: 'pl-minorista',
  mayorista: 'pl-mayorista',
  distribuidor: 'pl-distribuidor',
} as const

export const PRICE_LISTS_MOCK_DATA: PriceList[] = [
  { id: MOCK_PRICE_LIST_IDS.distribuidor, name: 'Distribuidor', percentBp: 8_000 },
  { id: MOCK_PRICE_LIST_IDS.mayorista, name: 'Mayorista', percentBp: 9_000 },
  { id: MOCK_PRICE_LIST_IDS.minorista, name: 'Minorista', percentBp: 10_000 },
]
