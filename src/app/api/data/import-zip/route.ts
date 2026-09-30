// POST /api/data/import-zip
// Accepts a multipart/form-data upload with a single "file" field containing a ZIP file.
// The ZIP should contain <collection>.json files (one per collection).
// Imports each file using the same logic as /api/data/import.
import { NextRequest, NextResponse } from 'next/server'
import JSZip from 'jszip'
import { db } from '@/lib/db'
import { requirePermission, hashPassword } from '@/lib/auth'
import {
  PERMISSIONS, hasPermission,
} from '@/lib/constants'
import { toNumber, toInt, toDate } from '@/lib/api'

interface ImportResult { imported: number; skipped: number; errors: string[] }

const IMPORTERS: Record<string, (records: any[]) => Promise<ImportResult>> = {
  categories: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const c of records) {
      try {
        const name = (c.name || '').toString().trim()
        if (!name) { skipped++; continue }
        await db.category.upsert({
          where: { name }, update: {},
          create: { name, description: c.description || null },
        })
        imported++
      } catch (e) { skipped++; errors.push(`Category "${c.name}": ${(e as Error).message}`) }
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
          where: { sku }, update: {},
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
      } catch (e) { skipped++; errors.push(`Product "${p.name}": ${(e as Error).message}`) }
    }
    return { imported, skipped, errors }
  },
  users: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    const seenEmails = new Set<string>()
    for (const u of records) {
      try {
        let email = (u.email || '').toString().trim()
        const username = (u.username || '').toString().trim()
        if (!email.includes('@')) email = `${email || username}@imported.local`
        if (seenEmails.has(email.toLowerCase())) { skipped++; continue }
        seenEmails.add(email.toLowerCase())
        await db.user.upsert({
          where: { email }, update: {},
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
      } catch (e) { skipped++; errors.push(`User ${u.email}: ${(e as Error).message}`) }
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
          where: { code }, update: {},
          create: {
            code, name: a.name || code,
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
      } catch (e) { skipped++; errors.push(`Account "${a.code}": ${(e as Error).message}`) }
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
          where: { assetTag }, update: {},
          create: {
            assetTag, name,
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
      } catch (e) { skipped++; errors.push(`Asset "${a.assetTag}": ${(e as Error).message}`) }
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
          where: { name }, update: {},
          create: { name, description: d.description || null, headName: d.headName || null },
        })
        imported++
      } catch (e) { skipped++; errors.push(`Department "${d.name}": ${(e as Error).message}`) }
    }
    return { imported, skipped, errors }
  },
  suppliers: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const s of records) {
      try {
        const name = (s.name || '').toString().trim()
        if (!name) { skipped++; continue }
        await db.supplier.upsert({
          where: { name }, update: {},
          create: {
            name, email: s.email || null, phone: s.phone || null, address: s.address || null,
            openingBalance: toNumber(s.openingBalance),
            currentBalance: toNumber(s.currentBalance || s.openingBalance),
            isActive: s.isActive !== false,
          },
        })
        imported++
      } catch (e) { skipped++; errors.push(`Supplier "${s.name}": ${(e as Error).message}`) }
    }
    return { imported, skipped, errors }
  },
  customers: async (records) => {
    let imported = 0, skipped = 0
    const errors: string[] = []
    for (const c of records) {
      try {
        const name = (c.name || '').toString().trim()
        const phone = (c.phone || `0000-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).toString().trim()
        if (!name) { skipped++; continue }
        await db.customer.upsert({
          where: { phone }, update: {},
          create: {
            name, phone,
            email: c.email || null,
            address: c.address || null,
            openingBalance: toNumber(c.openingBalance),
            currentBalance: toNumber(c.currentBalance || c.openingBalance),
            creditLimit: toNumber(c.creditLimit),
            loyaltyPoints: toInt(c.loyaltyPoints),
            tier: c.tier || 'Bronze',
            isActive: c.isActive !== false,
          },
        })
        imported++
      } catch (e) { skipped++; errors.push(`Customer "${c.name}": ${(e as Error).message}`) }
    }
    return { imported, skipped, errors }
  },
}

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

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_DATA)
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) {
      return NextResponse.json({ error: 'No file uploaded. Use field name "file".' }, { status: 400 })
    }
    if (!file.name.toLowerCase().endsWith('.zip')) {
      return NextResponse.json({ error: 'File must be a .zip archive' }, { status: 400 })
    }

    const arrayBuf = await file.arrayBuffer()
    const zip = await JSZip.loadAsync(arrayBuf)
    const results: Array<{ collection: string; imported: number; skipped: number; errors: string[] }> = []

    for (const [filename, entry] of Object.entries(zip.files)) {
      // skip directories and meta files
      if (entry.dir) continue
      if (filename.startsWith('_') || filename.startsWith('.')) continue
      const collection = filename.replace(/\.json$/i, '').replace(/^.*\//, '')
      if (!collection) continue

      const permission = COLLECTION_PERMISSIONS[collection]
      if (!permission) {
        results.push({ collection, imported: 0, skipped: 0, errors: [`Unknown collection "${collection}"`] })
        continue
      }
      if (!hasPermission(user.role, permission)) {
        results.push({ collection, imported: 0, skipped: 0, errors: [`Permission denied for ${collection}`] })
        continue
      }

      const text = await entry.async('string')
      let parsed: any
      try { parsed = JSON.parse(text) }
      catch (e) {
        results.push({ collection, imported: 0, skipped: 0, errors: [`Invalid JSON: ${(e as Error).message}`] })
        continue
      }
      const records = Array.isArray(parsed) ? parsed : [parsed]
      if (records.length === 0) {
        results.push({ collection, imported: 0, skipped: 0, errors: [] })
        continue
      }

      const importer = IMPORTERS[collection]
      if (!importer) {
        results.push({ collection, imported: 0, skipped: records.length, errors: [`No importer for "${collection}"`] })
        continue
      }
      const r = await importer(records)
      results.push({ collection, ...r })
    }

    const totalImported = results.reduce((s, r) => s + r.imported, 0)
    const totalSkipped = results.reduce((s, r) => s + r.skipped, 0)
    return NextResponse.json({
      data: {
        totalImported,
        totalSkipped,
        files: results,
      },
    })
  } catch (e) {
    const msg = (e as Error).message
    const status = msg === 'UNAUTHENTICATED' ? 401 : msg === 'FORBIDDEN' ? 403 : 500
    return NextResponse.json({ error: msg }, { status })
  }
}
