// src/app/api/stock-movements/route.ts
// POST: Create a stock movement (also writes a ProductLedger entry + updates Stock)
// GET:  List stock movements with optional filters
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId");
    const type = searchParams.get("type");
    const reason = searchParams.get("reason");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const search = searchParams.get("search")?.toLowerCase();
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = Math.min(parseInt(searchParams.get("limit") || "100", 10), 500);

    const where: any = {};
    if (productId) where.productId = productId;
    if (type) where.type = type;
    if (reason) where.reason = { contains: reason };
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom);
      if (dateTo) where.createdAt.lte = new Date(dateTo + "T23:59:59.999Z");
    }
    if (search) {
      where.OR = [
        { reason: { contains: search } },
        { reference: { contains: search } },
        { recordedBy: { contains: search } },
      ];
    }

    const [movements, total] = await Promise.all([
      db.stockMovement.findMany({
        where,
        include: {
          product: {
            select: { id: true, name: true, sku: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.stockMovement.count({ where }),
    ]);

    return NextResponse.json({
      data: movements,
      total,
      page,
      limit,
    });
  } catch (e) {
    console.error("[stock-movements GET]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { productId, type, quantity, reason, reference } = body as any;

    if (!productId || !type || !quantity || !reason) {
      return NextResponse.json(
        { error: "productId, type, quantity, reason are required" },
        { status: 400 }
      );
    }
    if (!["in", "out", "adjustment"].includes(type)) {
      return NextResponse.json(
        { error: "type must be 'in', 'out', or 'adjustment'" },
        { status: 400 }
      );
    }
    if (quantity <= 0) {
      return NextResponse.json({ error: "quantity must be positive" }, { status: 400 });
    }
    if (reason.trim().length === 0 || reason.length > 200) {
      return NextResponse.json(
        { error: "reason must be 1-200 chars" },
        { status: 400 }
      );
    }

    // Use a transaction so Stock + StockMovement + ProductLedger update atomically
    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, name: true, sku: true, costPrice: true, sellingPrice: true },
      });
      if (!product) throw new Error("Product not found");

      // Find current stock row (Stock model holds the running balance)
      const stock = await tx.stock.findFirst({
        where: { productId },
        orderBy: { updatedAt: "desc" },
      });
      const currentBalance = stock?.stockBalance ?? 0;

      // For "out" movements, ensure sufficient stock
      let newBalance = currentBalance;
      if (type === "out") {
        if (currentBalance < quantity) {
          throw new Error(
            `Insufficient stock. Available: ${currentBalance}, requested: ${quantity}`
          );
        }
        newBalance = currentBalance - quantity;
      } else if (type === "in") {
        newBalance = currentBalance + quantity;
      }
      // "adjustment" sets balance to absolute quantity
      if (type === "adjustment") {
        newBalance = quantity;
      }

      // 1. Create StockMovement record (audit trail)
      const movement = await tx.stockMovement.create({
        data: {
          productId,
          type,
          quantity,
          reason: reason.trim(),
          balanceAfter: newBalance,
          recordedBy: user.username || user.email || "System",
          reference: reference?.trim() || null,
        },
      });

      // 2. Update Stock row (the live balance the rest of the app reads)
      if (stock) {
        await tx.stock.update({
          where: { id: stock.id },
          data: { stockBalance: newBalance, quantity: newBalance },
        });
      } else {
        await tx.stock.create({
          data: {
            productId,
            productName: product.name,
            sku: product.sku,
            quantity: newBalance,
            stockBalance: newBalance,
            costPrice: product.costPrice ?? 0,
            sellingPrice: product.sellingPrice ?? 0,
            location: "Main",
          },
        });
      }

      // 3. Write a ProductLedger entry so the movement shows up in transaction history
      // Use $executeRawUnsafe to bypass any enum validation on type field
      const ledgerType = "movement";
      const qtyField =
        type === "out" ? "quantitySold" : type === "in" ? "quantityAdded" : "quantitySold";

      await tx.$executeRawUnsafe(
        `INSERT INTO "ProductLedger" (
          id, "productId", "productName", "balanceAfterStock",
          "costPrice", "sellingPrice", type, date,
          ${qtyField}, "referenceId", "createdAt", "updatedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `mv_${movement.id}`,
        productId,
        product.name,
        newBalance,
        product.costPrice ?? 0,
        product.sellingPrice ?? 0,
        ledgerType,
        movement.createdAt,
        quantity,
        movement.id,
        movement.createdAt,
        movement.createdAt
      );

      return { movement, newBalance };
    });

    return NextResponse.json(
      { data: result.movement, currentStock: result.newBalance },
      { status: 201 }
    );
  } catch (e) {
    console.error("[stock-movements POST]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}