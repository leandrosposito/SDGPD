import { Module } from '@nestjs/common'
import { PodController } from './pod.controller.ts'
import { TripsController } from './trips.controller.ts'

/** Viajes, paradas, asignación, posición, POD y "no visitada" (BE-7). */
@Module({ controllers: [TripsController, PodController] })
export class TripsModule {}
