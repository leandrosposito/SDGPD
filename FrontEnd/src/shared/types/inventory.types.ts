// ============================================================
// SHARED TYPE DEFINITIONS — Inventory domain
// ============================================================

import type { Branch } from '@/shared/types/session.types'
import type { Supplier } from '@/shared/types/supplier.types'
import type { Money } from '@/shared/utils/money'

export interface ProductLot {
  id: string
  lotNumber: string
  quantity: number
  expirationDate: string
}

// RF-INV-002 (Inventario multi-sucursal): el stock es una entidad aparte
// de InventoryItem, no un array embebido en el producto. Ver
// DECISIONES_TECNICAS.md, E1, para el razonamiento completo (catalogo vs.
// stock tienen ciclos de vida y volumenes distintos; con 50.000 productos
// x 40 sucursales embeber el stock en el producto arrastraria 2.000.000
// de filas solo para pedir el catalogo).
export interface ProductStock {
  productId: InventoryItem['id']
  branchId: Branch['id']
  // Con 'stock' por http (BE-4) `stock` es el DISPONIBLE (fisico - reservado, A2 de
  // PLAN_CONEXION_BE-4.md); en mock no hay reservas y es el fisico de siempre.
  stock: number
  minStock: number
  // Solo con 'stock' por http: el detalle del saldo y lo que hace falta para fijar el minimo y
  // saber si ya hay una solicitud de reposicion abierta.
  physical?: number
  reserved?: number
  balanceVersion?: number | null
  openReplenishmentRequestId?: string | null
}

// Vista compuesta para pantallas que muestran un producto junto con su
// stock en la sucursal activa (ver products.service#getStockedProductsForBranch/
// getLowStockForBranch). No es un tipo nuevo de dominio, es la forma que
// consumen las tabs de inventory que hoy leian stock/minStock directo de
// InventoryItem.
export type StockedInventoryItem = InventoryItem & ProductStock

// NOTA: InventoryItem mezcla datos de mas de un RF del Doc 04 porque el codigo
// unifico visualmente "Productos" e "Inventario" en un unico modulo. No se
// separa la interfaz para no romper a los consumidores existentes; en su
// lugar cada grupo de campos se anota con el RF al que pertenece.
export interface InventoryItem {
  // --- RF-PRD-001 (Maestro de Productos): datos maestros del articulo ---
  id: string
  sku: string
  barcode: string // EAN-13
  name: string
  description?: string
  category: string // referencia a categoria por nombre; RF-CAT-001 (pendiente) definira el arbol real
  unitOfMeasure: string // Unidad de Medida Base (RF-PRD-004 definira conversiones UM)
  status: 'active' | 'inactive'

  // --- RF-INV-001 (Inventario): reposicion — fuera de alcance de RF-PRD-001 ---
  // supplierId: referencia tipada (import de solo tipo, sin import runtime
  // entre modulos), mismo patron que Delivery.orderId: Order['id']. Antes
  // era `supplier: string` con el NOMBRE del proveedor — anti-patron ya
  // senalado en DECISIONES_TECNICAS.md, Opcion A ahora implementada (E3).
  supplierId: Supplier['id']
  lots?: ProductLot[]

  // --- RF-PRI-001 (Precios): costo y margenes — fuera de alcance de RF-PRD-001 ---
  // BE-3 (ADR-BE-006): importes en Money (centavos + moneda), no number. `price` es el
  // precio BASE; las listas de precios (porcentaje sobre la base) lo modifican.
  cost: Money
  price: Money
  // BE-3: alicuota de IVA en basis points (2100 = 21 %). 2100 para los productos existentes.
  taxRateBp: number
  // Concurrencia optimista (ADR-BE-005): solo la trae el backend (BE-3); el mock no la usa.
  version?: number
  wholesaleMargin?: number
  distributorMargin?: number
  retailMargin?: number
}

// AMPLIACION DE MODELO (Tanda 3g, no un refactor — ver DECISIONES_TECNICAS.md):
// `branchId` no existia antes. Un evento de historial es la traza de algo
// que le paso a un producto EN UNA SUCURSAL (un ingreso, un cambio de
// precio efectivo alli, etc.) — mismo criterio de scope que `ProductStock`/
// `PurchaseSuggestion` (E1). Poblado en el mock repartido entre las 3
// sucursales activas (ver `inventory.data.ts`).
export interface ProductHistoryEvent {
  id: string
  date: string
  sku: string
  productName: string
  eventType: string
  description: string
  user: string
  branchId: Branch['id']
}

// AMPLIACION DE MODELO (Tanda 3g, no un refactor): `branchId` no existia
// antes. Un movimiento de stock (ingreso/egreso/ajuste) ocurre fisicamente
// en un deposito concreto — el tipo no lo capturaba, pese a que
// `ProductStock` (la entidad que ese movimiento en teoria afecta) ya es de
// sucursal desde Tanda 2.5 (E1). Poblado en el mock repartido entre las 3
// sucursales activas (ver `inventory.data.ts`).
export interface InventoryMovement {
  id: string
  date: string
  sku: string
  productName: string
  type: 'in' | 'out' | 'adjustment'
  quantity: number
  user: string
  notes: string
  branchId: Branch['id']
}

export interface PurchaseSuggestion {
  id: string
  // productId (O9, DECISIONES_TECNICAS.md): referencia tipada al
  // producto real (InventoryItem), agregada para poder resolver su
  // supplierId al generar una OC — "Generar OC" nunca debe resolver el
  // proveedor por `supplierName` (texto libre, puede no coincidir con
  // ningun Supplier real), siempre por ID (R2).
  productId: InventoryItem['id']
  sku: string
  productName: string
  // supplierName es SOLO de exhibicion (columna "Proveedor" de la
  // tabla) — nunca se usa para resolver el proveedor real al generar
  // la OC, ver TabPurchases.tsx.
  supplierName: string
  // La sugerencia de compra ahora es por sucursal (E1: el stock que la
  // origina es de sucursal, no del producto).
  branchId: Branch['id']
  currentStock: number
  minStock: number
  suggestedQuantity: number
  estimatedCost: number
}

export interface InventoryData {
  items: InventoryItem[]
  movements: InventoryMovement[]
  suggestions: PurchaseSuggestion[]
  history: ProductHistoryEvent[]
}

// Solicitud de reposicion de un producto en una sucursal (BE-4). Una sola abierta
// (`requested`) por producto y sucursal. Reemplaza al estado en memoria del navegador
// (useReplenishmentStore, hallazgo A19).
export interface ReplenishmentRequest {
  id: string
  branchId: Branch['id']
  productId: InventoryItem['id']
  status: 'requested' | 'cancelled' | 'fulfilled'
  version: number
}
