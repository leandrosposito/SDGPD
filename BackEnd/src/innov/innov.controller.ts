import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put } from '@nestjs/common'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { RequirePermission } from '../auth/route-policy.ts'
import { APP_CONFIG, type AppConfig } from '../config/config.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import { auditedEntity } from '../db/command.ts'
import { Database } from '../db/database.ts'
import {
  innovClientCrmProfiles,
  innovCompanyProfiles,
  innovContracts,
  innovDocuments,
  innovFinanceAccounts,
  innovFinanceClosings,
  innovFinanceConversions,
  innovFinanceReceivables,
  innovFinanceTransactions,
  innovOpportunities,
  innovProjects,
  innovQuotes,
  innovTasks,
} from '../db/schema/index.ts'
import { BusinessRuleError, ConflictError, NotFoundError } from '../http/errors.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { EnvCommunicationsAdapter } from './adapters/communications.port.ts'
import { StorageReadinessAdapter } from './adapters/storage.port.ts'

const opportunityEntity = auditedEntity(innovOpportunities, 'innov-opportunity')
const quoteEntity = auditedEntity(innovQuotes, 'innov-quote')
const contractEntity = auditedEntity(innovContracts, 'innov-contract')
const projectEntity = auditedEntity(innovProjects, 'innov-project')
const taskEntity = auditedEntity(innovTasks, 'innov-task')
const documentEntity = auditedEntity(innovDocuments, 'innov-document')
const financeAccountEntity = auditedEntity(innovFinanceAccounts, 'innov-finance-account')
const financeTxEntity = auditedEntity(innovFinanceTransactions, 'innov-finance-transaction')
const financeReceivableEntity = auditedEntity(innovFinanceReceivables, 'innov-finance-receivable')
const financeClosingEntity = auditedEntity(innovFinanceClosings, 'innov-finance-closing')
const financeConversionEntity = auditedEntity(innovFinanceConversions, 'innov-finance-conversion')

const idParamSchema = z.string().min(1)

const upsertProfileSchema = z.object({
  tradeName: z.string().min(1),
  legalName: z.string().min(1),
  cuit: z.string().default(''),
  fiscalAddress: z.string().default(''),
  email: z.string().default(''),
  phone: z.string().default(''),
  whatsapp: z.string().default(''),
  website: z.string().default(''),
  ivaCondition: z.string().default('MT'),
  paymentDetails: z.string().default(''),
  logoDataUrl: z.string().default(''),
  commercialSettings: z.record(z.string(), z.unknown()).optional(),
  systemPreferences: z.record(z.string(), z.unknown()).optional(),
})

const upsertClientCrmSchema = z.object({
  whatsapp: z.string().default(''),
  website: z.string().default(''),
  city: z.string().default(''),
  province: z.string().default(''),
  nextFollowUpDate: z.string().default(''),
  nextFollowUpNote: z.string().default(''),
  contacts: z.array(z.unknown()).default([]),
  interactions: z.array(z.unknown()).default([]),
})

const opportunityInputSchema = z.object({
  id: z.string().min(1).optional(),
  code: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  clientId: z.string().default(''),
  clientName: z.string().min(1),
  serviceType: z.string().default(''),
  estimatedAmount: z.number().nonnegative().default(0),
  currency: z.enum(['ARS', 'USD']).default('USD'),
  probability: z.number().int().min(0).max(100).default(20),
  owner: z.string().default('INNOV'),
  stage: z.string().default('nuevo_contacto'),
  nextAction: z.string().default(''),
  followUpDate: z.string().default(''),
  notes: z.string().default(''),
  history: z.array(z.unknown()).default([]),
})

const stagePatchSchema = z.object({
  stage: z.string().min(1),
  note: z.string().optional(),
})

const quoteInputSchema = z.object({
  id: z.string().min(1).optional(),
  quoteNumber: z.string().min(1),
  title: z.string().min(1),
  clientId: z.string().default(''),
  clientName: z.string().min(1),
  opportunityId: z.string().optional(),
  opportunityCode: z.string().optional(),
  issueDate: z.string().min(1),
  validUntil: z.string().default(''),
  currency: z.enum(['ARS', 'USD']).default('USD'),
  description: z.string().default(''),
  commercialConditions: z.string().default(''),
  paymentTerms: z.string().default(''),
  observations: z.string().default(''),
  taxRatePercent: z.number().nonnegative().default(0),
  subtotal: z.number().nonnegative().default(0),
  discountTotal: z.number().nonnegative().default(0),
  taxAmount: z.number().nonnegative().default(0),
  total: z.number().nonnegative().default(0),
  status: z.string().default('draft'),
  items: z.array(z.unknown()).default([]),
  versions: z.array(z.unknown()).default([]),
})

const statusPatchSchema = z.object({ status: z.string().min(1) })

const contractInputSchema = z.object({
  id: z.string().min(1).optional(),
  contractNumber: z.string().min(1),
  title: z.string().min(1),
  clientId: z.string().default(''),
  clientName: z.string().min(1),
  projectId: z.string().optional(),
  projectName: z.string().optional(),
  quoteId: z.string().optional(),
  quoteNumber: z.string().optional(),
  type: z.string().default('development'),
  templateName: z.string().optional(),
  license: z.string().default('MIT'),
  amount: z.number().nonnegative().default(0),
  currency: z.enum(['ARS', 'USD']).default('USD'),
  billingCycle: z.string().default('milestone'),
  startDate: z.string().default(''),
  endDate: z.string().default(''),
  status: z.string().default('draft'),
  termsSummary: z.string().default(''),
  commercialConditions: z.string().optional(),
  cancellationTerms: z.string().optional(),
})

