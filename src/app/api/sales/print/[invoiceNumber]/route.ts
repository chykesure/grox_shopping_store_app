// GET /api/sales/print/[invoiceNumber] — returns sale data formatted for receipt printing
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS, DEFAULT_STORE } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'
import type { SaleItem, PaymentMode, SaleStatus } from '@/lib/types'

interface Params { params: Promise<{ invoiceNumber: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.POS_RECEIPT_PRINT)
    const { invoiceNumber } = await params
    const sale = await db.sale.findUnique({ where: { invoiceNumber } })
    if (!sale) return fail('Sale not found', 404)

    let items: SaleItem[] = []
    try { items = JSON.parse(sale.items) as SaleItem[] } catch { items = [] }

    const company = await db.company.findUnique({ where: { id: 'company-singleton' } })
    const storeName = company?.name || DEFAULT_STORE.name
    const storeAddress = company?.address || DEFAULT_STORE.address
    const storePhone = company?.phone || DEFAULT_STORE.phone
    const storeEmail = company?.email || DEFAULT_STORE.email
    const currencySymbol = company?.currencySymbol || DEFAULT_STORE.currencySymbol
    const receiptFooter = company?.receiptFooter || DEFAULT_STORE.receiptFooter
    const taxRate = company?.taxRate || 0

    const subtotal = sale.subtotal
    const tax = subtotal * taxRate
    const discount = sale.discount
    const total = sale.total

    return ok({
      sale: {
        id: sale.id,
        invoiceNumber: sale.invoiceNumber,
        items,
        subtotal,
        discount,
        tax,
        total,
        paymentMode: sale.paymentMode as PaymentMode,
        customerId: sale.customerId,
        customerName: sale.customerName,
        cashierId: sale.cashierId,
        cashierName: sale.cashierName,
        status: sale.status as SaleStatus,
        note: sale.note,
        createdAt: sale.createdAt.toISOString(),
      },
      store: {
        name: storeName,
        address: storeAddress,
        phone: storePhone,
        email: storeEmail,
        currencySymbol,
        receiptFooter,
        taxRate,
      },
      lines: items.map((i) => ({
        name: i.productName,
        sku: i.sku,
        qty: i.type === 'WHOLESALE' && i.packCount ? `${i.packCount} pack(s)` : `${i.quantity} pc(s)`,
        unitPrice: i.price,
        subtotal: i.subtotal,
        type: i.type,
      })),
    })
  } catch (e) {
    return mapErr(e)
  }
}
