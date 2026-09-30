// scripts/full_import.js v3 - fixed CURRENT_TIMESTAMP bug
const { PrismaClient } = require("@prisma/client");
const AdmZip = require("adm-zip");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const prisma = new PrismaClient();

const FILE_TO_MODEL = {
  users: "User", products: "Product", categories: "Category",
  suppliers: "Supplier", stockmovements: "stockmovements",
  stocks: "Stock", productledgers: "LedgerEntry",
  sales: "Sale", ledgers: "LedgerEntry", returns: "SalesReturn",
  counters: "Counter",
};

const FIELD_MAPPINGS = {
  Counter: { _id: "key" },
  stockmovements: { product: "productId" },
  Product: { category: "categoryId", wholesalePack: "wholesalePackSize" },
  Stock: { product: "productId" },
  LedgerEntry: { product: "productId", supplier: "supplierId" },
};

function convertValue(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== "object") return v;
  if (v.$oid) return v.$oid;
  if (v.$date !== undefined) {
    const dv = v.$date;
    if (dv === null || dv === undefined) return null;
    try {
      let d;
      if (typeof dv === "number") d = new Date(dv);
      else if (typeof dv === "string") {
        if (/^\d+$/.test(dv)) d = new Date(parseInt(dv, 10));
        else d = new Date(dv);
      } else if (typeof dv === "object" && dv.$numberLong) d = new Date(parseInt(dv.$numberLong, 10));
      else if (typeof dv === "object" && dv.$numberInt) d = new Date(parseInt(dv.$numberInt, 10));
      else return null;
      if (isNaN(d.getTime())) return null;
      return d.toISOString();
    } catch { return null; }
  }
  if (v.$numberDecimal !== undefined) { const n = parseFloat(v.$numberDecimal); return isNaN(n) ? null : n; }
  if (v.$numberLong !== undefined) { const n = parseInt(v.$numberLong, 10); return isNaN(n) ? null : n; }
  if (v.$numberInt !== undefined) { const n = parseInt(v.$numberInt, 10); return isNaN(n) ? null : n; }
  if (v.$numberDouble !== undefined) { const n = parseFloat(v.$numberDouble); return isNaN(n) ? null : n; }
  if (Array.isArray(v)) return JSON.stringify(v.map(convertValue));
  return JSON.stringify(convertRecord(v, ""));
}

function convertRecord(record, tableName) {
  const out = {};
  const fieldMap = FIELD_MAPPINGS[tableName] || {};
  for (const [k, v] of Object.entries(record)) {
    if (k === "__v") continue;
    let newKey;
    if (fieldMap[k]) newKey = fieldMap[k];
    else if (k === "_id") newKey = "id";
    else newKey = k;
    const kLower = k.toLowerCase();
    if (["passwordhash", "password", "hash", "pwd"].includes(kLower)) {
      try {
        const salt = crypto.randomBytes(16).toString("hex");
        const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
        out.passwordHash = "scrypt:" + salt + ":" + hash;
      } catch {}
      continue;
    }
    try { out[newKey] = convertValue(v); } catch {}
  }
  return out;
}

// FIXED: fill all missing columns, but NEVER use SQLite function names as literal values
function fillAllColumns(converted, columnsInfo) {
  const filled = { ...converted };
  for (const col of columnsInfo) {
    const colName = col.name;
    if (filled[colName] === undefined || filled[colName] === null) {
      const type = (col.type || "").toLowerCase();
      const dflt = col.dflt_value;
      
      // CRITICAL FIX: SQLite function defaults like CURRENT_TIMESTAMP must be
      // evaluated to actual timestamps, NOT stored as literal strings
      if (typeof dflt === "string" && (
        dflt.toUpperCase() === "CURRENT_TIMESTAMP" ||
        dflt.toUpperCase() === "CURRENT_DATE" ||
        dflt.toUpperCase() === "CURRENT_TIME" ||
        dflt.toLowerCase().includes("datetime(") ||
        dflt.toLowerCase().includes("date(") ||
        dflt.toLowerCase().includes("time(") ||
        dflt.toLowerCase() === "now"
      )) {
        // Generate actual timestamp instead of using the literal function name
        filled[colName] = new Date().toISOString();
        continue;
      }
      
      // Use literal default value (strip quotes)
      if (dflt !== null && dflt !== undefined && dflt !== "") {
        let dfltVal = dflt;
        if (typeof dfltVal === "string" && dfltVal.startsWith("'") && dfltVal.endsWith("'")) {
          dfltVal = dfltVal.slice(1, -1);
        }
        filled[colName] = dfltVal;
      } else if (colName === "id") {
        filled[colName] = "gen-" + Date.now() + "-" + Math.random().toString(36).slice(2, 12);
      } else if (type.includes("int") || type.includes("real") || type.includes("num") || type.includes("decimal")) {
        filled[colName] = 0;
      } else if (type.includes("bool")) {
        filled[colName] = 0;
      } else if (type.includes("date") || type.includes("time")) {
        filled[colName] = new Date().toISOString();
      } else {
        filled[colName] = "";
      }
    }
  }
  return filled;
}

