// GET /api/shop/products — public product listing (no auth needed)
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.toLowerCase() || ''
    const categoryId = searchParams.get('categoryId') || undefined

    const where: Record<string, unknown> = { isActive: true }
    const filters: Record<string, unknown>[] = []
    
    if (search) {
      filters.push({
        OR: [
          { name: { contains: search } },
          { sku: { contains: search } },
          { barcode: { contains: search } },
        ],
      })
    }
    if (categoryId) filters.push({ categoryId })
    if (filters.length > 0) where.AND = filters

    const products = await db.product.findMany({
      where,
      select: {
        id: true,
        name: true,
        sku: true,
        barcode: true,
        categoryId: true,
        costPrice: true,
        sellingPrice: true,
        wholesalePrice: true,
        wholesalePackSize: true,
        image: true,
        description: true,
        minQty: true,
        isActive: true,
      },
      orderBy: { name: 'asc' },
      take: 500,
    })

    // Get stock for all products
    const productIds = products.map(p => p.id)
    const stocks = await db.stock.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, quantity: true, stockBalance: true },
    })
    const stockMap = new Map(stocks.map(s => [s.productId, s]))

    // Get categories
    const categoryIds = Array.from(new Set(products.map(p => p.categoryId).filter(Boolean))) as string[]
    const categories = categoryIds.length > 0
      ? await db.category.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } })
      : []
    const categoryMap = new Map(categories.map(c => [c.id, c.name]))

    const result = products.map(p => {
      const stock = stockMap.get(p.id)
      const qty = stock?.stockBalance ?? stock?.quantity ?? 0
      const minQty = p.minQty ?? 0
      const stockStatus = qty <= 0 ? 'OUT_OF_STOCK' : qty <= minQty ? 'LOW_STOCK' : 'IN_STOCK'
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        price: p.sellingPrice,
        wholesalePrice: p.wholesalePrice,
        wholesalePackSize: p.wholesalePackSize,
        image: p.image,
        description: p.description,
        categoryId: p.categoryId,
        categoryName: p.categoryId ? (categoryMap.get(p.categoryId) || null) : null,
        currentStock: qty,
        stockStatus,
        hasWholesale: p.wholesalePackSize > 1 && p.wholesalePrice > 0 && p.wholesalePrice < p.sellingPrice,
      }
    })

    // Also return categories for the filter bar
    const allCategories = await db.category.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    })

    return NextResponse.json({ products: result, categories: allCategories })
  } catch (e) {
    console.error('[shop/products]', e)
    return NextResponse.json({ error: 'Failed to load products' }, { status: 500 })
  }
}