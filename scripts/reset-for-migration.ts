// Grox Supermarket — Reset database before migration
// Deletes all data from all tables, then re-creates a known admin user.
// Run BEFORE scripts/migrate-from-atlas.ts
//
// Usage: bun run scripts/reset-for-migration.ts

import { PrismaClient } from '@prisma/client'
import { scryptSync, randomBytes } from 'crypto'

const db = new PrismaClient()

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

async function main() {
  console.log('🧹 Resetting database for migration...')

  // Delete in dependency order (children first)
  await db.salesReturn.deleteMany()
  await db.customerLedgerEntry.deleteMany()
  await db.supplierLedgerEntry.deleteMany()
  await db.ledgerEntry.deleteMany()
  await db.sale.deleteMany()
  await db.purchase.deleteMany()
  await db.approval.deleteMany()
  await db.stock.deleteMany()
  await db.discount.deleteMany()
  await db.product.deleteMany()
  await db.category.deleteMany()
  await db.supplier.deleteMany()
  await db.customer.deleteMany()
  await db.role.deleteMany()
  await db.user.deleteMany()
  await db.counter.deleteMany()
  await db.company.deleteMany()

  console.log('  ✓ All tables cleared')

  // Create the company singleton
  await db.company.create({
    data: {
      id: 'company-singleton',
      name: 'Grox Shopping Store',
      address: 'B338 Imo-Akure Road, Ilesha, Osun State',
      phone: '+234 800 000 0000',
      email: 'info@groxstore.com',
      currency: 'NGN',
      currencySymbol: '₦',
      taxRate: 0,
      receiptFooter: 'Thank you for shopping with us! Please come again.',
    },
  })
  console.log('  ✓ Company settings created')

  // Create a guaranteed admin user (so you can always log in after migration)
  await db.user.create({
    data: {
      email: 'admin@grox.com',
      username: 'admin',
      passwordHash: hashPassword('admin123'),
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      forcePasswordChange: false,
    },
  })
  console.log('  ✓ Admin user created: admin@grox.com / admin123')

  console.log('\n✅ Reset complete. Now run: bun run scripts/migrate-from-atlas.ts')
}

main()
  .catch((e) => {
    console.error('❌ Reset failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