function extractTableName(filename) {
  const base = filename.split("/").pop() || filename;
  const noExt = base.replace(/\.json$/i, "");
  const lastDot = noExt.lastIndexOf(".");
  return (lastDot > 0 ? noExt.substring(lastDot + 1) : noExt).toLowerCase();
}

async function main() {
  try {
    const zipPath = path.join(process.cwd(), "new_db_data.zip");
    if (!fs.existsSync(zipPath)) {
      console.log("*** ERROR: new_db_data.zip not found in project root ***");
      return;
    }
    console.log("=== Reading ZIP: " + zipPath + " ===\n");
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries().filter(e => !e.isDirectory && e.entryName.toLowerCase().endsWith(".json"));

    let totalImported = 0;
    let totalSkipped = 0;

    for (const entry of entries) {
      const tableName = extractTableName(entry.entryName);
      const sqliteTable = FILE_TO_MODEL[tableName];
      if (!sqliteTable) continue;

      console.log("=== " + entry.entryName + " -> " + sqliteTable + " ===");

      let records;
      try {
        records = JSON.parse(entry.getData().toString("utf8"));
        if (!Array.isArray(records)) continue;
      } catch { continue; }
      console.log("  Records: " + records.length);

      let columnsInfo;
      try {
        columnsInfo = await prisma.$queryRawUnsafe('PRAGMA table_info("' + sqliteTable + '")');
        if (!columnsInfo || columnsInfo.length === 0) {
          console.log("  [SKIP] Table doesn't exist");
          continue;
        }
      } catch (e) {
        console.log("  [SKIP] PRAGMA failed: " + e.message);
        continue;
      }
      const columnNames = columnsInfo.map(c => c.name);

      // Delete existing
      try { await prisma.$executeRawUnsafe('DELETE FROM "' + sqliteTable + '"'); } catch (e) {
        console.log("  [WARN] DELETE failed: " + e.message);
      }

      let imported = 0;
      let skipped = 0;

      for (let i = 0; i < records.length; i++) {
        try {
          const conv = convertRecord(records[i], sqliteTable);
          const filled = fillAllColumns(conv, columnsInfo);
          const validCols = Object.keys(filled).filter(k => columnNames.includes(k));
          if (validCols.length === 0) { skipped++; continue; }
          const colList = validCols.map(c => '"' + c + '"').join(", ");
          const ph = validCols.map(() => "?").join(", ");
          const vals = validCols.map(c => filled[c]);
          try {
            await prisma.$executeRawUnsafe(
              'INSERT INTO "' + sqliteTable + '" (' + colList + ") VALUES (" + ph + ")",
              ...vals
            );
            imported++;
          } catch {
            skipped++;
          }
        } catch {
          skipped++;
        }
        if (i % 1000 === 0 && i > 0) {
          console.log("  Progress: " + i + "/" + records.length);
        }
      }
      console.log("  Result: " + imported + " imported, " + skipped + " skipped");
      totalImported += imported;
      totalSkipped += skipped;
    }

    console.log("\n=== Import complete ===");
    console.log("Total imported: " + totalImported);
    console.log("Total skipped: " + totalSkipped);

    // Reset passwords
    console.log("\n=== Resetting user passwords ===");
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
    const scryptHash = "scrypt:" + salt + ":" + hash;
    await prisma.$executeRawUnsafe(
      'UPDATE "User" SET "passwordHash" = ?, "forcePasswordChange" = 0, status = ?',
      scryptHash, "ACTIVE"
    );
    
    // Fix user roles
    const roleFixes = [
      { from: "Super-Admin", to: "ADMIN" },
      { from: "SuperAdmin", to: "ADMIN" },
      { from: "Manager", to: "MANAGER" },
      { from: "Cashier", to: "CASHIER" },
    ];
    for (const { from, to } of roleFixes) {
      await prisma.$executeRawUnsafe('UPDATE "User" SET role = ? WHERE role = ?', to, from);
    }
    await prisma.$executeRawUnsafe('UPDATE "User" SET status = ? WHERE status = ?', "ACTIVE", "Active");

    const users = await prisma.$queryRawUnsafe('SELECT email, role FROM "User" ORDER BY role');
    console.log("\nLogin with any email below + password: password123");
    users.forEach(u => console.log("  " + (u.role || "").padEnd(15) + " | " + u.email));

    console.log("\n=== DONE ===");
  } catch (err) {
    console.error("FATAL:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();