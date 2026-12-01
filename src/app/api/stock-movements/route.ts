// src/app/api/stock-movements/route.ts
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ok, mapErr, toDate, dateRange } from "@/lib/api";

// ============================================================
// Write-off (damaged goods) classification — derived from the
// movement reason text so NO schema change is needed and existing
// records are classified too.
// ============================================================
type DamageCategory =
  | 'DAMAGED' | 'SPOILT' | 'EXPIRED' | 'LEAKAGE' | 'DEFECTIVE'
  | 'LOST' | 'ISSUED' | 'SUPPLIER' | 'OTHER';

// Categories the Stock Movements page counts as "damaged / write-offs"
const WRITE_OFF_CATEGORIES: DamageCategory[] = ['DAMAGED', 'SPOILT', 'EXPIRED', 'LEAKAGE', 'DEFECTIVE', 'LOST'];

function classifyReason(rawReason: string | null | undefined, type: string): DamageCategory {
  const r = (rawReason || '').toLowerCase();
  if (type === 'RETURN') return 'SUPPLIER';
  if (/supplier|returned to supplier/.test(r)) return 'SUPPLIER';
  if (/mopping|cleaning|officially used|staff use|office use/.test(r)) return 'ISSUED';
  if (/leak|burst|expande|explod/.test(r)) return 'LEAKAGE';
  if (/spoilt|spoiled|rot|decay|mould|mold|perish/.test(r)) return 'SPOILT';
  if (/expire/.test(r)) return 'EXPIRED';
  if (/defect|factory fault|faulty|malfunc/.test(r)) return 'DEFECTIVE';
  if (/damag|broken|crush|dent|torn/.test(r)) return 'DAMAGED';
  if (/rat|pest|insect|mouse|tamper/.test(r)) return 'DAMAGED';
  if (/lost|missing|theft|steal|stolen|shortage/.test(r)) return 'LOST';
  if (/burnt|fire|flood|water damage/.test(r)) return 'DAMAGED';
  return 'OTHER';
}

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId");
    const type = searchParams.get("type");
    // category=damage -> only damaged/spoilt/leaked/defective/expired/lost items
    const categoryFilter = (searchParams.get("category") || "").toLowerCase();
    const damageOnly = categoryFilter === "damage";
    const search = searchParams.get("search");
    const start = toDate(searchParams.get("startDate") || searchParams.get("dateFrom"));
    const end = toDate(searchParams.get("endDate") || searchParams.get("dateTo"));

    const where: Record<string, unknown> = {};
    // Exclude SALE entries — those belong in Sales History
    where.NOT = { type: "SALE" };

    // Write-offs can only be STOCK_OUT or ADJUSTMENT rows — filter those in
    // SQL (cheap), then classify by reason text in JS (cross-DB safe).
    if (damageOnly) {
      where.type = { in: ["STOCK_OUT", "ADJUSTMENT"] };
    }

    if (productId) {
      const product = await db.product.findUnique({
        where: { id: productId },
        select: { name: true }
      });
      if (product) {
        where.OR = [
          { productId },
          { productName: { contains: product.name } },
        ];
      } else {
        const stock = await db.stock.findFirst({
          where: { productId },
          select: { productName: true }
        });
        if (stock?.productName) {
          where.productName = { contains: stock.productName };
        } else {
          where.productId = productId;
        }
      }
    }

    // Map type filter
    if (type) {
      const typeMap: Record<string, string[]> = {
        in: ["STOCK_IN", "RETURN"],
        out: ["STOCK_OUT"],
        adjustment: ["ADJUSTMENT"],
      };
      const mappedTypes = typeMap[type.toLowerCase()];
      if (mappedTypes) {
        where.type = { in: mappedTypes };
      }
    }

    // Handle search
    if (search) {
      const searchConditions = [
        { productName: { contains: search } },
        { note: { contains: search } },
        { referenceNumber: { contains: search } },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchConditions }];
        delete where.OR;
      } else {
        where.OR = searchConditions;
      }
    }

    const dr = dateRange(start, end);
    if (dr) where.createdAt = dr;

    const entries = await db.ledgerEntry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 10000,
    });

    // MAP fields to what the page expects
    const mapped = entries.map((e) => {
      const isOut = ["SALE", "STOCK_OUT"].includes(e.type);
      const quantity = isOut ? e.quantityOut : e.quantityIn;

      let mappedType = "adjustment";
      if (["STOCK_IN", "RETURN"].includes(e.type)) mappedType = "in";
      else if (["SALE", "STOCK_OUT"].includes(e.type)) mappedType = "out";

      const category = classifyReason(e.note, e.type);

      return {
        id: e.id,
        productId: e.productId,
        type: mappedType,
        quantity,
        reason: e.note || "",
        category,
        isWriteOff: WRITE_OFF_CATEGORIES.includes(category),
        balanceAfter: e.balanceAfter,
        recordedBy: e.recordedByName || e.recordedBy || "System",
        reference: e.referenceNumber,
        createdAt: e.createdAt.toISOString(),
        product: {
          id: e.productId,
          name: e.productName,
          sku: e.sku,
        },
      };
    });

    // Reason-text filter applied in JS so matching is identical on SQLite and
    // PostgreSQL (Prisma contains is case-sensitive on Postgres).
    const damageSet = new Set<string>(WRITE_OFF_CATEGORIES);
    const filtered = damageOnly
      ? mapped.filter((m) => damageSet.has(m.category))
      : mapped;

    return ok(filtered);
  } catch (e) {
    return mapErr(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { productId, type, quantity, reason, reference } = body as any;

    if (!productId || !type || !quantity || !reason) {
      return NextResponse.json({ error: "productId, type, quantity, reason are required" }, { status: 400 });
    }
    if (!["in", "out", "adjustment"].includes(type)) {
      return NextResponse.json({ error: "type must be 'in', 'out', or 'adjustment'" }, { status: 400 });
    }
    if (quantity <= 0) {
      return NextResponse.json({ error: "quantity must be positive" }, { status: 400 });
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
        if (currentBalance < quantity) throw new Error(`Insufficient stock. Available: ${currentBalance}, requested: ${quantity}`);
        newBalance = currentBalance - quantity;
      } else if (type === "in") {
        newBalance = currentBalance + quantity;
      }
      if (type === "adjustment") newBalance = quantity;

      const movement = await tx.stockMovement.create({
        data: {
          productId, type, quantity,
          reason: reason.trim(),
          balanceAfter: newBalance,
          recordedBy: user.username || user.email || "System",
          reference: reference?.trim() || null,
        },
      });

      if (stock) {
        await tx.stock.update({ where: { id: stock.id }, data: { stockBalance: newBalance, quantity: newBalance } });
      } else {
        await tx.stock.create({
          data: {
            productId, productName: product.name, sku: product.sku,
            quantity: newBalance, stockBalance: newBalance,
            costPrice: product.costPrice ?? 0, sellingPrice: product.sellingPrice ?? 0,
            location: "Main",
          },
        });
      }

      await tx.ledgerEntry.create({
        data: {
          productId, productName: product.name, sku: product.sku || "",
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

      return { movement, newBalance, category: classifyReason(reason, type === "out" ? "STOCK_OUT" : type === "in" ? "STOCK_IN" : "ADJUSTMENT") };
    });

    return NextResponse.json({ data: result.movement, currentStock: result.newBalance }, { status: 201 });
  } catch (e) {
    console.error("[stock-movements POST]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}