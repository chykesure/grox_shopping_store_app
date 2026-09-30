const { PrismaClient } = require("@prisma/client");
const AdmZip = require("adm-zip");
const path = require("path");

const prisma = new PrismaClient();

const FIELD_MAPPINGS = {
  StockMovement: { product: "productId" },
  Stock: { product: "productId" },
  LedgerEntry: {
    product: "productId", supplier: "supplierId",
    quantityAdded: "quantityIn", balanceAfterStock: "balanceAfter",
  },
  SalesReturn: { processedBy: "processedById" },
};

const DROP_FIELDS = {
  Sale: ["date"],
  SalesReturn: ["date"],
  LedgerEntry: ["date", "updatedAt"],
};

const DEFAULT_VALUES = {
  Sale: {
    invoiceNumber: (rec) => "INV-" + (rec.id || "").slice(-8),
    subtotal: (rec) => rec.total || 0,
    discount: () => 0,
    status: () => "COMPLETED",
    customerName: () => "",
    cashierName: () => "System",
    note: () => "",
  },
  LedgerEntry: {
    sku: () => "",
    quantityOut: () => 0,
    quantityIn: () => 0,
    balanceAfter: () => 0,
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
      else if (typeof dv === "string") {
        if (/^\d+$/.test(dv)) d = new Date(parseInt(dv, 10));
        else d = new Date(dv);
      } else if (typeof dv === "object" && dv.$numberLong) d = new Date(parseInt(dv.$numberLong, 10));
      else return undefined;
      if (isNaN(d.getTime())) return undefined;
      return d;
    } catch { return undefined; }
  }
  if (v.$numberDecimal !== undefined) { const n = parseFloat(v.$numberDecimal); return isNaN(n) ? undefined : n; }
  if (v.$numberLong !== undefined) { const n = parseInt(v.$numberLong, 10); return isNaN(n) ? undefined : n; }
  if (v.$numberInt !== undefined) { const n = parseInt(v.$numberInt, 10); return isNaN(n) ? undefined : n; }
  if (v.$numberDouble !== undefined) { const n = parseFloat(v.$numberDouble); return isNaN(n) ? undefined : n; }
  if (Array.isArray(v)) return JSON.stringify(v.map(convertValue));
  return JSON.stringify(convertRecord(v, ""));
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
  const zipPath = path.join(process.cwd(), "new_db_data.zip");
  const zip = new AdmZip(zipPath);

  const tables = [
    { file: "sales", model: "sale", prismaName: "Sale" },
    { file: "returns", model: "salesReturn", prismaName: "SalesReturn" },
    { file: "ledgers", model: "ledgerEntry", prismaName: "LedgerEntry" },
  ];

  for (const { file, model, prismaName } of tables) {
    console.log("\n=== " + prismaName + " ===");
    const entry = zip.getEntries().find(e => e.entryName.includes(file + ".json"));
    if (!entry) { console.log("  File not found"); continue; }

    const records = JSON.parse(entry.getData().toString("utf8"));
    const first = records[0];
    const converted = convertRecord(first, prismaName);
    Object.keys(converted).forEach(k => { if (converted[k] === undefined) delete converted[k]; });

    console.log("  Converted fields:");
    for (const [k, v] of Object.entries(converted)) {
      const val = v instanceof Date ? v.toISOString().slice(0, 30) : typeof v === "string" ? '"' + String(v).slice(0, 50) + '"' : String(v);
      console.log("    " + k + " = " + val + " (" + typeof v + ")");
    }

    try {
      await prisma[model].create({ data: converted });
      console.log("  [OK] Create succeeded");
    } catch (e) {
      console.log("  [FAIL] " + e.message);
    }
  }

  await prisma.$disconnect();
}

main();