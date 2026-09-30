// GET /api/audit/transactions
// Returns a unified transaction log across all tables:
//   sale, purchase, return, stock (movement), journal, payroll, asset
// Supports ?type=, ?startDate=, ?endDate=, ?page=, ?pageSize= for pagination.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange, toInt } from '@/lib/api'

interface UnifiedTxn {
  id: string
  type: 'SALE' | 'PURCHASE' | 'RETURN' | 'STOCK' | 'JOURNAL' | 'PAYROLL' | 'ASSET'
  reference: string
  description: string
  amount: number
  actor: string | null
  createdAt: string
  meta: Record<string, unknown>
}

async function fetchSales(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.createdAt = dateRange(start, end)!
  const rows = await db.sale.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 5000,
    select: { id: true, invoiceNumber: true, total: true, paymentMode: true, status: true, cashierName: true, customerName: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'SALE' as const,
    reference: r.invoiceNumber,
    description: `Sale · ${r.paymentMode}${r.customerName ? ` · ${r.customerName}` : ''}`,
    amount: r.total,
    actor: r.cashierName,
    createdAt: r.createdAt.toISOString(),
    meta: { paymentMode: r.paymentMode, status: r.status, customer: r.customerName },
  }))
}

async function fetchPurchases(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.createdAt = dateRange(start, end)!
  const rows = await db.purchase.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 1000,
    select: { id: true, reference: true, total: true, status: true, supplierName: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'PURCHASE' as const,
    reference: r.reference,
    description: `Purchase · ${r.supplierName}`,
    amount: r.total,
    actor: null,
    createdAt: r.createdAt.toISOString(),
    meta: { status: r.status, supplier: r.supplierName },
  }))
}

async function fetchReturns(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.createdAt = dateRange(start, end)!
  const rows = await db.salesReturn.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 1000,
    select: { id: true, invoiceNumber: true, totalRefund: true, refundMethod: true, processedByName: true, reason: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'RETURN' as const,
    reference: r.invoiceNumber,
    description: `Return · ${r.refundMethod}${r.reason ? ` · ${r.reason}` : ''}`,
    amount: r.totalRefund,
    actor: r.processedByName,
    createdAt: r.createdAt.toISOString(),
    meta: { refundMethod: r.refundMethod, reason: r.reason },
  }))
}

async function fetchStockMovements(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.createdAt = dateRange(start, end)!
  const rows = await db.ledgerEntry.findMany({
    where: { ...where, AND: [{ OR: [{ quantityIn: { gt: 0 } }, { quantityOut: { gt: 0 } }] }, { costPrice: { gt: 0 } }] },
    orderBy: { createdAt: 'desc' },
    take: 5000,
    select: { id: true, type: true, productName: true, sku: true, quantityIn: true, quantityOut: true, costPrice: true, balanceAfter: true, referenceNumber: true, recordedByName: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'STOCK' as const,
    reference: r.referenceNumber || r.sku,
    description: `${r.type} · ${r.productName}`,
    amount: r.costPrice * (r.quantityIn || r.quantityOut || 0),
    actor: r.recordedByName,
    createdAt: r.createdAt.toISOString(),
    meta: { type: r.type, qtyIn: r.quantityIn, qtyOut: r.quantityOut, balance: r.balanceAfter },
  }))
}

async function fetchJournals(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.createdAt = dateRange(start, end)!
  const rows = await db.journalEntry.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 1000,
    select: { id: true, entryNumber: true, totalDebit: true, totalCredit: true, description: true, postedByName: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'JOURNAL' as const,
    reference: r.entryNumber,
    description: r.description || 'Journal entry',
    amount: r.totalDebit,
    actor: r.postedByName,
    createdAt: r.createdAt.toISOString(),
    meta: { debit: r.totalDebit, credit: r.totalCredit },
  }))
}

async function fetchPayroll(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { paidDate?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.paidDate = dateRange(start, end)!
  const rows = await db.payrollRecord.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 1000,
    select: { id: true, employeeName: true, employeeNo: true, payPeriod: true, netPay: true, status: true, processedByName: true, paidDate: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'PAYROLL' as const,
    reference: r.employeeNo,
    description: `Payroll · ${r.employeeName} · ${r.payPeriod}`,
    amount: r.netPay,
    actor: r.processedByName,
    createdAt: r.createdAt.toISOString(),
    meta: { period: r.payPeriod, status: r.status, paidDate: r.paidDate.toISOString() },
  }))
}

async function fetchAssets(start?: Date, end?: Date): Promise<UnifiedTxn[]> {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {}
  if (start || end) where.createdAt = dateRange(start, end)!
  const rows = await db.assetLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 1000,
    select: { id: true, eventType: true, assetName: true, assetTag: true, amount: true, description: true, recordedByName: true, createdAt: true },
  })
  return rows.map(r => ({
    id: r.id,
    type: 'ASSET' as const,
    reference: r.assetTag,
    description: `${r.eventType} · ${r.assetName}${r.description ? ` · ${r.description}` : ''}`,
    amount: r.amount,
    actor: r.recordedByName,
    createdAt: r.createdAt.toISOString(),
    meta: { eventType: r.eventType, assetName: r.assetName },
  }))
}

const FETCHERS = {
  SALE: fetchSales,
  PURCHASE: fetchPurchases,
  RETURN: fetchReturns,
  STOCK: fetchStockMovements,
  JOURNAL: fetchJournals,
  PAYROLL: fetchPayroll,
  ASSET: fetchAssets,
}

const VALID_TYPES = Object.keys(FETCHERS)

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.AUDIT_VIEW)
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type')?.trim().toUpperCase() || ''
    const start = toDate(searchParams.get('start'))
    const end = toDate(searchParams.get('end'))
    const page = Math.max(1, toInt(searchParams.get('page'), 1))
    const pageSize = Math.min(200, Math.max(10, toInt(searchParams.get('pageSize'), 50)))

    // Fetch in parallel
    const typesToFetch = type && VALID_TYPES.includes(type) ? [type] : VALID_TYPES
    const results = await Promise.all(typesToFetch.map(t => (FETCHERS as any)[t](start, end)))
    const all: UnifiedTxn[] = results.flat().sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )

    const total = all.length
    const totalPages = Math.max(1, Math.ceil(total / pageSize))
    const startIdx = (page - 1) * pageSize
    const pageItems = all.slice(startIdx, startIdx + pageSize)

    return ok({
      transactions: pageItems,
      pagination: { page, pageSize, total, totalPages },
      types: VALID_TYPES,
    })
  } catch (e) {
    return mapErr(e)
  }
}
