// GET  /api/sales — list sales. Supports ?startDate, ?endDate, ?cashierId, ?cashierName,
//      ?paymentMode, ?status, ?page, ?limit — plus three lightweight modes used by the
//      Reports module:
//        ?summaryOnly=1       -> SQL aggregate only: { totalSales, totalTransactions }
//        ?cashierBreakdown=1  -> per-cashier totals for the filter (SQL groupBy)
//        ?rowsOnly=1          -> ALL matching sales WITHOUT items parsing/enrichment
//                                (Reports table shows every sale in the range; the
//                                detail drawer fetches items on click instead)
// POST /api/sales — create sale. The critical transactional flow.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission, userHasPermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toInt, toDate, dateRange, startOfToday, endOfToday } from '@/lib/api'
import type { Prisma } from '@prisma/client'
import type { SaleItem, PaymentMode, SaleStatus } from '@/lib/types'
import * as fs from 'fs'
import * as path from 'path'

/** Round to 2 decimal places (money-safe) — avoids Float drift like 16.66666666 */
function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

interface IncomingItem {
  productId: string
  quantity: number
  price: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number
  sellingPricePerPiece?: number
}

function serialize(s: {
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
}) {
  let items: SaleItem[] = []
  try {
    const parsed = JSON.parse(s.items)
    if (Array.isArray(parsed)) {
      // FIX: handle double-encoded items (each element might be a JSON string)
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
  return {
    id: s.id,
    invoiceNumber: s.invoiceNumber,
    items,
    subtotal: s.subtotal,
    discount: s.discount,
    total: s.total,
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

// Light row for the Reports table: every column except the heavy `items` JSON.
// The Reports drawer loads items on demand from /api/sales/[invoiceNumber],
// so shipping items with every row would only slow the table down.
const LIGHT_SALE_SELECT = {
  id: true,
  invoiceNumber: true,
  subtotal: true,
  discount: true,
  total: true,
  paymentMode: true,
  customerId: true,
  customerName: true,
  cashierId: true,
  cashierName: true,
  status: true,
  note: true,
  createdAt: true,
  updatedAt: true,
} as const

function lightSaleRow(s: {
  id: string
  invoiceNumber: string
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
}) {
  return {
    ...s,
    items: [], // intentionally empty — fetched on demand by the drawer
    paymentMode: s.paymentMode as PaymentMode,
    status: s.status as SaleStatus,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }
}

// MongoDB fallback — loads products.json to get costPrice for legacy sales
// whose productIds are MongoDB ObjectIds that don't match SQLite cuids.
function loadMongoProductFallback(): Map<string, { costPrice: number; name?: string; sku?: string | null }> | null {
  try {
    const candidates = [
      './upload/new_db_data/grox_inventory_db.products.json',
      './scripts/products.json',
      './products.json',
    ]
    for (const c of candidates) {
      if (!fs.existsSync(/*turbopackIgnore: true*/ c)) continue
      const raw = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ c, 'utf8'))
      if (!Array.isArray(raw)) continue
      const map = new Map<string, { costPrice: number; name?: string; sku?: string | null }>()
      for (const p of raw) {
        const oid = p._id?.$oid || (typeof p._id === 'string' ? p._id : '')
        if (!oid) continue
        map.set(oid, {
          costPrice: p.costPrice || 0,
          name: p.name,
          sku: p.sku || null,
        })
      }
      console.log(`[sales API] Loaded ${map.size} MongoDB products as fallback from ${c}`)
      return map
    }
  } catch (e) {
    console.warn('[sales API] Could not load MongoDB products.json fallback:', e)
  }
  return null
}

export async function GET(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.REPORTS_SALES)
    const { searchParams } = new URL(req.url)
    const cashierId = searchParams.get('cashierId') || undefined
    const cashierName = searchParams.get('cashierName') || undefined
    const paymentMode = searchParams.get('paymentMode') || undefined
    const status = searchParams.get('status') || undefined
    const search = searchParams.get('search') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))
    const page = Math.max(1, toInt(searchParams.get('page'), 1))
    const limit = Math.min(100, Math.max(1, toInt(searchParams.get('limit'), 20)))

    const where: Record<string, unknown> = {}
    if (cashierId) where.cashierId = cashierId
    if (cashierName) where.cashierName = cashierName
    if (paymentMode) where.paymentMode = paymentMode
    if (status) where.status = status
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    // NOTE: the text `search` filter is intentionally NOT put into `where`
    // here. Prisma's `contains` is case-sensitive on PostgreSQL, so a SQL-side
    // filter would behave differently on SQLite vs Supabase. The lightweight
    // Reports modes below resolve search in JS instead (identical results on
    // both databases); the default paginated path at the bottom applies it
    // SQL-side exactly as before.

    // ===== Lightweight modes for the Reports module (return early) =========
    const summaryOnly = searchParams.get('summaryOnly') === '1'
    const cashierBreakdown = searchParams.get('cashierBreakdown') === '1'
    const rowsOnly = searchParams.get('rowsOnly') === '1'

    // ===== Reports-module + date-range privilege gates (server-side) ======
    // The three modes above are what the Reports page calls. Opening the
    // Reports module at all is a grantable permission ("Reports Module
    // Access" in Roles & Permissions → Insights — Modules). Picking a custom
    // Start/End range is Super-Admin-only by default ("Reports: Select
    // Custom Date Range") — every other role is clamped to TODAY no matter
    // what dates the request sends. Sales History (default path below) is
    // NOT affected by either gate.
    const isReportsMode = summaryOnly || cashierBreakdown || rowsOnly
    if (isReportsMode && !(await userHasPermission(user, PERMISSIONS.REPORTS_MODULE_ACCESS))) {
      return fail('You do not have access to the Reports module', 403)
    }
    if (isReportsMode && !(await userHasPermission(user, PERMISSIONS.REPORTS_DATE_RANGE))) {
      where.createdAt = { gte: startOfToday(), lte: endOfToday() }
    }

    // Card totals (Today / This Week / This Month / Custom): one fast SQL
    // aggregate, no rows, no items parsing.
    if (summaryOnly) {
      const agg = await db.sale.aggregate({
        where,
        _sum: { total: true },
        _count: { _all: true },
      })
      return ok({ totalSales: agg._sum.total || 0, totalTransactions: agg._count._all })
    }

    // "Who sold what" — per-cashier totals for the selected range. Also feeds
    // the cashier filter dropdown (works even for legacy sales whose cashier
    // id no longer matches a user, because it groups by name as well).
    if (cashierBreakdown) {
      const grouped = await db.sale.groupBy({
        by: ['cashierId', 'cashierName'],
        where,
        _sum: { total: true },
        _count: { _all: true },
        orderBy: { _sum: { total: 'desc' } },
      })
      return ok({
        cashiers: grouped.map((g) => ({
          cashierId: g.cashierId,
          cashierName: g.cashierName,
          total: g._sum.total || 0,
          count: g._count._all,
        })),
      })
    }

    // Paginated table for the Reports date range. The UI picks a page size
    // (10 / 50 / 100 / 200 / 500 / 1000) and only that slice crosses the wire,
    // so even multi-year ranges stay fast. Rows are LIGHT (no items JSON) —
    // the drawer fetches the complete sale (items, customer, cashier) from
    // /api/sales/[invoiceNumber] when a row is clicked.
    if (rowsOnly) {
      const pageSize = Math.min(Math.max(toInt(searchParams.get('pageSize'), 50), 1), 50000)

      // Text search is resolved SERVER-SIDE so it works while paginated, and
      // case-insensitively on BOTH SQLite and PostgreSQL (see NOTE above):
      // every whitespace-separated token must appear in the invoice / customer
      // / cashier haystack — same matching rules as the POS product search.
      if (search) {
        const [candidates, aggregate] = await Promise.all([
          db.sale.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            select: LIGHT_SALE_SELECT,
          }),
          db.sale.aggregate({ where, _sum: { total: true }, _count: { _all: true } }),
        ])
        const tokens = search.toLowerCase().split(/\s+/).filter(Boolean)
        const matched = candidates.filter((s) => {
          const hay = `${s.invoiceNumber} ${s.customerName ?? ''} ${s.cashierName ?? ''}`.toLowerCase()
          return tokens.every((t) => hay.includes(t))
        })
        const startIdx = (page - 1) * pageSize
        return ok({
          items: matched.slice(startIdx, startIdx + pageSize).map(lightSaleRow),
          total: matched.length,
          page,
          pageSize,
          stats: {
            totalSales: aggregate._sum.total || 0,
            totalTransactions: aggregate._count._all,
          },
        })
      }

      const [rows, total, aggregate] = await Promise.all([
        db.sale.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: LIGHT_SALE_SELECT,
        }),
        db.sale.count({ where }),
        db.sale.aggregate({ where, _sum: { total: true }, _count: { _all: true } }),
      ])
      return ok({
        items: rows.map(lightSaleRow),
        total,
        page,
        pageSize,
        stats: {
          totalSales: aggregate._sum.total || 0,
          totalTransactions: aggregate._count._all,
        },
      })
    }

    // Default path (Sales History view): SQL-side search filter, unchanged.
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search } },
        { customerName: { contains: search } },
        { cashierName: { contains: search } },
      ]
    }

    // ===== Run page query + count + SQL aggregate IN PARALLEL =====
    // The aggregate gives us totalSales + transactionCount via fast SQL
    // (no JSON parsing needed for basic stats).
    const [sales, total, aggregate] = await Promise.all([
      db.sale.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.sale.count({ where }),
      db.sale.aggregate({
        where,
        _sum: { total: true },
        _count: { _all: true },
      }),
    ])

    // ===== Load ALL products (for enrichment + cost computation) =====
    // This is loaded once and reused for both page enrichment and stats.
    const products = await db.product.findMany({
      select: { id: true, name: true, sku: true, costPrice: true, sellingPrice: true },
    })
    const productMap = new Map(products.map(p => [p.id, p]))
    // Fallback: sellingPrice → costPrice (for legacy sales where productId
    // is a MongoDB ObjectId that doesn't match any Product.id)
    const costByPrice = new Map<number, number>()
    for (const p of products) {
      if (p.sellingPrice > 0 && !costByPrice.has(p.sellingPrice)) {
        costByPrice.set(p.sellingPrice, p.costPrice)
      }
    }
    // Merge MongoDB fallback for legacy sales
    const mongoFallback = loadMongoProductFallback()
    if (mongoFallback) {
      for (const [k, v] of mongoFallback) {
        if (!productMap.has(k)) productMap.set(k, v as any)
      }
    }

    // ===== Enrich the current page's sales with product names + cost/profit =====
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

      let saleCost = 0
      for (const it of items) {
        if (!it.productName && it.productId) {
          const p = productMap.get(it.productId)
          if (p) {
            it.productName = p.name
            if (!it.sku) it.sku = p.sku
          } else {
            it.productName = `Product ${String(it.productId).slice(-6)}`
          }
        }
        const p = productMap.get(it.productId)
        if (p) {
          saleCost += (it.quantity || 0) * ((p as any).costPrice || 0)
        } else if (it.price && costByPrice.has(it.price)) {
          saleCost += (it.quantity || 0) * (costByPrice.get(it.price) || 0)
        }
      }

      parsedSales.push({
        sale: s,
        items,
        cost: saleCost,
        profit: (s.total || 0) - saleCost,
      })
    }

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

        // ===== Compute cost/profit stats for the FULL filtered range =====
    const totalSalesSum = aggregate._sum.total || 0
    const totalTransactions = aggregate._count._all

    let totalCost = 0
    let totalItemsSold = 0

    // FIX: Total Cost used to be 0 (and Total Profit therefore equal to Total
    // Sales) whenever the filtered range held more than 5000 sales — the old
    // code SKIPPED the cost scan entirely for big ranges. The scan is now
    // chunked (batches of 1000 rows) so any range size gets real cost data.
    // 20k sales ≈ well under a second locally.
    const SCAN_BATCH = 1000
    const SCAN_LIMIT = 100000 // safety valve for pathological ranges
    if (total <= SCAN_LIMIT) {
      for (let skip = 0; skip < total; skip += SCAN_BATCH) {
        const batch = await db.sale.findMany({
          where,
          select: { items: true },
          orderBy: { createdAt: 'desc' },
          skip,
          take: SCAN_BATCH,
        })
        for (const row of batch) {
          try {
            const parsed = JSON.parse(row.items)
            if (Array.isArray(parsed)) {
              for (const item of parsed) {
                const it = typeof item === 'string'
                  ? (() => { try { return JSON.parse(item) } catch { return null } })()
                  : item
                if (!it) continue
                totalItemsSold += 1
                const p = productMap.get(it.productId)
                if (p) {
                  totalCost += (it.quantity || 0) * ((p as any).costPrice || 0)
                } else if (it.price && costByPrice.has(it.price)) {
                  totalCost += (it.quantity || 0) * (costByPrice.get(it.price) || 0)
                }
              }
            }
          } catch { }
        }
        // stop early if we ran past the end while filters are changing
        if (batch.length < SCAN_BATCH) break
      }
    } else {
      // For beyond-safety-valve ranges: approximate items sold from the current page
      const avgItemsPerPage = serialized.length > 0
        ? serialized.reduce((a, s) => a + (s.items?.length || 0), 0) / serialized.length
        : 0
      totalItemsSold = Math.round(avgItemsPerPage * totalTransactions)
    }

    const totalProfit = totalSalesSum - totalCost
    const avgOrder = totalTransactions > 0 ? totalSalesSum / totalTransactions : 0

    // ===== Sensitive money totals are permission-gated =====
    // Sales History requests pass totals=1; callers without the
    // "Sales History Totals" permission get stats: null (no figures at all).
    // Other pages (e.g. Reports, which builds its own cards from rows) are
    // unaffected because they don't send totals=1.
    const wantsTotals = searchParams.get('totals') === '1'
    const statsAllowed = !wantsTotals || (await userHasPermission(user, PERMISSIONS.SALES_TOTALS_VIEW))

    return ok({
      items: serialized,
      total,
      page,
      limit,
      stats: statsAllowed
        ? {
            totalSales: totalSalesSum,
            totalTransactions,
            avgOrder,
            totalItemsSold,
            totalCost,
            totalProfit,
          }
        : null,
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

    // Discount settings are ADMIN-controlled (Settings module) and are applied
    // SERVER-SIDE so the stored sale always matches company configuration.
    // The client-sent body.discount is intentionally ignored: it used to be
    // trusted blindly, so a failed/stale settings fetch on the POS silently
    // stored sales with discount = 0 (and any client could send any amount).
    const company = await db.company.findUnique({ where: { id: 'company-singleton' } })
    const discountEnabled = company?.discountEnabled === true
    const discountRate = discountEnabled ? Math.max(0, Math.min(100, company?.discountRate ?? 0)) : 0

    // ================================================================
    // BIG-CART CHECKOUT FIX
    // Checkout used to fail once the cart grew past a few hundred lines.
    // Two reasons, both fixed here:
    //  1) Prisma interactive transactions abort after 5 SECONDS by default
    //     (maxWait 2s to even start). A large cart runs thousands of queries
    //     inside the transaction, blew past that limit (Prisma error P2028
    //     "Transaction API timed out") and the sale was never saved.
    //     -> explicit options: timeout 120s, maxWait 15s.
    //  2) The old loop issued 2 queries PER CART LINE (stock.update +
    //     ledgerEntry.create). Now all ledger rows are written with ONE
    //     createMany and stock is decremented once per distinct product, so
    //     even a 1000-line cart finishes in a couple of seconds.
    // Validation rules are unchanged — per-product quantities are still
    // checked against the running stock balance, just aggregated up-front.
    // ================================================================
    const result = await db.$transaction(async (tx) => {
      // 1. Atomic invoice number
      const counter = await tx.counter.upsert({
        where: { key: 'invoiceNumber' },
        update: { seq: { increment: 1 } },
        create: { key: 'invoiceNumber', seq: 1001 },
      })
      const invoiceNumber = `INV-${counter.seq.toString().padStart(5, '0')}`

      // 2. Validate each item and compute subtotals.
      // runningQtyByProduct accumulates how many pieces of a product earlier
      // cart lines already reserved, so repeated products validate
      // cumulatively (same rule as before, one clear message per product).
      const saleItems: SaleItem[] = []
      const runningQtyByProduct = new Map<string, number>()
      // Ledger rows are collected here and written with ONE createMany after
      // the sale row exists (referenceId needs sale.id).
      const ledgerRows: Prisma.LedgerEntryCreateManyInput[] = []

      for (const raw of items) {
        const product = productMap.get(raw.productId)
        const stock = stockMap.get(raw.productId)
        if (!product) throw new Error(`Product not found for id ${raw.productId}`)
        if (!stock) throw new Error(`No stock record for product ${product.name}`)

        // Compute the actual qty deducted from inventory:
        //  - RETAIL: quantity = # units
        //  - WHOLESALE: quantity = packCount * wholesalePackSize (pieces)
        const qtyFromInventory = raw.type === 'WHOLESALE'
          ? toInt(raw.packCount) * (product.wholesalePackSize || 1)
          : toInt(raw.quantity)

        if (qtyFromInventory <= 0) {
          throw new Error(`Invalid quantity for product ${product.name}`)
        }

        const alreadyRequested = runningQtyByProduct.get(raw.productId) ?? 0
        const totalRequested = alreadyRequested + qtyFromInventory
        if (stock.quantity < totalRequested) {
          throw new Error(`Insufficient stock for ${product.name} (available: ${stock.quantity}, requested: ${totalRequested})`)
        }
        runningQtyByProduct.set(raw.productId, totalRequested)

        // Subtotal (must match what the POS preview shows the cashier):
        //  - RETAIL: quantity * price (price = retail unit price from body)
        //  - WHOLESALE: packCount * packSize * wholesalePrice (per-piece price)
        //    FIX: packSize factor was missing server-side, so stored wholesale
        //    totals disagreed with the POS screen whenever packSize > 1.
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
          // Always store the inventory-affecting quantity (pieces) for consistency.
          quantity: qtyFromInventory,
          price: toNumber(raw.price),
          subtotal,
          type: raw.type,
          packCount: raw.type === 'WHOLESALE' ? toInt(raw.packCount) : undefined,
          sellingPricePerPiece: raw.type === 'WHOLESALE' ? toNumber(raw.sellingPricePerPiece) : undefined,
        })

        // Ledger row for this line — balanceAfter walks the running stock
        // balance per product in cart order, exactly like the old
        // per-item creates did.
        ledgerRows.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          type: 'SALE',
          quantityIn: 0,
          quantityOut: qtyFromInventory,
          balanceAfter: stock.quantity - totalRequested,
          costPrice: stock.costPrice,
          sellingPrice: stock.sellingPrice,
          referenceType: 'sale',
          referenceNumber: invoiceNumber,
          note: note || undefined,
          recordedBy: user.id,
          recordedByName: user.username,
        })
      }

      const subtotal = round2(saleItems.reduce((acc, i) => acc + i.subtotal, 0))
      // Server-computed discount (rounded) — single source of truth
      const discount = round2((subtotal * discountRate) / 100)
      const total = Math.max(0, round2(subtotal - discount))

      // 3. Customer (if any) is loaded first so customerName goes straight
      // into the sale row — the old flow created the sale and then patched
      // it with a second UPDATE (one avoidable query per checkout).
      let customerName: string | null = null
      let customer: { id: string; name: string; currentBalance: number } | null = null
      if (customerId) {
        const row = await tx.customer.findUnique({
          where: { id: customerId },
          select: { id: true, name: true, currentBalance: true },
        })
        if (!row) throw new Error(`Customer not found for id ${customerId}`)
        customer = row
        customerName = row.name
      }

      // 4. Create the sale record (items as JSON string)
      const sale = await tx.sale.create({
        data: {
          invoiceNumber,
          items: JSON.stringify(saleItems),
          subtotal,
          discount,
          total,
          paymentMode,
          customerId,
          customerName,
          cashierId,
          cashierName,
          status: 'COMPLETED',
          note,
        },
      })

      // 5. Batch-write every ledger row in ONE query, then decrement stock
      // once per distinct product (cart lines of the same product were
      // already summed during validation).
      for (const row of ledgerRows) row.referenceId = sale.id
      if (ledgerRows.length > 0) {
        await tx.ledgerEntry.createMany({ data: ledgerRows })
      }
      for (const [productId, requested] of runningQtyByProduct) {
        const stock = stockMap.get(productId)!
        const newQty = stock.quantity - requested
        await tx.stock.update({
          where: { productId },
          data: {
            quantity: newQty,
            stockBalance: newQty,
          },
        })
      }

      // 6. Customer side-effects (same business rules as before)
      if (customer) {
        if (paymentMode === 'CREDIT') {
          // Customer owes us — increase their outstanding balance.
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
          // Paid via cash/POS/card/etc. — informational ledger entry, no balance change.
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
              balanceAfter: customer.currentBalance, // unchanged
              recordedById: user.id,
              recordedByName: user.username,
            },
          })
        }
      }

      return { sale: { ...sale, customerName } }
    }, { timeout: 120_000, maxWait: 15_000 })

    return created(serialize({ ...result.sale, items: result.sale.items } as unknown as Parameters<typeof serialize>[0]))
  } catch (e) {
    return mapErr(e)
  }
}