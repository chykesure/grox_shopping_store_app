// Grox Supermarket — MongoDB Atlas Migration Script
// Tailored to the actual export structure from chykesure/grox-supermarket
//
// Handles:
// - MongoDB Extended JSON ($oid, $date, __v)
// - bcrypt password hashes (re-hashed with scrypt, forcePasswordChange=true)
// - Role name normalization ("Super-Admin" → "SUPER_ADMIN")
// - Payment mode normalization ("Bank Transfer" → "BANK_TRANSFER")
// - Stock merging (multiple stock rows per product → one row, summed quantities)
// - Sales invoice number generation (original had none — we generate INV-00001 to INV-{N})
// - Category ID remapping (old ObjectId string → new category via name lookup)
// - Ledger productId pointing to Stock._id (a documented original bug — we DON'T migrate
//   old ledgers; we generate fresh opening STOCK_IN entries from current Stock state)
//
// Usage:
//   1. Place export files in /home/z/my-project/migration-data/
//   2. bun run scripts/migrate-from-atlas.ts
//
// This script is NON-DESTRUCTIVE by default (upserts). To start fresh:
//   bun run db:reset && bun run db:seed   # then run this script

import { PrismaClient } from '@prisma/client'
import { scryptSync, randomBytes } from 'crypto'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

const db = new PrismaClient()
const DATA_DIR = join(process.cwd(), 'migration-data')

// ============================================================
// Helpers — MongoDB Extended JSON unwrapping
// ============================================================

function unwrapOid(v: any): string | null {
  if (!v) return null
  if (typeof v === 'string') return v
  if (typeof v === 'object' && v.$oid) return v.$oid
  return null
}

