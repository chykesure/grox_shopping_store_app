// GET /api/stock/[productId] — single stock record by productId
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ productId: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.INVENTORY_VIEW)
    const { productId } = await params
    const stock = await db.stock.findUnique({ where: { productId } })
    if (!stock) return fail('Stock not found for that product', 404)

    // Pull product info for minQty/maxQty/category
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { minQty: true, maxQty: true, isActive: true, categoryId: true, image: true, expiryDate: true, description: true },
    })

    return ok({
      id: stock.id,
      productId: stock.productId,
      productName: stock.productName,
      sku: stock.sku,
      supplierId: stock.supplierId,
      quantity: stock.quantity,
      stockBalance: stock.stockBalance,
      costPrice: stock.costPrice,
      sellingPrice: stock.sellingPrice,
      wholesalePrice: stock.wholesalePrice,
      location: stock.location,
      createdAt: stock.createdAt.toISOString(),
      updatedAt: stock.updatedAt.toISOString(),
      minQty: product?.minQty ?? 0,
      maxQty: product?.maxQty ?? 0,
      isActive: product?.isActive ?? true,
      categoryId: product?.categoryId ?? null,
      image: product?.image ?? null,
      expiryDate: product?.expiryDate ? product.expiryDate.toISOString() : null,
      description: product?.description ?? null,
    })
  } catch (e) {
    return mapErr(e)
  }
}
