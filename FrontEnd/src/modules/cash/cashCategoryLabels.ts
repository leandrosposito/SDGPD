import type { TransactionCategory } from '@/shared/types/cash.types'
import type { BadgeVariant } from '@/shared/components/ui/Badge'

// Etiqueta y variante de cada categoria de caja. Un solo lugar: lo usan la tabla del Libro Diario
// y el widget "Analisis de Gastos" (antes ese widget mostraba el codigo crudo: supplier, advance...).

const CASH_CATEGORIES: Record<TransactionCategory, { label: string; variant: BadgeVariant }> = {
  sale: { label: 'Venta', variant: 'success' },
  collection: { label: 'Cobranza', variant: 'success' },
  supplier: { label: 'Proveedor', variant: 'danger' },
  expense: { label: 'Gasto', variant: 'danger' },
  advance: { label: 'Anticipo', variant: 'warning' },
  cobro: { label: 'Cobro a Cliente', variant: 'success' },
  anticipo_ingreso: { label: 'Anticipo Recibido', variant: 'warning' },
  aporte: { label: 'Aporte de Capital', variant: 'success' },
  otros_ingresos: { label: 'Otros Ingresos', variant: 'success' },
  gasto: { label: 'Gasto Operativo', variant: 'danger' },
  pago_proveedor: { label: 'Pago a Proveedor', variant: 'danger' },
  retiro: { label: 'Retiro Dueño', variant: 'danger' },
  anticipo_egreso: { label: 'Anticipo Otorgado', variant: 'warning' },
  otros_egresos: { label: 'Otros Egresos', variant: 'danger' },
}

function isTransactionCategory(value: string): value is TransactionCategory {
  return Object.prototype.hasOwnProperty.call(CASH_CATEGORIES, value)
}

// Acepta un string porque el agregado del servicio agrupa por el codigo tal cual; si llega uno
// desconocido, se muestra el codigo en vez de romper.
export function getCashCategoryDisplay(category: string): {
  label: string
  variant: BadgeVariant
} {
  return isTransactionCategory(category)
    ? CASH_CATEGORIES[category]
    : { label: category, variant: 'neutral' }
}
