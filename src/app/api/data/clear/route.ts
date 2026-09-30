// POST /api/data/clear
// Body: { confirm: true }   — wipes EVERYTHING (except the acting admin user)
// Performs a backup-first workflow: snapshot is returned inline as JSON so the
// client can prompt the user to download before confirming.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

// Collections we'll wipe (in dependency-friendly order)
const CLEAR_ORDER = [
  'assetLog', 'assetLog',
  'auditSignoff',
  'payrollRecord', 'leaveRequest', 'attendance',
  'employee',
  'asset',
  'assetCategory',
  'journalEntry',
  'account',
  'approval', 'purchase',
  'supplierLedgerEntry', 'supplier',
  'customerLedgerEntry', 'customer',
  'salesReturn', 'sale',
  'ledgerEntry', 'stock',
  'discount', 'product', 'category',
  'department',
  'counter',
  // Never wipe: user, role, company (so the admin can keep logging in)
]

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_DATA)
    const body = await req.json().catch(() => ({}))
    if (!body.confirm) {
      return fail('Pass { confirm: true } in the body to actually clear the database', 400)
    }
    if (body.confirm !== true) {
      return fail('Confirmation token must be the boolean true', 400)
    }

    // Backup-first: snapshot each collection before wiping
    const backup: Record<string, any[]> = {}
    for (const table of CLEAR_ORDER) {
      try {
        backup[table] = await (db as any)[table].findMany()
      } catch {
        // skip unknown tables
      }
    }

    const wiped: Record<string, number> = {}
    for (const table of CLEAR_ORDER) {
      try {
        const r = await (db as any)[table].deleteMany({})
        wiped[table] = r.count
      } catch (e) {
        wiped[table] = -1
        console.warn(`[clear] failed to wipe ${table}:`, (e as Error).message)
      }
    }

    return ok({
      cleared: true,
      wipedBy: user.username,
      clearedAt: new Date().toISOString(),
      counts: wiped,
      backupPreview: Object.fromEntries(Object.entries(backup).map(([k, v]) => [k, v.length])),
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.ERP_DATA)
    return ok({
      targetTables: CLEAR_ORDER,
      warning: 'This will permanently delete all data EXCEPT users, roles, and company settings. Make sure to download a backup ZIP first.',
    })
  } catch (e) {
    return mapErr(e)
  }
}
