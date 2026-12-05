// GET /api/products/lookup?code=BARCODE_OR_SKU
//
// Scanner fast path: resolves ONE product by exact barcode or SKU in a single
// indexed query. This is what a hardware scan should hit when the POS local
// cache misses — the old fallback ran the full fuzzy search (whole catalogue
// fetched + JS-filtered), which cost seconds over a remote database.
//
// Response: { data: Product } or { data: null } when nothing matches exactly.
// The POS treats null as "not an exact code" and falls back to local fuzzy
// matching for manually-typed queries.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

interface StockMini {
  productId: string
  quantity: number
  stockBalance: number
  costPrice: number
  sellingPrice: number
  wholesalePrice: number
  supplierId: string | null
  location: string | null
}

interface ProductRow {
  id: string
  name: string
  sku: string
  barcode: string | null
  categoryId: string | null
  costPrice: number
  markup: number
  sellingPrice: number
  wholesalePrice: number
  wholesalePackSize: number
  image: string | null
  minQty: number
  maxQty: number
  expiryDate: Date | null
  description: string | null
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

function serialize(p: ProductRow, s: StockMini | undefined) {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    categoryId: p.categoryId,
    costPrice: p.costPrice,
    markup: p.markup,
    sellingPrice: p.sellingPrice,
    wholesalePrice: p.wholesalePrice,
    wholesalePackSize: p.wholesalePackSize,
    image: p.image,
    minQty: p.minQty,
    maxQty: p.maxQty,
    expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
    description: p.description,
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    currentStock: s?.quantity ?? 0,
    stockBalance: s?.stockBalance ?? 0,
    stockCostPrice: s?.costPrice ?? p.costPrice,
    stockSellingPrice: s?.sellingPrice ?? p.sellingPrice,
    stockWholesalePrice: s?.wholesalePrice ?? p.wholesalePrice,
    supplierId: s?.supplierId ?? null,
    location: s?.location ?? null,
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_VIEW)
    const code = (req.nextUrl.searchParams.get('code') || '').trim()
    if (!code) return ok(null)

    // Single indexed lookup: barcode (indexed) and sku (unique). Two tiny
    // queries run in parallel — either one resolving is enough. Exact match
    // only: scans must never guess.
    const [byBarcode, bySku] = await Promise.all([
      db.product.findFirst({ where: { barcode: code } }),
      db.product.findUnique({ where: { sku: code } }),
    ])
    const product = byBarcode ?? bySku
    if (!product) return ok(null)

    const stock = await db.stock.findUnique({ where: { productId: product.id } })
    return ok(serialize(product as unknown as ProductRow, stock as unknown as StockMini | undefined))
  } catch (e) {
    return mapErr(e)
  }
}
