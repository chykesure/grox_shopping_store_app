// Grox Supermarket — Back-fill sales items with NEW product IDs + product info
// The original migration kept the OLD MongoDB ObjectId in sales.items[].productId.
// This script maps OLD IDs → NEW IDs (using products.json) and fills in productName + sku.
//
// Usage: bun run scripts/backfill-sales-items.ts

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

async function main() {
  console.log('🔧 Back-filling sales items with NEW product IDs + product info...')

  // Load old products.json to get the original ObjectId → SKU mapping
  const productsPath = join(DATA_DIR, 'products.json')
  if (!existsSync(productsPath)) {
    console.log('❌ products.json not found')
    return
  }
  const oldProducts = JSON.parse(readFileSync(productsPath, 'utf-8'))
  console.log(`  → Loaded ${oldProducts.length} old products from products.json`)

  // Map: oldObjectId → { sku }
  const oldIdToSku = new Map<string, string>()
  for (const p of oldProducts) {
    const oid = unwrapOid(p._id)
    if (oid && p.sku) {
      oldIdToSku.set(oid, p.sku)
    }
  }

  // Load all current products from DB
  const dbProducts = await db.product.findMany({
    select: { id: true, name: true, sku: true, categoryId: true }
  })
  console.log(`  → Loaded ${dbProducts.length} current products from DB`)

  // Map: sku → new product info
  const skuToInfo = new Map<string, { id: string; name: string; sku: string }>()
  for (const p of dbProducts) {
    skuToInfo.set(p.sku, { id: p.id, name: p.name, sku: p.sku })
  }

  // Map: oldObjectId → new product info (via SKU)
  const oldIdToInfo = new Map<string, { id: string; name: string; sku: string }>()
  let matched = 0, unmatched = 0
  for (const [oldId, sku] of oldIdToSku.entries()) {
    const info = skuToInfo.get(sku)
    if (info) {
      oldIdToInfo.set(oldId, info)
      matched++
    } else {
      unmatched++
    }
  }
  console.log(`  → Matched ${matched} old IDs to new products (${unmatched} unmatched)`)

  // Process sales in batches
  const BATCH_SIZE = 500
  let totalProcessed = 0
  let updated = 0
  let alreadyOk = 0

  while (true) {
    const sales = await db.sale.findMany({
      select: { id: true, items: true },
      skip: totalProcessed,
      take: BATCH_SIZE,
      orderBy: { id: 'asc' }
    })

    if (sales.length === 0) break

    for (const sale of sales) {
      const items = JSON.parse(sale.items || '[]')
      let needsUpdate = false

      for (const item of items) {
        const oldId = item.productId
        // If productId is a 24-char hex (old MongoDB ObjectId), remap it
        if (oldId && /^[0-9a-f]{24}$/i.test(oldId)) {
          const info = oldIdToInfo.get(oldId)
          if (info) {
            item.productId = info.id
            item.productName = info.name
            item.sku = info.sku
            needsUpdate = true
          }
        } else if (oldId && !item.productName) {
          // ProductId is already a new ID but no name — look up directly
          const info = dbProducts.find(p => p.id === oldId)
          if (info) {
            item.productName = info.name
            item.sku = info.sku
            needsUpdate = true
          }
        }
      }

      if (needsUpdate) {
        await db.sale.update({
          where: { id: sale.id },
          data: { items: JSON.stringify(items) }
        })
        updated++
      } else {
        alreadyOk++
      }
    }

    totalProcessed += sales.length
    if (totalProcessed % 2000 === 0 || totalProcessed >= 16127) {
      console.log(`  → Progress: ${totalProcessed}/16127 sales processed`)
    }

    if (sales.length < BATCH_SIZE) break
  }

  console.log('')
  console.log('✅ Back-fill complete!')
  console.log(`  → Sales updated: ${updated}`)
  console.log(`  → Sales already OK: ${alreadyOk}`)

  // Verify the top products now show names
  console.log('')
  console.log('📊 Verifying top products now have names...')
  const topProductsRes = await db.sale.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 30 * 86400000) } },
    select: { items: true }
  })

  const productAgg = new Map<string, { name: string; qty: number; revenue: number }>()
  for (const sale of topProductsRes) {
    const items = JSON.parse(sale.items || '[]')
    for (const it of items) {
      const key = it.productId || 'unknown'
      const existing = productAgg.get(key) || { name: it.productName || '(unknown)', qty: 0, revenue: 0 }
      existing.qty += Number(it.quantity) || 0
      existing.revenue += Number(it.subtotal) || (Number(it.quantity) * Number(it.price))
      if (!existing.name && it.productName) existing.name = it.productName
      productAgg.set(key, existing)
    }
  }

  const top5 = [...productAgg.entries()]
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .slice(0, 5)

  console.log('Top 5 products (last 30d):')
  for (const [_, info] of top5) {
    const name = info.name.slice(0, 35).padEnd(35)
    const qty = String(info.qty).padStart(4)
    console.log(`  • ${name} — ${qty} sold, ₦${info.revenue.toLocaleString()}`)
  }

  await db.$disconnect()
}

main()
  .catch((e) => {
    console.error('❌ Back-fill failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
