const { PrismaClient } = require("@prisma/client");
const AdmZip = require("adm-zip");
const path = require("path");

const prisma = new PrismaClient();

const FIELD_MAPPINGS = {
  LedgerEntry: {
    product: "productId",
    supplier: "supplierId",
    quantityAdded: "quantityIn",
    balanceAfterStock: "balanceAfter",
    quantitySold: "quantityOut",
  },
};

const DROP_FIELDS = {
  LedgerEntry: ["date", "updatedAt"],
};

const DEFAULT_VALUES = {
  LedgerEntry: {
    sku: () => "",
    quantityOut: () => 0,
    quantityIn: () => 0,
    balanceAfter: () => 0,
    referenceType: (rec) => rec.type || "STOCK_IN",
    recordedBy: () => "System",
    recordedByName: () => "System",
  },
};

function convertValue(v) {
  if (v === null || v === undefined) return undefined;
  if (typeof v !== "object") return v;
  if (v.$oid) return v.$oid;
  if (v.$date !== undefined) {
    const dv = v.$date;
    if (dv === null || dv === undefined) return undefined;
    try {
      let d;
      if (typeof dv === "number") d = new Date(dv);
      else if (typeof dv === "string") d = new Date(dv);
      else if (typeof dv === "object" && dv.$numberLong) d = new Date(parseInt(dv.$numberLong, 10));
      else return undefined;
      if (isNaN(d.getTime())) return undefined;
      return d;
    } catch { return undefined; }
  }
  if (v.$numberDecimal !== undefined) return parseFloat(v.$numberDecimal);
  if (v.$numberLong !== undefined) return parseInt(v.$numberLong, 10);
  if (v.$numberInt !== undefined) return parseInt(v.$numberInt, 10);
  if (Array.isArray(v)) return JSON.stringify(v);
  return JSON.stringify(v);
}

function convertRecord(record, tableName) {
  const out = {};
  const fieldMap = FIELD_MAPPINGS[tableName] || {};
  const dropFields = DROP_FIELDS[tableName] || [];
  const defaults = DEFAULT_VALUES[tableName] || {};
  for (const [k, v] of Object.entries(record)) {
    if (k === "__v") continue;
    if (dropFields.includes(k) && !fieldMap[k]) continue;
    let newKey;
    if (fieldMap[k]) newKey = fieldMap[k];
    else if (k === "_id") newKey = "id";
    else newKey = k;
    const converted = convertValue(v);
    if (converted !== undefined) out[newKey] = converted;
  }
  for (const [field, defaultFn] of Object.entries(defaults)) {
    if (out[field] === undefined) out[field] = defaultFn(out);
  }
  return out;
}

async function main() {
  try {
    const zipPath = path.join(process.cwd(), "new_db_data.zip");
    const zip = new AdmZip(zipPath);
    
    // Find ledgers.json (the stock-in entries)
    const entry = zip.getEntries().find(e => e.entryName.includes("ledgers.json"));
    if (!entry) {
      console.log("ledgers.json not found in ZIP");
      return;
    }
    
    const records = JSON.parse(entry.getData().toString("utf8"));
    console.log("Found " + records.length + " stock-in entries to import");
    console.log("(NOT deleting existing SALE entries)\n");
    
    let imported = 0;
    let skipped = 0;
    
    for (let i = 0; i < records.length; i++) {
      try {
        const conv = convertRecord(records[i], "LedgerEntry");
        Object.keys(conv).forEach(k => { if (conv[k] === undefined) delete conv[k]; });
        
        // Normalize type to uppercase
        if (conv.type) {
          conv.type = conv.type.toUpperCase().replace(/-/g, "_");
        }
        
        if (Object.keys(conv).length > 0) {
          await prisma.ledgerEntry.create({ data: conv });
          imported++;
        } else {
          skipped++;
        }
      } catch (e) {
        skipped++;
      }
      if (i % 1000 === 0 && i > 0) {
        console.log("  Progress: " + i + "/" + records.length + " (" + imported + " imported)");
      }
    }
    
    console.log("\nResult: " + imported + " stock-in entries imported, " + skipped + " skipped");
    
    // Verify
    const types = await prisma.$queryRawUnsafe('SELECT type, COUNT(*) as count FROM "LedgerEntry" GROUP BY type ORDER BY count DESC');
    console.log("\n=== Type breakdown after import ===");
    types.forEach(t => console.log("  " + t.type + ": " + t.count));
    
    // Show a sample
    const sample = await prisma.$queryRawUnsafe('SELECT "productName", type, "quantityIn", "quantityOut", "balanceAfter" FROM "LedgerEntry" WHERE type = ? LIMIT 3', 'STOCK_IN');
    console.log("\n=== Sample STOCK_IN entries ===");
    sample.forEach(s => console.log("  " + s.productName + " | in=" + s.quantityIn + " | out=" + s.quantityOut + " | bal=" + s.balanceAfter));
    
    console.log("\n=== DONE ===");
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();