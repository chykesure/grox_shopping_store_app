// GET  /api/sales — list sales. Supports ?startDate, ?endDate, ?cashierId, ?paymentMode, ?status, ?page, ?limit, ?search.
// POST /api/sales — create sale. The critical transactional flow.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toInt, toDate, dateRange } from '@/lib/api'
import type { SaleItem, PaymentMode, SaleStatus } from '@/lib/types'

interface IncomingItem {
  productId: string
  quantity: number
  price: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number
  sellingPricePerPiece?: number
}

// Used by POST to serialize the just-created sale. Computes cost/profit
// from the productMap that POST already built (has costPrice on each product).
function serialize(
  s: {
    id: string
    invoiceNumber: string
    items: string
    subtotal: number
    discount: number
    total: number
    paymentMode: string
    customerId: string | null
    customerName: string | null
    cashierId: string | null
    cashierName: string | null
    status: string
    note: string | null
    createdAt: Date
    updatedAt: Date
  },
  productMap?: Map<string, { costPrice: number }>,
) {
  let items: SaleItem[] = []
  try {
    const parsed = JSON.parse(s.items)
    if (Array.isArray(parsed)) {
      // Handle double-encoded items (each element might be a JSON string)
      items = parsed.map((item: any) => {
        if (typeof item === 'string') {
          try { return JSON.parse(item) } catch { return null }
        }
        return item
      }).filter(Boolean) as SaleItem[]
    } else {
      items = parsed as SaleItem[]
    }
  } catch { items = [] }

  // Compute cost (COGS) = sum of quantity × costPrice for each item
  let cost = 0
  if (productMap) {
    for (const it of items) {
      const p = productMap.get(it.productId)
      if (p) cost += (it.quantity || 0) * (p.costPrice || 0)
    }
  }
  const profit = s.total - cost

  return {
    id: s.id,
    invoiceNumber: s.invoiceNumber,
    items,
    subtotal: s.subtotal,
    discount: s.discount,
    total: s.total,
    cost,
    profit,
    paymentMode: s.paymentMode as PaymentMode,
    customerId: s.customerId,
    customerName: s.customerName,
    cashierId: s.cashierId,
    cashierName: s.cashierName,
    status: s.status as SaleStatus,
    note: s.note,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_SALES)
    const { searchParams } = new URL(req.url)
    const cashierId = searchParams.get('cashierId') || undefined
    const paymentMode = searchParams.get('paymentMode') || undefined
    const status = searchParams.get('status') || undefined
    const search = searchParams.get('search') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))
    const page = Math.max(1, toInt(searchParams.get('page'), 1))
    const limit = Math.min(100, Math.max(1, toInt(searchParams.get('limit'), 20)))

    const where: Record<string, unknown> = {}
    if (cashierId) where.cashierId = cashierId
    if (paymentMode) where.paymentMode = paymentMode
    if (status) where.status = status
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search } },
        { customerName: { contains: search } },
        { cashierName: { contains: search } },
      ]
    }

    const [sales, total] = await Promise.all([
      db.sale.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.sale.count({ where }),
    ])

    // ===== Enrich items with product names + compute cost/profit per sale =====
    const allProductIds = new Set<string>()
    const parsedSales: any[] = []

    for (const s of sales) {
      let items: any[] = []
      try {
        const parsed = JSON.parse(s.items)
        if (Array.isArray(parsed)) {
          items = parsed.map((item: any) => {
            if (typeof item === 'string') {
              try { return JSON.parse(item) } catch { return null }
            }
            return item
          }).filter(Boolean)
        } else {
          items = parsed
        }
      } catch { items = [] }

      for (const it of items) {
        if (it.productId) allProductIds.add(it.productId)
      }

      parsedSales.push({ sale: s, items })
    }

    // Batch lookup: get all products with costPrice in ONE query
    const products = await db.product.findMany({
      where: { id: { in: Array.from(allProductIds) } },
      select: { id: true, name: true, sku: true, costPrice: true },
    })
    const productMap = new Map(products.map(p => [p.id, p]))

    // Fill in missing productName/sku AND compute cost per sale
    for (const ps of parsedSales) {
      let saleCost = 0
      for (const it of ps.items) {
        if (!it.productName && it.productId) {
          const p = productMap.get(it.productId)
          if (p) {
            it.productName = p.name
            if (!it.sku) it.sku = p.sku
          } else {
            it.productName = `Product ${String(it.productId).slice(-6)}`
          }
        }
        // Accumulate cost = quantity × costPrice
        const p = productMap.get(it.productId)
        if (p) saleCost += (it.quantity || 0) * (p.costPrice || 0)
      }
      ps.cost = saleCost
      ps.profit = (ps.sale.total || 0) - saleCost
    }

    // Serialize with enriched items + cost/profit
    const serialized = parsedSales.map(ps => ({
      id: ps.sale.id,
      invoiceNumber: ps.sale.invoiceNumber,
      items: ps.items,
      subtotal: ps.sale.subtotal,
      discount: ps.sale.discount,
      total: ps.sale.total,
      cost: ps.cost,
      profit: ps.profit,
      paymentMode: ps.sale.paymentMode as PaymentMode,
      customerId: ps.sale.customerId,
      customerName: ps.sale.customerName,
      cashierId: ps.sale.cashierId,
      cashierName: ps.sale.cashierName,
      status: ps.sale.status as SaleStatus,
      note: ps.sale.note,
      createdAt: ps.sale.createdAt.toISOString(),
      updatedAt: ps.sale.updatedAt.toISOString(),
    }))

    // Compute stats from ALL matching records (not just the current page)
    const allMatching = await db.sale.findMany({
      where,
      select: { total: true, status: true, items: true },
    })

    const completedSales = allMatching.filter(s => {
      const st = (s.status || '').toUpperCase()
      return st === 'COMPLETED' || st === 'PARTIALLY_RETURNED' || st === 'COMPLETED' || st === 'completed'
    })

    const totalSalesAmount = completedSales.reduce((a, s) => a + (s.total || 0), 0)
    const totalTransactions = allMatching.length
    const avgOrder = totalTransactions > 0 ? totalSalesAmount / totalTransactions : 0

    // Compute totalCost and totalProfit from ALL matching sales
    let totalCost = 0
    let totalItemsSold = 0
    for (const s of completedSales) {
      try {
        const parsed = JSON.parse(s.items)
        if (Array.isArray(parsed)) {
          totalItemsSold += parsed.length
          for (const it of parsed) {
            const item = typeof it === 'string' ? JSON.parse(it) : it
            const p = productMap.get(item.productId)
            if (p) totalCost += (item.quantity || 0) * (p.costPrice || 0)
          }
        }
      } catch { }
    }
    const totalProfit = totalSalesAmount - totalCost

    return ok({
      items: serialized,
      total,
      page,
      limit,
      stats: {
        totalSales: totalSalesAmount,
        totalTransactions,
        avgOrder,
        totalItemsSold,
        totalCost,
        totalProfit,
      },
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.POS_CHECKOUT)
    const body = await req.json().catch(() => ({}))
    const items: IncomingItem[] = Array.isArray(body.items) ? body.items : []
    if (items.length === 0) return fail('Sale must include at least one item', 400)

    const paymentMode = body.paymentMode as PaymentMode | undefined
    const validModes = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'POS', 'CREDIT', 'CARD', 'STORE_CREDIT']
    if (!paymentMode || !validModes.includes(paymentMode)) {
      return fail('Invalid or missing paymentMode', 400)
    }

    const customerId = (body.customerId as string | undefined) || null
    const cashierId = (body.cashierId as string | undefined) || user.id
    const cashierName = (body.cashierName as string | undefined) || user.username
    const note = (body.note as string | undefined)?.trim() || null

    // Pre-flight: gather productIds and fetch products + stock
    const productIds = Array.from(new Set(items.map((i) => i.productId).filter(Boolean))) as string[]
    if (productIds.length === 0) return fail('No valid items in sale', 400)

    const products = await db.product.findMany({ where: { id: { in: productIds } } })
    const productMap = new Map(products.map((p) => [p.id, p]))
    const stocks = await db.stock.findMany({ where: { productId: { in: productIds } } })
    const stockMap = new Map(stocks.map((s) => [s.productId, s]))

    // Match /api/sales: discount comes from admin Settings, applied server-side
    const company = await db.company.findUnique({ where: { id: 'company-singleton' } })
    const discountRate = company?.discountEnabled === true
      ? Math.max(0, Math.min(100, company?.discountRate ?? 0))
      : 0

    const result = await db.$transaction(async (tx) => {
      // 1. Atomic invoice number
      const counter = await tx.counter.upsert({
        where: { key: 'invoiceNumber' },
        update: { seq: { increment: 1 } },
        create: { key: 'invoiceNumber', seq: 1001 },
      })
      const invoiceNumber = `INV-${counter.seq.toString().padStart(5, '0')}`

      // 2. Validate each item and compute subtotals
      const saleItems: SaleItem[] = []
      for (const raw of items) {
        const product = productMap.get(raw.productId)
        const stock = stockMap.get(raw.productId)
        if (!product) throw new Error(`Product not found for id ${raw.productId}`)
        if (!stock) throw new Error(`No stock record for product ${product.name}`)

        const qtyFromInventory = raw.type === 'WHOLESALE'
          ? toInt(raw.packCount) * (product.wholesalePackSize || 1)
          : toInt(raw.quantity)

        if (qtyFromInventory <= 0) {
          throw new Error(`Invalid quantity for product ${product.name}`)
        }
        if (stock.quantity < qtyFromInventory) {
          throw new Error(`Insufficient stock for ${product.name} (available: ${stock.quantity}, requested: ${qtyFromInventory})`)
        }

        let subtotal: number
        if (raw.type === 'WHOLESALE') {
          subtotal = toInt(raw.packCount) * (product.wholesalePackSize || 1) * stock.wholesalePrice
        } else {
          subtotal = toInt(raw.quantity) * toNumber(raw.price)
        }

        saleItems.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity: qtyFromInventory,
          price: toNumber(raw.price),
          subtotal,
          type: raw.type,
          packCount: raw.type === 'WHOLESALE' ? toInt(raw.packCount) : undefined,
          sellingPricePerPiece: raw.type === 'WHOLESALE' ? toNumber(raw.sellingPricePerPiece) : undefined,
        })
      }

      const subtotal = saleItems.reduce((acc, i) => acc + i.subtotal, 0)
      // Server-computed discount (rounded) — ignore client-sent value
      const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
      const discount = round2((subtotal * discountRate) / 100)
      const total = Math.max(0, round2(subtotal - discount))

      // 3. Create the sale record (items as JSON string)
      const sale = await tx.sale.create({
        data: {
          invoiceNumber,
          items: JSON.stringify(saleItems),
          subtotal,
          discount,
          total,
          paymentMode,
          customerId,
          customerName: null,
          cashierId,
          cashierName,
          status: 'COMPLETED',
          note,
        },
      })

      // 4. Decrement stock + append LedgerEntry per item
      for (const item of saleItems) {
        const stock = stockMap.get(item.productId)!
        const newQty = stock.quantity - item.quantity
        await tx.stock.update({
          where: { productId: item.productId },
          data: {
            quantity: newQty,
            stockBalance: newQty,
          },
        })
        stockMap.set(item.productId, { ...stock, quantity: newQty })

        await tx.ledgerEntry.create({
          data: {
            productId: item.productId,
            productName: item.productName,
            sku: item.sku,
            type: 'SALE',
            quantityIn: 0,
            quantityOut: item.quantity,
            balanceAfter: newQty,
            costPrice: stock.costPrice,
            sellingPrice: stock.sellingPrice,
            referenceType: 'sale',
            referenceId: sale.id,
            referenceNumber: invoiceNumber,
            note: note || undefined,
            recordedBy: user.id,
            recordedByName: user.username,
          },
        })
      }

      // 5. Customer handling
      let customerName: string | null = null
      if (customerId) {
        const customer = await tx.customer.findUnique({ where: { id: customerId } })
        if (!customer) throw new Error(`Customer not found for id ${customerId}`)
        customerName = customer.name

        if (paymentMode === 'CREDIT') {
          const newBalance = customer.currentBalance + total
          await tx.customer.update({
            where: { id: customer.id },
            data: {
              currentBalance: newBalance,
              loyaltyPoints: { increment: Math.floor(total / 500) },
            },
          })
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              customerName: customer.name,
              type: 'SALE',
              description: `Sale ${invoiceNumber}`,
              reference: invoiceNumber,
              referenceId: sale.id,
              debit: total,
              credit: 0,
              balanceAfter: newBalance,
              recordedById: user.id,
              recordedByName: user.username,
            },
          })
        } else {
          await tx.customer.update({
            where: { id: customer.id },
            data: { loyaltyPoints: { increment: Math.floor(total / 500) } },
          })
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              customerName: customer.name,
              type: 'PAYMENT',
              description: `Sale ${invoiceNumber} paid via ${paymentMode}`,
              reference: invoiceNumber,
              referenceId: sale.id,
              debit: 0,
              credit: total,
              balanceAfter: customer.currentBalance,
              recordedById: user.id,
              recordedByName: user.username,
            },
          })
        }

        await tx.sale.update({ where: { id: sale.id }, data: { customerName } })
      }

      return { sale: { ...sale, customerName } }
    })

    // Pass productMap so serialize() can compute cost/profit for the POST response
    return created(serialize({ ...result.sale, items: result.sale.items } as unknown as Parameters<typeof serialize>[0], productMap))
  } catch (e) {
    return mapErr(e)
  }
}