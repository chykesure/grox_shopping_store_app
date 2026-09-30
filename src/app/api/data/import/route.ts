// POST /api/data/import
// Body: { collection: 'sales' | 'users' | ..., data: any[] | object }
// Imports a single collection from a JSON payload (NOT a file upload).
// Uses upsert-by-unique-key strategy to keep imports idempotent.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber, toInt, toDate } from '@/lib/api'

const COLLECTION_PERMISSIONS: Record<string, string> = {
  users: PERMISSIONS.USERS_MANAGE,
  roles: PERMISSIONS.ROLES_MANAGE,
  categories: PERMISSIONS.CATEGORIES_MANAGE,
  products: PERMISSIONS.PRODUCTS_MANAGE,
  discounts: PERMISSIONS.PRODUCTS_MANAGE,
  stocks: PERMISSIONS.INVENTORY_STOCK_IN,
  ledgerEntries: PERMISSIONS.INVENTORY_LEDGER_VIEW,
  sales: PERMISSIONS.POS_CHECKOUT,
  salesReturns: PERMISSIONS.POS_RETURNS,
  customers: PERMISSIONS.CUSTOMERS_MANAGE,
  customerLedgers: PERMISSIONS.CUSTOMERS_LEDGER_VIEW,
  suppliers: PERMISSIONS.SUPPLIERS_MANAGE,
  supplierLedgers: PERMISSIONS.SUPPLIERS_LEDGER_VIEW,
  purchases: PERMISSIONS.PURCHASES_MANAGE,
  approvals: PERMISSIONS.PURCHASES_APPROVE,
  accounts: PERMISSIONS.ERP_ACCOUNTS,
  journalEntries: PERMISSIONS.ERP_ACCOUNTS,
  departments: PERMISSIONS.ERP_HR,
  employees: PERMISSIONS.ERP_HR,
  payrollRecords: PERMISSIONS.ERP_HR,
  leaveRequests: PERMISSIONS.ERP_HR,
  attendance: PERMISSIONS.ERP_HR,
  assetCategories: PERMISSIONS.ERP_ASSETS,
  assets: PERMISSIONS.ERP_ASSETS,
  assetLogs: PERMISSIONS.ERP_ASSETS,
  auditSignoffs: PERMISSIONS.AUDIT_SIGNOFF,
  counters: PERMISSIONS.ERP_DATA,
  companies: PERMISSIONS.COMPANY_SETTINGS,
}

