import { z } from 'zod'
import { idSchema } from './id.ts'
import { instantSchema } from './time.ts'

/**
 * Archivos (BE-7; ADR-BE-011 §Storage, ADR-005). Los archivos NO viajan por el contrato JSON ni se guardan
 * en Postgres: el cliente declara el archivo (`POST /uploads`), recibe una URL firmada con vencimiento y
 * sube los bytes con un `PUT` a esa URL; después referencia el `id` donde haga falta (evidencia de un
 * rechazo, firma o fotos de un POD). Bajar un archivo es lo mismo: `GET /uploads/{id}` devuelve una URL
 * firmada con vencimiento. Los bytes se guardan en un bucket privado de Supabase Storage.
 */

export const FILE_KINDS = ['evidence', 'pod-signature', 'pod-image'] as const
export const fileKindSchema = z.enum(FILE_KINDS)
export type FileKind = z.infer<typeof fileKindSchema>

/** Tipos admitidos: imágenes (la firma del POD también es una imagen, ADR-010 §7). */
export const FILE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const fileContentTypeSchema = z.enum(FILE_CONTENT_TYPES)
export type FileContentType = z.infer<typeof fileContentTypeSchema>

/** Tope de un archivo, en bytes (10 MiB). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

export const FILE_STATUSES = ['pending', 'uploaded'] as const
export const fileStatusSchema = z.enum(FILE_STATUSES)
export type FileStatus = z.infer<typeof fileStatusSchema>

/** POST /uploads: declara el archivo antes de subirlo. */
export const createUploadRequestSchema = z
  .object({
    kind: fileKindSchema,
    contentType: fileContentTypeSchema,
    sizeBytes: z.int().min(1).max(MAX_FILE_BYTES),
    fileName: z.string().trim().min(1).max(200),
  })
  .strict()
export type CreateUploadRequest = z.infer<typeof createUploadRequestSchema>

/** A dónde y cómo subir los bytes: el `PUT` lleva el cuerpo crudo y el `Content-Type` declarado. */
export const uploadTargetSchema = z
  .object({ method: z.literal('PUT'), url: z.string(), headers: z.record(z.string(), z.string()), expiresAt: instantSchema })
  .strict()
export type UploadTarget = z.infer<typeof uploadTargetSchema>

export const fileSchema = z
  .object({
    id: idSchema,
    kind: fileKindSchema,
    contentType: fileContentTypeSchema,
    sizeBytes: z.int().positive(),
    fileName: z.string(),
    status: fileStatusSchema,
    createdAt: instantSchema,
    createdBy: idSchema,
    /** URL firmada de descarga, con vencimiento; solo si el archivo ya se subió. */
    downloadUrl: z.string().nullable(),
    downloadExpiresAt: instantSchema.nullable(),
  })
  .strict()
export type StoredFile = z.infer<typeof fileSchema>

export const createUploadResponseSchema = z.object({ file: fileSchema, upload: uploadTargetSchema }).strict()
export type CreateUploadResponse = z.infer<typeof createUploadResponseSchema>

export const fileErrorCodes = {
  /** Una referencia a un archivo (evidencia, firma, foto) no existe, no es de la empresa o no se subió. */
  'invalid-file': 422,
  /** La URL firmada venció o no es válida (respuesta del `PUT` y del `GET` de contenido). */
  'invalid-signature': 403,
  /** Los bytes no coinciden con lo declarado (tamaño o tipo). */
  'file-mismatch': 422,
} as const
export type FileErrorCode = keyof typeof fileErrorCodes
