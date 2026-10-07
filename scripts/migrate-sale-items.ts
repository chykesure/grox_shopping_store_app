/**
 * scripts/migrate-sale-items.ts
 * ------------------------------------------------------------------
 * ONE-TIME MIGRATION — run once, then never again.
 *
 * PROBLEM:
 * When MongoDB data was imported into SQLite, the import script:
 *   - Generated NEW Prisma cuids for every Product (e.g. "cmud0vfo40028oi2chdovdpnd")
 *   - But preserved the OLD MongoDB ObjectId inside Sale.items JSON
 *     (e.g. { "productId": { "$oid": "69051ef6fea9f7bcd9e97fc6" } })
 *   - And the same broken-link exists in SalesReturn.items JSON
 *     (e.g. { "productId": "691c465c1d79bd577efa4b7d" } — plain string ObjectId)
 *
 * Result: the productId stored inside Sale.items / SalesReturn.items does NOT
 * match any Product.id in the SQLite DB → enrichment lookups fail → the UI
 * shows "(unknown product)" even after my API enrichment fix.
 *
 * WHAT THIS SCRIPT DOES:
 *   1. Reads the original MongoDB products.json export (which has BOTH the
 *      ObjectId AND the SKU for every product).
 *   2. Loads all SQLite products and builds a SKU → SQLite cuid lookup.
 *   3. Builds a MongoDB ObjectId → SQLite cuid map (bridged by SKU).
 *   4. Walks every Sale and SalesReturn row, parses its items JSON,
 *      normalizes each productId (extracts $oid when nested), looks up the
 *      SQLite cuid, and writes the corrected items JSON back to the row.
 *      Also enriches missing productName/sku fields while we're at it.
 *   5. Reports stats: how many rows were fixed, how many were already OK,
 *      how many had unmatched productIds (orphaned — product no longer exists).
 *
 * IDEMPOTENT: running twice is safe. If a row's items JSON already has
 * SQLite cuids (not MongoDB ObjectIds), the script detects that and skips.
 *
 * USAGE:
 *   npx tsx scripts/migrate-sale-items.ts
 *   npx tsx scripts/migrate-sale-items.ts --dry-run    # preview only, no writes
 *   npx tsx scripts/migrate-sale-items.ts --products ./path/to/products.json
 *
 * Default products path (checked in order):
 *   1. ./upload/new_db_data/grox_inventory_db.products.json
 *   2. ./scripts/products.json
 *   3. ./products.json
 */
import * as fs from 'fs'
import * as path from 'path'
import { PrismaClient, Prisma } from '@prisma/client'

const db = new PrismaClient()

async function main() {
// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------
const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const productsArgIdx = args.indexOf('--products')
const PRODUCTS_PATH = productsArgIdx >= 0
  ? args[productsArgIdx + 1]
  : (() => {
      const candidates = [
        './upload/new_db_data/grox_inventory_db.products.json',
        './scripts/products.json',
        './products.json',
      ]
      for (const c of candidates) {
        if (fs.existsSync(c)) return c
      }
      console.error('✗ Could not find products.json. Pass --products <path>')
      process.exit(1)
    })()

console.log(`• Products JSON source: ${PRODUCTS_PATH}`)
console.log(`• Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'WRITE'}`)
console.log('')

// ---------------------------------------------------------------------------
// Step 1: Load MongoDB products export → { oid: { sku, name } }
// ---------------------------------------------------------------------------
console.log('Step 1: Loading MongoDB products.json export…')
const mongoProductsRaw = JSON.parse(fs.readFileSync(PRODUCTS_PATH, 'utf8')) as Array<{
  _id: { $oid?: string } | string
  sku?: string
  name?: string
}>

// Helper: extract a plain string from MongoDB-style _id (handles both
// { $oid: "..." } nested form and a plain string).
function extractOid(raw: unknown): string {
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && '$oid' in raw) {
    return String((raw as { $oid: string }).$oid)
  }
  return ''
}

