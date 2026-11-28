// GET /api/dev — Dev Dashboard system stats (requires DEV password)
// Returns database stats, user list, recent activity, system health
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ok, fail, mapErr } from '@/lib/api'

const DEV_PASSWORD = '1003'

export async function GET(req: NextRequest) {
  try {
    const auth = req.headers.get('x-dev-auth') || ''
    if (auth !== DEV_PASSWORD) {
      return fail('Unauthorized', 401)
    }

    // Gather stats from all major tables in parallel
    // Use try/catch for optional tables (HR, Assets, etc.) that may not
    // exist in all schema versions
    const safeCount = async (model: string): Promise<number> => {
      try {
        const result = await (db as unknown as Record<string, { count?: () => Promise<number> }>)[model]?.count?.()
        return typeof result === 'number' ? result : 0
      } catch { return 0 }
    }

    const [
      users, categories, products, stocks, sales, salesReturns,
      ledgerEntries, customers, suppliers, purchases, counters, company,
      accounts, employees, assets, stockMovements,
    ] = await Promise.all([
      db.user.findMany({ select: { id: true, username: true, email: true, role: true, status: true, lastLogin: true, forcePasswordChange: true, createdAt: true }, take: 50 }),
      db.category.count(),
      db.product.count(),
      db.stock.count(),
      db.sale.count(),
      db.salesReturn.count(),
      db.ledgerEntry.count(),
      db.customer.count(),
      db.supplier.count(),
      safeCount('purchase'),
      db.counter.count(),
      db.company.count(),
      safeCount('account'),
      safeCount('employee'),
      safeCount('asset'),
      safeCount('stockMovement'),
    ])

    // Sales stats
    const salesAgg = await db.sale.aggregate({
      _sum: { total: true },
      _count: { _all: true },
    })

    // Stock value
    const stockRows = await db.stock.findMany({ select: { quantity: true, costPrice: true, sellingPrice: true } })
    const stockValueCost = stockRows.reduce((a, s) => a + s.quantity * s.costPrice, 0)
    const stockValueRetail = stockRows.reduce((a, s) => a + s.quantity * s.sellingPrice, 0)

    // Low stock count
    const productsWithMin = await db.product.findMany({ select: { id: true, minQty: true } })
    const productMinMap = new Map(productsWithMin.map((p) => [p.id, p.minQty]))
    const stockWithProduct = await db.stock.findMany({ select: { productId: true, quantity: true } })
    let lowStockCount = 0
    for (const s of stockWithProduct) {
      const min = productMinMap.get(s.productId) ?? 0
      if (s.quantity <= min) lowStockCount++
    }

    // Recent sales (last 5)
    const recentSales = await db.sale.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, invoiceNumber: true, total: true, paymentMode: true, status: true, createdAt: true },
    })

    // Payment mode breakdown
    const paymentBreakdown = await db.sale.groupBy({
      by: ['paymentMode'],
      _count: { _all: true },
      _sum: { total: true },
    })

    return ok({
      database: {
        users: Array.isArray(users) ? users.length : users,
        categories,
        products,
        stocks,
        sales,
        salesReturns,
        ledgerEntries,
        customers,
        suppliers,
        purchases,
        counters,
        company,
        accounts,
        employees,
        assets,
        stockMovements,
      },
      users: Array.isArray(users) ? users : [],
      sales: {
        total: salesAgg._count._all,
        totalRevenue: salesAgg._sum.total || 0,
      },
      stock: {
        totalItems: stockRows.length,
        valueAtCost: stockValueCost,
        valueAtRetail: stockValueRetail,
        lowStockCount,
      },
      recentSales: recentSales.map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        total: s.total,
        paymentMode: s.paymentMode,
        status: s.status,
        createdAt: s.createdAt.toISOString(),
      })),
      paymentBreakdown: paymentBreakdown.map((p) => ({
        mode: p.paymentMode,
        count: p._count._all,
        total: p._sum.total || 0,
      })),
      system: {
        timestamp: new Date().toISOString(),
        databaseUrl: process.env.DATABASE_URL ? 'Connected' : 'Not set',
        authSecret: process.env.AUTH_SECRET ? 'Set' : 'Not set',
        nodeEnv: process.env.NODE_ENV || 'unknown',
      },
    })
  } catch (e) {
    return mapErr(e)
  }
}