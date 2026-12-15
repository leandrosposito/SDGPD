import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { companies } from './companies.ts'

/**
 * Tablas multiempresa de INNOV Company (CRM, Oportunidades, Presupuestos,
 * Contratos, Proyectos, Tareas, Documentos y Finanzas ARS/USD).
 * Todas llevan `empresa_id uuid NOT NULL` con RLS forzado en 0023_rls_innov.sql.
 * Los `id` son `text` para preservar identificadores locales durante la
 * migracion controlada desde localStorage hacia PostgreSQL.
 */

export const innovCompanyProfiles = pgTable(
  'innov_company_profiles',
  {
    empresaId: uuid('empresa_id')
      .primaryKey()
      .references(() => companies.id),
    tradeName: text('trade_name').notNull(),
    legalName: text('legal_name').notNull(),
    cuit: text('cuit').notNull().default(''),
    fiscalAddress: text('fiscal_address').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    whatsapp: text('whatsapp').notNull().default(''),
    website: text('website').notNull().default(''),
    ivaCondition: text('iva_condition').notNull().default('MT'),
    paymentDetails: text('payment_details').notNull().default(''),
    logoDataUrl: text('logo_data_url').notNull().default(''),
    commercialSettings: jsonb('commercial_settings').$type<Record<string, unknown>>(),
    systemPreferences: jsonb('system_preferences').$type<Record<string, unknown>>(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
)

export const innovClientCrmProfiles = pgTable(
  'innov_client_crm_profiles',
  {
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    clientId: text('client_id').notNull(),
    whatsapp: text('whatsapp').notNull().default(''),
    website: text('website').notNull().default(''),
    city: text('city').notNull().default(''),
    province: text('province').notNull().default(''),
    nextFollowUpDate: text('next_follow_up_date').notNull().default(''),
    nextFollowUpNote: text('next_follow_up_note').notNull().default(''),
    contacts: jsonb('contacts').$type<unknown[]>().notNull().default([]),
    interactions: jsonb('interactions').$type<unknown[]>().notNull().default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [unique('innov_client_crm_pk').on(t.empresaId, t.clientId)]
)

export const innovOpportunities = pgTable(
  'innov_opportunities',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    clientId: text('client_id').notNull().default(''),
    clientName: text('client_name').notNull(),
    serviceType: text('service_type').notNull().default(''),
    estimatedAmount: doublePrecision('estimated_amount').notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    probability: integer('probability').notNull().default(20),
    owner: text('owner').notNull().default('INNOV'),
    stage: text('stage').notNull().default('nuevo_contacto'),
    nextAction: text('next_action').notNull().default(''),
    followUpDate: text('follow_up_date').notNull().default(''),
    notes: text('notes').notNull().default(''),
    linkedQuoteId: text('linked_quote_id'),
    history: jsonb('history').$type<unknown[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('innov_opp_empresa_code_uk').on(t.empresaId, t.code),
    index('innov_opp_empresa_stage_idx').on(t.empresaId, t.stage),
  ]
)

export const innovQuotes = pgTable(
  'innov_quotes',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    quoteNumber: text('quote_number').notNull(),
    title: text('title').notNull(),
    clientId: text('client_id').notNull().default(''),
    clientName: text('client_name').notNull(),
    opportunityId: text('opportunity_id'),
    opportunityCode: text('opportunity_code'),
    issueDate: text('issue_date').notNull(),
    validUntil: text('valid_until').notNull().default(''),
    currency: text('currency').notNull().default('USD'),
    description: text('description').notNull().default(''),
    commercialConditions: text('commercial_conditions').notNull().default(''),
    paymentTerms: text('payment_terms').notNull().default(''),
    observations: text('observations').notNull().default(''),
    taxRatePercent: doublePrecision('tax_rate_percent').notNull().default(0),
    subtotal: doublePrecision('subtotal').notNull().default(0),
    discountTotal: doublePrecision('discount_total').notNull().default(0),
    taxAmount: doublePrecision('tax_amount').notNull().default(0),
    total: doublePrecision('total').notNull().default(0),
    status: text('status').notNull().default('draft'),
    items: jsonb('items').$type<unknown[]>().notNull().default([]),
    versions: jsonb('versions').$type<unknown[]>().notNull().default([]),
    convertedContractId: text('converted_contract_id'),
    convertedProjectId: text('converted_project_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('innov_quote_empresa_num_uk').on(t.empresaId, t.quoteNumber),
    index('innov_quote_empresa_status_idx').on(t.empresaId, t.status),
  ]
)

export const innovContracts = pgTable(
  'innov_contracts',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    contractNumber: text('contract_number').notNull(),
    title: text('title').notNull(),
    clientId: text('client_id').notNull().default(''),
    clientName: text('client_name').notNull(),
    projectId: text('project_id'),
    projectName: text('project_name'),
    quoteId: text('quote_id'),
    quoteNumber: text('quote_number'),
    type: text('type').notNull().default('development'),
    templateName: text('template_name'),
    license: text('license').notNull().default('MIT'),
    amount: doublePrecision('amount').notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    billingCycle: text('billing_cycle').notNull().default('milestone'),
    startDate: text('start_date').notNull().default(''),
    endDate: text('end_date').notNull().default(''),
    status: text('status').notNull().default('draft'),
    termsSummary: text('terms_summary').notNull().default(''),
    commercialConditions: text('commercial_conditions'),
    cancellationTerms: text('cancellation_terms'),
    version: integer('version').notNull().default(1),
    versions: jsonb('versions').$type<unknown[]>().notNull().default([]),
    acceptanceRecord: jsonb('acceptance_record').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('innov_ctr_empresa_num_uk').on(t.empresaId, t.contractNumber),
    index('innov_ctr_empresa_status_idx').on(t.empresaId, t.status),
  ]
)

export const innovProjects = pgTable(
  'innov_projects',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    name: text('name').notNull(),
    clientId: text('client_id').notNull().default(''),
    clientName: text('client_name').notNull(),
    contractId: text('contract_id'),
    quoteId: text('quote_id'),
    description: text('description').notNull().default(''),
    scope: text('scope'),
    stack: text('stack').notNull().default(''),
    repoUrl: text('repo_url').notNull().default(''),
    docsUrl: text('docs_url'),
    demoUrl: text('demo_url'),
    license: text('license').notNull().default('MIT'),
    owner: text('owner'),
    status: text('status').notNull().default('discovery'),
    budget: doublePrecision('budget').notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    estimatedHours: doublePrecision('estimated_hours'),
    startDate: text('start_date').notNull().default(''),
    targetDate: text('target_date').notNull().default(''),
    progress: integer('progress').notNull().default(0),
    milestones: jsonb('milestones').$type<unknown[]>().notNull().default([]),
    timeEntries: jsonb('time_entries').$type<unknown[]>().notNull().default([]),
    costs: jsonb('costs').$type<unknown[]>().notNull().default([]),
    comments: jsonb('comments').$type<unknown[]>().notNull().default([]),
    activityLog: jsonb('activity_log').$type<unknown[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [
    unique('innov_prj_empresa_code_uk').on(t.empresaId, t.code),
    index('innov_prj_empresa_status_idx').on(t.empresaId, t.status),
  ]
)

export const innovTasks = pgTable(
  'innov_tasks',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('internal'),
    priority: text('priority').notNull().default('medium'),
    status: text('status').notNull().default('todo'),
    dueDate: text('due_date').notNull().default(''),
    assignee: text('assignee').notNull().default('INNOV'),
    isMyDay: boolean('is_my_day').notNull().default(false),
    clientId: text('client_id'),
    clientName: text('client_name'),
    opportunityId: text('opportunity_id'),
    projectId: text('project_id'),
    contractId: text('contract_id'),
    subtasks: jsonb('subtasks').$type<unknown[]>().notNull().default([]),
    comments: jsonb('comments').$type<unknown[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [index('innov_task_empresa_status_idx').on(t.empresaId, t.status)]
)

export const innovDocuments = pgTable(
  'innov_documents',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('other'),
    entityType: text('entity_type').notNull().default('company'),
    entityId: text('entity_id'),
    entityLabel: text('entity_label'),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull().default('application/octet-stream'),
    sizeBytes: integer('size_bytes').notNull().default(0),
    dataUrl: text('data_url'),
    externalUrl: text('external_url'),
    currentVersion: integer('current_version').notNull().default(1),
    versions: jsonb('versions').$type<unknown[]>().notNull().default([]),
    createdBy: text('created_by').notNull().default('INNOV'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [index('innov_doc_empresa_cat_idx').on(t.empresaId, t.category)]
)

export const innovFinanceAccounts = pgTable(
  'innov_finance_accounts',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    kind: text('kind').notNull().default('cash'),
    currency: text('currency').notNull().default('ARS'),
    initialBalance: doublePrecision('initial_balance').notNull().default(0),
    isDefault: boolean('is_default').notNull().default(false),
  },
  t => [index('innov_facc_empresa_cur_idx').on(t.empresaId, t.currency)]
)

export const innovFinanceTransactions = pgTable(
  'innov_finance_transactions',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    date: text('date').notNull(),
    time: text('time').notNull().default('00:00'),
    type: text('type').notNull(),
    category: text('category').notNull(),
    currency: text('currency').notNull().default('ARS'),
    accountId: text('account_id'),
    entity: text('entity'),
    linkedVoucher: text('linked_voucher'),
    description: text('description').notNull().default(''),
    amount: doublePrecision('amount').notNull(),
    status: text('status').notNull().default('active'),
    voidReason: text('void_reason'),
    voidedAt: text('voided_at'),
    createdBy: text('created_by'),
    clientId: text('client_id'),
    projectId: text('project_id'),
    contractId: text('contract_id'),
    quoteId: text('quote_id'),
    receivableId: text('receivable_id'),
    transferGroupId: text('transfer_group_id'),
    conversionId: text('conversion_id'),
  },
  t => [index('innov_ftx_empresa_date_idx').on(t.empresaId, t.date, t.currency)]
)

export const innovFinanceReceivables = pgTable(
  'innov_finance_receivables',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    kind: text('kind').notNull(),
    entityName: text('entity_name').notNull(),
    clientId: text('client_id'),
    contractId: text('contract_id'),
    quoteId: text('quote_id'),
    projectId: text('project_id'),
    concept: text('concept').notNull().default(''),
    currency: text('currency').notNull().default('USD'),
    totalAmount: doublePrecision('total_amount').notNull(),
    paidAmount: doublePrecision('paid_amount').notNull().default(0),
    dueDate: text('due_date').notNull(),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [index('innov_frec_empresa_status_idx').on(t.empresaId, t.status)]
)

export const innovFinanceClosings = pgTable(
  'innov_finance_closings',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    currency: text('currency').notNull().default('ARS'),
    closedAt: text('closed_at').notNull(),
    systemBalance: doublePrecision('system_balance').notNull(),
    countedAmount: doublePrecision('counted_amount').notNull(),
    difference: doublePrecision('difference').notNull(),
    notes: text('notes').notNull().default(''),
    adjustmentId: text('adjustment_id'),
  },
  t => [index('innov_fcls_empresa_idx').on(t.empresaId, t.closedAt)]
)

export const innovFinanceConversions = pgTable(
  'innov_finance_conversions',
  {
    id: text('id').primaryKey(),
    empresaId: uuid('empresa_id')
      .notNull()
      .references(() => companies.id),
    date: text('date').notNull(),
    originalAmount: doublePrecision('original_amount').notNull(),
    originalCurrency: text('original_currency').notNull(),
    exchangeRate: doublePrecision('exchange_rate').notNull(),
    convertedAmount: doublePrecision('converted_amount').notNull(),
    targetCurrency: text('target_currency').notNull(),
    sourceAccountId: text('source_account_id').notNull(),
    targetAccountId: text('target_account_id').notNull(),
    outTxId: text('out_tx_id').notNull(),
    inTxId: text('in_tx_id').notNull(),
    createdBy: text('created_by').notNull().default('INNOV'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  t => [index('innov_fconv_empresa_idx').on(t.empresaId, t.date)]
)