// Each importer is keyed by collection name. Returns { imported, skipped, errors }.
const IMPORTERS: Record<string, (records: any[]) => Promise<{ imported: number; skipped: number; errors: string[] }>> = {
  categories: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const c of records) {
      try {
        const name = (c.name || '').toString().trim()
        if (!name) { skipped++; continue }
        await db.category.upsert({
          where: { name },
          update: {},
          create: { name, description: c.description || null },
        })
        imported++
      } catch (e) {
        skipped++; errors.push(`Category "${c.name}": ${(e as Error).message}`)
      }
    }
    return { imported, skipped, errors }
  },
  products: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const p of records) {
      try {
        const name = (p.name || '').toString().trim()
        const sku = (p.sku || `PRD-${Date.now().toString(36)}`).toString().trim()
        if (!name) { skipped++; continue }
        let categoryId: string | null = null
        if (p.category) {
          const catName = typeof p.category === 'string' ? p.category : (p.category.name || '')
          const cat = await db.category.findFirst({ where: { name: catName } })
          categoryId = cat?.id || null
        }
        await db.product.upsert({
          where: { sku },
          update: {},
          create: {
            name, sku,
            barcode: p.barcode || null,
            categoryId,
            costPrice: toNumber(p.costPrice),
            markup: toNumber(p.markup),
            sellingPrice: toNumber(p.sellingPrice),
            wholesalePrice: toNumber(p.wholesalePrice),
            wholesalePackSize: toInt(p.wholesalePack || p.wholesalePackSize, 1),
            image: p.image || null,
            minQty: toInt(p.minQty),
            maxQty: toInt(p.maxQty),
            expiryDate: toDate(p.expiryDate) || null,
            description: p.description || null,
            isActive: p.isActive !== false,
          },
        })
        imported++
      } catch (e) {
        skipped++; errors.push(`Product "${p.name}": ${(e as Error).message}`)
      }
    }
    return { imported, skipped, errors }
  },
  users: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    const seenEmails = new Set<string>()
    const { hashPassword } = await import('@/lib/auth')
    for (const u of records) {
      try {
        let email = (u.email || '').toString().trim()
        const username = (u.username || '').toString().trim()
        if (!email.includes('@')) email = `${email || username}@imported.local`
        if (seenEmails.has(email.toLowerCase())) { skipped++; continue }
        seenEmails.add(email.toLowerCase())
        await db.user.upsert({
          where: { email },
          update: {},
          create: {
            email,
            username: username || email.split('@')[0],
            passwordHash: hashPassword(u.password || '1234'),
            role: ((u.role?.name || u.role || 'CASHIER').toString().toUpperCase()).replace('-', '_'),
            status: u.status === 'Inactive' ? 'INACTIVE' : 'ACTIVE',
            forcePasswordChange: true,
            fullName: u.fullName || null,
            phone: u.phone || null,
            department: u.department || null,
            designation: u.designation || null,
            basicSalary: toNumber(u.basicSalary),
            allowances: toNumber(u.allowances),
            deductions: toNumber(u.deductions),
          },
        })
        imported++
      } catch (e) {
        skipped++; errors.push(`User ${u.email}: ${(e as Error).message}`)
      }
    }
    return { imported, skipped, errors }
  },
  accounts: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const a of records) {
      try {
        const code = (a.code || '').toString().trim()
        if (!code) { skipped++; continue }
        await db.account.upsert({
          where: { code },
          update: {},
          create: {
            code,
            name: a.name || code,
            type: (a.type || 'ASSET').toString().toUpperCase(),
            subtype: a.subtype || null,
            openingBalance: toNumber(a.openingBalance),
            currentBalance: toNumber(a.currentBalance || a.openingBalance),
            isActive: a.isActive !== false,
            isSystem: a.isSystem === true,
            description: a.description || null,
          },
        })
        imported++
      } catch (e) {
        skipped++; errors.push(`Account "${a.code}": ${(e as Error).message}`)
      }
    }
    return { imported, skipped, errors }
  },
  assets: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const a of records) {
      try {
        const assetTag = (a.assetTag || `AST-${Date.now().toString(36)}`).toString().trim()
        const name = (a.name || assetTag).toString().trim()
        await db.asset.upsert({
          where: { assetTag },
          update: {},
          create: {
            assetTag,
            name,
            categoryName: a.categoryName || null,
            description: a.description || null,
            serialNumber: a.serialNumber || null,
            location: a.location || null,
            assignedTo: a.assignedTo || null,
            purchaseDate: toDate(a.purchaseDate) || new Date(),
            purchaseCost: toNumber(a.purchaseCost),
            currentValue: toNumber(a.currentValue || a.purchaseCost),
            salvageValue: toNumber(a.salvageValue),
            usefulLife: toInt(a.usefulLife) || 5,
            status: (a.status || 'IN_SERVICE').toString().toUpperCase(),
            condition: (a.condition || 'GOOD').toString().toUpperCase(),
          },
        })
        imported++
      } catch (e) {
        skipped++; errors.push(`Asset "${a.assetTag}": ${(e as Error).message}`)
      }
    }
    return { imported, skipped, errors }
  },
  departments: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const d of records) {
      try {
        const name = (d.name || '').toString().trim()
        if (!name) { skipped++; continue }
        await db.department.upsert({
          where: { name },
          update: {},
          create: { name, description: d.description || null, headName: d.headName || null },
        })
        imported++
      } catch (e) {
        skipped++; errors.push(`Department "${d.name}": ${(e as Error).message}`)
      }
    }
    return { imported, skipped, errors }
  },
  generic: async (records) => {
    // Fallback: we don't know the schema. Caller can override this by also
    // passing collectionName via the closure-aware wrapper.
    let imported = 0, skipped = 0
    const errors: string[] = []
    skipped = records.length
    errors.push('No importer implemented for this collection')
    return { imported, skipped, errors }
  },
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_DATA)
    const body = await req.json().catch(() => ({}))
    const collection = (body.collection as string | undefined)?.trim()
    if (!collection) return fail('collection is required', 400)

    const permission = COLLECTION_PERMISSIONS[collection]
    if (!permission) return fail(`Unsupported collection "${collection}"`, 400)
    await requirePermission(permission)

    let data = body.data
    if (typeof data === 'string') {
      try { data = JSON.parse(data) } catch { return fail('Invalid JSON in data field', 400) }
    }
    const records = Array.isArray(data) ? data : (data ? [data] : [])
    if (records.length === 0) return fail('No records to import', 400)
    if (records.length > 50_000) return fail('Too many records (max 50,000)', 400)

    const importer = IMPORTERS[collection]
    if (!importer) {
      const result = await IMPORTERS.generic(records)
      return ok({ collection, ...result, errors: [`No importer implemented for collection "${collection}"`, ...result.errors] })
    }
    const result = await importer(records)
    return ok({ collection, ...result })
  } catch (e) {
    return mapErr(e)
  }
}
