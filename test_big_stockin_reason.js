/**
 * Big stock-in / big purchase / movement-reason test (grox-stockin-reason-fix)
 *
 * Replicates the NEW route logic against a real SQLite database:
 *   T1  NEW /api/stock POST with 1000 distinct items -> completes fast,
 *       every write correct (stock, per-line ledger rows with running
 *       balances, catalogue price sync).
 *   T2  Duplicate product lines -> quantities summed, LAST line's prices win,
 *       5 per-line ledger rows with running balances (audit granularity kept).
 *   T3  NEW /api/purchases POST (commitStock) with 1000 lines -> purchase,
 *       supplier payable + ledger, stock, catalogue prices all exact.
 *   T4  OLD per-line behaviour with a deliberately tiny transaction timeout
 *       -> rejected + full rollback (the P2028 failure mode that used to
 *       silently kill big stock-ins; the new UI now surfaces it).
 *   T5  Stock-movement reason is stored EXACTLY as the user typed it (no
 *       generic system text) in stockMovement.reason AND ledgerEntry.note,
 *       while the write-off category badge still classifies it.
 *   T6  Merged sales/returns routes carry ALL delivered fixes at once:
 *       reports modes (summaryOnly/cashierBreakdown/rowsOnly), big-cart
 *       batching (120s timeout), chunked cost scan, totals permission gate.
 *
 * Usage (from repo root, after `prisma db push` of the sqlite-converted
 * schema): DATABASE_URL="file:/tmp/stockin-test/test.db" node scripts/test_big_stockin_reason.js
 */
const fs = require('fs')
const path = require('path')
const { PrismaClient } = require('@prisma/client')

const N_LINES = Number(process.env.TEST_LINES || 1000)

const db = new PrismaClient()
const user = { id: 'user-test-1', username: 'teststorekeeper' }
const SUPPLIER_ID = 'supp-test-1'

let pass = 0
let failCount = 0
function assert(cond, label) {
  if (cond) { pass++; console.log(`  PASS  ${label}`) }
  else { failCount++; console.log(`  FAIL  ${label}`) }
}

async function cleanDb() {
  await db.ledgerEntry.deleteMany()
  await db.stockMovement.deleteMany()
  await db.supplierLedgerEntry.deleteMany()
  await db.purchase.deleteMany()
  await db.salesReturn.deleteMany()
  await db.sale.deleteMany()
  await db.stock.deleteMany()
  await db.product.deleteMany()
  await db.supplier.deleteMany()
}

async function seedSupplier() {
  return db.supplier.create({ data: { id: SUPPLIER_ID, name: 'Test Supplier', currentBalance: 0 } })
}

async function seedProducts(n, stockQty) {
  const productData = Array.from({ length: n }, (_, i) => ({
    id: `prod-${String(i).padStart(5, '0')}`,
    name: `Test Product ${i + 1}`,
    sku: `SKU-${String(i + 1).padStart(5, '0')}`,
    costPrice: 80,
    sellingPrice: 150,
    wholesalePrice: 120,
    isActive: true,
  }))
  await db.product.createMany({ data: productData })
  await db.stock.createMany({
    data: productData.map((p) => ({
      productId: p.id,
      productName: p.name,
      sku: p.sku,
      quantity: stockQty,
      stockBalance: stockQty,
      costPrice: 80,
      sellingPrice: 150,
      wholesalePrice: 120,
    })),
  })
  return productData
}

