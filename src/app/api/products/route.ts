// GET    /api/products  — list products (with stock relation), supports ?search= & ?categoryId=
// POST   /api/products  — create product + initial stock + initial ledger entry (transactional)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, created, mapErr, toNumber, toInt } from '@/lib/api'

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

// Search typed the way cashiers actually type: "MILK", "milk 350", "peak mil"…
// Split into lowercase tokens — every word typed must match somewhere.
function searchTokens(search: string): string[] {
  return search.toLowerCase().split(/\s+/).filter(Boolean)
}

// Everything a product can be found by: name, SKU, barcode and category name
function productHaystack(
  p: Pick<ProductRow, 'name' | 'sku' | 'barcode'>,
  categoryName: string,
): string {
  return `${p.name} ${p.sku} ${p.barcode ?? ''} ${categoryName}`.toLowerCase()
}

// PERF: hard cap on how many matches we hydrate with full rows + stock.
// The old fuzzy path fetched EVERY product + EVERY stock row from the DB on
// every keystroke, then serialized every match — over a remote database
// (Supabase/Postgres) that shipped megabytes per search and made the POS take
// 5+ seconds. Matching still covers the WHOLE catalogue (total stays exact);
// only the heavyweight hydration of matched rows is capped. The POS grid
// renders at most 60 cards, so 200 hydrated matches is far beyond what any
// screen can show.
const MAX_HYDRATED_MATCHES = 200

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
    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''
    const categoryId = searchParams.get('categoryId') || undefined
    const includeInactive = searchParams.get('includeInactive') === 'true'
    const tokens = searchTokens(search)

    // ---- Pagination (optional) ----
    // When 'page' is provided, return a paginated envelope:
    //   { items: Product[], total, page, limit, totalPages }
    // When 'page' is NOT provided, return a flat Product[] (backward compatible
    // with POS, purchases, inventory, product-ledger views that expect an array).
    const pageParam = searchParams.get('page')
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10) || 50, 1), 200)
    const usePagination = pageParam !== null
    const page = Math.max(parseInt(pageParam || '1', 10) || 1, 1)

    // Base filters (everything EXCEPT the text search)
    const filters: Array<Record<string, unknown>> = []
    if (categoryId) filters.push({ categoryId })
    if (!includeInactive) filters.push({ isActive: true })
    const prismaWhere = filters.length > 0 ? ({ AND: filters } as Record<string, unknown>) : undefined

    if (tokens.length === 0) {
      // ---- No search text: efficient SQL paths (unchanged behavior) ----
      if (usePagination) {
        const [products, total] = await Promise.all([
          db.product.findMany({
            where: prismaWhere,
            orderBy: { name: 'asc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
          db.product.count({ where: prismaWhere }),
        ])
        // PERF: only fetch stock rows for THIS page's products — the old code
        // pulled the entire Stock table (1,700+ rows over the network) to
        // enrich 50 products.
        const pageIds = products.map((p) => p.id)
        const stocks = pageIds.length > 0
          ? await db.stock.findMany({ where: { productId: { in: pageIds } } })
          : []
        const stockMap = new Map(stocks.map((s) => [s.productId, s as unknown as StockMini]))
        const totalPages = Math.max(1, Math.ceil(total / limit))
        return ok({
          items: products.map((p) => serialize(p as unknown as ProductRow, stockMap.get(p.id))),
          total,
          page,
          limit,
          totalPages,
        })
      }

      const [products, stocks] = await Promise.all([
        db.product.findMany({ where: prismaWhere, orderBy: { name: 'asc' } }),
        db.stock.findMany(),
      ])
      const stockMap = new Map(stocks.map((s) => [s.productId, s as unknown as StockMini]))
      return ok(products.map((p) => serialize(p as unknown as ProductRow, stockMap.get(p.id))))
    }

    // ---- Fuzzy search path ----
    // Cashier-friendly matching: case-insensitive ("MILK" = "milk"), any
    // fragment of the name ("mil" finds "Peak Milk 350ml"), several words in
    // ANY order ("milk peak" works too), and it also matches the CATEGORY
    // name (typing "drinks" lists every drink). Every whitespace-separated
    // word must appear somewhere in name / sku / barcode / category name.
    // Matching runs in JS so results are IDENTICAL on SQLite (local desktop)
    // and PostgreSQL/Supabase — on Postgres a plain Prisma `contains` is
    // case-sensitive, while on SQLite `mode: 'insensitive'` is unsupported,
    // so doing it here avoids both traps.
    //
    // PERF: only the five slim columns needed for matching are fetched first
    // (~100 KB from a remote DB instead of the whole 1 MB+ catalogue), the
    // token filter runs on those, and ONLY the matched rows are then hydrated
    // with full fields + their stock rows (capped at MAX_HYDRATED_MATCHES).
    // The old path pulled every Product, every Stock and every Category row
    // over the network per keystroke — that alone was seconds on Supabase.
    const candidates = await db.product.findMany({
      where: prismaWhere,
      orderBy: { name: 'asc' },
      select: { id: true, name: true, sku: true, barcode: true, categoryId: true },
    })
    const catNamesRows = candidates.some((p) => p.categoryId)
      ? await db.category.findMany({ select: { id: true, name: true } })
      : []
    const catNames = new Map(catNamesRows.map((c) => [c.id, c.name]))
    const matchedIds: string[] = []
    for (const p of candidates) {
      const hay = productHaystack(
        p as unknown as Pick<ProductRow, 'name' | 'sku' | 'barcode'>,
        p.categoryId ? catNames.get(p.categoryId) || '' : '',
      )
      if (tokens.every((t) => hay.includes(t))) matchedIds.push(p.id)
    }
    const total = matchedIds.length

    // Hydrate only what we will actually return — capped for the flat path,
    // exactly one page for the paginated path.
    const wantedIds = usePagination
      ? matchedIds.slice((page - 1) * limit, page * limit)
      : matchedIds.slice(0, MAX_HYDRATED_MATCHES)

    const [products, stocks] = wantedIds.length > 0
      ? await Promise.all([
          db.product.findMany({ where: { id: { in: wantedIds } }, orderBy: { name: 'asc' } }),
          db.stock.findMany({ where: { productId: { in: wantedIds } } }),
        ])
      : [[], []]
    const stockMap = new Map(stocks.map((s) => [s.productId, s as unknown as StockMini]))

    if (usePagination) {
      const totalPages = Math.max(1, Math.ceil(total / limit))
      return ok({
        items: products.map((p) => serialize(p as unknown as ProductRow, stockMap.get(p.id))),
        total,
        page,
        limit,
        totalPages,
      })
    }

    return ok(products.map((p) => serialize(p as unknown as ProductRow, stockMap.get(p.id))))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    if (!name) return fail('Product name is required', 400)

    // Auto-generate SKU if not provided
    const sku = (body.sku as string | undefined)?.trim() || `PRD-${Date.now().toString(36).toUpperCase()}`
    const barcode = (body.barcode as string | undefined)?.trim() || null

    const productData = {
      name,
      sku,
      barcode,
      categoryId: (body.categoryId as string | undefined) || null,
      costPrice: toNumber(body.costPrice),
      markup: toNumber(body.markup),
      sellingPrice: toNumber(body.sellingPrice),
      wholesalePrice: toNumber(body.wholesalePrice),
      wholesalePackSize: toInt(body.wholesalePackSize, 1),
      image: (body.image as string | undefined) || null,
      minQty: toInt(body.minQty),
      maxQty: toInt(body.maxQty),
      expiryDate: body.expiryDate ? new Date(body.expiryDate as string) : null,
      description: (body.description as string | undefined) || null,
      isActive: body.isActive !== false,
    }

    // Single transaction: Product + Stock (qty 0) + LedgerEntry (initial STOCK_IN, qty 0)
    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.create({ data: productData })

      await tx.stock.create({
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity: 0,
          stockBalance: 0,
          costPrice: product.costPrice,
          sellingPrice: product.sellingPrice,
          wholesalePrice: product.wholesalePrice,
        },
      })

      await tx.ledgerEntry.create({
        data: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          type: 'STOCK_IN',
          quantityIn: 0,
          quantityOut: 0,
          balanceAfter: 0,
          costPrice: product.costPrice,
          sellingPrice: product.sellingPrice,
          referenceType: 'product-create',
          referenceId: product.id,
          referenceNumber: sku,
          note: 'Initial ledger entry on product creation',
        },
      })

      return product
    })

    // Re-fetch with stock so the response shape matches GET
    const [fresh, stock] = await Promise.all([
      db.product.findUnique({ where: { id: result.id } }),
      db.stock.findUnique({ where: { productId: result.id } }),
    ])
    if (!fresh) return fail('Failed to load created product', 500)
    return created(serialize(fresh as unknown as ProductRow, stock as unknown as StockMini | undefined))
  } catch (e) {
    return mapErr(e)
  }
}
