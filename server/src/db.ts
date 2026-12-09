import { Prisma, PrismaClient } from '@prisma/client'

// One Prisma client for the whole process.
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error'],
})

/** True when a write failed because a unique value already exists (two tabs, a repeated webhook, ...). */
export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
}

/** True when an update or delete found no row. */
export function isNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025'
}
