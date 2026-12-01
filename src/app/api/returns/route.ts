// GET  /api/returns — list returns. Supports ?startDate, ?endDate, ?invoiceNumber.
// POST /api/returns — create return. Body: { saleId, invoiceNumber, items, refundMethod, reason?, processedById, processedByName }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toDate, dateRange } from '@/lib/api'
import type { Prisma } from '@prisma/client'
import type { ReturnItem, PaymentMode } from '@/lib/types'

interface IncomingReturnItem {
  productId: string
  quantity: number
  price: number
  subtotal: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number
  sellingPricePerPiece?: number
}

function serialize(r: {
  id: string
  saleId: string
  invoiceNumber: string
  items: string
  totalRefund: number
  refundMethod: string
  processedById: string | null
  processedByName: string | null
  reason: string | null
  createdAt: Date
}) {
  let items: ReturnItem[] = []
  try {
    const parsed = JSON.parse(r.items)
    if (Array.isArray(parsed)) {
      // FIX: handle double-encoded items
      items = parsed.map((item: any) => {
        if (typeof item === 'string') {
          try { return JSON.parse(item) } catch { return null }
        }
        return item
      }).filter(Boolean) as ReturnItem[]
    } else {
      items = parsed as ReturnItem[]
    }
  } catch { items = [] }
  return {
    id: r.id,
    saleId: r.saleId,
    invoiceNumber: r.invoiceNumber,
    items,
    totalRefund: r.totalRefund,
    refundMethod: r.refundMethod as PaymentMode,
    processedById: r.processedById,
    processedByName: r.processedByName,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.POS_RETURNS)
    const { searchParams } = new URL(req.url)
    const invoiceNumber = searchParams.get('invoiceNumber') || undefined
    const search = searchParams.get('search') || undefined
    const refundMethod = searchParams.get('refundMethod') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)))

    const where: Record<string, unknown> = {}
    if (invoiceNumber) where.invoiceNumber = invoiceNumber
    if (refundMethod && refundMethod !== 'ALL') where.refundMethod = refundMethod
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search } },
      ]
    }
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const [returns, total] = await Promise.all([
      db.salesReturn.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.salesReturn.count({ where }),
    ])

    // ===== Enrich items with product names =====
    const allProductIds = new Set<string>()
    const parsedReturns: any[] = []

    for (const r of returns) {
      let items: any[] = []
      try {
        const parsed = JSON.parse(r.items)
        if (Array.isArray(parsed)) {
          items = parsed.map((item: any) => {
            if (typeof item === 'string') {
              try { return JSON.parse(item) } catch { return null }
            }
            return item
          }).filter(Boolean)
        }
      } catch { items = [] }

      for (const it of items) {
        if (it.productId) allProductIds.add(it.productId)
      }
      parsedReturns.push({ ret: r, items })
    }

    // Batch lookup product names
    const products = await db.product.findMany({
      where: { id: { in: Array.from(allProductIds) } },
      select: { id: true, name: true, sku: true },
    })
    const productMap = new Map(products.map(p => [p.id, p]))

    for (const pr of parsedReturns) {
      for (const it of pr.items) {
        if (!it.productName && it.productId) {
          const p = productMap.get(it.productId)
          if (p) {
            it.productName = p.name
            if (!it.sku) it.sku = p.sku
          } else {
            it.productName = `Product ${it.productId.slice(-6)}`
          }
        }
      }
    }

    // Serialize with enriched items
    const serialized = parsedReturns.map(pr => ({
      id: pr.ret.id,
      saleId: pr.ret.saleId,
      invoiceNumber: pr.ret.invoiceNumber,
      items: pr.items,
      totalRefund: pr.ret.totalRefund,
      refundMethod: pr.ret.refundMethod,
      processedById: pr.ret.processedById,
      processedByName: pr.ret.processedByName,
      reason: pr.ret.reason,
      createdAt: pr.ret.createdAt.toISOString(),
    }))

    // Compute stats from ALL matching records
    const allMatching = await db.salesReturn.findMany({
      where,
      select: { totalRefund: true, items: true, createdAt: true },
    })

    const totalRefunds = allMatching.reduce((a, r) => a + (r.totalRefund || 0), 0)
    const returnsCount = allMatching.length
    const avgRefund = returnsCount > 0 ? totalRefunds / returnsCount : 0

    let itemsReturned = 0
    const trendMap = new Map<string, number>()
    for (const r of allMatching) {
      try {
        const parsed = JSON.parse(r.items)
        if (Array.isArray(parsed)) {
          itemsReturned += parsed.length
        }
      } catch { }
      const day = new Date(r.createdAt).toISOString().slice(0, 10)
      trendMap.set(day, (trendMap.get(day) || 0) + (r.totalRefund || 0))
    }

    const trend = Array.from(trendMap.entries())
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => a.date.localeCompare(b.date))

    return ok({
      items: serialized,
      total,
      page,
      limit,
      stats: { totalRefunds, returnsCount, avgRefund, itemsReturned },
      trend,
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.POS_RETURNS)
    const body = await req.json().catch(() => ({}))

    const saleId = body.saleId as string | undefined
    const invoiceNumber = body.invoiceNumber as string | undefined
    if (!saleId || !invoiceNumber) return fail('saleId and invoiceNumber are required', 400)

    const items: IncomingReturnItem[] = Array.isArray(body.items) ? body.items : []
    if (items.length === 0) return fail('Return must include at least one item', 400)

    const refundMethod = body.refundMethod as string | undefined
    if (!refundMethod) return fail('refundMethod is required', 400)

    const reason = (body.reason as string | undefined)?.trim() || null
    const processedById = (body.processedById as string | undefined) || user.id
    const processedByName = (body.processedByName as string | undefined) || user.username

    // Pre-flight fetches: the original sale + product/stock rows touched
    const sale = await db.sale.findUnique({ where: { invoiceNumber } })
    if (!sale) return fail(`Sale ${invoiceNumber} not found`, 404)

    const originalItems: ReturnItem[] = (() => {
      try { return JSON.parse(sale.items) as ReturnItem[] } catch { return [] }
    })()
    if (originalItems.length === 0) return fail('Original sale has no items to return', 400)

    const productIds = Array.from(new Set(items.map((i) => i.productId).filter(Boolean))) as string[]
    const stocks = await db.stock.findMany({ where: { productId: { in: productIds } } })
    const stockMap = new Map(stocks.map((s) => [s.productId, s]))

    // Tally already-returned quantities
    const priorReturns = await db.salesReturn.findMany({
      where: { saleId: sale.id },
      select: { items: true },
    })
    const returnedQtyByProduct = new Map<string, number>()
    for (const pr of priorReturns) {
      try {
        const parsed = JSON.parse(pr.items) as ReturnItem[]
        for (const it of parsed) {
          returnedQtyByProduct.set(it.productId, (returnedQtyByProduct.get(it.productId) ?? 0) + it.quantity)
        }
      } catch { /* skip malformed */ }
    }

    // ================================================================
    // BIG-SALE RETURN FIX — same problem the checkout had: with a sale of
    // hundreds/thousands of lines the old loop issued 2 queries per line
    // (stock.update + ledgerEntry.create) inside a transaction that aborts
    // after 5 SECONDS by default (Prisma P2028). Ledger rows are now written
    // with ONE createMany, stock is updated once per distinct product, and
    // the transaction is allowed up to 120s. Validation rules unchanged.
    // ================================================================
    const result = await db.$transaction(async (tx) => {
      const returnItems: ReturnItem[] = []
      const ledgerRows: Prisma.LedgerEntryCreateManyInput[] = []
      // Quantities being returned THIS time, per product (stock is put back
      // once per distinct product after the loop).
      const requestedQtyByProduct = new Map<string, number>()
      let totalRefund = 0

      for (const raw of items) {
        const stock = stockMap.get(raw.productId)
        if (!stock) throw new Error(`No stock record for product ${raw.productId}`)

        // Validate: return qty + already-returned qty <= original qty
        const original = originalItems.find((o) => o.productId === raw.productId)
        if (!original) throw new Error(`Product ${raw.productId} not part of original sale ${invoiceNumber}`)

        const alreadyReturned = returnedQtyByProduct.get(raw.productId) ?? 0
        const returningQty = Math.trunc(toNumber(raw.quantity))
        if (returningQty <= 0) throw new Error(`Invalid return quantity for ${original.productName}`)

        if (alreadyReturned + returningQty > original.quantity) {
          throw new Error(
            `Cannot return ${returningQty} of ${original.productName} — already returned ${alreadyReturned}, original was ${original.quantity}`,
          )
        }

        const subtotal = toNumber(raw.subtotal)
        totalRefund += subtotal

        returnItems.push({
          productId: raw.productId,
          productName: stock.productName,
          sku: stock.sku,
          quantity: returningQty,
          price: toNumber(raw.price),
          subtotal,
          type: raw.type,
          packCount: raw.type === 'WHOLESALE' ? Math.trunc(toNumber(raw.packCount)) : undefined,
          sellingPricePerPiece: raw.type === 'WHOLESALE' ? toNumber(raw.sellingPricePerPiece) : undefined,
        })

        // Running per-product tally for this return; balanceAfter still walks
        // the running stock balance in cart order, like the old loop did.
        const totalReturning = (requestedQtyByProduct.get(stock.productId) ?? 0) + returningQty
        requestedQtyByProduct.set(stock.productId, totalReturning)

        ledgerRows.push({
          productId: stock.productId,
          productName: stock.productName,
          sku: stock.sku,
          type: 'RETURN',
          quantityIn: returningQty,
          quantityOut: 0,
          balanceAfter: stock.quantity + totalReturning,
          costPrice: stock.costPrice,
          sellingPrice: stock.sellingPrice,
          referenceType: 'return',
          referenceId: sale.id,
          referenceNumber: invoiceNumber,
          note: reason || undefined,
          recordedBy: user.id,
          recordedByName: user.username,
        })

        // Update running total so subsequent items on the same product validate correctly
        returnedQtyByProduct.set(stock.productId, alreadyReturned + returningQty)
      }

      // Create the SalesReturn record
      const salesReturn = await tx.salesReturn.create({
        data: {
          saleId: sale.id,
          invoiceNumber,
          items: JSON.stringify(returnItems),
          totalRefund,
          refundMethod,
          processedById,
          processedByName,
          reason,
        },
      })

      // Batch-write all ledger rows in ONE query
      if (ledgerRows.length > 0) {
        await tx.ledgerEntry.createMany({ data: ledgerRows })
      }

      // Stock back IN — once per distinct product
      for (const [productId, qty] of requestedQtyByProduct) {
        const stock = stockMap.get(productId)!
        const newQty = stock.quantity + qty
        await tx.stock.update({
          where: { productId },
          data: { quantity: newQty, stockBalance: newQty },
        })
      }

      // Customer side: if original sale had a customer, decrement their outstanding credit
      if (sale.customerId) {
        const customer = await tx.customer.findUnique({ where: { id: sale.customerId } })
        if (customer) {
          // Refund reduces their credit balance (they get money back on credit).
          const newBalance = Math.max(0, customer.currentBalance - totalRefund)
          await tx.customer.update({
            where: { id: customer.id },
            data: { currentBalance: newBalance },
          })
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              customerName: customer.name,
              type: 'RETURN',
              description: `Return for ${invoiceNumber}`,
              reference: invoiceNumber,
              referenceId: salesReturn.id,
              debit: 0,
              credit: totalRefund,
              balanceAfter: newBalance,
              recordedById: user.id,
              recordedByName: user.username,
            },
          })
        }
      }

      // Update sale status: FULLY_REFUNDED if everything returned, else PARTIALLY_RETURNED
      const totalReturned = Array.from(returnedQtyByProduct.entries()).reduce(
        (acc, [productId, qty]) => {
          const original = originalItems.find((o) => o.productId === productId)
          return original ? acc + qty / original.quantity : acc
        },
        0,
      )
      const fullyReturned = originalItems.every((o) => (returnedQtyByProduct.get(o.productId) ?? 0) >= o.quantity)
      const newStatus = fullyReturned ? 'FULLY_REFUNDED' : 'PARTIALLY_RETURNED'
      await tx.sale.update({ where: { id: sale.id }, data: { status: newStatus } })

      void totalReturned
      return { salesReturn, totalRefund, status: newStatus }
    }, { timeout: 120_000, maxWait: 15_000 })

    return created(serialize(result.salesReturn))
  } catch (e) {
    return mapErr(e)
  }
}
