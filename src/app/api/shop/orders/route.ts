// POST /api/shop/orders — create order (requires customer login)
// GET  /api/shop/orders?orderNumber=XXX — track order by number (PUBLIC)
// GET  /api/shop/orders — get logged-in customer's orders (requires login)
// PATCH /api/shop/orders — update delivery fee (cashier/admin only)
import { NextResponse, type NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { getCurrentCustomer } from '@/lib/shop-auth'
import { requireUser } from '@/lib/auth'

export async function POST(req: NextRequest) {
  try {
    const customer = await getCurrentCustomer()
    // FIX 1a: also guard !customer.id — getCurrentCustomer() types id as string | null,
    // and Prisma where-inputs / CustomerLedgerEntry.customerId need a definite string
    if (!customer || !customer.id) {
      return NextResponse.json({ error: 'Please login to place an order' }, { status: 401 })
    }
    // FIX 1b: capture the narrowed id ONCE and use it everywhere below
    const customerId: string = customer.id

    const body = await req.json()
    const items = body.items
    const deliveryAddress = body.deliveryAddress?.trim()
    const paymentMethod = body.paymentMethod || 'BANK_TRANSFER'
    const note = body.note?.trim() || null

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 })
    }
    if (!deliveryAddress) {
      return NextResponse.json({ error: 'Delivery address is required' }, { status: 400 })
    }

    // Verify products and calculate totals
    const productIds = items.map((i: any) => i.productId).filter(Boolean)
    const products = await db.product.findMany({
      where: { id: { in: productIds }, isActive: true },
      select: { id: true, name: true, sku: true, sellingPrice: true },
    })
    const productMap = new Map(products.map(p => [p.id, p]))

    const orderItems = items.map((it: any) => {
      const product = productMap.get(it.productId)
      if (!product) return null
      const qty = Math.max(1, parseInt(it.quantity, 10) || 1)
      const price = product.sellingPrice
      return {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        price,
        subtotal: qty * price,
      }
    }).filter(Boolean)

    if (orderItems.length === 0) {
      return NextResponse.json({ error: 'No valid products in cart' }, { status: 400 })
    }

    const subtotal = orderItems.reduce((sum: number, i: any) => sum + i.subtotal, 0)

    // Delivery fee — defaults to 0, cashier sets it when processing
    const deliveryFee = body.deliveryFee ? Math.max(0, Number(body.deliveryFee)) : 0
    const total = subtotal + deliveryFee

    // FIX 2: gap-safe order number — find today's LAST order and increment it.
    // The old count() + 1 collides after any order is deleted (same bug as the invoices).
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const lastOrder = await db.onlineOrder.findFirst({
      where: { orderNumber: { startsWith: `ORD-${dateStr}-` } },
      orderBy: { orderNumber: 'desc' },
      select: { orderNumber: true },
    })
    let nextSeq = 1
    if (lastOrder?.orderNumber) {
      const m = lastOrder.orderNumber.match(/(\d+)$/)
      if (m) nextSeq = parseInt(m[1], 10) + 1
    }
    const orderNumber = `ORD-${dateStr}-${String(nextSeq).padStart(3, '0')}`

    // Get current customer balance for ledger entry
    const customerRecord = await db.customer.findUnique({
      where: { id: customerId },
      select: { currentBalance: true }
    })
    const newBalance = (customerRecord?.currentBalance || 0) + total

    // Create order + tracking entry + ledger entry in a transaction
    const order = await db.$transaction(async (tx) => {
      // 1. Create the order
      const newOrder = await tx.onlineOrder.create({
        data: {
          orderNumber,
          customerId,
          customerName: customer.name,
          customerPhone: customer.phone,
          customerEmail: customer.email,
          deliveryAddress,
          items: JSON.stringify(orderItems),
          subtotal,
          deliveryFee,
          total,
          paymentMethod,
          note,
          status: 'PENDING',
        },
      })

      // 2. Create tracking entry
      await tx.orderTracking.create({
        data: {
          orderId: newOrder.id,
          status: 'PENDING',
          note: 'Order placed by customer',
          updatedBy: 'system',
        },
      })

      // 3. Create customer ledger entry (SALE — customer owes this amount)
      await tx.customerLedgerEntry.create({
        data: {
          customerId,
          customerName: customer.name,
          type: 'SALE',
          description: `Online Order ${orderNumber}`,
          reference: orderNumber,
          referenceId: newOrder.id,
          debit: total,
          credit: 0,
          balanceAfter: newBalance,
          recordedByName: 'system',
        },
      })

      // 4. Update customer's outstanding balance
      await tx.customer.update({
        where: { id: customerId },
        data: {
          currentBalance: { increment: total },
        },
      })

      return newOrder
    })

    return NextResponse.json({
      data: {
        orderNumber: order.orderNumber,
        total: order.total,
        deliveryFee: order.deliveryFee,
        paymentMethod: order.paymentMethod,
        bankDetails: paymentMethod === 'BANK_TRANSFER' ? {
          accountName: process.env.BANK_ACCOUNT_NAME || 'GROX SHOPPING STORE',
          accountNumber: process.env.BANK_ACCOUNT_NUMBER || '5153278123',
          bankName: process.env.BANK_NAME || 'MONIE POINT',
        } : null,
      },
    })
  } catch (e) {
    console.error('[shop/orders POST]', e)
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 })
  }
}

