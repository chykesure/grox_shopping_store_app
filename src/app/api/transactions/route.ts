// GET /api/transactions — list all ledger entries as transactions.
// Supports ?search, ?type, ?paymentMode, ?dateFrom, ?dateTo.
// Queries the LedgerEntry table (NOT "ProductLedger" which doesn't exist).
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.toLowerCase();
    const type = searchParams.get("type");
    const paymentMode = searchParams.get("paymentMode");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");

    const where: any = {};

    // Search by product name
    if (search) {
      where.productName = { contains: search };
    }

    // Type filter — map user-friendly types to LedgerEntry types
    if (type) {
      const typeMap: Record<string, string[]> = {
        sale: ["SALE"],
        return: ["RETURN"],
        "stock-in": ["STOCK_IN"],
        movement: ["STOCK_OUT", "STOCK_DELETED", "ADJUSTMENT"],
      };
      const types = typeMap[type] || [type.toUpperCase()];
      where.type = { in: types };
    }

    // Date range filter
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom);
      if (dateTo) where.createdAt.lte = new Date(dateTo + "T23:59:59.999Z");
    }

    // Fetch all matching ledger entries
    const entries = await db.ledgerEntry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 10000,
    });

    // Map LedgerEntry → TransactionRow format
    const rows = entries.map((e) => {
      const entryType = (e.type || "").toUpperCase();
      // Map LedgerEntry types to user-friendly transaction types
      let displayType = e.type || "";
      if (entryType === "SALE") displayType = "sale";
      else if (entryType === "RETURN") displayType = "return";
      else if (entryType === "STOCK_IN") displayType = "stock-in";
      else if (entryType === "STOCK_OUT" || entryType === "STOCK_DELETED") displayType = "movement";
      else if (entryType === "ADJUSTMENT") displayType = "movement";

      // For SALE: quantityOut = sold; for RETURN: quantityIn = returned
      const isSale = entryType === "SALE";
      const isReturn = entryType === "RETURN";

      return {
        id: e.id,
        productId: e.productId,
        productName: e.productName,
        type: displayType,
        quantitySold: isSale ? e.quantityOut : null,
        quantityReturned: isReturn ? e.quantityIn : null,
        quantityAdded: entryType === "STOCK_IN" ? e.quantityIn : null,
        balanceAfterStock: e.balanceAfter,
        costPrice: e.costPrice,
        sellingPrice: e.sellingPrice,
        paymentMode: null, // LedgerEntry doesn't store payment mode
        referenceId: e.referenceNumber || e.referenceId,
        date: e.createdAt.toISOString(),
      };
    });

    // Apply payment mode filter client-side (LedgerEntry doesn't have paymentMode field)
    const filtered = paymentMode
      ? rows.filter((r) => String(r.paymentMode || "").toLowerCase() === paymentMode.toLowerCase())
      : rows;

    // Compute summary
    const summary = {
      total: filtered.length,
      totalSold: filtered.reduce((sum, r) => sum + (r.quantitySold || 0), 0),
      totalReturned: filtered.reduce((sum, r) => sum + (r.quantityReturned || 0), 0),
      revenue: filtered
        .filter((r) => r.type === "sale")
        .reduce((sum, r) => sum + (r.quantitySold || 0) * (r.sellingPrice || 0), 0),
      refunds: filtered
        .filter((r) => r.type === "return")
        .reduce((sum, r) => sum + (r.quantityReturned || 0) * (r.sellingPrice || 0), 0),
    };

    return NextResponse.json({ data: filtered, summary });
  } catch (e) {
    console.error("[transactions GET]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}