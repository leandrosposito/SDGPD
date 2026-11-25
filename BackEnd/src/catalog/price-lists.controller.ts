import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common'
import {
  type CreatePriceListRequest,
  createPriceListRequestSchema,
  idSchema,
  MAX_PRICE_LISTS,
  type PriceList,
  type PriceListErrorCode,
  type PriceListList,
  type UpdatePriceListRequest,
  updatePriceListRequestSchema,
} from '@sdgpd/contracts'
import { asc, count, eq } from 'drizzle-orm'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import type { CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { isUniqueViolation } from '../db/pg-errors.ts'
import { priceLists } from '../db/schema/index.ts'
import { Command } from '../http/command.interceptor.ts'
import { BusinessRuleError, NotFoundError } from '../http/errors.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { priceListEntity, toPriceList } from './catalog.queries.ts'

const NOMBRE_DUPLICADO = new BusinessRuleError('price-list-name-duplicado' satisfies PriceListErrorCode, 'Ya existe una lista de precios con ese nombre')

/**
 * Listas de precios (alcance EMPRESA; módulo `inventory` de la matriz, donde vive la pantalla de
 * precios). Cada una es un porcentaje sobre el precio base del producto (ADR-BE-006). Catálogo de
 * tamaño fijo: se devuelve entero, sin paginar (ADR-BE-004, sub-decisión 6). No se borran: los
 * clientes las referencian.
 */
@Controller('price-lists')
export class PriceListsController {
  constructor(private readonly database: Database) {}

  @Get()
  @RequirePermission('inventory', 'ver')
  list(@CurrentActor() actor: Actor): Promise<PriceListList> {
    return this.database.read(actor.empresaId, async r => {
      const rows = await r.select().from(priceLists).orderBy(asc(priceLists.name), asc(priceLists.id)).limit(MAX_PRICE_LISTS)
      return { items: rows.map(toPriceList) }
    })
  }

  @Get(':id')
  @RequirePermission('inventory', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<PriceList> {
    const row = await this.database.read(actor.empresaId, async r => (await r.select().from(priceLists).where(eq(priceLists.id, id)))[0])
    if (row === undefined) throw new NotFoundError('price-list')
    return toPriceList(row)
  }

  /** Alta. Nombre repetido (sin distinguir mayúsculas): 422 `price-list-name-duplicado`; tope por empresa: 422 `price-list-limit`. */
  @Post()
  @RequirePermission('inventory', 'crear')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createPriceListRequestSchema)) body: CreatePriceListRequest): Promise<PriceList> {
    // El tope se cuenta bajo un lock de la empresa: dos altas concurrentes no pueden pasarse juntas.
    await tx.lockScope('price-lists')
    const total = (await tx.select({ n: count() }).from(priceLists))[0]?.n ?? 0
    if (total >= MAX_PRICE_LISTS) {
      throw new BusinessRuleError('price-list-limit' satisfies PriceListErrorCode, `Una empresa no puede tener más de ${MAX_PRICE_LISTS} listas de precios`)
    }
    const id = newId()
    try {
      await tx.insert(priceListEntity, { id, empresaId: tx.actor.empresaId, name: body.name, percentBp: body.percentBp })
    } catch (err) {
      if (isUniqueViolation(err, 'price_lists_name_uk')) throw NOMBRE_DUPLICADO
      throw err
    }
    return this.#read(tx, id)
  }

  /** Cambiar el porcentaje no reescribe pedidos ya emitidos: el precio se congela al confirmar (ADR-BE-007). */
  @Put(':id')
  @RequirePermission('inventory', 'editar')
  async update(
    @Command() tx: CommandTx,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updatePriceListRequestSchema)) body: UpdatePriceListRequest,
  ): Promise<PriceList> {
    try {
      await tx.update(priceListEntity, id, body.version, { name: body.name, percentBp: body.percentBp })
    } catch (err) {
      if (isUniqueViolation(err, 'price_lists_name_uk')) throw NOMBRE_DUPLICADO
      throw err
    }
    return this.#read(tx, id)
  }

  async #read(tx: CommandTx, id: string): Promise<PriceList> {
    const row = (await tx.select().from(priceLists).where(eq(priceLists.id, id)))[0]
    if (row === undefined) throw new NotFoundError('price-list')
    return toPriceList(row)
  }
}
