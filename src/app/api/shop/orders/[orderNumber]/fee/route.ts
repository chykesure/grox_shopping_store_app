// PATCH /api/shop/orders/[orderNumber]/fee — update delivery fee (cashier/admin only)
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orderNumber: string }> }
) {
  try {
    await requireUser()

    const { orderNumber } = await params
    const body = await req.json()
    const deliveryFee = Math.max(0, Number(body.deliveryFee))

    if (isNaN(deliveryFee)) {
      return NextResponse.json({ error: 'Invalid delivery fee' }, { status: 400 })
    }

    const order = await db.onlineOrder.findUnique({ where: { orderNumber } })
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // Recalculate total with new delivery fee
    const total = order.subtotal + deliveryFee

    const updated = await db.onlineOrder.update({
      where: { orderNumber },
      data: { deliveryFee, total },
    })

    return NextResponse.json({
      data: {
        orderNumber: updated.orderNumber,
        deliveryFee: updated.deliveryFee,
        total: updated.total,
      },
    })
  } catch (e) {
    console.error('[shop/orders/fee PATCH]', e)
    return NextResponse.json({ error: 'Failed to update delivery fee' }, { status: 500 })
  }
}