const mongoOidToProduct = new Map<string, { sku: string; name: string }>()
let mongoSkippedCount = 0
for (const p of mongoProductsRaw) {
  const oid = extractOid(p._id)
  if (!oid) { mongoSkippedCount++; continue }
  const sku = (p.sku && String(p.sku).trim()) || ''
  const name = (p.name && String(p.name).trim()) || ''
  mongoOidToProduct.set(oid, { sku, name })
}
console.log(`  ✓ Loaded ${mongoOidToProduct.size} MongoDB products (${mongoSkippedCount} skipped)`)

// ---------------------------------------------------------------------------
// Step 2: Load SQLite products → sku → cuid + name → cuid (fallback)
// ---------------------------------------------------------------------------
console.log('Step 2: Loading SQLite products…')
const sqliteProducts = await db.product.findMany({ select: { id: true, name: true, sku: true } })
console.log(`  ✓ Loaded ${sqliteProducts.length} SQLite products`)

// SKU is unique per the schema, but defensively pick the first if duplicates exist.
const skuToCuid = new Map<string, string>()
const nameToCuid = new Map<string, string>()
for (const p of sqliteProducts) {
  const sku = (p.sku || '').trim()
  if (sku && !skuToCuid.has(sku)) skuToCuid.set(sku, p.id)
  const name = (p.name || '').trim()
  if (name && !nameToCuid.has(name)) nameToCuid.set(name, p.id)
}

// Build a Set of all valid SQLite cuids so we can detect "already migrated" rows.
const validCuidSet = new Set(sqliteProducts.map((p) => p.id))

// ---------------------------------------------------------------------------
// Step 3: Build MongoDB ObjectId → SQLite cuid map (bridged by SKU, fallback by name)
// ---------------------------------------------------------------------------
console.log('Step 3: Building MongoDB ObjectId → SQLite cuid bridge…')
const oidToCuid = new Map<string, string>()
const orphanedOids: string[] = []
for (const [oid, { sku, name }] of mongoOidToProduct) {
  let cuid = sku ? skuToCuid.get(sku) : undefined
  if (!cuid && name) cuid = nameToCuid.get(name)
  if (cuid) {
    oidToCuid.set(oid, cuid)
  } else {
    orphanedOids.push(oid)
  }
}
console.log(`  ✓ Bridged ${oidToCuid.size} MongoDB ObjectIds → SQLite cuids`)
if (orphanedOids.length > 0) {
  console.log(`  ⚠ ${orphanedOids.length} MongoDB products could not be matched to a SQLite product (orphaned).`)
  console.log(`    First 5 orphaned: ${orphanedOids.slice(0, 5).join(', ')}`)
}

// ---------------------------------------------------------------------------
// Step 4: Helper — normalize a productId value (handle nested $oid)
// ---------------------------------------------------------------------------
function normalizeProductId(raw: unknown): string {
  if (typeof raw === 'string') return raw
  if (typeof raw === 'number') return String(raw)
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    if (typeof obj.$oid === 'string') return obj.$oid
    if (typeof obj.oid === 'string') return obj.oid
    if (typeof obj._str === 'string') return obj._str
    if (typeof obj.id === 'string') return obj.id
  }
  return ''
}

// Heuristic: is the value a 24-char hex MongoDB ObjectId?
function looksLikeMongoOid(s: string): boolean {
  return /^[0-9a-fA-F]{24}$/.test(s)
}

// ---------------------------------------------------------------------------
// Step 5: Process Sale.items
// ---------------------------------------------------------------------------
console.log('\nStep 4: Processing Sale.items…')
const sales = await db.sale.findMany({ select: { id: true, items: true } })
console.log(`  • Loaded ${sales.length} sales`)

let salesUpdated = 0
let salesAlreadyOk = 0
let salesNoChanges = 0
let salesWithOrphans = 0
const salesOrphanIds = new Set<string>()

