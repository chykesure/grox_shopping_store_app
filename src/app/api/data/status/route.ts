// GET /api/data/status
// Returns counts of every collection in the database so the Data Management
// dashboard can show the current state of each table.
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.ERP_DATA)
    const [
      users, roles, categories, products, stocks, ledgerEntries, sales, salesReturns,
      customers, customerLedgers, suppliers, supplierLedgers, purchases, approvals,
      counters, companies, accounts, journalEntries, departments, employees,
      payrollRecords, leaveRequests, attendance, assetCategories, assets, assetLogs,
      auditSignoffs, discounts,
    ] = await Promise.all([
      db.user.count(), db.role.count(), db.category.count(), db.product.count(),
      db.stock.count(), db.ledgerEntry.count(), db.sale.count(), db.salesReturn.count(),
      db.customer.count(), db.customerLedgerEntry.count(), db.supplier.count(),
      db.supplierLedgerEntry.count(), db.purchase.count(), db.approval.count(),
      db.counter.count(), db.company.count(), db.account.count(),
      db.journalEntry.count(), db.department.count(), db.employee.count(),
      db.payrollRecord.count(), db.leaveRequest.count(), db.attendance.count(),
      db.assetCategory.count(), db.asset.count(), db.assetLog.count(),
      db.auditSignoff.count(), db.discount.count(),
    ])

    return ok({
      collections: [
        { name: 'users', label: 'Users', count: users, group: 'Auth' },
        { name: 'roles', label: 'Roles', count: roles, group: 'Auth' },
        { name: 'categories', label: 'Categories', count: categories, group: 'Catalogue' },
        { name: 'products', label: 'Products', count: products, group: 'Catalogue' },
        { name: 'discounts', label: 'Discounts', count: discounts, group: 'Catalogue' },
        { name: 'stocks', label: 'Stock Levels', count: stocks, group: 'Inventory' },
        { name: 'ledgerEntries', label: 'Stock Ledger', count: ledgerEntries, group: 'Inventory' },
        { name: 'sales', label: 'Sales', count: sales, group: 'Sales' },
        { name: 'salesReturns', label: 'Sales Returns', count: salesReturns, group: 'Sales' },
        { name: 'customers', label: 'Customers', count: customers, group: 'People' },
        { name: 'customerLedgers', label: 'Customer Ledger', count: customerLedgers, group: 'People' },
        { name: 'suppliers', label: 'Suppliers', count: suppliers, group: 'Purchases' },
        { name: 'supplierLedgers', label: 'Supplier Ledger', count: supplierLedgers, group: 'Purchases' },
        { name: 'purchases', label: 'Purchases', count: purchases, group: 'Purchases' },
        { name: 'approvals', label: 'Approvals', count: approvals, group: 'Purchases' },
        { name: 'accounts', label: 'Accounts', count: accounts, group: 'ERP' },
        { name: 'journalEntries', label: 'Journal Entries', count: journalEntries, group: 'ERP' },
        { name: 'departments', label: 'Departments', count: departments, group: 'HR' },
        { name: 'employees', label: 'Employees', count: employees, group: 'HR' },
        { name: 'payrollRecords', label: 'Payroll Records', count: payrollRecords, group: 'HR' },
        { name: 'leaveRequests', label: 'Leave Requests', count: leaveRequests, group: 'HR' },
        { name: 'attendance', label: 'Attendance', count: attendance, group: 'HR' },
        { name: 'assetCategories', label: 'Asset Categories', count: assetCategories, group: 'Assets' },
        { name: 'assets', label: 'Assets', count: assets, group: 'Assets' },
        { name: 'assetLogs', label: 'Asset Logs', count: assetLogs, group: 'Assets' },
        { name: 'auditSignoffs', label: 'Audit Sign-offs', count: auditSignoffs, group: 'Audit' },
        { name: 'counters', label: 'Counters', count: counters, group: 'System' },
        { name: 'companies', label: 'Company Settings', count: companies, group: 'System' },
      ],
    })
  } catch (e) {
    return mapErr(e)
  }
}
