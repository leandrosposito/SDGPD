import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import { auditedEntity } from '../db/command.ts'
import { Database } from '../db/database.ts'
import {
  innovFinanceAccounts,
  innovFinanceClosings,
  innovFinanceConversions,
  innovFinanceReceivables,
  innovFinanceTransactions,
} from '../db/schema/index.ts'
import { BusinessRuleError, NotFoundError } from '../http/errors.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'

const accountEntity = auditedEntity(innovFinanceAccounts, 'innov-finance-account')
const txEntity = auditedEntity(innovFinanceTransactions, 'innov-finance-transaction')
const conversionEntity = auditedEntity(innovFinanceConversions, 'innov-finance-conversion')
const receivableEntity = auditedEntity(innovFinanceReceivables, 'innov-finance-receivable')
const closingEntity = auditedEntity(innovFinanceClosings, 'innov-finance-closing')

const idParamSchema = z.string().min(1)

const createAccountSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  kind: z.enum(['cash', 'bank', 'digital_wallet']).default('cash'),
  currency: z.enum(['ARS', 'USD']),
  initialBalance: z.number().finite().default(0),
})

const createTxSchema = z.object({
  id: z.string().min(1).optional(),
  date: z.string().min(1),
  time: z.string().default('00:00'),
  type: z.enum(['income', 'expense']),
  category: z.string().min(1),
  currency: z.enum(['ARS', 'USD']),
  accountId: z.string().optional(),
  entity: z.string().optional(),
  linkedVoucher: z.string().optional(),
  description: z.string().default(''),
  amount: z.number().positive(),
  clientId: z.string().optional(),
  projectId: z.string().optional(),
  contractId: z.string().optional(),
  quoteId: z.string().optional(),
})

const updateTxSchema = z.object({
  entity: z.string().optional(),
  linkedVoucher: z.string().optional(),
  description: z.string().min(1),
})

const voidTxSchema = z.object({ reason: z.string().min(1) })

const transferSchema = z.object({
  sourceAccountId: z.string().min(1),
  targetAccountId: z.string().min(1),
  amount: z.number().positive(),
  description: z.string().default(''),
})

const conversionSchema = z.object({
  sourceAccountId: z.string().min(1),
  targetAccountId: z.string().min(1),
  originalAmount: z.number().positive(),
  exchangeRate: z.number().positive(),
  notes: z.string().optional(),
})

const createReceivableSchema = z.object({
  kind: z.enum(['receivable', 'payable']),
  entityName: z.string().min(1),
  clientId: z.string().optional(),
  contractId: z.string().optional(),
  quoteId: z.string().optional(),
  projectId: z.string().optional(),
  concept: z.string().min(1),
  currency: z.enum(['ARS', 'USD']),
  totalAmount: z.number().positive(),
  dueDate: z.string().min(1),
})

const payReceivableSchema = z.object({
  amount: z.number().positive(),
  accountId: z.string().optional(),
  note: z.string().optional(),
})

const closeCashSchema = z.object({
  currency: z.enum(['ARS', 'USD']),
  countedAmount: z.number().finite().nonnegative(),
  notes: z.string().default(''),
})

type CreateAccountBody = z.infer<typeof createAccountSchema>
type CreateTxBody = z.infer<typeof createTxSchema>
type UpdateTxBody = z.infer<typeof updateTxSchema>
type VoidTxBody = z.infer<typeof voidTxSchema>
type TransferBody = z.infer<typeof transferSchema>
type ConversionBody = z.infer<typeof conversionSchema>
type CreateReceivableBody = z.infer<typeof createReceivableSchema>
type PayReceivableBody = z.infer<typeof payReceivableSchema>
type CloseCashBody = z.infer<typeof closeCashSchema>

@Controller('innov/finance')
export class InnovFinanceController {
  constructor(private readonly database: Database) {}

