/**
 * Big-cart checkout behavioral test (grox-big-cart-checkout)
 *
 * Replicates the POST /api/sales transaction logic against a real SQLite DB:
 *   T1  NEW batched implementation with 1000 cart lines  -> must complete,
 *       and every write must be correct (sale, stock, ledger, customer,
 *       loyalty, counter).
 *   T2  Repeated product lines (RETAIL + WHOLESALE of the same product)
 *       -> cumulative stock check, ONE stock update, per-line balances.
 *   T3  Insufficient stock (cumulative) -> rejected, full rollback
 *       (no sale, no ledger rows, counter seq unchanged).
 *   T4  OLD per-item loop with a deliberately small transaction timeout
 *       -> demonstrates the P2028 "Transaction API timed out" failure mode
 *       that killed checkout in the field (informational, not asserted).
 *
 * Run against a throwaway SQLite DB (see run steps in the delivery README).
 */
const { PrismaClient } = require('@prisma/client')

const N_LINES = Number(process.env.TEST_LINES || 1000)
const QTY_PER_LINE = 3
const PRICE = 150
const STOCK_QTY = 500

const db = new PrismaClient()
const user = { id: 'user-test-1', username: 'testcashier' }

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

let pass = 0
let failCount = 0
function assert(cond, label) {
  if (cond) { pass++; console.log(`  PASS  ${label}`) }
  else { failCount++; console.log(`  FAIL  ${label}`) }
}

async function cleanDb() {
  await db.customerLedgerEntry.deleteMany()
  await db.ledgerEntry.deleteMany()
  await db.salesReturn.deleteMany()
  await db.sale.deleteMany()
  await db.stock.deleteMany()
  await db.product.deleteMany()
  await db.customer.deleteMany()
  await db.counter.deleteMany()
  await db.company.deleteMany()
}

/** Wipe + re-create the base rows (company + customer). Returns the customer. */
async function seedBase() {
  await cleanDb()
  await db.company.create({
    data: { id: 'company-singleton', name: 'Test Supermarket', discountEnabled: false, discountRate: 0 },
  })
  return db.customer.create({
    data: { name: 'Test Customer', phone: '08000000000', currentBalance: 0 },
  })
}

async function seedProducts(n, stockQty, packSize) {
  const productData = Array.from({ length: n }, (_, i) => ({
    id: `prod-${String(i).padStart(5, '0')}`,
    name: `Test Product ${i + 1}`,
    sku: `SKU-${String(i + 1).padStart(5, '0')}`,
    costPrice: 80,
    sellingPrice: PRICE,
    wholesalePrice: 120,
    wholesalePackSize: packSize,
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
      sellingPrice: PRICE,
      wholesalePrice: 120,
    })),
  })
  return productData
}

