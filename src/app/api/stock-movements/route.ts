// src/app/api/stock-movements/route.ts
// POST: Create a stock movement (also writes a LedgerEntry + updates Stock)
// GET:  List stock movements with optional filters
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ok, mapErr, toDate, dateRange } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url)
    const productId = searchParams.get('productId')
    const type = searchParams.get('type')
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const where: Record<string, unknown> = {}
    
    if (productId) {
      // Try to find the product by cuid first
      const product = await db.product.findUnique({
        where: { id: productId },
        select: { name: true }
      })
      
      if (product) {
        // Product found by cuid — query by productId OR productName
        // (productName catches old LedgerEntry records with broken MongoDB ObjectIds)
        where.OR = [
          { productId },
          { productName: { contains: product.name } }
        ]
      } else {
        // Product not found by cuid — might be a MongoDB ObjectId
        // Try to find the Stock record to get the product name
        const stock = await db.stock.findFirst({
          where: { productId },
          select: { productName: true }
        })
        if (stock?.productName) {
          where.productName = { contains: stock.productName }
        } else {
          where.productId = productId
        }
      }
    }
    
    if (type) where.type = type
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const entries = await db.ledgerEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 10000,
    })

    return ok(entries.map((e) => ({
      id: e.id,
      productId: e.productId,
      productName: e.productName,
      sku: e.sku,
      supplierId: e.supplierId,
      type: e.type,
      quantityIn: e.quantityIn,
      quantityOut: e.quantityOut,
      balanceAfter: e.balanceAfter,
      costPrice: e.costPrice,
      sellingPrice: e.sellingPrice,
      referenceType: e.referenceType,
      referenceId: e.referenceId,
      referenceNumber: e.referenceNumber,
      note: e.note,
      recordedBy: e.recordedBy,
      recordedByName: e.recordedByName,
      createdAt: e.createdAt.toISOString(),
    })))
  } catch (e) {
    return mapErr(e)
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

    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, name: true, sku: true, costPrice: true, sellingPrice: true },
      });
      if (!product) throw new Error("Product not found");

      const stock = await tx.stock.findFirst({
        where: { productId },
        orderBy: { updatedAt: "desc" },
      });
      const currentBalance = stock?.stockBalance ?? 0;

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
      if (type === "adjustment") {
        newBalance = quantity;
      }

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

      await tx.ledgerEntry.create({
        data: {
          productId,
          productName: product.name,
          sku: product.sku || "",
          type: type === "out" ? "STOCK_OUT" : type === "in" ? "STOCK_IN" : "ADJUSTMENT",
          quantityIn: type === "in" ? quantity : 0,
          quantityOut: type === "out" ? quantity : 0,
          balanceAfter: newBalance,
          costPrice: product.costPrice ?? 0,
          sellingPrice: product.sellingPrice ?? 0,
          referenceType: "stock-movement",
          referenceId: movement.id,
          referenceNumber: reference?.trim() || null,
          note: reason.trim(),
          recordedBy: user.id,
          recordedByName: user.username || user.email || "System",
        },
      });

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