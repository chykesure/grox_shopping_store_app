const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const withCategory = await prisma.product.count({ where: { NOT: { categoryId: null } } });
  const withoutCategory = await prisma.product.count({ where: { categoryId: null } });
  console.log('Products WITH category:', withCategory);
  console.log('Products WITHOUT category:', withoutCategory);
}

main().catch(e => console.error(e)).finally(() => prisma.$disconnect());