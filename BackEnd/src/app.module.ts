import { type DynamicModule, Module } from '@nestjs/common'
import { PASSWORD_HASHER, type PasswordHasher } from './auth/password-hasher.ts'
import { AuthModule } from './auth/auth.module.ts'
import type { FileStorage } from './files/storage.ts'
import { CatalogModule } from './catalog/catalog.module.ts'
import { APP_CONFIG, type AppConfig } from './config/config.ts'
import { DatabaseModule } from './db/database.module.ts'
import { DeliveriesModule } from './deliveries/deliveries.module.ts'
import { FilesModule } from './files/files.module.ts'
import { HealthController } from './health/health.controller.ts'
import { CommandModule } from './http/command.module.ts'
import { HttpCoreModule } from './http/http.module.ts'
import { InnovModule } from './innov/innov.module.ts'
import { MastersModule } from './masters/masters.module.ts'
import { OrdersModule } from './orders/orders.module.ts'
import { SettingsModule } from './settings/settings.module.ts'
import { StockModule } from './stock/stock.module.ts'
import { TripsModule } from './trips/trips.module.ts'

@Module({})
export class AppModule {
  /** La configuración se valida antes (main.ts o el test) y entra ya tipada. */
  static register(config: AppConfig, adapters: { passwordHasher: PasswordHasher; fileStorage: FileStorage }): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        DatabaseModule,
        HttpCoreModule,
        AuthModule,
        CommandModule,
        SettingsModule,
        MastersModule,
        CatalogModule,
        StockModule,
        OrdersModule,
        DeliveriesModule,
        FilesModule.register(adapters.fileStorage),
        TripsModule,
        InnovModule,
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: PASSWORD_HASHER, useValue: adapters.passwordHasher },
      ],
      exports: [APP_CONFIG, PASSWORD_HASHER],
    }
  }
}
