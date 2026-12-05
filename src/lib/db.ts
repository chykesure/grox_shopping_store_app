import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }

// Single instance — reused across all API routes and hot reloads.
// connection_limit=1 in the URL ensures each Prisma client holds
// only 1 connection, so multiple API routes share 1 pool slot.
export const db = globalForPrisma.prisma ?? new PrismaClient({
  log: ['error', 'warn'],
})

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db