import { Body, Controller, Get, Put, Query } from '@nestjs/common'
import {
  type MovementListQuery,
  type PurchaseSuggestionListQuery,
  type PurchaseSuggestionPage,
  purchaseSuggestionListQuerySchema,
  type MovementPage,
  movementListQuerySchema,
  type SetMinStockRequest,
  setMinStockRequestSchema,
  type StockErrorCode,
  type StockItem,
  type StockListQuery,
  type StockLotList,
  type StockLotListQuery,
  type StockPage,
  stockListQuerySchema,
  stockLotListQuerySchema,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, gt, type SQL, sql } from 'drizzle-orm'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { cursorPage, keysetAfter, keysetOrder, offsetPage } from '../db/pagination.ts'
import { inventoryMovements, productLots, products, stockBalances, suppliers, users } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, ConflictError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { containsAny } from '../masters/masters.queries.ts'
import { balanceEntity, lockBalances } from './ledger.ts'
import {
  availableExpr,
  type MovementRow,
  isLowStockExpr,
  minStockExpr,
  physicalExpr,
  suggestedQuantityExpr,
  stockRows,
  toMovement,
  toStockItem,
  toStockLot,
} from './stock.queries.ts'

/** Saldos, lotes y kardex por sucursal (alcance SUCURSAL, módulo `inventory`). El `branchId` viaja en la query o el body y el guard exige que el usuario lo tenga habilitado. */
@Controller('stock')
export class StockController {
  constructor(private readonly database: Database) {}

