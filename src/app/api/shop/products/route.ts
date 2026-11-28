// GET /api/shop/products — public storefront product listing
// Supports: ?categoryId=ID  ?search=QUERY  ?page=1  ?limit=24
//
// Returns only ACTIVE products. Does NOT require authentication (public shop).
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ok, mapErr } from '@/lib/api'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const categoryId = searchParams.get('categoryId') || undefined
    const search = searchParams.get('search')?.trim() || undefined
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '24', 10) || 24))

    // Build where clause — only active products
    const filters: Record<string, unknown>[] = [{ isActive: true }]
    if (categoryId && categoryId !== 'all') {
      filters.push({ categoryId })
    }
    if (search) {
      filters.push({
        OR: [
          { name: { contains: search } },
          { sku: { contains: search } },
          { barcode: { contains: search } },
        ],
      })
    }

    const where = { AND: filters }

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

    // Fetch stock for the products on this page
    const productIds = products.map((p) => p.id)
    const stockRows = productIds.length > 0
      ? await db.stock.findMany({
          where: { productId: { in: productIds } },
          select: { productId: true, quantity: true, stockBalance: true },
        })
      : []
    const stockMap = new Map(stockRows.map((s) => [s.productId, s]))

    // Fetch categories for the products
    const categoryIds = [...new Set(products.map((p) => p.categoryId).filter(Boolean))] as string[]
    const categories = categoryIds.length > 0
      ? await db.category.findMany({
          where: { id: { in: categoryIds } },
          select: { id: true, name: true },
        })
      : []
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]))

    const items = products.map((p) => {
      const stock = stockMap.get(p.id)
      const qty = stock?.quantity ?? 0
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
    })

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