import { Module } from '@nestjs/common'
import { InnovFinanceController } from './innov-finance.controller.ts'
import { InnovController } from './innov.controller.ts'

/** Modulos de negocio INNOV Company (CRM, Comercial, Proyectos, Tareas, Documentos, Finanzas). */
@Module({ controllers: [InnovController, InnovFinanceController] })
export class InnovModule {}