// ================================================================
// NEW implementation — exact port of the edited POST /api/sales body
// ================================================================
async function checkoutNew(items, opts = {}) {
  const { paymentMode = 'CASH', customerId = null, note = null } = opts

  // Pre-flight (outside the transaction, like the route)
  const productIds = Array.from(new Set(items.map((i) => i.productId).filter(Boolean)))
  const products = await db.product.findMany({ where: { id: { in: productIds } } })
  const productMap = new Map(products.map((p) => [p.id, p]))
  const stocks = await db.stock.findMany({ where: { productId: { in: productIds } } })
  const stockMap = new Map(stocks.map((s) => [s.productId, s]))
  const company = await db.company.findUnique({ where: { id: 'company-singleton' } })
  const discountEnabled = company?.discountEnabled === true
  const discountRate = discountEnabled ? Math.max(0, Math.min(100, company?.discountRate ?? 0)) : 0

  const toNumber = (v, fallback = 0) => {
    const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
    return Number.isFinite(n) ? n : fallback
  }
  const toInt = (v, fallback = 0) => Math.trunc(toNumber(v, fallback))

  const result = await db.$transaction(async (tx) => {
    const counter = await tx.counter.upsert({
      where: { key: 'invoiceNumber' },
      update: { seq: { increment: 1 } },
      create: { key: 'invoiceNumber', seq: 1001 },
    })
    const invoiceNumber = `INV-${counter.seq.toString().padStart(5, '0')}`

    const saleItems = []
    const runningQtyByProduct = new Map()
    const ledgerRows = []

    for (const raw of items) {
      const product = productMap.get(raw.productId)
      const stock = stockMap.get(raw.productId)
      if (!product) throw new Error(`Product not found for id ${raw.productId}`)
      if (!stock) throw new Error(`No stock record for product ${product.name}`)

      const qtyFromInventory = raw.type === 'WHOLESALE'
        ? toInt(raw.packCount) * (product.wholesalePackSize || 1)
        : toInt(raw.quantity)

      if (qtyFromInventory <= 0) throw new Error(`Invalid quantity for product ${product.name}`)

      const alreadyRequested = runningQtyByProduct.get(raw.productId) ?? 0
      const totalRequested = alreadyRequested + qtyFromInventory
      if (stock.quantity < totalRequested) {
        throw new Error(`Insufficient stock for ${product.name} (available: ${stock.quantity}, requested: ${totalRequested})`)
      }
      runningQtyByProduct.set(raw.productId, totalRequested)

      let subtotal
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
    const discount = round2((subtotal * discountRate) / 100)
    const total = Math.max(0, round2(subtotal - discount))

    let customerName = null
    let customer = null
    if (customerId) {
      const row = await tx.customer.findUnique({
        where: { id: customerId },
        select: { id: true, name: true, currentBalance: true },
      })
      if (!row) throw new Error(`Customer not found for id ${customerId}`)
      customer = row
      customerName = row.name
    }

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
        cashierId: user.id,
        cashierName: user.username,
        status: 'COMPLETED',
        note,
      },
    })

    for (const row of ledgerRows) row.referenceId = sale.id
    if (ledgerRows.length > 0) {
      await tx.ledgerEntry.createMany({ data: ledgerRows })
    }
    for (const [productId, requested] of runningQtyByProduct) {
      const stock = stockMap.get(productId)
      const newQty = stock.quantity - requested
      await tx.stock.update({
        where: { productId },
        data: { quantity: newQty, stockBalance: newQty },
      })
    }

    if (customer) {
      if (paymentMode === 'CREDIT') {
        const newBalance = customer.currentBalance + total
        await tx.customer.update({
          where: { id: customer.id },
          data: { currentBalance: newBalance, loyaltyPoints: { increment: Math.floor(total / 500) } },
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
    }

    return { sale: { ...sale, customerName } }
  }, opts.txOptions)

  return result
}

// ================================================================
// OLD implementation — per-item stock.update + ledgerEntry.create
// (pre-fix code), used only to demonstrate the timeout failure mode
// ================================================================
async function checkoutOld(items, opts = {}) {
  const { paymentMode = 'CASH', customerId = null } = opts

  const productIds = Array.from(new Set(items.map((i) => i.productId)))
  const products = await db.product.findMany({ where: { id: { in: productIds } } })
  const productMap = new Map(products.map((p) => [p.id, p]))
  const stocks = await db.stock.findMany({ where: { productId: { in: productIds } } })
  const stockMap = new Map(stocks.map((s) => [s.productId, s]))

  const result = await db.$transaction(async (tx) => {
    const counter = await tx.counter.upsert({
      where: { key: 'invoiceNumber' },
      update: { seq: { increment: 1 } },
      create: { key: 'invoiceNumber', seq: 1001 },
    })
    const invoiceNumber = `INV-${counter.seq.toString().padStart(5, '0')}`

    const saleItems = []
    for (const raw of items) {
      const product = productMap.get(raw.productId)
      const stock = stockMap.get(raw.productId)
      if (!product) throw new Error('Product not found')
      if (!stock) throw new Error('No stock record')
      const qtyFromInventory = toIntOld(raw.quantity)
      if (stock.quantity < qtyFromInventory) throw new Error('Insufficient stock')

      saleItems.push({
        productId: product.id, productName: product.name, sku: product.sku,
        quantity: qtyFromInventory, price: raw.price, subtotal: qtyFromInventory * raw.price,
        type: raw.type,
      })
    }

    const subtotal = round2(saleItems.reduce((acc, i) => acc + i.subtotal, 0))
    const sale = await tx.sale.create({
      data: {
        invoiceNumber, items: JSON.stringify(saleItems), subtotal, discount: 0,
        total: subtotal, paymentMode, customerId, customerName: null,
        cashierId: user.id, cashierName: user.username, status: 'COMPLETED', note: null,
      },
    })

    for (const item of saleItems) {
      const stock = stockMap.get(item.productId)
      const newQty = stock.quantity - item.quantity
      await tx.stock.update({ where: { productId: item.productId }, data: { quantity: newQty, stockBalance: newQty } })
      stockMap.set(item.productId, { ...stock, quantity: newQty })
      await tx.ledgerEntry.create({
        data: {
          productId: item.productId, productName: item.productName, sku: item.sku,
          type: 'SALE', quantityIn: 0, quantityOut: item.quantity, balanceAfter: newQty,
          costPrice: stock.costPrice, sellingPrice: stock.sellingPrice,
          referenceType: 'sale', referenceId: sale.id, referenceNumber: invoiceNumber,
          recordedBy: user.id, recordedByName: user.username,
        },
      })
    }
    return { sale }
  }, opts.txOptions)
  return result
}

function toIntOld(v, fallback = 0) {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? Math.trunc(n) : fallback
}

async function main() {
  console.log(`GroxCart big-cart checkout test — ${N_LINES} lines requested`)
  console.log('='.repeat(64))

  let customer = await seedBase()

  // ---------------- T4: OLD loop, tight timeout (demo of the field failure)
  console.log('\nT4) OLD per-item loop, 1000 lines, transaction timeout 1200ms')
  {
    const products = await seedProducts(N_LINES, STOCK_QTY, 1)
    const items = products.map((p) => ({ productId: p.id, quantity: QTY_PER_LINE, price: PRICE, type: 'RETAIL' }))
    const t0 = Date.now()
    try {
      await checkoutOld(items, { txOptions: { timeout: 1200, maxWait: 5000 } })
      console.log(`  INFO  old loop finished in ${Date.now() - t0}ms on this (fast) sandbox.`)
      console.log('  INFO  on the slower machine/disk in the shop this is exactly what hit the 5s default and aborted checkout (P2028).')
      customer = await seedBase()
      await seedProducts(N_LINES, STOCK_QTY, 1)
    } catch (e) {
      const isTimeout = e.code === 'P2028' || /timed out|timeout/i.test(String(e.message))
      console.log(`  INFO  old loop FAILED after ${Date.now() - t0}ms: ${isTimeout ? 'P2028 transaction timeout (the field bug)' : e.message}`)
      const sales = await db.sale.count()
      assert(sales === 0, 'T4 rollback left no sale rows behind')
      customer = await seedBase()
      await seedProducts(N_LINES, STOCK_QTY, 1)
    }
  }

  // ---------------- T1: NEW implementation, 1000 lines
  console.log(`\nT1) NEW batched checkout, ${N_LINES} lines x ${QTY_PER_LINE} pcs @ ${PRICE}`)
  {
    const products = await db.product.findMany({ orderBy: { id: 'asc' } })
    const items = products.map((p) => ({ productId: p.id, quantity: QTY_PER_LINE, price: PRICE, type: 'RETAIL' }))
    const t0 = Date.now()
    const { sale } = await checkoutNew(items, { customerId: customer.id, txOptions: { timeout: 120000, maxWait: 15000 } })
    const ms = Date.now() - t0
    console.log(`  -> 1000-line sale completed in ${ms}ms`)

    const expectedSubtotal = N_LINES * QTY_PER_LINE * PRICE
    assert(ms < 30000, `T1 completes well within timeout (took ${ms}ms)`)
    assert(sale.subtotal === expectedSubtotal, `T1 subtotal = ${expectedSubtotal} (got ${sale.subtotal})`)
    assert(sale.total === expectedSubtotal, `T1 total = ${expectedSubtotal} (got ${sale.total})`)
    assert(sale.discount === 0, 'T1 discount 0 when disabled')
    assert(sale.customerName === 'Test Customer', 'T1 customerName stamped on sale row directly')

    const stored = JSON.parse(sale.items)
    assert(Array.isArray(stored) && stored.length === N_LINES, `T1 sale.items JSON has ${N_LINES} lines`)

    const ledgerCount = await db.ledgerEntry.count({ where: { referenceId: sale.id } })
    assert(ledgerCount === N_LINES, `T1 ${N_LINES} ledger rows written (got ${ledgerCount})`)

    const ledgerSample = await db.ledgerEntry.findFirst({ where: { referenceId: sale.id, productId: products[0].id } })
    assert(ledgerSample.quantityOut === QTY_PER_LINE, 'T1 ledger quantityOut correct')
    assert(ledgerSample.balanceAfter === STOCK_QTY - QTY_PER_LINE, 'T1 ledger balanceAfter correct')
    assert(ledgerSample.referenceNumber === sale.invoiceNumber, 'T1 ledger referenceNumber = invoice')

    const stock0 = await db.stock.findUnique({ where: { productId: products[0].id } })
    assert(stock0.quantity === STOCK_QTY - QTY_PER_LINE && stock0.stockBalance === STOCK_QTY - QTY_PER_LINE, 'T1 stock decremented (quantity + stockBalance)')

    const cust = await db.customer.findUnique({ where: { id: customer.id } })
    assert(cust.loyaltyPoints === Math.floor(expectedSubtotal / 500), `T1 loyalty points = ${Math.floor(expectedSubtotal / 500)} (got ${cust.loyaltyPoints})`)
    assert(cust.currentBalance === 0, 'T1 non-credit sale does not change customer balance')

    const payEntry = await db.customerLedgerEntry.findFirst({ where: { referenceId: sale.id } })
    assert(payEntry && payEntry.type === 'PAYMENT' && payEntry.credit === expectedSubtotal, 'T1 informational customer ledger entry (PAYMENT) correct')

    const counterRow = await db.counter.findUnique({ where: { key: 'invoiceNumber' } })
    assert(counterRow.seq === 1001, 'T1 invoice counter = 1001')
    assert(sale.invoiceNumber === 'INV-01001', `T1 invoiceNumber INV-01001 (got ${sale.invoiceNumber})`)
  }

  // ---------------- T2: RETAIL + WHOLESALE lines of the SAME product
  console.log('\nT2) same product in both RETAIL (30 pcs) and WHOLESALE (4 packs x 10) lines')
  {
    customer = await seedBase()
    const [p] = await seedProducts(1, 100, 10)
    const items = [
      { productId: p.id, quantity: 30, price: PRICE, type: 'RETAIL' },
      { productId: p.id, quantity: 40, price: 120, type: 'WHOLESALE', packCount: 4, sellingPricePerPiece: 120 },
    ]
    const { sale } = await checkoutNew(items, { txOptions: { timeout: 60000, maxWait: 10000 } })

    const expectedSubtotal = 30 * PRICE + 4 * 10 * 120
    assert(sale.subtotal === expectedSubtotal, `T2 subtotal = ${expectedSubtotal} (got ${sale.subtotal})`)

    const stock = await db.stock.findUnique({ where: { productId: p.id } })
    assert(stock.quantity === 100 - 70, `T2 stock decremented once by cumulative 70 -> 30 (got ${stock.quantity})`)

    const rows = await db.ledgerEntry.findMany({ where: { referenceId: sale.id }, orderBy: { createdAt: 'asc' } })
    assert(rows.length === 2, 'T2 two ledger rows (one per cart line)')
    assert(rows[0].balanceAfter === 70 && rows[0].quantityOut === 30, `T2 first row balanceAfter 70 (got ${rows[0].balanceAfter})`)
    assert(rows[1].balanceAfter === 30 && rows[1].quantityOut === 40, `T2 second row balanceAfter 30 (got ${rows[1].balanceAfter})`)
  }

  // ---------------- T3: cumulative insufficient stock -> reject + rollback
  console.log('\nT3) insufficient stock (cumulative 60 > 50 available) must reject and roll back')
  {
    customer = await seedBase()
    const [p] = await seedProducts(1, 50, 1)
    await db.counter.create({ data: { key: 'invoiceNumber', seq: 5000 } })
    const items = [
      { productId: p.id, quantity: 40, price: PRICE, type: 'RETAIL' },
      { productId: p.id, quantity: 20, price: PRICE, type: 'RETAIL' },
    ]
    let threw = null
    try {
      await checkoutNew(items, { txOptions: { timeout: 60000, maxWait: 10000 } })
    } catch (e) { threw = e }
    assert(threw && /Insufficient stock for Test Product 1 \(available: 50, requested: 60\)/.test(threw.message),
      `T3 cumulative stock error message (got: ${threw ? threw.message : 'no error thrown'})`)
    const sales = await db.sale.count()
    const ledgers = await db.ledgerEntry.count()
    const counterRow = await db.counter.findUnique({ where: { key: 'invoiceNumber' } })
    const stock = await db.stock.findUnique({ where: { productId: p.id } })
    assert(sales === 0 && ledgers === 0, 'T3 full rollback: no sale, no ledger rows')
    assert(counterRow.seq === 5000, `T3 counter unchanged after rollback (got ${counterRow.seq})`)
    assert(stock.quantity === 50, 'T3 stock untouched after rollback')
  }

  // ---------------- T5: CREDIT sale with customer, big cart sanity
  console.log('\nT5) CREDIT sale (500 lines) updates customer balance + debt ledger')
  {
    customer = await seedBase()
    const products = await seedProducts(500, 1000, 1)
    const items = products.map((p) => ({ productId: p.id, quantity: 2, price: PRICE, type: 'RETAIL' }))
    const { sale } = await checkoutNew(items, { paymentMode: 'CREDIT', customerId: customer.id, txOptions: { timeout: 60000, maxWait: 10000 } })
    const expected = 500 * 2 * PRICE
    const cust = await db.customer.findUnique({ where: { id: customer.id } })
    assert(sale.total === expected, `T5 total = ${expected} (got ${sale.total})`)
    assert(cust.currentBalance === expected, `T5 customer owes ${expected} (got ${cust.currentBalance})`)
    const debtEntry = await db.customerLedgerEntry.findFirst({ where: { referenceId: sale.id } })
    assert(debtEntry && debtEntry.type === 'SALE' && debtEntry.debit === expected, 'T5 customer ledger debit entry correct')
  }

  console.log('\n' + '='.repeat(64))
  console.log(`RESULT: ${pass} passed, ${failCount} failed`)
  process.exit(failCount > 0 ? 1 : 0)
}

main()
  .catch((e) => { console.error('FATAL:', e); process.exit(1) })
  .finally(async () => { await db.$disconnect() })
