/**
 * Insights module access + Reports date-range privilege test
 * (grox-insights-access-fix)
 *
 * Part 1 — permission matrix from the NEW src/lib/constants.ts:
 *   - reports:module  ("Reports Module Access")   default grants per role
 *   - reports:revenue ("Revenue Module Access")   default grants per role
 *   - reports:date_range ("Select Custom Date Range") Super-Admin-only default
 *   - sidebar Insights entries carry the RIGHT keys now
 *
 * Part 2 — server-side semantics of /api/sales GET (exact code-path replica)
 *   against a copy of the REAL database (2 probe sales inserted: one TODAY,
 *   one 2025-12-01):
 *   - MANAGER (no DB role row) + summaryOnly + startDate=2025-11-01
 *       -> clamped to Today: sees ONLY today's sale
 *   - SUPER_ADMIN + same query -> sees BOTH sales (full range)
 *   - MANAGER + rowsOnly       -> table rows clamped to Today
 *   - MANAGER + cashierBreakdown -> groups clamped to Today
 *   - DB role row ['reports:module'] -> module OK, range still clamped
 *   - DB role row ['reports:sales']  -> module gate DENIES (403 path)
 *   - DEFAULT path (Sales History, no reports mode) -> NOT clamped
 *
 * Usage: node test_insights_access.js /path/to/copy-of-custom.db
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const { PrismaClient } = require('@prisma/client')

let pass = 0, fail = 0
function assert(cond, label, extra) {
  if (cond) { pass++; console.log(`  PASS  ${label}${extra !== undefined ? '  [' + extra + ']' : ''}`) }
  else { fail++; console.log(`  FAIL  ${label}${extra !== undefined ? '  [' + extra + ']' : ''}`) }
}

// ---- Load the REAL constants.ts (transpiled to CommonJS on the fly) --------
const UNION = path.join(__dirname, '..')
const OUT = path.join('/tmp', 'insights-constbuild')
fs.rmSync(OUT, { recursive: true, force: true })
execSync(`npx tsc src/lib/constants.ts --outDir ${OUT} --module commonjs --target es2020 --moduleResolution node --skipLibCheck`, { cwd: UNION, stdio: 'pipe' })
const C = require(path.join(OUT, 'constants.js'))
const PERMS = C.PERMISSIONS
const hasPermission = C.hasPermission

// ---- Replica of src/lib/auth.ts userHasPermission (no DB rows case) -------
function userHasPermission(role, permission, dbRolePermissions) {
  if (role === 'SUPER_ADMIN') return true
  if (dbRolePermissions !== null && dbRolePermissions !== undefined) {
    return dbRolePermissions.includes(permission)
  }
  return hasPermission(role, permission)
}

// ---- Replica of the /api/sales GET gate + clamp ---------------------------
function gateAndWhere(role, params, dbRolePermissions) {
  const summaryOnly = params.summaryOnly === '1'
  const cashierBreakdown = params.cashierBreakdown === '1'
  const rowsOnly = params.rowsOnly === '1'
  const isReportsMode = summaryOnly || cashierBreakdown || rowsOnly
  if (isReportsMode && !userHasPermission(role, PERMS.REPORTS_MODULE_ACCESS, dbRolePermissions)) {
    return { denied: true }
  }
  const where = {}
  if (params.startDate) where.createdAt = { ...(where.createdAt || {}), gte: new Date(params.startDate) }
  if (params.endDate) where.createdAt = { ...(where.createdAt || {}), lte: new Date(params.endDate) }
  if (isReportsMode && !userHasPermission(role, PERMS.REPORTS_DATE_RANGE, dbRolePermissions)) {
    const s = new Date(); s.setHours(0, 0, 0, 0)
    const e = new Date(); e.setHours(23, 59, 59, 999)
    where.createdAt = { gte: s, lte: e }
  }
  return { denied: false, where }
}

async function main() {
  const DB_FILE = process.argv[2] || '/tmp/reports-test/rbac2.db'
  const db = new PrismaClient({ datasources: { db: { url: `file:${DB_FILE}` } } })

  // ============================== PART 1 ==================================
  console.log('P1) Permission matrix (compiled from the NEW src/lib/constants.ts)')
  const matrix = [
    ['SUPER_ADMIN', { module: true, revenue: true, range: true }],
    ['ADMIN', { module: true, revenue: true, range: false }],
    ['MANAGER', { module: true, revenue: false, range: false }],
    ['CASHIER', { module: true, revenue: false, range: false }],
  ]
  for (const [role, exp] of matrix) {
    assert(hasPermission(role, PERMS.REPORTS_MODULE_ACCESS) === exp.module, `${role} Reports Module Access default = ${exp.module}`)
    assert(hasPermission(role, PERMS.REPORTS_REVENUE) === exp.revenue, `${role} Revenue Module Access default = ${exp.revenue}`)
    assert(hasPermission(role, PERMS.REPORTS_DATE_RANGE) === exp.range, `${role} custom date range default = ${exp.range}`)
  }
  // effective permissions (DB role row) are authoritative
  assert(userHasPermission('MANAGER', PERMS.REPORTS_MODULE_ACCESS, ['reports:module']) === true, 'DB row with reports:module grants module')
  assert(userHasPermission('MANAGER', PERMS.REPORTS_DATE_RANGE, ['reports:module']) === false, 'DB row without reports:date_range denies range')
  assert(userHasPermission('MANAGER', PERMS.REPORTS_MODULE_ACCESS, ['reports:sales']) === false, 'DB row without reports:module DENIES module (403 path)')
  // sidebar carries the right keys
  const insights = C.POS_NAV.find(g => g.id === 'insights')
  const reportsItem = insights.items.find(i => i.id === 'reports')
  const revenueItem = insights.items.find(i => i.id === 'revenue')
  assert(reportsItem.permission === PERMS.REPORTS_MODULE_ACCESS, 'sidebar "Reports" gated by reports:module (was reports:revenue!)')
  assert(revenueItem.permission === PERMS.REPORTS_REVENUE, 'sidebar "Revenue" gated by reports:revenue')

  // ============================== PART 2 ==================================
  console.log('\nP2) /api/sales GET gates against a copy of the REAL database')
  // probe sales: one TODAY, one OLD (2025-12-01)
  const today = new Date()
  const old = new Date('2025-12-01T10:00:00')
  await db.sale.deleteMany({ where: { invoiceNumber: { in: ['INV-P2-TODAY', 'INV-P2-OLD'] } } })
  await db.sale.create({ data: { invoiceNumber: 'INV-P2-TODAY', items: '[]', subtotal: 5000, discount: 0, total: 5000, paymentMode: 'CASH', status: 'COMPLETED', cashierId: 'u-test', cashierName: 'probe-cashier', createdAt: today, updatedAt: today } })
  await db.sale.create({ data: { invoiceNumber: 'INV-P2-OLD', items: '[]', subtotal: 9000, discount: 0, total: 9000, paymentMode: 'CASH', status: 'COMPLETED', cashierId: 'u-test', cashierName: 'probe-cashier', createdAt: old, updatedAt: old } })

  const q = { startDate: '2025-11-01' } // the view's default "all history" range

  // S1 — MANAGER (no DB row): summaryOnly clamped to Today
  {
    const g = gateAndWhere('MANAGER', { ...q, summaryOnly: '1' }, null)
    assert(!g.denied, 'MANAGER with default grants is NOT denied (has reports:module)')
    const agg = await db.sale.aggregate({ where: g.where, _sum: { total: true }, _count: { _all: true } })
    assert(agg._count._all === 1 && agg._sum.total === 5000, 'MANAGER summaryOnly clamped to Today (1 txn, 5000)', `${agg._count._all} txns / ${agg._sum.total}`)
  }

  // S2 — SUPER_ADMIN: full range
  {
    const g = gateAndWhere('SUPER_ADMIN', { ...q, summaryOnly: '1' }, null)
    const agg = await db.sale.aggregate({ where: g.where, _sum: { total: true }, _count: { _all: true } })
    assert(agg._count._all >= 2, 'SUPER_ADMIN summaryOnly sees the full range', `${agg._count._all} txns`)
  }

  // S3 — MANAGER rowsOnly: only today's invoice
  {
    const g = gateAndWhere('MANAGER', { ...q, rowsOnly: '1' }, null)
    const rows = await db.sale.findMany({ where: g.where, select: { invoiceNumber: true } })
    assert(rows.some(r => r.invoiceNumber === 'INV-P2-TODAY') && !rows.some(r => r.invoiceNumber === 'INV-P2-OLD'), 'MANAGER rowsOnly clamped to Today (old sale hidden)', `${rows.length} rows`)
  }

  // S4 — MANAGER cashierBreakdown: clamped groups
  {
    const g = gateAndWhere('MANAGER', { ...q, cashierBreakdown: '1' }, null)
    const grouped = await db.sale.groupBy({ by: ['cashierName'], where: g.where, _count: { _all: true } })
    const total = grouped.reduce((a, g2) => a + g2._count._all, 0)
    assert(total === 1, 'MANAGER cashierBreakdown clamped to Today', `${total} txn in groups`)
  }

  // S5 — DB role row ['reports:module']: module OK, range still clamped
  {
    const g = gateAndWhere('MANAGER', { ...q, summaryOnly: '1' }, ['reports:module'])
    assert(!g.denied, 'DB row [reports:module] grants the module')
    const agg = await db.sale.aggregate({ where: g.where, _count: { _all: true } })
    assert(agg._count._all === 1, 'DB row without date_range still clamped to Today', `${agg._count._all} txn`)
  }

  // S6 — DB role row ['reports:sales'] (no module): 403 path
  {
    const g = gateAndWhere('CASHIER', { ...q, summaryOnly: '1' }, ['reports:sales'])
    assert(g.denied === true, 'DB row [reports:sales] without reports:module DENIED (403)')
    // ...but Sales History default path still works for the same role
    const g2 = gateAndWhere('CASHIER', { ...q }, ['reports:sales'])
    const requestedStart = new Date('2025-11-01')
    const isRequestedRange = g2.where.createdAt && g2.where.createdAt.gte && g2.where.createdAt.gte.getTime() === requestedStart.getTime()
    assert(g2.denied === false && isRequestedRange, 'Sales History default path keeps the REQUESTED range (not clamped to Today, not denied)')
    const rows = await db.sale.findMany({ where: g2.where, select: { invoiceNumber: true } })
    assert(rows.some(r => r.invoiceNumber === 'INV-P2-OLD'), 'Sales History still sees old sales (not clamped)')
  }

  // S7 — ADMIN granted date_range via DB row: not clamped
  {
    const g = gateAndWhere('ADMIN', { ...q, summaryOnly: '1' }, ['reports:module', 'reports:date_range'])
    assert(!g.denied, 'DB row with reports:date_range grants the module too')
    const agg = await db.sale.aggregate({ where: g.where, _count: { _all: true } })
    assert(agg._count._all >= 2, 'ADMIN with granted date_range sees the full range', `${agg._count._all} txns`)
  }

  // cleanup probe rows
  await db.sale.deleteMany({ where: { invoiceNumber: { in: ['INV-P2-TODAY', 'INV-P2-OLD'] } } })

  console.log(`\n===== ${pass} passed, ${fail} failed =====`)
  await db.$disconnect()
  process.exit(fail === 0 ? 0 : 1)
}

main().catch(e => { console.error('FATAL', e); process.exit(1) })