const BATCH_SIZE = 200
const salesBatch: Array<{ id: string; items: string }> = []
const flushSales = async () => {
  if (salesBatch.length === 0) return
  if (DRY_RUN) { salesBatch.length = 0; return }
  await db.$transaction(
    salesBatch.map((b) =>
      db.sale.update({ where: { id: b.id }, data: { items: b.items } }),
    ),
  )
  salesBatch.length = 0
}

for (const sale of sales) {
  let parsed: unknown[]
  try { parsed = JSON.parse(sale.items) as unknown[] } catch { continue }

  // Detect if already migrated: every item's productId must be a valid cuid.
  const allAlreadyCuid = parsed.every((it) => {
    if (!it || typeof it !== 'object') return true
    const pid = normalizeProductId((it as Record<string, unknown>).productId)
    return !pid || validCuidSet.has(pid)
  })
  if (allAlreadyCuid) {
    salesAlreadyOk++
    continue
  }

  let changed = false
  let hadOrphan = false
  const updated = parsed.map((it) => {
    if (!it || typeof it !== 'object') return it
    const obj = { ...(it as Record<string, unknown>) }
    const rawPid = obj.productId
    const pid = normalizeProductId(rawPid)

    // Skip items without a productId
    if (!pid) return obj

    // If productId is already a valid SQLite cuid, leave it alone
    if (validCuidSet.has(pid)) return obj

    // Try to bridge MongoDB ObjectId → SQLite cuid
    const cuid = oidToCuid.get(pid)
    if (cuid) {
      obj.productId = cuid
      changed = true
      // Also enrich productName/sku while we're rewriting the JSON anyway
      const product = sqliteProducts.find((p) => p.id === cuid)
      if (product) {
        const name = typeof obj.productName === 'string' && obj.productName.trim() ? obj.productName.trim() : product.name
        const sku = typeof obj.sku === 'string' && obj.sku.trim() ? obj.sku.trim() : (product.sku || '')
        obj.productName = name
        obj.sku = sku
      }
    } else if (looksLikeMongoOid(pid)) {
      // Orphan: MongoDB ObjectId that we can't map to any SQLite product
      hadOrphan = true
      salesOrphanIds.add(pid)
      if (!obj.productName || !String(obj.productName).trim()) {
        obj.productName = '(unknown product)'
      }
      // Leave productId as-is (we can't fix it). It will fail lookup at runtime.
    }
    return obj
  })

  if (hadOrphan) salesWithOrphans++
  if (changed) {
    salesUpdated++
    salesBatch.push({ id: sale.id, items: JSON.stringify(updated) })
    if (salesBatch.length >= BATCH_SIZE) await flushSales()
  } else {
    salesNoChanges++
  }
}
await flushSales()

console.log(`  ✓ Sales updated:           ${salesUpdated}`)
console.log(`  ✓ Sales already migrated:  ${salesAlreadyOk}`)
console.log(`  ✓ Sales no changes:        ${salesNoChanges}`)
console.log(`  ⚠ Sales with orphans:      ${salesWithOrphans}`)

// ---------------------------------------------------------------------------
// Step 6: Process SalesReturn.items
// ---------------------------------------------------------------------------
console.log('\nStep 5: Processing SalesReturn.items…')
const returns = await db.salesReturn.findMany({ select: { id: true, items: true } })
console.log(`  • Loaded ${returns.length} sales returns`)

let returnsUpdated = 0
let returnsAlreadyOk = 0
let returnsNoChanges = 0
let returnsWithOrphans = 0
const returnsOrphanIds = new Set<string>()

const returnsBatch: Array<{ id: string; items: string }> = []
const flushReturns = async () => {
  if (returnsBatch.length === 0) return
  if (DRY_RUN) { returnsBatch.length = 0; return }
  await db.$transaction(
    returnsBatch.map((b) =>
      db.salesReturn.update({ where: { id: b.id }, data: { items: b.items } }),
    ),
  )
  returnsBatch.length = 0
}

