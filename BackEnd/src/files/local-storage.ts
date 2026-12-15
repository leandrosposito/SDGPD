import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, normalize, sep } from 'node:path'
import type { FileStorage } from './storage.ts'

/** Disco local, bajo `dir`. Las claves no pueden escapar de la carpeta de storage. */
export class LocalDiskStorage implements FileStorage {
  constructor(private readonly dir: string) {}

  #path(key: string): string {
    const full = normalize(join(this.dir, key))
    if (!full.startsWith(this.dir + sep)) throw new Error('clave de archivo fuera del storage')
    return full
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const path = this.#path(key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, bytes)
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.#path(key))
  }

  async remove(key: string): Promise<void> {
    await rm(this.#path(key), { force: true })
  }
}
