export interface ObjectStorageStatus {
  driver: 'supabase'
  supabaseConfigured: true
  bucket: string
}

export class StorageReadinessAdapter {
  constructor(private readonly bucket: string) {}

  getStatus(): ObjectStorageStatus {
    return {
      driver: 'supabase',
      supabaseConfigured: true,
      bucket: this.bucket,
    }
  }
}
