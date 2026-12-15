import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import {
  type ConfirmReturnRequest,
  confirmReturnRequestSchema,
  type DeliveryErrorCode,
  type DeliveryNote,
  type DeliveryNoteListQuery,
  type DeliveryNotePage,
  deliveryNoteListQuerySchema,
  idSchema,
} from '@sdgpd/contracts'
import { and, asc, count, desc, eq, type SQL } from 'drizzle-orm'
import { CurrentPrincipal } from '../auth/auth.guard.ts'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { Principal } from '../db/auth-store.ts'
import { auditedEntity, type CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { offsetPage } from '../db/pagination.ts'
import { deliveryNoteLines, deliveryNotes, orderLines, returnReceiptLines, returnReceipts } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { confirmReturnReceipt, lockStockKeys } from '../stock/ledger.ts'
import { loadNotes } from './deliveries.queries.ts'

const receiptEntity = auditedEntity(returnReceipts, 'return-receipt')
const receiptLineEntity = auditedEntity(returnReceiptLines, 'return-receipt-line')

const rule = (code: DeliveryErrorCode, message: string, details?: Record<string, unknown>): BusinessRuleError => new BusinessRuleError(code, message, details)

/** Remitos (append-only) y la confirmación de recepción de devoluciones en el depósito (módulos `logistics` e `inventory`). */
@Controller('delivery-notes')
export class NotesController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('logistics', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(deliveryNoteListQuerySchema)) query: DeliveryNoteListQuery): Promise<DeliveryNotePage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.orderId === undefined ? undefined : eq(deliveryNotes.orderId, query.orderId),
        query.deliveryId === undefined ? undefined : eq(deliveryNotes.deliveryId, query.deliveryId),
        query.branchId === undefined ? undefined : eq(deliveryNotes.branchId, query.branchId),
      )
      const by = query.sortDirection === 'asc' ? asc : desc
      const sortColumns = { createdAt: deliveryNotes.createdAt, noteNumber: deliveryNotes.noteNumber }
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(deliveryNotes).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select({ id: deliveryNotes.id })
            .from(deliveryNotes)
            .where(where)
            .orderBy(by(sortColumns[query.sortField]), by(deliveryNotes.id))
            .limit(limit)
            .offset(offset),
      })
      return { ...page, items: await loadNotes(r.select, page.items.map(i => i.id)) }
    })
  }

  @Get(':id')
  @RequirePermission('logistics', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<DeliveryNote> {
    const [note] = await this.database.read(actor.empresaId, r => loadNotes(r.select, [id]))
    if (note === undefined) throw new NotFoundError('delivery-note')
    return note
  }

  /**
   * Confirma la recepción de lo rechazado en el depósito (ADR-BE-009, sub-decisión 6): sale del tránsito
   * de retorno lo recibido más lo faltante; lo recibido ingresa a stock o a cuarentena. Se puede confirmar
   * en partes; más que el pendiente es 422 `over-return`. Acción de depósito: `inventory.editar`.
   */
  @Post(':id/confirm-return')
  @RequirePermission('inventory', 'editar')
  async confirmReturn(
    @Command() tx: CommandTx,
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(confirmReturnRequestSchema)) body: ConfirmReturnRequest,
  ): Promise<DeliveryNote> {
    const note = (await tx.select().from(deliveryNotes).where(eq(deliveryNotes.id, id)))[0]
    if (note === undefined) throw new NotFoundError('delivery-note')
    if (!principal.branchIds.has(note.branchId)) throw new ForbiddenError('branch-not-enabled', 'La sucursal no está habilitada para tu usuario')
    const [current] = await loadNotes(tx.select, [id])
    if (current === undefined) throw new NotFoundError('delivery-note')
    const noteLines = await tx
      .select({ l: deliveryNoteLines, productId: orderLines.productId })
      .from(deliveryNoteLines)
      .innerJoin(orderLines, eq(orderLines.id, deliveryNoteLines.orderLineId))
      .where(eq(deliveryNoteLines.noteId, id))
    const byId = new Map(noteLines.map(n => [n.l.id, n]))
    const pendingById = new Map(current.lines.map(l => [l.id, l.pendingReturnQuantity]))
    for (const line of body.lines) {
      if (!byId.has(line.noteLineId)) throw rule('invalid-line', 'La línea no es del remito', { noteLineId: line.noteLineId })
      const pending = pendingById.get(line.noteLineId) ?? 0
      if (line.receivedQuantity + line.missingQuantity > pending) {
        throw rule('over-return', 'Se confirma más de lo que está en tránsito de retorno', { noteLineId: line.noteLineId, pending, requested: line.receivedQuantity + line.missingQuantity })
      }
    }

    await lockStockKeys(tx, body.lines.map(l => ({ branchId: note.branchId, productId: byId.get(l.noteLineId)?.productId ?? '' })))
    const receiptId = newId()
    await tx.insert(receiptEntity, { id: receiptId, empresaId: tx.actor.empresaId, noteId: id, branchId: note.branchId, notes: body.notes, createdBy: tx.actor.userId })
    for (const line of body.lines) {
      const productId = byId.get(line.noteLineId)?.productId ?? ''
      const lotId = await confirmReturnReceipt(tx, {
        branchId: note.branchId,
        productId,
        received: line.receivedQuantity,
        missing: line.missingQuantity,
        destination: line.destination,
        deliveryId: note.deliveryId,
        notes: body.notes,
      })
      await tx.insert(receiptLineEntity, {
        id: newId(),
        empresaId: tx.actor.empresaId,
        receiptId,
        noteLineId: line.noteLineId,
        receivedQuantity: line.receivedQuantity,
        missingQuantity: line.missingQuantity,
        destination: line.destination,
        lotId,
      })
    }
    const [updated] = await loadNotes(tx.select, [id])
    if (updated === undefined) throw new NotFoundError('delivery-note')
    return updated
  }
}
