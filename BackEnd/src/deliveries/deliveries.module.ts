import { Module } from '@nestjs/common'
import { DeliveriesController } from './deliveries.controller.ts'
import { NotesController } from './notes.controller.ts'

/** Entregas, despacho, remitos y devoluciones (BE-6). */
@Module({ controllers: [DeliveriesController, NotesController] })
export class DeliveriesModule {}
