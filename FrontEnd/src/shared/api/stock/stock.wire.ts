import {
  type InventoryMovement as MovementWire,
  type PurchaseSuggestion as PurchaseSuggestionWire,
  type StockAggregates as StockAggregatesWire,
  type StockItem as StockItemWire,
  type StockLot as StockLotWire,
} from '@sdgpd/contracts'
import type {
  InventoryMovement,
  ProductLot,
  PurchaseSuggestion,
  StockedInventoryItem,
} from '@/shared/types/inventory.types'
import type { StockAggregates } from '@/shared/api/products/products.types'
import { asBranchId } from '@/shared/types/ids.types'
import { moneyFromNumber, moneyFromWire, moneyToNumber } from '@/shared/utils/money'

// ============================================================
// stock.wire — BE-4 (PLAN_CONEXION_BE-4.md). Traduce el wire de `@sdgpd/contracts` (stock.ts) al
// dominio del frontend. Es PURO (sin httpClient ni import.meta.env) para poder ejercitarlo con
// `node` (scripts/smoke/be-4.smoke.mjs). Los caminos http que lo usan viven en
// products.service.ts, movements.service.ts, purchase-suggestions.service.ts y replenishment.
// ============================================================

// Un renglon de GET /stock como fila de Stock Actual / Bajo Stock Minimo.
// - `stock` es el DISPONIBLE (A2): fisico - reservado. Hasta BE-5 los dos coinciden.
// - StockItem no trae proveedor, precio de venta, alicuota ni descripcion (solo lo que la fila de
//   stock necesita, C5): se completan con valores neutros. La edicion NO usa esta fila: pide el
//   producto completo con getProductById (InventoryPage).
export function stockedItemFromWire(item: StockItemWire): StockedInventoryItem {
  const cost = moneyFromWire(item.cost)
  return {
    id: item.productId,
    sku: item.sku,
    barcode: item.barcode,
    name: item.name,
    category: item.category,
    unitOfMeasure: item.unitOfMeasure,
    status: item.productStatus,
    supplierId: '',
    cost,
    price: moneyFromNumber(0, cost.moneda),
    taxRateBp: 0,
    productId: item.productId,
    branchId: asBranchId(item.branchId),
    stock: item.available,
    minStock: item.minStock,
    physical: item.physical,
    reserved: item.reserved,
    balanceVersion: item.balanceVersion,
    openReplenishmentRequestId: item.openReplenishmentRequestId,
  }
}

export function stockAggregatesFromWire(aggregates: StockAggregatesWire): StockAggregates {
  return {
    totalProducts: aggregates.totalProducts,
    lowStock: aggregates.lowStockCount,
    outOfStock: aggregates.outOfStockCount,
    totalValue: 0,
    valueByCurrency: aggregates.valueByCurrency.map(moneyFromWire),
  }
}

// Texto del lote tecnico "sin lote" (ADR-BE-009, sub-decision 2).
export const UNLABELED_LOT_LABEL = 'Sin lote'

// Un lote como lo muestra ProductLotsPanel. `expirationDate` vacio = sin vencimiento (el panel lo
// muestra como "—" y no lo marca vencido).
export function lotFromWire(lot: StockLotWire): ProductLot {
  return {
    id: lot.id,
    lotNumber: lot.isUnlabeled ? UNLABELED_LOT_LABEL : lot.lotNumber,
    quantity: lot.quantity,
    expirationDate: lot.expirationDate ?? '',
  }
}

// A3 (supuesto revisable): el kardex trae movimientos que no cambian el fisico (reservas). Se
// muestran solo si cambian algo que el usuario ve en la tabla: el fisico, el reservado, el
// transito de devolucion o la cuarentena. Si todo vale 0, se oculta.
export function isVisibleMovement(m: MovementWire): boolean {
  return (
    m.physicalDelta !== 0 ||
    m.reservedDelta !== 0 ||
    m.returnTransitDelta !== 0 ||
    m.quarantineDelta !== 0
  )
}

// La tabla del front tiene tres tipos (ingreso / egreso / ajuste) y una cantidad sin signo.
// - kind 'adjustment' -> ajuste;
// - si no, el signo del fisico decide ingreso o egreso; un movimiento que solo mueve reservado o
//   cuarentena (fisico 0) se muestra como ajuste con esa cantidad.
export function movementFromWire(m: MovementWire): InventoryMovement {
  const delta =
    m.physicalDelta !== 0
      ? m.physicalDelta
      : m.reservedDelta !== 0
        ? m.reservedDelta
        : m.returnTransitDelta !== 0
          ? m.returnTransitDelta
          : m.quarantineDelta
  const type: InventoryMovement['type'] =
    m.kind === 'adjustment' || m.physicalDelta === 0 ? 'adjustment' : delta > 0 ? 'in' : 'out'
  return {
    id: m.id,
    date: m.occurredAt,
    sku: m.sku,
    productName: m.productName,
    type,
    quantity: Math.abs(delta),
    user: m.userName,
    notes: m.notes,
    branchId: asBranchId(m.branchId),
  }
}

export function purchaseSuggestionFromWire(s: PurchaseSuggestionWire): PurchaseSuggestion {
  return {
    id: `${s.branchId}:${s.productId}`,
    productId: s.productId,
    sku: s.sku,
    productName: s.productName,
    supplierName: s.supplierName,
    branchId: asBranchId(s.branchId),
    currentStock: s.currentStock,
    minStock: s.minStock,
    suggestedQuantity: s.suggestedQuantity,
    estimatedCost: moneyToNumber(moneyFromWire(s.estimatedCost)),
  }
}

// Campos de orden: el contrato de GET /stock admite name, sku, category, physical y available.
// 'stock' del front es el disponible; 'minStock' y 'deficit' no existen en el servidor (caen al
// orden por defecto, `name`).
export function stockWireSortField(
  field: string | undefined
): 'name' | 'sku' | 'available' | undefined {
  if (field === 'name' || field === 'sku') return field
  if (field === 'stock') return 'available'
  return undefined
}
