import { Module } from '@nestjs/common'
import { ClientsController } from './clients.controller.ts'
import { PriceListsController } from './price-lists.controller.ts'
import { ProductsController } from './products.controller.ts'

/** Catálogo comercial (BE-3): productos, clientes y listas de precios. */
@Module({ controllers: [ProductsController, ClientsController, PriceListsController] })
export class CatalogModule {}
