// GET /api/online-orders/count — returns count of pending online orders
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { ok, mapErr } from '@/lib/api'

export async function GET(_req: NextRequest) {
  try {
    await requireUser()

    const pending = await db.onlineOrder.count({
      where: {
        status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING'] },
      },
    })

    return ok({ pending })
  } catch (e) {
    return mapErr(e)
  }
}