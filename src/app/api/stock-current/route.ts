// src/app/api/stock-current/route.ts
// GET: List current stock with optional search + category filter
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

    const where: any = {};
    if (search) {
      where.OR = [
        { productName: { contains: search } },
        { sku: { contains: search } },
      ];
    }
    if (category) {
      where.product = { category };
    }

    const stocks = await db.stock.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
            category: true,
            minQty: true,
            maxQty: true,
            costPrice: true,
            sellingPrice: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    // Deduplicate by productId (keep the newest)
    const seen = new Map<string, any>();
    for (const s of stocks) {
      const pid = s.productId;
      if (!seen.has(pid)) seen.set(pid, s);
    }

    const rows = Array.from(seen.values()).map((s) => {
      const qty = s.stockBalance ?? 0;
      const min = s.product?.minQty ?? 0;
      const status =
        qty <= 0
          ? "OUT_OF_STOCK"
          : qty <= min
          ? "LOW_STOCK"
          : "IN_STOCK";

      return {
        id: s.id,
        productId: s.productId,
        productName: s.productName ?? s.product?.name ?? "",
        sku: s.sku ?? s.product?.sku ?? "",
        category: s.product?.category ?? null,
        stockBalance: qty,
        costPrice: s.costPrice ?? s.product?.costPrice ?? 0,
        sellingPrice: s.sellingPrice ?? s.product?.sellingPrice ?? 0,
        totalValue: qty * (s.costPrice ?? s.product?.costPrice ?? 0),
        location: s.location ?? "Main",
        status,
        minQty: s.product?.minQty ?? 0,
        maxQty: s.product?.maxQty ?? 0,
      };
    });

    const filtered = status ? rows.filter((r) => r.status === status) : rows;

    const summary = {
      totalProducts: filtered.length,
      totalUnits: filtered.reduce((sum, r) => sum + r.stockBalance, 0),
      totalValue: filtered.reduce((sum, r) => sum + r.totalValue, 0),
      lowStockCount: filtered.filter((r) => r.status === "LOW_STOCK").length,
      outOfStockCount: filtered.filter((r) => r.status === "OUT_OF_STOCK").length,
    };

    return NextResponse.json({ data: filtered, summary });
  } catch (e) {
    console.error("[stock-current GET]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}