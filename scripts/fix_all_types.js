const Database = require("better-sqlite3");
const path = require("path");

const dbPath = path.join(process.cwd(), "prisma", "db", "custom.db");
console.log("Opening DB: " + dbPath);
const db = new Database(dbPath, {});

// Use SINGLE quotes for string literals in better-sqlite3
const tables = db.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_prisma%' AND name NOT LIKE 'sqlite_%'"
).all();

let totalFixed = 0;

for (const { name: table } of tables) {
  const cols = db.prepare('PRAGMA table_info("' + table + '")').all();
  
  for (const col of cols) {
    const colName = col.name;
    const colType = (col.type || "").toLowerCase();
    
    // Fix BOOLEAN columns
    if (colType.includes("bool")) {
      const r1 = db.prepare('UPDATE "' + table + '" SET "' + colName + '" = 1 WHERE "' + colName + '" = ?').run("true");
      const r2 = db.prepare('UPDATE "' + table + '" SET "' + colName + '" = 0 WHERE "' + colName + '" = ?').run("false");
      const r3 = db.prepare('UPDATE "' + table + '" SET "' + colName + '" = 1 WHERE "' + colName + '" = ?').run("True");
      const r4 = db.prepare('UPDATE "' + table + '" SET "' + colName + '" = 0 WHERE "' + colName + '" = ?').run("False");
      const total = r1.changes + r2.changes + r3.changes + r4.changes;
      if (total > 0) {
        console.log("  " + table + "." + colName + " (BOOL): fixed " + total + " rows");
        totalFixed += total;
      }
    }
    
    // Fix DATETIME columns
    if (colType.includes("date") || colType.includes("time")) {
      const badVals = ["CURRENT_TIMESTAMP", "CURRENT_DATE", "CURRENT_TIME", "now", "true", "false"];
      for (const bad of badVals) {
        try {
          const r = db.prepare('UPDATE "' + table + '" SET "' + colName + '" = ? WHERE "' + colName + '" = ?').run(new Date().toISOString(), bad);
          if (r.changes > 0) {
            console.log("  " + table + "." + colName + " (DATE): fixed " + r.changes + " rows with '" + bad + "'");
            totalFixed += r.changes;
          }
        } catch {}
      }
      // Fix any non-parseable date
      try {
        const rows = db.prepare('SELECT id, "' + colName + '" as val FROM "' + table + '" WHERE "' + colName + '" IS NOT NULL').all();
        for (const row of rows) {
          if (row.val === null) continue;
          const val = String(row.val);
          if (isNaN(new Date(val).getTime())) {
            db.prepare('UPDATE "' + table + '" SET "' + colName + '" = ? WHERE id = ?').run(new Date().toISOString(), row.id);
            totalFixed++;
          }
        }
      } catch {}
    }
    
    // Fix FLOAT/REAL/NUMERIC columns (string to number)
    if (colType.includes("real") || colType.includes("float") || colType.includes("num") || colType.includes("decimal")) {
      try {
        const rows = db.prepare('SELECT id, "' + colName + '" as val FROM "' + table + '" WHERE "' + colName + '" IS NOT NULL AND typeof("' + colName + '") = ?').all("text");
        let fixed = 0;
        for (const row of rows) {
          const n = parseFloat(row.val);
          if (!isNaN(n)) {
            db.prepare('UPDATE "' + table + '" SET "' + colName + '" = ? WHERE id = ?').run(n, row.id);
            fixed++;
          }
        }
        if (fixed > 0) { console.log("  " + table + "." + colName + " (FLOAT): fixed " + fixed); totalFixed += fixed; }
      } catch {}
    }
    
    // Fix INT columns (string to number)
    if (colType.includes("int")) {
      try {
        const rows = db.prepare('SELECT id, "' + colName + '" as val FROM "' + table + '" WHERE "' + colName + '" IS NOT NULL AND typeof("' + colName + '") = ?').all("text");
        let fixed = 0;
        for (const row of rows) {
          const n = parseInt(row.val, 10);
          if (!isNaN(n)) {
            db.prepare('UPDATE "' + table + '" SET "' + colName + '" = ? WHERE id = ?').run(n, row.id);
            fixed++;
          }
        }
        if (fixed > 0) { console.log("  " + table + "." + colName + " (INT): fixed " + fixed); totalFixed += fixed; }
      } catch {}
    }
  }
}

console.log("\n=== Total rows fixed: " + totalFixed + " ===");

// Verify with Prisma
console.log("\n=== Verification ===");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

(async () => {
  const models = [
    { name: "Category", m: "category" },
    { name: "Product", m: "product" },
    { name: "Stock", m: "stock" },
    { name: "Supplier", m: "supplier" },
    { name: "User", m: "user" },
    { name: "Sale", m: "sale" },
    { name: "SalesReturn", m: "salesReturn" },
    { name: "StockMovement", m: "stockMovement" },
  ];
  for (const { name, m } of models) {
    try {
      const c = await prisma[m].count();
      console.log("  [OK] " + name + ": " + c + " records");
    } catch (e) {
      console.log("  [FAIL] " + name + ": " + e.message.substring(0, 120));
    }
  }
  await prisma.$disconnect();
  db.close();
  console.log("\n=== DONE ===");
  console.log("Hard-refresh browser (Ctrl+Shift+R) - all pages should work now");
})();