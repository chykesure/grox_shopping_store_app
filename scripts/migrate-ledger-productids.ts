/**
 * scripts/migrate-ledger-productids.ts
 * Fixes LedgerEntry.productId — re-links MongoDB ObjectIds to SQLite cuids.
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function main() {
  console.log('=== LedgerEntry productId Migration ===\n')

  const products = await db.product.findMany({ select: { id: true, name: true } })
  console.log(`Loaded ${products.length} products`)

  const validCuidSet = new Set(products.map(p => p.id))
  const nameToCuid = new Map<string, string>()
  for (const p of products) {
    const nameLower = (p.name || '').trim().toLowerCase()
    if (nameLower && !nameToCuid.has(nameLower)) {
      nameToCuid.set(nameLower, p.id)
    }
  }

  const entries = await db.ledgerEntry.findMany({ select: { id: true, productId: true, productName: true } })
  console.log(`Loaded ${entries.length} ledger entries`)

  let updated = 0
  let alreadyOk = 0
  let notFound = 0
  const updates: Array<{ id: string; productId: string }> = []

  for (const e of entries) {
    if (e.productId && validCuidSet.has(e.productId)) {
      alreadyOk++
      continue
    }
    const nameLower = (e.productName || '').trim().toLowerCase()
    const cuid = nameToCuid.get(nameLower)
    if (cuid) {
      updates.push({ id: e.id, productId: cuid })
      updated++
    } else {
      notFound++
    }
  }

  console.log(`\nResults:`)
  console.log(`  Already linked (valid cuid): ${alreadyOk}`)
  console.log(`  Will update (found by name):  ${updated}`)
  console.log(`  Not found (orphan):          ${notFound}`)

  if (updates.length > 0) {
    console.log(`\nApplying ${updates.length} updates in batches of 200…`)
    const BATCH = 200
    for (let i = 0; i < updates.length; i += BATCH) {
      const batch = updates.slice(i, i + BATCH)
      await db.$transaction(
        batch.map(u =>
          db.ledgerEntry.update({
            where: { id: u.id },
            data: { productId: u.productId },
          })
        )
      )
      process.stdout.write(`  Batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(updates.length / BATCH)} done\r`)
    }
    console.log(`\n  All updates applied.`)
  }

  const types = await db.$queryRawUnsafe(
    'SELECT type, COUNT(*) as count FROM "LedgerEntry" GROUP BY type ORDER BY count DESC'
  ) as Array<{ type: string; count: bigint }>
  console.log('\n=== LedgerEntry type breakdown ===')
  for (const t of types) {
    console.log(`  ${t.type}: ${t.count}`)
  }

  console.log('\n=== Done ===')
  console.log('Stock-in entries should now show in the Product Ledger.')
  await db.$disconnect()
}

main().catch(err => {
  console.error('FATAL:', err.message)
  process.exit(1)
})