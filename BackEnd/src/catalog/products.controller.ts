import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common'
import {
  type CreateProductRequest,
  createProductRequestSchema,
  idSchema,
  type Product,
  type ProductErrorCode,
  type ProductListQuery,
  productListQuerySchema,
  type ProductPage,
  type ProductSearchQuery,
  productSearchQuerySchema,
  type ProductSearchResult,
  type UpdateProductRequest,
  updateProductRequestSchema,
  type VersionRequest,
  versionRequestSchema,
} from '@sdgpd/contracts'
import { and, asc, count, eq, type SQL } from 'drizzle-orm'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage, orderByWhitelist } from '../db/pagination.ts'
import { isUniqueViolation } from '../db/pg-errors.ts'
import { products, suppliers } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { containsAny } from '../masters/masters.queries.ts'
import { productEntity, toProduct } from './catalog.queries.ts'

const SKU_DUPLICADO = new BusinessRuleError('sku-duplicado' satisfies ProductErrorCode, 'Ya existe un producto con ese SKU')

/** Texto de búsqueda de producto: SKU, nombre o código de barras (ADR-016). */
const searchColumns = [products.sku, products.name, products.barcode]

/**
 * Productos (maestro de `InventoryItem`; módulo `inventory` de la matriz). Sin stock ni lotes (BE-4).
 * El SKU es editable y único por empresa; los documentos futuros referencian `id` (ADR-BE-007).
 */
@Controller('products')
export class ProductsController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('inventory', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(productListQuerySchema)) query: ProductListQuery): Promise<ProductPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.search === undefined ? undefined : containsAny(query.search, searchColumns),
        query.status === undefined ? undefined : eq(products.status, query.status),
        query.category === undefined ? undefined : eq(products.category, query.category),
        query.supplierId === undefined ? undefined : eq(products.supplierId, query.supplierId),
      )
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(products).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select()
            .from(products)
            .where(where)
            .orderBy(...orderByWhitelist({ sku: products.sku, name: products.name, category: products.category, price: products.priceCents }, query.sortField, query.sortDirection, products.id))
            .limit(limit)
            .offset(offset),
      })
      return { ...page, items: page.items.map(toProduct) }
    })
  }

  /**
   * Búsqueda acotada para los selectores (ADR-016, punto 2): hasta `limit` (máx. 50) productos que
   * contienen `q`, por nombre. Declarada ANTES de `:id`, para que `search` no se lea como un id.
   */
  @Get('search')
  @RequirePermission('inventory', 'ver')
  search(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(productSearchQuerySchema)) query: ProductSearchQuery): Promise<ProductSearchResult> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.q === undefined || query.q === '' ? undefined : containsAny(query.q, searchColumns),
        query.status === undefined ? undefined : eq(products.status, query.status),
      )
      const rows = await r.select().from(products).where(where).orderBy(asc(products.name), asc(products.id)).limit(query.limit)
      return { items: rows.map(toProduct) }
    })
  }

  @Get(':id')
  @RequirePermission('inventory', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<Product> {
    const row = await this.database.read(actor.empresaId, async r => (await r.select().from(products).where(eq(products.id, id)))[0])
    if (row === undefined) throw new NotFoundError('product')
    return toProduct(row)
  }

  /** Alta. SKU repetido en la empresa: 422 `sku-duplicado`. Proveedor que no es de la empresa: 422 `invalid-supplier`. */
  @Post()
  @RequirePermission('inventory', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createProductRequestSchema)) body: CreateProductRequest): Promise<Product> {
    await this.#assertSupplier(tx, body.supplierId)
    const id = newId()
    try {
      await tx.insert(productEntity, {
        id,
        empresaId: tx.actor.empresaId,
        sku: body.sku,
        barcode: body.barcode,
        name: body.name,
        description: body.description,
        category: body.category,
        unitOfMeasure: body.unitOfMeasure,
        status: body.status,
        supplierId: body.supplierId,
        costCents: body.cost.amount,
        priceCents: body.price.amount,
        currency: body.price.currency,
        taxRateBp: body.taxRateBp,
      })
    } catch (err) {
      if (isUniqueViolation(err, 'products_sku_uk')) throw SKU_DUPLICADO
      throw err
    }
    return this.#read(tx, id)
  }

  /** Edición con la versión leída (409 `version-conflict` si cambió). El estado se cambia con activate/deactivate. */
  @Put(':id')
  @RequirePermission('inventory', 'editar')
  async update(
    @Command() tx: CommandTx,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateProductRequestSchema)) body: UpdateProductRequest,
  ): Promise<Product> {
    await this.#assertSupplier(tx, body.supplierId)
    try {
      await tx.update(productEntity, id, body.version, {
        sku: body.sku,
        barcode: body.barcode,
        name: body.name,
        description: body.description,
        category: body.category,
        unitOfMeasure: body.unitOfMeasure,
        supplierId: body.supplierId,
        costCents: body.cost.amount,
        priceCents: body.price.amount,
        currency: body.price.currency,
        taxRateBp: body.taxRateBp,
      })
    } catch (err) {
      if (isUniqueViolation(err, 'products_sku_uk')) throw SKU_DUPLICADO
      throw err
    }
    return this.#read(tx, id)
  }

  @Post(':id/activate')
  @RequirePermission('inventory', 'editar')
  activate(@Command() tx: CommandTx, @Param('id', new ZodValidationPipe(idSchema)) id: string, @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest): Promise<Product> {
    return this.#setStatus(tx, id, body.version, 'active')
  }

  @Post(':id/deactivate')
  @RequirePermission('inventory', 'editar')
  deactivate(@Command() tx: CommandTx, @Param('id', new ZodValidationPipe(idSchema)) id: string, @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest): Promise<Product> {
    return this.#setStatus(tx, id, body.version, 'inactive')
  }

  async #setStatus(tx: CommandTx, id: string, version: number, status: 'active' | 'inactive'): Promise<Product> {
    await tx.update(productEntity, id, version, { status })
    return this.#read(tx, id)
  }

  /** El proveedor tiene que ser de la empresa (la RLS de `suppliers` ya oculta los ajenos). */
  async #assertSupplier(tx: CommandTx, supplierId: string): Promise<void> {
    const found = (await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, supplierId)))[0]
    if (found === undefined) throw new BusinessRuleError('invalid-supplier' satisfies ProductErrorCode, 'El proveedor no existe', { supplierId })
  }

  async #read(tx: CommandTx, id: string): Promise<Product> {
    const row = (await tx.select().from(products).where(eq(products.id, id)))[0]
    if (row === undefined) throw new NotFoundError('product')
    return toProduct(row)
  }
}
