// src/app/api/stock-current/route.ts
// GET: List current stock with optional search + category filter.
// Joins Stock + Product + Category in JS (no Prisma relation between them).
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.toLowerCase();
    const category = searchParams.get("category");
    const status = searchParams.get("status");

    // Stock model has NO Prisma relation to Product — it just has a productId
    // string field. So we can't use `include: { product: ... }`. Instead, fetch
    // stocks + products + categories separately and join in JS.
    const stocks = await db.stock.findMany({
      orderBy: { updatedAt: "desc" },
    });

    // Collect all productIds from stocks for batch lookup
    const productIds = Array.from(new Set(stocks.map(s => s.productId).filter(Boolean)));
    const products = productIds.length > 0
      ? await db.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          name: true,
          sku: true,
          categoryId: true,
          minQty: true,
          maxQty: true,
          costPrice: true,
          sellingPrice: true,
        },
      })
      : [];
    const productMap = new Map(products.map(p => [p.id, p]));

    // Fetch categories for name lookup (Product has categoryId, not a relation)
    const categoryIds = Array.from(new Set(products.map(p => p.categoryId).filter(Boolean))) as string[];
    const categories = categoryIds.length > 0
      ? await db.category.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } })
      : [];
    const categoryMap = new Map(categories.map(c => [c.id, c.name]));

    // Deduplicate by productId (keep the newest — stocks are sorted by updatedAt desc)
    const seen = new Map<string, any>();
    for (const s of stocks) {
      if (!seen.has(s.productId)) seen.set(s.productId, s);
    }

    // Build response rows
    const rows = Array.from(seen.values()).map((s) => {
      const p = productMap.get(s.productId);
      const qty = s.stockBalance ?? s.quantity ?? 0;
      const min = p?.minQty ?? 0;
      const rowStatus =
        qty <= 0 ? "OUT_OF_STOCK"
          : qty <= min ? "LOW_STOCK"
            : "IN_STOCK";

      const productName = s.productName ?? p?.name ?? "";
      const sku = s.sku ?? p?.sku ?? "";
      if (search) {
        const matchesName = productName.toLowerCase().includes(search);
        const matchesSku = sku.toLowerCase().includes(search);
        if (!matchesName && !matchesSku) return null;
      }

      const catId = p?.categoryId ?? null;
      const catName = catId ? (categoryMap.get(catId) ?? null) : null;
      if (category && catId !== category) return null;

      const costPrice = s.costPrice ?? p?.costPrice ?? 0;
      return {
        id: s.id,
        productId: s.productId,
        productName,
        sku,
        category: catName,
        categoryId: catId,
        stockBalance: qty,
        costPrice,
        sellingPrice: s.sellingPrice ?? p?.sellingPrice ?? 0,
        totalValue: qty * costPrice,
        location: s.location ?? "Main",
        status: rowStatus,
        minQty: min,
        maxQty: p?.maxQty ?? 0,
      };
    }).filter((r): r is NonNullable<typeof r> => r !== null);  // ← CHANGE THIS LINE

    const filtered = status ? rows.filter(r => r.status === status) : rows;

    const summary = {
      totalProducts: filtered.length,
      totalUnits: filtered.reduce((sum, r) => sum + r.stockBalance, 0),
      totalValue: filtered.reduce((sum, r) => sum + r.totalValue, 0),
      lowStockCount: filtered.filter(r => r.status === "LOW_STOCK").length,
      outOfStockCount: filtered.filter(r => r.status === "OUT_OF_STOCK").length,
    };

    return NextResponse.json({ data: filtered, summary });
  } catch (e) {
    console.error("[stock-current GET]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}