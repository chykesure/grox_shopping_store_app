// GET  /api/online-orders — list all orders (staff auth)
// POST /api/online-orders — admin confirms payment / changes status
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')

    const where: Record<string, unknown> = {}
    if (status && status !== 'ALL') where.status = status

    const orders = await db.onlineOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    })

    return NextResponse.json({
      data: orders.map(o => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        deliveryAddress: o.deliveryAddress,
        items: JSON.parse(o.items),
        subtotal: o.subtotal,
        deliveryFee: o.deliveryFee,
        total: o.total,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentConfirmedAt: o.paymentConfirmedAt?.toISOString() || null,
        createdAt: o.createdAt.toISOString(),
        note: o.note,
      })),
    })
  } catch (e) {
    return NextResponse.json({ error: 'Failed to load orders' }, { status: 500 })
  }
}

// POST — confirm payment or change status
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await req.json()
    const { orderId, action } = body

    if (!orderId || !action) {
      return NextResponse.json({ error: 'orderId and action are required' }, { status: 400 })
    }

    const order = await db.onlineOrder.findUnique({ where: { id: orderId } })
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })

    const now = new Date()
    let newStatus = order.status
    let updateData: Record<string, unknown> = {}

    switch (action) {
      case 'CONFIRM_PAYMENT':
        if (order.status !== 'PENDING') {
          return NextResponse.json({ error: 'Can only confirm payment for pending orders' }, { status: 400 })
        }
        newStatus = 'PAID'
        updateData = {
          status: 'PAID',
          paymentConfirmedAt: now,
          paidAt: now,
        }
        break
      case 'PROCESS':
        if (order.status !== 'PAID') {
          return NextResponse.json({ error: 'Order must be paid first' }, { status: 400 })
        }
        newStatus = 'PROCESSING'
        updateData = { status: 'PROCESSING', processedAt: now }
        break
      case 'SHIP':
        if (order.status !== 'PROCESSING') {
          return NextResponse.json({ error: 'Order must be processing first' }, { status: 400 })
        }
        newStatus = 'SHIPPED'
        updateData = { status: 'SHIPPED', shippedAt: now }
        break
      case 'DELIVER':
        if (order.status !== 'SHIPPED') {
          return NextResponse.json({ error: 'Order must be shipped first' }, { status: 400 })
        }
        newStatus = 'DELIVERED'
        updateData = { status: 'DELIVERED', deliveredAt: now }
        break
      case 'CANCEL':
        newStatus = 'CANCELLED'
        updateData = { status: 'CANCELLED', cancelledAt: now }
        break
      default:
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    // Update order
    await db.onlineOrder.update({ where: { id: orderId }, data: updateData })

    // Create tracking entry
    await db.orderTracking.create({
      data: {
        orderId: order.id,
        status: newStatus,
        note: `Status changed to ${newStatus} by ${user.username}`,
        updatedBy: user.id,
      },
    })

    // If confirming payment — sync stock + create Sale + LedgerEntry
    if (action === 'CONFIRM_PAYMENT') {
      const items = JSON.parse(order.items) as Array<{
        productId: string
        productName: string
        sku: string
        quantity: number
        price: number
        subtotal: number
      }>

      // Create Sale record (same as POS)
      const sale = await db.sale.create({
        data: {
          invoiceNumber: order.orderNumber,
          items: JSON.stringify(items.map(i => ({
            productId: i.productId,
            productName: i.productName,
            quantity: i.quantity,
            price: i.price,
            costPrice: 0,
            subtotal: i.subtotal,
          }))),
          subtotal: order.subtotal,
          discount: 0,
          total: order.total,
          paymentMode: 'ONLINE',
          customerName: order.customerName,
          status: 'COMPLETED',
          note: `Online order: ${order.orderNumber}`,
        },
      })

      // Link sale to online order
      await db.onlineOrder.update({ where: { id: orderId }, data: { saleId: sale.id } })

      // Create LedgerEntry for each item + update stock
      for (const item of items) {
        const stock = await db.stock.findFirst({
          where: { productId: item.productId },
          orderBy: { updatedAt: 'desc' },
        })
        const newBalance = (stock?.stockBalance ?? 0) - item.quantity

        if (stock) {
          await db.stock.update({
            where: { id: stock.id },
            data: {
              quantity: Math.max(0, newBalance),
              stockBalance: Math.max(0, newBalance),
            },
          })
        }

        await db.ledgerEntry.create({
          data: {
            productId: item.productId,
            productName: item.productName,
            sku: item.sku || '',
            type: 'SALE',
            quantityIn: 0,
            quantityOut: item.quantity,
            balanceAfter: Math.max(0, newBalance),
            costPrice: 0,
            sellingPrice: item.price,
            referenceType: 'online-order',
            referenceNumber: order.orderNumber,
            note: `Online order: ${order.orderNumber}`,
            recordedBy: user.id,
            recordedByName: user.username,
          },
        })
      }
    }

    return NextResponse.json({ data: { status: newStatus } })
  } catch (e) {
    console.error('[online-orders POST]', e)
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 })
  }
}