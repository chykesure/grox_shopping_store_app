const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  try {
    // 1. All type values
    const types = await prisma.$queryRawUnsafe('SELECT type, COUNT(*) as count FROM "LedgerEntry" GROUP BY type ORDER BY count DESC');
    console.log("=== Type values in LedgerEntry ===");
    types.forEach(t => console.log("  " + t.type + ": " + t.count));

    // 2. Pick first product and show its ledger
    const product = await prisma.$queryRawUnsafe('SELECT id, name FROM "Product" LIMIT 1');
    if (product.length > 0) {
      const p = product[0];
      const entries = await prisma.$queryRawUnsafe('SELECT type, "quantityIn", "quantityOut", "balanceAfter" FROM "LedgerEntry" WHERE "productId" = ? LIMIT 10', p.id);
      console.log("\n=== " + p.name + " (id: " + p.id + ") ===");
      console.log("Entries: " + entries.length);
      entries.forEach(e => console.log("  type=" + e.type + " in=" + e.quantityIn + " out=" + e.quantityOut + " bal=" + e.balanceAfter));
    }

    // 3. Count stock-in entries
    const stockIn = await prisma.$queryRawUnsafe('SELECT COUNT(*) as n FROM "LedgerEntry" WHERE type IN (?, ?, ?, ?)', 'STOCK_IN', 'stock_in', 'stock-in', 'Stock-In');
    console.log("\nStock-in entries: " + stockIn[0].n);

    // 4. Show 3 stock-in samples
    const samples = await prisma.$queryRawUnsafe('SELECT "productName", type, "quantityIn", "productId" FROM "LedgerEntry" WHERE type IN (?, ?, ?, ?) LIMIT 3', 'STOCK_IN', 'stock_in', 'stock-in', 'Stock-In');
    console.log("\n=== Sample stock-in entries ===");
    samples.forEach(s => console.log("  " + s.productName + " | type=" + s.type + " | qtyIn=" + s.quantityIn + " | productId=" + s.productId));

  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();