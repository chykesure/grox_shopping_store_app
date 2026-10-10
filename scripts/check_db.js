const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const types = await prisma.ledgerEntry.groupBy({
    by: ['type'],
    _count: { type: true },
    orderBy: { _count: { type: 'desc' } }
  });
  console.log('=== Type breakdown ===');
  types.forEach(t => console.log(`  ${t.type}: ${t._count.type}`));
}

main().catch(e => console.error(e)).finally(() => prisma.$disconnect());