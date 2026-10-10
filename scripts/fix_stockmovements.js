const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$executeRawUnsafe(
    "UPDATE LedgerEntry SET type = 'STOCK_OUT' WHERE type = 'SALE' AND note IS NOT NULL AND note != ''"
  );
  console.log('Fixed', result, 'entries from SALE to STOCK_OUT');
}

main().catch(e => console.error(e)).finally(() => prisma.$disconnect());