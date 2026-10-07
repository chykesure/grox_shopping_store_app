// GET /api/stock/movements — list LedgerEntry records with pagination + filters
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange } from '@/lib/api'

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.INVENTORY_LEDGER_VIEW)
    const { searchParams } = new URL(req.url)
    const productId = searchParams.get('productId') || undefined
    const supplierId = searchParams.get('supplierId') || undefined
    const type = searchParams.get('type') || undefined
    const search = searchParams.get('search') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)))

    const where: Record<string, unknown> = {}
    if (productId) where.productId = productId
    if (supplierId) where.supplierId = supplierId
    // Case-insensitive type filter
    if (type && type !== 'ALL') {
      // Handle all variations: STOCK_IN, stock_in, stock-in, Stock-In
      const variants = new Set([
        type,
        type.toUpperCase(),
        type.toLowerCase(),
        type.toUpperCase().replace(/_/g, '-'),
        type.toLowerCase().replace(/_/g, '-'),
        type.toUpperCase().replace(/-/g, '_'),
        type.toLowerCase().replace(/-/g, '_'),
      ])
      where.OR = Array.from(variants).map(v => ({ type: v }))
    }
    if (search) {
      where.productName = { contains: search }
    }
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const [entries, total] = await Promise.all([
      db.ledgerEntry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.ledgerEntry.count({ where }),
    ])

    // Compute stats from ALL matching records
    const allMatching = await db.ledgerEntry.findMany({
      where,
      select: { quantityIn: true, quantityOut: true, type: true },
    })

    const totalIn = allMatching.reduce((a, e) => a + (e.quantityIn || 0), 0)
    const totalOut = allMatching.reduce((a, e) => a + (e.quantityOut || 0), 0)
    const stockInCount = allMatching.filter(e => {
      const t = (e.type || '').toUpperCase()
      return t === 'STOCK_IN' || t === 'RETURN'
    }).length
    const saleCount = allMatching.filter(e => {
      const t = (e.type || '').toUpperCase()
      return t === 'SALE' || t === 'STOCK_OUT'
    }).length

    return ok({
      items: entries.map(e => ({
        id: e.id,
        productId: e.productId,
        productName: e.productName,
        sku: e.sku,
        supplierId: e.supplierId,
        type: e.type,
        quantityIn: e.quantityIn,
        quantityOut: e.quantityOut,
        balanceAfter: e.balanceAfter,
        costPrice: e.costPrice,
        sellingPrice: e.sellingPrice,
        referenceType: e.referenceType,
        referenceId: e.referenceId,
        referenceNumber: e.referenceNumber,
        note: e.note,
        recordedBy: e.recordedBy,
        recordedByName: e.recordedByName,
        createdAt: e.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
      stats: {
        totalIn,
        totalOut,
        netBalance: totalIn - totalOut,
        entries: total,
        stockInCount,
        saleCount,
      },
    })
  } catch (e) {
    return mapErr(e)
  }
}