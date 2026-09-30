// GET    /api/products/[id]  — single product with stock
// PUT    /api/products/[id]  — update product + sync stock price fields (transactional)
// DELETE /api/products/[id]  — soft delete (isActive=false), preserves ledger integrity
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber, toInt } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

interface StockMini {
  productId: string
  quantity: number
  stockBalance: number
  costPrice: number
  sellingPrice: number
  wholesalePrice: number
  supplierId: string | null
  location: string | null
}

interface ProductRow {
  id: string
  name: string
  sku: string
  barcode: string | null
  categoryId: string | null
  costPrice: number
  markup: number
  sellingPrice: number
  wholesalePrice: number
  wholesalePackSize: number
  image: string | null
  minQty: number
  maxQty: number
  expiryDate: Date | null
  description: string | null
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

function serialize(p: ProductRow, s: StockMini | null | undefined) {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    categoryId: p.categoryId,
    costPrice: p.costPrice,
    markup: p.markup,
    sellingPrice: p.sellingPrice,
    wholesalePrice: p.wholesalePrice,
    wholesalePackSize: p.wholesalePackSize,
    image: p.image,
    minQty: p.minQty,
    maxQty: p.maxQty,
    expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
    description: p.description,
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    currentStock: s?.quantity ?? 0,
    stockBalance: s?.stockBalance ?? 0,
    stockCostPrice: s?.costPrice ?? p.costPrice,
    stockSellingPrice: s?.sellingPrice ?? p.sellingPrice,
    stockWholesalePrice: s?.wholesalePrice ?? p.wholesalePrice,
    supplierId: s?.supplierId ?? null,
    location: s?.location ?? null,
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_VIEW)
    const { id } = await params
    const [product, stock] = await Promise.all([
      db.product.findUnique({ where: { id } }),
      db.stock.findUnique({ where: { productId: id } }),
    ])
    if (!product) return fail('Product not found', 404)
    return ok(serialize(product as unknown as ProductRow, stock as unknown as StockMini | null))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const productData: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) productData.name = body.name.trim()
    if (typeof body.sku === 'string' && body.sku.trim()) productData.sku = body.sku.trim()
    if (body.barcode !== undefined) productData.barcode = (body.barcode as string | null)?.trim() || null
    if (body.categoryId !== undefined) productData.categoryId = body.categoryId || null
    if (body.costPrice !== undefined) productData.costPrice = toNumber(body.costPrice)
    if (body.markup !== undefined) productData.markup = toNumber(body.markup)
    if (body.sellingPrice !== undefined) productData.sellingPrice = toNumber(body.sellingPrice)
    if (body.wholesalePrice !== undefined) productData.wholesalePrice = toNumber(body.wholesalePrice)
    if (body.wholesalePackSize !== undefined) productData.wholesalePackSize = toInt(body.wholesalePackSize, 1)
    if (body.image !== undefined) productData.image = body.image || null
    if (body.minQty !== undefined) productData.minQty = toInt(body.minQty)
    if (body.maxQty !== undefined) productData.maxQty = toInt(body.maxQty)
    if (body.expiryDate !== undefined) {
      productData.expiryDate = body.expiryDate ? new Date(body.expiryDate as string) : null
    }
    if (body.description !== undefined) productData.description = (body.description as string | null) || null
    if (body.isActive !== undefined) productData.isActive = !!body.isActive

    // Update product + sync the corresponding Stock price fields in one transaction
    await db.$transaction(async (tx) => {
      const product = await tx.product.update({ where: { id }, data: productData })

      const stockUpdate: Record<string, unknown> = { productName: product.name, sku: product.sku }
      if (productData.costPrice !== undefined) stockUpdate.costPrice = product.costPrice
      if (productData.sellingPrice !== undefined) stockUpdate.sellingPrice = product.sellingPrice
      if (productData.wholesalePrice !== undefined) stockUpdate.wholesalePrice = product.wholesalePrice

      // Stock row should always exist for an active product, but be defensive.
      const existing = await tx.stock.findUnique({ where: { productId: id } })
      if (existing) {
        await tx.stock.update({ where: { productId: id }, data: stockUpdate })
      }
    })

    const [fresh, stock] = await Promise.all([
      db.product.findUnique({ where: { id } }),
      db.stock.findUnique({ where: { productId: id } }),
    ])
    if (!fresh) return fail('Failed to load updated product', 500)
    return ok(serialize(fresh as unknown as ProductRow, stock as unknown as StockMini | null))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_MANAGE)
    const { id } = await params
    // Soft delete — preserves ledger integrity, never removes the row
    await db.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: { isActive: false } })

      // Append a STOCK_DELETED audit entry (qty unchanged — purely informational)
      const product = await tx.product.findUnique({ where: { id } })
      if (product) {
        const stock = await tx.stock.findUnique({ where: { productId: id } })
        await tx.ledgerEntry.create({
          data: {
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            type: 'STOCK_DELETED',
            quantityIn: 0,
            quantityOut: 0,
            balanceAfter: stock?.quantity ?? 0,
            costPrice: product.costPrice,
            sellingPrice: product.sellingPrice,
            referenceType: 'product-delete',
            referenceId: product.id,
            note: 'Product deactivated (soft delete)',
          },
        })
      }
    })
    return ok({ deactivated: true })
  } catch (e) {
    return mapErr(e)
  }
}
