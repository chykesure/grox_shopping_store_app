// GET /api/sales/[invoiceNumber] — fetch sale by invoice number, with customer/cashier info
// FIXED: handles double-encoded items + enriches with product names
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

    // ===== FIX: parse double-encoded items =====
    let items: any[] = []
    try {
      const parsed = JSON.parse(sale.items)
      if (Array.isArray(parsed)) {
        // Each element might be a JSON string (double-encoded)
        items = parsed.map((item: any) => {
          if (typeof item === 'string') {
            try { return JSON.parse(item) } catch { return null }
          }
          return item
        }).filter(Boolean)
      } else {
        items = parsed
      }
    } catch { items = [] }

    // ===== Enrich items with product names =====
    const productIds = items.map((it: any) => it.productId).filter(Boolean) as string[]
    if (productIds.length > 0) {
      const products = await db.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, sku: true },
      })
      const productMap = new Map(products.map(p => [p.id, p]))
      for (const it of items) {
        if (!it.productName && it.productId) {
          const p = productMap.get(it.productId)
          if (p) {
            it.productName = p.name
            if (!it.sku) it.sku = p.sku
          } else {
            it.productName = `Product ${it.productId.slice(-6)}`
          }
        }
      }
    }

    // ===== Fetch customer =====
    let customer: any = null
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

    // ===== Fetch cashier =====
    let cashier: any = null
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