const contractAcceptanceSchema = z.object({
  acceptedBy: z.string().min(1),
  method: z.string().min(1),
  note: z.string().optional(),
})

const projectInputSchema = z.object({
  id: z.string().min(1).optional(),
  code: z.string().min(1),
  name: z.string().min(1),
  clientId: z.string().default(''),
  clientName: z.string().min(1),
  contractId: z.string().optional(),
  quoteId: z.string().optional(),
  description: z.string().default(''),
  scope: z.string().optional(),
  stack: z.string().default(''),
  repoUrl: z.string().default(''),
  docsUrl: z.string().optional(),
  demoUrl: z.string().optional(),
  license: z.string().default('MIT'),
  owner: z.string().optional(),
  status: z.string().default('discovery'),
  budget: z.number().nonnegative().default(0),
  currency: z.enum(['ARS', 'USD']).default('USD'),
  estimatedHours: z.number().nonnegative().optional(),
  startDate: z.string().default(''),
  targetDate: z.string().default(''),
  progress: z.number().int().min(0).max(100).default(0),
  milestones: z.array(z.unknown()).default([]),
  timeEntries: z.array(z.unknown()).default([]),
  costs: z.array(z.unknown()).default([]),
  comments: z.array(z.unknown()).default([]),
  activityLog: z.array(z.unknown()).default([]),
})

const taskInputSchema = z.object({
  id: z.string().min(1).optional(),
  code: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  category: z.string().default('internal'),
  priority: z.string().default('medium'),
  status: z.string().default('todo'),
  dueDate: z.string().default(''),
  assignee: z.string().default('INNOV'),
  isMyDay: z.boolean().default(false),
  clientId: z.string().optional(),
  clientName: z.string().optional(),
  opportunityId: z.string().optional(),
  projectId: z.string().optional(),
  contractId: z.string().optional(),
  subtasks: z.array(z.unknown()).default([]),
  comments: z.array(z.unknown()).default([]),
})

const documentInputSchema = z.object({
  id: z.string().min(1).optional(),
  code: z.string().min(1),
  title: z.string().min(1),
  category: z.string().default('other'),
  entityType: z.string().default('company'),
  entityId: z.string().optional(),
  entityLabel: z.string().optional(),
  fileName: z.string().min(1),
  mimeType: z.string().default('application/octet-stream'),
  sizeBytes: z.number().int().nonnegative().default(0),
  dataUrl: z.string().optional(),
  externalUrl: z.string().optional(),
  versions: z.array(z.unknown()).default([]),
  createdBy: z.string().default('INNOV'),
})

const migrateLocalPayloadSchema = z.object({
  backup: z.object({
    version: z.number().int().min(1),
    companyProfile: z.record(z.string(), z.unknown()).optional(),
    commercialSettings: z.record(z.string(), z.unknown()).optional(),
    systemPreferences: z.record(z.string(), z.unknown()).optional(),
    clientCrm: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
    opportunities: z.array(z.record(z.string(), z.unknown())).optional(),
    quotes: z.array(z.record(z.string(), z.unknown())).optional(),
    contracts: z.array(z.record(z.string(), z.unknown())).optional(),
    projects: z.array(z.record(z.string(), z.unknown())).optional(),
    tasks: z.array(z.record(z.string(), z.unknown())).optional(),
    documents: z.array(z.record(z.string(), z.unknown())).optional(),
    cashAccounts: z.array(z.record(z.string(), z.unknown())).optional(),
    cashTransactions: z.array(z.record(z.string(), z.unknown())).optional(),
    cashConversions: z.array(z.record(z.string(), z.unknown())).optional(),
    receivables: z.array(z.record(z.string(), z.unknown())).optional(),
    cashClosings: z.array(z.record(z.string(), z.unknown())).optional(),
  }),
})

type UpsertProfileBody = z.infer<typeof upsertProfileSchema>
type UpsertClientCrmBody = z.infer<typeof upsertClientCrmSchema>
type OpportunityInputBody = z.infer<typeof opportunityInputSchema>
type StagePatchBody = z.infer<typeof stagePatchSchema>
type QuoteInputBody = z.infer<typeof quoteInputSchema>
type StatusPatchBody = z.infer<typeof statusPatchSchema>
type ContractInputBody = z.infer<typeof contractInputSchema>
type ContractAcceptanceBody = z.infer<typeof contractAcceptanceSchema>
type ProjectInputBody = z.infer<typeof projectInputSchema>
type TaskInputBody = z.infer<typeof taskInputSchema>
type DocumentInputBody = z.infer<typeof documentInputSchema>
type MigrateLocalBody = z.infer<typeof migrateLocalPayloadSchema>

function str(obj: Record<string, unknown>, key: string, fallback = ''): string {
  const v = obj[key]
  return typeof v === 'string' ? v : fallback
}

