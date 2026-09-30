// src/app/api/transactions/route.ts
// GET: List ProductLedger entries (transaction history) with filters
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const paymentMode = searchParams.get("paymentMode");
    const productId = searchParams.get("productId");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const search = searchParams.get("search")?.toLowerCase();
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = Math.min(parseInt(searchParams.get("limit") || "100", 10), 500);

    const where: any = {};
    if (type) where.type = type;
    if (paymentMode) where.paymentMode = paymentMode;
    if (productId) where.productId = productId;
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = new Date(dateFrom);
      if (dateTo) where.date.lte = new Date(dateTo + "T23:59:59.999Z");
    }
    if (search) {
      where.OR = [{ productName: { contains: search } }];
    }

    const [rows, total] = await Promise.all([
      db.productLedger.findMany({
        where,
        orderBy: { date: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.productLedger.count({ where }),
    ]);

    const allMatching = await db.productLedger.findMany({
      where,
      select: { type: true, quantitySold: true, quantityReturned: true, costPrice: true, sellingPrice: true },
    });
    const summary = {
      total: allMatching.length,
      totalSold: allMatching.reduce((s, r) => s + (r.quantitySold ?? 0), 0),
      totalReturned: allMatching.reduce((s, r) => s + (r.quantityReturned ?? 0), 0),
      revenue: allMatching.reduce(
        (s, r) => s + (r.quantitySold ?? 0) * (r.sellingPrice ?? 0),
        0
      ),
      refunds: allMatching.reduce(
        (s, r) => s + (r.quantityReturned ?? 0) * (r.sellingPrice ?? 0),
        0
      ),
    };

    return NextResponse.json({ data: rows, total, page, limit, summary });
  } catch (e) {
    console.error("[transactions GET]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}