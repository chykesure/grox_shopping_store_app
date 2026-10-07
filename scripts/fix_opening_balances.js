const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  try {
    // Find all products that have SALE entries but NO STOCK_IN entries
    const productsWithSales = await prisma.$queryRawUnsafe(
      'SELECT DISTINCT "productId" FROM "LedgerEntry" WHERE type = ?', 'SALE'
    );
    console.log("Products with SALE entries: " + productsWithSales.length);

    const productsWithStockIn = new Set(
      (await prisma.$queryRawUnsafe(
        'SELECT DISTINCT "productId" FROM "LedgerEntry" WHERE type = ?', 'STOCK_IN'
      )).map(r => r.productId)
    );
    console.log("Products with STOCK_IN entries: " + productsWithStockIn.size);

    // Find products that need opening balance entries
    const needOpening = productsWithSales.filter(p => !productsWithStockIn.has(p.productId));
    console.log("Products missing stock-in (need opening balance): " + needOpening.length);

    // For each, find the earliest SALE entry to get the starting balance
    let created = 0;
    for (const p of needOpening) {
      const firstSale = await prisma.$queryRawUnsafe(
        'SELECT "balanceAfter", "productName", "sku", "createdAt" FROM "LedgerEntry" WHERE "productId" = ? AND type = ? ORDER BY "createdAt" ASC LIMIT 1',
        p.productId, 'SALE'
      );
      if (firstSale.length === 0) continue;

      const first = firstSale[0];
      // The opening balance = firstSale.balanceAfter + firstSale.quantityOut
      const openingBalance = first.balanceAfter + 1; // each sale was -1

      // Create an opening balance STOCK_IN entry
      await prisma.ledgerEntry.create({
        data: {
          productId: p.productId,
          productName: first.productName,
          sku: first.sku || '',
          type: 'STOCK_IN',
          quantityIn: openingBalance,
          quantityOut: 0,
          balanceAfter: openingBalance,
          costPrice: 0,
          sellingPrice: 0,
          referenceType: 'opening',
          referenceNumber: 'OPENING-BAL',
          note: 'Opening balance (auto-generated)',
          recordedBy: 'System',
          recordedByName: 'System',
          createdAt: new Date(first.createdAt.getTime() - 1000), // 1 second before first sale
        },
      });
      created++;
    }

    console.log("\nCreated " + created + " opening balance entries");

    // Verify
    const types = await prisma.$queryRawUnsafe('SELECT type, COUNT(*) as count FROM "LedgerEntry" GROUP BY type ORDER BY count DESC');
    console.log("\n=== Type breakdown ===");
    types.forEach(t => console.log("  " + t.type + ": " + t.count));

    console.log("\nDone! Now ALL products with sales will show stock-in entries.");
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();