// GET handler — does TWO things:
//   1. /api/shop/orders?orderNumber=ORD-XXX → PUBLIC order tracking (no login)
//   2. /api/shop/orders → logged-in customer's orders (login required)
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const orderNumber = searchParams.get('orderNumber')

    // --- PUBLIC: Track order by order number ---
    if (orderNumber) {
      const order = await db.onlineOrder.findUnique({
        where: { orderNumber },
      })

      if (!order) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }

      const tracking = await db.orderTracking.findMany({
        where: { orderId: order.id },
        orderBy: { createdAt: 'asc' },
      })

      return NextResponse.json({
        data: {
          orderNumber: order.orderNumber,
          status: order.status,
          items: JSON.parse(order.items),
          subtotal: order.subtotal,
          deliveryFee: order.deliveryFee,
          total: order.total,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          deliveryAddress: order.deliveryAddress,
          paymentMethod: order.paymentMethod,
          paymentConfirmedAt: order.paymentConfirmedAt?.toISOString() || null,
          createdAt: order.createdAt.toISOString(),
          paidAt: order.paidAt?.toISOString() || null,
          processedAt: order.processedAt?.toISOString() || null,
          shippedAt: order.shippedAt?.toISOString() || null,
          deliveredAt: order.deliveredAt?.toISOString() || null,
          tracking: tracking.map(t => ({
            status: t.status,
            note: t.note,
            createdAt: t.createdAt.toISOString(),
          })),
        },
      })
    }

    // --- AUTHENTICATED: Get logged-in customer's orders ---
    const customer = await getCurrentCustomer()
    // FIX 3: same guard here — without it, a session with a missing id would query
    // customerId: null and accidentally match every guest order
    if (!customer || !customer.id) {
      return NextResponse.json({ error: 'Please login to view your orders' }, { status: 401 })
    }
    const customerId: string = customer.id

    const orders = await db.onlineOrder.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentMethod: true,
        subtotal: true,
        deliveryFee: true,
        total: true,
        deliveryAddress: true,
        items: true,
        note: true,
        createdAt: true,
        paidAt: true,
        processedAt: true,
        shippedAt: true,
        deliveredAt: true,
      },
    })

    return NextResponse.json({
      data: orders.map((o) => ({
        ...o,
        items: JSON.parse(o.items),
        createdAt: o.createdAt.toISOString(),
        paidAt: o.paidAt?.toISOString() || null,
        processedAt: o.processedAt?.toISOString() || null,
        shippedAt: o.shippedAt?.toISOString() || null,
        deliveredAt: o.deliveredAt?.toISOString() || null,
      })),
    })
  } catch (e) {
    console.error('[shop/orders GET]', e)
    return NextResponse.json({ error: 'Failed to load orders' }, { status: 500 })
  }
}

