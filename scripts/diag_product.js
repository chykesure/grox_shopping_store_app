const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(process.cwd(), "prisma", "db", "custom.db"), {});

// Get Product columns
const cols = db.prepare('PRAGMA table_info("Product")').all();
console.log("=== Product columns ===");
cols.forEach(c => console.log("  " + c.name + " | type=" + c.type + " | notnull=" + c.notnull + " | dflt=" + c.dflt_value));

// Read first 2 products - show EVERY field
const products = db.prepare('SELECT * FROM Product LIMIT 2').all();
console.log("\n=== First 2 products (all fields) ===");
products.forEach((p, i) => {
  console.log("\n--- Product #" + (i+1) + " ---");
  for (const [k, v] of Object.entries(p)) {
    const type = typeof v;
    let display;
    if (v === null) display = "null";
    else if (type === "string") display = '"' + v.slice(0, 80) + '"';
    else display = String(v);
    console.log("  " + k.padEnd(20) + " = " + display + "  (JS type: " + type + ")");
  }
});

// Type check each column
console.log("\n=== Type check per column ===");
for (const col of cols) {
  const colName = col.name;
  const colType = (col.type || "").toLowerCase();
  const rows = db.prepare('SELECT id, "' + colName + '" as val FROM Product').all();
  
  let badCount = 0;
  let firstBad = null;
  let typeBreakdown = {};
  
  for (const row of rows) {
    const val = row.val;
    if (val === null) { typeBreakdown["null"] = (typeBreakdown["null"] || 0) + 1; continue; }
    
    const jsType = typeof val;
    typeBreakdown[jsType] = (typeBreakdown[jsType] || 0) + 1;
    
    // Check if the value matches the expected SQLite type
    let isBad = false;
    if (colType.includes("int")) {
      if (jsType !== "number" && jsType !== "bigint") isBad = true;
    } else if (colType.includes("real") || colType.includes("float") || colType.includes("num") || colType.includes("decimal")) {
      if (jsType !== "number") isBad = true;
    } else if (colType.includes("bool")) {
      if (jsType !== "number") isBad = true;
      else if (val !== 0 && val !== 1) isBad = true;
    } else if (colType.includes("date") || colType.includes("time")) {
      if (jsType !== "string") isBad = true;
      else if (isNaN(new Date(val).getTime())) isBad = true;
    }
    
    if (isBad) {
      badCount++;
      if (!firstBad) firstBad = { id: row.id, val: val, jsType: jsType, valStr: String(val).slice(0, 80) };
    }
  }
  
  const typesStr = Object.entries(typeBreakdown).map(([t,c]) => t + ":" + c).join(", ");
  if (badCount > 0) {
    console.log("  [BAD] " + colName.padEnd(20) + " (" + colType.padEnd(10) + ") types={" + typesStr + "} — " + badCount + " bad rows");
    console.log("        First bad: id=" + firstBad.id + " val=" + JSON.stringify(firstBad.valStr) + " jsType=" + firstBad.jsType);
  } else {
    console.log("  [OK]  " + colName.padEnd(20) + " (" + colType.padEnd(10) + ") types={" + typesStr + "}");
  }
}

db.close();
console.log("\n=== DONE ===");