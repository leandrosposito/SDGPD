import { AppModule } from '../../src/app.module.ts'
import { NodePasswordHasher } from '../../src/auth/node-password-hasher.ts'
import type { NodeAppConfig } from '../../src/config/config.ts'
import { LocalDiskStorage } from '../../src/files/local-storage.ts'

export function testAppModule(config: NodeAppConfig) {
  return AppModule.register(config, {
    passwordHasher: new NodePasswordHasher(),
    fileStorage: new LocalDiskStorage(config.files.dir),
  })
}
