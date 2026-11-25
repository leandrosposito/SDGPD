import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common'
import {
  type Client,
  type ClientErrorCode,
  type ClientListQuery,
  clientListQuerySchema,
  type ClientPage,
  type ClientSearchQuery,
  clientSearchQuerySchema,
  type ClientSearchResult,
  type CreateClientRequest,
  createClientRequestSchema,
  idSchema,
  type UpdateClientRequest,
  updateClientRequestSchema,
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
import { clients, priceLists } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, NotFoundError } from '../http/errors.ts'
import { ListQueryPipe } from '../http/list-query.pipe.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { containsAny } from '../masters/masters.queries.ts'
import { clientEntity, toClient } from './catalog.queries.ts'

/** Texto de búsqueda de cliente: razón social, nombre de fantasía o CUIT (ADR-016). */
const searchColumns = [clients.clientName, clients.tradeName, clients.cuit]

/**
 * Clientes (maestro de `ClientAccount`; módulo `clients` de la matriz). Sin movimientos ni saldos:
 * la cuenta corriente llega en BE-9. Lo que el frontend lee con `getClientById` (un pedido viejo que
 * resuelve su cliente) es `GET /clients/:id`, que NO filtra por estado.
 */
@Controller('clients')
export class ClientsController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('clients', 'ver')
  list(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(clientListQuerySchema)) query: ClientListQuery): Promise<ClientPage> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.search === undefined ? undefined : containsAny(query.search, searchColumns),
        query.isActive === undefined ? undefined : eq(clients.isActive, query.isActive),
        query.zone === undefined ? undefined : eq(clients.zone, query.zone),
        query.priceListId === undefined ? undefined : eq(clients.priceListId, query.priceListId),
      )
      const page = await offsetPage({
        page: query.page,
        pageSize: query.pageSize,
        count: async () => (await r.select({ n: count() }).from(clients).where(where))[0]?.n ?? 0,
        fetch: (limit, offset) =>
          r
            .select()
            .from(clients)
            .where(where)
            .orderBy(...orderByWhitelist({ clientName: clients.clientName, cuit: clients.cuit, zone: clients.zone }, query.sortField, query.sortDirection, clients.id))
            .limit(limit)
            .offset(offset),
      })
      return { ...page, items: page.items.map(toClient) }
    })
  }

  /** Búsqueda acotada para el selector del pedido (ADR-016, punto 2). Declarada ANTES de `:id`. */
  @Get('search')
  @RequirePermission('clients', 'ver')
  search(@CurrentActor() actor: Actor, @Query(new ListQueryPipe(clientSearchQuerySchema)) query: ClientSearchQuery): Promise<ClientSearchResult> {
    return this.database.read(actor.empresaId, async r => {
      const where: SQL | undefined = and(
        query.q === undefined || query.q === '' ? undefined : containsAny(query.q, searchColumns),
        query.isActive === undefined ? undefined : eq(clients.isActive, query.isActive),
      )
      const rows = await r.select().from(clients).where(where).orderBy(asc(clients.clientName), asc(clients.id)).limit(query.limit)
      return { items: rows.map(toClient) }
    })
  }

  @Get(':id')
  @RequirePermission('clients', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<Client> {
    const row = await this.database.read(actor.empresaId, async r => (await r.select().from(clients).where(eq(clients.id, id)))[0])
    if (row === undefined) throw new NotFoundError('client')
    return toClient(row)
  }

  /** Alta (nace activo). La lista de precios tiene que ser de la empresa: si no, 422 `invalid-price-list`. */
  @Post()
  @RequirePermission('clients', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createClientRequestSchema)) body: CreateClientRequest): Promise<Client> {
    await this.#assertPriceList(tx, body.priceListId)
    const { creditLimit, ...fields } = body
    const id = newId()
    await tx.insert(clientEntity, { id, empresaId: tx.actor.empresaId, ...fields, creditLimitCents: creditLimit.amount, currency: creditLimit.currency })
    return this.#read(tx, id)
  }

  /** Edición parcial con la versión leída (409 `version-conflict` si cambió). El estado se cambia con activate/deactivate. */
  @Put(':id')
  @RequirePermission('clients', 'editar')
  async update(
    @Command() tx: CommandTx,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateClientRequestSchema)) body: UpdateClientRequest,
  ): Promise<Client> {
    const { version, creditLimit, ...fields } = body
    if (fields.priceListId !== undefined) await this.#assertPriceList(tx, fields.priceListId)
    await tx.update(clientEntity, id, version, {
      ...fields,
      ...(creditLimit === undefined ? {} : { creditLimitCents: creditLimit.amount, currency: creditLimit.currency }),
    })
    return this.#read(tx, id)
  }

  @Post(':id/activate')
  @RequirePermission('clients', 'editar')
  activate(@Command() tx: CommandTx, @Param('id', new ZodValidationPipe(idSchema)) id: string, @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest): Promise<Client> {
    return this.#setActive(tx, id, body.version, true)
  }

  @Post(':id/deactivate')
  @RequirePermission('clients', 'editar')
  deactivate(@Command() tx: CommandTx, @Param('id', new ZodValidationPipe(idSchema)) id: string, @Body(new ZodValidationPipe(versionRequestSchema)) body: VersionRequest): Promise<Client> {
    return this.#setActive(tx, id, body.version, false)
  }

  async #setActive(tx: CommandTx, id: string, version: number, isActive: boolean): Promise<Client> {
    await tx.update(clientEntity, id, version, { isActive })
    return this.#read(tx, id)
  }

  /** La lista tiene que ser de la empresa (la RLS de `price_lists` ya oculta las ajenas). */
  async #assertPriceList(tx: CommandTx, priceListId: string): Promise<void> {
    const found = (await tx.select({ id: priceLists.id }).from(priceLists).where(eq(priceLists.id, priceListId)))[0]
    if (found === undefined) throw new BusinessRuleError('invalid-price-list' satisfies ClientErrorCode, 'La lista de precios no existe', { priceListId })
  }

  async #read(tx: CommandTx, id: string): Promise<Client> {
    const row = (await tx.select().from(clients).where(eq(clients.id, id)))[0]
    if (row === undefined) throw new NotFoundError('client')
    return toClient(row)
  }
}