  /** Un renglón por producto de la empresa con su saldo en la sucursal (cero si nunca tuvo). */
  @Get()
  @RequirePermission('inventory', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(stockListQuerySchema)) query: StockListQuery): Promise<StockPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.search === undefined ? undefined : containsAny(query.search, [products.sku, products.name, products.barcode]),
        query.category === undefined ? undefined : eq(products.category, query.category),
        query.productStatus === undefined ? undefined : eq(products.status, query.productStatus),
        query.inStockOnly === true ? gt(physicalExpr, 0) : undefined,
        query.lowStockOnly === true ? isLowStockExpr : undefined,
      )
      const sortColumns = { name: products.name, sku: products.sku, category: products.category, physical: physicalExpr, available: availableExpr }
      const by = query.sortDirection === 'asc' ? asc : desc
      const orderBy = [by(sortColumns[query.sortField]), by(products.id)]
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () =>
          (
            await r
              .select({ n: count() })
              .from(products)
              .leftJoin(stockBalances, and(eq(stockBalances.productId, products.id), eq(stockBalances.branchId, query.branchId)))
              .where(where)
          )[0]?.n ?? 0,
        fetch: (limit, offset) => stockRows(r.select, query.branchId, { where, orderBy, limit, offset }),
      })
      // Tarjetas: respetan búsqueda, categoría y estado, pero no los filtros de stock.
      const base: SQL | undefined = and(
        query.search === undefined ? undefined : containsAny(query.search, [products.sku, products.name, products.barcode]),
        query.category === undefined ? undefined : eq(products.category, query.category),
        query.productStatus === undefined ? undefined : eq(products.status, query.productStatus),
      )
      const totals = (
        await r
          .select({
            totalProducts: count(),
            lowStockCount: sql<number>`count(*) filter (where ${isLowStockExpr})::int`,
            outOfStockCount: sql<number>`count(*) filter (where ${physicalExpr} = 0)::int`,
          })
          .from(products)
          .leftJoin(stockBalances, and(eq(stockBalances.productId, products.id), eq(stockBalances.branchId, query.branchId)))
          .where(base)
      )[0]
      const values = await r
        .select({ currency: products.currency, amount: sql<string>`coalesce(sum(${physicalExpr}::bigint * ${products.costCents}), 0)::text` })
        .from(products)
        .leftJoin(stockBalances, and(eq(stockBalances.productId, products.id), eq(stockBalances.branchId, query.branchId)))
        .where(base)
        .groupBy(products.currency)
        .orderBy(asc(products.currency))
      const aggregates = {
        totalProducts: totals?.totalProducts ?? 0,
        lowStockCount: totals?.lowStockCount ?? 0,
        outOfStockCount: totals?.outOfStockCount ?? 0,
        valueByCurrency: values.map(v => ({ currency: v.currency, amount: Number(v.amount) })),
      }
      return { ...page, items: page.items.map(row => toStockItem(row, query.branchId)), aggregates }
    })
  }

  /** Los lotes de un producto en la sucursal, FEFO (los sin vencimiento al final). */
  @Get('lots')
  @RequirePermission('inventory', 'ver')
  lots(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(stockLotListQuerySchema)) query: StockLotListQuery): Promise<StockLotList> {
    return this.database.read(actor.empresaId, async r => {
      const rows = await r
        .select()
        .from(productLots)
        .where(
          and(
            eq(productLots.branchId, query.branchId),
            eq(productLots.productId, query.productId),
            query.includeEmpty ? undefined : gt(productLots.quantity, 0),
          ),
        )
        .orderBy(asc(productLots.expirationDate), asc(productLots.lotNumber), asc(productLots.id))
      return { items: rows.map(toStockLot) }
    })
  }

  /** El kardex de la sucursal, con cursor sobre `(occurredAt, id)`. */
  @Get('movements')
  @RequirePermission('inventory', 'ver')
  movements(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(movementListQuerySchema)) query: MovementListQuery): Promise<MovementPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        eq(inventoryMovements.branchId, query.branchId),
        query.productId === undefined ? undefined : eq(inventoryMovements.productId, query.productId),
        query.search === undefined ? undefined : containsAny(query.search, [products.sku, products.name]),
        query.kind === undefined ? undefined : eq(inventoryMovements.kind, query.kind),
        query.from === undefined ? undefined : sql`${inventoryMovements.occurredAt} >= ${query.from}::timestamptz`,
        query.to === undefined ? undefined : sql`${inventoryMovements.occurredAt} < ${query.to}::timestamptz`,
      )
      const page = await cursorPage<MovementRow>({
        cursor: query.cursor,
        limit: query.limit,
        keyOf: row => ({ at: row.m.occurredAt, id: row.m.id }),
        fetch: (after, limit) =>
          r
            .select({ m: inventoryMovements, sku: products.sku, productName: products.name, lotNumber: productLots.lotNumber, userName: users.fullName })
            .from(inventoryMovements)
            .innerJoin(products, eq(products.id, inventoryMovements.productId))
            .innerJoin(users, eq(users.id, inventoryMovements.userId))
            .leftJoin(productLots, eq(productLots.id, inventoryMovements.lotId))
            .where(and(where, keysetAfter(inventoryMovements.occurredAt, inventoryMovements.id, after, query.sortDirection)))
            .orderBy(...keysetOrder(inventoryMovements.occurredAt, inventoryMovements.id, query.sortDirection))
            .limit(limit),
      })
      return { items: page.items.map(toMovement), nextCursor: page.nextCursor }
    })
  }

  /** Sugerencias de compra: productos activos con stock bajo en la sucursal, con cantidad y costo estimado. */
  @Get('purchase-suggestions')
  @RequirePermission('inventory', 'ver')
  purchaseSuggestions(
    @CurrentActor() actor: Actor,
    @Query(new ListQueryPipe(purchaseSuggestionListQuerySchema)) query: PurchaseSuggestionListQuery,
  ): Promise<PurchaseSuggestionPage> {
    return this.database.read(actor.empresaId, async r => {
      const estimatedExpr = sql<number>`${suggestedQuantityExpr} * ${products.costCents}`
      const where: SQL | undefined = and(
        eq(products.status, 'active'),
        isLowStockExpr,
        query.supplierId === undefined ? undefined : eq(products.supplierId, query.supplierId),
      )
      const sortColumns = { productName: products.name, sku: products.sku, suggestedQuantity: suggestedQuantityExpr, estimatedCost: estimatedExpr }
      const by = query.sortDirection === 'asc' ? asc : desc
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () =>
          (
            await r
              .select({ n: count() })
              .from(products)
              .leftJoin(stockBalances, and(eq(stockBalances.productId, products.id), eq(stockBalances.branchId, query.branchId)))
              .where(where)
          )[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select({
              productId: products.id,
              sku: products.sku,
              productName: products.name,
              supplierId: products.supplierId,
              supplierName: suppliers.name,
              currentStock: availableExpr,
              minStock: minStockExpr,
              suggestedQuantity: suggestedQuantityExpr,
              costCents: products.costCents,
              currency: products.currency,
            })
            .from(products)
            .innerJoin(suppliers, eq(suppliers.id, products.supplierId))
            .leftJoin(stockBalances, and(eq(stockBalances.productId, products.id), eq(stockBalances.branchId, query.branchId)))
            .where(where)
            .orderBy(by(sortColumns[query.sortField]), by(products.id))
            .limit(limit)
            .offset(offset),
      })
      return {
        ...page,
        items: page.items.map(row => ({
          productId: row.productId,
          sku: row.sku,
          productName: row.productName,
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          branchId: query.branchId,
          currentStock: row.currentStock,
          minStock: row.minStock,
          suggestedQuantity: row.suggestedQuantity,
          unitCost: { amount: row.costCents, currency: row.currency },
          estimatedCost: { amount: row.suggestedQuantity * row.costCents, currency: row.currency },
        })),
      }
    })
  }

  /**
   * Fija el stock mínimo de un producto en la sucursal. Si todavía no hay fila de saldo, `version` es
   * `null` y se crea; si ya existe, `version` es la `balanceVersion` leída (409 `version-conflict` si cambió).
   */
  @Put('min-stock')
  @RequirePermission('inventory', 'editar')
  async setMinStock(@Command() tx: CommandTx, @Body(new ZodValidationPipe(setMinStockRequestSchema)) body: SetMinStockRequest): Promise<StockItem> {
    const product = (await tx.select({ id: products.id }).from(products).where(eq(products.id, body.productId)))[0]
    if (product === undefined) throw new BusinessRuleError('invalid-product' satisfies StockErrorCode, 'El producto no existe', { productId: body.productId })
    await lockBalances(tx, body.branchId, [body.productId])
    const existing = (
      await tx.select().from(stockBalances).where(and(eq(stockBalances.branchId, body.branchId), eq(stockBalances.productId, body.productId)))
    )[0]
    if (existing === undefined) {
      if (body.version !== null) throw new ConflictError('version-conflict', 'El saldo cambió desde que se leyó', { currentVersion: null })
      await tx.insert(balanceEntity, { id: newId(), empresaId: tx.actor.empresaId, branchId: body.branchId, productId: body.productId, minStock: body.minStock })
    } else {
      if (body.version === null) throw new ConflictError('version-conflict', 'El saldo cambió desde que se leyó', { currentVersion: existing.version })
      await tx.update(balanceEntity, existing.id, body.version, { minStock: body.minStock })
    }
    const row = (await stockRows(tx.select, body.branchId, { where: eq(products.id, body.productId) }))[0]
    if (row === undefined) throw new Error('el producto no quedó visible')
    return toStockItem(row, body.branchId)
  }
}
