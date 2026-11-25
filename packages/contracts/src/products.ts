import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { type Money, moneySchema } from './money.ts'
import { offsetPageSchema } from './pagination.ts'
import { offsetListQuerySchema } from './query.ts'
import { SEARCH_MAX_LENGTH } from './suppliers.ts'
import { instantSchema } from './time.ts'

/** Alícuota de IVA por defecto de un producto: 21 % en basis points (ADR-BE-006, sub-decisión 1). */
export const DEFAULT_TAX_RATE_BP = 2_100
/** Tope y valor por defecto de `limit` en la búsqueda de selector (ADR-016: máximo 50, por defecto 20). */
export const MAX_SEARCH_LIMIT = 50
export const DEFAULT_SEARCH_LIMIT = 20

export const PRODUCT_STATUSES = ['active', 'inactive'] as const
export const productStatusSchema = z.enum(PRODUCT_STATUSES)
export type ProductStatus = z.infer<typeof productStatusSchema>

const nonNegativeMoneySchema = moneySchema.refine(m => m.amount >= 0, { message: 'el importe no puede ser negativo', path: ['amount'] })
const taxRateBpSchema = z.int().min(0).max(10_000)
/** SKU canónico: sin espacios en los extremos y en mayúsculas (un identificador editable y único por empresa). */
const skuSchema = z
  .string()
  .trim()
  .transform(s => s.toUpperCase())
  .pipe(
    z
      .string()
      .min(1)
      .max(50)
      .regex(/^[A-Z0-9][A-Z0-9._-]*$/, 'SKU inválido'),
  )

/**
 * Producto (maestro de `InventoryItem`, RF-PRD-001 y RF-PRI-001; sin `empresaId`: ADR-BE-002). No
 * incluye el stock ni los lotes (BE-4) ni los márgenes por tramo: las listas de precios los reemplazan.
 * `cost` y `price` son `Money` (ADR-BE-006); `price` es el precio BASE, el que modifica cada lista.
 */
export const productSchema = z
  .object({
    id: idSchema,
    sku: z.string(),
    barcode: z.string(),
    name: z.string(),
    description: z.string(),
    category: z.string(),
    unitOfMeasure: z.string(),
    status: productStatusSchema,
    supplierId: idSchema,
    cost: moneySchema,
    price: moneySchema,
    /** Alícuota de IVA en basis points (`2100` = 21 %). */
    taxRateBp: taxRateBpSchema,
    version: versionSchema,
    createdAt: instantSchema,
  })
  .strict()
export type Product = z.infer<typeof productSchema>

const productFields = {
  sku: skuSchema,
  barcode: z.string().trim().max(50),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000),
  category: z.string().trim().min(1).max(100),
  unitOfMeasure: z.string().trim().min(1).max(50),
  supplierId: idSchema,
  cost: nonNegativeMoneySchema,
  price: nonNegativeMoneySchema,
  taxRateBp: taxRateBpSchema,
}

function sameCurrency(v: { cost: Money; price: Money }): boolean {
  return v.cost.currency === v.price.currency
}
const SAME_CURRENCY = { message: 'costo y precio van en la misma moneda', path: ['price', 'currency'] }

/** POST /products: nace `active` salvo que se diga otra cosa; `taxRateBp` es 2100 si no viene. */
export const createProductRequestSchema = z
  .object({
    ...productFields,
    barcode: productFields.barcode.default(''),
    description: productFields.description.default(''),
    taxRateBp: taxRateBpSchema.default(DEFAULT_TAX_RATE_BP),
    status: productStatusSchema.default('active'),
  })
  .strict()
  .refine(sameCurrency, SAME_CURRENCY)
export type CreateProductRequest = z.infer<typeof createProductRequestSchema>

/** PUT /products/{id}: reemplaza los campos de edición, con la versión leída. El estado cambia con activate/deactivate. */
export const updateProductRequestSchema = z
  .object({ ...productFields, version: versionSchema })
  .strict()
  .refine(sameCurrency, SAME_CURRENCY)
export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>

/** POST /products/{id}/activate y /deactivate llevan solo `{ version }` (`versionRequestSchema` de vehicles.ts). */

/** GET /products: lista blanca. `search` busca en SKU, nombre y código de barras. */
export const productListQuerySchema = offsetListQuerySchema({
  sortFields: ['sku', 'name', 'category', 'price'],
  defaultSort: 'name',
  filters: {
    search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
    status: productStatusSchema,
    category: z.string().min(1).max(100),
    supplierId: idSchema,
  },
})
export type ProductListQuery = z.infer<typeof productListQuerySchema>

export const productPageSchema = offsetPageSchema(productSchema)
export type ProductPage = z.infer<typeof productPageSchema>

/**
 * GET /products/search (ADR-016, punto 2): la búsqueda acotada que reemplaza al "catálogo completo" de
 * los selectores. Sin `total` ni página: `limit` hasta MAX_SEARCH_LIMIT, ordenada por nombre.
 * `status` es parámetro a propósito: el alta pide `active`, una pantalla de administración pide todos.
 */
export const productSearchQuerySchema = z
  .object({
    q: z.string().trim().max(SEARCH_MAX_LENGTH).optional(),
    status: productStatusSchema.optional(),
    limit: z.coerce.number().int().min(1).max(MAX_SEARCH_LIMIT).default(DEFAULT_SEARCH_LIMIT),
  })
  .strict()
export type ProductSearchQuery = z.infer<typeof productSearchQuerySchema>

export const productSearchResultSchema = z.object({ items: z.array(productSchema).max(MAX_SEARCH_LIMIT) }).strict()
export type ProductSearchResult = z.infer<typeof productSearchResultSchema>

export const productErrorCodes = {
  /** Otro producto de la empresa tiene el mismo SKU. */
  'sku-duplicado': 422,
  /** El `supplierId` no es un proveedor de la empresa. */
  'invalid-supplier': 422,
} as const
export type ProductErrorCode = keyof typeof productErrorCodes
