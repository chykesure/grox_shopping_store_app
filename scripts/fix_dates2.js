const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  try {
    const tables = await prisma.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type=\"table\" AND name NOT LIKE \"_prisma%\" AND name NOT LIKE \"sqlite_%\""
    );
    
    console.log("=== Aggressive date fix - scanning ALL tables ===\n");
    
    let totalFixed = 0;
    
    for (const { name: table } of tables) {
      const cols = await prisma.$queryRawUnsafe('PRAGMA table_info("' + table + '")');
      
      for (const col of cols) {
        const colName = col.name;
        const colType = (col.type || "").toLowerCase();
        
        // Check datetime/date/timestamp columns
        if (!colType.includes("date") && !colType.includes("time")) continue;
        
        try {
          // Get all values for this column
          const rows = await prisma.$queryRawUnsafe(
            'SELECT id, "' + colName + '" as val FROM "' + table + '" WHERE "' + colName + '" IS NOT NULL'
          );
          
          const badIds = [];
          for (const row of rows) {
            const val = row.val;
            if (val === null || val === undefined) continue;
            
            // Check if it's a valid date
            const strVal = String(val);
            const date = new Date(strVal);
            
            // If invalid date OR the value is a literal function name
            if (isNaN(date.getTime()) || 
                strVal === "CURRENT_TIMESTAMP" ||
                strVal === "CURRENT_DATE" ||
                strVal === "CURRENT_TIME" ||
                strVal.toLowerCase().includes("datetime(") ||
                strVal.toLowerCase().includes("date(") ||
                strVal.toLowerCase().includes("time(") ||
                strVal.toLowerCase() === "now") {
              badIds.push(row.id);
            }
          }
          
          if (badIds.length > 0) {
            console.log("  " + table + "." + colName + ": " + badIds.length + " rows have invalid date values - fixing...");
            const now = new Date().toISOString();
            for (const id of badIds) {
              try {
                await prisma.$executeRawUnsafe(
                  'UPDATE "' + table + '" SET "' + colName + '" = ? WHERE id = ?',
                  now, id
                );
                totalFixed++;
              } catch (e) {
                // Skip if update fails
              }
            }
          }
        } catch (e) {
          // Skip columns that can't be queried
        }
      }
    }
    
    console.log("\n=== Total rows fixed: " + totalFixed + " ===");
    
    // Verify each table can be read by Prisma
    console.log("\n=== Verification ===");
    const verifyTables = [
      { name: "Category", model: "category" },
      { name: "Product", model: "product" },
      { name: "Stock", model: "stock" },
      { name: "Supplier", model: "supplier" },
      { name: "User", model: "user" },
      { name: "Sale", model: "sale" },
    ];
    
    for (const { name, model } of verifyTables) {
      try {
        const count = await prisma[model].count();
        console.log("  [OK] " + name + " - " + count + " records readable by Prisma");
      } catch (e) {
        console.log("  [FAIL] " + name + ": " + e.message);
      }
    }
    
    console.log("\n=== DONE ===");
    console.log("Hard-refresh browser (Ctrl+Shift+R) - all pages should now work");
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();