// ================================================================
// NEW implementation — exact port of the edited POST /api/stock body
// ================================================================
async function stockInNew(rawItems, opts = {}) {
  const { note = null, txOptions = { timeout: 120000, maxWait: 15000 } } = opts
  if (rawItems.length === 0) return { updated: [], message: 'No items supplied' }
  const referenceNumber = `STK-IN-TEST-${Date.now().toString(36).toUpperCase()}`

  const productIds = Array.from(new Set(rawItems.map((i) => i.productId).filter(Boolean)))
  const products = await db.product.findMany({ where: { id: { in: productIds } } })
  const productMap = new Map(products.map((p) => [p.id, p]))

  const byProduct = new Map()
  for (const raw of rawItems) {
    const product = productMap.get(raw.productId || '')
    if (!product) continue
    const quantity = Math.trunc(Number(raw.quantity) || 0)
    if (quantity <= 0) continue
    const prev = byProduct.get(product.id)
    byProduct.set(product.id, {
      product,
      quantity: (prev?.quantity ?? 0) + quantity,
      costPrice: raw.costPrice,
      sellingPrice: raw.sellingPrice,
      wholesalePrice: raw.wholesalePrice,
      supplierId: raw.supplierId || prev?.supplierId || null,
    })
  }
  if (byProduct.size === 0) return { updated: [], message: 'No valid items supplied' }

  const result = await db.$transaction(async (tx) => {
    const existingStocks = await tx.stock.findMany({
      where: { productId: { in: Array.from(byProduct.keys()) } },
    })
    const currentQty = new Map(existingStocks.map((s) => [s.productId, s.quantity]))

    const ledgerRows = []
    const finalQty = new Map()
    for (const raw of rawItems) {
      const product = productMap.get(raw.productId || '')
      if (!product) continue
      const quantity = Math.trunc(Number(raw.quantity) || 0)
      if (quantity <= 0) continue
      const balance = (currentQty.get(product.id) ?? 0) + quantity
      currentQty.set(product.id, balance)
      finalQty.set(product.id, balance)
      ledgerRows.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        supplierId: raw.supplierId || null,
        type: 'STOCK_IN',
        quantityIn: quantity,
        quantityOut: 0,
        balanceAfter: balance,
        costPrice: raw.costPrice,
        sellingPrice: raw.sellingPrice,
        referenceType: 'stock-in',
        referenceNumber,
        note,
        recordedBy: user.id,
        recordedByName: user.username,
      })
    }

    for (const [productId, agg] of byProduct) {
      const newQty = finalQty.get(productId) ?? agg.quantity
      const existing = existingStocks.find((s) => s.productId === productId)
      const stockData = {
        productName: agg.product.name,
        sku: agg.product.sku,
        quantity: newQty,
        stockBalance: newQty,
        costPrice: agg.costPrice,
        sellingPrice: agg.sellingPrice,
        wholesalePrice: agg.wholesalePrice,
        supplierId: agg.supplierId ?? existing?.supplierId ?? null,
      }
      if (existing) {
        await tx.stock.update({ where: { productId }, data: stockData })
      } else {
        await tx.stock.create({ data: { productId, ...stockData } })
      }
    }

    if (ledgerRows.length > 0) {
      await tx.ledgerEntry.createMany({ data: ledgerRows })
    }

    const updated = []
    for (const [productId, agg] of byProduct) {
      const p = agg.product
      if (p.costPrice !== agg.costPrice || p.sellingPrice !== agg.sellingPrice || p.wholesalePrice !== agg.wholesalePrice) {
        await tx.product.update({
          where: { id: productId },
          data: { costPrice: agg.costPrice, sellingPrice: agg.sellingPrice, wholesalePrice: agg.wholesalePrice },
        })
      }
      updated.push({ productId, quantity: finalQty.get(productId) ?? agg.quantity, costPrice: agg.costPrice, sellingPrice: agg.sellingPrice, wholesalePrice: agg.wholesalePrice })
    }
    return updated
  }, txOptions)

  return { updated: result, referenceNumber }
}

// ================================================================
// OLD implementation — per-line loop, deliberately tiny tx timeout (T4)
// ================================================================
async function stockInOld(rawItems, txOptions) {
  const referenceNumber = `STK-OLD-${Date.now().toString(36).toUpperCase()}`
  const productIds = Array.from(new Set(rawItems.map((i) => i.productId).filter(Boolean)))
  const products = await db.product.findMany({ where: { id: { in: productIds } } })
  const productMap = new Map(products.map((p) => [p.id, p]))
  return db.$transaction(async (tx) => {
    const updated = []
    for (const raw of rawItems) {
      const product = productMap.get(raw.productId || '')
      if (!product) continue
      const quantity = Math.trunc(Number(raw.quantity) || 0)
      if (quantity <= 0) continue
      const existing = await tx.stock.findUnique({ where: { productId: product.id } })
      const newQty = (existing?.quantity ?? 0) + quantity
      const stockData = { productName: product.name, sku: product.sku, quantity: newQty, stockBalance: newQty, costPrice: raw.costPrice, sellingPrice: raw.sellingPrice, wholesalePrice: raw.wholesalePrice, supplierId: raw.supplierId || null }
      const stock = existing
        ? await tx.stock.update({ where: { productId: product.id }, data: stockData })
        : await tx.stock.create({ data: { productId: product.id, ...stockData } })
      await tx.ledgerEntry.create({ data: { productId: product.id, productName: product.name, sku: product.sku, supplierId: raw.supplierId || null, type: 'STOCK_IN', quantityIn: quantity, quantityOut: 0, balanceAfter: newQty, costPrice: raw.costPrice, sellingPrice: raw.sellingPrice, referenceType: 'stock-in', referenceNumber, recordedBy: user.id, recordedByName: user.username } })
      await tx.product.update({ where: { id: product.id }, data: { costPrice: raw.costPrice, sellingPrice: raw.sellingPrice, wholesalePrice: raw.wholesalePrice } })
      updated.push({ productId: stock.productId, quantity: stock.quantity })
    }
    return updated
  }, txOptions)
}

