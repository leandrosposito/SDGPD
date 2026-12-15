import { Body, Controller, Get, Post, Query } from '@nestjs/common'
import {
  type CreateStockAdjustmentRequest,
  createStockAdjustmentRequestSchema,
  type StockAdjustment,
  type StockAdjustmentListQuery,
  stockAdjustmentListQuerySchema,
  type StockAdjustmentPage,
  type StockErrorCode,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, inArray, type SQL } from 'drizzle-orm'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { CommandTx } from '../db/command.ts'
import { Database, type ReadTx } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage } from '../db/pagination.ts'
import { productLots, products, stockAdjustmentLines, stockAdjustments, users } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { toInstant } from '../settings/identity.queries.ts'
import { adjustmentEntity, adjustmentLineEntity, applyAdjustmentLine, lockBalances } from './ledger.ts'

type AdjustmentRow = typeof stockAdjustments.$inferSelect

/** Arma los ajustes del contrato: el documento más sus líneas (con SKU, producto y lote actuales). */
async function withLines(select: ReadTx['select'], rows: AdjustmentRow[]): Promise<StockAdjustment[]> {
  if (rows.length === 0) return []
  const userRows = await select({ id: users.id, fullName: users.fullName }).from(users).where(inArray(users.id, [...new Set(rows.map(r => r.userId))]))
  const names = new Map(userRows.map(u => [u.id, u.fullName]))
  const lineRows = await select({ line: stockAdjustmentLines, sku: products.sku, productName: products.name, lotNumber: productLots.lotNumber })
    .from(stockAdjustmentLines)
    .innerJoin(products, eq(products.id, stockAdjustmentLines.productId))
    .innerJoin(productLots, eq(productLots.id, stockAdjustmentLines.lotId))
    .where(inArray(stockAdjustmentLines.adjustmentId, rows.map(r => r.id)))
    .orderBy(asc(stockAdjustmentLines.adjustmentId), asc(stockAdjustmentLines.lineNo))
  return rows.map(a => ({
    id: a.id,
    branchId: a.branchId,
    reason: a.reason,
    notes: a.notes,
    userId: a.userId,
    userName: names.get(a.userId) ?? '',
    createdAt: toInstant(a.createdAt),
    lines: lineRows
      .filter(l => l.line.adjustmentId === a.id)
      .map(l => ({
        id: l.line.id,
        productId: l.line.productId,
        sku: l.sku,
        productName: l.productName,
        lotId: l.line.lotId,
        lotNumber: l.lotNumber,
        mode: l.line.mode,
        quantity: l.line.quantity,
        delta: l.line.delta,
        quantityBefore: l.line.quantityBefore,
        quantityAfter: l.line.quantityAfter,
      })),
  }))
}

/** Ajustes de stock (ADR-BE-009, decisión 5): un documento inmutable con motivo, usuario y líneas. */
@Controller('stock/adjustments')
export class AdjustmentsController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('inventory', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(stockAdjustmentListQuerySchema)) query: StockAdjustmentListQuery): Promise<StockAdjustmentPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        eq(stockAdjustments.branchId, query.branchId),
        query.reason === undefined ? undefined : eq(stockAdjustments.reason, query.reason),
        query.productId === undefined
          ? undefined
          : inArray(stockAdjustments.id, r.select({ id: stockAdjustmentLines.adjustmentId }).from(stockAdjustmentLines).where(eq(stockAdjustmentLines.productId, query.productId))),
      )
      const by = query.sortDirection === 'asc' ? asc : desc
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(stockAdjustments).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select()
            .from(stockAdjustments)
            .where(where)
            .orderBy(by(stockAdjustments.createdAt), by(stockAdjustments.id))
            .limit(limit)
            .offset(offset),
      })
      return { ...page, items: await withLines(r.select, page.items) }
    })
  }

  /**
   * Crea el ajuste y aplica todas sus líneas en una transacción (lote, saldo y kardex juntos). Si una
   * línea se rechaza (`negative-stock`, `invalid-lot`, `lot-not-found`, `adjustment-no-change`), no queda nada.
   */
  @Post()
  @RequirePermission('inventory', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createStockAdjustmentRequestSchema)) body: CreateStockAdjustmentRequest): Promise<StockAdjustment> {
    const productIds = [...new Set(body.lines.map(l => l.productId))]
    const found = await tx.select({ id: products.id }).from(products).where(inArray(products.id, productIds))
    const missing = productIds.filter(id => !found.some(f => f.id === id))
    if (missing.length > 0) throw new BusinessRuleError('invalid-product' satisfies StockErrorCode, 'Hay productos que no existen', { productIds: missing })

    await lockBalances(tx, body.branchId, productIds)
    const id = newId()
    await tx.insert(adjustmentEntity, { id, empresaId: tx.actor.empresaId, branchId: body.branchId, reason: body.reason, notes: body.notes, userId: tx.actor.userId })
    for (const [index, line] of body.lines.entries()) {
      const applied = await applyAdjustmentLine(tx, { branchId: body.branchId, adjustmentId: id, notes: body.notes, line })
      await tx.insert(adjustmentLineEntity, {
        id: newId(),
        empresaId: tx.actor.empresaId,
        adjustmentId: id,
        lineNo: index + 1,
        productId: line.productId,
        lotId: applied.lotId,
        mode: line.mode,
        quantity: line.quantity,
        delta: applied.delta,
        quantityBefore: applied.quantityBefore,
        quantityAfter: applied.quantityAfter,
      })
    }
    const row = (await tx.select().from(stockAdjustments).where(eq(stockAdjustments.id, id)))[0]
    if (row === undefined) throw new NotFoundError('stock-adjustment')
    const [adjustment] = await withLines(tx.select, [row])
    if (adjustment === undefined) throw new NotFoundError('stock-adjustment')
    return adjustment
  }
}
