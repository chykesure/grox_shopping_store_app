import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }

// SINGLE instance — reused across all API routes.
// connection_limit=1 in the URL means each client holds 1 connection.
// With pgbouncer (transaction mode), connections are recycled instantly.
export const db = globalForPrisma.prisma ?? new PrismaClient({
  log: ['error', 'warn'],  // Remove 'query' — it slows things down
})

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db