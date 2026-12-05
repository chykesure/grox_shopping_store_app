// GET /api/products/scan-cache — slim catalogue snapshot for the POS scanner.
//
// The POS keeps a local "product cache" so scans resolve instantly without a
// network call. It used to preload /api/products (full rows of every product
// PLUS every stock row, ~1 MB for 1,700 products, re-downloaded every 60s and
// on every window focus). This endpoint returns ONLY the fields a scan needs,
// and joins stock inline, cutting the payload by more than half while keeping
// one row per product.
//
// Response: flat array of:
//   { id, name, sku, barcode, sellingPrice, wholesalePrice, stockWholesalePrice,
//     wholesalePackSize, currentStock, image, isActive }
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_VIEW)

    // Only the columns scanning and cart-adding need — no descriptions,
    // timestamps, cost/markup, min/max quantities. Stock is selected down to
    // the two fields the POS uses (Stock rows duplicate productName/sku, which
    // alone used to double the payload).
    const [products, stocks] = await Promise.all([
      db.product.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          sku: true,
          barcode: true,
          sellingPrice: true,
          wholesalePrice: true,
          wholesalePackSize: true,
          image: true,
        },
      }),
      db.stock.findMany({
        select: { productId: true, quantity: true, wholesalePrice: true },
      }),
    ])

    const stockMap = new Map(
      stocks.map((s) => [s.productId, { quantity: s.quantity, wholesalePrice: s.wholesalePrice }]),
    )

    const items = products.map((p) => {
      const s = stockMap.get(p.id)
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        sellingPrice: p.sellingPrice,
        wholesalePrice: p.wholesalePrice,
        stockWholesalePrice: s?.wholesalePrice ?? null,
        wholesalePackSize: p.wholesalePackSize,
        currentStock: s?.quantity ?? 0,
        image: p.image,
        isActive: true,
      }
    })

    return ok(items)
  } catch (e) {
    return mapErr(e)
  }
}
