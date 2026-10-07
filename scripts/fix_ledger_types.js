const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const fixes = [
    { from: "stock-in", to: "STOCK_IN" },
    { from: "Stock-In", to: "STOCK_IN" },
    { from: "stock_in", to: "STOCK_IN" },
    { from: "Stock_In", to: "STOCK_IN" },
    { from: "sale", to: "SALE" },
    { from: "Sale", to: "SALE" },
    { from: "return", to: "RETURN" },
    { from: "Return", to: "RETURN" },
    { from: "stock-out", to: "STOCK_OUT" },
    { from: "stock_out", to: "STOCK_OUT" },
    { from: "movement", to: "MOVEMENT" },
    { from: "Movement", to: "MOVEMENT" },
    { from: "adjustment", to: "ADJUSTMENT" },
    { from: "Adjustment", to: "ADJUSTMENT" },
  ];

  let total = 0;
  for (const { from, to } of fixes) {
    const r = await prisma.$executeRawUnsafe('UPDATE "LedgerEntry" SET type = ? WHERE type = ?', to, from);
    if (r > 0) { console.log("  " + from + " -> " + to + " (" + r + " rows)"); total += r; }
  }

  // Show breakdown
  const types = await prisma.$queryRawUnsafe('SELECT type, COUNT(*) as count FROM "LedgerEntry" GROUP BY type ORDER BY type');
  console.log("\n=== Type breakdown ===");
  types.forEach(t => console.log("  " + t.type + ": " + t.count));

  console.log("\nTotal fixed: " + total);
  await prisma.$disconnect();
}
main();