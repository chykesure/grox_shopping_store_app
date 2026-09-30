// POST /api/assets/[id]/dispose
// Mark an asset as disposed. Optionally record a sale price.
//   body: { salePrice?, method: 'SOLD' | 'SCRAPPED' | 'DONATED' | 'LOST', note? }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

const VALID_METHODS = ['SOLD', 'SCRAPPED', 'DONATED', 'LOST']

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_ASSETS)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const method = ((body.method as string | undefined) || 'SCRAPPED').toUpperCase()
    if (!VALID_METHODS.includes(method)) {
      return fail(`Method must be one of ${VALID_METHODS.join(', ')}`, 400)
    }
    const salePrice = toNumber(body.salePrice)
    const note = (body.note as string | undefined)?.trim() || null

    const asset = await db.asset.findUnique({ where: { id } })
    if (!asset) return fail('Asset not found', 404)
    if (asset.status === 'DISPOSED') return fail('Asset already disposed', 400)

    const gainOrLoss = salePrice - asset.currentValue

    const result = await db.$transaction(async (tx) => {
      const updated = await tx.asset.update({
        where: { id },
        data: {
          status: 'DISPOSED',
          // If sold, update currentValue to the sale price for clarity
          currentValue: method === 'SOLD' ? salePrice : asset.currentValue,
        },
      })
      const log = await tx.assetLog.create({
        data: {
          assetId: id,
          assetName: asset.name,
          assetTag: asset.assetTag,
          eventType: `DISPOSED_${method}`,
          amount: salePrice,
          description: note || `Disposed via ${method}${method === 'SOLD' ? ` (gain/loss: ${gainOrLoss >= 0 ? '+' : ''}${gainOrLoss.toFixed(2)})` : ''}`,
          recordedById: user.id,
          recordedByName: user.username,
        },
      })
      return { asset: updated, log }
    })

    return ok({
      assetId: id,
      status: 'DISPOSED',
      method,
      salePrice,
      bookValue: asset.currentValue,
      gainOrLoss,
      logId: result.log.id,
    })
  } catch (e) {
    return mapErr(e)
  }
}
