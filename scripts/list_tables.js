const { PrismaClient } = require("@prisma/client");

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log("=== All tables in SQLite ===");
    const tables = await prisma.$queryRawUnsafe(
      `SELECT name FROM sqlite_master WHERE type="table" AND name NOT LIKE "_prisma%" AND name NOT LIKE "sqlite_%" ORDER BY name`
    );
    console.log("Total tables:", tables.length);
    tables.forEach(t => console.log(` - ${t.name}`));
    
    console.log("\n=== Check specific tables ===");
    const candidates = ["Ledger", "ledgers", "ledger", "ProductLedger", "productLedger", "productledgers", "product_ledgers", "product_ledger"];
    for (const name of candidates) {
      try {
        const cols = await prisma.$queryRawUnsafe(`PRAGMA table_info("${name}")`);
        if (cols.length > 0) {
          console.log(`  [EXISTS] "${name}" - ${cols.length} columns: ${cols.map(c=>c.name).join(", ")}`);
        } else {
          console.log(`  [NOT FOUND] "${name}"`);
        }
      } catch (e) {
        console.log(`  [ERROR] "${name}": ${e.message}`);
      }
    }
  } catch (err) {
    console.error("Failed:", err);
  } finally {
    await prisma.$disconnect();
  }
}
main();