const Database = require("better-sqlite3");
const path = require("path");
const { PrismaClient } = require("@prisma/client");
const AdmZip = require("adm-zip");

const db = new Database(path.join(process.cwd(), "prisma", "db", "custom.db"), {});
const prisma = new PrismaClient();

async function main() {
  try {
    // 1. Delete ALL products using better-sqlite3 (bypasses Prisma)
    console.log("Deleting all products (bypassing Prisma)...");
    db.prepare("DELETE FROM Product").run();
    console.log("Done. Product table is now empty.\n");

    // 2. Read products from ZIP
    const zipPath = path.join(process.cwd(), "new_db_data.zip");
    const zip = new AdmZip(zipPath);
    const entry = zip.getEntries().find(e => e.entryName.includes("products.json"));
    if (!entry) { console.log("products.json not found in ZIP"); return; }

    const products = JSON.parse(entry.getData().toString("utf8"));
    console.log("Found " + products.length + " products in ZIP\n");

    // 3. Re-create using Prisma (ensures correct types)
    console.log("Re-creating products using Prisma client...");
    let imported = 0, skipped = 0;

    for (const p of products) {
      try {
        const data = {
          id: p._id?.$oid || p._id || undefined,
          name: p.name || "",
          sku: p.sku || "",
          barcode: p.barcode || null,
          categoryId: p.category?.$oid || p.category || null,
          costPrice: parseFloat(p.costPrice) || 0,
          markup: parseFloat(p.markup) || 0,
          sellingPrice: parseFloat(p.sellingPrice) || 0,
          wholesalePrice: parseFloat(p.wholesalePrice) || 0,
          wholesalePackSize: parseInt(p.wholesalePack) || 1,
          image: p.image || null,
          minQty: parseInt(p.minQty) || 0,
          maxQty: parseInt(p.maxQty) || 0,
          expiryDate: p.expiryDate?.$date ? new Date(p.expiryDate.$date) : null,
          description: p.description || null,
          isActive: true,
          createdAt: p.createdAt?.$date ? new Date(p.createdAt.$date) : new Date(),
          updatedAt: p.updatedAt?.$date ? new Date(p.updatedAt.$date) : new Date(),
        };
        await prisma.product.create({ data });
        imported++;
        if (imported % 100 === 0) console.log("  " + imported + "/" + products.length);
      } catch (e) {
        skipped++;
        if (skipped <= 3) console.log("  [SKIP] " + (p.name || "?") + ": " + e.message.slice(0, 80));
      }
    }

    console.log("\nResult: " + imported + " imported, " + skipped + " skipped");

    // 4. Verify
    console.log("\n=== Verification ===");
    try {
      const count = await prisma.product.count();
      console.log("  [OK] prisma.product.count() = " + count);
      const first = await prisma.product.findFirst();
      console.log("  [OK] prisma.product.findFirst() = " + first.name);
      const many = await prisma.product.findMany({ take: 3, orderBy: { name: "asc" } });
      console.log("  [OK] prisma.product.findMany() returned " + many.length + " products");
      many.forEach(p => console.log("    - " + p.name + " (₦" + p.sellingPrice + ")"));
      console.log("\n*** PRODUCT TABLE IS NOW WORKING! ***");
    } catch (e) {
      console.log("  [FAIL] " + e.message);
    }

  } catch (err) {
    console.error("FATAL:", err.message);
  } finally {
    db.close();
    await prisma.$disconnect();
  }
}

main();