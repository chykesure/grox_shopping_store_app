/**
 * Reports modes live test (grox-all-fixes-final)
 *
 * Replicates the EXACT Prisma queries that the Reports "Sales Report" tab
 * makes against a (copy of a) real SQLite database:
 *   T1  Cards:            GET /api/sales?summaryOnly=1            (default range)
 *   T2  Cashier filter:   GET /api/sales?cashierBreakdown=1       (default range)
 *   T3  Cards + cashier:  GET /api/sales?summaryOnly=1&cashierName=<top>
 *   T4  Table:            GET /api/sales?rowsOnly=1&page=1&pageSize=10
 *   T6  Sales History default path (page query + aggregate stats)
 *
 * Usage (repo root, with a SQLite Prisma client generated and a .db file):
 *   node test_reports_modes_live.js prisma/db/custom.db
 */
const { PrismaClient } = require('@prisma/client')
const path = require('path')

const DB_FILE = process.argv[2] || path.join(__dirname, 'prisma', 'db', 'custom.db')
const db = new PrismaClient({ datasources: { db: { url: `file:${DB_FILE}` } } })
let pass = 0, fail = 0
function assert(cond, label, extra) {
  if (cond) { pass++; console.log(`  PASS  ${label}${extra !== undefined ? '  [' + extra + ']' : ''}`) }
  else { fail++; console.log(`  FAIL  ${label}${extra !== undefined ? '  [' + extra + ']' : ''}`) }
}

function dateRange(startStr, endStr) {
  const start = startStr ? new Date(startStr) : undefined
  const end = endStr ? new Date(endStr) : undefined
  if (!start && !end) return undefined
  const clause = {}
  if (start) clause.gte = start
  if (end) {
    const e = new Date(end)
    if (e.getHours() === 0 && e.getMinutes() === 0 && e.getSeconds() === 0) e.setHours(23, 59, 59, 999)
    clause.lte = e
  }
  return clause
}

function buildWhere({ startDate, endDate, cashierName, paymentMode }) {
  const where = {}
  if (cashierName) where.cashierName = cashierName
  if (paymentMode) where.paymentMode = paymentMode
  const dr = dateRange(startDate || undefined, endDate || undefined)
  if (dr) where.createdAt = dr
  return where
}

async function main() {
  const TOTAL_SALES_IN_DB = await db.sale.count()
  console.log(`Database (${DB_FILE}): ${TOTAL_SALES_IN_DB} sales total`)

  // ---- What the view sends by default: startDate=2025-11-01, endDate='' ----
  const base = { startDate: '2025-11-01', endDate: '' }

  console.log('\nT1. Cards: summaryOnly=1 (default range, all cashiers)')
  {
    const where = buildWhere(base)
    const agg = await db.sale.aggregate({ where, _sum: { total: true }, _count: { _all: true } })
    const totalSales = agg._sum.total || 0
    assert(agg._count._all > 0, 'matched transactions > 0', `${agg._count._all} txns`)
    assert(totalSales > 0, 'totalSales > 0', totalSales.toFixed(2))
  }

  console.log('\nT2. Cashier filter: cashierBreakdown=1 (default range)')
  let topCashier = null
  {
    const where = buildWhere(base)
    const grouped = await db.sale.groupBy({
      by: ['cashierId', 'cashierName'],
      where,
      _sum: { total: true },
      _count: { _all: true },
      orderBy: { _sum: { total: 'desc' } },
    })
    assert(Array.isArray(grouped) && grouped.length > 0, 'cashier groups returned', `${grouped.length} cashiers`)
    if (grouped.length > 0) {
      topCashier = grouped[0].cashierName
      const sum = grouped.reduce((a, g) => a + (g._sum.total || 0), 0)
      assert(sum > 0, 'sum of per-cashier totals > 0', sum.toFixed(2))
      assert(!!topCashier, 'top cashier has a name', String(topCashier))
    }
  }

  console.log('\nT3. Cards with cashier selected: summaryOnly=1 & cashierName=<top>')
  if (topCashier) {
    const where = buildWhere({ ...base, cashierName: topCashier })
    const agg = await db.sale.aggregate({ where, _sum: { total: true }, _count: { _all: true } })
    assert(agg._count._all > 0, 'cashier-filtered transactions > 0', `${agg._count._all} txns for "${topCashier}"`)
    assert((agg._sum.total || 0) > 0, 'cashier-filtered totalSales > 0', (agg._sum.total || 0).toFixed(2))
    const allCount = await db.sale.count({ where: buildWhere(base) })
    assert(agg._count._all < allCount, 'filter actually narrows the set', `${agg._count._all} < ${allCount}`)
  }

  console.log('\nT4. Table: rowsOnly=1&page=1&pageSize=10 (default range)')
  {
    const where = buildWhere(base)
    const pageSize = 10, page = 1
    const [rows, total, aggregate] = await Promise.all([
      db.sale.findMany({ where, orderBy: { createdAt: 'desc' }, skip: 0, take: pageSize,
        select: { id: true, invoiceNumber: true, total: true, cashierName: true, createdAt: true, status: true } }),
      db.sale.count({ where }),
      db.sale.aggregate({ where, _sum: { total: true }, _count: { _all: true } }),
    ])
    assert(rows.length === pageSize, 'returned one page of rows', `${rows.length} rows`)
    assert(total > 0, 'total > 0', String(total))
    assert((aggregate._sum.total || 0) > 0, 'stats.totalSales > 0', (aggregate._sum.total || 0).toFixed(2))
  }

  console.log('\nT6. Sales History default path (no params): page+stats')
  {
    const [sales, total, aggregate] = await Promise.all([
      db.sale.findMany({ orderBy: { createdAt: 'desc' }, skip: 0, take: 20 }),
      db.sale.count({}),
      db.sale.aggregate({ _sum: { total: true }, _count: { _all: true } }),
    ])
    assert(sales.length === Math.min(20, total) && total > 0, 'default path returns rows', `${sales.length} rows / ${total} total`)
    assert((aggregate._sum.total || 0) > 0, 'aggregate totalSales > 0', (aggregate._sum.total || 0).toFixed(2))
  }

  console.log(`\n===== ${pass} passed, ${fail} failed =====`)
  await db.$disconnect()
  process.exit(fail === 0 ? 0 : 1)
}

main().catch(e => { console.error('FATAL', e); process.exit(1) })