// ================================================================
// NEW implementation — exact port of the edited POST /api/purchases body
// ================================================================
async function purchaseNew(items, opts = {}) {
  const { note = null, txOptions = { timeout: 120000, maxWait: 15000 } } = opts
  const supplier = await db.supplier.findUnique({ where: { id: SUPPLIER_ID } })
  const productIds = Array.from(new Set(items.map((i) => i.productId).filter(Boolean)))
  const products = await db.product.findMany({ where: { id: { in: productIds } } })
  const productMap = new Map(products.map((p) => [p.id, p]))
  const stocks = await db.stock.findMany({ where: { productId: { in: productIds } } })
  const stockMap = new Map(stocks.map((s) => [s.productId, s]))
  const reference = `PUR-TEST-${Date.now().toString(36).toUpperCase()}`

  const result = await db.$transaction(async (tx) => {
    const purchaseItems = []
    let total = 0
    const ledgerRows = []
    const runningQty = new Map()
    const priceSync = new Map()

    for (const raw of items) {
      const product = productMap.get(raw.productId)
      if (!product) throw new Error(`Product not found for id ${raw.productId}`)
      const qty = Math.trunc(Number(raw.quantity) || 0)
      const costPrice = raw.costPrice
      const sellingPrice = raw.sellingPrice ?? product.sellingPrice
      const markup = costPrice > 0 ? ((sellingPrice - costPrice) / costPrice) * 100 : 0
      if (qty <= 0) throw new Error(`Invalid quantity for ${product.name}`)
      const subtotal = qty * costPrice
      total += subtotal
      purchaseItems.push({ productId: product.id, productName: product.name, sku: product.sku, quantity: qty, costPrice, subtotal })
      const newQty = (runningQty.get(product.id) ?? stockMap.get(product.id)?.quantity ?? 0) + qty
      runningQty.set(product.id, newQty)
      ledgerRows.push({ productId: product.id, productName: product.name, sku: product.sku, supplierId: supplier.id, type: 'STOCK_IN', quantityIn: qty, quantityOut: 0, balanceAfter: newQty, costPrice, sellingPrice, referenceType: 'purchase', referenceNumber: reference, note: note || undefined, recordedBy: user.id, recordedByName: user.username })
      priceSync.set(product.id, { costPrice, sellingPrice, markup })
    }

    for (const [productId, newQty] of runningQty) {
      const product = productMap.get(productId)
      const prices = priceSync.get(productId)
      const stock = stockMap.get(productId)
      const stockData = { productName: product.name, sku: product.sku, quantity: newQty, stockBalance: newQty, costPrice: prices.costPrice, sellingPrice: prices.sellingPrice, wholesalePrice: stock?.wholesalePrice ?? product.wholesalePrice, supplierId: supplier.id }
      if (stock) {
        await tx.stock.update({ where: { productId }, data: stockData })
      } else {
        await tx.stock.create({ data: { productId, ...stockData } })
      }
    }
    if (ledgerRows.length > 0) {
      await tx.ledgerEntry.createMany({ data: ledgerRows })
    }
    for (const [productId, prices] of priceSync) {
      await tx.product.update({ where: { id: productId }, data: prices })
    }

    const purchase = await tx.purchase.create({
      data: { reference, supplierId: supplier.id, supplierName: supplier.name, items: JSON.stringify(purchaseItems), total, status: 'COMPLETED', note },
    })
    const newBalance = supplier.currentBalance + total
    await tx.supplier.update({ where: { id: supplier.id }, data: { currentBalance: newBalance } })
    await tx.supplierLedgerEntry.create({ data: { supplierId: supplier.id, supplierName: supplier.name, type: 'PURCHASE', description: `Purchase ${reference}`, reference, referenceId: purchase.id, debit: total, credit: 0, balanceAfter: newBalance, recordedById: user.id, recordedByName: user.username } })
    return purchase
  }, txOptions)
  return result
}

