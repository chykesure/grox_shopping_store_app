const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const crypto = require("crypto");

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
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
      out["passwordHash"] = `scrypt:${salt}:${hash}`;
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
      console.log("Please place new_db_data.zip in the project root");
      return;
    }
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries().filter(e => !e.isDirectory && e.entryName.toLowerCase().endsWith(".json"));

    for (const entry of entries) {
      const filename = entry.entryName.split("/").pop();
      const baseName = filename.replace(/\.json$/i, "");
      const lastDot = baseName.lastIndexOf(".");
      const tableName = (lastDot > 0 ? baseName.substring(lastDot + 1) : baseName).toLowerCase();

      const fileToModel = {
        users: "User", products: "Product", categories: "Category",
        suppliers: "Supplier", stockmovements: "stockmovements",
        stocks: "Stock", productledgers: "LedgerEntry",
        sales: "Sale", ledgers: "LedgerEntry", returns: "SalesReturn",
        counters: "Counter"
      };
      const sqliteTable = fileToModel[tableName];
      if (!sqliteTable) continue;

      console.log("\n========================================");
      console.log("Table:", sqliteTable, "(from file:", filename, ")");

      // Get columns
      const cols = await prisma.$queryRawUnsafe(`PRAGMA table_info("${sqliteTable}")`);
      const columnNames = cols.map(c => c.name);
      const notNullCols = cols.filter(c => c.notnull === 1 && c.dflt_value === null).map(c => c.name);
      console.log("All columns:", columnNames.join(", "));
      console.log("NOT NULL columns WITHOUT defaults (must be in INSERT):", notNullCols.join(", "));

      // Get first record
      const content = entry.getData().toString("utf8");
      const records = JSON.parse(content);
      if (!Array.isArray(records) || records.length === 0) continue;

      const converted = convertRecord(records[0]);
      const validCols = Object.keys(converted).filter(k => columnNames.includes(k));
      console.log("Valid columns (in converted record AND table):", validCols.join(", "));

      // Check which NOT NULL no-default columns are MISSING
      const missingNotNull = notNullCols.filter(c => !validCols.includes(c));
      if (missingNotNull.length > 0) {
        console.log("*** MISSING NOT NULL columns (no default) ***:", missingNotNull.join(", "));
        console.log("  → This is WHY the INSERT fails! SQLite rejects NULL for these columns.");
      }

      // Try actual INSERT
      const colList = validCols.map(c => `"${c}"`).join(", ");
      const placeholders = validCols.map(() => "?").join(", ");
      const values = validCols.map(c => converted[c]);

      console.log("SQL: INSERT INTO", sqliteTable, "(", colList, ") VALUES (", placeholders, ")");
      console.log("Values:", values.map(v => {
        if (v === null) return "null";
        if (typeof v === "string") return `"${v.slice(0, 40)}${v.length > 40 ? "..." : ""}"`;
        return String(v).slice(0, 50);
      }).join(", "));

      try {
        // Wrap in transaction so we can rollback
        await prisma.$executeRawUnsafe("BEGIN");
        await prisma.$executeRawUnsafe(`DELETE FROM "${sqliteTable}" WHERE id = ?`, converted.id);
        await prisma.$executeRawUnsafe(
          `INSERT INTO "${sqliteTable}" (${colList}) VALUES (${placeholders})`,
          ...values
        );
        await prisma.$executeRawUnsafe("ROLLBACK");
        console.log("[OK] INSERT succeeded");
      } catch (e) {
        await prisma.$executeRawUnsafe("ROLLBACK").catch(()=>{});
        console.log("[FAIL] INSERT error:", e.message);
      }
    }
  } catch (err) {
    console.error("Failed:", err);
  } finally {
    await prisma.$disconnect();
  }
}
main();