import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
const sample = await db.ledgerEntry.findMany({ take: 5, orderBy: { createdAt: 'desc' }, select: { id: true, type: true, quantityIn: true, quantityOut: true, costPrice: true, balanceAfter: true, productName: true, referenceNumber: true, recordedByName: true, createdAt: true } })
for (const e of sample) {
  console.log(`  type=${e.type} qtyIn=${e.quantityIn} qtyOut=${e.quantityOut} cost=${e.costPrice} bal=${e.balanceAfter} | ${e.productName} | ref=${e.referenceNumber} | by=${e.recordedByName}`)
}
console.log(`\nTotal with qtyIn>0: ${await db.ledgerEntry.count({ where: { quantityIn: { gt: 0 } } })}`)
console.log(`Total with qtyIn=0 AND qtyOut=0: ${await db.ledgerEntry.count({ where: { AND: [{ quantityIn: 0 }, { quantityOut: 0 }] } })}`)
console.log(`Total with costPrice=0: ${await db.ledgerEntry.count({ where: { costPrice: 0 } })}`)
await db.$disconnect()