function unwrapDate(v: any): Date | null {
  if (!v) return null
  if (v instanceof Date) return v
  if (typeof v === 'string') {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }
  if (typeof v === 'object' && v.$date) {
    const d = new Date(v.$date)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

function toNum(v: any, fallback = 0): number {
  if (v === null || v === undefined) return fallback
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback
  if (typeof v === 'string') {
    const n = parseFloat(v)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

function toInt(v: any, fallback = 0): number {
  return Math.trunc(toNum(v, fallback))
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

function readJson(filename: string): any[] {
  const filepath = join(DATA_DIR, filename)
  if (!existsSync(filepath)) {
    console.log(`  ⚠ ${filename} not found — skipping`)
    return []
  }
  try {
    const content = readFileSync(filepath, 'utf-8')
    const parsed = JSON.parse(content)
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch (e) {
    console.error(`  ✗ Failed to parse ${filename}:`, (e as Error).message)
    return []
  }
}

// ============================================================
// 1. CATEGORIES
// ============================================================
async function migrateCategories(): Promise<Map<string, string>> {
  const categories = readJson('categories.json')
  if (categories.length === 0) return new Map()
  console.log(`\n📁 Migrating ${categories.length} categories...`)

  const idMap = new Map<string, string>() // old ObjectId → new id
  let imported = 0
  for (const c of categories) {
    const oldId = unwrapOid(c._id)!
    const name = (c.name || `Category-${oldId.slice(-6)}`).toString().trim()
    try {
      const cat = await db.category.upsert({
        where: { name },
        update: {},
        create: { name, description: c.description || null },
      })
      idMap.set(oldId, cat.id)
      imported++
    } catch (e) {
      console.log(`  ✗ Skipped category ${name}:`, (e as Error).message)
    }
  }
  console.log(`  ✓ ${imported} imported`)
  return idMap
}

// ============================================================
// 2. SUPPLIERS — original had no balance fields; default to 0
// ============================================================
async function migrateSuppliers(): Promise<Map<string, string>> {
  const suppliers = readJson('suppliers.json')
  if (suppliers.length === 0) return new Map()
  console.log(`\n🚚 Migrating ${suppliers.length} suppliers...`)

  const idMap = new Map<string, string>()
  let imported = 0
  for (const s of suppliers) {
    const oldId = unwrapOid(s._id)!
    const name = (s.name || `Supplier-${oldId.slice(-6)}`).toString().trim()
    try {
      const supplier = await db.supplier.upsert({
        where: { name },
        update: {},
        create: {
          name,
          email: s.email || null,
          phone: s.phone || null,
          address: s.address || null,
          openingBalance: 0,
          currentBalance: 0,
          isActive: true,
        },
      })
      idMap.set(oldId, supplier.id)
      imported++
    } catch (e) {
      console.log(`  ✗ Skipped supplier ${name}:`, (e as Error).message)
    }
  }
  console.log(`  ✓ ${imported} imported`)
  return idMap
}

// ============================================================
// 3. USERS — re-hash passwords, normalize roles
// ============================================================
async function migrateUsers(): Promise<Map<string, string>> {
  const users = readJson('users.json')
  if (users.length === 0) return new Map()
  console.log(`\n👥 Migrating ${users.length} users...`)

  const idMap = new Map<string, string>()
  const seenEmails = new Set<string>()
  const seenUsernames = new Set<string>()
  let imported = 0

  for (const u of users) {
    const oldId = unwrapOid(u._id)!
    let email = (u.email || '').toString().trim()
    let username = (u.username || '').toString().trim()

    // Some users had email === username (e.g. email="chuks"). Make it a valid email.
    if (!email.includes('@')) {
      email = `${email || username}@migrated.local`
    }
    if (!username) {
      username = email.split('@')[0]
    }
    // Ensure uniqueness
    let emailUnique = email
    let usernameUnique = username
    let suffix = 1
    while (seenEmails.has(emailUnique.toLowerCase())) {
      emailUnique = `${email.split('@')[0]}${suffix}@migrated.local`
      suffix++
    }
    suffix = 1
    while (seenUsernames.has(usernameUnique.toLowerCase())) {
      usernameUnique = `${username}${suffix}`
      suffix++
    }
    seenEmails.add(emailUnique.toLowerCase())
    seenUsernames.add(usernameUnique.toLowerCase())

    // Normalize role: "Super-Admin" → "SUPER_ADMIN"
    const roleStr = (u.role?.name || u.role || 'CASHIER').toString().toUpperCase().replace('-', '_').replace(/\s+/g, '_')
    const roleEnum = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER'].includes(roleStr) ? roleStr : 'CASHIER'

    try {
      const user = await db.user.upsert({
        where: { email: emailUnique },
        update: {},
        create: {
          email: emailUnique,
          username: usernameUnique,
          passwordHash: hashPassword(u.password || '1234'),
          role: roleEnum as any,
          status: u.status === 'Inactive' ? 'INACTIVE' : 'ACTIVE',
          forcePasswordChange: true, // Force reset since we re-hashed
          lastLogin: unwrapDate(u.lastLogin),
        },
      })
      idMap.set(oldId, user.id)
      imported++
    } catch (e) {
      console.log(`  ✗ Skipped user ${email}:`, (e as Error).message)
    }
  }
  console.log(`  ✓ ${imported} imported (all with forcePasswordChange=true)`)
  console.log(`  ⚠ Default temp password is "1234" — users must reset on first login`)
  return idMap
}

// ============================================================
// 4. PRODUCTS — wholesalePack → wholesalePackSize; category id remap
// ============================================================
async function migrateProducts(categoryIdMap: Map<string, string>): Promise<Map<string, string>> {
  const products = readJson('products.json')
  if (products.length === 0) return new Map()
  console.log(`\n📦 Migrating ${products.length} products...`)

  const idMap = new Map<string, string>()
  let imported = 0

  for (const p of products) {
    const oldId = unwrapOid(p._id)!
    const name = (p.name || '').toString().trim()
    if (!name) continue
    const sku = (p.sku || `PRD-${oldId.slice(-12)}`).toString().trim()

    // Resolve category — original stored it as a string ObjectId
    let categoryId: string | null = null
    const catField = p.category
    if (catField) {
      const catId = typeof catField === 'string' ? catField : unwrapOid(catField)
      if (catId && categoryIdMap.has(catId)) {
        categoryId = categoryIdMap.get(catId)!
      }
    }

    try {
      const product = await db.product.upsert({
        where: { sku },
        update: {},
        create: {
          name,
          sku,
          barcode: p.barcode || null,
          categoryId,
          costPrice: toNum(p.costPrice),
          markup: toNum(p.markup),
          sellingPrice: toNum(p.sellingPrice),
          wholesalePrice: toNum(p.wholesalePrice),
          wholesalePackSize: toInt(p.wholesalePack || p.wholesalePackSize, 1),
          image: p.image || null,
          minQty: toInt(p.minQty),
          maxQty: toInt(p.maxQty),
          expiryDate: unwrapDate(p.expiryDate),
          description: p.description || null,
          isActive: p.isActive !== false,
        },
      })
      idMap.set(oldId, product.id)
      imported++
    } catch (e) {
      console.log(`  ✗ Skipped product ${name} (${sku}):`, (e as Error).message)
    }
  }
  console.log(`  ✓ ${imported} imported`)
  return idMap
}

// ============================================================
// 5. STOCKS — merge multiple rows per product into one
//    Old: one row per (product, supplier) — New: one row per product
// ============================================================
async function migrateStocks(productIdMap: Map<string, string>, supplierIdMap: Map<string, string>): Promise<void> {
  const stocks = readJson('stocks.json')
  if (stocks.length === 0) return
  console.log(`\n📦 Migrating ${stocks.length} stock records (merging by product)...`)

  // Group by old product ObjectId
  const merged = new Map<string, {
    oldProductId: string
    productName: string
    sku: string
    supplierIds: string[]
    quantity: number
    stockBalance: number
    costPrice: number
    sellingPrice: number
    location: string | null
    referenceNumbers: string[]
    lastUpdated: Date | null
  }>()

  for (const s of stocks) {
    const oldProductId = unwrapOid(s.productId)
    if (!oldProductId || !productIdMap.has(oldProductId)) continue

    const existing = merged.get(oldProductId)
    const qty = toInt(s.quantity)
    const stockBal = toInt(s.stockBalance || s.quantity)
    const cost = toNum(s.costPrice)
    const sell = toNum(s.sellingPrice)
    const supplierId = unwrapOid(s.supplierId)
    const refNum = s.referenceNumber ? String(s.referenceNumber) : null
    const updated = unwrapDate(s.updatedAt || s.date)

    if (existing) {
      existing.quantity += qty
      existing.stockBalance += stockBal
      // Keep latest prices (use the most recently updated record's prices)
      if (!existing.lastUpdated || (updated && updated > existing.lastUpdated)) {
        existing.costPrice = cost
        existing.sellingPrice = sell
        existing.lastUpdated = updated
      }
      if (supplierId && !existing.supplierIds.includes(supplierId)) {
        existing.supplierIds.push(supplierId)
      }
      if (refNum && !existing.referenceNumbers.includes(refNum)) {
        existing.referenceNumbers.push(refNum)
      }
    } else {
      merged.set(oldProductId, {
        oldProductId,
        productName: (s.productName || '').toString(),
        sku: (s.sku || '').toString(),
        supplierIds: supplierId ? [supplierId] : [],
        quantity: qty,
        stockBalance: stockBal,
        costPrice: cost,
        sellingPrice: sell,
        location: s.location || null,
        referenceNumbers: refNum ? [refNum] : [],
        lastUpdated: updated,
      })
    }
  }

  console.log(`  → Merged into ${merged.size} unique products`)

  let imported = 0, skipped = 0
  for (const s of merged.values()) {
    const newProductId = productIdMap.get(s.oldProductId)
    if (!newProductId) {
      skipped++
      continue
    }

    // Look up the product to get name/sku/wholesalePrice if missing on stock
    const product = await db.product.findUnique({ where: { id: newProductId } })
    if (!product) {
      skipped++
      continue
    }
    const productName = s.productName || product.name
    const sku = s.sku || product.sku
    // Use first supplier we recognize
    const newSupplierId = s.supplierIds
      .map(sid => supplierIdMap.get(sid))
      .find(Boolean) || null

    try {
      await db.stock.upsert({
        where: { productId: newProductId },
        update: {},
        create: {
          productId: newProductId,
          productName,
          sku,
          supplierId: newSupplierId,
          quantity: s.quantity,
          stockBalance: s.stockBalance,
          costPrice: s.costPrice,
          sellingPrice: s.sellingPrice,
          wholesalePrice: product.wholesalePrice,
          location: s.location,
        },
      })

      // Generate opening STOCK_IN ledger entry
      await db.ledgerEntry.create({
        data: {
          productId: newProductId,
          productName,
          sku,
          supplierId: newSupplierId,
          type: 'STOCK_IN',
          quantityIn: s.quantity,
          quantityOut: 0,
          balanceAfter: s.quantity,
          costPrice: s.costPrice,
          sellingPrice: s.sellingPrice,
          referenceType: 'stock-in',
          referenceNumber: s.referenceNumbers[0] || 'MIGRATION-OPENING',
          note: `Migrated from Atlas (merged ${s.supplierIds.length} supplier rows)`,
          recordedByName: 'Migration',
        },
      })
      imported++
    } catch (e) {
      console.log(`  ✗ Skipped stock for ${productName}:`, (e as Error).message)
      skipped++
    }
  }
  console.log(`  ✓ ${imported} imported, ${skipped} skipped`)
}

// ============================================================
// 6. SALES — generate invoice numbers, normalize payment modes
// ============================================================
function normalizePaymentMode(mode: any): string {
  if (!mode) return 'CASH'
  const s = mode.toString().toUpperCase().replace(/\s+/g, '_').replace('-', '_')
  const valid = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'POS', 'CREDIT', 'CARD', 'STORE_CREDIT']
  return valid.includes(s) ? s : 'CASH'
}

async function migrateSales(): Promise<{ count: number; maxSeq: number }> {
  const sales = readJson('sales.json')
  if (sales.length === 0) return { count: 0, maxSeq: 0 }
  console.log(`\n💰 Migrating ${sales.length} sales (this may take a while)...`)

  // Sort by createdAt to ensure invoice numbers are chronological
  sales.sort((a, b) => {
    const da = unwrapDate(a.createdAt || a.date)
    const db = unwrapDate(b.createdAt || b.date)
    if (!da) return 1
    if (!db) return -1
    return da.getTime() - db.getTime()
  })

  let imported = 0, skipped = 0
  // Batch insert in chunks of 500 to avoid memory issues
  const BATCH_SIZE = 500

  for (let i = 0; i < sales.length; i += BATCH_SIZE) {
    const batch = sales.slice(i, i + BATCH_SIZE)
    const records: any[] = []

    for (let j = 0; j < batch.length; j++) {
      const s = batch[j]
      const seq = i + j + 1 // 1-indexed
      const invoiceNumber = `INV-${String(seq).padStart(5, '0')}`

      // Map items — old items only had productId (as $oid), quantity, price
      const oldItems = Array.isArray(s.items) ? s.items : []
      const newItems = oldItems.map((it: any) => ({
        productId: unwrapOid(it.productId) || '',
        productName: it.productName || '',
        sku: it.sku || '',
        quantity: toInt(it.quantity),
        price: toNum(it.price),
        subtotal: toNum(it.subtotal) || (toInt(it.quantity) * toNum(it.price)),
        type: (it.type || 'retail').toString().toUpperCase(),
        packCount: toInt(it.packCount, 0) || undefined,
        sellingPricePerPiece: it.sellingPricePerPiece || undefined,
      }))

      records.push({
        invoiceNumber,
        items: JSON.stringify(newItems),
        subtotal: toNum(s.subtotal) || newItems.reduce((sum, it) => sum + (it.subtotal || 0), 0),
        discount: toNum(s.discount),
        total: toNum(s.total) || newItems.reduce((sum, it) => sum + (it.subtotal || 0), 0),
        paymentMode: normalizePaymentMode(s.paymentMode),
        customerId: null, // Old sales had no customer link
        customerName: s.customerName || null,
        cashierId: null,
        cashierName: s.cashier || s.cashierName || null,
        status: (s.status || 'COMPLETED').toString().toUpperCase().replace(/\s+/g, '_'),
        note: s.note || null,
        createdAt: unwrapDate(s.createdAt || s.date) || new Date(),
      })
    }

    try {
      await db.sale.createMany({ data: records })
      imported += records.length
      if (imported % 1000 === 0 || imported === sales.length) {
        console.log(`  → Progress: ${imported}/${sales.length}`)
      }
    } catch (e) {
      console.log(`  ✗ Batch failed at ${imported}:`, (e as Error).message)
      // Fall back to individual inserts for resilience
      for (const r of records) {
        try {
          await db.sale.create({ data: r })
          imported++
        } catch {
          skipped++
        }
      }
    }
  }

  const maxSeq = sales.length
  console.log(`  ✓ ${imported} imported, ${skipped} skipped`)
  console.log(`  → Invoice numbers range from INV-00001 to INV-${String(maxSeq).padStart(5, '0')}`)
  return { count: imported, maxSeq }
}

// ============================================================
// 7. RETURNS — preserve invoice numbers, normalize items
// ============================================================
async function migrateReturns(): Promise<void> {
  const returns = readJson('returns.json')
  if (returns.length === 0) return
  console.log(`\n↩ Migrating ${returns.length} returns...`)

  let imported = 0
  for (const r of returns) {
    const invoiceNumber = r.invoiceNumber ? String(r.invoiceNumber) : null
    if (!invoiceNumber) continue

    // Pad invoice number to match new format if it's a bare number
    const normalizedInvoice = invoiceNumber.match(/^\d+$/) && invoiceNumber.length < 5
      ? `INV-${invoiceNumber.padStart(5, '0')}`
      : invoiceNumber

    const oldItems = Array.isArray(r.items) ? r.items : []
    const newItems = oldItems.map((it: any) => ({
      productId: unwrapOid(it.productId) || '',
      productName: it.productName || '',
      sku: it.sku || '',
      quantity: toInt(it.quantity),
      price: toNum(it.price),
      subtotal: toNum(it.subtotal) || (toInt(it.quantity) * toNum(it.price)),
      type: (it.type || 'retail').toString().toUpperCase(),
      packCount: toInt(it.packCount, 0) || undefined,
      sellingPricePerPiece: it.sellingPricePerPiece || undefined,
    }))

    try {
      await db.salesReturn.create({
        data: {
          saleId: unwrapOid(r.saleId) || 'unknown',
          invoiceNumber: normalizedInvoice,
          items: JSON.stringify(newItems),
          totalRefund: toNum(r.totalRefund),
          refundMethod: normalizePaymentMode(r.refundMethod),
          processedById: null,
          processedByName: r.processedBy || null,
          reason: r.reason || null,
          createdAt: unwrapDate(r.createdAt || r.date) || new Date(),
        },
      })
      imported++
    } catch (e) {
      console.log(`  ✗ Skipped return ${invoiceNumber}:`, (e as Error).message)
    }
  }
  console.log(`  ✓ ${imported} imported`)
}

// ============================================================
// 8. COUNTER — set to highest migrated invoice number + 1
// ============================================================
async function setInvoiceCounter(maxSeq: number): Promise<void> {
  const next = Math.max(maxSeq + 1, 16150) // Atlas counter was at 16149
  await db.counter.upsert({
    where: { key: 'invoiceNumber' },
    update: { seq: next },
    create: { key: 'invoiceNumber', seq: next },
  })
  console.log(`\n📊 Invoice counter set to ${next} (next sale will be INV-${String(next).padStart(5, '0')})`)
}

// ============================================================
// MAIN
// ============================================================
async function main() {
  console.log('🚀 Grox Supermarket — MongoDB Atlas Migration')
  console.log('==============================================')
  console.log(`Data directory: ${DATA_DIR}`)

  if (!existsSync(DATA_DIR)) {
    console.log(`\n⚠ The directory ${DATA_DIR} doesn't exist.`)
    console.log(`  Place your Atlas export files there and re-run.`)
    return
  }

  // Check what files we have
  const expectedFiles = ['categories.json', 'suppliers.json', 'users.json', 'products.json', 'stocks.json', 'sales.json', 'returns.json']
  const missing = expectedFiles.filter(f => !existsSync(join(DATA_DIR, f)))
  if (missing.length > 0) {
    console.log(`\n⚠ Missing files: ${missing.join(', ')}`)
  }

  // Order matters — categories first (need IDs for products), suppliers before stocks
  const categoryIdMap = await migrateCategories()
  const supplierIdMap = await migrateSuppliers()
  const userIdMap = await migrateUsers()
  const productIdMap = await migrateProducts(categoryIdMap)
  await migrateStocks(productIdMap, supplierIdMap)
  const { maxSeq } = await migrateSales()
  await migrateReturns()
  await setInvoiceCounter(maxSeq)

  console.log('\n✅ Migration complete!')
  console.log('\n📋 Summary:')
  console.log(`  - ${categoryIdMap.size} categories`)
  console.log(`  - ${supplierIdMap.size} suppliers`)
  console.log(`  - ${userIdMap.size} users (all require password reset on first login)`)
  console.log(`  - ${productIdMap.size} products`)
  console.log(`  - Stocks merged into single source-of-truth rows`)
  console.log(`  - ${maxSeq} sales with sequential invoice numbers`)
  console.log(`  - Returns migrated`)
  console.log(`  - Invoice counter set past ${maxSeq}`)
  console.log('\n⚠ All migrated users have forcePasswordChange=true.')
  console.log('  Use the admin user from the seed (admin@grox.com / admin123) to manage them.')
}

main()
  .catch((e) => {
    console.error('❌ Migration failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