// PATCH — update delivery fee or confirm payment (cashier/admin only)
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser()
    const body = await req.json()
    const { orderNumber, action, deliveryFee, status, note } = body

    if (!orderNumber) {
      return NextResponse.json({ error: 'Order number is required' }, { status: 400 })
    }

    const order = await db.onlineOrder.findUnique({ where: { orderNumber } })
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // Action: update delivery fee
    if (action === 'setFee') {
      const fee = Math.max(0, Number(deliveryFee))
      if (isNaN(fee)) {
        return NextResponse.json({ error: 'Invalid delivery fee' }, { status: 400 })
      }

      const total = order.subtotal + fee
      const updated = await db.onlineOrder.update({
        where: { orderNumber },
        data: { deliveryFee: fee, total },
      })

      return NextResponse.json({
        data: {
          orderNumber: updated.orderNumber,
          deliveryFee: updated.deliveryFee,
          total: updated.total,
        },
      })
    }

    // Action: update order status (confirm payment, ship, deliver, etc.)
    if (action === 'updateStatus') {
      const newStatus = status || order.status

      // FIX 4: type as the real Prisma input instead of Record<string, unknown> —
      // Record<string, unknown> is not assignable to Prisma's update data type
      const updateData: Prisma.OnlineOrderUpdateInput = { status: newStatus }
      if (note) updateData.note = note

      // Set timestamp fields based on status
      const now = new Date()
      if (newStatus === 'CONFIRMED' && !order.paidAt) {
        updateData.paidAt = now
        updateData.paymentConfirmedAt = now
      }
      if (newStatus === 'PROCESSING') updateData.processedAt = now
      if (newStatus === 'SHIPPED') updateData.shippedAt = now
      if (newStatus === 'DELIVERED') updateData.deliveredAt = now

      // Use transaction to update order + create ledger entry + update customer balance
      const updated = await db.$transaction(async (tx) => {
        const updatedOrder = await tx.onlineOrder.update({
          where: { orderNumber },
          data: updateData,
        })

        // Create tracking entry
        await tx.orderTracking.create({
          data: {
            orderId: order.id,
            status: newStatus,
            note: note || `Status updated to ${newStatus}`,
            updatedBy: user.username,
          },
        })

        // If confirming payment — create PAYMENT ledger entry + reduce balance
        // FIX 5: add && order.customerId, then capture the narrowed string
        if (newStatus === 'CONFIRMED' && !order.paidAt && order.customerId) {
          const customerId: string = order.customerId

          const customerRecord = await tx.customer.findUnique({
            where: { id: customerId },
            select: { currentBalance: true, name: true }
          })

          if (customerRecord) {
            const newBalance = customerRecord.currentBalance - order.total
            await tx.customerLedgerEntry.create({
              data: {
                customerId,
                customerName: customerRecord.name,
                type: 'PAYMENT',
                description: `Payment for ${order.orderNumber}`,
                reference: order.orderNumber,
                referenceId: order.id,
                debit: 0,
                credit: order.total,
                balanceAfter: newBalance,
                recordedById: user.id,
                recordedByName: user.username,
              },
            })

            await tx.customer.update({
              where: { id: customerId },
              data: { currentBalance: { decrement: order.total } },
            })
          }
        }

        return updatedOrder
      })

      return NextResponse.json({
        data: {
          orderNumber: updated.orderNumber,
          status: updated.status,
          paidAt: updated.paidAt?.toISOString() || null,
        },
      })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    console.error('[shop/orders PATCH]', e)
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 })
  }
}