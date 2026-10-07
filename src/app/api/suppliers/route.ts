// GET  /api/suppliers — list + chart data (supply value per supplier, product count per supplier)
// POST /api/suppliers — create
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber } from '@/lib/api'

function serialize(s: any) {
  return {
    id: s.id, name: s.name, email: s.email, phone: s.phone, address: s.address,
    openingBalance: s.openingBalance, currentBalance: s.currentBalance,
    isActive: s.isActive, createdAt: s.createdAt.toISOString(), updatedAt: s.updatedAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.SUPPLIERS_VIEW)
    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''
    const where: any = {}
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
      ]
    }
    const suppliers = await db.supplier.findMany({ where: where.OR ? where : undefined, orderBy: { name: 'asc' } })
    const serialized = suppliers.map(serialize)

    // ===== Chart data: supply value per supplier =====
    // Get stock-in entries grouped by supplier
    const stockInEntries = await db.ledgerEntry.findMany({
      where: { supplierId: { not: null }, type: { in: ['STOCK_IN', 'stock_in', 'stock-in'] } },
      select: { supplierId: true, quantityIn: true, costPrice: true },
    })
    const supplyValueMap = new Map<string, number>()
    for (const e of stockInEntries) {
      if (!e.supplierId) continue
      const value = (e.quantityIn || 0) * (e.costPrice || 0)
      supplyValueMap.set(e.supplierId, (supplyValueMap.get(e.supplierId) || 0) + value)
    }

    // ===== Chart data: product count per supplier =====
    const stockBySupplier = await db.stock.groupBy({
      by: ['supplierId'],
      _count: { productId: true },
    })
    const productCountMap = new Map<string, number>()
    for (const s of stockBySupplier) {
      if (s.supplierId) productCountMap.set(s.supplierId, s._count.productId)
    }

    // Build chart arrays
    const supplyChart = serialized
      .map(s => ({ name: s.name, value: supplyValueMap.get(s.id) || 0 }))
      .filter(s => s.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)

    const productsChart = serialized
      .map(s => ({ name: s.name, count: productCountMap.get(s.id) || 0 }))
      .filter(s => s.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)

    // Stats
    const totalBalance = suppliers.reduce((a, s) => a + s.currentBalance, 0)
    const topSupplier = supplyChart[0]?.name || '—'

    return ok({ suppliers: serialized, supplyChart, productsChart, stats: { totalBalance, topSupplier, count: suppliers.length } })
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.SUPPLIERS_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    if (!name) return fail('Supplier name is required', 400)
    const email = (body.email as string | undefined)?.trim() || null
    const phone = (body.phone as string | undefined)?.trim() || null
    const address = (body.address as string | undefined)?.trim() || null
    const openingBalance = toNumber(body.openingBalance)

    const supplier = await db.$transaction(async (tx) => {
      const s = await tx.supplier.create({ data: { name, email, phone, address, openingBalance, currentBalance: openingBalance } })
      if (openingBalance > 0) {
        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: s.id, supplierName: s.name, type: 'OPENING',
            description: 'Opening balance', debit: openingBalance, credit: 0,
            balanceAfter: openingBalance, recordedById: user.id, recordedByName: user.username,
          },
        })
      }
      return s
    })
    return created(serialize(supplier))
  } catch (e) {
    return mapErr(e)
  }
}