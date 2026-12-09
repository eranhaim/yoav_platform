import type { Prisma } from '@prisma/client'
import type { Request, Response } from 'express'
import { viewerOrNull } from './auth/guards.ts'
import { prisma } from './db.ts'

// Sensitive actions leave a trace: who, what, when, from where. Never put card data, passwords
// or full contact details in `meta`.

export async function audit(
  req: Request,
  res: Response,
  action: string,
  entity: string,
  entityId: string | null,
  meta?: Prisma.InputJsonValue,
): Promise<void> {
  await prisma.auditLog.create({
    data: { actorId: viewerOrNull(res)?.id ?? null, action, entity, entityId, meta, ip: req.ip ?? null },
  })
}

/** For actions without a request (worker, webhooks). */
export async function auditSystem(action: string, entity: string, entityId: string | null, meta?: Prisma.InputJsonValue): Promise<void> {
  await prisma.auditLog.create({ data: { actorId: null, action, entity, entityId, meta } })
}
