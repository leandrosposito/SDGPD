import type { IncomingMessage, ServerResponse } from 'node:http'
import { Body, Controller, Get, Inject, Param, Post, Put, Query, Req, Res } from '@nestjs/common'
import {
  type CreateUploadRequest,
  type CreateUploadResponse,
  createUploadRequestSchema,
  type FileErrorCode,
  idSchema,
  type StoredFile,
} from '@sdgpd/contracts'
import { eq, type InferSelectModel } from 'drizzle-orm'
import { Public, RequirePermission } from '../auth/route-policy.ts'
import { APP_CONFIG, type AppConfig } from '../config/config.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import { auditedEntity, type CommandTx } from '../db/command.ts'
import { Database } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { files } from '../db/schema/index.ts'
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors.ts'
import { Command } from '../http/command.interceptor.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { toInstant } from '../settings/identity.queries.ts'
import { FILE_STORAGE, type FileStorage, FileUrlSigner } from './storage.ts'

export const fileEntity = auditedEntity(files, 'file')

/** Vigencia de las URLs firmadas. */
const UPLOAD_URL_TTL_MS = 15 * 60 * 1000
const DOWNLOAD_URL_TTL_MS = 10 * 60 * 1000

type FileRow = InferSelectModel<typeof files>

const rule = (code: FileErrorCode, message: string): BusinessRuleError => new BusinessRuleError(code, message)
const badSignature = (): ForbiddenError => new ForbiddenError('invalid-signature' satisfies FileErrorCode, 'La URL firmada no es válida o venció')

type SignedQuery = { e?: string; a?: string; x?: string; s?: string }

/** Lee el cuerpo crudo con un tope: pasado `max` corta y rechaza (nunca se bufferea de más). */
function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > max) {
        reject(new ValidationError('El archivo supera el tamaño declarado'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/**
 * Archivos (BE-7, ADR-BE-011 §Storage, ADR-005). `POST /uploads` declara el archivo y devuelve una URL firmada
 * de subida; el `PUT` a esa URL (público: lo autoriza la firma, que vence) guarda los bytes en el storage;
 * `GET /uploads/{id}` devuelve los datos y una URL firmada de descarga. Los bytes no pasan por el contrato JSON.
 */
@Controller()
export class FilesController {
  readonly #signer: FileUrlSigner

  constructor(
    private readonly database: Database,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.#signer = new FileUrlSigner(config.files.signingKey)
  }

  #toFile(row: FileRow, empresaId: string): StoredFile {
    const downloadExpires = new Date(Date.now() + DOWNLOAD_URL_TTL_MS)
    const uploaded = row.status === 'uploaded'
    return {
      id: row.id,
      kind: row.kind,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      fileName: row.fileName,
      status: row.status,
      createdAt: toInstant(row.createdAt),
      createdBy: row.createdBy,
      downloadUrl: uploaded ? this.#signer.sign(empresaId, row.id, 'get', downloadExpires) : null,
      downloadExpiresAt: uploaded ? downloadExpires.toISOString() : null,
    }
  }

  @Post('uploads')
  @RequirePermission('logistics', 'editar')
  async create(@Command() tx: CommandTx, @Body(new ZodValidationPipe(createUploadRequestSchema)) body: CreateUploadRequest): Promise<CreateUploadResponse> {
    const id = newId()
    await tx.insert(fileEntity, {
      id,
      empresaId: tx.actor.empresaId,
      kind: body.kind,
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
      fileName: body.fileName,
      storageKey: `${tx.actor.empresaId}/${id}`,
      createdBy: tx.actor.userId,
    })
    const row = (await tx.select().from(files).where(eq(files.id, id)))[0]
    if (row === undefined) throw new NotFoundError('file')
    const expires = new Date(Date.now() + UPLOAD_URL_TTL_MS)
    return {
      file: this.#toFile(row, tx.actor.empresaId),
      upload: { method: 'PUT', url: this.#signer.sign(tx.actor.empresaId, id, 'put', expires), headers: { 'Content-Type': body.contentType }, expiresAt: expires.toISOString() },
    }
  }

  @Get('uploads/:id')
  @RequirePermission('logistics', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<StoredFile> {
    const row = await this.database.read(actor.empresaId, async r => (await r.select().from(files).where(eq(files.id, id)))[0])
    if (row === undefined) throw new NotFoundError('file')
    return this.#toFile(row, actor.empresaId)
  }

  /** Sube los bytes. Sin sesión: la URL firmada (con vencimiento, solo para `put`, solo para este archivo) es la autoridad. */
  @Put('files/:id/content')
  @Public()
  async upload(@Param('id', new ZodValidationPipe(idSchema)) id: string, @Query() query: SignedQuery, @Req() req: IncomingMessage): Promise<{ id: string; sizeBytes: number }> {
    if (!this.#signer.verify(id, 'put', query)) throw badSignature()
    const empresaId = idSchema.parse(query.e)
    const row = await this.database.read(empresaId, async r => (await r.select().from(files).where(eq(files.id, id)))[0])
    if (row === undefined) throw new NotFoundError('file')
    if (row.status === 'uploaded') throw rule('invalid-file', 'El archivo ya se subió')
    if (req.headers['content-type'] !== row.contentType) throw rule('file-mismatch', 'El Content-Type no es el declarado')
    const bytes = await readBody(req, row.sizeBytes)
    if (bytes.length !== row.sizeBytes) throw rule('file-mismatch', 'El tamaño no es el declarado')
    await this.storage.put(row.storageKey, bytes, row.contentType)
    const actor: Actor = { empresaId, userId: row.createdBy, requestId: newId() }
    await this.database.command(actor, async tx => {
      await tx.update(fileEntity, id, row.version, { status: 'uploaded', uploadedAt: new Date().toISOString() })
    })
    return { id, sizeBytes: bytes.length }
  }

  /** Baja los bytes con la URL firmada de descarga. */
  @Get('files/:id/content')
  @Public()
  async download(@Param('id', new ZodValidationPipe(idSchema)) id: string, @Query() query: SignedQuery, @Res() res: ServerResponse): Promise<void> {
    if (!this.#signer.verify(id, 'get', query)) throw badSignature()
    const empresaId = idSchema.parse(query.e)
    const row = await this.database.read(empresaId, async r => (await r.select().from(files).where(eq(files.id, id)))[0])
    if (row === undefined || row.status !== 'uploaded') throw new NotFoundError('file')
    const bytes = await this.storage.read(row.storageKey)
    res.statusCode = 200
    res.setHeader('Content-Type', row.contentType)
    res.setHeader('Content-Length', String(bytes.length))
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.end(bytes)
  }
}