// ================================================================
// Movement persistence — exact port of POST /api/stock-movements ("out")
// ================================================================
async function movementPersist(reason, quantity, productId) {
  const product = await db.product.findUnique({ where: { id: productId } })
  const stock = await db.stock.findFirst({ where: { productId }, orderBy: { updatedAt: 'desc' } })
  const currentBalance = stock?.stockBalance ?? 0
  if (currentBalance < quantity) throw new Error('Insufficient stock')
  const newBalance = currentBalance - quantity
  return db.$transaction(async (tx) => {
    const movement = await tx.stockMovement.create({
      data: { productId, type: 'out', quantity, reason: reason.trim(), balanceAfter: newBalance, recordedBy: user.username, reference: null },
    })
    await tx.stock.update({ where: { id: stock.id }, data: { stockBalance: newBalance, quantity: newBalance } })
    await tx.ledgerEntry.create({
      data: {
        productId, productName: product.name, sku: product.sku || '',
        type: 'STOCK_OUT', quantityIn: 0, quantityOut: quantity, balanceAfter: newBalance,
        costPrice: product.costPrice ?? 0, sellingPrice: product.sellingPrice ?? 0,
        referenceType: 'stock-movement', referenceId: movement.id, referenceNumber: null,
        note: reason.trim(), recordedBy: user.id, recordedByName: user.username,
      },
    })
    return movement
  }, { timeout: 120000, maxWait: 15000 })
}

// classifyReason — extracted from the real route source (same as rbac test)
function loadClassifyReason() {
  const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'stock-movements', 'route.ts'), 'utf8')
  const fnMatch = routeSrc.match(/function classifyReason[\s\S]*?\n}/)
  const ts = require('typescript')
  const jsFn = ts.transpileModule(fnMatch[0], { compilerOptions: { target: require('typescript').ScriptTarget.ES2019 } }).outputText
  return new Function(`${jsFn}; return classifyReason;`)()
}

