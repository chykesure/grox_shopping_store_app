// POST /api/shop/orders — create order (requires customer login)
// GET  /api/shop/orders?orderNumber=XXX — track order by number
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCustomer } from '@/lib/shop-auth'

const DELIVERY_FEE = 1000

export async function POST(req: NextRequest) {
  try {
    const customer = await getCurrentCustomer()
    if (!customer) {
      return NextResponse.json({ error: 'Please login to place an order' }, { status: 401 })
    }

    const body = await req.json()
    const items = body.items // [{ productId, quantity, price }]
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
    const total = subtotal + DELIVERY_FEE

    // Generate order number
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const count = await db.onlineOrder.count()
    const orderNumber = `ORD-${dateStr}-${String(count + 1).padStart(3, '0')}`

    // Create order
    const order = await db.onlineOrder.create({
      data: {
        orderNumber,
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: customer.phone,
        customerEmail: customer.email,
        deliveryAddress,
        items: JSON.stringify(orderItems),
        subtotal,
        deliveryFee: DELIVERY_FEE,
        total,
        paymentMethod,
        note,
        status: 'PENDING',
      },
    })

    // Create tracking entry
    await db.orderTracking.create({
      data: {
        orderId: order.id,
        status: 'PENDING',
        note: 'Order placed by customer',
        updatedBy: 'system',
      },
    })

    return NextResponse.json({
      data: {
        orderNumber: order.orderNumber,
        total: order.total,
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

// Track order by order number (public — customer can track without login)
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const orderNumber = searchParams.get('orderNumber')

    if (!orderNumber) {
      return NextResponse.json({ error: 'Order number is required' }, { status: 400 })
    }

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
  } catch (e) {
    console.error('[shop/orders GET]', e)
    return NextResponse.json({ error: 'Failed to load order' }, { status: 500 })
  }
}