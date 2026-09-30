// GET /api/data/export-all
// Returns a ZIP file (application/zip) containing one JSON file per collection.
// Filename: grox-backup-YYYY-MM-DD-HHMM.zip
import { NextRequest, NextResponse } from 'next/server'
import JSZip from 'jszip'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'

function serializeDates(rows: any[]): any[] {
  // Dates are already serialized by Prisma as ISO strings when JSON.stringify runs.
  // JSZip handles arbitrary objects fine.
  return rows
}

export async function GET(_req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_DATA)

    const zip = new JSZip()
    const manifest: Record<string, number> = {}

    // Pull every collection. We do it sequentially to avoid overloading SQLite.
    const collections: Array<{ name: string; fetch: () => Promise<any[]> }> = [
      { name: 'users', fetch: () => db.user.findMany() },
      { name: 'roles', fetch: () => db.role.findMany() },
      { name: 'categories', fetch: () => db.category.findMany() },
      { name: 'products', fetch: () => db.product.findMany() },
      { name: 'discounts', fetch: () => db.discount.findMany() },
      { name: 'stocks', fetch: () => db.stock.findMany() },
      { name: 'ledgerEntries', fetch: () => db.ledgerEntry.findMany() },
      { name: 'sales', fetch: () => db.sale.findMany() },
      { name: 'salesReturns', fetch: () => db.salesReturn.findMany() },
      { name: 'customers', fetch: () => db.customer.findMany() },
      { name: 'customerLedgers', fetch: () => db.customerLedgerEntry.findMany() },
      { name: 'suppliers', fetch: () => db.supplier.findMany() },
      { name: 'supplierLedgers', fetch: () => db.supplierLedgerEntry.findMany() },
      { name: 'purchases', fetch: () => db.purchase.findMany() },
      { name: 'approvals', fetch: () => db.approval.findMany() },
      { name: 'counters', fetch: () => db.counter.findMany() },
      { name: 'companies', fetch: () => db.company.findMany() },
      { name: 'accounts', fetch: () => db.account.findMany() },
      { name: 'journalEntries', fetch: () => db.journalEntry.findMany() },
      { name: 'departments', fetch: () => db.department.findMany() },
      { name: 'employees', fetch: () => db.employee.findMany() },
      { name: 'payrollRecords', fetch: () => db.payrollRecord.findMany() },
      { name: 'leaveRequests', fetch: () => db.leaveRequest.findMany() },
      { name: 'attendance', fetch: () => db.attendance.findMany() },
      { name: 'assetCategories', fetch: () => db.assetCategory.findMany() },
      { name: 'assets', fetch: () => db.asset.findMany() },
      { name: 'assetLogs', fetch: () => db.assetLog.findMany() },
      { name: 'auditSignoffs', fetch: () => db.auditSignoff.findMany() },
    ]

    for (const c of collections) {
      try {
        const rows = await c.fetch()
        const data = serializeDates(rows)
        zip.file(`${c.name}.json`, JSON.stringify(data, null, 2))
        manifest[c.name] = data.length
      } catch (e) {
        // skip but mark zero
        manifest[c.name] = 0
        zip.file(`${c.name}.error.txt`, (e as Error).message)
      }
    }
    zip.file('_manifest.json', JSON.stringify({
      exportedAt: new Date().toISOString(),
      counts: manifest,
      version: 1,
    }, null, 2))

    const buf = await zip.generateAsync({ type: 'nodebuffer' })
    const now = new Date()
    const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
    const filename = `grox-backup-${ts}.zip`

    return new NextResponse(buf as any, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buf.length),
      },
    })
  } catch (e) {
    const msg = (e as Error).message
    const status = msg === 'UNAUTHENTICATED' ? 401 : msg === 'FORBIDDEN' ? 403 : 500
    return NextResponse.json({ error: msg }, { status })
  }
}