async function main() {
  console.log(`Big stock-in / purchase / reason test (N=${N_LINES})`)

  // ---------------- T1: 1000 distinct items in one stock-in
  console.log('\nT1) NEW stock-in: 1000 distinct items, one receipt')
  {
    await cleanDb()
    await seedSupplier()
    const products = await seedProducts(N_LINES, 100)
    const items = products.map((p, i) => ({ productId: p.id, quantity: i + 1, costPrice: 85, sellingPrice: 155, wholesalePrice: 125 }))
    const t0 = Date.now()
    const { updated, referenceNumber } = await stockInNew(items)
    const ms = Date.now() - t0
    assert(updated.length === N_LINES, `T1 updated array has ${N_LINES} products (got ${updated.length})`)
    assert(updated[0].quantity === 100 + 1, `T1 first product 100+1=101 (got ${updated[0].quantity})`)
    assert(updated[N_LINES - 1].quantity === 100 + N_LINES, `T1 last product 100+${N_LINES}=${100 + N_LINES} (got ${updated[N_LINES - 1].quantity})`)
    const ledgers = await db.ledgerEntry.count({ where: { referenceNumber } })
    assert(ledgers === N_LINES, `T1 ${N_LINES} per-line ledger rows (got ${ledgers})`)
    const firstLedger = await db.ledgerEntry.findFirst({ where: { referenceNumber, productId: products[0].id } })
    assert(firstLedger && firstLedger.quantityIn === 1 && firstLedger.balanceAfter === 101, 'T1 first ledger row quantity/balance correct')
    const stock = await db.stock.findUnique({ where: { productId: products[0].id } })
    assert(stock.quantity === 101 && stock.stockBalance === 101, 'T1 stock row updated once, correct')
    const prod = await db.product.findUnique({ where: { id: products[0].id } })
    assert(prod.costPrice === 85 && prod.sellingPrice === 155, 'T1 catalogue prices synced')
    console.log(`        -> completed in ${ms} ms`)
    assert(ms < 30000, `T1 completes well inside the 120s window (${ms} ms)`)
  }

  // ---------------- T2: duplicate lines of the same product
  console.log('\nT2) Duplicate product lines: summed quantity, last price wins, per-line audit rows')
  {
    await cleanDb()
    await seedSupplier()
    const products = await seedProducts(1, 100)
    const p = products[0]
    const items = [
      { productId: p.id, quantity: 2, costPrice: 70, sellingPrice: 140, wholesalePrice: 110 },
      { productId: p.id, quantity: 4, costPrice: 72, sellingPrice: 142, wholesalePrice: 112 },
      { productId: p.id, quantity: 6, costPrice: 74, sellingPrice: 144, wholesalePrice: 114 },
      { productId: p.id, quantity: 8, costPrice: 76, sellingPrice: 146, wholesalePrice: 116 },
      { productId: p.id, quantity: 10, costPrice: 77, sellingPrice: 147, wholesalePrice: 117 },
    ]
    const { updated } = await stockInNew(items)
    assert(updated.length === 1, 'T2 one aggregated stock write')
    assert(updated[0].quantity === 130, `T2 stock 100 + (2+4+6+8+10) = 130 (got ${updated[0].quantity})`)
    assert(updated[0].costPrice === 77, 'T2 last line costPrice wins')
    const ledgers = await db.ledgerEntry.findMany({ where: { productId: p.id, type: 'STOCK_IN' }, orderBy: { balanceAfter: 'asc' } })
    assert(ledgers.length === 5, `T2 five per-line audit rows (got ${ledgers.length})`)
    const expectedBalances = [102, 106, 112, 120, 130]
    const okBalances = expectedBalances.every((b, i) => ledgers[i].balanceAfter === b && ledgers[i].quantityIn === items[i].quantity)
    assert(okBalances, `T2 per-line running balances ${expectedBalances.join('/')} all correct`)
    const prod = await db.product.findUnique({ where: { id: p.id } })
    assert(prod.costPrice === 77, 'T2 catalogue costPrice = last line')
  }

  // ---------------- T3: big purchase with commitStock (1000 lines)
  console.log(`\nT3) NEW purchase: ${N_LINES} lines, commitStock=true`)
  {
    await cleanDb()
    await seedSupplier()
    const products = await seedProducts(N_LINES, 50)
    const items = products.map((p) => ({ productId: p.id, quantity: 3, costPrice: 90, sellingPrice: 160 }))
    const t0 = Date.now()
    const purchase = await purchaseNew(items)
    const ms = Date.now() - t0
    const expectedTotal = N_LINES * 3 * 90
    assert(purchase.total === expectedTotal, `T3 purchase total = ${expectedTotal} (got ${purchase.total})`)
    assert(purchase.status === 'COMPLETED', 'T3 status COMPLETED')
    const ledgers = await db.ledgerEntry.count({ where: { referenceType: 'purchase', referenceNumber: purchase.reference } })
    assert(ledgers === N_LINES, `T3 ${N_LINES} ledger rows (got ${ledgers})`)
    const stock = await db.stock.findUnique({ where: { productId: products[0].id } })
    assert(stock.quantity === 53, `T3 stock 50+3=53 (got ${stock.quantity})`)
    assert(stock.supplierId === SUPPLIER_ID, 'T3 stock stamped with supplier')
    const prod = await db.product.findUnique({ where: { id: products[0].id } })
    assert(prod.costPrice === 90, 'T3 catalogue costPrice synced')
    const sup = await db.supplier.findUnique({ where: { id: SUPPLIER_ID } })
    assert(sup.currentBalance === expectedTotal, `T3 supplier owes ${expectedTotal} (got ${sup.currentBalance})`)
    const supLedger = await db.supplierLedgerEntry.findFirst({ where: { reference: purchase.reference } })
    assert(supLedger && supLedger.debit === expectedTotal, 'T3 supplier ledger debit correct')
    console.log(`        -> completed in ${ms} ms`)
  }

  // ---------------- T4: OLD behaviour with a tiny timeout -> rollback
  console.log('\nT4) OLD per-line stock-in with 1ms transaction timeout: rejected + FULL rollback')
  {
    await cleanDb()
    await seedSupplier()
    const products = await seedProducts(50, 10)
    const items = products.map((p) => ({ productId: p.id, quantity: 5, costPrice: 80, sellingPrice: 150, wholesalePrice: 120 }))
    let threw = null
    try { await stockInOld(items, { timeout: 1, maxWait: 1 }) } catch (e) { threw = e }
    assert(!!threw, 'T4 old implementation aborts under a tight transaction limit (P2028 family)')
    const ledgers = await db.ledgerEntry.count()
    assert(ledgers === 0, 'T4 rollback: no ledger rows written')
    const stock = await db.stock.findUnique({ where: { productId: products[0].id } })
    assert(stock.quantity === 10, 'T4 rollback: stock untouched')
  }

  // ---------------- T5: movement reason stored EXACTLY as typed
  console.log('\nT5) Movement reason: user text stored verbatim, badge still classified')
  {
    await cleanDb()
    const products = await seedProducts(1, 500)
    const p = products[0]
    const weird = '12 crates of DAN MILK leaked & spoilt overnight - Fridge fault!!'
    const movement = await movementPersist(weird, 12, p.id)
    assert(movement.reason === weird, 'T5 stockMovement.reason is the EXACT user text')
    const ledger = await db.ledgerEntry.findFirst({ where: { referenceId: movement.id } })
    assert(ledger && ledger.note === weird, 'T5 ledger note is the EXACT user text (what the page displays)')
    const classifyReason = loadClassifyReason()
    assert(classifyReason(weird, 'STOCK_OUT') === 'LEAKAGE', 'T5 write-off category still classified (LEAKAGE badge) from user text')
    // generic reason from the old dropdown is no longer forced
    assert(classifyReason('Damaged Item', 'STOCK_OUT') === 'DAMAGED', 'T5 quick-pick reason still classifies as DAMAGED')

    // Source-level: the form must be a free-text input + chips, not a Select
    const pageSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '(dashboard)', 'stock-movements', 'page.tsx'), 'utf8')
    assert(!pageSrc.includes('<Select value={reason}'), 'T5 form no longer forces a generic reason dropdown')
    assert(pageSrc.includes('value={reason} onChange={(e) => setReason(e.target.value)}'), 'T5 reason is a free-text input')
    assert(pageSrc.includes('onClick={() => setReason(r)}'), 'T5 quick-pick chips present')
    const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'stock-movements', 'route.ts'), 'utf8')
    assert(routeSrc.includes('reason: e.note || ""'), 'T5 API returns the stored note verbatim as reason')
    assert(routeSrc.includes("reason: reason.trim()") || routeSrc.includes('reason: reason.trim(),'), 'T5 API stores the reason verbatim')
  }

  // ---------------- T6: merged sales/returns routes carry ALL fixes
  console.log('\nT6) Sales/returns routes: reports modes + big-cart + cost scan + totals gate ALL present')
  {
    const salesSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'sales', 'route.ts'), 'utf8')
    assert(salesSrc.includes('summaryOnly'), 'T6 reports summaryOnly mode present (cards)')
    assert(salesSrc.includes('cashierBreakdown'), 'T6 cashierBreakdown mode present (cashier filter)')
    assert(salesSrc.includes('rowsOnly'), 'T6 rowsOnly lightweight paginated rows present')
    assert(salesSrc.includes('LIGHT_SALE_SELECT'), 'T6 light sale select present')
    assert(salesSrc.includes('BIG-CART CHECKOUT FIX'), 'T6 big-cart checkout fix present')
    assert(salesSrc.includes('timeout: 120_000, maxWait: 15_000'), 'T6 sales transaction timeout 120s')
    assert(salesSrc.includes('SCAN_BATCH'), 'T6 chunked cost scan present (Total Cost fix)')
    assert(salesSrc.includes('SALES_TOTALS_VIEW'), 'T6 sales totals permission gate present')
    assert(salesSrc.includes('const user = await requirePermission(PERMISSIONS.REPORTS_SALES)'), 'T6 GET captures user for gating')
    const returnsSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'returns', 'route.ts'), 'utf8')
    assert(returnsSrc.includes('timeout: 120_000, maxWait: 15_000'), 'T6 returns transaction timeout 120s')
    const stockSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'stock', 'route.ts'), 'utf8')
    assert(stockSrc.includes('BIG STOCK-IN FIX') && stockSrc.includes('timeout: 120_000, maxWait: 15_000'), 'T6 stock route has the big stock-in fix')
    const purchSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'purchases', 'route.ts'), 'utf8')
    assert(purchSrc.includes('BIG PURCHASE FIX') && purchSrc.includes('timeout: 120_000, maxWait: 15_000'), 'T6 purchases route has the big purchase fix')
    const invSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'inventory', 'inventory-view.tsx'), 'utf8')
    assert(!invSrc.includes("catch { } finally { setSubmitting(false) }"), 'T6 Stock In dialog no longer swallows errors')
    const purchViewSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'purchases', 'purchases-view.tsx'), 'utf8')
    assert(!purchViewSrc.includes("catch { } finally { setSubmitting(false) }"), 'T6 Purchase dialog no longer swallows errors')
  }

  console.log('\n' + '='.repeat(64))
  console.log(`RESULT: ${pass} passed, ${failCount} failed`)
  process.exit(failCount > 0 ? 1 : 0)
}

main()
  .catch((e) => { console.error('FATAL:', e); process.exit(1) })
  .finally(async () => { await db.$disconnect() })
