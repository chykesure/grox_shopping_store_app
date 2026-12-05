// GET /api/shop/products — public storefront product listing
// Supports: ?categoryId=ID  ?search=QUERY  ?page=1  ?limit=24
//
// Returns only ACTIVE products. Does NOT require authentication (public shop).
//
// PERF + CORRECTNESS: search now matches the way shoppers type —
// case-insensitive, per-word, in ANY order — identically on SQLite (local
// desktop) and PostgreSQL/Supabase. The previous version used Prisma
// `contains`, which is CASE-SENSITIVE on Postgres (so "milk" failed to find
// "Peak Milk" on the web shop) and ran TWO full-table scans per request
// (findMany + count) before paginating. Now: one slim candidate fetch (five
// columns only), match in JS, then hydrate just the 24 products on this page
// with their stock + category names.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ok, mapErr } from '@/lib/api'

// Every word typed must appear somewhere in name / SKU / barcode / category.
function searchTokens(search: string | undefined): string[] {
  return (search || '').toLowerCase().split(/\s+/).filter(Boolean)
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const categoryId = searchParams.get('categoryId') || undefined
    const search = searchParams.get('search')?.trim() || undefined
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '24', 10) || 24))
    const tokens = searchTokens(search)

    const filters: Record<string, unknown>[] = [{ isActive: true }]
    if (categoryId && categoryId !== 'all') {
      filters.push({ categoryId })
    }
    const where = { AND: filters }

    if (tokens.length === 0) {
      // ---- No search text: straight SQL pagination (fast path) ----
      const [products, total] = await Promise.all([
        db.product.findMany({
          where,
          orderBy: { name: 'asc' },
          skip: (page - 1) * limit,
          take: limit,
          select: {
            id: true,
            name: true,
            sku: true,
            barcode: true,
            categoryId: true,
            costPrice: true,
            sellingPrice: true,
            wholesalePrice: true,
            wholesalePackSize: true,
            image: true,
            description: true,
            minQty: true,
            isActive: true,
          },
        }),
        db.product.count({ where }),
      ])

      const productIds = products.map((p) => p.id)
      const [stockRows, categories] = await Promise.all([
        productIds.length > 0
          ? db.stock.findMany({
              where: { productId: { in: productIds } },
              select: { productId: true, quantity: true, stockBalance: true },
            })
          : Promise.resolve([] as { productId: string; quantity: number; stockBalance: number }[]),
        fetchCategoryNames(products.map((p) => p.categoryId)),
      ])
      const stockMap = new Map(stockRows.map((s) => [s.productId, s]))
      const categoryMap = new Map(categories.map((c) => [c.id, c.name]))

      const items = products.map((p) => buildItem(p, stockMap.get(p.id)?.quantity ?? 0, categoryMap))

      return ok({
        items,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      })
    }

    // ---- Search path: slim candidates + JS token match ----
    // Fetch only the columns needed to match (name/sku/barcode/category) —
    // a fraction of the full catalogue payload from a remote DB — then
    // hydrate ONLY the products on this page.
    const candidates = await db.product.findMany({
      where,
      orderBy: { name: 'asc' },
      select: { id: true, name: true, sku: true, barcode: true, categoryId: true },
    })

    const catNamesRows = candidates.some((p) => p.categoryId)
      ? await db.category.findMany({ select: { id: true, name: true } })
      : []
    const catNames = new Map(catNamesRows.map((c) => [c.id, c.name]))

    const matchedIds: string[] = []
    for (const p of candidates) {
      const hay = `${p.name} ${p.sku} ${p.barcode ?? ''} ${p.categoryId ? catNames.get(p.categoryId) || '' : ''}`.toLowerCase()
      if (tokens.every((t) => hay.includes(t))) matchedIds.push(p.id)
    }
    const total = matchedIds.length
    const pageIds = matchedIds.slice((page - 1) * limit, page * limit)

    const [products, stockRows, categories] = pageIds.length > 0
      ? await Promise.all([
          db.product.findMany({
            where: { AND: [...filters, { id: { in: pageIds } }] },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              sku: true,
              barcode: true,
              categoryId: true,
              costPrice: true,
              sellingPrice: true,
              wholesalePrice: true,
              wholesalePackSize: true,
              image: true,
              description: true,
              minQty: true,
              isActive: true,
            },
          }),
          db.stock.findMany({
            where: { productId: { in: pageIds } },
            select: { productId: true, quantity: true, stockBalance: true },
          }),
          fetchCategoryNames(pageIds),
        ])
      : [[], [], []] as [
          { id: string; name: string; sku: string; barcode: string | null; categoryId: string | null; costPrice: number; sellingPrice: number; wholesalePrice: number; wholesalePackSize: number; image: string | null; description: string | null; minQty: number; isActive: boolean }[],
          { productId: string; quantity: number; stockBalance: number }[],
          { id: string; name: string }[],
        ]
    const stockMap = new Map(stockRows.map((s) => [s.productId, s]))
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]))

    const items = products.map((p) => buildItem(p, stockMap.get(p.id)?.quantity ?? 0, categoryMap))

    return ok({
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    })
  } catch (e) {
    return mapErr(e)
  }
}

async function fetchCategoryNames(ids: (string | null | undefined)[]) {
  const clean = [...new Set(ids.filter(Boolean))] as string[]
  if (clean.length === 0) return []
  return db.category.findMany({ where: { id: { in: clean } }, select: { id: true, name: true } })
}

function buildItem(
  p: {
    id: string
    name: string
    sku: string
    barcode: string | null
    categoryId: string | null
    costPrice: number
    sellingPrice: number
    wholesalePrice: number
    wholesalePackSize: number
    image: string | null
    description: string | null
    minQty: number
    isActive: boolean
  },
  qty: number,
  categoryMap: Map<string, string>,
) {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    categoryId: p.categoryId,
    categoryName: p.categoryId ? (categoryMap.get(p.categoryId) || null) : null,
    costPrice: p.costPrice,
    sellingPrice: p.sellingPrice,
    wholesalePrice: p.wholesalePrice,
    wholesalePackSize: p.wholesalePackSize,
    image: p.image,
    description: p.description,
    minQty: p.minQty,
    inStock: qty > 0,
    stockQuantity: qty,
  }
}
