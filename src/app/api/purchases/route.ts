// GET  /api/purchases — list (supports ?supplierId, ?status, ?startDate, ?endDate)
// POST /api/purchases — create purchase. Body: { supplierId, items, reference?, note?, commitStock? }
//   If commitStock=true, also atomically commit a stock-in for each line.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toInt, toDate, dateRange } from '@/lib/api'
import type { PurchaseItem } from '@/lib/types'

interface IncomingPurchaseItem {
  productId: string
  quantity: number
  costPrice: number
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

    const purchases = await db.purchase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    return ok(purchases.map(serialize))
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

    const result = await db.$transaction(async (tx) => {
      const purchaseItems: PurchaseItem[] = []
      let total = 0

      for (const raw of items) {
        const product = productMap.get(raw.productId)
        if (!product) throw new Error(`Product not found for id ${raw.productId}`)

        const qty = toInt(raw.quantity)
        const costPrice = toNumber(raw.costPrice)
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
          const stock = stockMap.get(product.id)
          const newQty = (stock?.quantity ?? 0) + qty
          const stockData = {
            productName: product.name,
            sku: product.sku,
            quantity: newQty,
            stockBalance: newQty,
            costPrice,
            sellingPrice: stock?.sellingPrice ?? product.sellingPrice,
            wholesalePrice: stock?.wholesalePrice ?? product.wholesalePrice,
            supplierId: supplier.id,
          }
          if (stock) {
            await tx.stock.update({ where: { productId: product.id }, data: stockData })
          } else {
            await tx.stock.create({ data: { productId: product.id, ...stockData } })
          }
          stockMap.set(product.id, { ...stock, ...stockData, id: stock?.id ?? '' } as never)

          await tx.ledgerEntry.create({
            data: {
              productId: product.id,
              productName: product.name,
              sku: product.sku,
              supplierId: supplier.id,
              type: 'STOCK_IN',
              quantityIn: qty,
              quantityOut: 0,
              balanceAfter: newQty,
              costPrice,
              sellingPrice: stock?.sellingPrice ?? product.sellingPrice,
              referenceType: 'purchase',
              referenceNumber: reference,
              note: note || undefined,
              recordedBy: user.id,
              recordedByName: user.username,
            },
          })

          // Sync product cost price so catalogue stays consistent
          await tx.product.update({
            where: { id: product.id },
            data: { costPrice },
          })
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
    })

    return created(serialize(result))
  } catch (e) {
    return mapErr(e)
  }
}
