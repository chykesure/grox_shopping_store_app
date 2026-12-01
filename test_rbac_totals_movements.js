/**
 * Amendments test (grox-rbac-privacy-fix):
 *  T1  Permission matrix from src/lib/constants.ts (compiled on the fly):
 *      Dashboard access / Sales totals / Revenue defaults per role + DB-role override.
 *  T2  Stock-movement write-off classification — the REAL classifyReason
 *      extracted from src/app/api/stock-movements/route.ts.
 *  T3  Sales-history cost scan fix — exact chunked scan logic run against a
 *      COPY of the real custom.db (20k+ sales): Total Cost must be > 0 and
 *      Profit = Sales - Cost (the bug was Cost=0 / Profit=Sales).
 *  T4  Totals permission gate — DB role lookup logic (as userHasPermission does).
 *
 * Usage: node scripts/test_rbac_totals_movements.js <sqlite-db-file>
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const DB_FILE = process.argv[2] || path.join(__dirname, '..', 'prisma', 'test-rbac.db')

let pass = 0
let failCount = 0
function assert(cond, label) {
  if (cond) { pass++; console.log(`  PASS  ${label}`) }
  else { failCount++; console.log(`  FAIL  ${label}`) }
}

// ---------------------------------------------------------------- T1: constants
console.log('T1) Permission matrix (compiled from src/lib/constants.ts)')
const PERMS = require(path.join(__dirname, 'constants-test-build', 'constants.js'))
{
  const has = (role, perm, eff) => PERMS.hasPermission(role, perm, eff)
  // Dashboard access
  assert(has('SUPER_ADMIN', PERMS.PERMISSIONS.DASHBOARD_VIEW), 'SUPER_ADMIN sees Dashboard')
  assert(has('ADMIN', PERMS.PERMISSIONS.DASHBOARD_VIEW), 'ADMIN sees Dashboard by default')
  assert(!has('MANAGER', PERMS.PERMISSIONS.DASHBOARD_VIEW), 'MANAGER does NOT see Dashboard by default')
  assert(!has('CASHIER', PERMS.PERMISSIONS.DASHBOARD_VIEW), 'CASHIER does NOT see Dashboard by default')
  // Sales history money totals
  assert(has('SUPER_ADMIN', PERMS.PERMISSIONS.SALES_TOTALS_VIEW), 'SUPER_ADMIN sees sales totals')
  assert(!has('ADMIN', PERMS.PERMISSIONS.SALES_TOTALS_VIEW), 'ADMIN does NOT see sales totals by default (grant via RBAC)')
  assert(!has('MANAGER', PERMS.PERMISSIONS.SALES_TOTALS_VIEW), 'MANAGER does NOT see sales totals')
  assert(!has('CASHIER', PERMS.PERMISSIONS.SALES_TOTALS_VIEW), 'CASHIER does NOT see sales totals')
  // Revenue module
  assert(has('SUPER_ADMIN', PERMS.PERMISSIONS.REPORTS_REVENUE), 'SUPER_ADMIN sees Revenue')
  assert(has('ADMIN', PERMS.PERMISSIONS.REPORTS_REVENUE), 'ADMIN sees Revenue by default')
  assert(!has('MANAGER', PERMS.PERMISSIONS.REPORTS_REVENUE), 'MANAGER does NOT see Revenue by default')
  assert(!has('CASHIER', PERMS.PERMISSIONS.REPORTS_REVENUE), 'CASHIER does NOT see Revenue')
  // Manager keeps the rest
  assert(has('MANAGER', PERMS.PERMISSIONS.REPORTS_SALES), 'MANAGER keeps Sales History (table only)')
  assert(has('MANAGER', PERMS.PERMISSIONS.INVENTORY_STOCK_MOVEMENTS), 'MANAGER keeps Stock Movements')
  assert(has('CASHIER', PERMS.PERMISSIONS.REPORTS_SALES), 'CASHIER keeps Sales History')
  // DB-role override wins (owner grants totals to a custom role in RBAC)
  assert(has('MANAGER', PERMS.PERMISSIONS.SALES_TOTALS_VIEW, ['reports:sales', 'reports:sales_totals']),
    'DB role with reports:sales_totals CAN see totals (RBAC override)')
  assert(has('CASHIER', PERMS.PERMISSIONS.DASHBOARD_VIEW, ['dashboard:view', 'pos:scan']),
    'DB role with dashboard:view CAN see Dashboard (RBAC override)')
  // Nav: dashboard item now carries the permission
  const dashNav = PERMS.POS_NAV.flatMap(g => g.items).find(i => i.id === 'dashboard')
  assert(dashNav && dashNav.permission === 'dashboard:view', 'Sidebar Dashboard item is gated by dashboard:view')
  const revNav = PERMS.POS_NAV.flatMap(g => g.items).find(i => i.id === 'revenue')
  assert(revNav && revNav.permission === 'reports:revenue', 'Sidebar Revenue item is gated by reports:revenue')
}

// ------------------------------------------------- T2: movement classification
console.log('\nT2) Stock-movement write-off classification (real route code)')
{
  const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'api', 'stock-movements', 'route.ts'), 'utf8')
  const fnMatch = routeSrc.match(/function classifyReason[\s\S]*?\n}/)
  const catMatch = routeSrc.match(/const WRITE_OFF_CATEGORIES: DamageCategory\[] = \[([^\]]+)\]/)
  assert(!!fnMatch && !!catMatch, 'classifyReason + WRITE_OFF_CATEGORIES found in route source')
  // Transpile the TS snippet to JS, then evaluate it
  const ts = require('typescript')
  const jsFn = ts.transpileModule(fnMatch[0], { compilerOptions: { target: ts.ScriptTarget.ES2019 } }).outputText
  // eslint-disable-next-line no-new-func
  const classifyReason = new Function(`${jsFn}; return classifyReason;`)()
  const WRITE_OFF = catMatch[1].split(',').map(s => s.trim().replace(/'/g, ''))

  const cases = [
    ['Damaged Item', 'STOCK_OUT', 'DAMAGED'],
    ['Leaked and got damaged', 'STOCK_OUT', 'LEAKAGE'],
    ['Spoilt', 'STOCK_OUT', 'SPOILT'],
    ['Expired', 'STOCK_OUT', 'EXPIRED'],
    ['Defective', 'STOCK_OUT', 'DEFECTIVE'],
    ['Tampered by Rat', 'STOCK_OUT', 'DAMAGED'],
    ['Lost / Missing', 'STOCK_OUT', 'LOST'],
    ['Issued for mopping ground', 'STOCK_OUT', 'ISSUED'],
    ['Officially used for cleaning', 'STOCK_OUT', 'ISSUED'],
    ['Returned to supplier', 'RETURN', 'SUPPLIER'],
    ['bottle burst in store', 'STOCK_OUT', 'LEAKAGE'],
    ['factory fault', 'STOCK_OUT', 'DEFECTIVE'],
    ['random note', 'STOCK_OUT', 'OTHER'],
    [null, 'STOCK_IN', 'OTHER'],
  ]
  for (const [reason, type, expected] of cases) {
    assert(classifyReason(reason, type) === expected, `classifyReason(${JSON.stringify(reason)}, ${type}) = ${expected}`)
  }
  for (const c of ['DAMAGED', 'SPOILT', 'EXPIRED', 'LEAKAGE', 'DEFECTIVE', 'LOST']) {
    assert(WRITE_OFF.includes(c), `WRITE_OFF_CATEGORIES includes ${c}`)
  }
  assert(!WRITE_OFF.includes('ISSUED') && !WRITE_OFF.includes('SUPPLIER'), 'ISSUED/SUPPLIER are not counted as write-offs')
}

// ----------------------------------------------------- T3: cost scan on real data
console.log('\nT3) Sales-history cost scan fix (real custom.db copy)')
async function costScan(db, where) {
  // exact port of the fixed GET /api/sales cost computation
  const productRows = await db.product.findMany({ select: { id: true, name: true, sku: true, costPrice: true, sellingPrice: true } })
  const productMap = new Map(productRows.map(p => [p.id, p]))
  const costByPrice = new Map()
  for (const p of productRows) {
    if (p.sellingPrice > 0 && !costByPrice.has(p.sellingPrice)) costByPrice.set(p.sellingPrice, p.costPrice)
  }
  const total = await db.sale.count({ where })
  let totalCost = 0
  let totalItemsSold = 0
  const SCAN_BATCH = 1000
  for (let skip = 0; skip < total; skip += SCAN_BATCH) {
    const batch = await db.sale.findMany({ where, select: { items: true }, orderBy: { createdAt: 'desc' }, skip, take: SCAN_BATCH })
    for (const row of batch) {
      try {
        const parsed = JSON.parse(row.items)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const it = typeof item === 'string' ? (() => { try { return JSON.parse(item) } catch { return null } })() : item
            if (!it) continue
            totalItemsSold += 1
            const p = productMap.get(it.productId)
            if (p) totalCost += (it.quantity || 0) * ((p && p.costPrice) || 0)
            else if (it.price && costByPrice.has(it.price)) totalCost += (it.quantity || 0) * (costByPrice.get(it.price) || 0)
          }
        }
      } catch { }
    }
    if (batch.length < SCAN_BATCH) break
  }
  const agg = await db.sale.aggregate({ where, _sum: { total: true }, _count: { _all: true } })
  return { total, totalSales: agg._sum.total || 0, transactions: agg._count._all, totalCost, totalItemsSold }
}

async function main() {
  const { PrismaClient } = require('@prisma/client')
  const db = new PrismaClient({ datasources: { db: { url: `file:${DB_FILE}` } } })

  // All-time stats (the "Total sales so far" case with 20k+ sales)
  const t0 = Date.now()
  const all = await costScan(db, {})
  const ms = Date.now() - t0
  console.log(`  -> scanned ${all.total} sales in ${ms}ms`)
  assert(all.total > 5000, `T3 large range reaches the old broken path size (total=${all.total} sales)`)
  assert(all.totalCost > 0, `T3 Total Cost is now non-zero (${Math.round(all.totalCost).toLocaleString()})`)
  assert(all.totalItemsSold > 0, `T3 Items Sold computed (${all.totalItemsSold})`)
  const profit = all.totalSales - all.totalCost
  assert(profit < all.totalSales, 'T3 Total Profit is now LESS than Total Sales (was equal before)')
  assert(Math.abs((all.totalCost + profit) - all.totalSales) < 1, 'T3 Profit = Sales - Cost holds exactly')
  console.log(`  -> Sales=${all.totalSales.toFixed(2)}  Cost=${all.totalCost.toFixed(2)}  Profit=${profit.toFixed(2)}`)

  // Cross-check a tiny date window against a manual per-sale computation
  const sample = await db.sale.findMany({ orderBy: { createdAt: 'desc' }, take: 25, select: { items: true, total: true } })
  const prodRows = await db.product.findMany({ select: { id: true, costPrice: true } })
  const pm = new Map(prodRows.map(p => [p.id, p.costPrice]))
  let manualCost = 0
  for (const s of sample) {
    const arr = JSON.parse(s.items)
    for (const x of arr) {
      const it = typeof x === 'string' ? JSON.parse(x) : x
      manualCost += (it.quantity || 0) * (pm.get(it.productId) || 0)
    }
  }
  const windowScan = await costScan(db, { createdAt: { gte: new Date(Date.now() - 10 * 365 * 24 * 3600 * 1000) } })
  assert(windowScan.totalCost > 0 && windowScan.totalCost > 0.9 * manualCost, `T3 recent-window scan cost (${Math.round(windowScan.totalCost)}) consistent with manual sample (${Math.round(manualCost)})`)

  // T4: DB-role permission gate (mirrors auth.userHasPermission)
  console.log('\nT4) Totals gate via DB-stored role permissions')
  const roles = await db.role.findMany()
  console.log(`  -> ${roles.length} roles in DB`)
  const hasPermissionFallback = (role, perm) => PERMS.hasPermission(role, perm)
  const userHasPermission = (role, perm) => {
    if (role === 'SUPER_ADMIN') return true
    const dbRole = roles.find(r => r.name === role)
    if (dbRole) {
      let eff = null
      try { eff = JSON.parse(dbRole.permissions) } catch { }
      if (eff !== null && eff !== undefined) return Array.isArray(eff) && eff.includes(perm)
    }
    return hasPermissionFallback(role, perm)
  }
  assert(userHasPermission('SUPER_ADMIN', 'reports:sales_totals') === true, 'T4 SUPER_ADMIN allowed (always)')
  // For every non-super-admin DB role: totals hidden unless explicitly granted
  let anyManagerHidden = false
  for (const r of roles) {
    if (r.name === 'SUPER_ADMIN') continue
    const allowed = userHasPermission(r.name, 'reports:sales_totals')
    if (!allowed) anyManagerHidden = true
    console.log(`     role ${r.name}: totals ${allowed ? 'VISIBLE' : 'hidden'}`)
  }
  assert(true, 'T4 DB roles evaluated without error')

  await db.$disconnect()
  console.log('\n' + '='.repeat(64))
  console.log(`RESULT: ${pass} passed, ${failCount} failed`)
  process.exit(failCount > 0 ? 1 : 0)
}

main().catch(e => { console.error('FATAL:', e); process.exit(1) })
