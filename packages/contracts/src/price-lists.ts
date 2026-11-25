import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { instantSchema } from './time.ts'

/** Basis points de "100 % del precio base": una lista con este valor no cambia el precio (Minorista). */
export const PRICE_LIST_BASE_BP = 10_000
/** Tope de `percentBp` (1000 % del precio base): evita una lista con un typo que multiplique por mil. */
export const PRICE_LIST_MAX_BP = 100_000
/** Tope de listas por empresa. Es un catálogo de tamaño fijo, se devuelve entero sin paginar (ADR-BE-004, sub-decisión 6). */
export const MAX_PRICE_LISTS = 50

const percentBpSchema = z.int().min(1).max(PRICE_LIST_MAX_BP)

/**
 * Lista de precios: entidad de alcance EMPRESA (ADR-BE-006, resolución de la objeción 1). En BE-0..10
 * una lista es un porcentaje sobre el precio base del producto, en basis points: `10000` = 100 %
 * (Minorista), `9000` = 90 % (Mayorista), `8000` = 80 % (Distribuidor). Los precios por producto dentro
 * de una lista quedan para el ADR de RF-PRI.
 */
export const priceListSchema = z
  .object({
    id: idSchema,
    name: z.string(),
    percentBp: percentBpSchema,
    version: versionSchema,
    createdAt: instantSchema,
  })
  .strict()
export type PriceList = z.infer<typeof priceListSchema>

export const createPriceListRequestSchema = z
  .object({ name: z.string().trim().min(1).max(100), percentBp: percentBpSchema })
  .strict()
export type CreatePriceListRequest = z.infer<typeof createPriceListRequestSchema>

export const updatePriceListRequestSchema = createPriceListRequestSchema.extend({ version: versionSchema }).strict()
export type UpdatePriceListRequest = z.infer<typeof updatePriceListRequestSchema>

/** GET /price-lists: todas las de la empresa, por nombre. */
export const priceListListSchema = z.object({ items: z.array(priceListSchema).max(MAX_PRICE_LISTS) }).strict()
export type PriceListList = z.infer<typeof priceListListSchema>

/**
 * Precio de un producto en una lista: `precioBase × percentBp / 10000`, redondeado half-up a centavo
 * (ADR-BE-006, decisión 3). Es la única cuenta de precios del sistema: el servidor la usa para
 * resolver el precio de un pedido (BE-5) y la UI para la vista previa. Usa BigInt para que el producto
 * `centavos × bp` no pierda precisión con importes grandes; rechaza entradas que no son enteros seguros.
 */
export function applyPriceList(baseCents: number, percentBp: number): number {
  if (!Number.isSafeInteger(baseCents) || baseCents < 0) throw new RangeError('el precio base es un entero de centavos no negativo')
  if (!Number.isSafeInteger(percentBp) || percentBp < 0) throw new RangeError('percentBp es un entero no negativo')
  const result = (BigInt(baseCents) * BigInt(percentBp) + 5_000n) / 10_000n
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('el precio resultante excede el entero seguro')
  return Number(result)
}

export const priceListErrorCodes = {
  /** Ya hay una lista de la empresa con ese nombre (se compara sin distinguir mayúsculas). */
  'price-list-name-duplicado': 422,
  /** La empresa llegó a `MAX_PRICE_LISTS`. */
  'price-list-limit': 422,
} as const
export type PriceListErrorCode = keyof typeof priceListErrorCodes
