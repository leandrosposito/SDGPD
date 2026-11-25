// ============================================================
// SHARED TYPE DEFINITIONS — Listas de precios (BE-3)
// Alcance EMPRESA. En BE-0..10 una lista es un porcentaje sobre el precio
// base del producto, en basis points: 10000 = 100 % (Minorista), 9000 = 90 %
// (Mayorista), 8000 = 80 % (Distribuidor). El precio de un producto en una
// lista es `applyPriceList(precioBase, percentBp)` (@sdgpd/contracts).
// ============================================================

export interface PriceList {
  id: string
  name: string
  percentBp: number
  // Concurrencia optimista (ADR-BE-005): solo la trae el backend (BE-3).
  version?: number
}
