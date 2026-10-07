// GET  /api/stock  — list all stock with product info. ?lowStock=true returns low only.
// POST /api/stock  — bulk stock-in. Body: { items: [...], referenceNumber, note? }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toNumber, toInt } from '@/lib/api'

interface StockRow {
  id: string
  productId: string
  productName: string
  sku: string
  supplierId: string | null
  quantity: number
  stockBalance: number
  costPrice: number
  sellingPrice: number
  wholesalePrice: number
  location: string | null
  createdAt: Date
  updatedAt: Date
}

interface ProductMini {
  id: string
  minQty: number
  maxQty: number
  isActive: boolean
  categoryId: string | null
}

function serialize(
  s: StockRow,
  p: ProductMini | undefined,
  categoryName: string | null,
) {
  return {
    id: s.id,
    productId: s.productId,
    productName: s.productName,
    sku: s.sku,
    supplierId: s.supplierId,
    quantity: s.quantity,
    stockBalance: s.stockBalance,
    costPrice: s.costPrice,
    sellingPrice: s.sellingPrice,
    wholesalePrice: s.wholesalePrice,
    location: s.location,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    minQty: p?.minQty ?? 0,
    maxQty: p?.maxQty ?? 0,
    isActive: p?.isActive ?? true,
    categoryId: p?.categoryId ?? null,
    // Include the resolved category NAME directly so the frontend doesn't
    // have to do a second lookup (which fails when categoryId is a stale
    // MongoDB ObjectId that doesn't link to a SQLite Category row).
    categoryName: categoryName || null,
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.INVENTORY_VIEW)
    const { searchParams } = new URL(req.url)
    const lowStockOnly = searchParams.get('lowStock') === 'true'

    // The schema has no Prisma relation between Stock and Product — just a productId FK.
    // Fetch stocks + products + categories in parallel, then join in JS.
    const [stocks, products, categories] = await Promise.all([
      db.stock.findMany({ orderBy: { productName: 'asc' } }),
      db.product.findMany({
        select: { id: true, minQty: true, maxQty: true, isActive: true, categoryId: true },
      }),
      db.category.findMany({ select: { id: true, name: true } }),
    ])
    const productMap = new Map(products.map((p) => [p.id, p]))
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]))

    let rows = stocks.map((s) => {
      const p = productMap.get(s.productId)
      // Resolve the category name server-side — return null if the link is
      // broken (e.g. legacy MongoDB ObjectId that doesn't match any cuid).
      const categoryName = p?.categoryId ? (categoryMap.get(p.categoryId) ?? null) : null
      return serialize(s as unknown as StockRow, p, categoryName)
    })
    if (lowStockOnly) {
      rows = rows.filter((r) => r.quantity <= r.minQty)
    }
    return ok(rows)
  } catch (e) {
    return mapErr(e)
  }
}

// (the POST handler is unchanged — leave it as it was)

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.INVENTORY_STOCK_IN)
    const body = await req.json().catch(() => ({}))
    const items = Array.isArray(body.items) ? body.items : []
    if (items.length === 0) return ok({ updated: [], message: 'No items supplied' })

    const referenceNumber = (body.referenceNumber as string | undefined)?.trim() || `STK-IN-${Date.now().toString(36).toUpperCase()}`
    const note = (body.note as string | undefined)?.trim() || null

    // Pre-fetch products so we have name/sku/costPrice for ledger entries
    const productIds = Array.from(new Set(items.map((i: { productId?: string }) => i.productId).filter(Boolean))) as string[]
    const products = await db.product.findMany({ where: { id: { in: productIds } } })
    const productMap = new Map(products.map((p) => [p.id, p]))

    const result = await db.$transaction(async (tx) => {
      const updated: Array<{ productId: string; quantity: number; costPrice: number; sellingPrice: number; wholesalePrice: number }> = []

      for (const raw of items) {
        const productId = raw.productId as string | undefined
        const quantity = toInt(raw.quantity)
        const costPrice = toNumber(raw.costPrice)
        const sellingPrice = toNumber(raw.sellingPrice)
        const wholesalePrice = toNumber(raw.wholesalePrice)
        const supplierId = (raw.supplierId as string | undefined) || null

        const product = productMap.get(productId || '')
        if (!product) continue
        if (quantity <= 0) continue

        const existing = await tx.stock.findUnique({ where: { productId: product.id } })
        const newQty = (existing?.quantity ?? 0) + quantity
        const stockData = {
          productName: product.name,
          sku: product.sku,
          quantity: newQty,
          stockBalance: newQty,
          costPrice,
          sellingPrice,
          wholesalePrice,
          supplierId: supplierId ?? existing?.supplierId ?? null,
        }
        const stock: StockRow = existing
          ? await tx.stock.update({ where: { productId: product.id }, data: stockData })
          : await tx.stock.create({ data: { productId: product.id, ...stockData } })

        // Append audit log — never update or delete
        await tx.ledgerEntry.create({
          data: {
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            supplierId,
            type: 'STOCK_IN',
            quantityIn: quantity,
            quantityOut: 0,
            balanceAfter: newQty,
            costPrice,
            sellingPrice,
            referenceType: 'stock-in',
            referenceNumber,
            note,
            recordedBy: user.id,
            recordedByName: user.username,
          },
        })

        // Sync product's own prices so catalogue stays consistent
        await tx.product.update({
          where: { id: product.id },
          data: { costPrice, sellingPrice, wholesalePrice },
        })

        updated.push({
          productId: stock.productId,
          quantity: stock.quantity,
          costPrice: stock.costPrice,
          sellingPrice: stock.sellingPrice,
          wholesalePrice: stock.wholesalePrice,
        })
      }

      return updated
    })

    return ok({ updated: result, referenceNumber })
  } catch (e) {
    return mapErr(e)
  }
}
