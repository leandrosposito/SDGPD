import { z } from 'zod'
import { idSchema, versionSchema } from './id.ts'
import { moneySchema } from './money.ts'
import { offsetPageSchema } from './pagination.ts'
import { DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT } from './products.ts'
import { offsetListQuerySchema } from './query.ts'
import { SEARCH_MAX_LENGTH } from './suppliers.ts'
import { instantSchema } from './time.ts'

const cuitSchema = z
  .string()
  .trim()
  .regex(/^\d{2}-?\d{8}-?\d$/, 'CUIT inválido')
const textSchema = z.string().trim().max(200)
const emailOrEmptySchema = z.union([z.literal(''), z.string().trim().toLowerCase().pipe(z.email().max(254))])
const nonNegativeMoneySchema = moneySchema.refine(m => m.amount >= 0, { message: 'el importe no puede ser negativo', path: ['amount'] })

/**
 * Cliente (maestro de `ClientAccount`, sin `empresaId`: ADR-BE-002). NO lleva `transactions` embebidas
 * (decisión del plan de BE-3) ni los campos derivados de la cuenta corriente (`totalDebit`, `totalCredit`,
 * `currentBalance`, `daysOverdue`, `status`): salen de movimientos de cuenta que no existen hasta BE-9.
 * `creditLimit` es `Money`; `priceListId` reemplaza al texto `priceList` ('Mayorista').
 */
export const clientSchema = z
  .object({
    id: idSchema,
    clientName: z.string(),
    tradeName: z.string(),
    cuit: z.string(),
    address: z.string(),
    phone: z.string(),
    email: z.string(),
    zone: z.string(),
    sellerName: z.string(),
    creditLimit: moneySchema,
    priceListId: idSchema,
    saleCondition: z.string(),
    ivaCondition: z.string(),
    googleMapsLink: z.string(),
    deliveryAddressSameAsFiscal: z.boolean(),
    deliveryAddress: z.string(),
    deliveryReferences: z.string(),
    businessCategory: z.string(),
    notes: z.string(),
    isActive: z.boolean(),
    version: versionSchema,
    createdAt: instantSchema,
  })
  .strict()
export type Client = z.infer<typeof clientSchema>

const clientFields = {
  clientName: textSchema.min(1),
  tradeName: textSchema,
  cuit: cuitSchema,
  address: textSchema,
  phone: z.string().trim().max(50),
  email: emailOrEmptySchema,
  zone: textSchema,
  sellerName: textSchema,
  creditLimit: nonNegativeMoneySchema,
  priceListId: idSchema,
  saleCondition: textSchema,
  ivaCondition: textSchema,
  googleMapsLink: z.string().trim().max(500),
  deliveryAddressSameAsFiscal: z.boolean(),
  deliveryAddress: textSchema,
  deliveryReferences: z.string().trim().max(500),
  businessCategory: textSchema,
  notes: z.string().trim().max(1000),
}

/** POST /clients: razón social, CUIT y lista de precios obligatorios; el resto, vacío (y sin límite de crédito) por defecto. */
export const createClientRequestSchema = z
  .object({
    clientName: clientFields.clientName,
    cuit: clientFields.cuit,
    priceListId: clientFields.priceListId,
    tradeName: clientFields.tradeName.default(''),
    address: clientFields.address.default(''),
    phone: clientFields.phone.default(''),
    email: clientFields.email.default(''),
    zone: clientFields.zone.default(''),
    sellerName: clientFields.sellerName.default(''),
    creditLimit: clientFields.creditLimit.default({ amount: 0, currency: 'ARS' }),
    saleCondition: clientFields.saleCondition.default(''),
    ivaCondition: clientFields.ivaCondition.default(''),
    googleMapsLink: clientFields.googleMapsLink.default(''),
    deliveryAddressSameAsFiscal: clientFields.deliveryAddressSameAsFiscal.default(true),
    deliveryAddress: clientFields.deliveryAddress.default(''),
    deliveryReferences: clientFields.deliveryReferences.default(''),
    businessCategory: clientFields.businessCategory.default(''),
    notes: clientFields.notes.default(''),
  })
  .strict()
export type CreateClientRequest = z.infer<typeof createClientRequestSchema>

/** PUT /clients/{id}: edición parcial con la versión leída. El estado cambia con activate/deactivate. */
export const updateClientRequestSchema = z.object(clientFields).partial().extend({ version: versionSchema }).strict()
export type UpdateClientRequest = z.infer<typeof updateClientRequestSchema>

/** GET /clients: lista blanca. `search` busca en razón social, nombre de fantasía y CUIT. */
export const clientListQuerySchema = offsetListQuerySchema({
  sortFields: ['clientName', 'cuit', 'zone'],
  defaultSort: 'clientName',
  filters: {
    search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH),
    isActive: z.enum(['true', 'false']).transform(v => v === 'true'),
    zone: z.string().min(1).max(200),
    priceListId: idSchema,
  },
})
export type ClientListQuery = z.infer<typeof clientListQuerySchema>

export const clientPageSchema = offsetPageSchema(clientSchema)
export type ClientPage = z.infer<typeof clientPageSchema>

/** GET /clients/search (ADR-016, punto 2): búsqueda acotada para el selector del pedido. `isActive` es parámetro. */
export const clientSearchQuerySchema = z
  .object({
    q: z.string().trim().max(SEARCH_MAX_LENGTH).optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform(v => v === 'true')
      .optional(),
    limit: z.coerce.number().int().min(1).max(MAX_SEARCH_LIMIT).default(DEFAULT_SEARCH_LIMIT),
  })
  .strict()
export type ClientSearchQuery = z.infer<typeof clientSearchQuerySchema>

export const clientSearchResultSchema = z.object({ items: z.array(clientSchema).max(MAX_SEARCH_LIMIT) }).strict()
export type ClientSearchResult = z.infer<typeof clientSearchResultSchema>

export const clientErrorCodes = {
  /** El `priceListId` no es una lista de precios de la empresa. */
  'invalid-price-list': 422,
} as const
export type ClientErrorCode = keyof typeof clientErrorCodes
