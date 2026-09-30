// Grox Supermarket — Sales-only migration (re-run after fixing the skipDuplicates bug)
// Reads sales.json and inserts all sales records.
//
// Usage: bun run scripts/migrate-sales-only.ts

import { PrismaClient } from '@prisma/client'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

const db = new PrismaClient()
const DATA_DIR = join(process.cwd(), 'migration-data')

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

function normalizePaymentMode(mode: any): string {
  if (!mode) return 'CASH'
  const s = mode.toString().toUpperCase().replace(/\s+/g, '_').replace('-', '_')
  const valid = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'POS', 'CREDIT', 'CARD', 'STORE_CREDIT']
  return valid.includes(s) ? s : 'CASH'
}

function readJson(filename: string): any[] {
  const filepath = join(DATA_DIR, filename)
  if (!existsSync(filepath)) return []
  try {
    const content = readFileSync(filepath, 'utf-8')
    const parsed = JSON.parse(content)
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    return []
  }
}

async function main() {
  const sales = readJson('sales.json')
  if (sales.length === 0) {
    console.log('No sales to migrate.')
    return
  }

  // Sort by createdAt for chronological invoice numbers
  sales.sort((a, b) => {
    const da = unwrapDate(a.createdAt || a.date)
    const db = unwrapDate(b.createdAt || b.date)
    if (!da) return 1
    if (!db) return -1
    return da.getTime() - db.getTime()
  })

  // Check if any sales already exist
  const existing = await db.sale.count()
  console.log(`📊 Existing sales in DB: ${existing}`)
  if (existing > 0) {
    console.log('   → Skipping migration (sales already imported). Delete them first if you want to re-run.')
    return
  }

  console.log(`\n💰 Migrating ${sales.length} sales...`)
  const BATCH_SIZE = 500
  let imported = 0, skipped = 0

  for (let i = 0; i < sales.length; i += BATCH_SIZE) {
    const batch = sales.slice(i, i + BATCH_SIZE)
    const records: any[] = []

    for (let j = 0; j < batch.length; j++) {
      const s = batch[j]
      const seq = i + j + 1
      const invoiceNumber = `INV-${String(seq).padStart(5, '0')}`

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
        customerId: null,
        customerName: s.customerName || null,
        cashierId: null,
        cashierName: s.cashier || s.cashierName || null,
        status: (s.status || 'COMPLETED').toString().toUpperCase().replace(/\s+/g, '_'),
        note: s.note || null,
        createdAt: unwrapDate(s.createdAt || s.date) || new Date(),
      })
    }

    try {
      const result = await db.sale.createMany({ data: records })
      imported += result.count
      if (imported % 1000 === 0 || imported >= sales.length) {
        console.log(`  → Progress: ${imported}/${sales.length}`)
      }
    } catch (e) {
      console.log(`  ✗ Batch at ${i} failed:`, (e as Error).message)
      // Fall back to individual inserts
      for (const r of records) {
        try {
          await db.sale.create({ data: r })
          imported++
        } catch (err) {
          skipped++
        }
      }
    }
  }

  console.log(`\n✓ Sales migration complete: ${imported} imported, ${skipped} skipped`)
  console.log(`  → Invoice numbers: INV-00001 to INV-${String(imported).padStart(5, '0')}`)

  // Set invoice counter
  const next = imported + 1
  await db.counter.upsert({
    where: { key: 'invoiceNumber' },
    update: { seq: next },
    create: { key: 'invoiceNumber', seq: next },
  })
  console.log(`  → Invoice counter set to ${next}`)
}

main()
  .catch((e) => {
    console.error('❌ Sales migration failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
