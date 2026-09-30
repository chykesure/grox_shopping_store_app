// POST /api/data/clear/[collection]
// Wipes a single collection by its public name.
// Body: { confirm: true }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ collection: string }> }

// Map from public collection name -> Prisma model name
const COLLECTION_MAP: Record<string, { model: string; permission: string }> = {
  users: { model: 'user', permission: PERMISSIONS.USERS_MANAGE },
  roles: { model: 'role', permission: PERMISSIONS.ROLES_MANAGE },
  categories: { model: 'category', permission: PERMISSIONS.CATEGORIES_MANAGE },
  products: { model: 'product', permission: PERMISSIONS.PRODUCTS_MANAGE },
  discounts: { model: 'discount', permission: PERMISSIONS.PRODUCTS_MANAGE },
  stocks: { model: 'stock', permission: PERMISSIONS.INVENTORY_STOCK_IN },
  ledgerEntries: { model: 'ledgerEntry', permission: PERMISSIONS.INVENTORY_LEDGER_VIEW },
  sales: { model: 'sale', permission: PERMISSIONS.POS_CHECKOUT },
  salesReturns: { model: 'salesReturn', permission: PERMISSIONS.POS_RETURNS },
  customers: { model: 'customer', permission: PERMISSIONS.CUSTOMERS_MANAGE },
  customerLedgers: { model: 'customerLedgerEntry', permission: PERMISSIONS.CUSTOMERS_LEDGER_VIEW },
  suppliers: { model: 'supplier', permission: PERMISSIONS.SUPPLIERS_MANAGE },
  supplierLedgers: { model: 'supplierLedgerEntry', permission: PERMISSIONS.SUPPLIERS_LEDGER_VIEW },
  purchases: { model: 'purchase', permission: PERMISSIONS.PURCHASES_MANAGE },
  approvals: { model: 'approval', permission: PERMISSIONS.PURCHASES_APPROVE },
  accounts: { model: 'account', permission: PERMISSIONS.ERP_ACCOUNTS },
  journalEntries: { model: 'journalEntry', permission: PERMISSIONS.ERP_ACCOUNTS },
  departments: { model: 'department', permission: PERMISSIONS.ERP_HR },
  employees: { model: 'employee', permission: PERMISSIONS.ERP_HR },
  payrollRecords: { model: 'payrollRecord', permission: PERMISSIONS.ERP_HR },
  leaveRequests: { model: 'leaveRequest', permission: PERMISSIONS.ERP_HR },
  attendance: { model: 'attendance', permission: PERMISSIONS.ERP_HR },
  assetCategories: { model: 'assetCategory', permission: PERMISSIONS.ERP_ASSETS },
  assets: { model: 'asset', permission: PERMISSIONS.ERP_ASSETS },
  assetLogs: { model: 'assetLog', permission: PERMISSIONS.ERP_ASSETS },
  auditSignoffs: { model: 'auditSignoff', permission: PERMISSIONS.AUDIT_SIGNOFF },
  counters: { model: 'counter', permission: PERMISSIONS.ERP_DATA },
  companies: { model: 'company', permission: PERMISSIONS.COMPANY_SETTINGS },
}

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_DATA)
    const { collection } = await params
    const mapping = COLLECTION_MAP[collection]
    if (!mapping) return fail(`Unknown collection "${collection}"`, 400)

    // Require the more specific permission too
    await requirePermission(mapping.permission)

    const body = await req.json().catch(() => ({}))
    if (!body.confirm) {
      return fail('Pass { confirm: true } in the body to actually clear the collection', 400)
    }

    const r = await (db as any)[mapping.model].deleteMany({})
    return ok({
      collection,
      cleared: true,
      clearedBy: user.username,
      clearedAt: new Date().toISOString(),
      deletedCount: r.count,
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_DATA)
    const { collection } = await params
    const mapping = COLLECTION_MAP[collection]
    if (!mapping) return fail(`Unknown collection "${collection}"`, 400)
    const count = await (db as any)[mapping.model].count()
    return ok({ collection, count })
  } catch (e) {
    return mapErr(e)
  }
}
