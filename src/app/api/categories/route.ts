// GET    /api/categories — list all categories (with product counts + sales data for charts)
// POST   /api/categories — create a category
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, created, mapErr } from '@/lib/api'

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_VIEW)
    const categories = await db.category.findMany({
      orderBy: { name: 'asc' },
    })

    // Count products per category
    const counts = await db.product.groupBy({
      by: ['categoryId'],
      _count: { _all: true },
    })
    const countMap = new Map(counts.map(c => [c.categoryId ?? '', c._count._all]))

    // ===== Sales revenue per category (last 30 days) =====
    const thirtyAgo = new Date()
    thirtyAgo.setDate(thirtyAgo.getDate() - 30)

    // Get all products with their categoryId
    const allProducts = await db.product.findMany({
      select: { id: true, categoryId: true, name: true },
    })
    const productIdToCategory = new Map(allProducts.map(p => [p.id, p.categoryId || 'uncategorised']))

    // Get recent sales items
    const recentSales = await db.sale.findMany({
      where: {
        createdAt: { gte: thirtyAgo },
        status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'completed', 'Completed'] },
      },
      select: { items: true, status: true },
    })

    // Aggregate sales by category
    const salesByCategory = new Map<string, number>()
    for (const s of recentSales) {
      try {
        const parsed = JSON.parse(s.items)
        if (!Array.isArray(parsed)) continue
        for (const item of parsed) {
          let it = item
          if (typeof item === 'string') {
            try { it = JSON.parse(item) } catch { continue }
          }
          if (!it.productId) continue
          const cat = productIdToCategory.get(it.productId) || 'uncategorised'
          const subtotal = it.subtotal || (it.price * it.quantity) || 0
          salesByCategory.set(cat, (salesByCategory.get(cat) || 0) + subtotal)
        }
      } catch {}
    }

    // Build response with chart data
    const data = categories.map(c => ({
      id: c.id,
      name: c.name,
      description: c.description,
      productCount: countMap.get(c.id) ?? 0,
      salesRevenue: salesByCategory.get(c.id) ?? 0,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }))

    // Chart data: sales by category (for line chart)
    const salesChart = data
      .map(c => ({ name: c.name, revenue: c.salesRevenue }))
      .sort((a, b) => b.revenue - a.revenue)

    // Chart data: product count by category (for bar chart)
    const productsChart = data
      .map(c => ({ name: c.name, count: c.productCount }))
      .sort((a, b) => b.count - a.count)

    return ok({ categories: data, salesChart, productsChart })
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.CATEGORIES_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    const description = (body.description as string | undefined)?.trim() || null
    if (!name) return fail('Category name is required', 400)

    const category = await db.category.create({
      data: { name, description },
    })
    return created({
      id: category.id,
      name: category.name,
      description: category.description,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    })
  } catch (e) {
    return mapErr(e)
  }
}