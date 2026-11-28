// Grox Supermarket — Seed Script
// Run with: bun run db:seed
// Creates: admin user, sample categories, products, customers, suppliers, company settings
import { PrismaClient } from '@prisma/client'
import { scryptSync, randomBytes } from 'crypto'

const db = new PrismaClient()

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

async function getNextSeq(key: string): Promise<number> {
  const counter = await db.counter.upsert({
    where: { key },
    update: { seq: { increment: 1 } },
    create: { key, seq: 1 },
  })
  return counter.seq
}

async function main() {
  console.log('🌱 Seeding Grox Supermarket database...')

  // 1. Company settings
  const company = await db.company.upsert({
    where: { id: 'company-singleton' },
    update: {},
    create: {
      id: 'company-singleton',
      name: 'Grox Shopping Store',
      address: 'B338 Imo-Akure Road, Ilesha, Osun State',
      phone: '+234 816 704 2150',
      email: 'info@groxstore.com',
      currency: 'NGN',
      currencySymbol: '₦',
      taxRate: 0,
      receiptFooter: 'Thank you for shopping with us! Please come again.',
    },
  })
  console.log(`  ✓ Company: ${company.name}`)

  // 2. Users — admin (full access) and cashier (POS only)
  const adminPassword = hashPassword('admin123')
  const cashierPassword = hashPassword('cashier123')

  const admin = await db.user.upsert({
    where: { email: 'admin@grox.com' },
    update: {},
    create: {
      email: 'admin@grox.com',
      username: 'admin',
      passwordHash: adminPassword,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      forcePasswordChange: false,
    },
  })

  const manager = await db.user.upsert({
    where: { email: 'manager@grox.com' },
    update: {},
    create: {
      email: 'manager@grox.com',
      username: 'manager',
      passwordHash: hashPassword('manager123'),
      role: 'MANAGER',
      status: 'ACTIVE',
    },
  })

  const cashier = await db.user.upsert({
    where: { email: 'cashier@grox.com' },
    update: {},
    create: {
      email: 'cashier@grox.com',
      username: 'cashier',
      passwordHash: cashierPassword,
      role: 'CASHIER',
      status: 'ACTIVE',
    },
  })
  console.log(`  ✓ Users: admin@grox.com / admin123 (SUPER_ADMIN)`)
  console.log(`         manager@grox.com / manager123 (MANAGER)`)
  console.log(`         cashier@grox.com / cashier123 (CASHIER)`)

  // 3. Categories
  const categories = await Promise.all(
    ['Beverages', 'Snacks', 'Household', 'Personal Care', 'Food Stuff', 'Dairy', 'Bakery'].map(
      name => db.category.upsert({
        where: { name },
        update: {},
        create: { name },
      })
    )
  )
  console.log(`  ✓ ${categories.length} categories`)

  // 4. Products with stock
  const sampleProducts = [
    { name: 'Coca-Cola 50cl', sku: 'BEV-001', barcode: '5012345678900', category: 'Beverages', cost: 200, markup: 50, retail: 300, wholesale: 270, packSize: 12, qty: 480 },
    { name: 'Pepsi 50cl', sku: 'BEV-002', barcode: '5012345678917', category: 'Beverages', cost: 200, markup: 50, retail: 300, wholesale: 270, packSize: 12, qty: 360 },
    { name: 'Indomie Chicken', sku: 'SNK-001', barcode: '5012345678924', category: 'Snacks', cost: 250, markup: 60, retail: 400, wholesale: 360, packSize: 40, qty: 800 },
    { name: 'Pronto Milk 400g', sku: 'DRY-001', barcode: '5012345678931', category: 'Dairy', cost: 1800, markup: 30, retail: 2340, wholesale: 2200, packSize: 24, qty: 144 },
    { name: 'Dettol Soap', sku: 'PCR-001', barcode: '5012345678948', category: 'Personal Care', cost: 350, markup: 70, retail: 595, wholesale: 550, packSize: 12, qty: 96 },
    { name: 'Omo Detergent 1kg', sku: 'HSH-001', barcode: '5012345678955', category: 'Household', cost: 1200, markup: 40, retail: 1680, wholesale: 1600, packSize: 12, qty: 60 },
    { name: 'Royal Stallion Rice 5kg', sku: 'FST-001', barcode: '5012345678962', category: 'Food Stuff', cost: 5500, markup: 25, retail: 6875, wholesale: 6600, packSize: 1, qty: 30 },
    { name: 'Golden Penny Spaghetti', sku: 'FST-002', barcode: '5012345678979', category: 'Food Stuff', cost: 800, markup: 50, retail: 1200, wholesale: 1100, packSize: 20, qty: 200 },
    { name: 'Peak Powdered Milk 400g', sku: 'DRY-002', barcode: '5012345678986', category: 'Dairy', cost: 2200, markup: 30, retail: 2860, wholesale: 2700, packSize: 24, qty: 96 },
    { name: 'Munch It Plantain Chips', sku: 'SNK-002', barcode: '5012345678993', category: 'Snacks', cost: 150, markup: 80, retail: 270, wholesale: 240, packSize: 30, qty: 600 },
    { name: 'Hypo Bleach 1L', sku: 'HSH-002', barcode: '5012345679003', category: 'Household', cost: 600, markup: 50, retail: 900, wholesale: 850, packSize: 12, qty: 84 },
    { name: 'Close-Up Toothpaste', sku: 'PCR-002', barcode: '5012345679010', category: 'Personal Care', cost: 450, markup: 60, retail: 720, wholesale: 680, packSize: 12, qty: 72 },
  ]

  for (const p of sampleProducts) {
    const category = categories.find(c => c.name === p.category)!
    const product = await db.product.upsert({
      where: { sku: p.sku },
      update: {},
      create: {
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        categoryId: category.id,
        costPrice: p.cost,
        markup: p.markup,
        sellingPrice: p.retail,
        wholesalePrice: p.wholesale,
        wholesalePackSize: p.packSize,
        minQty: 10,
        maxQty: 1000,
        isActive: true,
      },
    })

    // Stock entry — single source of truth
    await db.stock.upsert({
      where: { productId: product.id },
      update: { quantity: p.qty, stockBalance: p.qty, costPrice: p.cost, sellingPrice: p.retail, wholesalePrice: p.wholesale, productName: p.name, sku: p.sku },
      create: {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: p.qty,
        stockBalance: p.qty,
        costPrice: p.cost,
        sellingPrice: p.retail,
        wholesalePrice: p.wholesale,
      },
    })

    // Initial ledger entry (stock-in)
    await db.ledgerEntry.create({
      data: {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        type: 'STOCK_IN',
        quantityIn: p.qty,
        quantityOut: 0,
        balanceAfter: p.qty,
        costPrice: p.cost,
        sellingPrice: p.retail,
        referenceType: 'stock-in',
        referenceNumber: 'INIT-SEED',
        note: 'Initial stock — seed data',
        recordedByName: 'System',
      },
    })
  }
  console.log(`  ✓ ${sampleProducts.length} products with stock & ledger entries`)

  // 5. Suppliers
  const suppliers = await Promise.all(
    [
      { name: 'Coca-Cola Nigeria', email: 'sales@cocaclola.ng', phone: '+234 1 280 0000' },
      { name: 'Dufil Prima Foods', email: 'orders@dufilprima.ng', phone: '+234 1 270 0000' },
      { name: 'PZ Cussons Nigeria', email: 'trade@pzcussons.ng', phone: '+234 1 270 1111' },
      { name: 'Unilever Nigeria', email: 'orders@unilever.ng', phone: '+234 1 280 2222' },
      { name: 'Promasidor Nigeria', email: 'sales@promasidor.ng', phone: '+234 1 280 3333' },
    ].map(s => db.supplier.upsert({
      where: { name: s.name },
      update: {},
      create: s,
    }))
  )
  console.log(`  ✓ ${suppliers.length} suppliers`)

  // 6. Customers
  const customers = await Promise.all(
    [
      { name: 'Walk-in Customer', phone: '0000', email: null, openingBalance: 0 },
      { name: 'Mrs. Folake Adeyemi', phone: '+2348031234567', email: 'folake@example.com', openingBalance: 0, creditLimit: 50000 },
      { name: 'Mr. Chidi Okafor', phone: '+2348037654321', email: 'chidi@example.com', openingBalance: 12500, creditLimit: 100000 },
      { name: 'Aunty Ngozi Eze', phone: '+2348055551234', email: null, openingBalance: 0, creditLimit: 25000 },
      { name: 'Mr. Tunde Bello', phone: '+2348029998765', email: 'tunde@example.com', openingBalance: 0, creditLimit: 200000 },
    ].map(c => db.customer.upsert({
      where: { phone: c.phone },
      update: {},
      create: c as any,
    }))
  )

  // Opening ledger entries for customers with opening balance
  for (const c of customers) {
    if (c.openingBalance > 0) {
      await db.customerLedgerEntry.create({
        data: {
          customerId: c.id,
          customerName: c.name,
          type: 'OPENING',
          description: 'Opening balance',
          debit: c.openingBalance,
          credit: 0,
          balanceAfter: c.openingBalance,
          recordedByName: 'System',
        },
      })
    }
  }
  console.log(`  ✓ ${customers.length} customers`)

  // 7. Counter for invoice numbering
  await db.counter.upsert({
    where: { key: 'invoiceNumber' },
    update: {},
    create: { key: 'invoiceNumber', seq: 1000 },
  })
  console.log(`  ✓ Counter for invoice numbering`)

  console.log('\n✅ Seed complete!')
  console.log('\n📋 Login credentials:')
  console.log('   • Admin    → admin@grox.com / admin123     (full access)')
  console.log('   • Manager  → manager@grox.com / manager123 (POS + Inventory + Reports)')
  console.log('   • Cashier  → cashier@grox.com / cashier123 (POS only)')
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
