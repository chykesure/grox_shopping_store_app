const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");

// Replicate the convertValue logic from route.ts
function convertValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return value;
  if (value.$oid) return value.$oid;
  if (value.$date !== undefined) {
    const dv = value.$date;
    if (dv === null || dv === undefined) return null;
    try {
      let date;
      if (typeof dv === "number") date = new Date(dv);
      else if (typeof dv === "string") {
        if (/^\d+$/.test(dv)) date = new Date(parseInt(dv, 10));
        else date = new Date(dv);
      } else if (typeof dv === "object" && dv.$numberLong) {
        date = new Date(parseInt(dv.$numberLong, 10));
      } else return null;
      if (isNaN(date.getTime())) return null;
      return date.toISOString();
    } catch { return null; }
  }
  if (value.$numberDecimal !== undefined) return parseFloat(value.$numberDecimal);
  if (value.$numberLong !== undefined) return parseInt(value.$numberLong, 10);
  if (value.$numberInt !== undefined) return parseInt(value.$numberInt, 10);
  if (value.$numberDouble !== undefined) return parseFloat(value.$numberDouble);
  if (Array.isArray(value)) return JSON.stringify(value.map(convertValue));
  return JSON.stringify(convertRecord(value));
}

function convertRecord(record) {
  const out = {};
  for (const [k, v] of Object.entries(record)) {
    const newKey = k === "_id" ? "id" : k;
    if (k === "__v") continue;
    const kLower = k.toLowerCase();
    if (["passwordhash","password","hash","pwd"].includes(kLower)) {
      out["passwordHash"] = "scrypt:fake:fake";
      continue;
    }
    try { out[newKey] = convertValue(v); } catch {}
  }
  return out;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const zipPath = path.join(process.cwd(), "new_db_data.zip");
    if (!fs.existsSync(zipPath)) {
      console.log("Please place new_db_data.zip in the project root first");
      return;
    }
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries().filter(e => !e.isDirectory && e.entryName.toLowerCase().endsWith(".json"));
    
    for (const entry of entries) {
      const filename = entry.entryName.split("/").pop();
      const baseName = filename.replace(/\.json$/i, "");
      const lastDot = baseName.lastIndexOf(".");
      const tableName = (lastDot > 0 ? baseName.substring(lastDot + 1) : baseName).toLowerCase();
      
      console.log("\n========================================");
      console.log("File:", filename);
      console.log("Table name (from filename):", tableName);
      
      // Get SQLite columns
      const fileToModel = {
        users: "User", products: "Product", categories: "Category",
        suppliers: "Supplier", stockmovements: "stockmovements",
        stocks: "Stock", productledgers: "LedgerEntry",
        sales: "Sale", ledgers: "LedgerEntry", returns: "SalesReturn",
        counters: "Counter"
      };
      const sqliteTable = fileToModel[tableName];
      if (!sqliteTable) { console.log("  No table mapping"); continue; }
      
      try {
        const cols = await prisma.$queryRawUnsafe(`PRAGMA table_info("${sqliteTable}")`);
        const sqliteCols = cols.map(c => c.name);
        console.log("SQLite table:", sqliteTable, "- columns:", sqliteCols.join(", "));
        
        // Get JSON fields
        const content = entry.getData().toString("utf8");
        const records = JSON.parse(content);
        if (!Array.isArray(records) || records.length === 0) {
          console.log("  Empty or not array");
          continue;
        }
        
        const sample = records[0];
        const jsonFields = Object.keys(sample).filter(k => k !== "__v").map(k => k === "_id" ? "id" : k);
        console.log("JSON fields (after conversion):", jsonFields.join(", "));
        
        const converted = convertRecord(sample);
        const convertedFields = Object.keys(converted);
        console.log("Converted record fields:", convertedFields.join(", "));
        
        const validCols = convertedFields.filter(k => sqliteCols.includes(k));
        const invalidCols = convertedFields.filter(k => !sqliteCols.includes(k));
        console.log("MATCHING columns (will be inserted):", validCols.join(", ") || "(none)");
        console.log("NON-MATCHING columns (will be dropped):", invalidCols.join(", ") || "(none)");
        
        if (validCols.length === 0) {
          console.log("  *** THIS IS WHY RECORDS ARE SKIPPED ***");
          console.log("  All converted fields are NOT in the SQLite table.");
          console.log("  Likely cause: field name differences (e.g., 'category' vs 'categoryId')");
        }
      } catch (e) {
        console.log("  Error:", e.message);
      }
    }
  } catch (err) {
    console.error("Failed:", err);
  } finally {
    await prisma.$disconnect();
  }
}
main();