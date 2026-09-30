// src/app/api/stock-current/export/route.ts
// GET: Export current stock to Excel (.xlsx) or PDF
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const format = (searchParams.get("format") || "xlsx").toLowerCase();

    const stocks = await db.stock.findMany({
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

    const seen = new Map<string, any>();
    for (const s of stocks) {
      if (!seen.has(s.productId)) seen.set(s.productId, s);
    }

    const rows = Array.from(seen.values()).map((s, i) => {
      const qty = s.stockBalance ?? 0;
      const min = s.product?.minQty ?? 0;
      const status =
        qty <= 0 ? "Out of Stock" : qty <= min ? "Low Stock" : "In Stock";
      return {
        "#": i + 1,
        Product: s.productName ?? s.product?.name ?? "",
        SKU: s.sku ?? s.product?.sku ?? "",
        Category: s.product?.category ?? "",
        Quantity: qty,
        "Cost Price": s.costPrice ?? s.product?.costPrice ?? 0,
        "Selling Price": s.sellingPrice ?? s.product?.sellingPrice ?? 0,
        "Total Value": qty * (s.costPrice ?? s.product?.costPrice ?? 0),
        Location: s.location ?? "Main",
        Status: status,
      };
    });

    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");

    if (format === "pdf") {
      const PDFDocument = require("pdfkit");
      const doc = new PDFDocument({ margin: 30, size: "A4", layout: "landscape" });

      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));

      const pdfDone = new Promise<Buffer>((resolve) => {
        doc.on("end", () => resolve(Buffer.concat(chunks)));
      });

      doc
        .fontSize(18)
        .fillColor("#0f172a")
        .text("GROX Supermarket - Current Stock Report", { align: "center" });
      doc.moveDown(0.3);
      doc
        .fontSize(10)
        .fillColor("#64748b")
        .text(`Generated: ${new Date().toLocaleString()}`, { align: "center" });
      doc.moveDown(0.8);

      const cols = ["#", "Product", "SKU", "Qty", "Cost", "Sell", "Total", "Status"];
      const colWidths = [25, 220, 110, 40, 60, 60, 70, 70];
      let x = 30;
      let y = doc.y;

      doc.fontSize(9).fillColor("#ffffff").fill("#0f172a").rect(x, y, 560, 18).fill();
      cols.forEach((c, i) => {
        doc.fillColor("#ffffff").fontSize(9).text(c, x + 4, y + 5, { width: colWidths[i] - 4 });
        x += colWidths[i];
      });
      y += 18;

      rows.forEach((r, idx) => {
        if (y > 540) {
          doc.addPage();
          y = 30;
        }
        x = 30;
        const rowHeight = 16;
        if (idx % 2 === 0) {
          doc.fill("#f1f5f9").rect(x, y, 560, rowHeight).fill();
        }
        const cells = [
          String(r["#"]),
          r.Product,
          r.SKU,
          String(r.Quantity),
          r["Cost Price"].toFixed(2),
          r["Selling Price"].toFixed(2),
          r["Total Value"].toFixed(2),
          r.Status,
        ];
        const statusColor =
          r.Status === "Out of Stock"
            ? "#dc2626"
            : r.Status === "Low Stock"
            ? "#d97706"
            : "#16a34a";

        cells.forEach((cell, i) => {
          if (i === 7) {
            doc.fillColor(statusColor).fontSize(8).text(cell, x + 4, y + 4, { width: colWidths[i] - 4 });
          } else {
            doc.fillColor("#0f172a").fontSize(8).text(cell, x + 4, y + 4, { width: colWidths[i] - 4 });
          }
          x += colWidths[i];
        });
        y += rowHeight;
      });

      y += 10;
      doc
        .fontSize(10)
        .fillColor("#0f172a")
        .text(
          `Total Products: ${rows.length}  |  Total Units: ${rows.reduce((s, r) => s + r.Quantity, 0)}  |  Total Value: ${rows
            .reduce((s, r) => s + r["Total Value"], 0)
            .toFixed(2)}`,
          30,
          y
        );

      doc.end();
      const pdfBuffer = await pdfDone;

      return new NextResponse(pdfBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="current-stock-${timestamp}.pdf"`,
        },
      });
    }

    // Default: xlsx
    const XLSX = require("xlsx");
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [
      { wch: 5 },
      { wch: 35 },
      { wch: 15 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 12 },
      { wch: 14 },
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, "Current Stock");

    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="current-stock-${timestamp}.xlsx"`,
      },
    });
  } catch (e) {
    console.error("[stock-current export]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}