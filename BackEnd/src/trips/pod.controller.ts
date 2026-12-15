import { Controller, Get, Param } from '@nestjs/common'
import { idSchema, type Pod } from '@sdgpd/contracts'
import { eq } from 'drizzle-orm'
import { RequirePermission } from '../auth/route-policy.ts'
import { type Actor, CurrentActor } from '../context/actor.ts'
import { Database } from '../db/database.ts'
import { pods, users } from '../db/schema/index.ts'
import { NotFoundError } from '../http/errors.ts'
import { ZodValidationPipe } from '../http/zod-validation.pipe.ts'
import { toPod } from './trips.queries.ts'

/** El POD de una entrega (BE-7): 404 si todavía no tiene. */
@Controller('deliveries')
export class PodController {
  constructor(private readonly database: Database) {}

  @Get(':id/pod')
  @RequirePermission('logistics', 'ver')
  async get(@CurrentActor() actor: Actor, @Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<Pod> {
    const row = await this.database.read(actor.empresaId, async r =>
      (await r.select({ p: pods, userName: users.fullName }).from(pods).innerJoin(users, eq(users.id, pods.createdBy)).where(eq(pods.deliveryId, id)))[0],
    )
    if (row === undefined) throw new NotFoundError('pod')
    return toPod(row.p, row.userName)
  }
}