function num(obj: Record<string, unknown>, key: string, fallback = 0): number {
  const v = obj[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function bool(obj: Record<string, unknown>, key: string, fallback = false): boolean {
  const v = obj[key]
  return typeof v === 'boolean' ? v : fallback
}

function arr(obj: Record<string, unknown>, key: string): unknown[] {
  const v = obj[key]
  return Array.isArray(v) ? v : []
}

/**
 * Controlador REST multiempresa para INNOV Company (Perfil, CRM, Oportunidades,
 * Presupuestos, Contratos, Proyectos, Tareas, Documentos y Migracion).
 * Toda lectura y escritura aplica RLS mediante `actor.empresaId`.
 */
@Controller('innov')
export class InnovController {
  private readonly comms = new EnvCommunicationsAdapter()
  private readonly storage: StorageReadinessAdapter

  constructor(
    private readonly database: Database,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.storage = new StorageReadinessAdapter(config.files.supabase.bucket)
  }

  @Get('integrations/status')
  @RequirePermission('settings', 'ver')
  getIntegrationsStatus() {
    return {
      communications: this.comms.getStatus(),
      storage: this.storage.getStatus(),
    }
  }

  @Get('company-profile')
  @RequirePermission('settings', 'ver')
  async getCompanyProfile(@CurrentActor() actor: Actor) {
    const row = await this.database.read(
      actor.empresaId,
      async r =>
        (
          await r
            .select()
            .from(innovCompanyProfiles)
            .where(eq(innovCompanyProfiles.empresaId, actor.empresaId))
        )[0]
    )
    return row ?? null
  }

  @Put('company-profile')
  @RequirePermission('settings', 'editar')
  async upsertCompanyProfile(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(upsertProfileSchema)) body: UpsertProfileBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.upsertCompanyProfile({
        empresaId: actor.empresaId,
        tradeName: body.tradeName,
        legalName: body.legalName,
        cuit: body.cuit,
        fiscalAddress: body.fiscalAddress,
        email: body.email,
        phone: body.phone,
        whatsapp: body.whatsapp,
        website: body.website,
        ivaCondition: body.ivaCondition,
        paymentDetails: body.paymentDetails,
        logoDataUrl: body.logoDataUrl,
        commercialSettings: body.commercialSettings,
        systemPreferences: body.systemPreferences,
        updatedAt: new Date().toISOString(),
      })
    })
    return { ok: true }
  }

  @Get('client-crm/:clientId')
  @RequirePermission('clients', 'ver')
  async getClientCrm(
    @CurrentActor() actor: Actor,
    @Param('clientId', new ZodValidationPipe(idParamSchema)) clientId: string
  ) {
    const row = await this.database.read(
      actor.empresaId,
      async r =>
        (
          await r
            .select()
            .from(innovClientCrmProfiles)
            .where(eq(innovClientCrmProfiles.clientId, clientId))
        )[0]
    )
    return row ?? null
  }

  @Put('client-crm/:clientId')
  @RequirePermission('clients', 'editar')
  async upsertClientCrm(
    @CurrentActor() actor: Actor,
    @Param('clientId', new ZodValidationPipe(idParamSchema)) clientId: string,
    @Body(new ZodValidationPipe(upsertClientCrmSchema)) body: UpsertClientCrmBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.upsertClientCrmProfile({
        empresaId: actor.empresaId,
        clientId,
        whatsapp: body.whatsapp,
        website: body.website,
        city: body.city,
        province: body.province,
        nextFollowUpDate: body.nextFollowUpDate,
        nextFollowUpNote: body.nextFollowUpNote,
        contacts: body.contacts,
        interactions: body.interactions,
        updatedAt: new Date().toISOString(),
      })
    })
    return { ok: true }
  }

  // -------------------- OPORTUNIDADES --------------------

  @Get('opportunities')
  @RequirePermission('clients', 'ver')
  listOpportunities(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, r =>
      r.select().from(innovOpportunities).orderBy(desc(innovOpportunities.createdAt))
    )
  }

  @Post('opportunities')
  @RequirePermission('clients', 'crear')
  async createOpportunity(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(opportunityInputSchema)) body: OpportunityInputBody
  ) {
    const id = body.id ?? `opp-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(opportunityEntity, {
        id,
        empresaId: actor.empresaId,
        code: body.code,
        title: body.title,
        description: body.description,
        clientId: body.clientId,
        clientName: body.clientName,
        serviceType: body.serviceType,
        estimatedAmount: body.estimatedAmount,
        currency: body.currency,
        probability: body.probability,
        owner: body.owner,
        stage: body.stage,
        nextAction: body.nextAction,
        followUpDate: body.followUpDate,
        notes: body.notes,
        history: body.history,
      })
    })
    return { id }
  }

  @Put('opportunities/:id')
  @RequirePermission('clients', 'editar')
  async updateOpportunity(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(opportunityInputSchema)) body: OpportunityInputBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(opportunityEntity, id, {
        title: body.title,
        description: body.description,
        clientId: body.clientId,
        clientName: body.clientName,
        serviceType: body.serviceType,
        estimatedAmount: body.estimatedAmount,
        currency: body.currency,
        probability: body.probability,
        owner: body.owner,
        stage: body.stage,
        nextAction: body.nextAction,
        followUpDate: body.followUpDate,
        notes: body.notes,
        history: body.history,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id }
  }

  @Patch('opportunities/:id/stage')
  @RequirePermission('clients', 'editar')
  async patchOpportunityStage(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(stagePatchSchema)) body: StagePatchBody
  ) {
    await this.database.command(actor, async cmd => {
      const existing = (
        await cmd.select().from(innovOpportunities).where(eq(innovOpportunities.id, id))
      )[0]
      if (!existing) throw new NotFoundError('innov-opportunity')
      const nextHistory = [
        {
          id: `oh-${Date.now()}`,
          at: new Date().toISOString(),
          fromStage: existing.stage,
          toStage: body.stage,
          note: body.note ?? '',
        },
        ...existing.history,
      ]
      await cmd.updateUnversioned(opportunityEntity, id, {
        stage: body.stage,
        history: nextHistory,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id, stage: body.stage }
  }

  // -------------------- PRESUPUESTOS --------------------

  @Get('quotes')
  @RequirePermission('orders', 'ver')
  listQuotes(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, r =>
      r.select().from(innovQuotes).orderBy(desc(innovQuotes.createdAt))
    )
  }

  @Post('quotes')
  @RequirePermission('orders', 'crear')
  async createQuote(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(quoteInputSchema)) body: QuoteInputBody
  ) {
    const id = body.id ?? `qt-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(quoteEntity, {
        id,
        empresaId: actor.empresaId,
        quoteNumber: body.quoteNumber,
        title: body.title,
        clientId: body.clientId,
        clientName: body.clientName,
        opportunityId: body.opportunityId,
        opportunityCode: body.opportunityCode,
        issueDate: body.issueDate,
        validUntil: body.validUntil,
        currency: body.currency,
        description: body.description,
        commercialConditions: body.commercialConditions,
        paymentTerms: body.paymentTerms,
        observations: body.observations,
        taxRatePercent: body.taxRatePercent,
        subtotal: body.subtotal,
        discountTotal: body.discountTotal,
        taxAmount: body.taxAmount,
        total: body.total,
        status: body.status,
        items: body.items,
        versions: body.versions,
      })
    })
    return { id }
  }

  @Put('quotes/:id')
  @RequirePermission('orders', 'editar')
  async updateQuote(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(quoteInputSchema)) body: QuoteInputBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(quoteEntity, id, {
        title: body.title,
        clientId: body.clientId,
        clientName: body.clientName,
        issueDate: body.issueDate,
        validUntil: body.validUntil,
        currency: body.currency,
        description: body.description,
        commercialConditions: body.commercialConditions,
        paymentTerms: body.paymentTerms,
        observations: body.observations,
        taxRatePercent: body.taxRatePercent,
        subtotal: body.subtotal,
        discountTotal: body.discountTotal,
        taxAmount: body.taxAmount,
        total: body.total,
        status: body.status,
        items: body.items,
        versions: body.versions,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id }
  }

  @Patch('quotes/:id/status')
  @RequirePermission('orders', 'editar')
  async patchQuoteStatus(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(statusPatchSchema)) body: StatusPatchBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(quoteEntity, id, {
        status: body.status,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id, status: body.status }
  }

  @Post('quotes/:id/convert')
  @RequirePermission('orders', 'crear')
  async convertQuote(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string
  ) {
    return this.database.command(actor, async cmd => {
      const quote = (await cmd.select().from(innovQuotes).where(eq(innovQuotes.id, id)))[0]
      if (!quote) throw new NotFoundError('innov-quote')
      if (quote.convertedContractId || quote.convertedProjectId) {
        throw new ConflictError(
          'quote-already-converted',
          'Este presupuesto ya fue convertido en contrato y proyecto.'
        )
      }
      const contractId = `ctr-${Date.now()}`
      const projectId = `prj-${Date.now()}`
      const nowIso = new Date().toISOString()
      const contractNumber = `CTR-${String(Date.now()).slice(-4)}`
      const projectCode = `PRJ-${String(Date.now()).slice(-4)}`

      await cmd.insert(projectEntity, {
        id: projectId,
        empresaId: actor.empresaId,
        code: projectCode,
        name: quote.title,
        clientId: quote.clientId,
        clientName: quote.clientName,
        contractId,
        quoteId: quote.id,
        description: quote.description,
        status: 'planning',
        budget: quote.total,
        currency: quote.currency,
        startDate: nowIso.slice(0, 10),
        progress: 0,
      })

      await cmd.insert(contractEntity, {
        id: contractId,
        empresaId: actor.empresaId,
        contractNumber,
        title: quote.title,
        clientId: quote.clientId,
        clientName: quote.clientName,
        projectId,
        projectName: quote.title,
        quoteId: quote.id,
        quoteNumber: quote.quoteNumber,
        amount: quote.total,
        currency: quote.currency,
        startDate: nowIso.slice(0, 10),
        status: 'draft',
        termsSummary: quote.description,
        commercialConditions: quote.commercialConditions,
      })

      await cmd.updateUnversioned(quoteEntity, id, {
        status: 'approved',
        convertedContractId: contractId,
        convertedProjectId: projectId,
        updatedAt: nowIso,
      })

      return { contractId, projectId }
    })
  }

  // -------------------- CONTRATOS --------------------

  @Get('contracts')
  @RequirePermission('orders', 'ver')
  listContracts(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, r =>
      r.select().from(innovContracts).orderBy(desc(innovContracts.createdAt))
    )
  }

  @Post('contracts')
  @RequirePermission('orders', 'crear')
  async createContract(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(contractInputSchema)) body: ContractInputBody
  ) {
    const id = body.id ?? `ctr-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(contractEntity, {
        id,
        empresaId: actor.empresaId,
        ...body,
        versions: [],
      })
    })
    return { id }
  }

  @Put('contracts/:id')
  @RequirePermission('orders', 'editar')
  async updateContract(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(contractInputSchema)) body: ContractInputBody
  ) {
    await this.database.command(actor, async cmd => {
      const existing = (await cmd.select().from(innovContracts).where(eq(innovContracts.id, id)))[0]
      if (!existing) throw new NotFoundError('innov-contract')
      const nextVersion = existing.version + 1
      await cmd.updateUnversioned(contractEntity, id, {
        title: body.title,
        clientId: body.clientId,
        clientName: body.clientName,
        projectId: body.projectId,
        projectName: body.projectName,
        quoteId: body.quoteId,
        quoteNumber: body.quoteNumber,
        type: body.type,
        templateName: body.templateName,
        license: body.license,
        amount: body.amount,
        currency: body.currency,
        billingCycle: body.billingCycle,
        startDate: body.startDate,
        endDate: body.endDate,
        status: body.status,
        termsSummary: body.termsSummary,
        commercialConditions: body.commercialConditions,
        cancellationTerms: body.cancellationTerms,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id }
  }

  @Patch('contracts/:id/status')
  @RequirePermission('orders', 'editar')
  async patchContractStatus(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(statusPatchSchema)) body: StatusPatchBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(contractEntity, id, {
        status: body.status,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id, status: body.status }
  }

  @Post('contracts/:id/acceptance')
  @RequirePermission('orders', 'editar')
  async registerContractAcceptance(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(contractAcceptanceSchema)) body: ContractAcceptanceBody
  ) {
    await this.database.command(actor, async cmd => {
      const existing = (await cmd.select().from(innovContracts).where(eq(innovContracts.id, id)))[0]
      if (!existing) throw new NotFoundError('innov-contract')
      await cmd.updateUnversioned(contractEntity, id, {
        status: existing.status === 'draft' || existing.status === 'sent' ? 'signed' : existing.status,
        acceptanceRecord: {
          acceptedBy: body.acceptedBy,
          acceptedAt: new Date().toISOString(),
          method: body.method,
          note: body.note,
        },
        updatedAt: new Date().toISOString(),
      })
    })
    return { id }
  }

  // -------------------- PROYECTOS --------------------

  @Get('projects')
  @RequirePermission('orders', 'ver')
  listProjects(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, r =>
      r.select().from(innovProjects).orderBy(desc(innovProjects.createdAt))
    )
  }

  @Post('projects')
  @RequirePermission('orders', 'crear')
  async createProject(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(projectInputSchema)) body: ProjectInputBody
  ) {
    const id = body.id ?? `prj-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(projectEntity, {
        id,
        empresaId: actor.empresaId,
        ...body,
      })
    })
    return { id }
  }

  @Put('projects/:id')
  @RequirePermission('orders', 'editar')
  async updateProject(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(projectInputSchema)) body: ProjectInputBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(projectEntity, id, {
        name: body.name,
        clientId: body.clientId,
        clientName: body.clientName,
        contractId: body.contractId,
        quoteId: body.quoteId,
        description: body.description,
        scope: body.scope,
        stack: body.stack,
        repoUrl: body.repoUrl,
        docsUrl: body.docsUrl,
        demoUrl: body.demoUrl,
        license: body.license,
        owner: body.owner,
        status: body.status,
        budget: body.budget,
        currency: body.currency,
        estimatedHours: body.estimatedHours,
        startDate: body.startDate,
        targetDate: body.targetDate,
        progress: body.progress,
        milestones: body.milestones,
        timeEntries: body.timeEntries,
        costs: body.costs,
        comments: body.comments,
        activityLog: body.activityLog,
      })
    })
    return { id }
  }

  @Patch('projects/:id/status')
  @RequirePermission('orders', 'editar')
  async patchProjectStatus(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(statusPatchSchema)) body: StatusPatchBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(projectEntity, id, {
        status: body.status,
      })
    })
    return { id, status: body.status }
  }

  // -------------------- TAREAS --------------------

  @Get('tasks')
  @RequirePermission('clients', 'ver')
  listTasks(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, r =>
      r.select().from(innovTasks).orderBy(desc(innovTasks.createdAt))
    )
  }

  @Post('tasks')
  @RequirePermission('clients', 'crear')
  async createTask(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(taskInputSchema)) body: TaskInputBody
  ) {
    const id = body.id ?? `tsk-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(taskEntity, {
        id,
        empresaId: actor.empresaId,
        ...body,
      })
    })
    return { id }
  }

  @Put('tasks/:id')
  @RequirePermission('clients', 'editar')
  async updateTask(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string,
    @Body(new ZodValidationPipe(taskInputSchema)) body: TaskInputBody
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.updateUnversioned(taskEntity, id, {
        title: body.title,
        description: body.description,
        category: body.category,
        priority: body.priority,
        status: body.status,
        dueDate: body.dueDate,
        assignee: body.assignee,
        isMyDay: body.isMyDay,
        clientId: body.clientId,
        clientName: body.clientName,
        opportunityId: body.opportunityId,
        projectId: body.projectId,
        contractId: body.contractId,
        subtasks: body.subtasks,
        comments: body.comments,
        updatedAt: new Date().toISOString(),
      })
    })
    return { id }
  }

  @Delete('tasks/:id')
  @RequirePermission('clients', 'editar')
  async deleteTask(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.removeChild(taskEntity, id)
    })
    return { deleted: true }
  }

  // -------------------- DOCUMENTOS --------------------

  @Get('documents')
  @RequirePermission('clients', 'ver')
  listDocuments(@CurrentActor() actor: Actor) {
    return this.database.read(actor.empresaId, r =>
      r.select().from(innovDocuments).orderBy(desc(innovDocuments.updatedAt))
    )
  }

  @Post('documents')
  @RequirePermission('clients', 'crear')
  async createDocument(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(documentInputSchema)) body: DocumentInputBody
  ) {
    const id = body.id ?? `doc-${Date.now()}`
    await this.database.command(actor, async cmd => {
      await cmd.insert(documentEntity, {
        id,
        empresaId: actor.empresaId,
        ...body,
        currentVersion: Math.max(1, body.versions.length),
      })
    })
    return { id }
  }

  @Delete('documents/:id')
  @RequirePermission('clients', 'editar')
  async deleteDocument(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodValidationPipe(idParamSchema)) id: string
  ) {
    await this.database.command(actor, async cmd => {
      await cmd.removeChild(documentEntity, id)
    })
    return { deleted: true }
  }

  // -------------------- MIGRACION CONTROLADA --------------------

  @Post('migrate-local')
  @RequirePermission('settings', 'editar')
  async migrateLocal(
    @CurrentActor() actor: Actor,
    @Body(new ZodValidationPipe(migrateLocalPayloadSchema)) body: MigrateLocalBody
  ) {
    const { backup } = body
    const inserted = {
      opportunities: 0,
      quotes: 0,
      contracts: 0,
      projects: 0,
      tasks: 0,
      documents: 0,
      cashAccounts: 0,
      cashTransactions: 0,
      cashConversions: 0,
      receivables: 0,
      cashClosings: 0,
    }
    const skippedExisting = {
      opportunities: 0,
      quotes: 0,
      contracts: 0,
      projects: 0,
      tasks: 0,
      documents: 0,
      cashAccounts: 0,
      cashTransactions: 0,
      cashConversions: 0,
      receivables: 0,
      cashClosings: 0,
    }
    const warnings: string[] = []

    await this.database.command(actor, async cmd => {
      if (backup.companyProfile) {
        const cp = backup.companyProfile
        await cmd.upsertCompanyProfile({
          empresaId: actor.empresaId,
          tradeName: str(cp, 'tradeName', 'INNOV Company'),
          legalName: str(cp, 'legalName', 'INNOV Company'),
          cuit: str(cp, 'cuit'),
          fiscalAddress: str(cp, 'fiscalAddress'),
          email: str(cp, 'email'),
          phone: str(cp, 'phone'),
          whatsapp: str(cp, 'whatsapp'),
          website: str(cp, 'website'),
          ivaCondition: str(cp, 'ivaCondition', 'MT'),
          paymentDetails: str(cp, 'paymentDetails'),
          logoDataUrl: str(cp, 'logoDataUrl'),
          commercialSettings: backup.commercialSettings,
          systemPreferences: backup.systemPreferences,
          updatedAt: new Date().toISOString(),
        })
      }

      if (backup.clientCrm) {
        for (const [clientId, crm] of Object.entries(backup.clientCrm)) {
          await cmd.upsertClientCrmProfile({
            empresaId: actor.empresaId,
            clientId,
            whatsapp: str(crm, 'whatsapp'),
            website: str(crm, 'website'),
            city: str(crm, 'city'),
            province: str(crm, 'province'),
            nextFollowUpDate: str(crm, 'nextFollowUpDate'),
            nextFollowUpNote: str(crm, 'nextFollowUpNote'),
            contacts: arr(crm, 'contacts'),
            interactions: arr(crm, 'interactions'),
            updatedAt: new Date().toISOString(),
          })
        }
      }

      for (const row of backup.opportunities ?? []) {
        const id = str(row, 'id')
        if (!id) {
          warnings.push('Oportunidad sin id omitida')
          continue
        }
        const exists = await cmd.select({ id: innovOpportunities.id }).from(innovOpportunities).where(eq(innovOpportunities.id, id))
        if (exists.length > 0) {
          skippedExisting.opportunities += 1
          continue
        }
        await cmd.insert(opportunityEntity, {
          id,
          empresaId: actor.empresaId,
          code: str(row, 'code', id),
          title: str(row, 'title', 'Oportunidad'),
          description: str(row, 'description'),
          clientId: str(row, 'clientId'),
          clientName: str(row, 'clientName', 'Cliente'),
          serviceType: str(row, 'serviceType'),
          estimatedAmount: num(row, 'estimatedAmount'),
          currency: str(row, 'currency', 'USD'),
          probability: Math.round(num(row, 'probability', 20)),
          owner: str(row, 'owner', 'INNOV'),
          stage: str(row, 'stage', 'nuevo_contacto'),
          nextAction: str(row, 'nextAction'),
          followUpDate: str(row, 'followUpDate'),
          notes: str(row, 'notes'),
          history: arr(row, 'history'),
        })
        inserted.opportunities += 1
      }

      for (const row of backup.quotes ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovQuotes.id }).from(innovQuotes).where(eq(innovQuotes.id, id))
        if (exists.length > 0) {
          skippedExisting.quotes += 1
          continue
        }
        await cmd.insert(quoteEntity, {
          id,
          empresaId: actor.empresaId,
          quoteNumber: str(row, 'quoteNumber', id),
          title: str(row, 'title', 'Presupuesto'),
          clientId: str(row, 'clientId'),
          clientName: str(row, 'clientName', 'Cliente'),
          opportunityId: str(row, 'opportunityId') || null,
          opportunityCode: str(row, 'opportunityCode') || null,
          issueDate: str(row, 'issueDate', new Date().toISOString().slice(0, 10)),
          validUntil: str(row, 'validUntil'),
          currency: str(row, 'currency', 'USD'),
          description: str(row, 'description'),
          commercialConditions: str(row, 'commercialConditions'),
          paymentTerms: str(row, 'paymentTerms'),
          observations: str(row, 'observations'),
          taxRatePercent: num(row, 'taxRatePercent'),
          subtotal: num(row, 'subtotal'),
          discountTotal: num(row, 'discountTotal'),
          taxAmount: num(row, 'taxAmount'),
          total: num(row, 'total'),
          status: str(row, 'status', 'draft'),
          items: arr(row, 'items'),
          versions: arr(row, 'versions'),
        })
        inserted.quotes += 1
      }

      for (const row of backup.contracts ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovContracts.id }).from(innovContracts).where(eq(innovContracts.id, id))
        if (exists.length > 0) {
          skippedExisting.contracts += 1
          continue
        }
        await cmd.insert(contractEntity, {
          id,
          empresaId: actor.empresaId,
          contractNumber: str(row, 'contractNumber', id),
          title: str(row, 'title', 'Contrato'),
          clientId: str(row, 'clientId'),
          clientName: str(row, 'clientName', 'Cliente'),
          projectId: str(row, 'projectId') || null,
          projectName: str(row, 'projectName') || null,
          quoteId: str(row, 'quoteId') || null,
          quoteNumber: str(row, 'quoteNumber') || null,
          type: str(row, 'type', 'development'),
          templateName: str(row, 'templateName') || null,
          license: str(row, 'license', 'MIT'),
          amount: num(row, 'amount'),
          currency: str(row, 'currency', 'USD'),
          billingCycle: str(row, 'billingCycle', 'milestone'),
          startDate: str(row, 'startDate'),
          endDate: str(row, 'endDate'),
          status: str(row, 'status', 'draft'),
          termsSummary: str(row, 'termsSummary'),
          commercialConditions: str(row, 'commercialConditions') || null,
          cancellationTerms: str(row, 'cancellationTerms') || null,
          version: Math.max(1, Math.round(num(row, 'version', 1))),
          versions: arr(row, 'versions'),
        })
        inserted.contracts += 1
      }

      for (const row of backup.projects ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovProjects.id }).from(innovProjects).where(eq(innovProjects.id, id))
        if (exists.length > 0) {
          skippedExisting.projects += 1
          continue
        }
        await cmd.insert(projectEntity, {
          id,
          empresaId: actor.empresaId,
          code: str(row, 'code', id),
          name: str(row, 'name', 'Proyecto'),
          clientId: str(row, 'clientId'),
          clientName: str(row, 'clientName', 'Cliente'),
          contractId: str(row, 'contractId') || null,
          quoteId: str(row, 'quoteId') || null,
          description: str(row, 'description'),
          scope: str(row, 'scope') || null,
          stack: str(row, 'stack'),
          repoUrl: str(row, 'repoUrl'),
          docsUrl: str(row, 'docsUrl') || null,
          demoUrl: str(row, 'demoUrl') || null,
          license: str(row, 'license', 'MIT'),
          owner: str(row, 'owner') || null,
          status: str(row, 'status', 'discovery'),
          budget: num(row, 'budget'),
          currency: str(row, 'currency', 'USD'),
          estimatedHours: num(row, 'estimatedHours') || null,
          startDate: str(row, 'startDate'),
          targetDate: str(row, 'targetDate'),
          progress: Math.round(num(row, 'progress')),
          milestones: arr(row, 'milestones'),
          timeEntries: arr(row, 'timeEntries'),
          costs: arr(row, 'costs'),
          comments: arr(row, 'comments'),
          activityLog: arr(row, 'activityLog'),
        })
        inserted.projects += 1
      }

      for (const row of backup.tasks ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovTasks.id }).from(innovTasks).where(eq(innovTasks.id, id))
        if (exists.length > 0) {
          skippedExisting.tasks += 1
          continue
        }
        await cmd.insert(taskEntity, {
          id,
          empresaId: actor.empresaId,
          code: str(row, 'code', id),
          title: str(row, 'title', 'Tarea'),
          description: str(row, 'description'),
          category: str(row, 'category', 'internal'),
          priority: str(row, 'priority', 'medium'),
          status: str(row, 'status', 'todo'),
          dueDate: str(row, 'dueDate'),
          assignee: str(row, 'assignee', 'INNOV'),
          isMyDay: bool(row, 'isMyDay'),
          clientId: str(row, 'clientId') || null,
          clientName: str(row, 'clientName') || null,
          opportunityId: str(row, 'opportunityId') || null,
          projectId: str(row, 'projectId') || null,
          contractId: str(row, 'contractId') || null,
          subtasks: arr(row, 'subtasks'),
          comments: arr(row, 'comments'),
        })
        inserted.tasks += 1
      }

      for (const row of backup.documents ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovDocuments.id }).from(innovDocuments).where(eq(innovDocuments.id, id))
        if (exists.length > 0) {
          skippedExisting.documents += 1
          continue
        }
        await cmd.insert(documentEntity, {
          id,
          empresaId: actor.empresaId,
          code: str(row, 'code', id),
          title: str(row, 'title', 'Documento'),
          category: str(row, 'category', 'other'),
          entityType: str(row, 'entityType', 'company'),
          entityId: str(row, 'entityId') || null,
          entityLabel: str(row, 'entityLabel') || null,
          fileName: str(row, 'fileName', 'documento'),
          mimeType: str(row, 'mimeType', 'application/octet-stream'),
          sizeBytes: Math.round(num(row, 'sizeBytes')),
          dataUrl: str(row, 'dataUrl') || null,
          externalUrl: str(row, 'externalUrl') || null,
          currentVersion: Math.max(1, Math.round(num(row, 'currentVersion', 1))),
          versions: arr(row, 'versions'),
          createdBy: str(row, 'createdBy', 'INNOV'),
        })
        inserted.documents += 1
      }

      for (const row of backup.cashAccounts ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovFinanceAccounts.id }).from(innovFinanceAccounts).where(eq(innovFinanceAccounts.id, id))
        if (exists.length > 0) {
          skippedExisting.cashAccounts += 1
          continue
        }
        await cmd.insert(financeAccountEntity, {
          id,
          empresaId: actor.empresaId,
          name: str(row, 'name', 'Cuenta'),
          kind: str(row, 'kind', 'cash'),
          currency: str(row, 'currency', 'ARS'),
          initialBalance: num(row, 'initialBalance'),
          isDefault: bool(row, 'isDefault'),
        })
        inserted.cashAccounts += 1
      }

      for (const row of backup.cashTransactions ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovFinanceTransactions.id }).from(innovFinanceTransactions).where(eq(innovFinanceTransactions.id, id))
        if (exists.length > 0) {
          skippedExisting.cashTransactions += 1
          continue
        }
        await cmd.insert(financeTxEntity, {
          id,
          empresaId: actor.empresaId,
          date: str(row, 'date', new Date().toISOString().slice(0, 10)),
          time: str(row, 'time', '00:00'),
          type: str(row, 'type', 'income'),
          category: str(row, 'category', 'cobro'),
          currency: str(row, 'currency', 'ARS'),
          accountId: str(row, 'accountId') || null,
          entity: str(row, 'entity') || null,
          linkedVoucher: str(row, 'linkedVoucher') || null,
          description: str(row, 'description'),
          amount: num(row, 'amount'),
          status: str(row, 'status', 'active'),
          voidReason: str(row, 'voidReason') || null,
          voidedAt: str(row, 'voidedAt') || null,
          createdBy: str(row, 'createdBy') || null,
          clientId: str(row, 'clientId') || null,
          projectId: str(row, 'projectId') || null,
          contractId: str(row, 'contractId') || null,
          quoteId: str(row, 'quoteId') || null,
          receivableId: str(row, 'receivableId') || null,
          transferGroupId: str(row, 'transferGroupId') || null,
          conversionId: str(row, 'conversionId') || null,
        })
        inserted.cashTransactions += 1
      }

      for (const row of backup.cashConversions ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovFinanceConversions.id }).from(innovFinanceConversions).where(eq(innovFinanceConversions.id, id))
        if (exists.length > 0) {
          skippedExisting.cashConversions += 1
          continue
        }
        await cmd.insert(financeConversionEntity, {
          id,
          empresaId: actor.empresaId,
          date: str(row, 'date', new Date().toISOString().slice(0, 10)),
          originalAmount: num(row, 'originalAmount'),
          originalCurrency: str(row, 'originalCurrency', 'USD'),
          exchangeRate: num(row, 'exchangeRate', 1),
          convertedAmount: num(row, 'convertedAmount'),
          targetCurrency: str(row, 'targetCurrency', 'ARS'),
          sourceAccountId: str(row, 'sourceAccountId'),
          targetAccountId: str(row, 'targetAccountId'),
          outTxId: str(row, 'outTxId'),
          inTxId: str(row, 'inTxId'),
          createdBy: str(row, 'createdBy', 'INNOV'),
          notes: str(row, 'notes') || null,
        })
        inserted.cashConversions += 1
      }

      for (const row of backup.receivables ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovFinanceReceivables.id }).from(innovFinanceReceivables).where(eq(innovFinanceReceivables.id, id))
        if (exists.length > 0) {
          skippedExisting.receivables += 1
          continue
        }
        await cmd.insert(financeReceivableEntity, {
          id,
          empresaId: actor.empresaId,
          kind: str(row, 'kind', 'receivable'),
          entityName: str(row, 'entityName', 'Cliente'),
          clientId: str(row, 'clientId') || null,
          contractId: str(row, 'contractId') || null,
          quoteId: str(row, 'quoteId') || null,
          projectId: str(row, 'projectId') || null,
          concept: str(row, 'concept'),
          currency: str(row, 'currency', 'USD'),
          totalAmount: num(row, 'totalAmount'),
          paidAmount: num(row, 'paidAmount'),
          dueDate: str(row, 'dueDate', new Date().toISOString().slice(0, 10)),
          status: str(row, 'status', 'pending'),
        })
        inserted.receivables += 1
      }

      for (const row of backup.cashClosings ?? []) {
        const id = str(row, 'id')
        if (!id) continue
        const exists = await cmd.select({ id: innovFinanceClosings.id }).from(innovFinanceClosings).where(eq(innovFinanceClosings.id, id))
        if (exists.length > 0) {
          skippedExisting.cashClosings += 1
          continue
        }
        await cmd.insert(financeClosingEntity, {
          id,
          empresaId: actor.empresaId,
          currency: str(row, 'currency', 'ARS'),
          closedAt: str(row, 'closedAt', new Date().toISOString()),
          systemBalance: num(row, 'systemBalance'),
          countedAmount: num(row, 'countedAmount'),
          difference: num(row, 'difference'),
          notes: str(row, 'notes'),
          adjustmentId: str(row, 'adjustmentId') || null,
        })
        inserted.cashClosings += 1
      }
    })

    return {
      migratedAt: new Date().toISOString(),
      inserted,
      skippedExisting,
      warnings,
    }
  }
}
