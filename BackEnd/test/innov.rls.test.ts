import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { v7 as uuidv7 } from 'uuid'
import type { Actor } from '../src/context/actor.ts'
import { auditedEntity } from '../src/db/command.ts'
import { Database } from '../src/db/database.ts'
import {
  innovContracts,
  innovDocuments,
  innovFinanceAccounts,
  innovFinanceTransactions,
  innovOpportunities,
  innovProjects,
  innovQuotes,
  innovTasks,
} from '../src/db/schema/index.ts'
import { NotFoundError } from '../src/http/errors.ts'
import { rawTestClient, testConfig } from './support/db.ts'

describe('INNOV Multiempresa — Aislamiento RLS e Integridad', () => {
  const db = new Database(testConfig(2))
  const empresaA = uuidv7()
  const empresaB = uuidv7()
  const userA = uuidv7()
  const userB = uuidv7()

  const actorA: Actor = {
    empresaId: empresaA,
    userId: userA,
    requestId: uuidv7(),
  }

  const actorB: Actor = {
    empresaId: empresaB,
    userId: userB,
    requestId: uuidv7(),
  }

  const oppEntity = auditedEntity(innovOpportunities, 'innov-opportunity')
  const quoteEntity = auditedEntity(innovQuotes, 'innov-quote')
  const contractEntity = auditedEntity(innovContracts, 'innov-contract')
  const projectEntity = auditedEntity(innovProjects, 'innov-project')
  const taskEntity = auditedEntity(innovTasks, 'innov-task')
  const docEntity = auditedEntity(innovDocuments, 'innov-document')
  const accEntity = auditedEntity(innovFinanceAccounts, 'innov-finance-account')
  const txEntity = auditedEntity(innovFinanceTransactions, 'innov-finance-transaction')

  const oppAId = `opp-a-${Date.now()}`
  const quoteAId = `qt-a-${Date.now()}`
  const ctrAId = `ctr-a-${Date.now()}`
  const prjAId = `prj-a-${Date.now()}`
  const tskAId = `tsk-a-${Date.now()}`
  const docAId = `doc-a-${Date.now()}`
  const accAId = `acc-a-${Date.now()}`
  const txAId = `ctx-a-${Date.now()}`

  beforeAll(async () => {
    const client = await rawTestClient()
    try {
      await client.query(
        'insert into companies (id, name, slug) values ($1, $2, $3), ($4, $5, $6)',
        [empresaA, 'Empresa Test A', `emp-a-${empresaA.slice(0, 8)}`, empresaB, 'Empresa Test B', `emp-b-${empresaB.slice(0, 8)}`]
      )
    } finally {
      await client.end()
    }
  })

  afterAll(async () => {
    const client = await rawTestClient()
    try {
      for (const tbl of [
        'innov_finance_transactions',
        'innov_finance_accounts',
        'innov_documents',
        'innov_tasks',
        'innov_projects',
        'innov_contracts',
        'innov_quotes',
        'innov_opportunities',
        'audit_log',
      ]) {
        await client.query(`delete from ${tbl} where empresa_id in ($1, $2)`, [empresaA, empresaB])
      }
      await client.query('delete from companies where id in ($1, $2)', [empresaA, empresaB])
    } finally {
      await client.end()
    }
    await db.onModuleDestroy()
  })

  it('Empresa A crea registros en todos los modulos y Empresa B recibe 0 filas por RLS', async () => {
    await db.command(actorA, async cmd => {
      await cmd.insert(oppEntity, {
        id: oppAId,
        empresaId: empresaA,
        code: 'OPP-001',
        title: 'CRM Privado A',
        clientName: 'Cliente A',
        estimatedAmount: 5000,
        currency: 'USD',
      })
      await cmd.insert(quoteEntity, {
        id: quoteAId,
        empresaId: empresaA,
        quoteNumber: 'PRE-001',
        title: 'Presupuesto A',
        clientName: 'Cliente A',
        issueDate: '2026-12-09',
        total: 5000,
        currency: 'USD',
      })
      await cmd.insert(contractEntity, {
        id: ctrAId,
        empresaId: empresaA,
        contractNumber: 'CTR-001',
        title: 'Contrato A',
        clientName: 'Cliente A',
        quoteId: quoteAId,
        amount: 5000,
        currency: 'USD',
      })
      await cmd.insert(projectEntity, {
        id: prjAId,
        empresaId: empresaA,
        code: 'PRJ-001',
        name: 'Proyecto A',
        clientName: 'Cliente A',
        contractId: ctrAId,
        budget: 5000,
        currency: 'USD',
      })
      await cmd.insert(taskEntity, {
        id: tskAId,
        empresaId: empresaA,
        code: 'TSK-001',
        title: 'Tarea A',
      })
      await cmd.insert(docEntity, {
        id: docAId,
        empresaId: empresaA,
        code: 'DOC-001',
        title: 'Spec A',
        fileName: 'spec.pdf',
      })
      await cmd.insert(accEntity, {
        id: accAId,
        empresaId: empresaA,
        name: 'Cuenta USD A',
        currency: 'USD',
      })
      await cmd.insert(txEntity, {
        id: txAId,
        empresaId: empresaA,
        date: '2026-12-09',
        type: 'income',
        category: 'cobro',
        currency: 'USD',
        accountId: accAId,
        amount: 2500,
      })
    })

    // Empresa A ve sus registros
    const aOpps = await db.read(empresaA, r => r.select().from(innovOpportunities).where(eq(innovOpportunities.id, oppAId)))
    expect(aOpps).toHaveLength(1)

    // Empresa B NO ve NINGUN registro de Empresa A (aislamiento estricto RLS)
    const [bOpps, bQuotes, bContracts, bProjects, bTasks, bDocs, bAccs, bTxs] = await db.read(empresaB, r =>
      Promise.all([
        r.select().from(innovOpportunities),
        r.select().from(innovQuotes),
        r.select().from(innovContracts),
        r.select().from(innovProjects),
        r.select().from(innovTasks),
        r.select().from(innovDocuments),
        r.select().from(innovFinanceAccounts),
        r.select().from(innovFinanceTransactions),
      ])
    )

    expect(bOpps).toHaveLength(0)
    expect(bQuotes).toHaveLength(0)
    expect(bContracts).toHaveLength(0)
    expect(bProjects).toHaveLength(0)
    expect(bTasks).toHaveLength(0)
    expect(bDocs).toHaveLength(0)
    expect(bAccs).toHaveLength(0)
    expect(bTxs).toHaveLength(0)
  })

  it('Empresa B no puede modificar un contrato o movimiento ajeno usando su ID', async () => {
    await expect(
      db.command(actorB, cmd =>
        cmd.updateUnversioned(contractEntity, ctrAId, { status: 'cancelled' })
      )
    ).rejects.toThrow(NotFoundError)

    await expect(
      db.command(actorB, cmd =>
        cmd.updateUnversioned(txEntity, txAId, { status: 'voided', voidReason: 'Intento cruzado' })
      )
    ).rejects.toThrow(NotFoundError)
  })
})
