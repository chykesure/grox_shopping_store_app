// POST /api/assets/[id]/depreciate
// Apply one period (year) of straight-line depreciation.
//   depreciation = (purchaseCost - salvageValue) / usefulLife
// Reduces currentValue (not below salvageValue) and creates an AssetLog entry.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_ASSETS)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const years = Number(body.years) || 1

    const asset = await db.asset.findUnique({ where: { id } })
    if (!asset) return fail('Asset not found', 404)
    if (asset.status === 'DISPOSED') return fail('Cannot depreciate a disposed asset', 400)
    if (asset.usefulLife <= 0) return fail('Asset has no useful life set', 400)

    const annualDepreciation = (asset.purchaseCost - asset.salvageValue) / asset.usefulLife
    if (annualDepreciation <= 0) return fail('Asset has no depreciable amount (cost <= salvage)', 400)

    const totalDepreciation = annualDepreciation * years
    const newValue = Math.max(asset.salvageValue, asset.currentValue - totalDepreciation)
    const actualDepreciation = asset.currentValue - newValue

    if (actualDepreciation <= 0) {
      return fail('Asset has already reached its salvage value — no further depreciation', 400)
    }

    const result = await db.$transaction(async (tx) => {
      const updated = await tx.asset.update({
        where: { id },
        data: { currentValue: newValue },
      })
      const log = await tx.assetLog.create({
        data: {
          assetId: id,
          assetName: asset.name,
          assetTag: asset.assetTag,
          eventType: 'DEPRECIATION',
          amount: actualDepreciation,
          description: `Straight-line depreciation for ${years} year${years > 1 ? 's' : ''}`,
          recordedById: user.id,
          recordedByName: user.username,
        },
      })
      return { asset: updated, log }
    })

    return ok({
      assetId: id,
      previousValue: asset.currentValue,
      newValue,
      depreciation: actualDepreciation,
      annualDepreciation,
      remainingLife: Math.ceil((newValue - asset.salvageValue) / annualDepreciation) || 0,
      logId: result.log.id,
    })
  } catch (e) {
    return mapErr(e)
  }
}
