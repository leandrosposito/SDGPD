import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import {
  type CreateReplenishmentRequest,
  createReplenishmentRequestSchema,
  idSchema,
  type ReplenishmentErrorCode,
  type ReplenishmentListQuery,
  replenishmentListQuerySchema,
  type ReplenishmentPage,
  type ReplenishmentRequest,
  type StockErrorCode,
  type VersionRequest,
  versionRequestSchema,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, type SQL } from 'drizzle-orm'
import { CurrentPrincipal } from '../auth/auth.guard.ts'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { Principal } from '../db/auth-store.ts'
import { auditedEntity, type CommandTx } from '../db/command.ts'
import { Database, type ReadTx } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage } from '../db/pagination.ts'
import { isUniqueViolation } from '../db/pg-errors.ts'
import { products, replenishmentRequests, users } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { toInstant } from '../settings/identity.queries.ts'

const replenishmentEntity = auditedEntity(replenishmentRequests, 'replenishment-request')

const columns = {
  r: replenishmentRequests,
  sku: products.sku,
  productName: products.name,
  requestedByName: users.fullName,
}

function toRequest(row: { r: typeof replenishmentRequests.$inferSelect; sku: string; productName: string; requestedByName: string }): ReplenishmentRequest {
  const { r } = row
  return {
    id: r.id,
    branchId: r.branchId,
    productId: r.productId,
    sku: row.sku,
    productName: row.productName,
    status: r.status,
    notes: r.notes,
    requestedBy: r.requestedBy,
    requestedByName: row.requestedByName,
    requestedAt: toInstant(r.requestedAt),
    closedAt: r.closedAt === null ? null : toInstant(r.closedAt),
    version: r.version,
  }
}

function selectRequests(select: ReadTx['select'], where: SQL | undefined) {
  return select(columns)
    .from(replenishmentRequests)
    .innerJoin(products, eq(products.id, replenishmentRequests.productId))
    .innerJoin(users, eq(users.id, replenishmentRequests.requestedBy))
    .where(where)
}

/**
 * Solicitudes de reposición (ADR-BE-009, sub-decisión 5; cierra el hallazgo A19): persistidas por
 * sucursal, con el usuario que las pidió. Nace `requested`; hoy se cancela a mano (la recepción de
 * compra de BE-8 las va a pasar a `fulfilled`).
 */
@Controller('replenishment-requests')
export class ReplenishmentController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('inventory', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(replenishmentListQuerySchema)) query: ReplenishmentListQuery): Promise<ReplenishmentPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        eq(replenishmentRequests.branchId, query.branchId),
        query.status === undefined ? undefined : eq(replenishmentRequests.status, query.status),
        query.productId === undefined ? undefined : eq(replenishmentRequests.productId, query.productId),
      )
      const by = query.sortDirection === 'asc' ? asc : desc
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(replenishmentRequests).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          selectRequests(r.select, where)
            .orderBy(by(replenishmentRequests.requestedAt), by(replenishmentRequests.id))
            .limit(limit)
            .offset(offset),
      })
      return { ...page, items: page.items.map(toRequest) }
    })
  }

  /** Nace `requested`. Una sola abierta por producto y sucursal: la segunda es 422 `replenishment-already-requested`. */
  @Post()
  @RequirePermission('inventory', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createReplenishmentRequestSchema)) body: CreateReplenishmentRequest): Promise<ReplenishmentRequest> {
    const product = (await tx.select({ id: products.id }).from(products).where(eq(products.id, body.productId)))[0]
    if (product === undefined) throw new BusinessRuleError('invalid-product' satisfies StockErrorCode, 'El producto no existe', { productId: body.productId })
    const id = newId()
    try {
      await tx.insert(replenishmentEntity, {
        id,
        empresaId: tx.actor.empresaId,
        branchId: body.branchId,
        productId: body.productId,
        notes: body.notes,
        requestedBy: tx.actor.userId,
      })
    } catch (err) {
      if (isUniqueViolation(err, 'replenishment_requests_open_uk')) {
        throw new BusinessRuleError('replenishment-already-requested' satisfies ReplenishmentErrorCode, 'Ya hay una solicitud abierta de ese producto en esa sucursal', {
          productId: body.productId,
        })
      }
      throw err
    }
    return this.#read(tx, id)
  }

  /** Cancela una solicitud `requested` (con la versión leída). La sucursal de la solicitud tiene que estar habilitada para el usuario. */
  @Post(':id/cancel')
  @RequirePermission('inventory', 'editar')
  async cancel(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest,
  ): Promise<ReplenishmentRequest> {
    const current = await this.#read(tx, id)
    if (!principal.branchIds.has(current.branchId)) {
      throw new ForbiddenError('branch-not-enabled', 'La sucursal no está habilitada para tu usuario')
    }
    if (current.status !== 'requested') {
      throw new BusinessRuleError('replenishment-not-open' satisfies ReplenishmentErrorCode, 'Solo se puede cancelar una solicitud abierta', { status: current.status })
    }
    await tx.update(replenishmentEntity, id, body.version, { status: 'cancelled', closedAt: new Date().toISOString() })
    return this.#read(tx, id)
  }

  async #read(tx: CommandTx, id: string): Promise<ReplenishmentRequest> {
    const row = (await selectRequests(tx.select, eq(replenishmentRequests.id, id)))[0]
    if (row === undefined) throw new NotFoundError('replenishment-request')
    return toRequest(row)
  }
}