  @Get('summary')
  @RequirePermission('cash', 'ver')
  async getSummary(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, async r => {
      const [accounts, transactions, conversions, receivables, closings] = await Promise.all([
        r.select().from(innovFinanceAccounts),
        r.select().from(innovFinanceTransactions),
        r.select().from(innovFinanceConversions).orderBy(desc(innovFinanceConversions.createdAt)),
        r.select().from(innovFinanceReceivables).orderBy(desc(innovFinanceReceivables.createdAt)),
        r.select().from(innovFinanceClosings),
      ])
      return { accounts, transactions, conversions, receivables, closings }
    })
  }

  @Post('accounts')
  @RequirePermission('cash', 'crear')
  async createAccount(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(createAccountSchema)) body: CreateAccountBody
  ) {
    const id = body.id ?? `acc-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(accountEntity, {
        id,
        empresaId: actor.empresaId,
        name: body.name,
        kind: body.kind,
        currency: body.currency,
        initialBalance: body.initialBalance,
        isDefault: false,
      })
    })
    return { id }
  }

  @Post('transactions')
  @RequirePermission('cash', 'crear')
  async createTransaction(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(createTxSchema)) body: CreateTxBody
  ) {
    const id = body.id ?? `ctx-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(txEntity, {
        id,
        empresaId: actor.empresaId,
        ...body,
        status: 'active',
        createdBy: actor.userId,
      })
    })
    return { id }
  }

  @Put('transactions/:id')
  @RequirePermission('cash', 'editar')
  async updateTransaction(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(updateTxSchema)) body: UpdateTxBody
  ) {
    await this.database.command(actor, async cmd => {
      const existing = (
        await cmd.select().from(innovFinanceTransactions).where(eq(innovFinanceTransactions.id, id))
      )[0]
      if (!existing) throw new NotFoundError('innov-finance-transaction')
      if (existing.status === 'voided') {
        throw new BusinessRuleError('tx-voided', 'No se puede editar un movimiento anulado.')
      }
      await cmd.updateUnversioned(txEntity, id, {
        entity: body.entity ?? existing.entity,
        linkedVoucher: body.linkedVoucher ?? existing.linkedVoucher,
        description: body.description,
      })
    })
    return { id }
  }

  @Post('transactions/:id/void')
  @RequirePermission('cash', 'editar')
  async voidTransaction(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(voidTxSchema)) body: VoidTxBody
  ) {
    await this.database.command(actor, async cmd => {
      const existing = (
        await cmd.select().from(innovFinanceTransactions).where(eq(innovFinanceTransactions.id, id))
      )[0]
      if (!existing) throw new NotFoundError('innov-finance-transaction')
      if (existing.status === 'voided') {
        throw new BusinessRuleError('tx-already-voided', 'El movimiento ya fue anulado.')
      }
      await cmd.updateUnversioned(txEntity, id, {
        status: 'voided',
        voidReason: body.reason,
        voidedAt: new Date().toISOString(),
      })
    })
    return { id, status: 'voided' }
  }

  @Post('transfer')
  @RequirePermission('cash', 'crear')
  async transfer(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(transferSchema)) body: TransferBody
  ) {
    if (body.sourceAccountId === body.targetAccountId) {
      throw new BusinessRuleError('same-account', 'Elegí cuentas distintas para transferir.')
    }
    return this.database.command(actor, async cmd => {
      const src = (
        await cmd.select().from(innovFinanceAccounts).where(eq(innovFinanceAccounts.id, body.sourceAccountId))
      )[0]
      const dst = (
        await cmd.select().from(innovFinanceAccounts).where(eq(innovFinanceAccounts.id, body.targetAccountId))
      )[0]
      if (!src || !dst) throw new NotFoundError('innov-finance-account')
      if (src.currency !== dst.currency) {
        throw new BusinessRuleError(
          'currency-mismatch',
          'Las transferencias directas requieren cuentas en la misma moneda.'
        )
      }
      const groupId = `trf-${Date.now()}`
      const date = new Date().toISOString().slice(0, 10)
      await cmd.insert(txEntity, {
        id: `ctx-${Date.now()}-a`,
        empresaId: actor.empresaId,
        date,
        time: '00:00',
        type: 'expense',
        category: 'otros_egresos',
        currency: src.currency,
        accountId: src.id,
        entity: `Transferencia -> ${dst.name}`,
        linkedVoucher: groupId,
        description: body.description || `Transferencia a ${dst.name}`,
        amount: body.amount,
        status: 'active',
        transferGroupId: groupId,
        createdBy: actor.userId,
      })
      await cmd.insert(txEntity, {
        id: `ctx-${Date.now()}-b`,
        empresaId: actor.empresaId,
        date,
        time: '00:00',
        type: 'income',
        category: 'otros_ingresos',
        currency: dst.currency,
        accountId: dst.id,
        entity: `Transferencia <- ${src.name}`,
        linkedVoucher: groupId,
        description: body.description || `Transferencia desde ${src.name}`,
        amount: body.amount,
        status: 'active',
        transferGroupId: groupId,
        createdBy: actor.userId,
      })
      return { transferGroupId: groupId }
    })
  }

  @Post('convert')
  @RequirePermission('cash', 'crear')
  async convertCurrency(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(conversionSchema)) body: ConversionBody
  ) {
    return this.database.command(actor, async cmd => {
      const src = (
        await cmd.select().from(innovFinanceAccounts).where(eq(innovFinanceAccounts.id, body.sourceAccountId))
      )[0]
      const dst = (
        await cmd.select().from(innovFinanceAccounts).where(eq(innovFinanceAccounts.id, body.targetAccountId))
      )[0]
      if (!src || !dst) throw new NotFoundError('innov-finance-account')
      if (src.currency === dst.currency) {
        throw new BusinessRuleError('same-currency', 'Las cuentas deben tener monedas distintas.')
      }
      const convertedAmount =
        src.currency === 'USD'
          ? Math.round(body.originalAmount * body.exchangeRate * 100) / 100
          : Math.round((body.originalAmount / body.exchangeRate) * 100) / 100
      const conversionId = `conv-${Date.now()}`
      const outTxId = `ctx-${Date.now()}-out`
      const inTxId = `ctx-${Date.now()}-in`
      const date = new Date().toISOString().slice(0, 10)

      await cmd.insert(txEntity, {
        id: outTxId,
        empresaId: actor.empresaId,
        date,
        time: '00:00',
        type: 'expense',
        category: 'otros_egresos',
        currency: src.currency,
        accountId: src.id,
        entity: `Conversión ${src.currency}->${dst.currency}`,
        linkedVoucher: conversionId,
        description: `Conversión a ${dst.currency} (TC ${body.exchangeRate})`,
        amount: body.originalAmount,
        status: 'active',
        conversionId,
        createdBy: actor.userId,
      })
      await cmd.insert(txEntity, {
        id: inTxId,
        empresaId: actor.empresaId,
        date,
        time: '00:00',
        type: 'income',
        category: 'otros_ingresos',
        currency: dst.currency,
        accountId: dst.id,
        entity: `Conversión ${src.currency}->${dst.currency}`,
        linkedVoucher: conversionId,
        description: `Ingreso conversión desde ${src.currency} (TC ${body.exchangeRate})`,
        amount: convertedAmount,
        status: 'active',
        conversionId,
        createdBy: actor.userId,
      })
      await cmd.insert(conversionEntity, {
        id: conversionId,
        empresaId: actor.empresaId,
        date,
        originalAmount: body.originalAmount,
        originalCurrency: src.currency,
        exchangeRate: body.exchangeRate,
        convertedAmount,
        targetCurrency: dst.currency,
        sourceAccountId: src.id,
        targetAccountId: dst.id,
        outTxId,
        inTxId,
        createdBy: actor.userId,
        notes: body.notes ?? null,
      })
      return { conversionId, convertedAmount }
    })
  }

  @Post('receivables')
  @RequirePermission('cash', 'crear')
  async createReceivable(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(createReceivableSchema)) body: CreateReceivableBody
  ) {
    const id = `rec-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(receivableEntity, {
        id,
        empresaId: actor.empresaId,
        ...body,
        paidAmount: 0,
        status: 'pending',
      })
    })
    return { id }
  }

  @Post('receivables/:id/pay')
  @RequirePermission('cash', 'crear')
  async payReceivable(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(payReceivableSchema)) body: PayReceivableBody
  ) {
    return this.database.command(actor, async cmd => {
      const target = (
        await cmd.select().from(innovFinanceReceivables).where(eq(innovFinanceReceivables.id, id))
      )[0]
      if (!target) throw new NotFoundError('innov-finance-receivable')
      const pending = Math.max(0, target.totalAmount - target.paidAmount)
      if (body.amount > pending) {
        throw new BusinessRuleError('overpayment', `El monto supera el saldo pendiente (${pending}).`)
      }
      const txId = `ctx-${Date.now()}`
      await cmd.insert(txEntity, {
        id: txId,
        empresaId: actor.empresaId,
        date: new Date().toISOString().slice(0, 10),
        time: '00:00',
        type: target.kind === 'receivable' ? 'income' : 'expense',
        category: target.kind === 'receivable' ? 'cobro' : 'pago_proveedor',
        currency: target.currency,
        accountId: body.accountId ?? null,
        entity: target.entityName,
        linkedVoucher: target.contractId ?? target.id,
        description: body.note ?? `${target.kind === 'receivable' ? 'Cobro' : 'Pago'}: ${target.concept}`,
        amount: body.amount,
        status: 'active',
        clientId: target.clientId,
        contractId: target.contractId,
        projectId: target.projectId,
        quoteId: target.quoteId,
        receivableId: target.id,
        createdBy: actor.userId,
      })
      const nextPaid = Math.round((target.paidAmount + body.amount) * 100) / 100
      const nextStatus = nextPaid >= target.totalAmount ? 'paid' : 'partial'
      await cmd.updateUnversioned(receivableEntity, id, {
        paidAmount: nextPaid,
        status: nextStatus,
      })
      return { id, paidAmount: nextPaid, status: nextStatus, txId }
    })
  }

  @Post('closings')
  @RequirePermission('cash', 'editar')
  async closeCash(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(closeCashSchema)) body: CloseCashBody
  ) {
    return this.database.command(actor, async cmd => {
      const today = new Date().toISOString().slice(0, 10)
      const existingClosings = await cmd.select().from(innovFinanceClosings)
      const already = existingClosings.some(
        c => c.currency === body.currency && c.closedAt.slice(0, 10) === today
      )
      if (already) {
        throw new BusinessRuleError('already-closed', `La caja ${body.currency} ya fue cerrada hoy.`)
      }
      const txs = await cmd.select().from(innovFinanceTransactions)
      const systemBalance = txs
        .filter(t => t.status === 'active' && t.currency === body.currency)
        .reduce((acc, t) => (t.type === 'income' ? acc + t.amount : acc - t.amount), 0)
      const difference = Math.round((body.countedAmount - systemBalance) * 100) / 100
      const closingId = `cls-${Date.now()}`
      await cmd.insert(closingEntity, {
        id: closingId,
        empresaId: actor.empresaId,
        currency: body.currency,
        closedAt: new Date().toISOString(),
        systemBalance,
        countedAmount: body.countedAmount,
        difference,
        notes: body.notes,
      })
      return { id: closingId, systemBalance, difference }
    })
  }
}
