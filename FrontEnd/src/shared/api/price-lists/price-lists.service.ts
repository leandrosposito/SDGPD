import { priceListListSchema } from '@sdgpd/contracts'
import type { PriceList } from '@/shared/types/priceList.types'
import { PRICE_LISTS_MOCK_DATA } from '@/data/mock/priceLists.data'
import { httpClient, isHttpService } from '@/shared/api/httpClient'

// ============================================================
// price-lists.service — Listas de precios de la empresa (BE-3, ADR-BE-006).
//
// Solo lectura: son 3 listas de tamaño fijo (MAX_PRICE_LISTS = 50 en el
// contrato), asi que se piden enteras, sin paginar (ADR-BE-004, sub-decision
// 6). Alta/edicion de listas no tiene pantalla todavia (TabPriceLists sigue
// siendo UI sin funcionalidad, PENDIENTES #10).
//
// Transversal (por eso vive en shared/api/): la usan el formulario de
// clientes (clients) y el alta de pedidos (orders).
//
// Con 'price-lists' en VITE_HTTP_SERVICES el wire es el de @sdgpd/contracts
// (GET /api/price-lists -> { items }), validado con su schema; sin el, el
// mock devuelve las 3 listas de data/mock/priceLists.data.ts. Sin empresaId:
// el tenant sale de la sesion (ADR-BE-002).
// ============================================================

export async function fetchPriceLists(
  _empresaId: string,
  signal?: AbortSignal
): Promise<PriceList[]> {
  const raw = await httpClient.request<PriceList[] | { items: unknown }>({
    method: 'GET',
    path: 'price-lists',
    service: 'price-lists',
    signal,
    mock: () => structuredClone(PRICE_LISTS_MOCK_DATA),
  })
  if (!isHttpService('price-lists') && Array.isArray(raw)) return raw
  return priceListListSchema.parse(raw).items.map(list => ({
    id: list.id,
    name: list.name,
    percentBp: list.percentBp,
    version: list.version,
  }))
}
