// Grox Supermarket — Data Import API
// POST /api/import/[table]
// Accepts a JSON file upload and imports records into the specified table.
// Supports: products, categories, suppliers, customers, sales, returns, stocks, ledgers, users
//
// Body: multipart/form-data with field "file" containing a JSON file
// (either an array of records, or a Mongo export with .toArray() format)
//
// Returns: { imported: number, skipped: number, errors: string[] }

import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { db } from '@/lib/db'
import { PERMISSIONS } from '@/lib/constants'
import { scryptSync, randomBytes } from 'crypto'

function unwrapOid(v: any): string | null {
  if (!v) return null
  if (typeof v === 'string') return v
  if (typeof v === 'object' && v.$oid) return v.$oid
  return null
}

function unwrapDate(v: any): Date | null {
  if (!v) return null
  if (v instanceof Date) return v
  if (typeof v === 'string') {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }
  if (typeof v === 'object' && v.$date) {
    const d = new Date(v.$date)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

function toNum(v: any, fallback = 0): number {
  if (v === null || v === undefined) return fallback
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback
  if (typeof v === 'string') {
    const n = parseFloat(v)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

function toInt(v: any, fallback = 0): number {
  return Math.trunc(toNum(v, fallback))
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

function normalizePaymentMode(mode: any): string {
  if (!mode) return 'CASH'
  const s = mode.toString().toUpperCase().replace(/\s+/g, '_').replace('-', '_')
  const valid = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'POS', 'CREDIT', 'CARD', 'STORE_CREDIT']
  return valid.includes(s) ? s : 'CASH'
}

function normalizeRole(role: any): string {
  if (!role) return 'CASHIER'
  const s = role.toString().toUpperCase().replace('-', '_').replace(/\s+/g, '_')
  const valid = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER']
  return valid.includes(s) ? s : 'CASHIER'
}

interface ImportResult { imported: number; skipped: number; errors: string[] }

async function importCategories(records: any[]): Promise<ImportResult> {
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
}

async function importSuppliers(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []
  for (const s of records) {
    try {
      const name = (s.name || '').toString().trim()
      if (!name) { skipped++; continue }
      await db.supplier.upsert({
        where: { name },
        update: {},
        create: {
          name,
          email: s.email || null,
          phone: s.phone || null,
          address: s.address || null,
          openingBalance: toNum(s.openingBalance),
          currentBalance: toNum(s.currentBalance),
          isActive: s.isActive !== false,
        },
      })
      imported++
    } catch (e) {
      skipped++; errors.push(`Supplier "${s.name}": ${(e as Error).message}`)
    }
  }
  return { imported, skipped, errors }
}

async function importCustomers(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []
  for (const c of records) {
    try {
      const name = (c.name || '').toString().trim()
      const phone = (c.phone || `0000-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).toString().trim()
      if (!name) { skipped++; continue }
      const customer = await db.customer.upsert({
        where: { phone },
        update: {},
        create: {
          name, phone,
          email: c.email || null,
          address: c.address || null,
          openingBalance: toNum(c.openingBalance),
          currentBalance: toNum(c.currentBalance || c.openingBalance),
          creditLimit: toNum(c.creditLimit),
          loyaltyPoints: toInt(c.loyaltyPoints),
          tier: c.tier || 'Bronze',
          isActive: c.isActive !== false,
          notes: c.notes || null,
        },
      })
      if (customer.openingBalance > 0) {
        const existing = await db.customerLedgerEntry.findFirst({
          where: { customerId: customer.id, type: 'OPENING' },
        })
        if (!existing) {
          await db.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              customerName: customer.name,
              type: 'OPENING',
              description: 'Opening balance (imported)',
              debit: customer.openingBalance,
              credit: 0,
              balanceAfter: customer.openingBalance,
              recordedByName: 'Import',
            },
          })
        }
      }
      imported++
    } catch (e) {
      skipped++; errors.push(`Customer "${c.name}": ${(e as Error).message}`)
    }
  }
  return { imported, skipped, errors }
}

async function importProducts(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []
  for (const p of records) {
    try {
      const name = (p.name || '').toString().trim()
      const sku = (p.sku || `PRD-${Date.now().toString(36)}`).toString().trim()
      if (!name) { skipped++; continue }

      let categoryId: string | null = null
      if (p.category) {
        const catName = typeof p.category === 'string' ? p.category : (p.category.name || p.category.toString())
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
          costPrice: toNum(p.costPrice),
          markup: toNum(p.markup),
          sellingPrice: toNum(p.sellingPrice),
          wholesalePrice: toNum(p.wholesalePrice),
          wholesalePackSize: toInt(p.wholesalePack || p.wholesalePackSize, 1),
          image: p.image || null,
          minQty: toInt(p.minQty),
          maxQty: toInt(p.maxQty),
          expiryDate: unwrapDate(p.expiryDate),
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
}

async function importStocks(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []
  const merged = new Map<string, any>()

  for (const s of records) {
    const productName = (s.productName || '').toString()
    const sku = (s.sku || '').toString()
    const key = sku || productName
    if (!key) { skipped++; continue }

    const existing = merged.get(key)
    const qty = toInt(s.quantity)
    const cost = toNum(s.costPrice)
    const sell = toNum(s.sellingPrice)

    if (existing) {
      existing.quantity += qty
      existing.stockBalance += toInt(s.stockBalance || s.quantity)
      existing.costPrice = cost || existing.costPrice
      existing.sellingPrice = sell || existing.sellingPrice
    } else {
      merged.set(key, {
        productName, sku,
        quantity: qty,
        stockBalance: toInt(s.stockBalance || s.quantity),
        costPrice: cost,
        sellingPrice: sell,
        wholesalePrice: toNum(s.wholesalePrice),
        location: s.location || null,
      })
    }
  }

  for (const s of merged.values()) {
    try {
      const product = await db.product.findUnique({ where: { sku: s.sku } })
      if (!product) {
        skipped++
        errors.push(`Stock "${s.productName}": product not found (sku ${s.sku})`)
        continue
      }
      await db.stock.upsert({
        where: { productId: product.id },
        update: {
          quantity: s.quantity,
          stockBalance: s.stockBalance,
          costPrice: s.costPrice,
          sellingPrice: s.sellingPrice,
          wholesalePrice: s.wholesalePrice || product.wholesalePrice,
        },
        create: {
          productId: product.id,
          productName: s.productName || product.name,
          sku: s.sku || product.sku,
          quantity: s.quantity,
          stockBalance: s.stockBalance,
          costPrice: s.costPrice,
          sellingPrice: s.sellingPrice,
          wholesalePrice: s.wholesalePrice || product.wholesalePrice,
          location: s.location,
        },
      })
      imported++
    } catch (e) {
      skipped++; errors.push(`Stock "${s.productName}": ${(e as Error).message}`)
    }
  }
  return { imported, skipped, errors }
}

async function importSales(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []

  records.sort((a, b) => {
    const da = unwrapDate(a.createdAt || a.date)
    const db2 = unwrapDate(b.createdAt || b.date)
    if (!da) return 1
    if (!db2) return -1
    return da.getTime() - db2.getTime()
  })

  const lastSale = await db.sale.findFirst({ orderBy: { invoiceNumber: 'desc' } })
  let seq = 16150
  if (lastSale) {
    const match = lastSale.invoiceNumber.match(/(\d+)$/)
    if (match) seq = parseInt(match[1], 10)
  }

  const BATCH = 500
  const batch: any[] = []

  for (const s of records) {
    seq++
    const invoiceNumber = s.invoiceNumber || `INV-${String(seq).padStart(5, '0')}`

    const items = (Array.isArray(s.items) ? s.items : []).map((it: any) => ({
      productId: unwrapOid(it.productId) || it.productId || '',
      productName: it.productName || '',
      sku: it.sku || '',
      quantity: toInt(it.quantity),
      price: toNum(it.price),
      subtotal: toNum(it.subtotal) || (toInt(it.quantity) * toNum(it.price)),
      type: (it.type || 'retail').toString().toUpperCase(),
    }))

    batch.push({
      invoiceNumber,
      items: JSON.stringify(items),
      subtotal: toNum(s.subtotal) || items.reduce((sum: number, it: any) => sum + (it.subtotal || 0), 0),
      discount: toNum(s.discount),
      total: toNum(s.total) || items.reduce((sum: number, it: any) => sum + (it.subtotal || 0), 0),
      paymentMode: normalizePaymentMode(s.paymentMode),
      customerId: null,
      customerName: s.customerName || null,
      cashierId: null,
      cashierName: s.cashier || s.cashierName || null,
      status: (s.status || 'COMPLETED').toString().toUpperCase().replace(/\s+/g, '_'),
      note: s.note || null,
      createdAt: unwrapDate(s.createdAt || s.date) || new Date(),
    })

    if (batch.length >= BATCH) {
      try {
        const result = await db.sale.createMany({ data: batch.splice(0, BATCH) })
        imported += result.count
      } catch (e) {
        skipped += BATCH
        errors.push(`Batch at ${imported}: ${(e as Error).message}`)
        batch.length = 0
      }
    }
  }
  if (batch.length > 0) {
    try {
      const result = await db.sale.createMany({ data: batch })
      imported += result.count
    } catch (e) {
      skipped += batch.length
      errors.push(`Final batch: ${(e as Error).message}`)
    }
  }

  await db.counter.upsert({
    where: { key: 'invoiceNumber' },
    update: { seq },
    create: { key: 'invoiceNumber', seq },
  })

  return { imported, skipped, errors }
}

async function importReturns(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []
  for (const r of records) {
    try {
      const invoiceNumber = r.invoiceNumber ? String(r.invoiceNumber) : null
      if (!invoiceNumber) { skipped++; continue }

      const items = (Array.isArray(r.items) ? r.items : []).map((it: any) => ({
        productId: unwrapOid(it.productId) || it.productId || '',
        productName: it.productName || '',
        sku: it.sku || '',
        quantity: toInt(it.quantity),
        price: toNum(it.price),
        subtotal: toNum(it.subtotal) || (toInt(it.quantity) * toNum(it.price)),
        type: (it.type || 'retail').toString().toUpperCase(),
      }))

      await db.salesReturn.create({
        data: {
          saleId: unwrapOid(r.saleId) || 'unknown',
          invoiceNumber,
          items: JSON.stringify(items),
          totalRefund: toNum(r.totalRefund),
          refundMethod: normalizePaymentMode(r.refundMethod),
          processedById: null,
          processedByName: r.processedBy || null,
          reason: r.reason || null,
          createdAt: unwrapDate(r.createdAt || r.date) || new Date(),
        },
      })
      imported++
    } catch (e) {
      skipped++; errors.push(`Return ${r.invoiceNumber}: ${(e as Error).message}`)
    }
  }
  return { imported, skipped, errors }
}

async function importUsers(records: any[]): Promise<ImportResult> {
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
        where: { email },
        update: {},
        create: {
          email,
          username: username || email.split('@')[0],
          passwordHash: hashPassword(u.password || '1234'),
          role: normalizeRole(u.role?.name || u.role) as any,
          status: u.status === 'Inactive' ? 'INACTIVE' : 'ACTIVE',
          forcePasswordChange: true,
        },
      })
      imported++
    } catch (e) {
      skipped++; errors.push(`User ${u.email}: ${(e as Error).message}`)
    }
  }
  return { imported, skipped, errors }
}

async function importLedgers(records: any[]): Promise<ImportResult> {
  let imported = 0, skipped = 0
  const errors: string[] = []
  const batch: any[] = []

  for (const l of records) {
    const productName = (l.productName || '').toString()
    if (!productName) { skipped++; continue }

    const product = await db.product.findFirst({ where: { name: productName } })
    if (!product) { skipped++; errors.push(`Ledger: product "${productName}" not found`); continue }

    const type = (l.type || 'stock-in').toString().toLowerCase()
    const entryType =
      type === 'stock-in' ? 'STOCK_IN' :
      type === 'sale' ? 'SALE' :
      type === 'return' ? 'RETURN' :
      type === 'stock-out' ? 'STOCK_OUT' :
      type === 'adjustment' ? 'ADJUSTMENT' :
      'STOCK_IN'

    const qtySold = toInt(l.quantitySold || l.quantityAdded)

    batch.push({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      type: entryType,
      quantityIn: entryType === 'STOCK_IN' || entryType === 'RETURN' ? qtySold : 0,
      quantityOut: entryType === 'SALE' || entryType === 'STOCK_OUT' ? qtySold : 0,
      balanceAfter: toInt(l.balanceAfterStock || l.balanceAfter),
      costPrice: toNum(l.costPrice),
      sellingPrice: toNum(l.sellingPrice),
      referenceType: type,
      referenceNumber: l.referenceNumber || null,
      note: 'Imported via Data Import UI',
      recordedByName: 'Import',
      createdAt: unwrapDate(l.date || l.createdAt) || new Date(),
    })

    if (batch.length >= 1000) {
      try {
        const result = await db.ledgerEntry.createMany({ data: batch.splice(0, 1000) })
        imported += result.count
      } catch (e) {
        skipped += 1000
        errors.push(`Batch: ${(e as Error).message}`)
      }
    }
  }
  if (batch.length > 0) {
    try {
      const result = await db.ledgerEntry.createMany({ data: batch })
      imported += result.count
    } catch (e) {
      skipped += batch.length
      errors.push(`Final batch: ${(e as Error).message}`)
    }
  }
  return { imported, skipped, errors }
}

const TABLE_IMPORTERS: Record<string, (records: any[]) => Promise<ImportResult>> = {
  categories: importCategories,
  suppliers: importSuppliers,
  customers: importCustomers,
  products: importProducts,
  stocks: importStocks,
  sales: importSales,
  returns: importReturns,
  users: importUsers,
  ledgers: importLedgers,
}

const TABLE_PERMISSIONS: Record<string, string> = {
  categories: PERMISSIONS.CATEGORIES_MANAGE,
  suppliers: PERMISSIONS.SUPPLIERS_MANAGE,
  customers: PERMISSIONS.CUSTOMERS_MANAGE,
  products: PERMISSIONS.PRODUCTS_MANAGE,
  stocks: PERMISSIONS.INVENTORY_STOCK_IN,
  sales: PERMISSIONS.POS_CHECKOUT,
  returns: PERMISSIONS.POS_RETURNS,
  users: PERMISSIONS.USERS_MANAGE,
  ledgers: PERMISSIONS.INVENTORY_LEDGER_VIEW,
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ table: string }> }
) {
  try {
    const { table: rawTable } = await params
    const table = rawTable.toLowerCase()
    const importer = TABLE_IMPORTERS[table]
    if (!importer) {
      return NextResponse.json(
        { error: `Unsupported table "${table}". Supported: ${Object.keys(TABLE_IMPORTERS).join(', ')}` },
        { status: 400 }
      )
    }

    const permission = TABLE_PERMISSIONS[table]
    await requirePermission(permission)

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) {
      return NextResponse.json({ error: 'No file uploaded. Use field name "file".' }, { status: 400 })
    }

    const text = await file.text()
    let parsed: any
    try {
      parsed = JSON.parse(text)
    } catch (e) {
      return NextResponse.json({ error: `Invalid JSON: ${(e as Error).message}` }, { status: 400 })
    }

    const records = Array.isArray(parsed) ? parsed : [parsed]
    if (records.length === 0) {
      return NextResponse.json({ error: 'File contains no records' }, { status: 400 })
    }

    if (records.length > 50_000) {
      return NextResponse.json({ error: `Too many records (${records.length}). Max 50,000 per upload.` }, { status: 400 })
    }

    const result = await importer(records)
    return NextResponse.json({ data: { table, ...result } })
  } catch (e) {
    const msg = (e as Error).message
    if (msg === 'UNAUTHENTICATED') {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    if (msg === 'FORBIDDEN') {
      return NextResponse.json({ error: 'You do not have permission to import this table' }, { status: 403 })
    }
    console.error('[import] error:', e)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_MANAGE)
    const counts = {
      categories: await db.category.count(),
      suppliers: await db.supplier.count(),
      customers: await db.customer.count(),
      products: await db.product.count(),
      stocks: await db.stock.count(),
      sales: await db.sale.count(),
      returns: await db.salesReturn.count(),
      users: await db.user.count(),
      ledgers: await db.ledgerEntry.count(),
    }
    return NextResponse.json({ data: counts })
  } catch (e) {
    const msg = (e as Error).message
    const status = msg === 'UNAUTHENTICATED' ? 401 : msg === 'FORBIDDEN' ? 403 : 500
    return NextResponse.json({ error: msg }, { status })
  }
}
