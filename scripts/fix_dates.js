const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  try {
    // Get all tables
    const tables = await prisma.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type=\"table\" AND name NOT LIKE \"_prisma%\" AND name NOT LIKE \"sqlite_%\""
    );
    
    console.log("=== Scanning all tables for invalid date values ===\n");
    
    const badValues = [
      "CURRENT_TIMESTAMP",
      "CURRENT_DATE",
      "CURRENT_TIME",
      "datetime('now')",
      "date('now')",
      "time('now')",
    ];
    
    let totalFixed = 0;
    
    for (const { name: table } of tables) {
      // Get columns
      const cols = await prisma.$queryRawUnsafe('PRAGMA table_info("' + table + '")');
      
      for (const col of cols) {
        const colName = col.name;
        const colType = (col.type || "").toLowerCase();
        
        // Only check text/datetime columns
        if (!colType.includes("text") && !colType.includes("date") && !colType.includes("time")) continue;
        
        for (const badVal of badValues) {
          try {
            const result = await prisma.$queryRawUnsafe(
              'SELECT COUNT(*) as n FROM "' + table + '" WHERE "' + colName + '" = ?',
              badVal
            );
            const count = result[0].n;
            if (count > 0) {
              console.log("  " + table + "." + colName + ": " + count + " rows have \"" + badVal + "\" - fixing...");
              const fixed = await prisma.$executeRawUnsafe(
                'UPDATE "' + table + '" SET "' + colName + '" = ? WHERE "' + colName + '" = ?',
                new Date().toISOString(), badVal
              );
              console.log("    Fixed " + fixed + " row(s)");
              totalFixed += fixed;
            }
          } catch (e) {
            // Skip columns that can't be compared
          }
        }
      }
    }
    
    console.log("\n=== Total rows fixed: " + totalFixed + " ===");
    
    // Verify Category table now works
    console.log("\n=== Verification: try reading Category ===");
    try {
      const cats = await prisma.$queryRawUnsafe('SELECT id, name, createdAt, updatedAt FROM Category LIMIT 3');
      cats.forEach(c => {
        console.log("  [OK] " + c.name + " | createdAt=" + c.createdAt + " | updatedAt=" + c.updatedAt);
      });
      console.log("\nCategory reads successfully!");
    } catch (e) {
      console.log("  [FAIL] " + e.message);
    }
    
    // Also verify via Prisma client
    console.log("\n=== Verification: try Prisma client db.category.findMany() ===");
    try {
      const catCount = await prisma.category.count();
      console.log("  [OK] Prisma can read Category table - " + catCount + " categories");
    } catch (e) {
      console.log("  [FAIL] " + e.message);
    }
    
    console.log("\n=== DONE ===");
    console.log("Refresh your browser - Products page should now work");
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();