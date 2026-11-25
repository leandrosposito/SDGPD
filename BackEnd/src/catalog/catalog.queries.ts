import type { Client, Money, PriceList, Product } from '@sdgpd/contracts'
import type { InferSelectModel } from 'drizzle-orm'
import { auditedEntity } from '../db/command.ts'
import { clients, priceLists, products } from '../db/schema/index.ts'
import { toInstant } from '../settings/identity.queries.ts'

/** Entidades auditadas del catálogo de BE-3 (ADR-BE-005 › Auditoría). */
export const priceListEntity = auditedEntity(priceLists, 'price-list')
export const productEntity = auditedEntity(products, 'product')
export const clientEntity = auditedEntity(clients, 'client')

/** Importe del contrato: centavos enteros más la moneda de la fila (ADR-BE-006, sub-decisión 3). */
export function toMoney(amount: number, currency: string): Money {
  return { amount, currency }
}

export function toPriceList(row: InferSelectModel<typeof priceLists>): PriceList {
  return { id: row.id, name: row.name, percentBp: row.percentBp, version: row.version, createdAt: toInstant(row.createdAt) }
}

export function toProduct(row: InferSelectModel<typeof products>): Product {
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    description: row.description,
    category: row.category,
    unitOfMeasure: row.unitOfMeasure,
    status: row.status,
    supplierId: row.supplierId,
    cost: toMoney(row.costCents, row.currency),
    price: toMoney(row.priceCents, row.currency),
    taxRateBp: row.taxRateBp,
    version: row.version,
    createdAt: toInstant(row.createdAt),
  }
}

export function toClient(row: InferSelectModel<typeof clients>): Client {
  return {
    id: row.id,
    clientName: row.clientName,
    tradeName: row.tradeName,
    cuit: row.cuit,
    address: row.address,
    phone: row.phone,
    email: row.email,
    zone: row.zone,
    sellerName: row.sellerName,
    creditLimit: toMoney(row.creditLimitCents, row.currency),
    priceListId: row.priceListId,
    saleCondition: row.saleCondition,
    ivaCondition: row.ivaCondition,
    googleMapsLink: row.googleMapsLink,
    deliveryAddressSameAsFiscal: row.deliveryAddressSameAsFiscal,
    deliveryAddress: row.deliveryAddress,
    deliveryReferences: row.deliveryReferences,
    businessCategory: row.businessCategory,
    notes: row.notes,
    isActive: row.isActive,
    version: row.version,
    createdAt: toInstant(row.createdAt),
  }
}