for (const ret of returns) {
  let parsed: unknown[]
  try { parsed = JSON.parse(ret.items) as unknown[] } catch { continue }

  const allAlreadyCuid = parsed.every((it) => {
    if (!it || typeof it !== 'object') return true
    const pid = normalizeProductId((it as Record<string, unknown>).productId)
    return !pid || validCuidSet.has(pid)
  })
  if (allAlreadyCuid) {
    returnsAlreadyOk++
    continue
  }

  let changed = false
  let hadOrphan = false
  const updated = parsed.map((it) => {
    if (!it || typeof it !== 'object') return it
    const obj = { ...(it as Record<string, unknown>) }
    const rawPid = obj.productId
    const pid = normalizeProductId(rawPid)
    if (!pid) return obj
    if (validCuidSet.has(pid)) return obj

    const cuid = oidToCuid.get(pid)
    if (cuid) {
      obj.productId = cuid
      changed = true
      const product = sqliteProducts.find((p) => p.id === cuid)
      if (product) {
        const name = typeof obj.productName === 'string' && obj.productName.trim() ? obj.productName.trim() : product.name
        const sku = typeof obj.sku === 'string' && obj.sku.trim() ? obj.sku.trim() : (product.sku || '')
        obj.productName = name
        obj.sku = sku
      }
    } else if (looksLikeMongoOid(pid)) {
      hadOrphan = true
      returnsOrphanIds.add(pid)
      if (!obj.productName || !String(obj.productName).trim()) {
        obj.productName = '(unknown product)'
      }
    }
    return obj
  })

  if (hadOrphan) returnsWithOrphans++
  if (changed) {
    returnsUpdated++
    returnsBatch.push({ id: ret.id, items: JSON.stringify(updated) })
    if (returnsBatch.length >= BATCH_SIZE) await flushReturns()
  } else {
    returnsNoChanges++
  }
}
await flushReturns()

console.log(`  ✓ Returns updated:           ${returnsUpdated}`)
console.log(`  ✓ Returns already migrated:  ${returnsAlreadyOk}`)
console.log(`  ✓ Returns no changes:        ${returnsNoChanges}`)
console.log(`  ⚠ Returns with orphans:      ${returnsWithOrphans}`)

// ---------------------------------------------------------------------------
// Final summary
// ---------------------------------------------------------------------------
console.log('\n─────────── Migration Summary ───────────')
console.log(`MongoDB products loaded:  ${mongoOidToProduct.size}`)
console.log(`SQLite products loaded:   ${sqliteProducts.length}`)
console.log(`Bridged (mongo → cuid):   ${oidToCuid.size}`)
console.log(`Orphaned MongoDB OIDs:    ${orphanedOids.length}`)
console.log('')
console.log(`Sales:    ${salesUpdated} updated / ${salesAlreadyOk} already-migrated / ${salesWithOrphans} had orphan productId`)
console.log(`Returns:  ${returnsUpdated} updated / ${returnsAlreadyOk} already-migrated / ${returnsWithOrphans} had orphan productId`)

const allOrphans = new Set<string>([...salesOrphanIds, ...returnsOrphanIds, ...orphanedOids])
if (allOrphans.size > 0) {
  console.log(`\n⚠ ${allOrphans.size} unique MongoDB ObjectIds could not be matched to any SQLite product.`)
  console.log('  These items will still show "(unknown product)" after this migration.')
  console.log('  Likely cause: the product was deleted from MongoDB before the export,')
  console.log('  or the product name/SKU was changed after import. To fix:')
  console.log('  - Inspect the orphan list below')
  console.log('  - If the product still exists in SQLite under a different name/SKU,')
  console.log('    add the mapping manually by editing the script.')
}

console.log('\n✓ Migration complete.')
await db.$disconnect()
} // end of main()

main().catch((err) => {
  console.error('✗ Migration failed:', err)
  process.exit(1)
})