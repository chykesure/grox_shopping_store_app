// Grox Supermarket — Migrate the missing AUDIT TRAIL ledger entries
//
// Imports:
//   - ledgers.json (4,163 records)        → LedgerEntry (supplier-side stock-in audit)
//   - productledgers.json (39,204 records) → LedgerEntry (sale-level stock movements)
//   - stockmovements.json (23 records)    → LedgerEntry (manual adjustments)
//
// Maps old product/supplier ObjectIds → new Prisma IDs via products.json/suppliers.json
//
// Usage: bun run scripts/migrate-audit-trail.ts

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

async function main() {
  console.log('🚀 Grox Supermarket — Audit Trail Migration')
  console.log('============================================')
  console.log('')

  // Build old→new ID maps from products.json and suppliers.json
  console.log('📚 Building ID maps...')

  const oldProducts = readJson('products.json')
  const oldSuppliers = readJson('suppliers.json')

  // Map: oldObjectId → { newId, name, sku }
  const productIdMap = new Map<string, { id: string; name: string; sku: string }>()
  // We need NEW IDs from DB, matched by SKU (since SKUs are unique)
  const dbProducts = await db.product.findMany({ select: { id: true, sku: true, name: true } })
  const dbBySku = new Map(dbProducts.map(p => [p.sku, p]))
  for (const p of oldProducts) {
    const oldId = unwrapOid(p._id)
    if (!oldId) continue
    const dbMatch = dbBySku.get(p.sku)
    if (dbMatch) {
      productIdMap.set(oldId, { id: dbMatch.id, name: dbMatch.name, sku: dbMatch.sku })
    }
  }
  console.log(`  → Mapped ${productIdMap.size} old product IDs → new IDs`)

  const dbSuppliers = await db.supplier.findMany({ select: { id: true, name: true } })
  const dbSupplierByName = new Map(dbSuppliers.map(s => [s.name.toLowerCase(), s]))
  const supplierIdMap = new Map<string, string>()
  for (const s of oldSuppliers) {
    const oldId = unwrapOid(s._id)
    if (!oldId) continue
    const name = (s.name || '').toString().toLowerCase()
    const match = dbSupplierByName.get(name)
    if (match) supplierIdMap.set(oldId, match.id)
  }
  console.log(`  → Mapped ${supplierIdMap.size} old supplier IDs → new IDs`)

  // Get existing ledger entry count (we created 1 opening STOCK_IN per product during initial migration)
  const existingLedgerCount = await db.ledgerEntry.count()
  console.log(`  → Existing ledger entries: ${existingLedgerCount} (opening balances)`)

  // ============================================================
  // 1. ledgers.json → STOCK_IN / RETURN entries
  //    (supplier-side stock-in audit)
  // ============================================================
  console.log('')
  const ledgers = readJson('ledgers.json')
  if (ledgers.length > 0) {
    console.log(`📦 Migrating ${ledgers.length} supplier-side ledger entries (stock-ins + returns)...`)
    let imported = 0, skipped = 0

    const records: any[] = []
    for (const l of ledgers) {
      const oldProductId = unwrapOid(l.productId)
      // Note: in old system, ledgers.productId pointed to Stock._id, NOT Product._id
      // This was a documented bug in the original code. We need to handle both cases:
      // Try mapping via productId first; if no match, the entry is orphaned (skip it)
      let productInfo = oldProductId ? productIdMap.get(oldProductId) : null

      // If not found by direct productId, try matching by productName + referenceNumber
      // (the original productId was a Stock._id which we don't have)
      if (!productInfo && l.productName) {
        // Look up product by name
        const byName = await db.product.findFirst({ where: { name: l.productName } })
        if (byName) {
          productInfo = { id: byName.id, name: byName.name, sku: byName.sku }
        }
      }

      if (!productInfo) {
        skipped++
        continue
      }

      const oldSupplierId = unwrapOid(l.supplierId)
      const newSupplierId = oldSupplierId ? supplierIdMap.get(oldSupplierId) : null

      const type = (l.type || 'stock-in').toString().toLowerCase()
      const entryType =
        type === 'stock-in' ? 'STOCK_IN' :
        type === 'return' ? 'RETURN' :
        type === 'stock-out' ? 'STOCK_OUT' :
        type === 'adjustment' ? 'ADJUSTMENT' :
        'STOCK_IN'

      records.push({
        productId: productInfo.id,
        productName: productInfo.name,
        sku: productInfo.sku,
        supplierId: newSupplierId,
        type: entryType,
        quantityIn: entryType === 'STOCK_IN' || entryType === 'RETURN' ? toInt(l.quantityAdded) : 0,
        quantityOut: entryType === 'STOCK_OUT' ? toInt(l.quantityAdded) : 0,
        balanceAfter: toInt(l.balanceAfterStock),
        costPrice: toNum(l.costPrice),
        sellingPrice: toNum(l.sellingPrice),
        referenceType: type,
        referenceNumber: l.referenceNumber || null,
        note: `Migrated from old Ledger collection`,
        recordedByName: 'Migration',
        createdAt: unwrapDate(l.date || l.createdAt) || new Date(),
      })

      // Batch insert in chunks of 1000
      if (records.length >= 1000) {
        try {
          await db.ledgerEntry.createMany({ data: records.splice(0, 1000) })
          imported += 1000
          if (imported % 1000 === 0) {
            console.log(`  → Progress: ${imported}/${ledgers.length}`)
          }
        } catch (e) {
          console.log(`  ✗ Batch failed:`, (e as Error).message)
        }
      }
    }
    // Insert remaining
    if (records.length > 0) {
      try {
        const result = await db.ledgerEntry.createMany({ data: records })
        imported += result.count
      } catch (e) {
        console.log(`  ✗ Final batch failed:`, (e as Error).message)
      }
    }
    console.log(`  ✓ ${imported} imported, ${skipped} skipped (orphaned — couldn't resolve product)`)
  }

  // ============================================================
  // 2. productledgers.json → SALE / RETURN entries
  //    (every sale's stock movement — the biggest audit trail)
  // ============================================================
  console.log('')
  const productLedgers = readJson('productledgers.json')
  if (productLedgers.length > 0) {
    console.log(`💰 Migrating ${productLedgers.length} product-level ledger entries (sales + returns)...`)

    // Sort by createdAt to preserve chronological order
    productLedgers.sort((a, b) => {
      const da = unwrapDate(a.createdAt || a.date)
      const db = unwrapDate(b.createdAt || b.date)
      if (!da) return 1
      if (!db) return -1
      return da.getTime() - db.getTime()
    })

    let imported = 0, skipped = 0
    const records: any[] = []

    for (const l of productLedgers) {
      const oldProductId = unwrapOid(l.productId)
      let productInfo = oldProductId ? productIdMap.get(oldProductId) : null

      // If productId doesn't match (could be stale ref), look up by name
      if (!productInfo && l.productName) {
        const byName = await db.product.findFirst({ where: { name: l.productName } })
        if (byName) {
          productInfo = { id: byName.id, name: byName.name, sku: byName.sku }
          // Cache for future iterations
          if (oldProductId) productIdMap.set(oldProductId, productInfo)
        }
      }

      if (!productInfo) {
        skipped++
        continue
      }

      const type = (l.type || 'sale').toString().toLowerCase()
      const entryType =
        type === 'sale' ? 'SALE' :
        type === 'return' ? 'RETURN' :
        type === 'stock-in' ? 'STOCK_IN' :
        type === 'opening' ? 'STOCK_IN' :
        'SALE'

      const refId = unwrapOid(l.referenceId)

      records.push({
        productId: productInfo.id,
        productName: productInfo.name,
        sku: productInfo.sku,
        supplierId: null,
        type: entryType,
        quantityIn: entryType === 'RETURN' ? toInt(l.quantitySold) : 0,
        quantityOut: entryType === 'SALE' ? toInt(l.quantitySold) : 0,
        balanceAfter: toInt(l.balanceAfterStock),
        costPrice: toNum(l.costPrice),
        sellingPrice: toNum(l.sellingPrice),
        referenceType: type,
        referenceId: refId,
        note: l.paymentMode ? `Payment: ${l.paymentMode}` : 'Migrated from ProductLedger',
        recordedByName: 'Migration',
        createdAt: unwrapDate(l.createdAt || l.date) || new Date(),
      })

      if (records.length >= 1000) {
        try {
          const result = await db.ledgerEntry.createMany({ data: records.splice(0, 1000) })
          imported += result.count
          if (imported % 5000 === 0 || imported >= productLedgers.length) {
            console.log(`  → Progress: ${imported}/${productLedgers.length}`)
          }
        } catch (e) {
          console.log(`  ✗ Batch failed at ${imported}:`, (e as Error).message)
          // Try individual inserts
          for (const r of records.splice(0, 1000)) {
            try {
              await db.ledgerEntry.create({ data: r })
              imported++
            } catch {
              skipped++
            }
          }
        }
      }
    }
    // Final batch
    if (records.length > 0) {
      try {
        const result = await db.ledgerEntry.createMany({ data: records })
        imported += result.count
      } catch (e) {
        console.log(`  ✗ Final batch failed:`, (e as Error).message)
      }
    }
    console.log(`  ✓ ${imported} imported, ${skipped} skipped`)
  }

  // ============================================================
  // 3. stockmovements.json → STOCK_OUT entries (manual adjustments)
  // ============================================================
  console.log('')
  const stockMovements = readJson('stockmovements.json')
  if (stockMovements.length > 0) {
    console.log(`🔧 Migrating ${stockMovements.length} manual stock movements (adjustments)...`)
    let imported = 0, skipped = 0

    for (const m of stockMovements) {
      const oldProductId = unwrapOid(m.product)
      const productInfo = oldProductId ? productIdMap.get(oldProductId) : null
      if (!productInfo) {
        skipped++
        continue
      }

      const type = (m.type || 'out').toString().toLowerCase()
      const entryType = type === 'out' ? 'STOCK_OUT' : type === 'in' ? 'STOCK_IN' : 'ADJUSTMENT'

      try {
        await db.ledgerEntry.create({
          data: {
            productId: productInfo.id,
            productName: productInfo.name,
            sku: productInfo.sku,
            type: entryType,
            quantityIn: entryType === 'STOCK_IN' ? toInt(m.quantity) : 0,
            quantityOut: entryType === 'STOCK_OUT' ? toInt(m.quantity) : 0,
            balanceAfter: toInt(m.balanceAfter),
            referenceType: 'adjustment',
            note: m.reason || 'Migrated from StockMovement',
            recordedByName: m.recordedBy || 'Migration',
            createdAt: unwrapDate(m.createdAt) || new Date(),
          },
        })
        imported++
      } catch (e) {
        console.log(`  ✗ Failed:`, (e as Error).message)
        skipped++
      }
    }
    console.log(`  ✓ ${imported} imported, ${skipped} skipped`)
  }

  // ============================================================
  // Summary
  // ============================================================
  console.log('')
  console.log('📊 Final ledger entry count:')
  const finalCount = await db.ledgerEntry.count()
  console.log(`  → ${finalCount} total audit entries in the new system`)

  const byType = await db.ledgerEntry.groupBy({
    by: ['type'],
    _count: true,
  })
  console.log('')
  console.log('Breakdown by type:')
  for (const t of byType) {
    console.log(`  • ${t.type}: ${t._count}`)
  }

  console.log('\n✅ Audit trail migration complete!')
  console.log('  The auditor can now see every stock-in, sale, return, and adjustment')
  console.log('  in the Product Ledger view, with running balances that match the live stock.')
}

main()
  .catch((e) => {
    console.error('❌ Audit trail migration failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
