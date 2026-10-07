const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  try {
    // Check stock-in entries and their productIds
    const stockIn = await prisma.$queryRawUnsafe('SELECT "productId", "productName", type, "quantityIn" FROM "LedgerEntry" WHERE type = ? LIMIT 5', 'STOCK_IN');
    console.log("=== Sample STOCK_IN entries ===");
    stockIn.forEach(s => console.log("  productId=" + s.productId + " | name=" + s.productName + " | in=" + s.quantityIn));

    // Check if these productIds exist in Product table
    for (const s of stockIn) {
      const product = await prisma.$queryRawUnsafe('SELECT id, name FROM "Product" WHERE id = ?', s.productId);
      console.log("\n  Product lookup for " + s.productId + ":");
      if (product.length > 0) {
        console.log("    FOUND: " + product[0].name);
        // Count ledger entries for this product
        const count = await prisma.$queryRawUnsafe('SELECT type, COUNT(*) as c FROM "LedgerEntry" WHERE "productId" = ? GROUP BY type', s.productId);
        console.log("    Ledger entries:");
        count.forEach(t => console.log("      " + t.type + ": " + t.c));
      } else {
        console.log("    NOT FOUND in Product table!");
      }
    }

    // Total counts
    const stockInCount = await prisma.$queryRawUnsafe('SELECT COUNT(*) as n FROM "LedgerEntry" WHERE type = ?', 'STOCK_IN');
    const saleCount = await prisma.$queryRawUnsafe('SELECT COUNT(*) as n FROM "LedgerEntry" WHERE type = ?', 'SALE');
    console.log("\n=== Totals ===");
    console.log("  STOCK_IN: " + stockInCount[0].n);
    console.log("  SALE: " + saleCount[0].n);

  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();