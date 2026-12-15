import { Module } from '@nestjs/common'
import { OrdersController } from './orders.controller.ts'

/** Pedidos (BE-5): alta con reserva de stock, listado, detalle y cancelación. */
@Module({ controllers: [OrdersController] })
export class OrdersModule {}
