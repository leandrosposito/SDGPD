import { Module } from '@nestjs/common'
import { AdjustmentsController } from './adjustments.controller.ts'
import { ReplenishmentController } from './replenishment.controller.ts'
import { StockController } from './stock.controller.ts'

/** Inventario por sucursal (BE-4): saldos, lotes, kardex, ajustes y solicitudes de reposición. */
@Module({ controllers: [StockController, AdjustmentsController, ReplenishmentController] })
export class StockModule {}
