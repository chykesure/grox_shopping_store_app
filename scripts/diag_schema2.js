const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");
const prisma = new PrismaClient();

async function main() {
  try {
    // 1. Print the Category model from schema.prisma
    const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
    if (fs.existsSync(schemaPath)) {
      const schema = fs.readFileSync(schemaPath, "utf8");
      // Find Category model
      const catMatch = schema.match(/model\s+Category\s*\{[^}]+\}/);
      if (catMatch) {
        console.log("=== Category model in schema.prisma ===");
        console.log(catMatch[0]);
        console.log("");
      }
      
      // Also find Product model
      const prodMatch = schema.match(/model\s+Product\s*\{[^}]+\}/);
      if (prodMatch) {
        console.log("=== Product model in schema.prisma ===");
        console.log(prodMatch[0]);
        console.log("");
      }
    }
    
    // 2. Try reading each column individually
    console.log("\n=== Testing each column individually ===");
    
    const tests = [
      { col: "id", sql: 'SELECT id FROM Category LIMIT 1' },
      { col: "name", sql: 'SELECT name FROM Category LIMIT 1' },
      { col: "description", sql: 'SELECT description FROM Category LIMIT 1' },
      { col: "createdAt", sql: 'SELECT createdAt FROM Category LIMIT 1' },
      { col: "updatedAt", sql: 'SELECT updatedAt FROM Category LIMIT 1' },
    ];
    
    for (const t of tests) {
      try {
        const result = await prisma.$queryRawUnsafe(t.sql);
        console.log("  [OK] " + t.col + ": " + JSON.stringify(result[0]));
      } catch (e) {
        console.log("  [FAIL] " + t.col + ": " + e.message);
      }
    }
    
    // 3. Try counting rows
    console.log("\n=== Count rows ===");
    try {
      const count = await prisma.$queryRawUnsafe('SELECT COUNT(*) as n FROM Category');
      console.log("  Category count: " + count[0].n);
    } catch (e) {
      console.log("  [FAIL] COUNT: " + e.message);
    }
    
    // 4. Check what format the id is stored in
    console.log("\n=== Check id format ===");
    try {
      // Cast to text explicitly
      const ids = await prisma.$queryRawUnsafe('SELECT CAST(id AS TEXT) as id_str FROM Category LIMIT 2');
      ids.forEach(r => console.log("  id: " + r.id_str + " (length: " + r.id_str.length + ")"));
    } catch (e) {
      console.log("  [FAIL] " + e.message);
    }
    
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();