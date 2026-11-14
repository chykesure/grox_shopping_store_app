const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

prisma.sale
  .count({ where: { createdAt: { gte: new Date(2000, 0, 1) } } })
  .then((n) => {
    if (n === 0) {
      console.log('❌ BROKEN — old text-date format. Replace custom.db with the fixed version.')
    } else {
      console.log('✅ FIXED — ' + n + ' sales match date queries.')
    }
    return prisma.$disconnect()
  })
  .catch((e) => {
    console.error('Error:', e.message)
    process.exit(1)
  })