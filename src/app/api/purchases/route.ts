// GET  /api/purchases — list (supports ?supplierId, ?status, ?startDate, ?endDate)
// POST /api/purchases — create purchase. Body: { supplierId, items, reference?, note?, commitStock? }
//   If commitStock=true, also atomically commit a stock-in for each line.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toInt, toDate, dateRange } from '@/lib/api'
import type { Prisma } from '@prisma/client'
import type { PurchaseItem } from '@/lib/types'

interface IncomingPurchaseItem {
  productId: string
  quantity: number
  costPrice: number
  sellingPrice?: number
}

function serialize(p: {
  id: string
  reference: string
  supplierId: string
  supplierName: string
  items: string
  total: number
  status: string
  note: string | null
  createdAt: Date
  updatedAt: Date
}) {
  let items: PurchaseItem[] = []
  try { items = JSON.parse(p.items) as PurchaseItem[] } catch { items = [] }
  return {
    id: p.id,
    reference: p.reference,
    supplierId: p.supplierId,
    supplierName: p.supplierName,
    items,
    total: p.total,
    status: p.status,
    note: p.note,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.PURCHASES_VIEW)
    const { searchParams } = new URL(req.url)
    const supplierId = searchParams.get('supplierId') || undefined
    const status = searchParams.get('status') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const where: Record<string, unknown> = {}
    if (supplierId) where.supplierId = supplierId
    if (status) where.status = status
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    // 1. Fetch existing Purchase records (created through the software)
    const purchases = await db.purchase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    const purchaseRows = purchases.map(serialize)

    // 2. ALSO fetch STOCK_IN entries from LedgerEntry (old imported data).
    //    Group by referenceNumber — each group is a "purchase" with multiple items.
    const ledgerWhere: Record<string, unknown> = { type: 'STOCK_IN' }
    if (dr) ledgerWhere.createdAt = dr
    if (supplierId) ledgerWhere.supplierId = supplierId

    const stockInEntries = await db.ledgerEntry.findMany({
      where: ledgerWhere,
      orderBy: { createdAt: 'desc' },
      take: 10000,
    })

    // Fetch all suppliers for name lookup
    const supplierIds = Array.from(new Set(stockInEntries.map(e => e.supplierId).filter(Boolean))) as string[]
    const suppliers = supplierIds.length > 0
      ? await db.supplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, name: true } })
      : []
    const supplierMap = new Map(suppliers.map(s => [s.id, s.name]))

    // Group by referenceNumber — each group = one purchase
    const grouped = new Map<string, typeof stockInEntries>()
    for (const e of stockInEntries) {
      const ref = e.referenceNumber || e.referenceId || `SI-${e.id.slice(-6)}`
      if (!grouped.has(ref)) grouped.set(ref, [])
      grouped.get(ref)!.push(e)
    }

    // Build Purchase-like objects from each group
    const ledgerPurchaseRows = Array.from(grouped.entries()).map(([ref, entries]) => {
      const sorted = entries.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      const first = sorted[0]
      const supplierName = first.supplierId ? (supplierMap.get(first.supplierId) || 'Unknown Supplier') : 'Unknown Supplier'
      const total = sorted.reduce((sum, e) => sum + (e.quantityIn || 0) * (e.costPrice || 0), 0)

      return {
        id: first.id,
        reference: ref,
        supplierId: first.supplierId || '',
        supplierName,
        items: sorted.map(e => ({
          productId: e.productId,
          productName: e.productName,
          sku: e.sku || '',
          quantity: e.quantityIn || 0,
          costPrice: e.costPrice || 0,
          subtotal: (e.quantityIn || 0) * (e.costPrice || 0),
        })),
        total,
        status: 'COMPLETED',
        note: sorted.map(e => e.note).filter(Boolean).join(' / ') || null,
        createdAt: first.createdAt.toISOString(),
        updatedAt: first.createdAt.toISOString(),
      }
    })

    // 3. Merge both lists — avoid duplicates by reference number
    const existingRefs = new Set(purchaseRows.map(p => p.reference))
    const newRows = ledgerPurchaseRows.filter(r => !existingRefs.has(r.reference))
    const combined = [...purchaseRows, ...newRows].sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )

    // Apply search filter
    const search = searchParams.get('search')?.toLowerCase()
    const filtered = search
      ? combined.filter(p =>
        p.reference.toLowerCase().includes(search) ||
        p.supplierName.toLowerCase().includes(search)
      )
      : combined

    return ok(filtered)
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.PURCHASES_MANAGE)
    const body = await req.json().catch(() => ({}))

    const supplierId = body.supplierId as string | undefined
    const items: IncomingPurchaseItem[] = Array.isArray(body.items) ? body.items : []
    if (!supplierId) return fail('supplierId is required', 400)
    if (items.length === 0) return fail('Purchase must include at least one item', 400)

    const commitStock = body.commitStock === true
    const reference = (body.reference as string | undefined)?.trim() || `PUR-${Date.now().toString(36).toUpperCase()}`
    const note = (body.note as string | undefined)?.trim() || null

    // Pre-fetch supplier + products
    const supplier = await db.supplier.findUnique({ where: { id: supplierId } })
    if (!supplier) return fail('Supplier not found', 404)

    const productIds = Array.from(new Set(items.map((i) => i.productId).filter(Boolean))) as string[]
    const products = await db.product.findMany({ where: { id: { in: productIds } } })
    const productMap = new Map(products.map((p) => [p.id, p]))
    const stocks = await db.stock.findMany({ where: { productId: { in: productIds } } })
    const stockMap = new Map(stocks.map((s) => [s.productId, s]))

    // ================================================================
    // BIG PURCHASE FIX (same pattern as the big-cart checkout fix).
    // Receiving a purchase with many lines used to blow past Prisma's
    // default 5-second transaction limit (error P2028) because the loop
    // issued ~3 queries PER LINE (stock write + ledger insert + product
    // price sync), and the dialog swallowed the error — big deliveries
    // just silently failed. Fixed by:
    //   1) explicit transaction options: timeout 120s, maxWait 15s
    //   2) ONE createMany for ALL ledger audit rows (was 1 insert per line)
    //   3) ONE stock write per distinct product (duplicate lines summed)
    //   4) ONE catalogue price sync per distinct product
    // => purchases of 1000+ lines commit in a couple of seconds.
    // Business rules unchanged: per-line validation, per-line audit rows
    // with running balances, atomic commit of stock + supplier ledger.
    // ================================================================
    const result = await db.$transaction(async (tx) => {
      const purchaseItems: PurchaseItem[] = []
      let total = 0

      const ledgerRows: Prisma.LedgerEntryCreateManyInput[] = []
      const runningQty = new Map<string, number>()
      const priceSync = new Map<string, { costPrice: number; sellingPrice: number; markup: number }>()

      for (const raw of items) {
        const product = productMap.get(raw.productId)
        if (!product) throw new Error(`Product not found for id ${raw.productId}`)

        const qty = toInt(raw.quantity)
        const costPrice = toNumber(raw.costPrice)
        const sellingPrice = toNumber(raw.sellingPrice ?? product.sellingPrice)
        const markup = costPrice > 0 ? ((sellingPrice - costPrice) / costPrice) * 100 : 0
        if (qty <= 0) throw new Error(`Invalid quantity for ${product.name}`)
        const subtotal = qty * costPrice
        total += subtotal

        purchaseItems.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity: qty,
          costPrice,
          subtotal,
        })

        if (commitStock) {
          // Running balance per product — duplicate lines accumulate exactly
          // the way the old sequential per-line updates did.
          const newQty = (runningQty.get(product.id) ?? stockMap.get(product.id)?.quantity ?? 0) + qty
          runningQty.set(product.id, newQty)

          ledgerRows.push({
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            supplierId: supplier.id,
            type: 'STOCK_IN',
            quantityIn: qty,
            quantityOut: 0,
            balanceAfter: newQty,
            costPrice,
            sellingPrice,
            referenceType: 'purchase',
            referenceNumber: reference,
            note: note || undefined,
            recordedBy: user.id,
            recordedByName: user.username,
          })

          // Last line's prices win (same as the old sequential behaviour);
          // the actual writes happen ONCE per product after the loop.
          priceSync.set(product.id, { costPrice, sellingPrice, markup })
        }
      }

      if (commitStock) {
        // ONE stock write per distinct product.
        for (const [productId, newQty] of runningQty) {
          const product = productMap.get(productId)!
          const prices = priceSync.get(productId)!
          const stock = stockMap.get(productId)
          const stockData = {
            productName: product.name,
            sku: product.sku,
            quantity: newQty,
            stockBalance: newQty,
            costPrice: prices.costPrice,
            sellingPrice: prices.sellingPrice,
            wholesalePrice: stock?.wholesalePrice ?? product.wholesalePrice,
            supplierId: supplier.id,
          }
          if (stock) {
            await tx.stock.update({ where: { productId }, data: stockData })
          } else {
            await tx.stock.create({ data: { productId, ...stockData } })
          }
        }

        // ALL ledger rows in ONE batch insert.
        if (ledgerRows.length > 0) {
          await tx.ledgerEntry.createMany({ data: ledgerRows })
        }

        // Sync product cost + selling price + markup so POS reflects new
        // prices — once per distinct product instead of once per line.
        for (const [productId, prices] of priceSync) {
          await tx.product.update({ where: { id: productId }, data: prices })
        }
      }

      // Create the purchase record
      const purchase = await tx.purchase.create({
        data: {
          reference,
          supplierId: supplier.id,
          supplierName: supplier.name,
          items: JSON.stringify(purchaseItems),
          total,
          status: commitStock ? 'COMPLETED' : 'PENDING',
          note,
        },
      })

      // Increment supplier's payable balance + append SupplierLedgerEntry PURCHASE
      const newBalance = supplier.currentBalance + total
      await tx.supplier.update({
        where: { id: supplier.id },
        data: { currentBalance: newBalance },
      })
      await tx.supplierLedgerEntry.create({
        data: {
          supplierId: supplier.id,
          supplierName: supplier.name,
          type: 'PURCHASE',
          description: `Purchase ${reference}`,
          reference,
          referenceId: purchase.id,
          debit: total,
          credit: 0,
          balanceAfter: newBalance,
          recordedById: user.id,
          recordedByName: user.username,
        },
      })

      return purchase
    }, { timeout: 120_000, maxWait: 15_000 })

    return created(serialize(result))
  } catch (e) {
    return mapErr(e)
  }
}
