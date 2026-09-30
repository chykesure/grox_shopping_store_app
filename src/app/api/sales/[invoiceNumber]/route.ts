// GET /api/sales/[invoiceNumber] — fetch sale by invoice number, with customer/cashier info
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'
import type { SaleItem, PaymentMode, SaleStatus } from '@/lib/types'

interface Params { params: Promise<{ invoiceNumber: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_SALES)
    const { invoiceNumber } = await params
    const sale = await db.sale.findUnique({ where: { invoiceNumber } })
    if (!sale) return fail('Sale not found', 404)

    let items: SaleItem[] = []
    try { items = JSON.parse(sale.items) as SaleItem[] } catch { items = [] }

    let customer = null
    if (sale.customerId) {
      const c = await db.customer.findUnique({ where: { id: sale.customerId } })
      if (c) {
        customer = {
          id: c.id,
          name: c.name,
          phone: c.phone,
          email: c.email,
          currentBalance: c.currentBalance,
          tier: c.tier,
          loyaltyPoints: c.loyaltyPoints,
        }
      }
    }

    let cashier = null
    if (sale.cashierId) {
      const u = await db.user.findUnique({ where: { id: sale.cashierId } })
      if (u) {
        cashier = { id: u.id, username: u.username, email: u.email, role: u.role }
      }
    }

    return ok({
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      items,
      subtotal: sale.subtotal,
      discount: sale.discount,
      total: sale.total,
      paymentMode: sale.paymentMode as PaymentMode,
      customerId: sale.customerId,
      customerName: sale.customerName,
      cashierId: sale.cashierId,
      cashierName: sale.cashierName,
      status: sale.status as SaleStatus,
      note: sale.note,
      createdAt: sale.createdAt.toISOString(),
      updatedAt: sale.updatedAt.toISOString(),
      customer,
      cashier,
    })
  } catch (e) {
    return mapErr(e)
  }
}
