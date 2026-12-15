import { type DynamicModule, Module } from '@nestjs/common'
import { FilesController } from './files.controller.ts'
import { FILE_STORAGE, type FileStorage } from './storage.ts'

/** Archivos (BE-7): el adaptador se elige al construir la app (Supabase Storage o disco de tests). */
@Module({})
export class FilesModule {
  static register(storage: FileStorage): DynamicModule {
    return {
      module: FilesModule,
      controllers: [FilesController],
      providers: [{ provide: FILE_STORAGE, useValue: storage }],
      exports: [FILE_STORAGE],
    }
  }
}
